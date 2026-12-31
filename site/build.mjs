// Builds the website into site/dist: `npm run build`. README.md in this folder says how it all fits together.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { HOME, LOGOS } from './home.mjs';
import { bot } from './lib/bots.mjs';
import { esc, plain, render, sections } from './lib/markdown.mjs';
import { ALT, GROUPS, GUIDE, SITE } from './pages.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dist = join(here, 'dist');
const cache = join(here, 'node_modules/.cache/images');
const read = (f) => readFileSync(join(root, f), 'utf8');
const LANGS = ['zh', 'en'];
const LOCALE = { zh: { html: 'zh-CN', og: 'zh_CN', prefix: '' }, en: { html: 'en', og: 'en_US', prefix: 'en/' } };
const { version } = JSON.parse(read('package.json'));

const UI = {
  zh: { skip: '跳到正文', guide: '手册', videos: '视频教程', changelog: '更新日志', other: 'English', install: '安装', updated: '最后更新', edit: '在 GitHub 上修改这一页', prev: '上一篇', next: '下一篇', toc: '这一页', nav: '主导航', chapters: '手册章节', home: '首页', light: '切换到日间模式', dark: '切换到夜间模式', versions: '版本', github: 'GitHub 仓库', issues: '反馈问题', app: 'iPhone 版 App', author: '作者的其他作品', copy: '复制', copied: '已复制',
    legal: 'Bots 是独立开发的第三方插件，和 DeepSeek、xAI 没有隶属关系。各应用的名称和标志归其所有者。',
    guideTitle: 'Bots 使用手册：DeepSeek Harness 的 AI 团队插件', guideH1: 'Bots 使用手册', guideDesc: 'Bots 插件每个功能的完整说明：安装、雇用团队、聊天、看板、任务、记忆、模型、应用、手机 App、飞书等聊天软件，以及数据存在哪里。',
    logTitle: 'Bots 更新日志：每个版本改了什么', logH1: '更新日志', logDesc: 'DeepSeek Harness 插件 Bots 每个版本的新功能、修复和升级后要做的事，新版本在前。',
    lostTitle: '没有这个页面', lost: '地址可能写错了，或者页面搬走了。可以从这里继续：' },
  en: { skip: 'Skip to content', guide: 'Guide', videos: 'Tutorials', changelog: 'Changelog', other: '中文', install: 'Install', updated: 'Last updated', edit: 'Edit this page on GitHub', prev: 'Previous', next: 'Next', toc: 'On this page', nav: 'Main', chapters: 'Guide chapters', home: 'Home', light: 'Switch to light mode', dark: 'Switch to dark mode', versions: 'Versions', github: 'GitHub repository', issues: 'Report a problem', app: 'iPhone app', author: 'More by the author', copy: 'Copy', copied: 'Copied',
    legal: 'Bots is an independent third-party plugin, not affiliated with DeepSeek or xAI. App names and logos belong to their owners.',
    guideTitle: 'Bots guide: the AI team plugin for DeepSeek Harness', guideH1: 'The Bots guide', guideDesc: 'Every feature of the Bots plugin in full: install, teams, chat, the board, tasks, memory, models, apps, the phone app, chat apps and where data lives.',
    logTitle: 'Bots changelog: what changed in each version', logH1: 'Changelog', logDesc: 'New features, fixes and upgrade notes for every version of Bots, the AI team plugin for DeepSeek Harness, newest first.',
    lostTitle: 'No page here', lost: 'The address may be mistyped, or the page has moved. Carry on from here:' },
};

// ---------------------------------------------------------------- addresses

const path = (lang, rest = '') => SITE.base + LOCALE[lang].prefix + rest;
const url = (p) => SITE.origin + p;
const guidePath = (lang, slug) => path(lang, `guide/${slug ? `${slug}/` : ''}`);
/** Guide pages a language has; the videos page is Chinese only. */
const pagesOf = (lang) => GUIDE.filter((p) => p[lang]);
const blob = `${SITE.repo}/blob/main/`;

