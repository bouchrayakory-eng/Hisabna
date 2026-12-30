-- =====================================================================
-- HISABNA · Stock por DELTAS (movimientos) en lugar de instantáneas
-- ESTADO: EJECUTADO el 2026-12-30 en Supabase > SQL Editor (por el propietario).
-- Idempotente: se puede volver a ejecutar sin efectos secundarios.
-- Requiere sync_products.sql ya ejecutado (columnas client_product_id, client_updated_at, track_stock).
--
-- Problema que resuelve: con instantáneas, dos dispositivos que venden el mismo producto sin conexión se
-- pisaban el stock (gana el último). Ahora cada venta/ajuste viaja como un delta con su client_tx_id y el
-- servidor los SUMA, una sola vez cada uno:
--   * public.product_stock_moves  -> libro de movimientos (idempotencia por store_id + client_tx_id).
--   * RPC sync_stock_deltas_batch(p_store_id, p_deltas) -> aplica deltas; el stock nunca baja de 0.
--   * sync_products_batch (REDEFINIDA): ya NO sobrescribe stock_qty al actualizar un producto existente;
--     solo lo fija al crear el producto o cuando cambia el control de stock (con/sin stock).
--
-- Despliegue: ejecuta este SQL antes (o a la vez) que la nueva versión de la app. Hasta entonces las ventas
-- seguirán acumuladas en cola y el catálogo mostrará el error exacto del servidor (no se pierde nada).
-- =====================================================================

create table if not exists public.product_stock_moves (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null references public.stores (id) on delete cascade,
  product_id   uuid not null references public.products (id) on delete cascade,
  client_tx_id uuid not null,
  delta        numeric(14,3) not null,
  created_at   timestamptz not null default now(),
  unique (store_id, client_tx_id)
);

alter table public.product_stock_moves enable row level security;
alter table public.product_stock_moves force row level security;
revoke all on public.product_stock_moves from anon;

drop policy if exists stock_moves_select on public.product_stock_moves;
create policy stock_moves_select on public.product_stock_moves for select to authenticated
  using (public.is_store_owner(store_id));
drop policy if exists stock_moves_insert on public.product_stock_moves;
create policy stock_moves_insert on public.product_stock_moves for insert to authenticated
  with check (public.is_store_owner(store_id));
grant select, insert on public.product_stock_moves to authenticated; -- append-only: sin update ni delete

-- ---------------------------------------------------------------------
-- Deltas de stock
--   Cada elemento: { client_tx_id, client_product_id, delta (número con signo), created_at }
--   Respuesta: { results: [ { client_tx_id, status: 'updated'|'duplicate'|'rejected', reason, server_id } ] }
--   'duplicate' = ya aplicado antes (reintento) o producto sin control de stock (nada que sumar).
-- ---------------------------------------------------------------------
create or replace function public.sync_stock_deltas_batch(p_store_id uuid, p_deltas jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  c_num  constant text := '^-?[0-9]{1,12}(\.[0-9]{1,3})?$';
  v_item    jsonb;
  v_results jsonb := '[]'::jsonb;
  v_txid    text;
  v_tx      uuid;
  v_cid     uuid;
  v_delta   numeric(14,3);
  v_pid     uuid;
  v_track   boolean;
  v_move    uuid;
  v_status  text;
  v_reason  text;
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not public.is_store_owner(p_store_id) then
    raise exception 'store not found or access denied' using errcode = '42501';
  end if;
  if p_deltas is null or jsonb_typeof(p_deltas) <> 'array' then
    raise exception 'p_deltas must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_deltas) > 500 then
    raise exception 'batch too large (max 500 entries)' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_deltas) loop
    v_status := null; v_reason := null; v_pid := null; v_move := null;
    v_txid := case when jsonb_typeof(v_item) = 'object' then v_item->>'client_tx_id' end;

    begin
      if jsonb_typeof(v_item) <> 'object' then
        v_status := 'rejected'; v_reason := 'invalid_item';
      elsif coalesce(v_item->>'client_tx_id', '') !~ c_uuid then
        v_status := 'rejected'; v_reason := 'invalid_client_tx_id';
      elsif coalesce(v_item->>'client_product_id', '') !~ c_uuid then
        v_status := 'rejected'; v_reason := 'invalid_client_product_id';
      elsif coalesce(v_item->>'delta', '') !~ c_num then
        v_status := 'rejected'; v_reason := 'invalid_delta';
      else
        v_tx    := (v_item->>'client_tx_id')::uuid;
        v_cid   := (v_item->>'client_product_id')::uuid;
        v_delta := (v_item->>'delta')::numeric;

        select p.id, p.track_stock into v_pid, v_track
          from public.products p
         where p.store_id = p_store_id and p.client_product_id = v_cid
         for update;

        if v_pid is null then
          v_status := 'rejected'; v_reason := 'product_not_found';
        else
          insert into public.product_stock_moves (store_id, product_id, client_tx_id, delta)
          values (p_store_id, v_pid, v_tx, v_delta)
          on conflict (store_id, client_tx_id) do nothing
          returning id into v_move;

          if v_move is null then
            v_status := 'duplicate';                  -- ya aplicado (reintento)
          elsif not v_track then
            v_status := 'duplicate';                  -- sin control de stock: se registra pero no se suma
          else
            update public.products
               set stock_qty = greatest(0, stock_qty + v_delta)
             where id = v_pid and store_id = p_store_id;
            v_status := 'updated';
          end if;
        end if;
      end if;
    exception when others then
      v_status := 'rejected'; v_reason := 'error: ' || sqlerrm;
    end;

    v_results := v_results || jsonb_build_object(
      'client_tx_id', v_txid, 'status', v_status, 'reason', v_reason, 'server_id', v_pid);
  end loop;

  return jsonb_build_object('results', v_results);
