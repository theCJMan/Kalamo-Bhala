// Mobile / PWA Sheet for Math & Science Step Checker (Student Tutor & Teacher Marking).
// Auto-detects subject from the active block; no internal Com X labels shown to user.
import { h, sheet, button, toast } from './util.js';
import { renderMath } from '../vendor/kalamo-editor.js';
import { WORKCHECK_TIERS, checkWorkOffline, buildWorkCheckMessages } from './workcheck.js';
import * as ai from './ai.js';

export function openMobileWorkCheck({ initialText = '', subject = null, role = 'tutor', onInsert = null } = {}) {
  let curRole = role === 'teacher' ? 'teacher' : 'tutor';
  const curSubject = subject || (/\\(ce|pu)\{|->|<=>/.test(initialText) ? 'science' : 'math');
  let lastOffline = null;
  let lastAi = '';
  let running = null;

  const roleBtns = {};
  const tierDesc = h('p', { class: 'muted small' }, '');
  const box = h('textarea', {
    class: 'field-input mono', rows: 4, spellcheck: 'false',
    placeholder: curSubject === 'science'
      ? 'One step per line:\n\\ce{2H2 + O2 -> 2H2O}'
      : 'One step per line:\n2x + 4 = 10\n2x = 6\nx = 3',
  }, String(initialText || '').trim());
  const marksIn = h('input', { type: 'number', class: 'field-input', min: '1', max: '100', value: '5', style: 'width:5rem;' });
  const teacherRow = h('div', { class: 'm-wc-teacher hidden' }, h('span', {}, 'Total marks: '), marksIn);
  const offlineEl = h('div', { class: 'm-wc-offline' });
  const aiOut = h('div', { class: 'm-wc-ai hidden' });
  const aiBtn = button('✨ Ask Student Tutor', () => runAi(), 'primary');

  const refreshOffline = () => {
    lastOffline = checkWorkOffline(box.value.trim());
    offlineEl.replaceChildren(
      h('div', { class: 'small' }, h('b', {}, 'Offline Check: '), lastOffline.summary),
      ...lastOffline.steps.map((st) => {
        const icon = st.status === 'ok' ? '✅' : st.status === 'error' ? '❌' : 'ℹ️';
        const m = h('span', { class: 'm-wc-math' }, st.latex);
        renderMath(st.latex, { displayMode: false }).then((r) => { if (r && r.html) m.innerHTML = r.html; }).catch(() => {});
        return h('div', { class: `m-wc-step wc-st-${st.status}` }, h('b', {}, `${icon} Step ${st.index}: `), m, h('div', { class: 'muted small' }, st.note));
      }),
    );
  };

  const setRole = (r) => {
    curRole = r;
    const t = WORKCHECK_TIERS[r];
    for (const [k, b] of Object.entries(roleBtns)) b.classList.toggle('primary', k === r);
    tierDesc.textContent = t.summary;
    teacherRow.classList.toggle('hidden', r !== 'teacher');
    aiBtn.textContent = r === 'teacher' ? '✨ Run Teacher Marking' : '✨ Ask Student Tutor';
  };

  const runAi = async () => {
    const txt = box.value.trim();
    if (!txt || running) return;
    if (!navigator.onLine) { toast('Offline: use the free Offline Step Check above.'); return; }
    refreshOffline();
    aiOut.classList.remove('hidden');
    aiOut.textContent = 'Analysing steps…';
    aiBtn.disabled = true;
    try {
      const msgs = buildWorkCheckMessages({
        text: txt, subject: curSubject, role: curRole, offlineReport: lastOffline, totalMarks: marksIn.value,
      });
      const res = await ai.ask?.(msgs) || null;
      lastAi = typeof res === 'string' ? res : (res?.text || '');
      aiOut.textContent = lastAi || 'Configure an AI key in Settings → AI & Keys for AI feedback (Offline check works without a key).';
    } catch (e) {
      aiOut.textContent = '⚠ ' + (e.message || 'AI check failed.');
    } finally {
      aiBtn.disabled = false;
      running = null;
    }
  };

  const body = h('div', { class: 'm-wc-body' },
    h('div', { class: 'm-wc-row' },
      ...['tutor', 'teacher'].map((k) => {
        const t = WORKCHECK_TIERS[k];
        roleBtns[k] = button(`${k === 'tutor' ? '🎓' : '📋'} ${t.label}`, () => setRole(k));
        return roleBtns[k];
      })),
    tierDesc, box, teacherRow, offlineEl,
    h('div', { class: 'm-wc-row' }, aiBtn),
    aiOut,
  );

  box.addEventListener('input', refreshOffline);
  setRole(curRole);
  refreshOffline();

  const s = sheet({
    title: curSubject === 'science' ? 'Science Step Checker' : 'Maths Step Checker',
    tall: true,
    body,
    actions: [
      button('Close', () => s.close('done'), 'ghost'),
      onInsert ? button('Insert Feedback', () => {
        if (!lastAi) { toast('Run AI analysis first.'); return; }
        onInsert('\n> ' + lastAi.split('\n').join('\n> ') + '\n');
        s.close('done');
      }, 'primary') : null,
    ].filter(Boolean),
  });
  return s;
}
