import { beforeEach, describe, expect, it } from "vitest";
import { OfflineDB } from "./db";
import { countPendingTotal } from "./pendingCount";

let db: OfflineDB;
let n = 0;
const q = (clientTxId: string, status: "pending" | "syncing" | "synced" | "conflict") =>
  db.sync_queue.add({ entity: "product", entityId: "p", clientTxId, payload: {} as never, status, attempts: 0, nextRetryAt: 0, lastError: null, createdAt: 0 });

beforeEach(async () => {
  db = new OfflineDB(`pending-count-${n++}`);
  await db.open();
});

describe("countPendingTotal", () => {
  it("cuenta cola pendiente/en curso + auditoría sin subir; ignora sincronizados y conflictos", async () => {
    expect(await countPendingTotal(db)).toBe(0);
    await q("a", "pending");
    await q("b", "syncing");
    await q("c", "synced");
    await q("d", "conflict");
    await db.audit_log.add({ id: "x1", entityType: "product", entityId: "p", action: "soft_delete", summary: {} as never, createdAt: 1, syncStatus: "pending" });
    await db.audit_log.add({ id: "x2", entityType: "product", entityId: "p", action: "soft_delete", summary: {} as never, createdAt: 2, syncStatus: "synced" });
    expect(await countPendingTotal(db)).toBe(3);
  });

  it("tras vaciar la base local (cierre de sesión) vuelve a 0", async () => {
    await q("a", "pending");
    await db.sync_queue.clear();
    expect(await countPendingTotal(db)).toBe(0);
  });
});
