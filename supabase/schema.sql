-- =====================================================================
-- Hisabna - esquema PostgreSQL / Supabase
-- ESTADO: EJECUTADO (esquema base, anterior al 2026-12-26) en Supabase > SQL Editor. NO volver a ejecutar:
-- crea las tablas sin "if not exists".
-- Modelo: stores, customers, products, orders, ledger_entries
-- Incluye: índices, RLS estricta por owner_id y RPC idempotente de sync.
-- =====================================================================

create extension if not exists pgcrypto;  -- gen_random_uuid() (ya viene en PG13+)

-- ---------------------------------------------------------------------
-- 1. TABLAS
-- ---------------------------------------------------------------------

create table public.stores (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  name       text not null check (length(btrim(name)) > 0),
  locale     text not null default 'ar',
  currency   text not null default 'MRU',
  created_at timestamptz not null default now()
);

create table public.customers (
  id         uuid primary key default gen_random_uuid(),
  store_id   uuid not null references public.stores (id) on delete cascade,
  name       text not null check (length(btrim(name)) > 0),
  phone      text,
  notes      text,
  updated_at timestamptz not null default now(),
  -- Permite FKs compuestas (id, store_id): garantiza que nadie referencie
  -- un cliente de OTRA tienda.
  unique (id, store_id)
);

create table public.products (
  id        uuid primary key default gen_random_uuid(),
  store_id  uuid not null references public.stores (id) on delete cascade,
  name      text not null check (length(btrim(name)) > 0),
  price_mru numeric(14,2) not null check (price_mru >= 0),
  stock_qty numeric(14,3) not null default 0,   -- admite venta por peso/litro
  is_active boolean not null default true
);

create table public.orders (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null references public.stores (id) on delete cascade,
  customer_id uuid,
  status      text not null default 'pending'
              check (status in ('pending', 'completed', 'cancelled')),
  total_mru   numeric(14,2) not null default 0 check (total_mru >= 0),
  items_json  jsonb not null default '[]'::jsonb
              check (jsonb_typeof(items_json) = 'array'),
  created_at  timestamptz not null default now(),
  unique (id, store_id),
  foreign key (customer_id, store_id)
    references public.customers (id, store_id) on delete restrict
);

create table public.ledger_entries (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null references public.stores (id) on delete cascade,
  customer_id    uuid not null,
  order_id       uuid,
  client_tx_id   uuid not null,
  entry_type     text not null check (entry_type in ('debt', 'payment')),
  amount_mru     numeric(14,2) not null check (amount_mru > 0),
  payment_method text check (payment_method in ('bankily', 'masrvi', 'sedad', 'cash')),
  reference_code text,
  note           text,
  created_at     timestamptz not null default now(),
  needs_review   boolean not null default false,

  -- Idempotencia: el mismo client_tx_id no se puede registrar dos veces en
  -- una tienda. (Compuesto con store_id para que un id de otro tenant nunca
  -- bloquee ni "descarte en silencio" un movimiento legítimo.)
  unique (store_id, client_tx_id),

  -- Un pago siempre indica el método; una deuda no.
  check (entry_type = 'debt' or payment_method is not null),

  -- Misma tienda para cliente y pedido. MATCH SIMPLE: si order_id es NULL
  -- la FK no se evalúa.
  foreign key (customer_id, store_id)
    references public.customers (id, store_id) on delete restrict,
  foreign key (order_id, store_id)
    references public.orders (id, store_id) on delete restrict
);

-- ---------------------------------------------------------------------
-- 2. ÍNDICES
-- ---------------------------------------------------------------------

create index stores_owner_idx          on public.stores (owner_id);

create index customers_store_name_idx  on public.customers (store_id, lower(name));
create index customers_store_phone_idx on public.customers (store_id, phone)
  where phone is not null;
create index customers_store_upd_idx   on public.customers (store_id, updated_at);

create index products_store_active_idx on public.products (store_id, name)
  where is_active;

create index orders_store_created_idx  on public.orders (store_id, created_at desc);
create index orders_customer_idx       on public.orders (store_id, customer_id, created_at desc);

