import { test } from 'node:test';
import assert from 'node:assert/strict';

import { shrinkAvatar } from '../lib/avatar-image.mjs';
import { makePng, readPng } from './png-fixture.mjs';

/** The average of `pixel` over the part of the source that one pixel of a `w`×`h` picture covers. */
function average(pixel, { width, height }, { w, h }, x, y) {
  const [left, right, top, bottom] = [(x * width) / w, ((x + 1) * width) / w, (y * height) / h, ((y + 1) * height) / h];
  const sums = [];
  let area = 0;
  for (let j = Math.floor(top); j < Math.min(height, Math.ceil(bottom)); j += 1) {
    for (let i = Math.floor(left); i < Math.min(width, Math.ceil(right)); i += 1) {
      const part = (Math.min(right, i + 1) - Math.max(left, i)) * (Math.min(bottom, j + 1) - Math.max(top, j));
      area += part;
      pixel(i, j).forEach((v, k) => (sums[k] = (sums[k] ?? 0) + v * part));
    }
  }
  return sums.map((v) => v / area);
}

/** Every `step`th pixel of `small` is the average of what it covers. */
function assertAveraged(small, pixel, source, step = 7) {
  for (let y = 0; y < small.height; y += step) {
    for (let x = 0; x < small.width; x += step) {
      const want = average(pixel, source, { w: small.width, h: small.height }, x, y);
      small.at(x, y).forEach((v, k) => assert.ok(Math.abs(v - want[k]) <= 0.51, `${x},${y}: ${small.at(x, y)} is not ${want}`));
    }
  }
}

const photo = (x, y) => [(x * 7 + y * 3) & 255, (x ^ y) & 255, (x * y) & 255];

test('a 1024×1024 picture becomes 256×256, each pixel the average of the ones it stands for', () => {
  const source = { width: 1024, height: 1024 };
  const bytes = makePng({ ...source, pixel: photo, chunks: [['gAMA', Buffer.from([0, 0, 0xb1, 0x8f])], ['tEXt', Buffer.from('prompt\0a fox')]] });
  const before = Buffer.from(bytes);
  const out = shrinkAvatar(bytes);
  const small = readPng(out);
  assert.deepEqual([small.width, small.height, small.type], [256, 256, 2]);
  assertAveraged(small, photo, source);
  assert.ok(out.length < bytes.length / 4, `${bytes.length} → ${out.length}`);
  // How its colours are meant is kept; other notes in the file are not.
  assert.deepEqual(small.chunks, ['IHDR', 'gAMA', 'IDAT', 'IEND']);
  assert.ok(bytes.equals(before), 'the bytes given are left alone');
});

test('a picture that is not square, or no multiple of 256, keeps its proportions', () => {
  for (const [width, height, w, h] of [[1536, 1024, 384, 256], [600, 1000, 256, 427], [511, 777, 256, 389]]) {
    const small = readPng(shrinkAvatar(makePng({ width, height, pixel: photo })));
    assert.deepEqual([small.width, small.height], [w, h]);
    assertAveraged(small, photo, { width, height });
  }
});

test('transparency is kept, and see-through pixels do not darken the edge', () => {
  const source = { width: 1024, height: 1024 };
  // Red up to the middle of a new pixel, then transparent black.
  const cut = (x) => (x < 514 ? [255, 0, 0, 255] : [0, 0, 0, 0]);
  const small = readPng(shrinkAvatar(makePng({ ...source, type: 6, pixel: cut })));
  assert.deepEqual([small.width, small.type], [256, 6]);
  assert.deepEqual([small.at(127, 9), small.at(128, 9), small.at(129, 9)], [[255, 0, 0, 255], [255, 0, 0, 128], [0, 0, 0, 0]]);

  const greys = readPng(shrinkAvatar(makePng({ ...source, type: 4, pixel: (x) => (x < 514 ? [200, 255] : [0, 0]) })));
  assert.deepEqual([greys.type, greys.at(128, 9)], [4, [200, 128]]);
});

