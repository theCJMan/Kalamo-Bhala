// Shared WASM-first Math & Science Work Checker:
// - Layer 1 (Free, Offline, Deterministic): calls KalamoWasm.checkWorkSteps() (exact JS mirror fallback)
//   for Chemistry atom balance (\ce{...}), numeric equalities, algebraic step equivalence, and solution checks.
// - Layer 2 (AI Analysis):
//   * Student Tutor  (minComLevel: 1 / Com 1): Socratic hints, pinpoints first slip, NEVER spoils the final answer.
//   * Teacher Marking (minComLevel: 2 / Com 2): CAPS carry-through marking table, mark breakdown, misconception diagnosis & memo.
// Pure logic (no DOM): shared by Desktop (workcheck_ui.js) and Mobile/PWA (mobile/js/workcheck_ui.js).

export const WORKCHECK_TIERS = {
  tutor: {
    id: 'tutor',
    label: 'Student Tutor',
    minComLevel: 1,
    badge: 'Com 1 · Student',
    summary: 'Pinpoints the first slip and gives a guiding hint without spoiling the final answer.',
  },
  teacher: {
    id: 'teacher',
    label: 'Teacher Marking',
    minComLevel: 2,
    badge: 'Com 2 · Teacher',
    summary: 'Full step-by-step carry-through marking, suggested marks, misconception diagnosis & corrected memo.',
  },
};

const WORKCHECK_MAX_TOKENS = 1200;

// ---------- Layer 1: Pure JS Mirror of wasm-core/src/mathcheck.rs ----------

function stripChemNoise(term) {
  let s = String(term || '').trim().replace(/\((aq|s|l|g)\)/g, '').trim();
  s = s.replace(/\s+[v^]$/, '').trim();
  const caret = s.indexOf('^');
  if (caret >= 0) s = s.slice(0, caret);
  return s.replace(/[+-]+$/, '').trim();
}

function parseFormulaCounts(formula, mult, map) {
  let i = 0, found = false;
  const n = formula.length;
  while (i < n) {
    const ch = formula[i];
    if (/\s|[{}]/.test(ch)) { i++; continue; }
    if (ch === '(') {
      let depth = 1, start = i + 1;
      i++;
      while (i < n && depth > 0) {
        if (formula[i] === '(') depth++;
        else if (formula[i] === ')') depth--;
        i++;
      }
      if (depth !== 0) return false;
      const inner = formula.slice(start, i - 1);
      const numStart = i;
      while (i < n && /\d/.test(formula[i])) i++;
      const sub = i > numStart ? parseInt(formula.slice(numStart, i), 10) : 1;
      if (parseFormulaCounts(inner, mult * sub, map)) found = true;
    } else if (/[A-Z]/.test(ch)) {
      const start = i++;
      while (i < n && /[a-z]/.test(formula[i])) i++;
      const el = formula.slice(start, i);
      if (formula[i] === '_') i++;
      const numStart = i;
      while (i < n && /\d/.test(formula[i])) i++;
      const sub = i > numStart ? parseInt(formula.slice(numStart, i), 10) : 1;
      map[el] = (map[el] || 0) + mult * sub;
      found = true;
    } else {
      i++;
    }
  }
  return found;
}

function parseChemSide(side) {
  const counts = {};
  let any = false;
  for (const rawTerm of side.split(/\s+\+\s+/)) {
    const cleaned = stripChemNoise(rawTerm);
    if (!cleaned || cleaned === 'e') continue;
    const m = cleaned.match(/^(\d*)(.*)$/);
    const coeff = m[1] ? parseInt(m[1], 10) : 1;
    if (parseFormulaCounts(m[2].trim(), coeff, counts)) any = true;
  }
  return any ? counts : null;
}

