// Things to insert from the "/" list (lion, owner 24 Nov 2026: "all Sci, Math, Draw, and Graph that is NOT in mobile
// must go into mobile"): the desktop's starters and dialogs, made for a phone. Everything here is free and works
// offline; it only puts text (Markdown blocks the shared editor draws) into the document.
//   /diagram (Mermaid), /molecule, /circuit, /forces, /motiongraph, /drawgraph, /math (symbols, starters, tools),
//   /geometry and /tariff (CAPS tables), /science /chem /physics /periodic (the Science sheet with the periodic table),
//   /mathguide and /sciguide (the guides, read-only), /table (a new table).
import { h, sheet, button, toast } from './util.js';
import {
  createEditor, DIAGRAM_STARTERS, MATH_STARTERS, GRAPH_STARTERS, MOTION_STARTERS, CIRCUIT_STARTERS, FORCES_STARTERS,
  findMolecules, MOLECULES, renderMath,
} from '../vendor/kalamo-editor.js';
import { ELEMENTS, capsMass } from './elements.js';
import { CHEM_BUTTONS, PHYS_BUTTONS, UNIT_BUTTONS, pieceFor } from './scibuttons.js';
import { MATH_GUIDE_MD } from './mathguide.js';
import { SCI_GUIDE_MD } from './sciguide.js';

// the desktop's palette (kalamo/static/js/mathui.js PALETTE_SYMBOLS)
/** The phone's keyboard goes down when a maths, science or drawing tool opens (it takes half the screen, and most of
 *  these tools are tapped, not typed); it comes back when a box to type in is tapped (lion test round, F3). */
export function keyboardDown() {
  const a = document.activeElement;
  if (a && a !== document.body && typeof a.blur === 'function') a.blur();
}

export const PALETTE = [
  ['a/b', '\\frac{a}{b}', 'Fraction'], ['x²', 'x^{2}', 'Power'], ['√x', '\\sqrt{x}', 'Square root'], ['ⁿ√x', '\\sqrt[n]{x}', 'Nth root'],
  ['θ', '\\theta', 'Theta'], ['α', '\\alpha', 'Alpha'], ['β', '\\beta', 'Beta'], ['π', '\\pi', 'Pi'], ['°', '^{\\circ}', 'Degree'],
  ['Â₁', '\\hat{A}_1', 'Angle hat'], ['∠', '\\angle ABC', 'Angle'], ['△', '\\triangle ABC', 'Triangle'], ['∥', '\\parallel', 'Parallel'],
  ['⟂', '\\perp', 'Perpendicular'], ['≡', '\\equiv', 'Congruent'], ['sin', '\\sin(\\theta)', 'Sine'], ['cos', '\\cos(\\theta)', 'Cosine'],
  ['tan', '\\tan(\\theta)', 'Tangent'], ['lim', '\\lim_{x \\to 0}', 'Limit'], ['dy/dx', '\\frac{dy}{dx}', 'Derivative'],
  ['∫', '\\int_{a}^{b}', 'Integral'], ['R', 'R\\ ', 'Rand (ZAR)'],
];

// the desktop's CAPS tables (mathui.js geometryProofTableMarkdown, tariffTableMarkdown)
export const GEOMETRY_TABLE = '| Statement | Reason |\n| :--- | :--- |\n| $\\hat{B}_1 = \\hat{D}_1$ | [ext $\\angle$ of cyclic quad] |\n| $AB \\parallel CD$ | [alt $\\angle$s equal] |\n';
export const TARIFF_TABLE = '| Tariff Step | Consumption (kL or kWh) | Rate (R/unit, excl. VAT) |\n| :--- | :--- | ---: |\n| Step 1 | 0 – 6 kL | R 0,00 (Free basic water) |\n| Step 2 | > 6 – 15 kL | R 18,50 |\n| Step 3 | > 15 – 30 kL | R 24,75 |\n| Step 4 | > 30 kL | R 32,10 |\n';

