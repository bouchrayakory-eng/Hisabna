-- =====================================================================
-- Hisabna - registro de auditoría de borrados / archivados (audit_log)
--
--  ESTADO: EJECUTADO el 2026-12-26 en el editor SQL de Supabase (por la persona responsable del proyecto).
--  Es idempotente: volver a ejecutarlo es seguro. Si la tabla no existe en otro entorno (staging, local),
--  la app funciona igual: los registros quedan en el dispositivo (IndexedDB, tabla audit_log) y se suben
--  solos cuando la tabla exista.
--
-- Qué hace:
--   * Tabla audit_log: quién borró/archivó qué, cuándo y con qué datos clave (summary_json).
--   * Índices para listar por tienda (reciente primero), filtrar por tipo y buscar por entidad.
--   * RLS por dueño de la tienda (is_store_owner -> stores.owner_id, definida en schema.sql):
--     solo el dueño lee e inserta.
--   * Append-only: NO hay políticas de UPDATE ni DELETE y además se revocan esos privilegios.
--
-- Idempotente (if not exists / drop policy if exists): se puede ejecutar más de una vez.
-- Requiere schema.sql aplicado antes (usa public.stores e is_store_owner).
-- El cliente genera el id (uuid) y sube con INSERT ... ON CONFLICT DO NOTHING, así que reenviar no duplica.
-- =====================================================================

create table if not exists public.audit_log (
  id            uuid primary key,
  store_id      uuid not null references public.stores (id) on delete cascade,
  -- Usuario que ejecutó la acción. Si se borra su cuenta el registro se conserva (set null).
  actor_user_id uuid references auth.users (id) on delete set null,
  entity_type   text not null check (entity_type in ('product', 'customer', 'order', 'payment')),
  -- Id local (uuid del cliente) de la entidad: texto porque puede no coincidir con el id del servidor.
  entity_id     text not null check (char_length(entity_id) between 1 and 64),
  action        text not null check (action in ('soft_delete', 'delete')),
  -- Datos clave legibles (nombre, importe, referencia...). Objeto plano y acotado en tamaño.
  summary_json  jsonb not null default '{}'::jsonb
    check (jsonb_typeof(summary_json) = 'object' and pg_column_size(summary_json) <= 4096),
  created_at    timestamptz not null default now()
);

-- Lista de la tienda, lo más reciente primero (vista de historial).
create index if not exists audit_log_store_created_idx
  on public.audit_log (store_id, created_at desc);
-- Filtro por tipo dentro de la tienda.
create index if not exists audit_log_store_type_created_idx
  on public.audit_log (store_id, entity_type, created_at desc);
-- "¿Qué se hizo con esta entidad?"
create index if not exists audit_log_store_entity_idx
  on public.audit_log (store_id, entity_type, entity_id);

alter table public.audit_log enable row level security;

drop policy if exists audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log for select to authenticated
  using (public.is_store_owner(store_id));

-- Solo en tiendas propias y sin suplantar a otro usuario como autor.
drop policy if exists audit_log_insert on public.audit_log;
create policy audit_log_insert on public.audit_log for insert to authenticated
  with check (
    public.is_store_owner(store_id)
    and (actor_user_id is null or actor_user_id = (select auth.uid()))
  );

-- Sin políticas de update/delete = denegado por RLS; se revoca también a nivel de privilegios (cinturón y tirantes).
revoke all on public.audit_log from anon;
revoke update, delete, truncate on public.audit_log from authenticated;
grant select, insert on public.audit_log to authenticated;
