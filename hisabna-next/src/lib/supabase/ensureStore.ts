/** Acceso mínimo a la tabla stores (inyectable para tests; RLS limita todo al owner). */
export type StoresApi = {
  listIds: (userId: string) => Promise<string[]>;
  insert: (row: { owner_id: string; name: string }) => Promise<void>;
};

export type EnsureStoreResult = "created" | "already_linked";

/**
 * Vincula una tienda al usuario autenticado. Acción explícita del usuario (nunca automática).
 * Si ya existe una tienda de ese owner no crea otra: evita duplicados por doble tap o carrera.
 * Los errores se propagan para mostrarlos en la UI.
 */
export async function ensureStore(userId: string, name: string, api: StoresApi): Promise<EnsureStoreResult> {
  if ((await api.listIds(userId)).length > 0) return "already_linked";
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 80);
  await api.insert({ owner_id: userId, name: clean === "" ? "Hisabna" : clean });
  // Si el INSERT pasó pero el SELECT no ve la fila (política stores_select / owner_id distinto), la UI
  // volvería a "sin tienda" en bucle: se falla aquí con un error explícito.
  if ((await api.listIds(userId)).length === 0) throw new Error("store_not_visible");
  return "created";
}
