import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null | undefined;

/**
 * Cliente perezoso (nunca en render de servidor). Devuelve null si faltan las variables:
 * la app sigue funcionando en modo local, sin errores.
 * Las variables deben referenciarse literalmente para que Next las inyecte en el bundle.
 */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  client =
    url && key
      ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } })
      : null;
  return client;
}
