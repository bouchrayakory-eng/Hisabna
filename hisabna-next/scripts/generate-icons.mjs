// Genera iconos PNG base sin dependencias (zlib + CRC propio). Sustituir por arte final cuando exista.
// Uso: npm run icons
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const BONE = [0xed, 0xe5, 0xd3];
const INK = [0x27, 0x23, 0x1e];
const RUST = [0xa8, 0x50, 0x1c];
const GREEN = [0x2e, 0x5b, 0x3c];

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

// Dibujo en coordenadas 0..1. Todo el contenido queda dentro del 70% central (zona segura "maskable").
function colorAt(x, y) {
  const inRect = (x0, y0, x1, y1) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  if (inRect(0.3, 0.3, 0.7, 0.7)) {
    // hoja de libro de cuentas (hueso) con dos barras: deuda y abono
    if (inRect(0.37, 0.4, 0.63, 0.47)) return RUST;
    if (inRect(0.37, 0.53, 0.55, 0.6)) return GREEN;
    return BONE;
  }
  return INK;
}

function png(size) {
  const stride = size * 3 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = colorAt((x + 0.5) / size, (y + 0.5) / size);
      const o = y * stride + 1 + x * 3;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 8 bit
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

mkdirSync("public/icons", { recursive: true });
const out = {
  "icon-192.png": 192,
  "icon-512.png": 512,
  "icon-maskable-512.png": 512,
  "apple-touch-icon.png": 180,
};
for (const [name, size] of Object.entries(out)) {
  writeFileSync(`public/icons/${name}`, png(size));
  console.log("wrote", name);
}
