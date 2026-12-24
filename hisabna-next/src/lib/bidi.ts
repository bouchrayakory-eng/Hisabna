/** Aísla un fragmento LTR (cifras, teléfonos, códigos) dentro de texto RTL: LRI … PDI. */
export const isolateLtr = (s: string): string => `\u2066${s}\u2069`;
