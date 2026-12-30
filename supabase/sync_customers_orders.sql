-- =====================================================================
-- Hisabna - sync de clientes y pedidos (complementa schema.sql)
-- ESTADO: EJECUTADO (y reejecutado el 2026-12-30) en Supabase > SQL Editor. Idempotente.
-- Orden de dependencias del cliente: customers -> orders -> ledger_entries.
-- Los RPC son SECURITY INVOKER (RLS aplica) e idempotentes:
--   * customers: upsert por (store_id, client_customer_id)
--   * orders:    upsert por (store_id, client_order_id), sin retroceder un pedido cerrado
-- Respuesta (igual que sync_ledger_batch, más server_id):
--   { results: [ { client_tx_id, status: 'inserted'|'updated'|'duplicate'|'rejected', reason, server_id } ] }
-- Un elemento inválido se devuelve como 'rejected' sin tumbar el lote.
-- NOTA: requiere schema.sql aplicado antes (usa try_timestamptz e is_store_owner).
-- =====================================================================

alter table public.customers
  add column if not exists client_customer_id uuid;
create unique index if not exists customers_store_client_id_uq
  on public.customers (store_id, client_customer_id);   -- NULLs distintos: filas antiguas no chocan

alter table public.orders
  add column if not exists client_order_id uuid,
  add column if not exists paid_mru        numeric(14,2) not null default 0 check (paid_mru >= 0),
  add column if not exists settlement      text check (settlement in ('paid', 'partial', 'credit')),
  add column if not exists payment_method  text check (payment_method in ('bankily', 'masrvi', 'sedad', 'cash')),
  add column if not exists buyer_name      text,
  add column if not exists buyer_phone     text,
  add column if not exists source_id       text,
  add column if not exists closed_at       timestamptz;
create unique index if not exists orders_store_client_id_uq
  on public.orders (store_id, client_order_id);

-- ---------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------
create or replace function public.sync_customers_batch(p_store_id uuid, p_customers jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_item    jsonb;
  v_results jsonb := '[]'::jsonb;
  v_txid    text;
  v_cid     uuid;
  v_name    text;
  v_id      uuid;
  v_status  text;
  v_reason  text;
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not public.is_store_owner(p_store_id) then
    raise exception 'store not found or access denied' using errcode = '42501';
  end if;
  if p_customers is null or jsonb_typeof(p_customers) <> 'array' then
    raise exception 'p_customers must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_customers) > 500 then
    raise exception 'batch too large (max 500 entries)' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_customers) loop
    v_id := null; v_status := null; v_reason := null; v_cid := null;
    v_txid := case when jsonb_typeof(v_item) = 'object' then v_item->>'client_tx_id' end;

    if jsonb_typeof(v_item) <> 'object' then
      v_status := 'rejected'; v_reason := 'invalid_item';
    elsif coalesce(v_item->>'client_customer_id', '') !~ c_uuid then
      v_status := 'rejected'; v_reason := 'invalid_client_customer_id';
    else
      v_cid  := (v_item->>'client_customer_id')::uuid;
      v_name := btrim(coalesce(v_item->>'name', ''));
      if v_name = '' then
        v_status := 'rejected'; v_reason := 'invalid_name';
      else
        insert into public.customers (store_id, client_customer_id, name, phone)
        values (p_store_id, v_cid, v_name, nullif(btrim(v_item->>'phone'), ''))
        on conflict (store_id, client_customer_id) do nothing
        returning id into v_id;

        if v_id is not null then
          v_status := 'inserted';
        else
          select c.id into v_id from public.customers c
           where c.store_id = p_store_id and c.client_customer_id = v_cid;
          v_status := 'duplicate';
        end if;
      end if;
    end if;

    v_results := v_results || jsonb_build_object(
      'client_tx_id', v_txid, 'status', v_status, 'reason', v_reason, 'server_id', v_id);
  end loop;

  return jsonb_build_object('results', v_results);
end;
$$;