// ---------------------------------------------------------------- pictures

mkdirSync(cache, { recursive: true });
const written = new Set();

/** A WebP of a repo picture, cropped and scaled; encoded once and kept in the cache. */
async function webp(file, width, crop) {
  const src = join(root, file);
  const name = `${file.replace(/^.*\//, '').replace(/\.png$/, '')}${crop ? '-part' : ''}-${width}.webp`;
  const key = createHash('sha1').update(readFileSync(src)).update(JSON.stringify([width, crop, 82])).digest('hex');
  const kept = join(cache, `${key}.webp`);
  if (!existsSync(kept)) {
    let img = sharp(src);
    if (crop) img = img.extract({ left: crop[0], top: crop[1], width: crop[2], height: crop[3] });
    writeFileSync(kept, await img.resize({ width, withoutEnlargement: true }).webp({ quality: 82, effort: 5 }).toBuffer());
  }
  if (!written.has(name)) { mkdirSync(join(dist, 'img'), { recursive: true }); cpSync(kept, join(dist, 'img', name)); written.add(name); }
  return `${SITE.base}img/${name}`;
}

/** <img> for a screenshot in docs/, sized for the slot it sits in. */
async function shot(name, lang, { sizes, crop, eager = false, link = false }) {
  const file = `docs/${lang === 'en' && existsSync(join(root, `docs/en-${name}.png`)) ? 'en-' : ''}${name}.png`;
  const meta = await sharp(join(root, file)).metadata();
  const [w, h] = crop ? [crop[2], crop[3]] : [meta.width, meta.height];
  const widths = [720, 1200, 1800, 2400].filter((x) => x < w).concat(w <= 2400 ? [w] : []);
  const set = await Promise.all(widths.map((x) => webp(file, x, crop)));
  const mid = set[Math.min(1, set.length - 1)];
  const img = `<img src="${mid}" srcset="${set.map((s, i) => `${s} ${widths[i]}w`).join(', ')}" sizes="${sizes}" width="${w}" height="${h}" alt="${esc(ALT[name]?.[lang] ?? '')}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;
  return link ? `<a class="shot" href="${set.at(-1)}">${img}</a>` : img;
}

// ---------------------------------------------------------------- dates

/** When lines of a file last changed, from git; the whole file when no range is given. */
const blamed = new Map();
function changed(file, from = 1, to = Infinity) {
  if (!blamed.has(file)) {
    const out = execFileSync('git', ['blame', '--line-porcelain', '--', file], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
    blamed.set(file, [...out.matchAll(/^committer-time (\d+)$/gm)].map((m) => Number(m[1])));
  }
  return new Date(Math.max(...blamed.get(file).slice(from - 1, to)) * 1000).toISOString().slice(0, 10);
}
const latest = (...days) => days.sort().at(-1);
const committed = (...files) => execFileSync('git', ['log', '-1', '--format=%cs', '--', ...files], { cwd: root, encoding: 'utf8' }).trim() || new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------- the guide's sections and the links between them

const SOURCE = { zh: { guide: 'docs/guide.md', log: 'CHANGELOG.md' }, en: { guide: 'docs/guide.en.md', log: 'CHANGELOG.en.md' } };
const guide = {};
const anchors = {}; // lang → heading id → address on this site
for (const lang of LANGS) {
  const [intro, ...rest] = sections(read(SOURCE[lang].guide));
  const byTitle = new Map(rest.map((s) => [s.title, s]));
  anchors[lang] = new Map();
  const pages = pagesOf(lang).map((page) => {
    const parts = page[lang].sections.map((title) => {
      const s = byTitle.get(title);
      if (!s) throw new Error(`site/pages.mjs: ${SOURCE[lang].guide} has no section “${title}” (page ${page.slug})`);
      byTitle.delete(title);
      return s;
    });
    parts.forEach((s, i) => {
      anchors[lang].set(s.id, guidePath(lang, page.slug) + (i ? `#${encodeURIComponent(s.id)}` : ''));
      for (const h of s.headings) anchors[lang].set(h.id, `${guidePath(lang, page.slug)}#${encodeURIComponent(h.id)}`);
    });
    return { ...page, parts, modified: latest(...parts.map((s) => changed(SOURCE[lang].guide, s.from, s.to))) };
  });
  if (byTitle.size) throw new Error(`site/pages.mjs: no page takes these sections of ${SOURCE[lang].guide}: ${[...byTitle.keys()].join(' / ')}`);
  guide[lang] = { intro, pages };
}

