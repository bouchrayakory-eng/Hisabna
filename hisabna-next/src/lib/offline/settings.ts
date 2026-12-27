"use client";

import { useEffect, useState } from "react";
import { getDb, watch } from "./db";
import { PULL_ERROR_KEY } from "./pull";

export type ShopSettings = { shopName: string; shopPhone: string; bankilyPhone: string; ready: boolean };

export const DEFAULT_SHOP_NAME = "Hisabna";

export async function setSetting(key: "shopName" | "shopPhone" | "bankilyPhone", value: string): Promise<void> {
  await getDb().settings.put({ key, value });
}

/** Ajustes del comercio, reactivos. `shopName` nunca es vacío (cae en el nombre por defecto). */
export function useShopSettings(): ShopSettings {
  const [s, setS] = useState<ShopSettings>({ shopName: DEFAULT_SHOP_NAME, shopPhone: "", bankilyPhone: "", ready: false });
  useEffect(
    () =>
      watch(
        () => getDb().settings.toArray(),
        (rows) => {
          const get = (k: string) => rows.find((r) => r.key === k)?.value.trim() ?? "";
          setS({ shopName: get("shopName") || DEFAULT_SHOP_NAME, shopPhone: get("shopPhone"), bankilyPhone: get("bankilyPhone"), ready: true });
        },
      ),
    [],
  );
  return s;
}

/** Último error de la descarga desde el servidor (null si la última salió bien). Reactivo. */
export function usePullError(): string | null {
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => watch(() => getDb().settings.get(PULL_ERROR_KEY), (row) => setErr(row?.value ?? null)), []);
  return err;
}
