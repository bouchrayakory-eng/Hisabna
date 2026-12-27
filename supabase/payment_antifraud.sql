-- =====================================================================
-- Hisabna - antifraude de pagos digitales (complementa schema.sql y sync_customers_orders.sql)
-- ESTADO: EJECUTADO el 2026-12-27 en Supabase > SQL Editor (por el propietario).
--
--  1. Estado del pago: status ('pending_verification' | 'verified' | 'rejected'), verified_at, verified_by.
--  2. Número de recibo único por tienda: índice único PARCIAL sobre (store_id, reference_code).
--
-- NOTA DE NOMBRES: en este esquema el "payment_ref" ya existe y se llama `reference_code`
-- (ledger_entries.reference_code, enviado por el cliente como `reference_code`). Se REUTILIZA en lugar de
-- crear una segunda columna duplicada. En la app (IndexedDB) se llama `referenceCode`.
--
-- Seguridad de la migración:
--   * Idempotente (if not exists / create or replace): se puede ejecutar más de una vez.
--   * Filas existentes: status = 'verified' (default), así que NADA cambia para los datos actuales.
--   * Si ya hubiera referencias duplicadas, el paso 3 ABORTA con un mensaje y no se aplica nada a medias
--     (el editor SQL de Supabase ejecuta el script en una sola transacción). Ver "SI FALLA POR DUPLICADOS".
--   * ledger_entries sigue siendo append-only para el cliente: las columnas nuevas NO son actualizables
--     directamente; solo cambian vía sync_payment_updates_batch (SECURITY DEFINER, con comprobación de dueño).
-- Requiere schema.sql aplicado antes (usa try_timestamptz e is_store_owner).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. COLUMNAS
-- ---------------------------------------------------------------------
alter table public.ledger_entries
  add column if not exists status      text not null default 'verified'
    check (status in ('pending_verification', 'verified', 'rejected')),
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by uuid references auth.users (id) on delete set null;

-- (reference_code ya existe: ver nota de nombres arriba.)