revoke all on function public.sync_customers_batch(uuid, jsonb) from public, anon;
grant execute on function public.sync_customers_batch(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Pedidos
--   customer_id llega ya como id del SERVIDOR (el cliente lo mapea tras confirmar el alta).
--   Los elementos se procesan en orden: alta y cierre del mismo pedido pueden ir en un lote.
--   Estado: pending -> completed. Un pedido completado nunca vuelve a pending (duplicate);
--   un segundo cierre con importes distintos se rechaza como 'order_already_closed' (conflicto).
-- ---------------------------------------------------------------------
create or replace function public.sync_orders_batch(p_store_id uuid, p_orders jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  c_num  constant text := '^[0-9]{1,12}(\.[0-9]{1,2})?$';
  v_item    jsonb;
  v_results jsonb := '[]'::jsonb;
  v_txid    text;
  v_oid     uuid;
  v_cust    uuid;
  v_status_in text;
  v_total   numeric(14,2);
  v_paid    numeric(14,2);
  v_created timestamptz;
  v_closed  timestamptz;
  v_ex      public.orders%rowtype;
  v_id      uuid;
  v_status  text;
  v_reason  text;
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not public.is_store_owner(p_store_id) then
    raise exception 'store not found or access denied' using errcode = '42501';
  end if;
  if p_orders is null or jsonb_typeof(p_orders) <> 'array' then
    raise exception 'p_orders must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_orders) > 500 then
    raise exception 'batch too large (max 500 entries)' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_orders) loop
    v_id := null; v_status := null; v_reason := null; v_cust := null;
    v_txid := case when jsonb_typeof(v_item) = 'object' then v_item->>'client_tx_id' end;

    begin
      if jsonb_typeof(v_item) <> 'object' then
        v_status := 'rejected'; v_reason := 'invalid_item';
      elsif coalesce(v_item->>'client_order_id', '') !~ c_uuid then
        v_status := 'rejected'; v_reason := 'invalid_client_order_id';
      elsif coalesce(v_item->>'total_mru', '') !~ c_num or coalesce(v_item->>'paid_mru', '') !~ c_num then
        v_status := 'rejected'; v_reason := 'invalid_amount';
      elsif coalesce(v_item->>'status', '') not in ('pending', 'completed') then
        v_status := 'rejected'; v_reason := 'invalid_status';
      elsif jsonb_typeof(v_item->'items') is distinct from 'array' then
        v_status := 'rejected'; v_reason := 'invalid_items';
      elsif v_item->>'customer_id' is not null and (v_item->>'customer_id') !~ c_uuid then
        v_status := 'rejected'; v_reason := 'invalid_customer_id';
      else
        v_oid       := (v_item->>'client_order_id')::uuid;
        v_status_in := v_item->>'status';
        v_total     := (v_item->>'total_mru')::numeric(14,2);
        v_paid      := (v_item->>'paid_mru')::numeric(14,2);
        v_created   := least(coalesce(public.try_timestamptz(v_item->>'created_at'), now()), now());
        v_closed    := case when v_status_in = 'completed'
                            then least(coalesce(public.try_timestamptz(v_item->>'closed_at'), now()), now()) end;
        v_cust      := (v_item->>'customer_id')::uuid;

        if v_cust is not null and not exists (
             select 1 from public.customers c where c.id = v_cust and c.store_id = p_store_id) then
          v_status := 'rejected'; v_reason := 'customer_not_found';
        else
          select * into v_ex from public.orders o
           where o.store_id = p_store_id and o.client_order_id = v_oid
           for update;

          if not found then
            insert into public.orders
              (store_id, client_order_id, customer_id, status, total_mru, paid_mru, settlement,
               payment_method, items_json, buyer_name, buyer_phone, source_id, created_at, closed_at)
            values
              (p_store_id, v_oid, v_cust, v_status_in, v_total, v_paid, nullif(v_item->>'settlement', ''),
               nullif(v_item->>'payment_method', ''), v_item->'items', v_item->>'buyer_name',
               v_item->>'buyer_phone', nullif(v_item->>'source_id', ''), v_created, v_closed)
            returning id into v_id;
            v_status := 'inserted';
          elsif v_ex.status = 'completed' then
            v_id := v_ex.id;
            if v_status_in = 'completed' and (v_ex.total_mru <> v_total or v_ex.paid_mru <> v_paid) then
              v_status := 'rejected'; v_reason := 'order_already_closed';
            else
              v_status := 'duplicate';          -- reintento o alta que llega tarde: no retrocede
            end if;
          elsif v_status_in = 'pending' then
            v_id := v_ex.id; v_status := 'duplicate';
          else
            update public.orders set
              customer_id = coalesce(v_cust, customer_id), status = 'completed',
              total_mru = v_total, paid_mru = v_paid,
              settlement = nullif(v_item->>'settlement', ''),
              payment_method = nullif(v_item->>'payment_method', ''),
              items_json = v_item->'items', closed_at = v_closed
            where id = v_ex.id
            returning id into v_id;
            v_status := 'updated';
          end if;
        end if;
      end if;
    exception
      when check_violation or foreign_key_violation or invalid_text_representation then
        v_id := null; v_status := 'rejected'; v_reason := 'constraint_violation';
    end;

    v_results := v_results || jsonb_build_object(
      'client_tx_id', v_txid, 'status', v_status, 'reason', v_reason, 'server_id', v_id);
  end loop;

  return jsonb_build_object('results', v_results);
end;
$$;

revoke all on function public.sync_orders_batch(uuid, jsonb) from public, anon;
grant execute on function public.sync_orders_batch(uuid, jsonb) to authenticated;
