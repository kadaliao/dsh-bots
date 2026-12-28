/**
 * AI avatars, made small before they are kept: image models draw 1024×1024 and up, over 1 MB as a PNG, for a picture
 * shown at 96 px at most (256 px stays sharp on 2× and 3× screens). On the Host with node:zlib alone, so it also
 * covers what bots draw in the background and needs no native library. Reads what image models write, 8-bit PNG
 * without interlacing; anything else stays as it came.
 */
import { deflateSync, inflateSync } from 'node:zlib';

/** The shorter side of a kept avatar: it is shown cropped to a circle, so the shorter side is what shows. */
const SIDE = 256;
/** Larger pictures are left alone rather than unpacked in memory. */
const MAX_PIXELS = 4096 * 4096;
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** Bytes per pixel by PNG colour type: grey, RGB, palette, grey with alpha, RGB with alpha. */
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
/** What says how the colours are meant goes along, so that the small picture looks the same. */
const COLOUR_CHUNKS = ['cICP', 'iCCP', 'sRGB', 'gAMA', 'cHRM'];

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type, body) {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, 'latin1');
  body.copy(out, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < 8 + body.length; i += 1) crc = CRC[(crc ^ out[i]) & 255] ^ (crc >>> 8);
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 8 + body.length);
  return out;
}

/** What a PNG filter expects of a byte, from the ones to its left, above it, and above to the left. */
function predict(filter, left, up, corner) {
  if (filter === 0) return 0;
  if (filter === 1) return left;
  if (filter === 2) return up;
  if (filter === 3) return (left + up) >> 1;
  const p = left + up - corner;
  const a = Math.abs(p - left);
  const b = Math.abs(p - up);
  const c = Math.abs(p - corner);
  return a <= b && a <= c ? left : b <= c ? up : corner;
}

/** The parts of a PNG worth making smaller, its pixels still packed; null when it is small already or of a kind not read here. */
function readPng(bytes) {
  if (!bytes.subarray(0, 8).equals(SIGNATURE)) return null;
  const png = { colour: [], packed: [] };
  for (let at = 8; at + 12 <= bytes.length; ) {
    const size = bytes.readUInt32BE(at);
    const type = bytes.toString('latin1', at + 4, at + 8);
    const body = bytes.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') {
      png.width = body.readUInt32BE(0);
      png.height = body.readUInt32BE(4);
      png.type = body[9];
      if (body[8] !== 8 || !CHANNELS[png.type] || body[12] !== 0) return null;
      if (Math.min(png.width, png.height) <= SIDE || png.width * png.height > MAX_PIXELS) return null;
    } else if (type === 'PLTE') png.palette = png.type === 3 ? body : null; // only a hint in an RGB picture
    else if (type === 'tRNS') png.alpha = body;
    else if (type === 'acTL') return null; // animated
    else if (type === 'IDAT') png.packed.push(body);
    else if (COLOUR_CHUNKS.includes(type)) png.colour.push(chunk(type, body));
    else if (type === 'IEND') break;
    at += 12 + size;
  }
  if (!png.width || (png.type === 3 && !png.palette)) return null;
  // One colour of a grey or RGB picture made see-through: rare, and averaging would blur it into the others.
  if (png.alpha && png.type !== 3) return null;
  return png;
}

