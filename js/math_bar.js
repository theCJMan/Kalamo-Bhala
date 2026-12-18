// Contextual touch-friendly Math & Science Bar for Mobile / PWA.
// Reuses MATH_DOMAIN (palette_math.js) and SCIENCE_DOMAIN (palette_science.js).
// Floats above the keyboard only when the cursor is inside a math/science equation.
import { h, sheet } from './util.js';
import { renderMath } from '../vendor/kalamo-editor.js';
import { MATH_DOMAIN } from './palette_math.js';
import { SCIENCE_DOMAIN } from './palette_science.js';
import { openMobileWorkCheck } from './workcheck_ui.js';

const STRUCT_GLYPHS = {
  fraction: 'x/y', script: 'eˣ', radical: 'ⁿ√x', integral: '∫', largeop: '∑',
  bracket: '{()}', function: 'sin', accent: 'ä', limit: 'lim', operator: '≜', matrix: '[⋮]',
};

function hydrate(root) {
  for (const el of root.querySelectorAll('[data-preview-latex]:not([data-katex-done])')) {
    el.dataset.katexDone = '1';
    const tex = el.dataset.previewLatex || '';
    renderMath(tex, { displayMode: false }).then((r) => {
      if (r && r.html) el.innerHTML = r.html;
      else el.textContent = tex;
    }).catch(() => { el.textContent = tex; });
  }
}

export function createMobileMathBar({ ed, blocked, saveSoon, runInsert }) {
  const bar = h('div', {
    class: 'mathbar hidden',
    role: 'toolbar',
    'aria-label': 'Math and Science structures',
    'data-palette-ui': '1',
  });
  bar.addEventListener('mousedown', (e) => e.preventDefault());

  let activeDomain = 'math';
  let userPickedDomain = null;

  const insert = (tpl, opts) => {
    if (blocked()) return;
    ed.insertMathTemplate(tpl, opts);
    saveSoon();
  };

  function currentCatalog() {
    return activeDomain === 'science' ? SCIENCE_DOMAIN : MATH_DOMAIN;
  }

  function openStructureSheet(st) {
    const body = h('div', { class: 'm-pal-sheet', 'data-palette-ui': '1' });
    for (const grp of st.groups) {
      body.append(h('h4', { class: 'm-pal-group' }, grp.title));
      const grid = h('div', { class: 'm-pal-grid' });
      for (const item of grp.items) {
        grid.append(h('button', {
          type: 'button',
          class: `m-pal-card${item.wide ? ' wide' : ''}`,
          'data-palette-ui': '1',
          onclick: () => {
            s.close('done');
            if (item.action) runInsert?.(item.action);
            else insert(item.template);
          },
        }, h('span', { 'data-preview-latex': item.preview }, item.title)));
      }
      body.append(grid);
    }
    const s = sheet({ title: st.label, body, cls: 'math-pal-sheet' });
    hydrate(body);
  }

  function openSymbolsSheet() {
    const catList = currentCatalog().symbolCategories;
    const body = h('div', { class: 'm-pal-sheet', 'data-palette-ui': '1' });
    for (const cat of catList) {
      body.append(h('h4', { class: 'm-pal-group' }, cat.title));
      const grid = h('div', { class: 'm-pal-sym-grid' });
      for (const [glyph, tpl, title] of cat.items) {
        grid.append(h('button', {
          type: 'button', class: 'm-pal-sym', title, 'data-palette-ui': '1',
          onclick: () => { s.close('done'); insert(tpl); },
        }, glyph));
      }
      body.append(grid);
    }
    const s = sheet({ title: `${currentCatalog().label} Symbols`, body, tall: true, cls: 'math-pal-sheet' });
  }

  function renderBar() {
    const cat = currentCatalog();
    bar.dataset.domain = activeDomain;
    bar.replaceChildren(
      h('button', {
        type: 'button', class: 'mb-btn mb-switch',
        'aria-label': activeDomain === 'science' ? 'Switch to Math' : 'Switch to Science',
        onclick: () => {
          activeDomain = activeDomain === 'science' ? 'math' : 'science';
          userPickedDomain = activeDomain;
          renderBar();
        },
      }, activeDomain === 'science' ? '⚗→π' : 'π→⚗'),
      h('button', {
        type: 'button', class: 'mb-btn mb-sym', 'aria-label': `${cat.label} symbols`,
        onclick: () => openSymbolsSheet(),
      }, 'Ω'),
      ...cat.structures.map((st) => h('button', {
        type: 'button', class: 'mb-btn', dataset: { structure: st.id }, 'aria-label': st.label,
        onclick: () => openStructureSheet(st),
      }, st.glyph || STRUCT_GLYPHS[st.id] || st.label)),
      h('button', {
        type: 'button', class: 'mb-btn mb-check', 'aria-label': 'Check steps (Tutor / Teacher)',
        onclick: () => openMobileWorkCheck({
          initialText: ed.getActiveMathLatex?.() || '',
          subject: activeDomain,
          role: 'tutor',
          onInsert: (md) => { if (!blocked()) { ed.insertMarkdown(md); saveSoon(); } },
        }),
      }, '🎓'),
      h('button', {
        type: 'button', class: 'mb-btn mb-slot', 'aria-label': 'Next slot',
        onclick: () => ed.jumpMathSlot(false),
      }, '⇥'),
      h('button', {
        type: 'button', class: 'mb-btn mb-done', 'aria-label': 'Done editing equation',
        onclick: () => { userPickedDomain = null; ed.leaveMath(); saveSoon(); },
      }, '✓'),
    );
  }

  renderBar();
  document.body.append(bar);

  function update({ visible }) {
    bar.classList.toggle('hidden', !visible);
    if (!visible) { userPickedDomain = null; return; }
    if (!userPickedDomain) {
      const tex = ed.getActiveMathLatex?.() || '';
      const want = /\\(ce|pu)\{/.test(tex) ? 'science' : 'math';
      if (want !== activeDomain) { activeDomain = want; renderBar(); }
    }
    const vv = window.visualViewport;
    const vh = vv ? vv.height + vv.offsetTop : innerHeight;
    bar.style.top = `${vh - (bar.offsetHeight || 48) - 10}px`;
  }

  return {
    el: bar,
    update,
    hide: () => bar.classList.add('hidden'),
    destroy: () => bar.remove(),
  };
}
