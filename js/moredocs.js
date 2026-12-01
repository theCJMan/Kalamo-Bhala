// Reading OpenDocument (.odt, .ods, .odp), saved web pages (.html, .htm) and Rich Text (.rtf) on the phone: ports of
// the desktop's Python readers (kalamo/docimport.py odt_to_md and odp_to_md, kalamo/moreimport.py ods_to_md,
// html_to_md and rtf_to_md; DECISIONS 37, 41.4 and 42), so a file comes out as the same Markdown on both. OpenDocument
// files are ZIP files of XML (the ZIP reader of office.js, DOMParser); a web page is read with DOMParser into an inert
// document (nothing is fetched, nothing runs) and walked the way the desktop's HTMLParser sees it. Old Word (.doc) is
// in olddoc.js.
import { openZip, esc, escLineStart, runsToMd, tableMd, joinBlocks, stripBold, sheetsMd, MAX_ROWS, MAX_COLS } from './office.js';
import { token, tokensToMarkdown } from './footnotes.js';

const TX = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0';
const TB = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0';
const ST = 'urn:oasis:names:tc:opendocument:xmlns:style:1.0';
const FO = 'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0';
const DR = 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0';
const XL = 'http://www.w3.org/1999/xlink';
const OFF = 'urn:oasis:names:tc:opendocument:xmlns:office:1.0';
const PR = 'urn:oasis:names:tc:opendocument:xmlns:presentation:1.0';

// ---------- XML helpers (ElementTree's find / findall / iter) ----------
const is = (el, ns, name) => el && el.nodeType === 1 && el.namespaceURI === ns && el.localName === name;
const kids = (el, ns, name) => (el ? [...el.children].filter((c) => is(c, ns, name)) : []);
const find = (el, ns, name) => kids(el, ns, name)[0] || null;
/** ElementTree's iter(): the element itself (when it matches) and every descendant, in document order. */
const iter = (el, ns, name) => (el ? [...(is(el, ns, name) ? [el] : []), ...el.getElementsByTagNameNS(ns, name)] : []);
const attr = (el, ns, name) => (el && el.hasAttributeNS(ns, name) ? el.getAttributeNS(ns, name) : null);
const int = (v, dflt) => { const n = parseInt(v ?? dflt, 10); return Number.isNaN(n) ? parseInt(dflt, 10) : n; };
const suffix = (path) => (String(path).split('/').pop().match(/(\.[^.]*)$/) || [, ''])[1];