/** The pixels of `png` averaged by area down to `w`×`h`, `c` bytes each (the last one alpha when `c` is even). */
function shrink(png, w, h, c) {
  const { width, height, palette, alpha } = png;
  const bpp = CHANNELS[png.type];
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(png.packed), { maxOutputLength: (stride + 1) * height });
  if (raw.length !== (stride + 1) * height) throw new Error('pixels are missing');
  const hasAlpha = c % 2 === 0;
  const colours = hasAlpha ? c - 1 : c;
  const out = Buffer.alloc(w * h * c);
  // Sums in whole numbers: a source pixel counts `w` across and `h` down, split where it straddles two of the new ones.
  const line = new Float64Array(w * c);
  const sum = new Float64Array(w * c);
  const px = [0, 0, 0, 255];
  let row = 0;
  for (let y = 0; y < height; y += 1) {
    const start = y * (stride + 1) + 1;
    const filter = raw[start - 1];
    if (filter > 4) throw new Error('unknown filter');
    if (filter) {
      for (let i = 0; i < stride; i += 1) {
        const at = start + i;
        const left = i >= bpp ? raw[at - bpp] : 0;
        const up = y ? raw[at - stride - 1] : 0;
        const corner = y && i >= bpp ? raw[at - stride - 1 - bpp] : 0;
        raw[at] += predict(filter, left, up, corner);
      }
    }
    line.fill(0);
    let col = 0;
    for (let x = 0; x < width; x += 1) {
      const at = start + x * bpp;
      if (palette) {
        const entry = raw[at];
        if (entry * 3 + 2 >= palette.length) throw new Error('no such colour');
        for (let k = 0; k < 3; k += 1) px[k] = palette[entry * 3 + k];
        px[3] = alpha?.[entry] ?? 255;
      } else for (let k = 0; k < bpp; k += 1) px[k] = raw[at + k];
      const a = hasAlpha ? px[colours] : 1;
      const past = Math.max(0, (x + 1) * w - (col + 1) * width);
      for (let k = 0; k < c; k += 1) {
        // Colours count by their opacity, so see-through pixels do not darken an edge.
        const v = k < colours ? px[k] * a : a;
        line[col * c + k] += v * (w - past);
        if (past) line[(col + 1) * c + k] += v * past;
      }
      if ((x + 1) * w >= (col + 1) * width) col += 1;
    }
    const past = Math.max(0, (y + 1) * h - (row + 1) * height);
    for (let i = 0; i < sum.length; i += 1) sum[i] += line[i] * (h - past);
    if ((y + 1) * h < (row + 1) * height) continue;
    for (let i = 0; i < w; i += 1) {
      const total = hasAlpha ? sum[i * c + colours] : width * height;
      for (let k = 0; k < colours; k += 1) out[(row * w + i) * c + k] = total ? Math.round(sum[i * c + k] / total) : 0;
      if (hasAlpha) out[(row * w + i) * c + colours] = Math.round(total / (width * height));
    }
    row += 1;
    for (let i = 0; i < sum.length; i += 1) sum[i] = line[i] * past;
  }
  return out;
}

/** `pixels` as a PNG, each row with the filter that leaves the smallest differences (what makes it pack well). */
function writePng(pixels, w, h, c, colour) {
  const stride = w * c;
  const rows = Buffer.alloc((stride + 1) * h);
  const tries = [0, 1, 2, 3, 4].map((filter) => Buffer.alloc(stride + 1, filter));
  for (let y = 0; y < h; y += 1) {
    let best = null;
    let least = Infinity;
    for (const [filter, tried] of tries.entries()) {
      let differences = 0;
      for (let i = 0; i < stride; i += 1) {
        const at = y * stride + i;
        const left = i >= c ? pixels[at - c] : 0;
        const up = y ? pixels[at - stride] : 0;
        const corner = y && i >= c ? pixels[at - stride - c] : 0;
        const v = (pixels[at] - predict(filter, left, up, corner)) & 255;
        tried[i + 1] = v;
        differences += v < 128 ? v : 256 - v;
      }
      if (differences < least) [best, least] = [tried, differences];
    }
    best.copy(rows, y * (stride + 1));
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = { 1: 0, 2: 4, 3: 2, 4: 6 }[c];
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), ...colour, chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * A PNG as an avatar needs it: its shorter side 256 px, with its proportions, transparency and colour profile. The
 * very bytes given when there is nothing to gain or it cannot be read (another format, a damaged file): a picture
 * that stays large is better than none.
 */
export function shrinkAvatar(bytes) {
  try {
    const png = readPng(bytes);
    if (!png) return bytes;
    const scale = SIDE / Math.min(png.width, png.height);
    const w = Math.round(png.width * scale);
    const h = Math.round(png.height * scale);
    const c = png.type === 3 ? (png.alpha ? 4 : 3) : CHANNELS[png.type];
    const small = writePng(shrink(png, w, h, c), w, h, c, png.colour);
    return small.length < bytes.length ? small : bytes;
  } catch {
    return bytes;
  }
}
