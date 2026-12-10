// تصغير لقطة PNG بلا أي حزمة (Node وحده): يفك PNG ‏(8 بت، RGB/RGBA، بلا تشابك)، ويصغّره بمتوسط كتل، ويكتبه PNG بألوان RGB.
// يستعمله فحص Android في GitHub Actions لوضع نسخة صغيرة من كل لقطة في سجل المهمة (لا ImageMagick على مشغّل Ubuntu).
//   node mobile/scripts/png-thumb.mjs in.png out.png [maxWidth=420]
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync, deflateSync } from 'node:zlib';

const [input, output, maxW = '420'] = process.argv.slice(2);
const buf = readFileSync(input);
if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('ليس PNG');
let off = 8, width = 0, height = 0, depth = 0, color = 0, interlace = 0; const idat = [];
while (off < buf.length) {
  const len = buf.readUInt32BE(off), type = buf.toString('latin1', off + 4, off + 8), data = buf.subarray(off + 8, off + 8 + len);
  if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; color = data[9]; interlace = data[12]; }
  else if (type === 'IDAT') idat.push(data);
  else if (type === 'IEND') break;
  off += 12 + len;
}
const bpp = color === 6 ? 4 : color === 2 ? 3 : 0;
if (depth !== 8 || !bpp || interlace) throw new Error(`صيغة PNG غير مدعومة (depth ${depth}, color ${color}, interlace ${interlace})`);
const raw = inflateSync(Buffer.concat(idat)), stride = width * bpp, px = Buffer.alloc(stride * height);
const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
for (let y = 0; y < height; y++) {
  const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
  for (let x = 0; x < stride; x++) {
    const a = x >= bpp ? px[dst + x - bpp] : 0, b = y ? px[dst - stride + x] : 0, c = x >= bpp && y ? px[dst - stride + x - bpp] : 0, v = raw[src + x];
    px[dst + x] = (f === 0 ? v : f === 1 ? v + a : f === 2 ? v + b : f === 3 ? v + ((a + b) >> 1) : v + paeth(a, b, c)) & 255;
  }
}
const k = Math.max(1, Math.ceil(width / Number(maxW))), w = Math.floor(width / k), h = Math.floor(height / k);
const out = Buffer.alloc((w * 3 + 1) * h);
for (let y = 0; y < h; y++) {
  out[y * (w * 3 + 1)] = 0;
  for (let x = 0; x < w; x++) for (let ch = 0; ch < 3; ch++) {
    let s = 0; for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) s += px[(y * k + dy) * stride + (x * k + dx) * bpp + ch];
    out[y * (w * 3 + 1) + 1 + x * 3 + ch] = Math.round(s / (k * k));
  }
}
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const t = Buffer.from(type, 'latin1'), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([l, t, data, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(output, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(out, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
console.log(`${width}x${height} → ${w}x${h}`);