/** Where a link written for GitHub goes on this site. */
function linker(lang, from) {
  return (href) => {
    if (href.startsWith('#')) return toAnchor(lang, href.slice(1), from);
    let file = href.startsWith(blob) ? href.slice(blob.length) : /^[a-z]+:/i.test(href) ? null : href;
    if (file === null) return href;
    file = file.replace(/^(\.\.?\/)+/, '');
    const [, name, hash = ''] = /^([^#]*)#?(.*)$/.exec(file);
    const to = /\.en\.md$/.test(name) ? 'en' : /\.md$/.test(name) ? 'zh' : lang;
    if (/^(docs\/)?guide(\.en)?\.md$/.test(name)) return hash ? toAnchor(to, hash, from) : guidePath(to);
    if (/^README(\.en|\.zh-CN)?\.md$/.test(name)) return path(to);
    if (/^CHANGELOG(\.en|\.zh-CN)?\.md$/.test(name)) return path(to, 'changelog/') + (hash && `#${hash}`);
    return blob + file;
  };
}
function toAnchor(lang, hash, from) {
  const id = decodeURIComponent(hash);
  const to = anchors[lang].get(id);
  if (!to) console.warn(`${from}: no heading #${id} in ${SOURCE[lang].guide}; linking to the guide`);
  return to ?? guidePath(lang);
}

/** marked renders in one go, so pictures go in as marks and are filled in afterwards. */
async function article(md, lang, options) {
  const shots = [];
  const out = render(md, { ...options, image: (src, alt) => {
    const m = /\/docs\/(?:en-)?([\w-]+)\.png$/.exec(src);
    if (!m) return `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy">`;
    shots.push(m[1]);
    return `\u0000${shots.length - 1}\u0000`;
  } });
  const html = await Promise.all(shots.map((n) => shot(n, lang, { sizes: '(max-width: 860px) 100vw, 760px', link: true })));
  return { toc: out.toc, html: out.html.replace(/\u0000(\d+)\u0000/g, (_, i) => html[i]) };
}

/** Drops “简体中文 | English …” and other lines that only make sense on GitHub. */
const withoutSwitcher = (md) => md.replace(/^(简体中文 \| |\[简体中文\]\().*$/m, '');

// ---------------------------------------------------------------- the page around the content

const jsonld = (graph) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>`;
const PERSON = { '@type': 'Person', '@id': 'https://kadaliao.github.io/#person', name: 'Kada Liao', url: 'https://kadaliao.github.io/' };
const website = (lang) => ({ '@type': 'WebSite', '@id': `${url(path(lang))}#website`, name: 'Bots for DeepSeek Harness', alternateName: ['Bots', 'DSH Bots', 'dsh-bots'], url: url(path(lang)), inLanguage: LOCALE[lang].html, publisher: { '@id': PERSON['@id'] } });
const crumbs = (items) => ({ '@type': 'BreadcrumbList', itemListElement: items.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: url(p) })) });

const sitemap = [];
const THEME_ICONS = '<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7z"/></svg>';

/**
 * @param at    the page's address in each language that has it, e.g. { zh: '/dsh-bots/', en: '/dsh-bots/en/' }
 */