async function xmlOf(z, name) {
  const doc = new DOMParser().parseFromString(await z.text(name), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error(`${name} in the file cannot be read`);
  return doc.documentElement;
}
function zipOf(buf, kind) {
  try { return openZip(buf); } catch (e) { throw new Error(`it is not a valid ${kind} file (or it is password-protected)`); }
}
async function contentOf(z, kind) {
  try { return await xmlOf(z, 'content.xml'); } catch (e) { throw new Error(`it is not a valid ${kind} file (or it is password-protected)`); }
}
async function styleRoots(z, content) {
  return [content, ...(z.has('styles.xml') ? [await xmlOf(z, 'styles.xml')] : [])];
}
/** (bold, italic, strike) of a style's own text properties. */
function textProps(s) {
  const tp = find(s, ST, 'text-properties');
  if (!tp) return null;
  const strike = attr(tp, ST, 'text-line-through-style');
  return [attr(tp, FO, 'font-weight') === 'bold', attr(tp, FO, 'font-style') === 'italic', strike != null && strike !== 'none'];
}
/** Follow a style's parents (at most 10) to the first one in `map`. */
function inherited(map, parent, name, dflt) {
  let seen = 0;
  while (name && seen < 10) {
    if (map.has(name)) return map.get(name);
    name = parent.get(name); seen++;
  }
  return dflt;
}
const NONE = [false, false, false];
const orMarks = (base, p) => base.map((a, i) => a || p[i]);
const textish = (c) => c.nodeType === 3 || c.nodeType === 4;

// ---------- OpenDocument text (.odt) ----------
export async function odtToMd(buf, pics) {
  const z = zipOf(buf, 'ODT');
  const content = await contentOf(z, 'ODT');
  const props = new Map(), parent = new Map(), headingStyle = new Map(), listKind = new Map();
  for (const root of await styleRoots(z, content)) {
    for (const s of iter(root, ST, 'style')) {
      const name = attr(s, ST, 'name');
      parent.set(name, attr(s, ST, 'parent-style-name'));
      const p = textProps(s);
      if (p) props.set(name, p);
      const m = /^heading(?:_20_|\s)?(\d)/.exec((attr(s, ST, 'display-name') || name || '').toLowerCase().replaceAll(' ', '_20_'));
      if (m) headingStyle.set(name, parseInt(m[1], 10));
    }
    for (const ls of iter(root, TX, 'list-style')) {
      const first = ls.firstElementChild;
      listKind.set(attr(ls, ST, 'name'), first && is(first, TX, 'list-level-style-number') ? '1. ' : '- ');
    }
  }
  const styleProps = (name) => inherited(props, parent, name, NONE);
  const headLevel = (name) => inherited(headingStyle, parent, name, null);

  async function inline(el, base) {
    const runs = [];
    let picsMd = '';
    for (const c of el.childNodes) {
      if (textish(c)) { if (c.data) runs.push([c.data, ...base]); continue; }
      if (c.nodeType !== 1) continue;
      if (is(c, TX, 'span')) {
        const [r, pm] = await inline(c, orMarks(base, styleProps(attr(c, TX, 'style-name'))));
        runs.push(...r); picsMd += pm;
      } else if (is(c, TX, 's')) runs.push([' '.repeat(Math.max(0, int(attr(c, TX, 'c'), '1'))), ...base]);
      else if (is(c, TX, 'tab') || is(c, TX, 'line-break')) runs.push([' ', ...base]);
      else if (is(c, TX, 'a')) {
        const [r, pm] = await inline(c, base);
        runs.push(...r); picsMd += pm;
      } else if (is(c, TX, 'note')) {   // B25: a footnote or endnote: its mark here, its text at the end
        const nid = (attr(c, TX, 'id') || '').replace(/[^A-Za-z0-9_.-]/g, '') || `n${Object.keys(notes).length + 1}`;
        const nb = find(c, TX, 'note-body');
        const parts = [];
        for (const p of (nb ? iter(nb, TX, 'p') : [])) {
          const t = runsToMd((await inline(p, styleProps(attr(p, TX, 'style-name'))))[0]);
          if (t) parts.push(t);
        }
        notes[nid] = parts.join(' ');
        runs.push([token(nid), false, false, false]);
      } else if (is(c, DR, 'frame')) {
        for (const im of iter(c, DR, 'image')) {
          const href = attr(im, XL, 'href') || '';
          if (href && !href.startsWith('http:') && !href.startsWith('https:') && z.has(href)) picsMd += pics.add(await z.bytes(href), suffix(href));
        }
      }
    }
    return [runs, picsMd];
  }

  const blocks = [];
  const notes = {};   // B25: text:note (footnotes and endnotes)
  async function walk(el, depth = 0, kind = '- ') {
    for (const c of el.children) {
      if (is(c, TX, 'h')) {
        const [runs, pm] = await inline(c, NONE);
        const t = runsToMd(runs);
        const lvl = int(attr(c, TX, 'outline-level'), '1');
        if (t) blocks.push('#'.repeat(Math.min(Math.max(lvl, 1), 6)) + ' ' + stripBold(t));
        if (pm) blocks.push(pm.trim());
      } else if (is(c, TX, 'p')) {
        const sname = attr(c, TX, 'style-name');
        const [runs, pm] = await inline(c, styleProps(sname));
        const t = runsToMd(runs);
        const lvl = headLevel(sname);
        if (t && lvl) blocks.push('#'.repeat(Math.min(lvl, 6)) + ' ' + stripBold(t));
        else if (t && depth) blocks.push('   '.repeat(depth - 1) + kind + t);
        else if (t) blocks.push(escLineStart(t));
        if (pm) blocks.push(pm.trim());
      } else if (is(c, TX, 'list')) {
        const k = listKind.get(attr(c, TX, 'style-name')) ?? kind;
        for (const item of kids(c, TX, 'list-item')) await walk(item, depth + 1, k);
      } else if (is(c, TB, 'table')) {
        const rows = [];
        for (const tr of iter(c, TB, 'table-row')) {
          const row = [];
          for (const cell of kids(tr, TB, 'table-cell')) {
            const runs = [];
            for (const p of iter(cell, TX, 'p')) runs.push(...(await inline(p, NONE))[0], [' ', false, false, false]);
            row.push(runsToMd(runs));
          }
          rows.push(row);
        }
        const t = tableMd(rows);
        if (t) blocks.push(t);
      } else if (is(c, TX, 'section') || is(c, OFF, 'text')) await walk(c, depth, kind);
    }
  }
  const body = find(find(content, OFF, 'body'), OFF, 'text');
  await walk(body || content);
  return { md: tokensToMarkdown(joinBlocks(blocks), notes), warnings: [] };
}

// ---------- OpenDocument slides (.odp) ----------
export async function odpToMd(buf, pics) {
  const z = zipOf(buf, 'ODP');
  const content = await contentOf(z, 'ODP');
  const props = new Map(), parent = new Map(), hiddenStyles = new Set();
  for (const root of await styleRoots(z, content)) {
    for (const s of iter(root, ST, 'style')) {
      const name = attr(s, ST, 'name');
      parent.set(name, attr(s, ST, 'parent-style-name'));
      const p = textProps(s);
      if (p) props.set(name, p);
      const dp = find(s, ST, 'drawing-page-properties');
      if (dp && attr(dp, PR, 'visibility') === 'hidden') hiddenStyles.add(name);
    }
  }
  const sprops = (name) => inherited(props, parent, name, NONE);
  function runs(el, base) {
    const out = [];
    for (const c of el.childNodes) {
      if (textish(c)) { if (c.data) out.push([c.data, ...base]); continue; }
      if (c.nodeType !== 1) continue;
      if (is(c, TX, 'span') || is(c, TX, 'a')) {
        const p = is(c, TX, 'span') ? sprops(attr(c, TX, 'style-name')) : NONE;
        out.push(...runs(c, orMarks(base, p)));
      } else if (is(c, TX, 's')) out.push([' '.repeat(Math.max(0, int(attr(c, TX, 'c'), '1'))), ...base]);
      else if (is(c, TX, 'tab') || is(c, TX, 'line-break')) out.push([' ', ...base]);
    }
    return out;
  }
  const paraText = (p) => runsToMd(runs(p, sprops(attr(p, TX, 'style-name'))));
  function textBlocks(box, bulleted) {
    const out = [];
    const walk = (el, depth) => {
      for (const c of el.children) {
        if (is(c, TX, 'p') || is(c, TX, 'h')) {
          const t = paraText(c);
          if (t) out.push([Math.max(depth - 1, 0), t, depth > 0 || bulleted]);
        } else if (is(c, TX, 'list')) {
          for (const item of c.children) if (is(item, TX, 'list-item') || is(item, TX, 'list-header')) walk(item, depth + 1);
        }
      }
    };
    walk(box, 0);
    return out;
  }
  async function picture(frame) {
    let md = '';
    for (const im of iter(frame, DR, 'image')) {
      const href = attr(im, XL, 'href') || '';
      if (href && !href.startsWith('http:') && !href.startsWith('https:') && !md && z.has(href)) md = pics.add(await z.bytes(href), suffix(href));
    }
    return md.trim();
  }
  const table = (tbl) => tableMd(iter(tbl, TB, 'table-row').map((tr) => kids(tr, TB, 'table-cell').map((cell) =>
    runsToMd(iter(cell, TX, 'p').flatMap((p) => [...runs(p, NONE), [' ', false, false, false]])))));

  const pres = find(find(content, OFF, 'body'), OFF, 'presentation');
  const blocks = [];
  let n = 0;
  for (const page of kids(pres, DR, 'page')) {
    n++;
    let title = '';
    const body = [], notes = [];
    const shapes = async (el) => {
      for (const c of el.children) {
        if (is(c, PR, 'notes')) {
          for (const f of iter(c, DR, 'frame')) {
            const box = find(f, DR, 'text-box');
            if (box) notes.push(...textBlocks(box, false).map((x) => x[1]));
          }
          continue;
        }
        if (is(c, DR, 'g')) { await shapes(c); continue; }
        if (!['frame', 'custom-shape', 'rect', 'ellipse'].some((t) => is(c, DR, t))) continue;
        const kind = attr(c, PR, 'class');
        if (['page-number', 'date-time', 'footer', 'header'].includes(kind)) continue;
        const tbl = find(c, TB, 'table');
        const box = is(c, DR, 'frame') ? find(c, DR, 'text-box') : c;
        if (tbl) {
          const t = table(tbl);
          if (t) body.push(t);
        } else if (find(c, DR, 'image')) {
          const pm = await picture(c);
          if (pm) body.push(pm);
        } else if (box) {
          const items = textBlocks(box, kind === 'outline');
          if (kind === 'title' && !title) { title = items.map((x) => x[1]).join(' '); continue; }
          for (const [lvl, t, item] of items) body.push(item ? '   '.repeat(Math.min(lvl, 4)) + '- ' + t : escLineStart(t));
        }
      }
    };
    await shapes(page);
    const hidden = hiddenStyles.has(attr(page, DR, 'style-name')) ? ' (hidden slide)' : '';
    blocks.push('# ' + (title ? stripBold(title) : `Slide ${n}`) + hidden, ...body);
    if (notes.length) blocks.push('*Speaker notes:*', ...notes.map(escLineStart));
  }
  return { md: joinBlocks(blocks), warnings: [] };
}

// ---------- OpenDocument spreadsheets (.ods) ----------
function odsText(cell) {
  const walk = (el) => {
    let out = '';
    for (const c of el.childNodes) {
      if (textish(c)) out += c.data;
      else if (c.nodeType !== 1) continue;
      else if (is(c, TX, 's')) out += ' '.repeat(Math.max(0, int(attr(c, TX, 'c'), '1')));
      else if (is(c, TX, 'tab')) out += '\t';
      else if (is(c, TX, 'line-break')) out += ' ';
      else out += walk(c);
    }
    return out;
  };
  return kids(cell, TX, 'p').map(walk).join(' ').trim();
}

export async function odsToMd(buf) {
  const z = zipOf(buf, 'ODS');
  const root = await contentOf(z, 'ODS');
  const sheets = [];
  for (const tb of iter(root, TB, 'table')) {
    const grid = [];
    for (const row of iter(tb, TB, 'table-row')) {
      const cells = [];
      for (const c of row.children) {
        if (!is(c, TB, 'table-cell') && !is(c, TB, 'covered-table-cell')) continue;
        const n = int(attr(c, TB, 'number-columns-repeated'), '1');
        const text = odsText(c);
        const k = Math.max(0, Math.min(n, MAX_COLS * 4));   // blank filler (often thousands): only as many as matter
        for (let i = 0; i < k; i++) cells.push(!text && n > 1 ? '' : text);
      }
      while (cells.length && !cells[cells.length - 1]) cells.pop();
      const reps = int(attr(row, TB, 'number-rows-repeated'), '1');
      if (!cells.length) continue;   // empty rows (often a million repeated) are left out anyway
      for (let i = 0; i < Math.min(reps, MAX_ROWS * 2); i++) grid.push(cells);
    }
    sheets.push([attr(tb, TB, 'name') ?? 'Sheet', grid, false]);
  }
  return sheetsMd(sheets);
}

// ---------- a saved web page (.html, .htm) ----------
const DROP = new Set(['script', 'style', 'noscript', 'template', 'form', 'iframe', 'object', 'embed', 'svg', 'canvas', 'video', 'audio',
  'head', 'button', 'select', 'input', 'textarea', 'nav']);
const VOID = new Set(['input', 'embed', 'br', 'img', 'hr', 'meta', 'link', 'area', 'base', 'col', 'source', 'track', 'wbr']);
const BLOCKS = new Set(['p', 'div', 'section', 'article', 'main', 'header', 'footer', 'aside', 'figure', 'figcaption', 'address', 'dd', 'dt', 'dl']);
const HEADS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const isSpace = (ch) => !!ch && /^\s$/.test(ch);

/** The desktop's _Html (Python's HTMLParser events), fed from a DOM walk. */
class HtmlReader {
  constructor(picture) {
    this.picture = picture; this.out = []; this.runs = []; this.marks = { b: 0, i: 0, s: 0 }; this.skip = 0;
    this.prefix = null; this.lists = []; this.quote = 0; this.pre = null; this.link = null; this.table = null;
    this.cell = null; this.title = ''; this.inTitle = false;
  }
  text(t) {
    if (this.pre != null) this.pre.push(t);
    else if (this.cell != null) this.cell.push(t);
    else this.runs.push([t, this.marks.b > 0, this.marks.i > 0, this.marks.s > 0]);
  }
  raw(md) { if (this.cell != null) this.cell.push(md); else this.runs.push([md, null, null, null]); }
  flush() {
    if (!this.runs.length) return;
    let line = '', plain = [];
    for (const r of [...this.runs, ['', false, false, false]]) {
      if (r[1] === null) {
        line += runsToMd(plain) + (plain.length && isSpace(plain[plain.length - 1][0].slice(-1)) ? ' ' : '') + r[0];
        plain = [];
      } else plain.push(r);
    }
    line += (line && plain.length && isSpace(plain[0][0].slice(0, 1)) ? ' ' : '') + runsToMd(plain);
    this.runs = [];
    line = line.replace(/[ \t]+/g, ' ').trim();
    if (!line) return;
    const pre = this.prefix || '';
    if (!pre) line = escLineStart(line);
    this.out.push('> '.repeat(this.quote) + pre + line);
    this.prefix = null;
  }
  start(tag, el) {
    if (tag === 'title') { this.inTitle = true; return; }
    if (this.skip || DROP.has(tag)) { if (DROP.has(tag) && !VOID.has(tag)) this.skip++; return; }
    if (tag === 'b' || tag === 'strong') this.marks.b++;
    else if (tag === 'i' || tag === 'em' || tag === 'cite') this.marks.i++;
    else if (tag === 's' || tag === 'del' || tag === 'strike') this.marks.s++;
    else if (HEADS.has(tag)) { this.flush(); this.prefix = '#'.repeat(parseInt(tag[1], 10)) + ' '; }
    else if (tag === 'ul' || tag === 'ol') { this.flush(); this.lists.push([tag, 0]); }
    else if (tag === 'li') {
      this.flush();
      const depth = Math.max(0, this.lists.length - 1);
      const kind = this.lists.length ? this.lists[this.lists.length - 1] : ['ul', 0];
      kind[1]++;
      this.prefix = '   '.repeat(depth) + (kind[0] === 'ol' ? `${kind[1]}. ` : '- ');
    } else if (tag === 'blockquote') { this.flush(); this.quote++; }
    else if (tag === 'pre') { this.flush(); this.pre = []; }
    else if (BLOCKS.has(tag)) this.flush();
    else if (tag === 'br') { if (this.cell != null) this.cell.push(' '); else this.flush(); }   // a line break: a new paragraph
    else if (tag === 'hr') { this.flush(); this.out.push('* * *'); }
    else if (tag === 'a') {
      const href = (el.getAttribute('href') || '').trim();
      this.link = [/^(https?:|mailto:)/i.test(href) ? href : null, this.cell != null ? this.cell.length : this.runs.length];
    } else if (tag === 'img') this.raw(this.picture(el.getAttribute('src') || el.getAttribute('data-kalamo-ext-src') || '', (el.getAttribute('alt') || '').trim()));
    else if (tag === 'table') { this.flush(); this.table = []; }
    else if (tag === 'tr' && this.table != null) this.table.push([]);
    else if ((tag === 'td' || tag === 'th') && this.table != null) { if (!this.table.length) this.table.push([]); this.cell = []; }
  }
  end(tag) {
    if (tag === 'title') { this.inTitle = false; return; }
    if (this.skip) { if (DROP.has(tag) && !VOID.has(tag)) this.skip--; return; }
    if (tag === 'b' || tag === 'strong') this.marks.b = Math.max(0, this.marks.b - 1);
    else if (tag === 'i' || tag === 'em' || tag === 'cite') this.marks.i = Math.max(0, this.marks.i - 1);
    else if (tag === 's' || tag === 'del' || tag === 'strike') this.marks.s = Math.max(0, this.marks.s - 1);
    else if (HEADS.has(tag) || tag === 'li' || tag === 'p' || BLOCKS.has(tag)) this.flush();
    else if (tag === 'ul' || tag === 'ol') { this.flush(); this.lists.pop(); }
    else if (tag === 'blockquote') { this.flush(); this.quote = Math.max(0, this.quote - 1); }
    else if (tag === 'pre' && this.pre != null) {
      const code = this.pre.join('').replace(/^\n+|\n+$/g, '');
      this.pre = null;
      if (code.trim()) this.out.push('```\n' + code.replaceAll('```', 'ʼʼʼ') + '\n```');
    } else if (tag === 'a' && this.link) {
      const [href, at] = this.link;
      this.link = null;
      if (href) {
        if (this.cell != null) {
          const words = this.cell.splice(at).join('').trim();
          this.cell.push(words ? `[${esc(words)}](${href})` : href);
        } else {
          const seg = this.runs.splice(at);
          const words = runsToMd(seg.filter((r) => r[1] !== null));
          this.raw(words ? `[${words}](${href.replaceAll(')', '%29').replaceAll(' ', '%20')})` : `<${href}>`);
        }
      }
    } else if ((tag === 'td' || tag === 'th') && this.cell != null) {
      this.table[this.table.length - 1].push(this.cell.join('').replace(/\s+/g, ' ').trim());
      this.cell = null;
    } else if (tag === 'table' && this.table != null) {
      const rows = this.table.filter((r) => r.length);
      this.table = null;
      if (rows.length) this.out.push(tableMd(rows.map((r) => r.map((c) => (c.startsWith('[') || c.startsWith('![') ? c : esc(c))))));
    }
  }
  data(d) {
    if (this.inTitle) { this.title += d; return; }
    if (this.skip) return;
    this.text(this.pre != null ? d : d.replace(/\s+/g, ' '));
  }
}

function walkHtml(node, R) {
  for (const c of node.childNodes) {
    if (c.nodeType === 3) { R.data(c.data); continue; }
    if (c.nodeType !== 1) continue;
    const tag = c.localName.toLowerCase();
    R.start(tag, c);
    if (tag !== 'template') walkHtml(c, R);
    if (!VOID.has(tag)) R.end(tag);
  }
}
/** Python's codecs.decode(…, 'latin-1')-style bytes of a binary string; null when a character is above 255. */
function latin1Bytes(s) {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c > 255) return null; out[i] = c; }
  return out;
}

