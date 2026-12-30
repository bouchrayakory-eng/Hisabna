-- =====================================================================
-- HISABNA · Auditoría previa al lanzamiento (Supabase > SQL Editor)
-- ESTADO: EJECUTADO el 2026-12-30 en Supabase > SQL Editor (por el propietario).
--
-- Contiene:
--   PARTE A: una única sentencia de endurecimiento (idempotente, segura): FORCE RLS en audit_log, igual que el
--            resto de tablas (schema.sql). No cambia ningún acceso de usuarios autenticados.
--   PARTE B: comprobaciones de SOLO LECTURA. Ejecútalas una a una y compara con "Esperado".
--            Cualquier fila con ok = false requiere acción.
-- =====================================================================

-- ---------------------------------------------------------------------
-- PARTE A · endurecimiento
-- ---------------------------------------------------------------------
alter table public.audit_log force row level security;

-- ---------------------------------------------------------------------
-- PARTE B · comprobaciones (solo lectura)
-- ---------------------------------------------------------------------

-- B1. RLS activado Y forzado. Esperado: 7 filas, todas ok = true.
select c.relname as tabla, c.relrowsecurity as rls, c.relforcerowsecurity as forzado,
       (c.relrowsecurity and c.relforcerowsecurity) as ok
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public'
   and c.relname in ('stores','customers','products','orders','ledger_entries','audit_log','product_stock_moves')
 order by 1;

-- B2. Índice único de payment_ref por tienda (bloqueo 23505 EN BASE DE DATOS).
--     Esperado: 1 fila con ok = true (único, sobre (store_id, reference_code) y excluyendo 'rejected').
select indexname, indexdef,
       (indexdef ilike '%unique%' and indexdef ilike '%(store_id, reference_code)%' and indexdef ilike '%rejected%') as ok
  from pg_indexes
 where schemaname = 'public' and indexname = 'ledger_store_payment_ref_uq';

-- B3. Índices únicos de idempotencia por tienda (client_*_id / client_tx_id). Esperado: al menos una fila por
--     cada tabla: customers, orders, ledger_entries, products y product_stock_moves.
select tablename, indexname
  from pg_indexes
 where schemaname = 'public'
   and tablename in ('customers','orders','ledger_entries','products','product_stock_moves')
   and indexdef ilike '%unique%'
   and indexdef ilike '%store_id%'
 order by 1, 2;

-- B4. Columnas que usa la app. Esperado: 12 filas.
select table_name, column_name from information_schema.columns
 where table_schema = 'public' and (
   (table_name = 'ledger_entries' and column_name in ('status','verified_at','verified_by','reference_code')) or
   (table_name = 'products'       and column_name in ('client_product_id','client_updated_at','track_stock')) or
   (table_name = 'customers'      and column_name = 'client_customer_id') or
   (table_name = 'orders'         and column_name in ('client_order_id','source_id')) or
   (table_name = 'stores'         and column_name = 'bankily_phone')
 ) order by 1, 2;

-- B5. Funciones RPC y permisos. Esperado: 7 filas; anon_puede_ejecutar = false y auth_puede_ejecutar = true.
select p.proname as funcion,
       has_function_privilege('anon', p.oid, 'execute')          as anon_puede_ejecutar,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_puede_ejecutar
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('sync_customers_batch','sync_orders_batch','sync_ledger_batch','sync_payment_updates_batch',
                     'sync_products_batch','sync_stock_deltas_batch','is_store_owner')
 order by 1;

-- B6. Políticas RLS: todas restringidas al dueño de la tienda. Esperado: ninguna fila con restringida = false
--     (una política "using (true)" sería un agujero).
select tablename, policyname, cmd,
       (coalesce(qual, '') ilike '%is_store_owner%' or coalesce(with_check, '') ilike '%is_store_owner%'
        or coalesce(qual, '') ilike '%owner_id%') as restringida
  from pg_policies
 where schemaname = 'public'
 order by tablename, policyname;

-- B7. audit_log append-only. Esperado: authenticated solo SELECT e INSERT; ninguna fila para anon.
select grantee, privilege_type from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'audit_log' and grantee in ('anon','authenticated')
 order by 1, 2;

-- B8. Filas sin tienda (store_id es NOT NULL; esto lo confirma). Esperado: todos 0.
select (select count(*) from public.customers      where store_id is null) as clientes_sin_tienda,
       (select count(*) from public.products       where store_id is null) as productos_sin_tienda,
       (select count(*) from public.orders         where store_id is null) as pedidos_sin_tienda,
       (select count(*) from public.ledger_entries where store_id is null) as asientos_sin_tienda;

-- B9. Referencias de pago duplicadas ya existentes (no rechazadas). Esperado: 0 filas.
select store_id, reference_code, count(*) as n
  from public.ledger_entries
 where reference_code is not null and reference_code <> '' and status <> 'rejected'
 group by store_id, reference_code having count(*) > 1;
