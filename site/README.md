# The website

https://kadaliao.github.io/dsh-bots/ in Chinese, https://kadaliao.github.io/dsh-bots/en/ in English. Static pages, no framework.

```sh
npm ci
npm run build   # → dist/
npm run check   # links, headings, titles and descriptions, language pairs, sitemap
npm run dev     # http://localhost:4173/dsh-bots/
```

A push to `main` that touches the site, the guide, a screenshot or the changelog publishes it (`.github/workflows/site.yml`).

| To change | Edit |
| --- | --- |
| The guide and the changelog | `docs/guide.md`, `docs/guide.en.md`, `CHANGELOG*.md`; the pages are made from them |
| Which chapter is on which page, its address, title and search description | `pages.mjs` |
| The home page's words | `home.mjs` |
| The bots' faces | `lib/bots.mjs`, then `npm run og` for the share pictures (needs Chrome) |
| Looks | `assets/style.css` |
| Dark and light | the two sets of colours at the top of `assets/style.css`; the button is in `assets/site.js`. Dark is the default |
| Files served as they are, such as the one that proves to Google Search Console who owns the site (keep it) | `static/` |

A new `## ` chapter in the guide has to be added to `pages.mjs`: the build stops and names it otherwise. Links between
documents are written for GitHub and turned into links between pages; screenshots in `docs/` become WebP in several sizes.
Take screenshots of the light interface: in dark mode the site turns them dark by itself (`--photo` in `assets/style.css`).