function page({ lang, at, title, ogTitle = title, description, body, graph = [], type = 'website', modified, head = '', cls = '', index = true }) {
  const t = UI[lang];
  const self = at[lang];
  const other = lang === 'zh' ? 'en' : 'zh';
  const alternates = LANGS.filter((l) => at[l]).map((l) => [l, url(at[l])]);
  const image = `${SITE.origin}${SITE.base}assets/og-${lang}.png`;
  const hreflang = alternates.length > 1
    ? [...alternates.map(([l, u]) => `<link rel="alternate" hreflang="${l}" href="${u}">`), `<link rel="alternate" hreflang="x-default" href="${url(at.en)}">`].join('\n') : '';
  if (index) sitemap.push({ loc: url(self), alternates, modified });
  const html = `<!doctype html>
<html lang="${LOCALE[lang].html}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${index ? `<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="${url(self)}">
${hreflang}
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="Bots for DeepSeek Harness">
<meta property="og:title" content="${esc(ogTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url(self)}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(HOME[lang].og)}">
<meta property="og:locale" content="${LOCALE[lang].og}">
${at[other] ? `<meta property="og:locale:alternate" content="${LOCALE[other].og}">` : ''}
<meta name="twitter:card" content="summary_large_image">` : '<meta name="robots" content="noindex">'}
<meta name="theme-color" content="#17123a">
<link rel="icon" href="${SITE.base}assets/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${SITE.base}assets/apple-touch-icon.png">
<link rel="preload" href="${SITE.base}assets/rubik.woff2" as="font" type="font/woff2" crossorigin>
<script>document.documentElement.classList.add('js');try{if(localStorage.getItem('dsh-bots-theme')==='light')document.documentElement.dataset.theme='light'}catch{}</script>
<link rel="stylesheet" href="${SITE.base}assets/style.css">
<script src="${SITE.base}assets/site.js" defer></script>
${head}${graph.length ? jsonld(graph) : ''}
</head>
<body${cls ? ` class="${cls}"` : ''}>
<a class="skip" href="#main">${t.skip}</a>
<header class="top"><div class="wrap">
<a class="brand" href="${path(lang)}"><img src="${SITE.base}assets/icon.svg" width="32" height="32" alt=""><span>Bots</span></a>
<nav aria-label="${t.nav}">
<a href="${guidePath(lang)}">${t.guide}</a>
${lang === 'zh' ? `<a href="${guidePath(lang, 'videos')}">${t.videos}</a>` : `<a href="${SITE.youtube}">${t.videos}</a>`}
<a href="${path(lang, 'changelog/')}">${t.changelog}</a>
<a href="${SITE.repo}">GitHub</a>
</nav>
<a class="lang" href="${at[other] ?? path(other)}" hreflang="${other}" lang="${LOCALE[other].html}">${t.other}</a>
<button type="button" class="theme" aria-label="${t.light}" title="${t.light}" data-light="${t.light}" data-dark="${t.dark}">${THEME_ICONS}</button>
</div></header>
<main id="main">
${body}
</main>
<footer><div class="wrap">
${Object.keys(GROUPS).map((g) => `<nav aria-label="${GROUPS[g][lang]}"><h2>${GROUPS[g][lang]}</h2><ul>${pagesOf(lang).filter((p) => p.group === g).map((p) => `<li><a href="${guidePath(lang, p.slug)}">${esc(p[lang].nav)}</a></li>`).join('')}</ul></nav>`).join('\n')}
<nav aria-label="Bots"><h2>Bots</h2><ul>
<li><a href="${path(lang, 'changelog/')}">${t.changelog}</a></li><li><a href="${SITE.repo}">${t.github}</a></li><li><a href="${SITE.npm}">npm</a></li><li><a href="${SITE.repo}/issues">${t.issues}</a></li><li><a href="${SITE.appStore}">${t.app}</a></li><li><a href="${PERSON.url}">${t.author}</a></li></ul></nav>
<p class="legal">${t.legal}</p>
</div></footer>
</body>
</html>
`;
  const file = join(dist, self.slice(SITE.base.length), self.endsWith('/') ? 'index.html' : '');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html.replace(/\n{2,}/g, '\n'));
}

