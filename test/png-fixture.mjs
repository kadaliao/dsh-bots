/** PNG files for tests, written and read here on their own, so that what lib/avatar-image.mjs does is checked by other code. */
import { deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, body) {
  const named = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  const size = Buffer.alloc(4);
  const crc = Buffer.alloc(4);
  size.writeUInt32BE(body.length);
  crc.writeUInt32BE(crc32(named));
  return Buffer.concat([size, named, crc]);
}

function expected(filter, a, b, c) {
  if (filter === 4) return [a, b, c].map((v) => [Math.abs(a + b - c - v), v]).reduce((x, y) => (y[0] < x[0] ? y : x))[1];
  return [0, a, b, Math.floor((a + b) / 2)][filter];
}

/**
 * A PNG of `width`×`height` whose pixels are `pixel(x, y)`, an array of one byte per channel of colour `type`. Its rows
 * take turns with the five filters. `chunks`: more of them (`[type, body]`), before the pixels.
 */
export function makePng({ width, height, type = 2, pixel, chunks = [], depth = 8, interlace = 0 }) {
  const n = CHANNELS[type];
  const px = Buffer.alloc(width * height * n);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) px.set(pixel(x, y), (y * width + x) * n);
  const stride = width * n;
  const rows = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const filter = y % 5;
    rows[y * (stride + 1)] = filter;
    for (let i = 0; i < stride; i += 1) {
      const at = y * stride + i;
      const left = i >= n ? px[at - n] : 0;
      const up = y ? px[at - stride] : 0;
      const corner = y && i >= n ? px[at - stride - n] : 0;
      rows[y * (stride + 1) + 1 + i] = px[at] - expected(filter, left, up, corner);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([depth, type, 0, 0, interlace], 8);
  const packed = deflateSync(rows);
  const half = packed.length >> 1;
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), ...chunks.map(([name, body]) => chunk(name, body)), chunk('IDAT', packed.subarray(0, half)), chunk('IDAT', packed.subarray(half)), chunk('IEND', Buffer.alloc(0))]);
}

/** What a PNG file says: its size, colour type, chunks, and `at(x, y)`, a pixel's bytes. Throws when it is damaged. */
export function readPng(bytes) {
  if (!bytes.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG');
  const chunks = [];
  for (let at = 8; at < bytes.length; ) {
    const size = bytes.readUInt32BE(at);
    if (crc32(bytes.subarray(at + 4, at + 8 + size)) !== bytes.readUInt32BE(at + 8 + size)) throw new Error('bad checksum');
    chunks.push([bytes.toString('latin1', at + 4, at + 8), bytes.subarray(at + 8, at + 8 + size)]);
    at += 12 + size;
  }
  const header = chunks[0][1];
  const [width, height, type] = [header.readUInt32BE(0), header.readUInt32BE(4), header[9]];
  const n = CHANNELS[type];
  const stride = width * n;
  const rows = inflateSync(Buffer.concat(chunks.filter(([name]) => name === 'IDAT').map(([, body]) => body)));
  if (rows.length !== (stride + 1) * height) throw new Error('wrong number of pixels');
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    for (let i = 0; i < stride; i += 1) {
      const at = y * stride + i;
      const left = i >= n ? px[at - n] : 0;
      const up = y ? px[at - stride] : 0;
      const corner = y && i >= n ? px[at - stride - n] : 0;
      px[at] = rows[y * (stride + 1) + 1 + i] + expected(rows[y * (stride + 1)], left, up, corner);
    }
  }
  return { width, height, type, chunks: chunks.map(([name]) => name), at: (x, y) => [...px.subarray((y * width + x) * n, (y * width + x + 1) * n)] };
}
