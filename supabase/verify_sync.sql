-- =====================================================================
-- Verificación de sync_customers_batch / sync_orders_batch + RLS.
-- Ejecutar en el SQL Editor de Supabase de un proyecto de PRUEBA, tras schema.sql y
-- sync_customers_orders.sql. Todo corre en una transacción que termina en ROLLBACK
-- (no deja datos). Un fallo lanza EXCEPTION con el nombre de la comprobación.
--
-- Requisito: dos usuarios reales de auth.users (Dashboard > Authentication > Add user).
-- Sustituye los dos uuid de abajo.
-- =====================================================================
begin;

-- Preflight: el rol `authenticated` (el que usa la app) necesita permisos base. Si faltan, las
-- pruebas fallarían con un "permission denied" confuso; aquí se falla con la solución explícita.
-- No se conceden permisos aquí a propósito: así se detecta si el proyecto real también los necesita.
do $$
declare t text;
begin
  if not has_schema_privilege('authenticated', 'public', 'USAGE') then
    raise exception 'PREFLIGHT: falta USAGE en schema public para authenticated. Ejecuta: GRANT USAGE ON SCHEMA public TO authenticated;';
  end if;
  foreach t in array array['stores', 'customers', 'orders', 'ledger_entries'] loop
    if to_regclass('public.' || t) is null then
      raise exception 'PREFLIGHT: no existe public.% (¿schema.sql / sync_customers_orders.sql aplicados?)', t;
    end if;
    if not has_table_privilege('authenticated', 'public.' || t, 'SELECT') then
      raise exception 'PREFLIGHT: authenticated sin permisos sobre public.%. Ejecuta: GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated; GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;', t;
    end if;
  end loop;
end;
$$;

do $$
declare
  ua constant uuid := 'ca8ad347-4ba6-4866-8b2e-b08509a97f18';  -- <- usuario A (dueño de la tienda A)
  ub constant uuid := 'dba1e960-062a-46ad-8581-8a579c1846b7';  -- <- usuario B (dueño de la tienda B)
  sa uuid; sb uuid;
  cid constant uuid := '11111111-1111-1111-1111-111111111111'; -- client_customer_id
  oid constant uuid := '22222222-2222-2222-2222-222222222222'; -- client_order_id
  r jsonb; r2 jsonb; srv_c uuid; srv_o uuid; n int;
