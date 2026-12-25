-- Teléfono Bankily de la tienda (opcional). Se incluye en los recordatorios por WhatsApp.
-- Idempotente. RLS ya cubre la tabla por owner_id; no hace falta política nueva.
alter table public.stores
  add column if not exists bankily_phone text;
