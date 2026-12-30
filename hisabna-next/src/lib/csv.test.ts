import { describe, expect, it } from "vitest";
import { CSV_BOM, dateStamp, dateTimeStamp, toCsv, toCsvCell } from "./csv";

describe("toCsvCell", () => {
  it("texto simple tal cual; null/undefined vacíos; números sin formato", () => {
    expect(toCsvCell("Ana")).toBe("Ana");
    expect(toCsvCell(null)).toBe("");
    expect(toCsvCell(undefined)).toBe("");
    expect(toCsvCell(1500)).toBe("1500");
    expect(toCsvCell(-200)).toBe("-200");
    expect(toCsvCell(Number.NaN)).toBe("");
  });

  it("entrecomilla comas, comillas (duplicadas) y saltos de línea", () => {
    expect(toCsvCell("a,b")).toBe('"a,b"');
    expect(toCsvCell('di "hola"')).toBe('"di ""hola"""');
    expect(toCsvCell("l1\nl2")).toBe('"l1\nl2"');
    expect(toCsvCell("l1\r\nl2")).toBe('"l1\r\nl2"');
  });

  it("neutraliza fórmulas en texto libre", () => {
    expect(toCsvCell("=1+1")).toBe("'=1+1");
    expect(toCsvCell("@cmd")).toBe("'@cmd");
    expect(toCsvCell("-x")).toBe("'-x");
  });

  it("teléfonos/referencias: ceros a la izquierda y 12+ cifras se protegen; el resto queda limpio", () => {
    expect(toCsvCell("0012345", { text: true })).toBe('="0012345"');
    expect(toCsvCell("222361122334", { text: true })).toBe('="222361122334"');
    expect(toCsvCell("22236112233", { text: true })).toBe("22236112233");
    expect(toCsvCell("AB12", { text: true })).toBe("AB12");
  });

  it("conserva árabe y acentos", () => {
    expect(toCsvCell("محمد")).toBe("محمد");
    expect(toCsvCell("José Ñandú, éàç")).toBe('"José Ñandú, éàç"');
  });
});

describe("toCsv / fechas", () => {
  it("empieza con BOM, usa CRLF y termina con salto", () => {
    const csv = toCsv(["a", "b,c"], [["1", "2"]]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv).toBe(`${CSV_BOM}a,"b,c"\r\n1,2\r\n`);
  });

  it("fechas locales AAAA-MM-DD y AAAA-MM-DD HH:mm", () => {
    const t = new Date(2026, 11, 30, 9, 5).getTime();
    expect(dateStamp(t)).toBe("2026-12-30");
    expect(dateTimeStamp(t)).toBe("2026-12-30 09:05");
    expect(dateTimeStamp(undefined)).toBe("");
  });
});
