import { recordAuditSafe } from "./audit";
import { enqueueProductById, enqueueStockDelta } from "./syncQueue";
import { getDb, type LocalProduct, type OfflineDB } from "./db";

export type ProductInput = {
  /** Si se indica, edita ese producto. */
  id?: string | undefined;
  name: string;
  /** Entero positivo en MRU. */
  price: number;
  /** null = sin control de stock. */
  stock: number | null;
};

export type ProductErrorCode = "invalid_name" | "invalid_price" | "invalid_stock" | "not_found";

export class ProductError extends Error {
  constructor(readonly code: ProductErrorCode) {
    super(code);
    this.name = "ProductError";
  }
}

export async function saveProduct(input: ProductInput, now: number = Date.now(), db: OfflineDB = getDb()): Promise<LocalProduct> {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name === "" || name.length > 80) throw new ProductError("invalid_name");
  if (!Number.isSafeInteger(input.price) || input.price <= 0) throw new ProductError("invalid_price");
  if (input.stock !== null && (!Number.isSafeInteger(input.stock) || input.stock < 0)) {
    throw new ProductError("invalid_stock");
  }
  // Producto + cola de sync en UNA transacción: o se guarda y se encola, o nada.
  return db.transaction("rw", db.products, db.sync_queue, async () => {
    if (input.id !== undefined) {
      const existing = await db.products.get(input.id);
      if (!existing) throw new ProductError("not_found");
      const next = { ...existing, name, price: input.price, stock: input.stock, updatedAt: now };
      await db.products.put(next);
      await enqueueProductById(db, next.id, now); // nombre/precio/activo/control de stock: instantánea (gana el último)
      // Ajuste manual de stock entre dos valores con control: viaja como delta para no pisar ventas de otros dispositivos.
      if (existing.stock !== null && next.stock !== null) await enqueueStockDelta(db, next.id, next.stock - existing.stock, now);
      return next;
    }
    const product: LocalProduct = {
      id: crypto.randomUUID(),
      name,
      price: input.price,
      stock: input.stock,
      active: true,
      updatedAt: now,
    };
    await db.products.add(product);
    await enqueueProductById(db, product.id, now);
    return product;
  });
}

/**
 * Baja lógica: los pedidos antiguos conservan nombre y precio en sus líneas.
 * Deja constancia en el registro de auditoría (si falla el registro, el archivado sigue adelante).
 */
export async function archiveProduct(
  id: string,
  now: number = Date.now(),
  db: OfflineDB = getDb(),
  opts: { actorUserId?: string | undefined } = {},
): Promise<void> {
  const product = await db.products.get(id);
  await db.transaction("rw", db.products, db.sync_queue, async () => {
    await db.products.update(id, { active: false, updatedAt: now });
    await enqueueProductById(db, id, now);
  });
  if (!product) return;
  await recordAuditSafe(
    {
      entityType: "product",
      entityId: id,
      action: "soft_delete",
      actorUserId: opts.actorUserId,
      summary: { name: product.name, price: product.price, stock: product.stock },
    },
    db,
    () => now,
  );
}

/** Deshace la baja lógica. Nada se borra físicamente, así que no hay datos que recuperar. */
export async function restoreProduct(id: string, now: number = Date.now(), db: OfflineDB = getDb()): Promise<void> {
  await db.transaction("rw", db.products, db.sync_queue, async () => {
    await db.products.update(id, { active: true, updatedAt: now });
    await enqueueProductById(db, id, now);
  });
}