test('grey and palette pictures are read too', () => {
  const source = { width: 1024, height: 1024 };
  const grey = (x, y) => [(x + y * 5) & 255];
  const small = readPng(shrinkAvatar(makePng({ ...source, type: 0, pixel: grey })));
  assert.deepEqual([small.width, small.type], [256, 0]);
  assertAveraged(small, grey, source);

  const colours = Array.from({ length: 256 }, (_, i) => [i, 255 - i, (i * 9) & 255]);
  const entry = (x, y) => [(x * 3 + y * y) & 255];
  const PLTE = ['PLTE', Buffer.from(colours.flat())];
  const painted = readPng(shrinkAvatar(makePng({ ...source, type: 3, pixel: entry, chunks: [PLTE] })));
  assert.deepEqual([painted.width, painted.type], [256, 2]);
  assertAveraged(painted, (x, y) => colours[entry(x, y)[0]], source);

  // The palette's first colour is see-through.
  const half = readPng(shrinkAvatar(makePng({ ...source, type: 3, pixel: (x) => [x < 512 ? 0 : 1 + (x & 1)], chunks: [PLTE, ['tRNS', Buffer.from([0])]] })));
  assert.deepEqual([half.type, half.at(3, 3)[3], half.at(200, 3)[3]], [6, 0, 255]);
  // In an RGB picture a palette is only a hint.
  assert.equal(readPng(shrinkAvatar(makePng({ ...source, pixel: photo, chunks: [PLTE] }))).width, 256);
});

test('what is small already, cannot be read or would only grow comes back as it was', () => {
  const big = makePng({ width: 1024, height: 1024, pixel: photo });
  const damaged = Buffer.from(big);
  damaged.fill(0x55, damaged.length >> 1, (damaged.length >> 1) + 64);
  const huge = Buffer.from(big);
  huge.writeUInt32BE(200_000, 16);
  huge.writeUInt32BE(200_000, 20);
  const longer = Buffer.from(big);
  longer.writeUInt32BE(1025, 20);
  const shorter = Buffer.from(big);
  shorter.writeUInt32BE(1023, 20);
  let seed = 1;
  const noise = () => [(seed = (seed * 48271) % 2147483647) & 1];
  const kept = {
    'exactly 256': makePng({ width: 256, height: 256, pixel: photo }),
    'a shorter side below 256': makePng({ width: 900, height: 200, pixel: photo }),
    jpeg: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(5000, 7)]),
    empty: Buffer.alloc(0),
    'only a signature': Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'),
    'cut off': big.subarray(0, big.length >> 1),
    damaged,
    'says it is huge': huge,
    'fewer pixels than it says': longer,
    'more pixels than it says': shorter,
    '16 bits a channel': makePng({ width: 1024, height: 1024, pixel: photo, depth: 16 }),
    interlaced: makePng({ width: 1024, height: 1024, pixel: photo, interlace: 1 }),
    animated: makePng({ width: 1024, height: 1024, pixel: photo, chunks: [['acTL', Buffer.alloc(8)]] }),
    'one colour see-through': makePng({ width: 1024, height: 1024, pixel: photo, chunks: [['tRNS', Buffer.alloc(6)]] }),
    'no palette': makePng({ width: 1024, height: 1024, type: 3, pixel: (x) => [x & 1] }),
    'a colour outside the palette': makePng({ width: 1024, height: 1024, type: 3, pixel: (x) => [x & 1], chunks: [['PLTE', Buffer.alloc(3)]] }),
    'larger once averaged': makePng({ width: 300, height: 300, type: 3, pixel: noise, chunks: [['PLTE', Buffer.from([0, 0, 0, 255, 255, 255])]] }),
  };
  for (const [what, bytes] of Object.entries(kept)) assert.equal(shrinkAvatar(bytes), bytes, what);
});