function checkChemReaction(step) {
  let inner = step;
  const ceIdx = step.indexOf('\\ce{');
  if (ceIdx >= 0) {
    let depth = 1, end = step.length;
    for (let i = ceIdx + 4; i < step.length; i++) {
      if (step[i] === '{') depth++;
      else if (step[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    inner = step.slice(ceIdx + 4, end);
  }
  const arrow = inner.includes('<=>') ? '<=>' : inner.includes('->') ? '->' : null;
  if (!arrow) return null;
  const pos = inner.indexOf(arrow);
  const lhsRaw = inner.slice(0, pos);
  let rhsRaw = inner.slice(pos + arrow.length).trim();
  while (rhsRaw.startsWith('[')) {
    const cl = rhsRaw.indexOf(']');
    if (cl < 0) break;
    rhsRaw = rhsRaw.slice(cl + 1).trim();
  }
  const left = parseChemSide(lhsRaw);
  const right = parseChemSide(rhsRaw);
  if (!left || !right) return null;
  const elems = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
  const diffs = [];
  for (const el of elems) {
    const l = left[el] || 0, r = right[el] || 0;
    if (l !== r) diffs.push(`${el} (${l} left vs ${r} right)`);
  }
  return diffs.length === 0
    ? { status: 'ok', note: 'Balanced chemical equation (atom counts verified offline).' }
    : { status: 'error', note: `Unbalanced equation: ${diffs.join(', ')}` };
}

function stripPuUnits(src) {
  let out = '', rest = String(src || '');
  while (true) {
    const idx = rest.indexOf('\\pu{');
    if (idx < 0) { out += rest; break; }
    out += rest.slice(0, idx);
    const after = rest.slice(idx + 4);
    let depth = 1, end = after.length;
    for (let i = 0; i < after.length; i++) {
      if (after[i] === '{') depth++;
      else if (after[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    const inner = after.slice(0, end).trim();
    const m = inner.match(/^([+-]?\d+(?:[.,]\d+)?(?:[eE][+-]?\d+)?)/);
    if (m) out += '(' + m[1].replace(',', '.') + ')';
    rest = end < after.length ? after.slice(end + 1) : '';
  }
  return out;
}

function tokenizeLatex(src) {
  const s = stripPuUnits(src)
    .replace(/\\(left|right|,|quad)/g, ' ')
    .replace(/\\(times|cdot)/g, '*')
    .replace(/\\div/g, '/')
    .replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
    .replace(/\{/g, '(').replace(/\}/g, ')');
  const toks = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '\\') {
      i++;
      const start = i;
      while (i < s.length && /[a-zA-Z]/.test(s[i])) i++;
      const cmd = s.slice(start, i);
      if (cmd === 'frac' || cmd === 'tfrac' || cmd === 'dfrac') toks.push({ t: 'frac' });
      else if (cmd === 'sqrt') toks.push({ t: 'sqrt' });
      else if (cmd === 'pi') toks.push({ t: 'num', v: Math.PI });
      else if (['sin', 'cos', 'tan', 'ln', 'log', 'abs'].includes(cmd)) toks.push({ t: 'fn', v: cmd });
      continue;
    }
    if (/\d|\./.test(c)) {
      const start = i;
      while (i < s.length && /[\d.]/.test(s[i])) i++;
      if (i < s.length && (s[i] === 'e' || s[i] === 'E')) {
        const save = i++;
        if (i < s.length && (s[i] === '+' || s[i] === '-')) i++;
        const expStart = i;
        while (i < s.length && /\d/.test(s[i])) i++;
        if (i === expStart) i = save;
      }
      const v = parseFloat(s.slice(start, i));
      if (!Number.isNaN(v)) toks.push({ t: 'num', v });
      continue;
    }
    if ('+-*/^()[]'.includes(c)) {
      toks.push({ t: c === '[' ? '(' : c === ']' ? ')' : c });
    } else if (/[a-zA-Z]/.test(c)) {
      const lc = c.toLowerCase();
      toks.push(lc === 'e' ? { t: 'num', v: Math.E } : { t: 'var', v: lc });
    }
    i++;
  }
  return toks;
}

function evalTokens(toks, env) {
  if (!toks.length) return null;
  let pos = 0;
  const peek = () => toks[pos];
  const next = () => toks[pos++];
  const parseExpr = () => {
    let v = parseTerm();
    if (v === null) return null;
    while (peek() && (peek().t === '+' || peek().t === '-')) {
      const op = next().t;
      const r = parseTerm();
      if (r === null) return null;
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  const parseTerm = () => {
    let v = parsePower();
    if (v === null) return null;
    while (peek()) {
      const tk = peek().t;
      if (tk === '*') { next(); const r = parsePower(); if (r === null) return null; v *= r; }
      else if (tk === '/') { next(); const r = parsePower(); if (r === null || Math.abs(r) < 1e-12) return null; v /= r; }
      else if (['var', '(', 'fn', 'frac', 'sqrt'].includes(tk)) { const r = parsePower(); if (r === null) return null; v *= r; }
      else break;
    }
    return v;
  };
  const parsePower = () => {
    const base = parseUnary();
    if (base === null) return null;
    if (peek() && peek().t === '^') {
      next();
      const exp = parsePower();
      if (exp === null) return null;
      const r = Math.pow(base, exp);
      return Number.isFinite(r) ? r : null;
    }
    return base;
  };
  const parseUnary = () => {
    if (peek()?.t === '+') { next(); return parseUnary(); }
    if (peek()?.t === '-') { next(); const v = parseUnary(); return v === null ? null : -v; }
    return parsePrimary();
  };
  const parsePrimary = () => {
    const tk = next();
    if (!tk) return null;
    if (tk.t === 'num') return tk.v;
    if (tk.t === 'var') return env[tk.v] ?? null;
    if (tk.t === '(') { const v = parseExpr(); if (peek()?.t === ')') next(); return v; }
    if (tk.t === 'frac') {
      const num = parsePrimary(), den = parsePrimary();
      return (num === null || den === null || Math.abs(den) < 1e-12) ? null : num / den;
    }
    if (tk.t === 'sqrt') {
      const v = parsePrimary();
      return (v === null || v < 0) ? null : Math.sqrt(v);
    }
    if (tk.t === 'fn') {
      const v = parsePrimary();
      if (v === null) return null;
      const r = tk.v === 'sin' ? Math.sin(v) : tk.v === 'cos' ? Math.cos(v) : tk.v === 'tan' ? Math.tan(v)
        : tk.v === 'ln' ? (v > 0 ? Math.log(v) : NaN) : tk.v === 'log' ? (v > 0 ? Math.log10(v) : NaN) : Math.abs(v);
      return Number.isFinite(r) ? r : null;
    }
    return null;
  };
  const val = parseExpr();
  return (pos === toks.length && val !== null && Number.isFinite(val)) ? val : null;
}

const fmtNum = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(4).replace(/\.?0+$/, ''));
const SAMPLES = [1.73, 2.41, -1.19, 3.07, 0.61];
const makeEnv = (vars, sIdx) => Object.fromEntries(vars.map((v, k) => [v, SAMPLES[(sIdx + k) % SAMPLES.length] + k * 0.37]));
const varsOf = (toks) => [...new Set(toks.filter((t) => t.t === 'var').map((t) => t.v))].sort();

function extractSteps(input) {
  const out = [];
  for (const rawLine of String(input || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line === '$$' || line.startsWith('```')) continue;
    const clean = line.replace(/^\$\$|\$\$$/g, '').replace(/^\$|\$$/g, '').trim();
    if (!clean) continue;
    for (const part of clean.split('\\\\')) {
      const p = part.trim();
      if (p) out.push(p);
    }
  }
  return out;
}

function checkWorkStepsJs(input) {
  const rawSteps = extractSteps(input);
  const domain = /\\(ce|pu)\{|->|<=>/.test(input) ? 'science' : 'math';
  let firstEq = null, prevEq = null, prevExpr = null, firstIssue = -1;
  const steps = [];

  rawSteps.forEach((step, idx) => {
    const index = idx + 1;
    let status = 'info', note = 'Ready for AI step-by-step review.';
    const chem = checkChemReaction(step);
    if (chem) {
      status = chem.status; note = chem.note;
    } else if (step.includes('=')) {
      const eqParts = step.split('=').map((p) => p.trim()).filter(Boolean);
      const lhsStr = eqParts.length >= 2 ? eqParts[eqParts.length - 2] : '';
      const rhsStr = eqParts.length >= 2 ? eqParts[eqParts.length - 1] : '';
      const lhsT = tokenizeLatex(lhsStr);
      const rhsT = tokenizeLatex(rhsStr);
      const vars = [...new Set([...varsOf(lhsT), ...varsOf(rhsT)])].sort();
      if (!vars.length) {
        const lv = evalTokens(lhsT, {}), rv = evalTokens(rhsT, {});
        if (lv !== null && rv !== null) {
          const tol = 1e-4 * Math.max(Math.abs(lv), Math.abs(rv), 1);
          if (Math.abs(lv - rv) <= tol) { status = 'ok'; note = `Numeric equality verified (${fmtNum(lv)} = ${fmtNum(rv)}).`; }
          else { status = 'error'; note = `Numeric mismatch: left side = ${fmtNum(lv)}, right side = ${fmtNum(rv)}.`; }
        }
      } else {
        const diffs = [];
        for (let s = 0; s < 5; s++) {
          const env = makeEnv(vars, s);
          const lv = evalTokens(lhsT, env), rv = evalTokens(rhsT, env);
          if (lv !== null && rv !== null) diffs.push(lv - rv);
        }
        if (diffs.length === 5 && diffs.every((d) => Math.abs(d) < 1e-5)) {
          status = 'ok'; note = 'Algebraic identity verified offline.';
        } else if (vars.length === 1 && lhsT.length === 1 && lhsT[0].t === 'var' && !varsOf(rhsT).length) {
          const val = evalTokens(rhsT, {});
          if (val !== null && firstEq && firstEq.vars.length === 1 && firstEq.vars[0] === vars[0]) {
            const sub = { [vars[0]]: val };
            const flv = evalTokens(firstEq.lhsT, sub), frv = evalTokens(firstEq.rhsT, sub);
            if (flv !== null && frv !== null) {
              if (Math.abs(flv - frv) < 1e-5) { status = 'ok'; note = `Solution ${vars[0]} = ${fmtNum(val)} verified against Step 1!`; }
              else { status = 'error'; note = `Solution ${vars[0]} = ${fmtNum(val)} fails Step 1 (LHS = ${fmtNum(flv)}, RHS = ${fmtNum(frv)}).`; }
            }
          }
        } else if (prevEq && prevEq.vars.join(',') === vars.join(',')) {
          const ratios = [];
          for (let s = 0; s < 5; s++) {
            const env = makeEnv(vars, s);
            const pl = evalTokens(prevEq.lhsT, env), pr = evalTokens(prevEq.rhsT, env);
            const cl = evalTokens(lhsT, env), cr = evalTokens(rhsT, env);
            if (pl !== null && pr !== null && cl !== null && cr !== null) {
              const pd = pl - pr, cd = cl - cr;
              if (Math.abs(pd) > 1e-6 && Math.abs(cd) > 1e-6) ratios.push(cd / pd);
            }
          }
          if (ratios.length >= 4) {
            const r0 = ratios[0];
            if (ratios.every((r) => Math.abs(r - r0) < 1e-4 * Math.max(Math.abs(r0), 1))) {
              status = 'ok'; note = 'Algebraic step verified equivalent to previous equation.';
            } else {
              status = 'error'; note = 'Algebraic slip: this equation is not equivalent to the previous step.';
            }
          }
        }
        if (lhsT.length && rhsT.length) {
          if (!firstEq) firstEq = { lhsT, rhsT, vars };
          prevEq = { lhsT, rhsT, vars };
        }
      }
      prevExpr = null;
    } else {
      const toks = tokenizeLatex(step);
      const vars = varsOf(toks);
      if (prevExpr) {
        const allV = [...new Set([...vars, ...prevExpr.vars])].sort();
        let okCount = 0, evaluated = 0;
        for (let s = 0; s < 5; s++) {
          const env = makeEnv(allV, s);
          const a = evalTokens(prevExpr.toks, env), b = evalTokens(toks, env);
          if (a !== null && b !== null) { evaluated++; if (Math.abs(a - b) < 1e-5) okCount++; }
        }
        if (evaluated >= 3) {
          status = okCount === evaluated ? 'ok' : 'error';
          note = status === 'ok' ? 'Algebraically equivalent to the previous step.' : 'Not algebraically equivalent to the previous step.';
        }
      }
      if (toks.length) prevExpr = { toks, vars };
    }
    if (status === 'error' && firstIssue < 0) firstIssue = index;
    steps.push({ index, latex: step, status, note });
  });

  const summary = !rawSteps.length
    ? 'No equation steps found yet.'
    : firstIssue > 0
      ? `Offline check flagged a likely issue at Step ${firstIssue}.`
      : `Offline check reviewed ${rawSteps.length} step(s) with no arithmetic/balance errors detected.`;
  return { domain, steps, first_issue_step: firstIssue, summary };
}

/** Run the offline deterministic verifier (WASM-first, exact JS mirror fallback). */
export function checkWorkOffline(text) {
  if (typeof window !== 'undefined' && window.KalamoWasm?.checkWorkSteps) {
    const r = window.KalamoWasm.checkWorkSteps(text);
    if (r && Array.isArray(r.steps)) return { ...r, engine: 'wasm' };
  }
  return { ...checkWorkStepsJs(text), engine: 'js-fallback' };
}

// ---------- Layer 2: AI Tutor (Com 1) & Teacher Marking (Com 2) Prompt Builders ----------

export function buildWorkCheckMessages({ text, subject = 'math', role = 'tutor', offlineReport = null, totalMarks = 5, rubric = '' }) {
  const subjLabel = subject === 'science' ? 'Physical Sciences (Chemistry & Physics)' : 'Mathematics';
  const offlineSummary = offlineReport && offlineReport.steps?.length
    ? '\n\nDeterministic offline verification report (trust arithmetic/balance checks here):\n'
      + offlineReport.steps.map((s) => `- Step ${s.index}: ${s.latex}  [${s.status.toUpperCase()}: ${s.note}]`).join('\n')
    : '';

  const sciCriteria = subject === 'science'
    ? 'For Physical Sciences, explicitly check CAPS criteria: (a) correct Formula from data sheet, (b) Substitution & SI unit conversions, (c) Final Answer + SI Unit + Direction (for vectors), and (d) balanced chemical equations & state symbols where applicable.'
    : '';

  if (role === 'teacher') {
    const sys = [
      `You are an experienced ${subjLabel} examiner using CAPS carry-through marking standards.`,
      sciCriteria,
      'Evaluate EVERY step of the student work below using clean Markdown and LaTeX ($...$ / $$...$$, \\ce{...}, \\pu{...}).',
      'Return these exact sections:',
      '1. **Verdict & Suggested Mark:** Give a concise verdict and suggested mark out of ' + (Number(totalMarks) || 5) + ' (distinguish Method M, Accuracy A, and Carry-Through CA marks).',
      '2. **Step-by-Step Marking Table:** Markdown table with columns `Step | Student Work | Verdict | Mark | Examiner Note`. Use ✅ Correct, ⚠️ Notation/Reason, ❌ First Error, or ↪ Carry-Through Correct.',
      '3. **Misconception Diagnosis:** 1–2 sentences explaining the root misconception so the teacher can address it.',
      '4. **Corrected Memo Solution:** Clean step-by-step worked solution in LaTeX.',
      rubric ? `\nTeacher rubric / memo notes to respect:\n${rubric}` : '',
    ].join('\n');
    return [
      { role: 'system', content: sys },
      { role: 'user', content: `Student's worked solution:\n\n${text}${offlineSummary}` },
    ];
  }

  // Student Tutor (Com 1): Socratic hints, NEVER spoil the final answer
  const sys = [
    `You are a supportive, patient ${subjLabel} Student Tutor.`,
    'IMPORTANT RULE: NEVER give away the final answer or solve the remaining steps for the student.',
    'Review each step in the student work below using clean Markdown and LaTeX ($...$ / $$...$$, \\ce{...}, \\pu{...}).',
    'Return these exact sections:',
    '1. **Step-by-Step Check:** For each step, mark ✅ Good or ❌ Check this step with a brief 1-line note.',
    '2. **Where to Look First:** Identify the FIRST step that needs attention (or praise them if all steps are correct!).',
    '3. **Hint & Next Question:** Give one clear conceptual hint (without revealing the answer) and ask one guiding question so the student can fix it themselves.',
  ].join('\n');
  return [
    { role: 'system', content: sys },
    { role: 'user', content: `My worked solution:\n\n${text}${offlineSummary}` },
  ];
}

/** Estimate AI cost before running (reuses Kalamo's ai.js). */
export async function estimateWorkCheckCost(opts, model) {
  const { modelInfo, estimate } = await import('./ai.js');
  const info = await modelInfo(model);
  const e = estimate(buildWorkCheckMessages(opts), info, WORKCHECK_MAX_TOKENS);
  return { cost: e.known ? e.promptCost + e.replyMaxCost : null, known: e.known };
}

/** Stream one AI Tutor or Teacher Marking analysis. Returns { stop(), done }. */
export function runWorkCheckAi(opts, model, onEvent = () => {}) {
  let handle = null, raw = '', cost = null, error = null, stopped = false, provider = null;
  const done = (async () => {
    const { startRun } = await import('./ai.js');
    handle = startRun({
      model,
      messages: buildWorkCheckMessages(opts),
      max_tokens: WORKCHECK_MAX_TOKENS,
      temperature: opts.role === 'teacher' ? 0.1 : 0.3,
    }, (e) => {
      if (e.type === 'delta') raw += e.text;
      else if (e.type === 'error') error = e.message;
      else if (e.type === 'provider') provider = e.provider;
      else if (e.type === 'done') { cost = e.cost ?? null; stopped = !!e.stopped; provider = e.provider || provider; }
      onEvent(e, raw);
    });
    try { await handle.done; } catch (e) { if (e.name === 'AbortError') stopped = true; else error = error || e.message; }
    return { text: raw.trim(), cost, error, stopped, provider };
  })();
  return {
    done,
    async stop() { stopped = true; if (handle) await handle.stop(); },
  };
}
