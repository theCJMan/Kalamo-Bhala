// Reading old Word files (.doc, Word 97-2003, the binary format) on the phone: a port of the desktop's Python reader
// (kalamo/docimport.py doc_to_md, DECISIONS 41.5), so a file comes out as the same Markdown on both. A .doc is an OLE
// "compound file" (a small file system of sectors); its WordDocument stream holds the text, found through the piece
// table in the 0Table/1Table stream ([MS-DOC] 2.4.1). Paragraph properties (style -> heading level, list item, table
// cell/row end) and character properties (bold, italic, strike) come from the PAPX/CHPX pages. Pictures, footnotes,
// headers and comments are left out; Word 6/95 files, encrypted files and anything that does not look right get a
// clear message ("open it in Word and save it as .docx").
import { runsToMd, tableMd, joinBlocks, escLineStart, stripBold } from './office.js';

export const DOC_SAVE_AS = 'open it in Word (or LibreOffice) and save it as a Word document (.docx), then import that';
const fail = (msg) => { const e = new Error(msg); e.docMessage = true; return e; };

const u16 = (b, o) => { if (o < 0 || o + 2 > b.length) throw fail(`This Word file is incomplete or damaged; ${DOC_SAVE_AS}.`); return b[o] | (b[o + 1] << 8); };
const u32 = (b, o) => { if (o < 0 || o + 4 > b.length) throw fail(`This Word file is incomplete or damaged; ${DOC_SAVE_AS}.`); return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; };
const i32 = (b, o) => u32(b, o) | 0;
function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** {name: bytes} of every stream in an OLE compound file (names as stored, e.g. 'WordDocument', '1Table'). */
function oleStreams(data) {
  const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  if (data.length < 512 || !sig.every((x, i) => data[i] === x)) throw fail(`This is not a Word 97-2003 file; ${DOC_SAVE_AS}.`);
  const ssz = 1 << u16(data, 0x1e), mssz = 1 << u16(data, 0x20);
  if ((ssz !== 512 && ssz !== 4096) || mssz !== 64) throw fail(`This Word file has an unusual layout; ${DOC_SAVE_AS}.`);
  const nsec = Math.max(0, Math.floor((data.length - ssz) / ssz));
  const sector = (sid) => data.subarray((sid + 1) * ssz, (sid + 2) * ssz);
  const difat = [];
  for (let i = 0; i < 109; i++) difat.push(u32(data, 0x4c + 4 * i));
  let d = u32(data, 0x44);
  const seen = new Set();
  while (d < nsec && !seen.has(d) && seen.size < 10000) {
    seen.add(d);
    const blk = sector(d);
    for (let i = 0; i < ssz / 4 - 1; i++) difat.push(u32(blk, 4 * i));
    d = u32(blk, ssz - 4);
  }
  const fat = [];
  for (const sid of difat) {
    if (sid >= nsec) continue;
    const s = sector(sid);
    for (let i = 0; i < ssz / 4; i++) fat.push(u32(s, 4 * i));
  }
  const chain = (start, table, limit) => {
    const out = [];
    let sid = start, n = 0;
    while (sid < table.length && sid < limit && n <= table.length) { out.push(sid); sid = table[sid]; n++; }
    return out;
  };
  const dir = concat(chain(u32(data, 0x30), fat, nsec).map(sector));
  const utf16 = new TextDecoder('utf-16le');
  const entries = [];
  for (let o = 0; o < dir.length - 127; o += 128) {
    const nlen = u16(dir, o + 0x40);
    entries.push({ name: utf16.decode(dir.subarray(o, o + Math.max(0, Math.min(nlen, 64) - 2))), kind: dir[o + 0x42], start: u32(dir, o + 0x74), size: u32(dir, o + 0x78) });
  }
  if (!entries.length || entries[0].kind !== 5) throw fail(`This Word file could not be read; ${DOC_SAVE_AS}.`);
  const minifat = [];
  for (const sid of chain(u32(data, 0x3c), fat, nsec)) {
    const s = sector(sid);
    for (let i = 0; i < ssz / 4; i++) minifat.push(u32(s, 4 * i));
  }
  const mini = concat(chain(entries[0].start, fat, nsec).map(sector));
  const cutoff = u32(data, 0x38) || 4096;
  const out = {};
  for (const { name, kind, start, size } of entries.slice(1)) {
    if (kind !== 2 || Object.prototype.hasOwnProperty.call(out, name)) continue;
    const raw = size < cutoff
      ? concat(chain(start, minifat, Math.floor(mini.length / mssz)).map((s) => mini.subarray(s * mssz, (s + 1) * mssz)))
      : concat(chain(start, fat, nsec).map(sector));
    if (raw.length < size) throw fail(`This Word file is incomplete or damaged; ${DOC_SAVE_AS}.`);
    out[name] = raw.subarray(0, size);
  }
  return out;
}

