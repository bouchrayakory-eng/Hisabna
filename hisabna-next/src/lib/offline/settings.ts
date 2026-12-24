"use client";

import { useEffect, useState } from "react";
import { getDb, watch } from "./db";

export type ShopSettings = { shopName: string; shopPhone: string; ready: boolean };

export const DEFAULT_SHOP_NAME = "Hisabna";

export async function setSetting(key: "shopName" | "shopPhone", value: string): Promise<void> {
  await getDb().settings.put({ key, value });
}

/** Ajustes del comercio, reactivos. `shopName` nunca es vacío (cae en el nombre por defecto). */
export function useShopSettings(): ShopSettings {
  const [s, setS] = useState<ShopSettings>({ shopName: DEFAULT_SHOP_NAME, shopPhone: "", ready: false });
  useEffect(
    () =>
      watch(
        () => getDb().settings.toArray(),
        (rows) => {
          const get = (k: string) => rows.find((r) => r.key === k)?.value.trim() ?? "";
          setS({ shopName: get("shopName") || DEFAULT_SHOP_NAME, shopPhone: get("shopPhone"), ready: true });
        },
      ),
    [],
  );
  return s;
}