export function htmlToMd(buf, pics, title = '') {
  const data = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let raw = new TextDecoder('utf-8').decode(data);
  const m = /charset=["']?([\w-]+)/.exec(String.fromCharCode(...data.subarray(0, 4096)));
  if (m && !['utf-8', 'utf8'].includes(m[1].toLowerCase())) {
    try { raw = new TextDecoder(m[1]).decode(data); } catch (e) { /* an unknown character set: read as UTF-8 */ }
  }
  const left = { web: 0, folder: 0 };
  const picture = (src, alt) => {
    if (src.startsWith('data:')) {
      const mm = /^data:image\/(png|jpe?g|gif|webp|svg\+xml)(;base64)?,(.*)$/is.exec(src);
      if (mm) {
        let body = null;
        try {
          body = mm[2] ? Uint8Array.from(atob(mm[3].replace(/[^A-Za-z0-9+/=]/g, '')), (c) => c.charCodeAt(0))
            : latin1Bytes(mm[3].replace(/%([0-9a-f]{2})/g, (x, hx) => String.fromCharCode(parseInt(hx, 16))));
        } catch (e) { body = null; }
        if (body) {
          const md = pics.add(body, mm[1].replace('svg+xml', 'svg'), alt);
          if (md) return md.trim();
        }
      }
    }
    left[/^(https?:)?\/\//i.test(src) ? 'web' : 'folder']++;
    return alt ? `\\[picture: ${esc(alt)}\\]` : '';
  };
  const R = new HtmlReader(picture);
  // an inert document: nothing in it is fetched or run
  walkHtml(new DOMParser().parseFromString(raw, 'text/html'), R);
  R.flush();
  let blocks = R.out;
  const docTitle = (R.title || title || '').trim();
  if (docTitle && !blocks.some((b) => b.startsWith('# '))) blocks = [`# ${esc(docTitle)}`, ...blocks];
  const warnings = [];
  if (left.web) warnings.push(`${left.web} picture(s) on websites were left out (Kalamo never loads pictures from other sites).`);
  if (left.folder) warnings.push(`${left.folder} picture(s) from the page's own folder were left out: save them and drag them in.`);
  return { md: blocks.join('\n\n') + '\n', warnings };
}

// ---------- Rich Text (.rtf) ----------
const SKIP_DEST = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'header', 'footer', 'headerl', 'headerr', 'footerl', 'footerr',
  'headerf', 'footerf', 'footnote', 'listtable', 'listoverridetable', 'revtbl', 'rsidtbl', 'generator',
  'xmlnstbl', 'themedata', 'colorschememapping', 'latentstyles', 'datastore', 'fldinst', 'filetbl', 'pgdsctbl',
  'nonshppict', 'objdata', 'object']);