/** [[sprm, operand bytes]] of a property list ([MS-DOC] 2.2.5.1: the operand size is in the sprm's top 3 bits). */
function sprms(grpprl) {
  const out = [];
  let o = 0;
  while (o + 2 <= grpprl.length) {
    const sprm = u16(grpprl, o);
    o += 2;
    const spra = sprm >> 13;
    let n;
    if (spra === 0 || spra === 1) n = 1;
    else if (spra === 2 || spra === 4 || spra === 5) n = 2;
    else if (spra === 3) n = 4;
    else if (spra === 7) n = 3;
    else if ((sprm === 0xd608 || sprm === 0xd606) && o + 2 <= grpprl.length) n = u16(grpprl, o) + 1;   // table definitions: a 2-byte size
    else if (o < grpprl.length) n = grpprl[o] + 1;
    else break;
    out.push([sprm, grpprl.subarray(o, o + n)]);
    o += n;
  }
  return out;
}

function cmpBytes(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}
const EMPTY = new Uint8Array(0);
/** [[fcStart, fcEnd, grpprl, istd]] from the PAPX (papx = true) or CHPX pages listed by a PlcBte. */
function fkpRuns(word, table, plcFc, plcLcb, papx) {
  if (plcLcb < 4 || plcFc + plcLcb > table.length) return [];
  const n = Math.floor((plcLcb - 4) / 8);
  const runs = [];
  for (let k = 0; k < n; k++) {
    const pn = u32(table, plcFc + 4 * (n + 1) + 4 * k) & 0x3fffff;
    const page = word.subarray(pn * 512, pn * 512 + 512);
    if (page.length < 512) continue;
    const crun = page[511];
    const fcs = [];
    for (let i = 0; i <= crun; i++) fcs.push(u32(page, 4 * i));
    for (let i = 0; i < crun; i++) {
      if (papx) {
        const off = page[4 * (crun + 1) + 13 * i] * 2;
        if (!off) { runs.push([fcs[i], fcs[i + 1], EMPTY, 0]); continue; }
        const cb = page[off];
        const [size, start] = cb === 0 ? [page[off + 1] * 2, off + 2] : [cb * 2 - 1, off + 1];
        const blob = page.subarray(start, start + size);
        runs.push([fcs[i], fcs[i + 1], blob.subarray(2), blob.length >= 2 ? u16(blob, 0) : 0]);
      } else {
        const off = page[4 * (crun + 1) + i] * 2;
        runs.push([fcs[i], fcs[i + 1], off ? page.subarray(off + 1, off + 1 + page[off]) : EMPTY, 0]);
      }
    }
  }
  return runs.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]) || cmpBytes(a[2], b[2]) || (a[3] - b[3]));
}

/** The run that holds `fc` (Python's bisect_right on the starts), or null. */
function findRun(runs, fc) {
  let lo = 0, hi = runs.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (fc < runs[mid][0]) hi = mid; else lo = mid + 1; }
  const i = lo - 1;
  return i >= 0 && i < runs.length && runs[i][0] <= fc && fc < runs[i][1] ? runs[i] : null;
}

