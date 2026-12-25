// What must hold before the site goes online: `npm run check`, after a build.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE } from './pages.mjs';

const dist = fileURLToPath(new URL('./dist', import.meta.url));
const problems = [];
const files = readdirSync(dist, { recursive: true }).filter((f) => f.endsWith('.html') && !/^google[0-9a-f]+\.html$/.test(f));
const all = (re, s) => [...s.matchAll(re)].map((m) => m[1]);
const text = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const pages = new Map(files.map((f) => {
  const html = readFileSync(join(dist, f), 'utf8');
  return [SITE.base + f.replace(/index\.html$/, ''), { html, ids: new Set(all(/ id="([^"]+)"/g, html).map(text)) }];
}));
const seen = { title: new Map(), description: new Map() };
const once = (kind, value, at) => { if (seen[kind].has(value)) problems.push(`${at}: same ${kind} as ${seen[kind].get(value)}`); seen[kind].set(value, at); };
/** Width in a results page: a Chinese character takes the room of two letters. */
const width = (s) => [...s].reduce((n, c) => n + (/[\u2e80-\uffef]/.test(c) ? 2 : 1), 0);

for (const [at, { html, ids }] of pages) {
  const say = (what) => problems.push(`${at}: ${what}`);
  if ((html.match(/<h1[ >]/g) ?? []).length !== 1 && !at.endsWith('404.html')) say('needs exactly one <h1>');
  if (all(/ id="([^"]+)"/g, html).length !== ids.size) say('an id is used twice');
  for (const img of html.match(/<img [^>]*>/g) ?? []) {
    if (!/ alt="/.test(img)) say(`picture without alt: ${img.slice(0, 90)}`);
    if (!/ width="\d+" height="\d+"/.test(img)) say(`picture without its size: ${img.slice(0, 90)}`);
  }
  for (const ref of [...all(/ (?:href|src)="([^"]+)"/g, html), ...all(/ srcset="([^"]+)"/g, html).flatMap((s) => s.split(', ').map((x) => x.split(' ')[0]))].map(text)) {
    if (/^(https?:|mailto:)/.test(ref)) continue;
    const [p, hash] = ref.startsWith('#') ? [at, ref.slice(1)] : ref.split('#');
    if (!p.startsWith(SITE.base)) { say(`link outside ${SITE.base}: ${ref}`); continue; }
    if (!pages.has(p) && !existsSync(join(dist, p.slice(SITE.base.length)))) say(`broken link: ${ref}`);
    else if (hash && !pages.get(p)?.ids.has(decodeURIComponent(hash))) say(`no such heading: ${ref}`);
  }
  for (const json of all(/<script type="application\/ld\+json">(.*?)<\/script>/gs, html)) try { JSON.parse(json); } catch { say('structured data is not JSON'); }
  if (/content="noindex"/.test(html)) continue;
  const title = text(all(/<title>(.*?)<\/title>/g, html)[0] ?? '');
  const description = text(all(/<meta name="description" content="([^"]*)"/g, html)[0] ?? '');
  once('title', title, at);
  once('description', description, at);
  if (width(title) < 12 || width(title) > 66) say(`title is ${width(title)} wide (12–66): ${title}`);
  if (width(description) < 70 || width(description) > 165) say(`description is ${width(description)} wide (70–165): ${description}`);
  if (all(/<link rel="canonical" href="([^"]+)"/g, html)[0] !== SITE.origin + at) say('canonical is not its own address');
  for (const [, lang, href] of html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)) {
    const other = pages.get(href.slice(SITE.origin.length));
    if (!other?.html.includes(`href="${SITE.origin}${at}">`)) say(`${lang} alternate does not point back: ${href}`);
  }
}
const listed = all(/<loc>([^<]+)<\/loc>/g, readFileSync(join(dist, 'sitemap.xml'), 'utf8')).map((u) => u.slice(SITE.origin.length));
const indexed = [...pages].filter(([, p]) => !/content="noindex"/.test(p.html)).map(([at]) => at);
for (const at of indexed) if (!listed.includes(at)) problems.push(`${at}: not in the sitemap`);
for (const at of listed) if (!indexed.includes(at)) problems.push(`sitemap lists a page that is not there: ${at}`);

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`${pages.size} pages checked: links, headings, titles, descriptions, languages, sitemap`);