create index ledger_customer_idx       on public.ledger_entries (store_id, customer_id, created_at desc);
create index ledger_store_created_idx  on public.ledger_entries (store_id, created_at desc);
create index ledger_order_idx          on public.ledger_entries (store_id, order_id)
  where order_id is not null;
create index ledger_review_idx         on public.ledger_entries (store_id)
  where needs_review;
-- (store_id, client_tx_id) ya está indexado por la restricción UNIQUE.

-- ---------------------------------------------------------------------
-- 3. TRIGGER updated_at (para sync incremental de clientes)
-- ---------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger customers_set_updated_at
  before update on public.customers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (estricta por owner_id)
-- ---------------------------------------------------------------------

-- Helper: ¿la tienda pertenece al usuario autenticado?
-- SECURITY DEFINER para no depender de las políticas de stores y evitar
-- recursión; solo devuelve boolean y filtra por auth.uid().
create or replace function public.is_store_owner(p_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.stores s
    where s.id = p_store_id
      and s.owner_id = (select auth.uid())
  );
$$;

revoke all on function public.is_store_owner(uuid) from public, anon;
grant execute on function public.is_store_owner(uuid) to authenticated;

alter table public.stores         enable row level security;
alter table public.customers      enable row level security;
alter table public.products       enable row level security;
alter table public.orders         enable row level security;
alter table public.ledger_entries enable row level security;
-- FORCE: ni siquiera el owner de la tabla se salta RLS (service_role sí).
alter table public.stores         force row level security;
alter table public.customers      force row level security;
alter table public.products       force row level security;
alter table public.orders         force row level security;
alter table public.ledger_entries force row level security;

-- Privilegios: anon no toca nada; authenticated solo lo necesario.
revoke all on public.stores, public.customers, public.products,
              public.orders, public.ledger_entries from anon;
-- El libro mayor es append-only: sin DELETE y solo se pueden editar
-- los campos de revisión.
revoke delete, update on public.ledger_entries from authenticated;
grant  update (needs_review, note) on public.ledger_entries to authenticated;

-- stores
create policy stores_select on public.stores for select to authenticated
  using (owner_id = (select auth.uid()));
create policy stores_insert on public.stores for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy stores_update on public.stores for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy stores_delete on public.stores for delete to authenticated
  using (owner_id = (select auth.uid()));

-- customers
create policy customers_select on public.customers for select to authenticated
  using (public.is_store_owner(store_id));
create policy customers_insert on public.customers for insert to authenticated
  with check (public.is_store_owner(store_id));
create policy customers_update on public.customers for update to authenticated
  using (public.is_store_owner(store_id))
  with check (public.is_store_owner(store_id));
create policy customers_delete on public.customers for delete to authenticated
  using (public.is_store_owner(store_id));

-- products
create policy products_select on public.products for select to authenticated
  using (public.is_store_owner(store_id));
create policy products_insert on public.products for insert to authenticated
  with check (public.is_store_owner(store_id));
create policy products_update on public.products for update to authenticated
  using (public.is_store_owner(store_id))
  with check (public.is_store_owner(store_id));
create policy products_delete on public.products for delete to authenticated
  using (public.is_store_owner(store_id));

-- orders
create policy orders_select on public.orders for select to authenticated
  using (public.is_store_owner(store_id));
create policy orders_insert on public.orders for insert to authenticated
  with check (public.is_store_owner(store_id));
create policy orders_update on public.orders for update to authenticated
  using (public.is_store_owner(store_id))
  with check (public.is_store_owner(store_id));
create policy orders_delete on public.orders for delete to authenticated
  using (public.is_store_owner(store_id));

-- ledger_entries (sin política de DELETE => nadie puede borrar)
create policy ledger_select on public.ledger_entries for select to authenticated
  using (public.is_store_owner(store_id));
create policy ledger_insert on public.ledger_entries for insert to authenticated
  with check (public.is_store_owner(store_id));
create policy ledger_update on public.ledger_entries for update to authenticated
  using (public.is_store_owner(store_id))
  with check (public.is_store_owner(store_id));

