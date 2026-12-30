-- Teléfono Bankily de la tienda (opcional). Se incluye en los recordatorios por WhatsApp.
-- ESTADO: EJECUTADO el 2026-12-30 en Supabase > SQL Editor (por el propietario).
-- Idempotente. RLS ya cubre la tabla por owner_id; no hace falta política nueva.
alter table public.stores
  add column if not exists bankily_phone text;
