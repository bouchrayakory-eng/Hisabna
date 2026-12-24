import { digitsOnly } from "./money";

/** Minúsculas, sin tildes ni diacríticos árabes: "Fátima" encuentra "fatima". */
export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670]/g, "")
    .toLowerCase()
    .trim();
}

export type Searchable = { name: string; phone: string };

/** Coincide por nombre (todas las palabras) o por teléfono (dígitos contenidos). */
export function makeMatcher(query: string): (c: Searchable) => boolean {
  const q = normalizeText(query);
  if (q === "") return () => true;
  const words = q.split(/\s+/);
  const digits = digitsOnly(q);
  return (c) => {
    const name = normalizeText(c.name);
    if (words.every((w) => name.includes(w))) return true;
    return digits.length >= 2 && c.phone.includes(digits);
  };
}
