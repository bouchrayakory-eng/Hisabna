import { getSupabase } from "./client";

/** Usuario de la sesión actual, si la hay (offline getSession lee el almacenamiento local). */
export async function currentUserId(): Promise<string | undefined> {
  const sb = getSupabase();
  if (!sb) return undefined;
  try {
    const { data } = await sb.auth.getSession();
    return data.session?.user.id;
  } catch {
    return undefined;
  }
}
