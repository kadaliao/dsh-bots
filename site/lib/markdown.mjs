// Markdown to HTML for the guide and the changelog: GitHub's heading ids, links between documents turned into
// links between pages, screenshots turned into responsive WebP.
import { Marked } from 'marked';

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Heading text without its inline Markdown. */
export const plain = (s) => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '').trim();

/** A heading's id as GitHub makes it, so links written for GitHub land on the same heading here. */
export function slugger() {
  const seen = new Map();
  return (text) => {
    const base = plain(text).toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n ? `${base}-${n}` : base;
  };
}

/** Every `## ` section of a document with its line range (1-based, inclusive), plus what comes before the first. */
export function sections(md) {
  const slug = slugger();
  const out = [{ title: null, from: 1, lines: [], headings: [] }];
  let fence = false;
  md.split('\n').forEach((line, i) => {
    if (/^\s*```/.test(line)) fence = !fence;
    const h = fence ? null : /^(#{1,6}) (.+)$/.exec(line);
    if (h && h[1].length === 2) out.push({ title: plain(h[2]), id: slug(h[2]), from: i + 1, lines: [], headings: [] });
    else if (h) out.at(-1).headings.push({ level: h[1].length, text: plain(h[2]), id: slug(h[2]) });
    out.at(-1).lines.push(line);
  });
  for (const s of out) s.to = s.from + s.lines.length - 1;
  return out;
}

/** Joins wrapped Chinese lines, which a browser would otherwise show with a space at every line end. */
function joinChinese(md) {
  const han = '[\\p{Script=Han}\\u3000-\\u303f\\uff00-\\uffef]';
  const ends = new RegExp(`${han}$`, 'u');
  const starts = new RegExp(`^\\s*${han}`, 'u');
  let fence = false;
  return md.split('\n').reduce((out, line) => {
    const last = out.at(-1) ?? '';
    if (/^\s*```/.test(line)) fence = !fence;
    else if (!fence && ends.test(last) && starts.test(line) && !/^\s*[#|]/.test(last)) { out[out.length - 1] = last + line.trimStart(); return out; }
    out.push(line);
    return out;
  }, []).join('\n');
}

/**
 * @param md      the Markdown
 * @param ids     ids for its headings, in order
 * @param shift   how far to move heading levels (-1 turns ### into <h2>)
 * @param link    (href) => { href, external }
 * @param image   (src, alt) => html
 */
export function render(md, { ids, shift = 0, link, image }) {
  const queue = [...ids];
  const toc = [];
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        const { id, text } = queue.shift() ?? { id: '', text: '' };
        const level = Math.max(2, depth + shift);
        toc.push({ id, text, level });
        return `<h${level} id="${esc(id)}"><a class="anchor" href="#${encodeURIComponent(id)}">${html}</a></h${level}>\n`;
      },
      link({ href, title, tokens }) {
        const to = link(href);
        const t = title ? ` title="${esc(title)}"` : '';
        return `<a href="${esc(to)}"${t}>${this.parser.parseInline(tokens)}</a>`;
      },
      image({ href, text }) { return image(href, text); },
      table(token) {
        const row = (cells, tag) => `<tr>${cells.map((c) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`).join('')}</tr>`;
        return `<div class="table"><table><thead>${row(token.header, 'th')}</thead><tbody>${token.rows.map((r) => row(r, 'td')).join('')}</tbody></table></div>\n`;
      },
    },
  });
  const html = marked.parse(joinChinese(md.replace(/<!--[\s\S]*?-->/g, '')));
  if (queue.length) throw new Error(`headings out of step: ${queue.map((h) => h.text).join(', ')}`);
  return { html, toc };
}
