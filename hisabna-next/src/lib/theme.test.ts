import { describe, expect, it } from "vitest";
import { parsePref, resolveTheme, THEME_COLORS, THEME_INIT_SCRIPT, THEME_KEY } from "./theme";

describe("preferencia de tema", () => {
  it("solo 'light' y 'dark' son preferencias explícitas; cualquier otra cosa es 'system'", () => {
    expect(parsePref("light")).toBe("light");
    expect(parsePref("dark")).toBe("dark");
    expect(parsePref(null)).toBe("system");
    expect(parsePref("")).toBe("system");
    expect(parsePref("sepia")).toBe("system");
  });

  it("resuelve 'system' con la preferencia del sistema y respeta las explícitas", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("theme-color: verde de marca en claro y fondo oscuro en oscuro", () => {
    expect(THEME_COLORS).toEqual({ light: "#0f5c4c", dark: "#0f1412" });
  });
});

describe("script inline anti-parpadeo", () => {
  const run = (stored: string | null, systemDark: boolean, storageThrows = false) => {
    const attrs: Record<string, string> = {};
    const meta = { content: "#0f5c4c", setAttribute(k: string, v: string) { if (k === "content") meta.content = v; } };
    const g = globalThis as Record<string, unknown>;
    const prev = { localStorage: g.localStorage, matchMedia: g.matchMedia, document: g.document };
    g.localStorage = {
      getItem: (k: string) => {
        if (storageThrows) throw new Error("blocked");
        return k === THEME_KEY ? stored : null;
      },
    };
    g.matchMedia = () => ({ matches: systemDark });
    g.document = { documentElement: { setAttribute: (k: string, v: string) => void (attrs[k] = v) }, querySelector: () => meta };
    try {
      new Function(THEME_INIT_SCRIPT)();
    } finally {
      Object.assign(g, prev);
    }
    return attrs["data-theme"] + "|" + meta.content;
  };

  it("aplica data-theme según lo guardado y el sistema", () => {
    expect(run("dark", false)).toBe("dark|#0f1412");
    expect(run("light", true)).toBe("light|#0f5c4c");
    expect(run(null, true)).toBe("dark|#0f1412");
    expect(run(null, false)).toBe("light|#0f5c4c");
  });

  it("no lanza si localStorage está bloqueado (queda el tema por defecto, claro)", () => {
    expect(() => run(null, true, true)).not.toThrow();
  });
});