begin
  -- Alta de tiendas como cada dueño (cumple la RLS de stores).
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.stores (owner_id, name) values (ua, 'Tienda A') returning id into sa;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.stores (owner_id, name) values (ub, 'Tienda B') returning id into sb;
  reset role;

  -- ===== Como usuario A =====
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1) customers: idempotente por (store_id, client_customer_id)
  r := public.sync_customers_batch(sa, jsonb_build_array(jsonb_build_object(
         'client_tx_id', cid, 'client_customer_id', cid, 'name', 'Ana', 'phone', '22244010203')));
  assert r->'results'->0->>'status' = 'inserted', '1a: primer envio debe ser inserted: ' || r::text;
  srv_c := (r->'results'->0->>'server_id')::uuid;
  r2 := public.sync_customers_batch(sa, jsonb_build_array(jsonb_build_object(
         'client_tx_id', cid, 'client_customer_id', cid, 'name', 'Ana', 'phone', '22244010203')));
  assert r2->'results'->0->>'status' = 'duplicate', '1b: reenvio debe ser duplicate';
  assert (r2->'results'->0->>'server_id')::uuid = srv_c, '1c: mismo server_id en el reenvio';
  select count(*) into n from public.customers where store_id = sa and client_customer_id = cid;
  assert n = 1, '1d: exactamente 1 fila de cliente';

  -- 2) un elemento invalido no tumba el lote
  r := public.sync_customers_batch(sa, jsonb_build_array(
         jsonb_build_object('client_tx_id', 'x', 'client_customer_id', 'no-uuid', 'name', 'Mal'),
         jsonb_build_object('client_tx_id', cid, 'client_customer_id', cid, 'name', 'Ana')));
  assert r->'results'->0->>'status' = 'rejected' and r->'results'->1->>'status' = 'duplicate', '2: rejected + duplicate en el mismo lote';

  -- 3) orders: alta -> reenvio -> cierre -> reenvio -> alta tardia -> cierre distinto
  r := public.sync_orders_batch(sa, jsonb_build_array(jsonb_build_object(
         'client_tx_id', gen_random_uuid(), 'client_order_id', oid, 'customer_id', srv_c, 'status', 'pending',
         'total_mru', 1200, 'paid_mru', 0, 'items', '[]'::jsonb, 'buyer_name', 'Ana', 'buyer_phone', '22244010203')));
  assert r->'results'->0->>'status' = 'inserted', '3a: alta de pedido inserted: ' || r::text;
  srv_o := (r->'results'->0->>'server_id')::uuid;

  r := public.sync_orders_batch(sa, jsonb_build_array(jsonb_build_object(
         'client_tx_id', gen_random_uuid(), 'client_order_id', oid, 'customer_id', srv_c, 'status', 'pending',
         'total_mru', 1200, 'paid_mru', 0, 'items', '[]'::jsonb)));
  assert r->'results'->0->>'status' = 'duplicate', '3b: reenvio del alta = duplicate';

  r := public.sync_orders_batch(sa, jsonb_build_array(jsonb_build_object(
         'client_tx_id', gen_random_uuid(), 'client_order_id', oid, 'customer_id', srv_c, 'status', 'completed',
         'total_mru', 1200, 'paid_mru', 500, 'settlement', 'partial', 'payment_method', 'cash', 'items', '[]'::jsonb,
         'closed_at', now())));
  assert r->'results'->0->>'status' = 'updated', '3c: cierre = updated';

  r := public.sync_orders_batch(sa, jsonb_build_array(jsonb_build_object(
         'client_tx_id', gen_random_uuid(), 'client_order_id', oid, 'customer_id', srv_c, 'status', 'completed',
         'total_mru', 1200, 'paid_mru', 500, 'settlement', 'partial', 'payment_method', 'cash', 'items', '[]'::jsonb)));
  assert r->'results'->0->>'status' = 'duplicate', '3d: reenvio del cierre = duplicate';

  r := public.sync_orders_batch(sa, jsonb_build_array(jsonb_build_object(
         'client_tx_id', gen_random_uuid(), 'client_order_id', oid, 'customer_id', srv_c, 'status', 'pending',
         'total_mru', 1200, 'paid_mru', 0, 'items', '[]'::jsonb)));
  assert r->'results'->0->>'status' = 'duplicate', '3e: alta tardia no retrocede un pedido cerrado';
  assert (select status from public.orders where id = srv_o) = 'completed', '3e: sigue completed';

  r := public.sync_orders_batch(sa, jsonb_build_array(jsonb_build_object(
         'client_tx_id', gen_random_uuid(), 'client_order_id', oid, 'customer_id', srv_c, 'status', 'completed',
         'total_mru', 1200, 'paid_mru', 900, 'items', '[]'::jsonb)));
  assert r->'results'->0->>'status' = 'rejected' and r->'results'->0->>'reason' = 'order_already_closed',
         '3f: cierre con importes distintos = rejected order_already_closed';

  -- 4) alta de un pedido nuevo en un lote simple
  r := public.sync_orders_batch(sa, jsonb_build_array(
         jsonb_build_object('client_tx_id', gen_random_uuid(), 'client_order_id', gen_random_uuid(), 'customer_id', srv_c,
           'status', 'pending', 'total_mru', 10, 'paid_mru', 0, 'items', '[]'::jsonb)));
  assert r->'results'->0->>'status' = 'inserted', '4: lote simple inserted';

  -- 5) cliente inexistente / de otra tienda
  r := public.sync_orders_batch(sa, jsonb_build_array(jsonb_build_object(
         'client_tx_id', gen_random_uuid(), 'client_order_id', gen_random_uuid(), 'customer_id', gen_random_uuid(),
         'status', 'pending', 'total_mru', 10, 'paid_mru', 0, 'items', '[]'::jsonb)));
  assert r->'results'->0->>'reason' = 'customer_not_found', '5: customer_not_found';

  -- 6) el ledger existente acepta cliente+pedido del servidor
  r := public.sync_ledger_batch(sa, jsonb_build_array(jsonb_build_object(
         'client_tx_id', gen_random_uuid(), 'customer_id', srv_c, 'order_id', srv_o,
         'entry_type', 'debt', 'amount_mru', 1200)));
  assert r->'results'->0->>'status' = 'inserted', '6: ledger inserted: ' || r::text;
  reset role;

  -- ===== RLS: usuario B =====
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.customers;
  assert n = 0, 'RLS-1: B no ve clientes de A';
  select count(*) into n from public.orders;
  assert n = 0, 'RLS-2: B no ve pedidos de A';

  begin
    perform public.sync_customers_batch(sa, '[]'::jsonb);
    raise exception 'RLS-3: B pudo llamar sync_customers_batch sobre la tienda de A';
  exception when insufficient_privilege then null; end;
  begin
    perform public.sync_orders_batch(sa, '[]'::jsonb);
    raise exception 'RLS-4: B pudo llamar sync_orders_batch sobre la tienda de A';
  exception when insufficient_privilege then null; end;

  -- Aislamiento entre tenants: el cliente de A no existe para la tienda B.
  r := public.sync_orders_batch(sb, jsonb_build_array(jsonb_build_object(
         'client_tx_id', gen_random_uuid(), 'client_order_id', gen_random_uuid(), 'customer_id', srv_c,
         'status', 'pending', 'total_mru', 10, 'paid_mru', 0, 'items', '[]'::jsonb)));
  assert r->'results'->0->>'reason' = 'customer_not_found', 'RLS-5: B no puede colgar pedidos de clientes de A';
  reset role;

  -- ===== anon no puede ejecutar los RPC =====
  set local role anon;
  begin
    perform public.sync_customers_batch(sa, '[]'::jsonb);
    raise exception 'RLS-6: anon pudo ejecutar sync_customers_batch';
  exception when insufficient_privilege then null; end;
  begin
    perform public.sync_orders_batch(sa, '[]'::jsonb);
    raise exception 'RLS-7: anon pudo ejecutar sync_orders_batch';
  exception when insufficient_privilege then null; end;
  reset role;

  raise notice 'OK: todas las comprobaciones de sync pasaron';
end;
$$;

rollback;  -- no persiste nada
