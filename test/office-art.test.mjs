import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PassThrough } from 'node:stream';

import { serveOffice } from '../index.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const SHEETS = ['day', 'night'].map((when) => read(`office/${when}.webp`));
const ART = new Function(`return ${/const OFFICE_ART = (\{[\s\S]*?\n {4}\});/.exec(read('client.js').toString())[1]}`)();

function request(path, method = 'GET') {
  const res = new PassThrough();
  res.headers = {};
  res.setHeader = (k, v) => (res.headers[k.toLowerCase()] = v);
  const chunks = [];
  res.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve) => res.on('finish', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) })));
  serveOffice({ url: path, method }, res);
  return done;
}

test('the office route serves its two sheets and nothing else (#120)', async () => {
  for (const [i, when] of ['day', 'night'].entries()) {
    const got = await request(`/__dsh_bots/office/${when}.webp?v=${ART.v}`);
    assert.equal(got.status, 200);
    assert.equal(got.headers['content-type'], 'image/webp');
    assert.ok(got.body.equals(SHEETS[i]), when);
    const head = await request(`/__dsh_bots/office/${when}.webp`, 'HEAD');
    assert.deepEqual([head.status, head.headers['content-length'], head.body.length], [200, String(SHEETS[i].length), 0]);
  }
  for (const bad of ['dusk.webp', 'day.png', '', 'day.webp/', '..%2Findex.js', '%2E%2E%2Fpackage.json', '../logos/slack.png']) {
    assert.equal((await request(`/__dsh_bots/office/${bad}`)).status, 404, bad);
  }
  assert.ok(JSON.parse(read('package.json')).files.includes('office/*.webp'), 'they are in the package');
});

test('the table in client.js is that of the sheets that ship (#120)', () => {
  // A sheet drawn anew has to be fetched anew, and both have everything in the same place.
  assert.equal(ART.v, createHash('sha256').update(Buffer.concat(SHEETS)).digest('hex').slice(0, 10), 'run scripts/office-art.py -- pack');
  const [w, h] = ART.size;
  for (const sheet of SHEETS) {
    assert.equal(sheet.toString('latin1', 8, 16), 'WEBPVP8X');
    assert.deepEqual([sheet.readUIntLE(24, 3) + 1, sheet.readUIntLE(27, 3) + 1], [w * 2, h * 2], 'drawn at twice the size it is shown at');
  }
  for (const [name, [x, y, wide, high, , , tx, ty]] of Object.entries(ART.at)) {
    // A shadow is kept at half the size of the rest.
    const [W, H] = name.endsWith('_') ? [w * 2, h * 2] : [w, h];
    assert.ok(x >= 0 && y >= 0 && x + wide <= W && y + high <= H, `${name} is on the sheet`);
    if (tx !== undefined) assert.ok(tx >= 0 && ty >= 0 && tx + wide <= W && ty + high <= H, `the part of ${name} that takes a colour is on the sheet`);
  }
});