// ---------------------------------------------------------------- pages

const both = (rest) => ({ zh: path('zh', rest), en: path('en', rest) });
const wrapHeadline = (parts, lang) => parts.map((p) => `<span>${p}</span>`).join(lang === 'en' ? ' ' : '');
const more = (lang, [slug, label]) => `<a class="more" href="${guidePath(lang, slug)}">${label}</a>`;
const code = (lang, text) => `<div class="code"><pre><code>${esc(text)}</code></pre><button type="button" class="copy" data-copied="${UI[lang].copied}">${UI[lang].copy}</button></div>`;

/** One team at work, read from top to bottom: what you ask, what each bot does, what comes back to you. */
function crew(lang, team, h) {
  const atlas = `<span class="atlas" style="--c:#7c5cff">${bot('atlas')}</span>`;
  let turn = 0;
  const rows = team.bots.map((x) => {
    const at = x.lead ? 0.3 : x.task ? 0.7 + turn++ * 0.25 : 0;
    const name = `<b>${x.name}</b> ${x.role}${x.lead ? `<i>${h.lead}</i>` : ''}`;
    const state = x.task && !x.lead ? `<p class="state" style="--end:${(at + 1.2).toFixed(2)}s"><span class="doing">${h.doing}</span><span class="done">${x.done ?? h.done}</span></p>` : '';
    return `<li class="row${x.task ? '' : ' off'}" style="--c:${x.color};--at:${at.toFixed(2)}s">${bot(x.id, { idle: !x.task })}<div class="say${x.task ? '' : ' rest'}"><div><p class="who">${name}</p><p>${x.task ?? h.idle}</p></div>${state}</div></li>`;
  }).join('\n');
  return `<div class="crew" id="crew-${team.id}" role="tabpanel" aria-labelledby="tab-${team.id}">
<div class="ask">${atlas}<p><span>${h.asked}</span><q>${team.ask}</q></p></div>
<ul class="rows">
${rows}
</ul>
<div class="ask report" style="--at:${(0.7 + turn * 0.25 + 1.2).toFixed(2)}s">${atlas}<p><span>${h.reported}</span><q>${team.report}</q></p></div></div>`;
}

