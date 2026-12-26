import { describe, expect, it } from "vitest";
import { formatRelative, relativeParts } from "./relativeTime";

const MIN = 60_000;
describe("tiempo relativo", () => {
  it("elige la unidad adecuada y cae a fecha a partir de una semana", () => {
    expect(relativeParts(10_000)).toEqual({ value: 0, unit: "second" });
    expect(relativeParts(5 * MIN)).toEqual({ value: -5, unit: "minute" });
    expect(relativeParts(3 * 60 * MIN)).toEqual({ value: -3, unit: "hour" });
    expect(relativeParts(2 * 24 * 60 * MIN)).toEqual({ value: -2, unit: "day" });
    expect(relativeParts(8 * 24 * 60 * MIN)).toBeNull();
    expect(relativeParts(-5000)).toEqual({ value: 0, unit: "second" }); // reloj adelantado: no negativo
  });
  it("formatea con dígitos latinos también en árabe", () => {
    expect(formatRelative(0, 5 * MIN, "ar-MR-u-nu-latn")).toMatch(/5/);
    expect(formatRelative(0, 5 * MIN, "es-ES")).toMatch(/5/);
  });
});