-- ---------------------------------------------------------------------
-- 5. RPC IDEMPOTENTE: sync por lote desde la cola offline
-- ---------------------------------------------------------------------
-- Uso (supabase-js):
--   supabase.rpc('sync_ledger_batch', { p_store_id, p_entries: [...] })
--
-- Cada elemento de p_entries:
--   { client_tx_id (uuid, obligatorio), customer_id (uuid), order_id (uuid|null),
--     entry_type ('debt'|'payment'), amount_mru (>0, máx. 2 decimales),
--     payment_method ('bankily'|'masrvi'|'sedad'|'cash'|null),
--     reference_code, note, needs_review (bool), created_at (ISO, hora offline) }
--
-- Respuesta:
--   { inserted, duplicates, rejected,
--     results: [ { client_tx_id, status: 'inserted'|'duplicate'|'rejected', reason } ] }
--
-- * Reintentar el mismo lote es seguro: lo ya guardado vuelve como 'duplicate'.
--   El cliente debe sacar de la cola 'inserted' y 'duplicate'.
-- * Un elemento inválido se devuelve como 'rejected' sin tumbar el lote
--   (así un movimiento corrupto no bloquea la cola para siempre).
-- * SECURITY INVOKER: la RLS se aplica igualmente al INSERT.

-- Cast tolerante: devuelve NULL en vez de lanzar error.
create or replace function public.try_timestamptz(p text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
  return p::timestamptz;
exception when others then
  return null;
end;
$$;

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
      nullif(btrim(e.reference_code), '')                        as reference_code,
      e.note,
      coalesce(e.needs_review = 'true'::jsonb, false)            as needs_review,
      public.try_timestamptz(e.created_at)                       as created_at
    from jsonb_to_recordset(p_entries) as e(
      client_tx_id text, customer_id text, order_id text, entry_type text,
      amount_mru text, payment_method text, reference_code text, note text,
      needs_review jsonb, created_at text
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
        when c.id is null                                             then 'customer_not_found'
        when p.raw_order_id is not null and o.id is null              then 'order_not_found'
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
  ins as (
    insert into public.ledger_entries
      (store_id, customer_id, order_id, client_tx_id, entry_type, amount_mru,
       payment_method, reference_code, note, created_at, needs_review)
    select
      p_store_id, r.customer_id, r.order_id, r.client_tx_id, r.entry_type, r.amount_mru,
      r.payment_method, r.reference_code, r.note,
      least(coalesce(r.created_at, now()), now()),   -- conserva la hora offline, nunca futura
      r.needs_review
        -- pagos digitales sin referencia => revisión manual
        or (r.entry_type = 'payment'
            and r.payment_method in ('bankily','masrvi','sedad')
            and r.reference_code is null)
    from ranked r
    where r.reason is null and r.rn = 1
    on conflict (store_id, client_tx_id) do nothing
    returning client_tx_id
  ),
  final as (
    select
      r.n,
      coalesce(r.client_tx_id::text, r.raw_id) as client_tx_id,
      case
        when r.reason is not null then 'rejected'
        when r.rn > 1             then 'duplicate'
        when i.client_tx_id is not null then 'inserted'
        else 'duplicate'
      end as status,
      r.reason
    from ranked r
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
-- 5. GRANTS DE public PARA authenticated
-- RLS filtra FILAS, pero antes hace falta el privilegio sobre la tabla.
-- Un proyecto Supabase nuevo puede no conceder estos privilegios por defecto
-- (síntoma: "permission denied for table ..." aunque la política sea correcta).
-- Idempotente. Va al final para no deshacer los revoke de arriba.
-- ---------------------------------------------------------------------
grant usage on schema public to authenticated;

grant select, insert, update, delete on public.stores    to authenticated;
grant select, insert, update, delete on public.customers to authenticated;
grant select, insert, update, delete on public.products  to authenticated;
grant select, insert, update, delete on public.orders    to authenticated;

-- ledger_entries es append-only: NO conceder UPDATE/DELETE a nivel de tabla.
-- El UPDATE por columnas (needs_review, note) ya se concedió arriba.
grant select, insert on public.ledger_entries to authenticated;