/** Python's cp1252 with errors="replace": the five unused bytes become U+FFFD (the browser's decoder makes them
 * control characters). */
const cp1252 = (() => {
  const td = new TextDecoder('windows-1252');
  return (b) => td.decode(b).replace(/[\x81\x8d\x8f\x90\x9d]/g, '�');
})();

/**
 * A Word 97-2003 .doc -> {md, warnings}: paragraphs, headings (Title and Heading 1-9), list items, tables, bold,
 * italic and strike-through. Throws an Error with what to do instead when the file cannot be read.
 */
export function docToMd(buf) {
  try { return read(buf instanceof Uint8Array ? buf : new Uint8Array(buf)); } catch (e) {
    if (e.docMessage) throw e;
    console.error(e);
    throw fail(`This Word file could not be read; ${DOC_SAVE_AS}.`);
  }
}

function read(data) {
  const streams = oleStreams(data);
  const word = streams.WordDocument;
  if (!word || word.length < 0x1aa || u16(word, 0) !== 0xa5ec) throw fail(`This is not a Word document Kalamo can read; ${DOC_SAVE_AS}.`);
  const nfib = u16(word, 2), flags = u16(word, 0x0a);
  if (nfib < 0xc1) throw fail(`This is a Word 6 or Word 95 file (older than Word 97), which Kalamo cannot read; ${DOC_SAVE_AS}.`);
  if (flags & 0x0100) throw fail(`This Word file is password-protected; remove the password in Word, or ${DOC_SAVE_AS}.`);
  const table = streams[flags & 0x0200 ? '1Table' : '0Table'] || EMPTY;
  const fcLcb = (i) => [u32(word, 0x9a + 8 * i), u32(word, 0x9a + 8 * i + 4)];
  const ccpText = i32(word, 0x4c);
  const [fcClx, lcbClx] = fcLcb(33);
  const clx = table.subarray(fcClx, fcClx + lcbClx);
  let o = 0;
  while (o < clx.length && clx[o] === 1) o += 3 + u16(clx, o + 1);   // skip the Prc parts
  if (o >= clx.length || clx[o] !== 2) throw fail(`The text of this Word file could not be found; ${DOC_SAVE_AS}.`);
  const lcb = u32(clx, o + 1);
  const plc = clx.subarray(o + 5, o + 5 + lcb);
  const npc = Math.floor((lcb - 4) / 12);
  const cps = [];
  for (let i = 0; i <= npc; i++) cps.push(i32(plc, 4 * i));
  const chars = [];   // [char, fc]
  const utf16 = new TextDecoder('utf-16le');
  for (let i = 0; i < npc; i++) {
    const lo = cps[i], hi = Math.min(cps[i + 1], ccpText);
    if (lo >= hi) continue;
    const fcv = u32(plc, 4 * (npc + 1) + 8 * i + 2);
    if (fcv & 0x40000000) {
      const fc0 = Math.floor((fcv & 0x3fffffff) / 2);
      [...cp1252(word.subarray(fc0, fc0 + (hi - lo)))].forEach((c, k) => chars.push([c, fc0 + k]));
    } else {
      [...utf16.decode(word.subarray(fcv, fcv + 2 * (hi - lo)))].forEach((c, k) => chars.push([c, fcv + 2 * k]));
    }
  }
  if (!chars.length && ccpText > 0) throw fail(`The text of this Word file could not be read; ${DOC_SAVE_AS}.`);

  // styles: istd -> built-in style id (sti): 1-9 = Heading 1-9, 62 = Title
  const stiOf = new Map();
  const [fcSt, lcbSt] = fcLcb(1);
  const st = table.subarray(fcSt, fcSt + lcbSt);
  if (st.length > 4) {
    const cbStshi = u16(st, 0), cstd = u16(st, 2);
    let so = 2 + cbStshi;
    for (let istd = 0; istd < cstd; istd++) {
      if (so + 2 > st.length) break;
      const cb = u16(st, so);
      if (cb >= 2) stiOf.set(istd, u16(st, so + 2) & 0x0fff);
      so += 2 + cb;
    }
  }
  const papx = fkpRuns(word, table, ...fcLcb(13), true);
  const chpx = fkpRuns(word, table, ...fcLcb(12), false);

  const marksCache = new Map();
  const charMarks = (fc) => {
    const r = findRun(chpx, fc);
    if (r && marksCache.has(r)) return marksCache.get(r);
    let b = false, i = false, s = false;
    for (const [sprm, op] of r ? sprms(r[2]) : []) {
      const on = op.length > 0 && (op[0] === 1 || op[0] === 0x81);
      if (sprm === 0x0835) b = on;
      else if (sprm === 0x0836) i = on;
      else if (sprm === 0x0837) s = on;
    }
    const m = [b, i, s];
    if (r) marksCache.set(r, m);
    return m;
  };
  const paraProps = (fc) => {
    const r = findRun(papx, fc);
    const info = { sti: stiOf.get(r ? r[3] : 0) ?? 0, list: false, lvl: 0, table: false, ttp: false };
    for (const [sprm, op] of r ? sprms(r[2]) : []) {
      if (sprm === 0x460b && op.length >= 2) info.list = u16(op, 0) !== 0;
      else if (sprm === 0x260a && op.length) info.lvl = Math.min(op[0], 8);
      else if (sprm === 0x2416 && op.length) info.table = op[0] !== 0;
      else if (sprm === 0x2417 && op.length) info.ttp = op[0] !== 0;
    }
    return info;
  };

  const blocks = [], rows = [], field = [];
  let row = [], cell = [];
  const flushTable = () => {
    if (!rows.length) return;
    const t = tableMd(rows.map((r) => r.map((c) => runsToMd(c))));
    if (t) blocks.push(t);
    rows.length = 0;
  };
  for (let [ch, fc] of chars) {
    if (ch === '\x13') { field.push('code'); continue; }
    if (ch === '\x14') { if (field.length) field[field.length - 1] = 'result'; continue; }
    if (ch === '\x15') { if (field.length) field.pop(); continue; }
    if (field.length && field[field.length - 1] === 'code') continue;
    if (ch === '\r' || ch === '\x07' || ch === '\x0c') {
      const p = paraProps(fc);
      if (ch === '\x07') {
        if (p.ttp) { rows.push(row); row = []; }   // the end of a table row
        else row.push(cell);
        cell = [];
        continue;
      }
      if (!p.table) flushTable();
      const text = runsToMd(cell);
      cell = [];
      if (!text) continue;
      if ((p.sti >= 1 && p.sti <= 9) || p.sti === 62) blocks.push({ level: p.sti === 62 ? 0 : p.sti, text: stripBold(text) });   // placed when the levels are known
      else if (p.list) blocks.push('   '.repeat(Math.min(p.lvl, 4)) + '- ' + text);
      else blocks.push(escLineStart(text));
      continue;
    }
    if (ch === '\x0b' || ch === '\t') ch = ' ';
    else if (ch === '\x1e') ch = '-';
    else if (ch < ' ') continue;
    cell.push([ch, ...charMarks(fc)]);
  }
  if (cell.length) blocks.push(escLineStart(runsToMd(cell)));
  flushTable();
  // as for .docx: with a Title, the title is the one top heading and the chapters (Heading 1) sit one level below it
  const shift = blocks.some((b) => typeof b === 'object' && b.level === 0) ? 1 : 0;
  const out = blocks.map((b) => (typeof b === 'object' ? '#'.repeat(Math.min(Math.max(b.level + shift, 1), 6)) + ' ' + b.text : b));
  return { md: out.length ? joinBlocks(out) : '', warnings: [] };
}