async function home(lang) {
  const h = HOME[lang];
  const logo = path(lang, 'changelog/');
  const features = await Promise.all(h.features.map(async (f) => `<section class="feature" id="${f.id}"><div class="text"><h2>${f.h}</h2><p>${f.p}</p>${more(lang, f.link)}</div>
<div class="pic">${await shot(f.img, lang, { crop: f.crop, sizes: '(max-width: 900px) 100vw, 62vw' })}</div></section>`));
  const logos = await Promise.all(LOGOS.map(async ([id, name]) => `<li><img src="${await webp(`logos/${id}.png`, 128)}" width="56" height="56" alt="" loading="lazy">${name}</li>`));
  const body = `<div class="hero wrap">
<div class="pitch"><h1>${wrapHeadline(h.h1, lang)}</h1>
<p class="lede">${h.lede}</p>
<p class="actions"><a class="btn" href="#install">${h.install}</a><a class="btn quiet" href="${lang === 'zh' ? guidePath('zh', 'videos') : SITE.youtube}">${h.watch}</a></p>
<p class="note">${h.note(version).replace('{changelog}', logo)}</p></div>
<div class="demo">
<div class="tabs" role="tablist" aria-label="${h.tabs}">${h.teams.map((t, i) => `<button type="button" role="tab" id="tab-${t.id}" aria-controls="crew-${t.id}" aria-selected="${!i}"${i ? ' tabindex="-1"' : ''}>${t.name}</button>`).join('')}</div>
${h.teams.map((t) => crew(lang, t, h)).join('\n')}
<p class="caption">${h.example} ${more(lang, ['teams', h.exampleLink])}</p>
</div>
</div>
<div class="features">
${features.join('\n')}
</div>
<section class="tools wrap"><div class="text"><h2>${h.tools.h}</h2><p>${h.tools.p}</p><p class="links">${h.tools.links.map((l) => more(lang, l)).join('')}</p></div>
<ul class="logos">${logos.join('')}</ul></section>
<section class="phone"><div class="wrap"><div class="text"><h2>${h.phone.h}</h2><p>${h.phone.p}</p>
<p class="actions"><a class="btn" href="${SITE.appStore}">${h.phone.ios}</a><a class="btn quiet" href="${esc(SITE.apk)}">${h.phone.apk}</a></p>
<p class="note">${h.phone.note}</p>${more(lang, h.phone.link)}</div>
<div class="pic">${await shot('mobile', lang, { sizes: '(max-width: 900px) 180vw, 1160px' })}</div></div></section>
<section class="data wrap"><h2>${h.data.h}</h2>
<div class="two">${[h.data.stay, h.data.go].map((s) => `<div><h3>${s.h}</h3><ul>${s.li.map((x) => `<li>${x}</li>`).join('')}</ul></div>`).join('')}</div>${more(lang, h.data.link)}</section>
<section class="install" id="install"><div class="wrap"><h2>${h.start.h}</h2><ol>${h.start.steps.map((s) => `<li><h3>${s.h}</h3><p>${s.p}</p>${s.code ? code(lang, s.code) : ''}</li>`).join('')}</ol>
<div class="alt"><p>${h.start.alt}</p>${code(lang, h.start.altCode)}<p class="links">${h.start.links.map((l) => more(lang, l)).join('')}</p></div></div></section>
<section class="faq wrap" id="faq"><h2>${h.faqH}</h2><div>${h.faq.map(([q, a]) => `<details><summary><h3>${q}</h3></summary><p>${a}</p></details>`).join('')}</div></section>`;

  const app = `${url(path(lang))}#software`;
  page({
    lang, at: both(''), title: h.title, description: h.description, cls: 'home', body,
    modified: latest(committed('site/home.mjs', 'site/build.mjs'), changed('CHANGELOG.md', 1, 12)),
    graph: [
      { ...PERSON, sameAs: ['https://github.com/kadaliao'] },
      website(lang),
      { '@type': 'SoftwareApplication', '@id': app, name: 'Bots', alternateName: ['DSH Bots', '@kadaliao/dsh-bots'], url: url(path(lang)), description: h.description, inLanguage: ['zh-CN', 'en'], applicationCategory: 'BusinessApplication', applicationSubCategory: 'DeepSeek Harness plugin', operatingSystem: 'macOS, Windows, Linux', softwareRequirements: 'DeepSeek Harness', softwareVersion: version, license: `${blob}LICENSE`, isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, downloadUrl: SITE.npm, releaseNotes: url(path(lang, 'changelog/')), softwareHelp: { '@type': 'CreativeWork', url: url(guidePath(lang)) }, screenshot: url(await webp(lang === 'en' ? 'docs/en-chat.png' : 'docs/chat.png', 1800)), author: { '@id': PERSON['@id'] }, sameAs: [SITE.repo, SITE.npm] },
      { '@type': 'MobileApplication', name: 'DSH Bots', url: SITE.appStore, description: h.phone.p, applicationCategory: 'BusinessApplication', operatingSystem: 'iOS, Android', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, author: { '@id': PERSON['@id'] } },
      { '@type': 'FAQPage', '@id': `${url(path(lang))}#faq`, mainEntity: h.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    ],
  });
}

const sidebar = (lang, current) => `<nav class="chapters" aria-label="${UI[lang].chapters}"><details open><summary>${UI[lang].chapters}</summary>
${Object.keys(GROUPS).map((g) => `<h2>${GROUPS[g][lang]}</h2><ul>${pagesOf(lang).filter((p) => p.group === g).map((p) => `<li><a href="${guidePath(lang, p.slug)}"${p.slug === current ? ' aria-current="page"' : ''}>${esc(p[lang].nav)}</a></li>`).join('')}</ul>`).join('')}
</details></nav>`;

const tocOf = (lang, toc, label = UI[lang].toc) => `<nav class="toc" aria-label="${label}"><h2>${label}</h2><ul>${toc.map((x) => `<li><a href="#${encodeURIComponent(x.id)}">${esc(x.text)}</a></li>`).join('')}</ul></nav>`;

const trail = (lang, items) => `<p class="trail">${items.map(([name, p]) => `<a href="${p}">${esc(name)}</a>`).join('<span aria-hidden="true">/</span>')}</p>`;

async function guidePages(lang) {
  const t = UI[lang];
  const { intro, pages } = guide[lang];
  for (const [i, p] of pages.entries()) {
    const c = p[lang];
    const [first, ...rest] = p.parts;
    const link = linker(lang, `${lang} guide/${p.slug}`);
    const head = await article(first.lines.slice(1).join('\n'), lang, { ids: first.headings, shift: -1, link });
    const tail = await Promise.all(rest.map((s) => article(s.lines.join('\n'), lang, { ids: [{ id: s.id, text: s.title }, ...s.headings], link })));
    const toc = [head, ...tail].flatMap((x) => x.toc).filter((x) => x.level === 2);
    const near = [[t.prev, pages[i - 1]], [t.next, pages[i + 1]]].map(([label, q]) => (q ? `<a href="${guidePath(lang, q.slug)}"><span>${label}</span>${esc(q[lang].nav)}</a>` : '<span></span>')).join('');
    const at = Object.fromEntries(LANGS.filter((l) => p[l]).map((l) => [l, guidePath(l, p.slug)]));
    page({
      lang, at, title: `${c.title}${lang === 'zh' ? '｜Bots 手册' : ' | Bots'}`, ogTitle: c.title, description: c.description, type: 'article', modified: p.modified, cls: 'doc',
      head: p.slug === 'mobile-app' ? '<meta name="apple-itunes-app" content="app-id=6843223617">\n' : '',
      graph: [
        crumbs([[t.home, path(lang)], [t.guide, guidePath(lang)], [c.nav, at[lang]]]),
        { '@type': 'TechArticle', headline: c.h1, description: c.description, inLanguage: LOCALE[lang].html, dateModified: p.modified, mainEntityOfPage: url(at[lang]), image: `${SITE.origin}${SITE.base}assets/og-${lang}.png`, author: PERSON, isPartOf: website(lang) },
      ],
      body: `<div class="wrap shell">${sidebar(lang, p.slug)}
<article${toc.length > 1 ? '' : ' class="wide"'}>${trail(lang, [[t.home, path(lang)], [t.guide, guidePath(lang)]])}
<h1 id="${esc(first.id)}">${esc(c.h1)}</h1>
<div class="prose">${head.html}${tail.map((x) => x.html).join('')}</div>
<p class="meta">${t.updated} <time datetime="${p.modified}">${p.modified}</time><a href="${blob}${SOURCE[lang].guide}">${t.edit}</a></p>
<nav class="near" aria-label="${t.prev} / ${t.next}">${near}</nav></article>
${toc.length > 1 ? tocOf(lang, toc) : ''}</div>`,
    });
  }
  // The guide's front page: what comes before its first section, then every chapter with its description.
  const text = withoutSwitcher(intro.lines.slice(1).join('\n')).replace(/^这里是.*\n|^This is the full.*\n/m, '').replace(/^- [^\n]*\]\(#[^\n]*\n/gm, '');
  const { html } = await article(text, lang, { ids: intro.headings.slice(1), link: linker(lang, `${lang} guide`) });
  const modified = latest(...pages.map((p) => p.modified));
  page({
    lang, at: both('guide/'), title: t.guideTitle, description: t.guideDesc, modified, cls: 'doc',
    graph: [crumbs([[t.home, path(lang)], [t.guide, guidePath(lang)]])],
    body: `<div class="wrap shell">${sidebar(lang)}<article class="wide">${trail(lang, [[t.home, path(lang)]])}<h1>${t.guideH1}</h1><div class="prose">${html}</div>
<div class="index">${Object.keys(GROUPS).map((g) => `<section><h2>${GROUPS[g][lang]}</h2><dl>${pages.filter((p) => p.group === g).map((p) => `<dt><a href="${guidePath(lang, p.slug)}">${esc(p[lang].h1)}</a></dt><dd>${esc(p[lang].description)}</dd>`).join('')}</dl></section>`).join('')}</div></article></div>`,
  });
}

async function changelog(lang) {
  const t = UI[lang];
  const [, ...versions] = sections(read(SOURCE[lang].log));
  const md = versions.map((s) => s.lines.join('\n')).join('\n');
  const { html, toc } = await article(md, lang, { ids: versions.flatMap((s) => [{ id: s.id, text: s.title }, ...s.headings]), link: linker(lang, `${lang} changelog`) });
  page({
    lang, at: both('changelog/'), title: t.logTitle, description: t.logDesc, modified: changed(SOURCE[lang].log), cls: 'doc log',
    graph: [crumbs([[t.home, path(lang)], [t.changelog, path(lang, 'changelog/')]])],
    body: `<div class="wrap shell">${tocOf(lang, toc.filter((x) => x.level === 2).map((x) => ({ ...x, text: x.text.split(' — ')[0] })), t.versions)}
<article class="wide">${trail(lang, [[t.home, path(lang)]])}<h1>${t.logH1}</h1><div class="prose">${html}</div></article></div>`,
  });
}

function notFound() {
  const list = (lang) => `<section lang="${LOCALE[lang].html}"><h1>${UI[lang].lostTitle}</h1><p>${UI[lang].lost}</p><p class="links"><a class="more" href="${path(lang)}">${UI[lang].home}</a>${[['install', ''], ['teams', '']].map(([s]) => more(lang, [s, GUIDE.find((p) => p.slug === s)[lang].nav])).join('')}<a class="more" href="${guidePath(lang)}">${UI[lang].guide}</a></p></section>`;
  page({ lang: 'zh', at: { zh: `${SITE.base}404.html` }, title: '404｜Bots', description: '', index: false, cls: 'lost', body: `<div class="wrap"><span class="atlas" style="--c:#7c5cff">${bot('scout', { idle: true })}</span>${list('zh')}${list('en')}</div>` });
}

// ---------------------------------------------------------------- go

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'assets'), { recursive: true });
cpSync(join(here, 'assets'), join(dist, 'assets'), { recursive: true });
cpSync(join(here, 'static'), dist, { recursive: true }); // served as they are, at the top of the site
cpSync(join(root, 'icon.svg'), join(dist, 'assets/icon.svg'));
cpSync(join(here, 'node_modules/@fontsource-variable/rubik/files/rubik-latin-wght-normal.woff2'), join(dist, 'assets/rubik.woff2'));
await sharp(join(root, 'icon.svg'), { density: 300 }).resize(180, 180).flatten({ background: '#5b6be5' }).png().toFile(join(dist, 'assets/apple-touch-icon.png'));

for (const lang of LANGS) { await home(lang); await guidePages(lang); await changelog(lang); }
notFound();

const xhtml = (e) => (e.alternates.length > 1 ? [...e.alternates, ['x-default', e.alternates.find(([l]) => l === 'en')[1]]].map(([l, u]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${u}"/>`).join('') : '');
writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${sitemap.map((e) => `<url><loc>${e.loc}</loc><lastmod>${e.modified}</lastmod>${xhtml(e)}</url>`).join('\n')}
</urlset>
`);
writeFileSync(join(dist, '.nojekyll'), '');
console.log(`${sitemap.length} pages, ${written.size} pictures → site/dist`);