// as the desktop's pattern on bytes; [^\n] is Python's "." (JavaScript's "." also leaves out \r)
const TOKEN = /\\([a-zA-Z]+)(-?\d+)? ?|\\'([0-9a-fA-F]{2})|\\([^\n])|([{}])|(\r\n|\r|\n)|([^\\{}\r\n]+)/g;
// Windows code pages (RTF's \ansicpgN) as the browser's decoder names them
const CODEPAGES = { 874: 'windows-874', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 10000: 'macintosh', 20866: 'koi8-r', 28591: 'iso-8859-1', 65001: 'utf-8' };
/** A decoder for bytes kept as a binary string (one character per byte). Python's cp1252 turns its five unused bytes
 * into U+FFFD; the browser's windows-1252 turns them into control characters, so they are replaced here as well. */
function decoderFor(cp) {
  let td;
  const label = CODEPAGES[cp] || (cp >= 1250 && cp <= 1258 ? `windows-${cp}` : 'windows-1252');
  try { td = new TextDecoder(label); } catch (e) { td = new TextDecoder('windows-1252'); }
  const fix1252 = td.encoding === 'windows-1252';
  return (s) => {
    if (!/[\x80-\xff]/.test(s)) return s;
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    const t = td.decode(b);
    return fix1252 ? t.replace(/[\x81\x8d\x8f\x90\x9d]/g, '�') : t;
  };
}
function binaryString(b) {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return s;
}

