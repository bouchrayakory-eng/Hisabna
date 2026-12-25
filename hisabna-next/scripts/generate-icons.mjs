// Genera los assets de marca a partir de UNA geometría (símbolo recibo + verificación):
//   public/brand/logo-mark.svg, public/brand/logo-lockup.svg, public/favicon.svg
//   public/icons/{icon-192,icon-512,icon-512-maskable,apple-touch-icon}.png, public/favicon.ico
// Rasteriza con sharp (viene como dependencia opcional de Next). Uso: npm run icons
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const EMERALD = "#0F5C4C";
const IVORY = "#F7F6F2";
const AMBER = "#D4A23A";
const INK = "#161817";

// Símbolo en un lienzo 512x512. Todo cabe en un círculo de radio ~170 (< 205 = zona segura maskable del 80%).
const symbol = `<g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M164 120H348V396L322 372L296 396L270 372L244 396L218 372L192 396L164 372Z" stroke="${IVORY}" stroke-width="24"/>
    <path d="M204 168H308M204 208H268" stroke="${IVORY}" stroke-width="20"/>
    <path d="M206 284L244 322L312 246" stroke="${AMBER}" stroke-width="30"/>
  </g>`;

/** radius 112 = cuadrado redondeado; 0 = a sangre (maskable / apple-touch, el sistema aplica su máscara). */
const mark = (radius) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Hisabna">
  <rect width="512" height="512" rx="${radius}" fill="${EMERALD}"/>
  ${symbol}
</svg>
`;

// Lockup: isotipo + rotulación bilingüe. El texto usa fuentes del sistema: para impresión/redes conviene
// reemplazarlo por una exportación con los textos convertidos a trazos.
const lockup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1260 512" role="img" aria-label="Hisabna حسابنا">
  <rect width="512" height="512" rx="112" fill="${EMERALD}"/>
  ${symbol}
  <text x="576" y="268" font-family="'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" font-size="132" font-weight="700" textLength="640" lengthAdjust="spacingAndGlyphs" fill="${INK}">HISABNA</text>
  <text x="576" y="420" font-family="'Noto Sans Arabic', 'Segoe UI', Tahoma, sans-serif" font-size="140" font-weight="700" fill="${EMERALD}">حسابنا</text>
</svg>
`;

mkdirSync("public/brand", { recursive: true });
mkdirSync("public/icons", { recursive: true });
writeFileSync("public/brand/logo-mark.svg", mark(112));
writeFileSync("public/brand/logo-lockup.svg", lockup);
writeFileSync("public/favicon.svg", mark(112));

const raster = (svg, size) => sharp(Buffer.from(svg), { density: 384 }).resize(size, size).png({ compressionLevel: 9 });

const out = [
  ["public/icons/icon-192.png", mark(112), 192],
  ["public/icons/icon-512.png", mark(112), 512],
  ["public/icons/icon-512-maskable.png", mark(0), 512],
  ["public/icons/apple-touch-icon.png", mark(0), 180],
];
for (const [file, svg, size] of out) {
  await raster(svg, size).toFile(file);
  console.log("wrote", file);
}

// favicon.ico con PNG embebidos (16/32/48): formato ICO válido en todos los navegadores actuales.
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((s) => raster(mark(112), s).toBuffer()));
const head = Buffer.alloc(6);
head.writeUInt16LE(1, 2); // tipo: icono
head.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const dir = sizes.map((s, i) => {
  const e = Buffer.alloc(16);
  e[0] = s;
  e[1] = s;
  e.writeUInt16LE(1, 4); // planos
  e.writeUInt16LE(32, 6); // bpp
  e.writeUInt32LE(pngs[i].length, 8);
  e.writeUInt32LE(offset, 12);
  offset += pngs[i].length;
  return e;
});
writeFileSync("public/favicon.ico", Buffer.concat([head, ...dir, ...pngs]));
console.log("wrote public/favicon.ico");