end;
$$;

revoke all on function public.sync_stock_deltas_batch(uuid, jsonb) from public, anon;
grant execute on function public.sync_stock_deltas_batch(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- sync_products_batch REDEFINIDA: la instantánea ya no pisa el stock de un producto existente.
-- (Igual que en sync_products.sql salvo el UPDATE: stock_qty solo cambia si cambia track_stock.)
-- ---------------------------------------------------------------------
create or replace function public.sync_products_batch(p_store_id uuid, p_products jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  c_num  constant text := '^[0-9]{1,12}(\.[0-9]{1,3})?$';
  v_item    jsonb;
  v_results jsonb := '[]'::jsonb;
  v_txid    text;
  v_cid     uuid;
  v_name    text;
  v_price   numeric(14,2);
  v_stock   numeric(14,3);
  v_track   boolean;
  v_active  boolean;
  v_upd     timestamptz;
  v_id      uuid;
  v_status  text;
  v_reason  text;
  v_prev    timestamptz;
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not public.is_store_owner(p_store_id) then
    raise exception 'store not found or access denied' using errcode = '42501';
  end if;
  if p_products is null or jsonb_typeof(p_products) <> 'array' then
    raise exception 'p_products must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_products) > 500 then
    raise exception 'batch too large (max 500 entries)' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_products) loop
    v_id := null; v_status := null; v_reason := null;
    v_txid := case when jsonb_typeof(v_item) = 'object' then v_item->>'client_tx_id' end;

    begin
      if jsonb_typeof(v_item) <> 'object' then
        v_status := 'rejected'; v_reason := 'invalid_item';
      elsif coalesce(v_item->>'client_product_id', '') !~ c_uuid then
        v_status := 'rejected'; v_reason := 'invalid_client_product_id';
      elsif btrim(coalesce(v_item->>'name', '')) = '' or length(btrim(v_item->>'name')) > 80 then
        v_status := 'rejected'; v_reason := 'invalid_name';
      elsif coalesce(v_item->>'price_mru', '') !~ c_num then
        v_status := 'rejected'; v_reason := 'invalid_price';
      elsif (v_item->>'stock_qty') is not null and (v_item->>'stock_qty') !~ c_num then
        v_status := 'rejected'; v_reason := 'invalid_stock';
      else
        v_cid    := (v_item->>'client_product_id')::uuid;
        v_name   := btrim(v_item->>'name');
        v_price  := (v_item->>'price_mru')::numeric;
        v_track  := (v_item->>'stock_qty') is not null;
        v_stock  := coalesce((v_item->>'stock_qty')::numeric, 0);
        v_active := coalesce((v_item->>'is_active')::boolean, true);
        v_upd    := coalesce(public.try_timestamptz(v_item->>'updated_at'), now());

        select p.id, p.client_updated_at into v_id, v_prev
          from public.products p
         where p.store_id = p_store_id and p.client_product_id = v_cid;

        if v_id is null then
          insert into public.products
            (store_id, client_product_id, name, price_mru, stock_qty, track_stock, is_active, client_updated_at)
          values (p_store_id, v_cid, v_name, v_price, v_stock, v_track, v_active, v_upd)
          on conflict (store_id, client_product_id) where client_product_id is not null do nothing
          returning id into v_id;
          if v_id is not null then
            v_status := 'inserted';
          else
            select p.id into v_id from public.products p
             where p.store_id = p_store_id and p.client_product_id = v_cid;
            v_status := 'duplicate';
          end if;
        elsif v_prev is null or v_upd > v_prev then
          update public.products
             set name = v_name, price_mru = v_price, is_active = v_active, client_updated_at = v_upd,
                 -- el stock solo se fija al activar/desactivar el control; el resto lo mueven los deltas
                 stock_qty   = case when track_stock is distinct from v_track then v_stock else stock_qty end,
                 track_stock = v_track
           where id = v_id;
          v_status := 'updated';
        else
          v_status := 'duplicate'; -- el servidor ya tiene una edición igual o más reciente
        end if;
      end if;
    exception when others then
      v_id := null; v_status := 'rejected'; v_reason := 'error: ' || sqlerrm;
    end;

    v_results := v_results || jsonb_build_object(
      'client_tx_id', v_txid, 'status', v_status, 'reason', v_reason, 'server_id', v_id);
  end loop;

  return jsonb_build_object('results', v_results);
end;
$$;

revoke all on function public.sync_products_batch(uuid, jsonb) from public, anon;
grant execute on function public.sync_products_batch(uuid, jsonb) to authenticated;
