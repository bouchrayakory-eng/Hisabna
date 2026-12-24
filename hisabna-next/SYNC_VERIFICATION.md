# Verificación de la sincronización

## Previo
1. Proyecto Supabase **de prueba** con `supabase/schema.sql` y luego `supabase/sync_customers_orders.sql`.
2. Ejecutar `supabase/verify_sync.sql` en el SQL Editor (sustituyendo los dos uuid de usuario). Debe terminar con
   `NOTICE: OK: ...`; cualquier fallo lanza una excepción con el número de comprobación. Termina en `ROLLBACK`.
   Empieza con un *preflight* que comprueba los permisos del rol `authenticated`; si falla, el mensaje incluye el `GRANT` a ejecutar
   (`GRANT USAGE ON SCHEMA public TO authenticated;` + `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;`
   + `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;`). Antes, confirmar que todas las tablas de `public` tienen RLS activa.
3. `hisabna-next/.env.local` a partir de `.env.example` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
4. Un usuario con una fila en `stores` (`owner_id` = su id). `npm run dev`.

## Checklist en navegador (Chrome DevTools > Network)
Abrir DevTools > Application > IndexedDB > `hisabna-next-offline` > `sync_queue` para ver el estado.

- [ ] **Sin sesión**: la barra muestra "Iniciar sesión", sin errores en consola y sin botón "Sincronizar". Crear un pedido: la cola crece (`pending`).
- [ ] **Login** en `/es/login`: aparece "Sincronizar" y la cola se vacía en orden (peticiones `sync_customers_batch` → `sync_orders_batch` → `sync_ledger_batch`).
- [ ] **Offline** (Network > Offline): importar pedido, cerrarlo a crédito. Contador "pendientes" sube; sin errores; sin llamadas.
- [ ] **Volver online**: sincroniza solo. En `sync_queue`, todo `synced`; `customers`/`orders` con `serverId`.
- [ ] **Slow 3G**: repetir el flujo. No debe haber dos sincronizaciones a la vez (un único lote en vuelo) ni duplicados en Supabase (`select count(*) from ledger_entries`).
- [ ] **Corte a mitad**: con 3G, activar Offline durante `sync_ledger_batch`. Al volver, el reintento (backoff 2s, 4s…) no duplica filas (`attempts` > 0, `lastError` informado).
- [ ] **Recargar offline** con sesión previa: arranca en modo local, sin parpadeo de "Iniciar sesión".
- [ ] **Conflicto**: en Supabase poner un `client_customer_id` que ya exista con otro cliente, o cerrar un pedido en el servidor con otro importe y volver a cerrar. El elemento queda `conflict`, el resto sigue, y la barra muestra "por revisar".
- [ ] **Cerrar sesión**: los datos locales siguen; la cola no se envía hasta volver a entrar.
- [ ] **Otra cuenta/tienda** en el mismo navegador: NO debe sincronizar (la tienda queda fijada en `settings.syncStoreId`) y debe aparecer el aviso "Estos datos son de otra tienda" (es/fr/ar) con dos acciones:
  - "Mantener en local sin sincronizar": el aviso desaparece, la barra añade "Solo local", sin "Sincronizar"; persiste al recargar (`localStorage["hisabna.keepLocal"]`).
  - "Descartar datos locales y usar esta tienda": pide confirmación con el nº de operaciones pendientes; al confirmar se vacían `customers`, `ledger_entries`, `orders`, `products`, `sync_queue` y `settings.syncStoreId` pasa a la tienda nueva; aparece "Sincronizar". Cancelar no borra nada.
- [ ] **Sesión sin tienda**: usuario sin fila en `stores` => aviso "Tu cuenta aún no tiene una tienda", sin "Sincronizar". Crear la fila y pulsar "Reintentar": pasa a sincronizar.
- [ ] **Sin parpadeo del botón**: con sesión y tienda en caché, recargar (con Network > Slow 3G): "Sincronizar" aparece desde el primer pintado, deshabilitado, y se activa al resolver la sesión sin saltos de layout.
- [ ] **Sesión caducada sin red**: iniciar sesión, y en DevTools > Application > Local Storage editar `sb-*-auth-token` poniendo `expires_at` en el pasado (p. ej. 1). Poner Network > Offline y recargar. Esperado: arranca en modo local, sin errores en consola ni redirección, sin "Iniciar sesión" (estado `unknown`), sin botón activo; se puede seguir creando pedidos y la cola crece. Volver online: el cliente renueva el token y sincroniza; si el refresh token también caducó, aparece "Iniciar sesión", los datos locales se conservan y `hisabna.activeStore` se borra.
- [ ] **Dos pestañas**: solo una sincroniza a la vez (Web Locks).
