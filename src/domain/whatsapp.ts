/** Aísla un fragmento LTR (cifras, teléfonos) dentro de texto RTL: LRI … PDI. */
export const isolateLtr = (s: string): string => `\u2066${s}\u2069`;

/** Enlace wa.me. Sin API de pago: el usuario confirma el envío en WhatsApp. */
export function waLink(phone: string, text: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