export function rtfToMd(buf, pics) {
  const data = binaryString(buf instanceof Uint8Array ? buf : new Uint8Array(buf));
  if (!data.replace(/^[ \t\n\r\x0b\x0c]+/, '').startsWith('{\\rtf')) throw new Error('it is not a valid RTF file');
  const cpm = /\\ansicpg(\d+)/.exec(data.slice(0, 2000));
  const decode = decoderFor(cpm ? parseInt(cpm[1], 10) : 1252);
  let st = { b: false, i: false, s: false, skip: false, uc: 1, pict: null };
  const stack = [];
  const blocks = [];
  let runs = [], row = [], cell = [], table = [];
  let inTbl = false, skipChars = 0, left = 0;

  const put = (t0) => {
    let t = t0;
    if (st.skip || !t) return;
    if (skipChars) {
      const n = Math.min(skipChars, t.length);
      t = t.slice(n); skipChars -= n;
      if (!t) return;
    }
    (inTbl ? cell : runs).push([t, st.b, st.i, st.s]);
  };
  const flushTable = () => { if (table.length) { blocks.push(tableMd(table)); table = []; } };
  const endPara = () => {
    if (inTbl) { cell.push([' ', false, false, false]); return; }
    flushTable();
    const line = runsToMd(runs);
    runs = [];
    if (line) blocks.push(escLineStart(line));
  };

  for (const mt of data.matchAll(TOKEN)) {
    const [, word, num, hexch, sym, brace, nl, text] = mt;
    if (brace === '{') { stack.push({ ...st }); continue; }
    if (brace === '}') {
      if (st.pict != null && stack.length && !stack[stack.length - 1].pict) {
        const p = st.pict;
        const hex = p.hex.join('').replace(/[^0-9a-fA-F]/g, '');
        let md = '';
        if ((p.kind === 'png' || p.kind === 'jpg') && hex && hex.length % 2 === 0) {
          const bytes = new Uint8Array(hex.length / 2);
          for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(2 * i, 2), 16);
          md = pics.add(bytes, p.kind, 'Picture');
        }
        if (md) { if (runs.length) endPara(); blocks.push(md.trim()); } else left++;
      }
      if (stack.length) st = stack.pop();
      continue;
    }
    if (nl) continue;
    if (st.pict != null) {
      if (text != null) st.pict.hex.push(text);
      else if (word === 'pngblip' || word === 'jpegblip') st.pict.kind = word === 'pngblip' ? 'png' : 'jpg';
      continue;
    }
    if (text != null) { put(decode(text)); continue; }
    if (hexch) { put(decode(String.fromCharCode(parseInt(hexch, 16)))); continue; }
    if (sym != null) {
      if (sym === '*') st.skip = true;
      else if ('\\{}'.includes(sym)) put(sym);
      else if (sym === '~') put(' ');
      else if (sym === '_') put('-');
      else if (sym === '\r') endPara();
      continue;
    }
    const w = word;
    const n = num != null ? parseInt(num, 10) : null;
    if (SKIP_DEST.has(w)) st.skip = true;
    else if (w === 'pict') { st.pict = { kind: null, hex: [] }; st.skip = false; }
    else if (w === 'b') st.b = n !== 0;
    else if (w === 'i') st.i = n !== 0;
    else if (w === 'strike' || w === 'striked') st.s = n !== 0;
    else if (w === 'plain') st.b = st.i = st.s = false;
    else if (w === 'uc') st.uc = n || 0;
    else if (w === 'u' && n != null) { put(String.fromCharCode(n < 0 ? n + 65536 : n)); skipChars = st.uc; }
    else if (w === 'par' || w === 'sect') endPara();
    else if (w === 'line') put(' ');
    else if (w === 'tab') put('\t');
    else if (w === 'emdash' || w === 'endash') put(w === 'emdash' ? '—' : '–');
    else if (w === 'lquote' || w === 'rquote') put(w === 'lquote' ? '‘' : '’');
    else if (w === 'ldblquote' || w === 'rdblquote') put(w === 'ldblquote' ? '“' : '”');
    else if (w === 'bullet') put('•');
    else if (w === 'intbl') { if (!inTbl && runs.length) endPara(); inTbl = true; }
    else if (w === 'cell') { row.push(runsToMd(cell).replaceAll('|', '\\|')); cell = []; }
    else if (w === 'row') { if (row.length) table.push(row); row = []; inTbl = false; }
    else if (w === 'pard') inTbl = false;   // \pard resets the paragraph; table paragraphs say \intbl again
  }
  endPara();
  flushTable();
  const warnings = left ? [`${left} picture(s) in a format Kalamo cannot show (for example WMF drawings) were left out.`] : [];
  return { md: blocks.filter((b) => b.trim()).join('\n\n') + '\n', warnings };
}
