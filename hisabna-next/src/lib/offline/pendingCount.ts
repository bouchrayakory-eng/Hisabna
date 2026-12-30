"use client";

import { useEffect, useState } from "react";
import { countPendingAudit } from "./audit";
import { getDb, watch, type OfflineDB } from "./db";

/**
 * Operaciones locales aún sin subir: cola de sincronización (clientes, productos, stock, pedidos, pagos; pendientes
 * o en curso) + registros de auditoría sin subir. Los conflictos no cuentan (no se reintentan solos). Lee solo la
 * IndexedDB local, que es de la tienda activa por construcción y se vacía al cerrar sesión.
 */
export async function countPendingTotal(db: OfflineDB): Promise<number> {
  const [queue, audit] = await Promise.all([db.sync_queue.where("status").anyOf("pending", "syncing").count(), countPendingAudit(db)]);
  return queue + audit;
}

/** Contador reactivo (se actualiza solo al cambiar la cola o la auditoría). */
export function usePendingTotal(): number {
  const [n, setN] = useState(0);
  useEffect(() => watch(() => countPendingTotal(getDb()), setN), []);
  return n;
}
