// The picture shown when a page is shared, one per language: `npm run og`. Needs Chrome, so the result is kept in
// assets/ and only made again when the headline or the bots change.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { HOME } from './home.mjs';
import { bot } from './lib/bots.mjs';

const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const file = (p) => pathToFileURL(fileURLToPath(new URL(p, import.meta.url))).href;
const tmp = mkdtempSync(join(tmpdir(), 'og-'));
for (const lang of ['zh', 'en']) {
  const tiles = HOME[lang].teams[0].bots.map((b) => `<li style="--c:${b.color}">${bot(b.id)}</li>`).join('');
  writeFileSync(join(tmp, `${lang}.html`), `<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>
@font-face { font-family: Rubik; src: url(${file('./node_modules/@fontsource-variable/rubik/files/rubik-latin-wght-normal.woff2')}); font-weight: 300 900; }
body { margin: 0; width: 1200px; height: 630px; display: grid; grid-template-rows: 1fr 262px; background: #fff; color: #231b63; font-family: Rubik, 'PingFang SC'; overflow: hidden; }
header { padding: 46px 64px 0; } p { margin: 0; display: flex; align-items: center; gap: 16px; font-size: 32px; font-weight: 600; } p img { width: 56px; }
h1 { margin: 26px 0 0; font-size: ${lang === 'zh' ? 84 : 74}px; line-height: 1.16; font-weight: 800; letter-spacing: -.02em; } h1 span { display: block; }
ul { margin: 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(5, 1fr); } li { background: var(--c); display: grid; place-items: end center; overflow: hidden; }
.face { width: 206px; display: block; } .asleep { display: none; }
</style><header><p><img src="${file('../icon.svg')}">Bots for DeepSeek Harness</p><h1>${HOME[lang].h1.map((x) => `<span>${x}</span>`).join('')}</h1></header><ul>${tiles}</ul></html>`);
  const png = join(tmp, `${lang}.png`);
  execFileSync(chrome, ['--headless=new', '--hide-scrollbars', '--allow-file-access-from-files', `--user-data-dir=${join(tmp, lang)}`, '--window-size=1200,630', '--virtual-time-budget=2000', `--screenshot=${png}`, pathToFileURL(join(tmp, `${lang}.html`)).href], { stdio: 'ignore' });
  await sharp(png).resize(1200, 630).png({ palette: true, quality: 90 }).toFile(fileURLToPath(new URL(`./assets/og-${lang}.png`, import.meta.url)));
}