/** A list of starters ({id, name, hint}) in a sheet; onPick(starter). */
export function pickStarter(title, intro, starters, onPick, cls = '') {
  keyboardDown();
  const s = sheet({
    title, cls: `starter-sheet ${cls}`.trim(),
    body: h('div', { class: 'starter-list' }, intro ? h('p', { class: 'muted small' }, intro) : null,
      starters.map((st) => h('button', { type: 'button', class: 'item starter', dataset: { kind: st.id },
        onclick: () => { s.close('done'); onPick(st); } }, h('div', { class: 't' }, h('b', {}, st.name), st.hint ? h('span', {}, st.hint) : null)))),
  });
  return s;
}

export const pickDiagram = (ed) => pickStarter('Diagram', 'Kalamo draws it from a few lines of text. Tap the drawing later to change the text.',
  DIAGRAM_STARTERS, (st) => ed.insertDiagram(st.id));
export const pickCircuit = (ed) => pickStarter('Circuit', 'An electric circuit, drawn from text (tap it later to change it).',
  CIRCUIT_STARTERS, (st) => ed.insertSci('circuit', st.id));
export const pickForces = (ed) => pickStarter('Forces / free-body', 'A force diagram, drawn from text (tap it later to change it).',
  FORCES_STARTERS, (st) => ed.insertSci('forces', st.id));
export const pickMotion = (ed) => pickStarter('Motion graph', 'x-t, v-t and a-t graphs, or practical data with a best-fit line.',
  MOTION_STARTERS, (st) => ed.insertGraph(st.id));
export const pickGraph = (ed) => pickStarter('Function graph', 'Kalamo plots the curve with its asymptotes and labelled points.',
  GRAPH_STARTERS, (st) => ed.insertGraph(st.id));

/** /molecule: type a name (ethanol, benzene…) or SMILES; the 55 built-in compounds are listed. */
export function pickMolecule(ed) {
  keyboardDown();
  const q = h('input', { type: 'search', class: 'field-input mol-q', placeholder: 'Name (ethanol) or SMILES (CCO)', 'aria-label': 'Molecule', autocomplete: 'off', spellcheck: 'false' });
  const list = h('div', { class: 'starter-list mol-list' });
  const put = (text) => { s.close('done'); ed.insertMolecule(text); };
  const show = () => {
    const t = q.value.trim();
    const hits = t ? findMolecules(t) : MOLECULES;
    list.replaceChildren(...hits.slice(0, 80).map((m) => h('button', { type: 'button', class: 'item starter', dataset: { kind: m.name }, onclick: () => put(m.name) },
      h('div', { class: 't' }, h('b', {}, m.name), h('span', {}, [m.group, m.smiles].filter(Boolean).join(' · '))))));
    if (t && !hits.length) list.append(h('p', { class: 'muted small' }, 'Not in the list: Insert puts it in as SMILES.'));
  };
  q.addEventListener('input', show);
  const s = sheet({
    title: 'Molecule', tall: true, cls: 'starter-sheet',
    body: h('div', {}, q, list),
    actions: [button('Cancel', () => s.close('done'), 'ghost'), button('Insert', () => { const t = q.value.trim(); if (t) put(t); else q.focus(); }, 'primary')],
  });
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const t = q.value.trim(); if (t) put(t); } });
  show();
  return s;
}