-- ---------------------------------------------------------------------
-- 2. NORMALIZACIÓN DE LA REFERENCIA (misma regla que src/lib/paymentRef.ts)
--    NFKC, cifras árabes -> ASCII, sin espacios/invisibles, MAYÚSCULAS; vacío -> NULL.
-- ---------------------------------------------------------------------
create or replace function public.normalize_payment_ref(p text)
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(
    upper(regexp_replace(
      translate(normalize(coalesce(p, ''), NFKC), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'),
      '[\s\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]+', '', 'g'
    )),
    ''
  );
$$;

-- Cinturón y tirantes: aunque alguien inserte directamente (sin pasar por el RPC), la referencia se
-- guarda normalizada, así que el índice único no se puede esquivar con "ab 1" / "AB1" / "ab1".
create or replace function public.ledger_normalize_ref()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.reference_code := public.normalize_payment_ref(new.reference_code);
  return new;
end;
$$;

drop trigger if exists ledger_normalize_ref_trg on public.ledger_entries;
create trigger ledger_normalize_ref_trg
  before insert or update of reference_code on public.ledger_entries
  for each row execute function public.ledger_normalize_ref();

-- Normaliza lo ya guardado (se ejecuta como postgres/owner con BYPASSRLS en el editor de Supabase).
update public.ledger_entries
   set reference_code = public.normalize_payment_ref(reference_code)
 where reference_code is distinct from public.normalize_payment_ref(reference_code);

-- ---------------------------------------------------------------------
-- 3. PRE-COMPROBACIÓN DE DUPLICADOS EXISTENTES
-- ---------------------------------------------------------------------
-- SI FALLA POR DUPLICADOS: el mensaje lista las referencias repetidas. Ejecuta SOLO los pasos 1 y 2 de este
-- archivo, revisa cada grupo y marca como 'rejected' los pagos repetidos que no sean válidos, p. ej.:
--     update public.ledger_entries set status = 'rejected' where id = '<uuid del duplicado>';
-- y vuelve a ejecutar el archivo completo.
do $$
declare
  v_dups text;
begin
  select string_agg(format('tienda %s · ref %s · %s filas', d.store_id, d.reference_code, d.n), E'\n')
    into v_dups
  from (
    select store_id, reference_code, count(*) as n
    from public.ledger_entries
    where reference_code is not null and reference_code <> '' and status <> 'rejected'
    group by store_id, reference_code
    having count(*) > 1
  ) d;

  if v_dups is not null then
    raise exception E'No se puede crear el índice único: hay referencias duplicadas:\n%', v_dups
      using hint = 'Marca los duplicados no válidos como rejected y reejecuta la migración.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. ÍNDICE ÚNICO PARCIAL: una referencia por tienda (los rechazados no cuentan)
-- ---------------------------------------------------------------------
create unique index if not exists ledger_store_payment_ref_uq
  on public.ledger_entries (store_id, reference_code)
  where reference_code is not null
    and reference_code <> ''
    and status <> 'rejected';

-- ---------------------------------------------------------------------
-- 5. sync_ledger_batch: acepta status / verified_at y rechaza referencias duplicadas POR ELEMENTO
--    (motivo 'duplicate_payment_ref') en vez de tumbar el lote con un 23505.
--    Reintentar un lote ya aplicado sigue devolviendo 'duplicate' (la comprobación excluye el propio
--    client_tx_id, y ON CONFLICT (store_id, client_tx_id) se resuelve antes que el índice de referencia).
--    Un cliente antiguo que no envía status => 'verified' (comportamiento previo).
-- ---------------------------------------------------------------------
create or replace function public.sync_ledger_batch(p_store_id uuid, p_entries jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_result jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  if not public.is_store_owner(p_store_id) then
    raise exception 'store not found or access denied' using errcode = '42501';
  end if;

  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception 'p_entries must be a JSON array' using errcode = '22023';
  end if;

  if jsonb_array_length(p_entries) > 500 then
    raise exception 'batch too large (max 500 entries)' using errcode = '22023';
  end if;

  if exists (select 1 from jsonb_array_elements(p_entries) x
             where jsonb_typeof(x) <> 'object') then
    raise exception 'every entry must be a JSON object' using errcode = '22023';
  end if;

  with parsed as (
    select
      row_number() over ()                                       as n,
      e.client_tx_id                                             as raw_id,
      case when e.client_tx_id ~ c_uuid then e.client_tx_id::uuid end as client_tx_id,
      case when e.customer_id  ~ c_uuid then e.customer_id::uuid  end as customer_id,
      e.order_id                                                 as raw_order_id,
      case when e.order_id     ~ c_uuid then e.order_id::uuid     end as order_id,
      e.entry_type,
      case when e.amount_mru ~ '^[0-9]{1,12}(\.[0-9]{1,2})?$'
           then e.amount_mru::numeric(14,2) end                  as amount_mru,
      nullif(e.payment_method, '')                               as payment_method,
      public.normalize_payment_ref(e.reference_code)             as reference_code,
      e.note,
      coalesce(e.needs_review = 'true'::jsonb, false)            as needs_review,
      public.try_timestamptz(e.created_at)                       as created_at,
      coalesce(nullif(e.status, ''), 'verified')                 as status,
      public.try_timestamptz(e.verified_at)                      as verified_at
    from jsonb_to_recordset(p_entries) as e(
      client_tx_id text, customer_id text, order_id text, entry_type text,
      amount_mru text, payment_method text, reference_code text, note text,
      needs_review jsonb, created_at text, status text, verified_at text
    )
  ),
  checked as (
    select
      p.*,
      case
        when p.client_tx_id is null                                   then 'invalid_client_tx_id'
        when p.entry_type is null or p.entry_type not in ('debt','payment') then 'invalid_entry_type'
        when p.amount_mru is null or p.amount_mru <= 0                then 'invalid_amount'
        when p.payment_method is not null
         and p.payment_method not in ('bankily','masrvi','sedad','cash') then 'invalid_payment_method'
        when p.entry_type = 'payment' and p.payment_method is null    then 'payment_method_required'
        when p.status not in ('pending_verification','verified','rejected') then 'invalid_status'
        when p.entry_type = 'debt' and p.status <> 'verified'         then 'invalid_status'
        when c.id is null                                             then 'customer_not_found'
        when p.raw_order_id is not null and o.id is null              then 'order_not_found'
        -- referencia ya usada en el servidor por OTRO asiento no rechazado
        when p.reference_code is not null and p.status <> 'rejected'
         and exists (
           select 1 from public.ledger_entries x
           where x.store_id = p_store_id
             and x.reference_code = p.reference_code
             and x.status <> 'rejected'
             and x.client_tx_id is distinct from p.client_tx_id
         )                                                            then 'duplicate_payment_ref'
      end as reason
    from parsed p
    left join public.customers c
           on c.id = p.customer_id and c.store_id = p_store_id
    left join public.orders o
           on o.id = p.order_id and o.store_id = p_store_id
  ),
  ranked as (   -- repetidos dentro del propio lote: solo el primero se intenta
    select k.*,
           row_number() over (partition by k.client_tx_id order by k.n) as rn
    from checked k
  ),
  flagged as (  -- candidatos a ocupar una referencia
    select r.*,
           (r.reason is null and r.rn = 1 and r.reference_code is not null and r.status <> 'rejected') as holds_ref
    from ranked r
  ),
  refranked as ( -- misma referencia dos veces en el lote: solo la primera
    select f.*,
           row_number() over (partition by (case when f.holds_ref then f.reference_code end) order by f.n) as ref_rn
    from flagged f
  ),
  final_reason as (
    select s.*,
           coalesce(s.reason, case when s.holds_ref and s.ref_rn > 1 then 'duplicate_payment_ref' end) as why
    from refranked s
  ),
  ins as (
    insert into public.ledger_entries
      (store_id, customer_id, order_id, client_tx_id, entry_type, amount_mru,
       payment_method, reference_code, note, created_at, needs_review,
       status, verified_at, verified_by)
    select
      p_store_id, r.customer_id, r.order_id, r.client_tx_id, r.entry_type, r.amount_mru,
      r.payment_method, r.reference_code, r.note,
      least(coalesce(r.created_at, now()), now()),   -- conserva la hora offline, nunca futura
      r.needs_review
        -- pagos digitales sin referencia => revisión manual
        or (r.entry_type = 'payment'
            and r.payment_method in ('bankily','masrvi','sedad')
            and r.reference_code is null),
      r.status,
      case when r.status <> 'pending_verification' and r.verified_at is not null
           then least(r.verified_at, now()) end,
      case when r.status <> 'pending_verification' and r.verified_at is not null
           then (select auth.uid()) end
    from final_reason r
    where r.why is null and r.rn = 1
    on conflict (store_id, client_tx_id) do nothing
    returning client_tx_id
  ),
  final as (
    select
      r.n,
      coalesce(r.client_tx_id::text, r.raw_id) as client_tx_id,
      case
        when r.why is not null  then 'rejected'
        when r.rn > 1           then 'duplicate'
        when i.client_tx_id is not null then 'inserted'
        else 'duplicate'
      end as status,
      r.why as reason
    from final_reason r
    left join ins i on i.client_tx_id = r.client_tx_id and r.rn = 1
  )
  select jsonb_build_object(
    'inserted',   count(*) filter (where status = 'inserted'),
    'duplicates', count(*) filter (where status = 'duplicate'),
    'rejected',   count(*) filter (where status = 'rejected'),
    'results',    coalesce(jsonb_agg(
                    jsonb_build_object('client_tx_id', client_tx_id,
                                       'status', status,
                                       'reason', reason)
                    order by n), '[]'::jsonb)
  )
  into v_result
  from final;

  return v_result;
end;
$$;

revoke all on function public.sync_ledger_batch(uuid, jsonb) from public, anon;
grant execute on function public.sync_ledger_batch(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 6. sync_payment_updates_batch: confirmar / rechazar / corregir referencia de un abono ya enviado
-- ---------------------------------------------------------------------
-- Cada elemento de p_updates:
--   { client_tx_id (uuid de la operación), ledger_client_tx_id (uuid del asiento),
--     status, reference_code, verified_at (ISO) }      -- estado COMPLETO, no un delta
-- Respuesta: { results: [ { client_tx_id, status: 'updated'|'duplicate'|'rejected', reason } ] }
--
-- * Solo se modifica un abono que sigue en 'pending_verification'. Verificado/rechazado es inmutable.
-- * Idempotente: reenviar la misma operación devuelve 'duplicate'; una operación "pendiente" obsoleta contra
--   un abono ya resuelto también (queda superada), nunca un error.
-- * verified_by = auth.uid() lo fija el SERVIDOR (no se confía en un id enviado por el cliente).
-- * SECURITY DEFINER: así el cliente NO necesita UPDATE sobre ledger_entries. Por eso se valida el dueño
--   explícitamente y se filtra siempre por store_id.
create or replace function public.sync_payment_updates_batch(p_store_id uuid, p_updates jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_item    jsonb;
  v_results jsonb := '[]'::jsonb;
  v_txid    text;
  v_led     uuid;
  v_status  text;
  v_ref     text;
  v_vat     timestamptz;
  v_row     public.ledger_entries%rowtype;
  v_out     text;
  v_reason  text;
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not public.is_store_owner(p_store_id) then
    raise exception 'store not found or access denied' using errcode = '42501';
  end if;
  if p_updates is null or jsonb_typeof(p_updates) <> 'array' then
    raise exception 'p_updates must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_updates) > 500 then
    raise exception 'batch too large (max 500 entries)' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_updates) loop
    v_out := null;
    v_reason := null;
    v_txid := case when jsonb_typeof(v_item) = 'object' then v_item->>'client_tx_id' end;
    v_led := case when jsonb_typeof(v_item) = 'object' and (v_item->>'ledger_client_tx_id') ~ c_uuid
                  then (v_item->>'ledger_client_tx_id')::uuid end;
    v_status := case when jsonb_typeof(v_item) = 'object' then v_item->>'status' end;
    v_ref := case when jsonb_typeof(v_item) = 'object' then public.normalize_payment_ref(v_item->>'reference_code') end;
    v_vat := case when jsonb_typeof(v_item) = 'object' then public.try_timestamptz(v_item->>'verified_at') end;

    if v_txid is null or v_led is null then
      v_reason := 'invalid_client_tx_id';
    elsif v_status is null or v_status not in ('pending_verification', 'verified', 'rejected') then
      v_reason := 'invalid_status';
    else
      select * into v_row
      from public.ledger_entries
      where store_id = p_store_id and client_tx_id = v_led
      for update;

      if not found then
        v_reason := 'entry_not_found';
      elsif v_row.entry_type <> 'payment' then
        v_reason := 'not_a_payment';
      elsif v_row.status = v_status and v_row.reference_code is not distinct from v_ref then
        v_out := 'duplicate';                       -- ya aplicado (reintento)
      elsif v_row.status <> 'pending_verification' then
        if v_status = 'pending_verification' then
          v_out := 'duplicate';                     -- operación obsoleta: ya superada por una resolución
        else
          v_reason := 'invalid_transition';
        end if;
      elsif v_ref is not null and v_status <> 'rejected' and exists (
              select 1 from public.ledger_entries x
              where x.store_id = p_store_id
                and x.reference_code = v_ref
                and x.status <> 'rejected'
                and x.id <> v_row.id) then
        v_reason := 'duplicate_payment_ref';
      else
        begin
          update public.ledger_entries
             set status         = v_status,
                 reference_code = v_ref,
                 verified_at    = case when v_status <> 'pending_verification'
                                       then least(coalesce(v_vat, now()), now()) end,
                 verified_by    = case when v_status <> 'pending_verification'
                                       then (select auth.uid()) end
           where id = v_row.id and store_id = p_store_id;
          v_out := 'updated';
        exception when unique_violation then        -- carrera con otro dispositivo
          v_reason := 'duplicate_payment_ref';
        end;
      end if;
    end if;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'client_tx_id', coalesce(v_txid, ''),
      'status',       case when v_reason is not null then 'rejected' else v_out end,
      'reason',       v_reason));
  end loop;

  return jsonb_build_object('results', v_results);
end;
$$;

revoke all on function public.sync_payment_updates_batch(uuid, jsonb) from public, anon;
grant execute on function public.sync_payment_updates_batch(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 7. COMPROBACIÓN RÁPIDA (solo lectura)
-- ---------------------------------------------------------------------
-- select column_name, data_type, column_default
--   from information_schema.columns
--  where table_schema = 'public' and table_name = 'ledger_entries'
--    and column_name in ('status', 'verified_at', 'verified_by', 'reference_code');
-- select indexdef from pg_indexes where indexname = 'ledger_store_payment_ref_uq';