/** Live formula preview (KaTeX), shared by the Math and Science sheets. */
function previewer(box, preview) {
  let seq = 0;
  return async () => {
    const src = box.value.trim();
    const n = ++seq;
    if (!src) { preview.replaceChildren(h('span', { class: 'muted' }, 'The formula shows here as you build it…')); return; }
    try {
      const r = await renderMath(src, { displayMode: true });
      if (n !== seq) return;
      if (r.error) preview.replaceChildren(h('span', { class: 'sci-error' }, 'Not finished or not valid yet: ' + r.error));
      else preview.innerHTML = r.html;   // KaTeX's own output (it escapes what it is given)
    } catch (e) { preview.replaceChildren(h('span', { class: 'muted' }, 'No preview')); }
  };
}
function insertPiece(box, item) {
  const a = box.selectionStart ?? box.value.length, z = box.selectionEnd ?? a;
  const { text, caret } = pieceFor(item, box.value, a);
  box.setRangeText(text, a, z, 'end');
  box.selectionStart = box.selectionEnd = a + caret;
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * /math: the symbol palette builds a formula in a box (with a live preview), the starters go in as formula blocks,
 * and buttons open Dictate, the function graph, Science, the CAPS tables and the guide.
 * tools: { dictate(), graph(), science(), geometry(), tariff(), guide() }
 */
export function pickMath(ed, tools = {}) {
  keyboardDown();
  const box = h('textarea', { class: 'field-input mono math-compose', rows: 2, spellcheck: 'false', autocapitalize: 'off', 'aria-label': 'Formula (LaTeX)', placeholder: 'Tap the symbols, or type LaTeX: x^2 + \\frac{1}{2}' });
  const preview = h('div', { class: 'sci-preview', 'aria-live': 'polite' });
  const update = previewer(box, preview);
  box.addEventListener('input', update);
  const take = (block) => {
    const v = box.value.trim();
    if (!v) { box.focus(); return; }
    s.close('done');
    if (block) ed.insertMath(v);
    else ed.insertMathInline(v);
  };
  const tool = (label, fn, cls) => (fn ? h('button', { type: 'button', class: `btn small ${cls}`, onclick: () => { s.close('done'); fn(); } }, label) : null);
  const s = sheet({
    title: 'Math', tall: true, cls: 'math-sheet',
    body: h('div', {},
      h('div', { class: 'math-tools' },
        tool('🎙️ Dictate', tools.dictate, 'math-dictate'), tool('📈 Graph', tools.graph, 'math-graph'), tool('⚗️ Science', tools.science, 'math-science'),
        tool('📐 Geometry table', tools.geometry, 'math-geometry'), tool('📊 Tariff table', tools.tariff, 'math-tariff'), tool('📖 Guide', tools.guide, 'math-guide')),
      h('div', { class: 'math-palette' }, PALETTE.map(([disp, latex, title]) => h('button', { type: 'button', class: 'btn small pal', title, 'aria-label': title,
        onmousedown: (e) => e.preventDefault(), onclick: () => insertPiece(box, { kind: 'math', frag: latex }) }, disp))),
      box, preview,
      h('h3', { class: 'small-head' }, 'Starters (algebra, trig, geometry, Maths Lit, calculus)'),
      h('div', { class: 'starter-list' }, MATH_STARTERS.map((st) => h('button', { type: 'button', class: 'item starter', dataset: { kind: st.id },
        onclick: () => { s.close('done'); ed.insertMath(st.id); } }, h('div', { class: 't' }, h('b', {}, st.name), h('span', {}, st.hint)))))),
    actions: [button('Insert in the line ($)', () => take(false), 'math-inline'), button('Insert as a block ($$)', () => take(true), 'primary math-block')],
  });
  update();
  return s;
}

const SCI_TABS = [['chemistry', 'Chemistry'], ['physics', 'Physics'], ['units', 'Units'], ['table', 'Periodic table']];

/** The periodic table: 118 elements in an 18-column grid (scrolls sideways on a phone). onPick(element). */
export function periodicTable(onPick) {
  keyboardDown();
  return h('div', { class: 'pt-wrap' },
    h('div', { class: 'pt-grid', role: 'group', 'aria-label': 'Periodic table' },
      ELEMENTS.map((e) => h('button', { type: 'button', class: 'pt-cell pt-r' + e.row, dataset: { z: String(e.z), symbol: e.symbol },
        style: { gridColumn: String(e.col), gridRow: String(e.row >= 8 ? e.row + 1 : e.row) },
        'aria-label': `${e.name}, ${e.symbol}, atomic number ${e.z}, mass ${capsMass(e)}`,
        onmousedown: (ev) => ev.preventDefault(), onclick: () => onPick(e) },
      h('span', { class: 'pt-z' }, String(e.z)), h('strong', { class: 'pt-sym' }, e.symbol), h('span', { class: 'pt-mass' }, capsMass(e)))),
      h('div', { class: 'pt-gap', style: { gridColumn: '1 / -1', gridRow: '8' } })),
    h('p', { class: 'muted small' }, 'Tap an element: inside \\ce{…} its symbol goes into the formula. Masses as on the CAPS data sheet. Swipe sideways for the rest of the table.'));
}

/**
 * /science (/chem, /physics, /periodic): buttons build a formula in a box with a live preview, then it goes in as
 * $…$ or $$…$$. opts: { tab, dictate(), guide() }
 */
export function pickScience(ed, opts = {}) {
  keyboardDown();
  const box = h('textarea', { class: 'field-input mono sci-compose', rows: 2, spellcheck: 'false', autocapitalize: 'off', 'aria-label': 'Formula (LaTeX)', placeholder: '\\ce{2H2 + O2 -> 2H2O} or g = \\pu{9,8 m.s^-2}' });
  const preview = h('div', { class: 'sci-preview', 'aria-live': 'polite' });
  const update = previewer(box, preview);
  box.addEventListener('input', update);
  const groups = (gs) => gs.map((g) => h('div', { class: 'sci-group' }, h('div', { class: 'sci-group-name' }, g.group),
    h('div', { class: 'sci-buttons' }, g.items.map((it) => h('button', { type: 'button', class: 'btn small sci-btn', title: it.title, 'aria-label': it.title,
      dataset: { frag: it.frag, kind: it.kind }, onmousedown: (e) => e.preventDefault(), onclick: () => insertPiece(box, it) }, it.disp)))));
  const panels = {
    chemistry: h('div', { class: 'sci-panel', dataset: { tab: 'chemistry' } }, groups(CHEM_BUTTONS)),
    physics: h('div', { class: 'sci-panel', dataset: { tab: 'physics' } }, groups(PHYS_BUTTONS)),
    units: h('div', { class: 'sci-panel', dataset: { tab: 'units' } }, groups(UNIT_BUTTONS)),
    table: h('div', { class: 'sci-panel', dataset: { tab: 'table' } }, periodicTable((e) => insertPiece(box, { kind: 'element', frag: e.symbol }))),
  };
  const tabs = {};
  const show = (k) => {
    for (const [key, p] of Object.entries(panels)) p.hidden = key !== k;
    for (const [key, b] of Object.entries(tabs)) { b.classList.toggle('on', key === k); b.setAttribute('aria-selected', String(key === k)); }
  };
  const tablist = h('div', { class: 'seg sci-tabs', role: 'tablist' }, SCI_TABS.map(([k, label]) => (tabs[k] = h('button', { type: 'button', role: 'tab', class: 'sci-tab', dataset: { tab: k }, onclick: () => show(k) }, label))));
  const take = (block) => {
    const v = box.value.trim();
    if (!v) { box.focus(); return; }
    s.close('done');
    if (block) ed.insertMathTemplate(v, { mode: 'block', domain: 'science' });
    else ed.insertMathInline(v);
  };
  const tool = (label, fn, cls) => (fn ? h('button', { type: 'button', class: `btn small ${cls}`, onclick: () => { s.close('done'); fn(); } }, label) : null);
  const s = sheet({
    title: 'Science: chemistry & physics', tall: true, cls: 'sci-sheet',
    body: h('div', {},
      h('div', { class: 'math-tools' }, tool('🎙️ Dictate', opts.dictate, 'sci-dictate'), tool('📖 Science guide', opts.guide, 'sci-guide')),
      tablist, h('div', { class: 'sci-panels' }, Object.values(panels)), box, preview),
    actions: [button('Insert in the line ($)', () => take(false), 'sci-inline'), button('Insert as a block ($$)', () => take(true), 'primary sci-block')],
  });
  show(SCI_TABS.some(([k]) => k === opts.tab) ? opts.tab : 'chemistry');
  update();
  return s;
}

/** /mathguide and /sciguide: the desktop's guide, drawn (formulas too) and read-only, in a tall sheet. */
export function openGuide(which) {
  keyboardDown();
  const md = which === 'sci' ? SCI_GUIDE_MD : MATH_GUIDE_MD;
  const host = h('div', { class: 'guide-host' });
  const s = sheet({ title: which === 'sci' ? 'Physical Sciences guide' : 'Maths & LaTeX guide', tall: true, cls: 'guide-sheet',
    body: host, onClose: () => { try { ed.destroy(); } catch (e) { /* gone */ } } });
  const ed = createEditor(host, { label: 'Guide' });
  ed.setMarkdown(md);
  ed.setEditable(false);
  return s;
}

/** /table: a new table at the cursor (3 × 3 with a header row, the editor's own command). */
export function insertTable(ed) {
  if (ed.active().inTable) { toast('The cursor is already in a table.'); return false; }
  return ed.exec('table');
}
