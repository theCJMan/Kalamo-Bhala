// Shared pure AI constants, variable expansion, and cost/token helpers for Desktop (ai.js) and Mobile (ai.js).
// No DOM, no network calls, no storage access.

/** The starting model wherever a model is chosen (owner, 7 Nov 2026). */
export const FREE_MODEL = 'openrouter/free';

export const VARIABLES = [
  ['before', 'Text before the cursor (or before the selection) in the open document'],
  ['after', 'Text after the cursor (or after the selection)'],
  ['selected_text', 'The selected text'],
  ['selected_documents', 'The documents switched on in the binder, each in a <document name="…"> element'],
  ['user_input', 'What you type when you run the prompt'],
];
export const VARS = VARIABLES;

export const VAR_RE = /\{\{\s*(before|after|selected_documents|selected_text|user_input)\s*\}\}/g;

export const usesVar = (prompt, name) => [prompt.template, prompt.system].some((t) => new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`).test(t || ''));

export function fill(template, vars) {
  return (template || '').replace(VAR_RE, (_, name) => vars[name] ?? '');
}

export function documentsBlock(docs) {
  return docs.map((d) => `<document name="${d.name.replace(/"/g, "'")}">\n${d.text.replace(/\s+$/, '')}\n</document>`).join('\n\n');
}

export const estimateTokens = (text) => Math.ceil((text || '').length / 4);

const countPlainWords = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);

/** Rough cost before running: prompt tokens are estimated (4 characters per token); the reply is priced at its maximum. */
export function estimate(messages, info, maxTokens) {
  const chars = messages.reduce((n, m) => n + m.content.length, 0);
  const promptTokens = estimateTokens(messages.map((m) => m.content).join('\n')) + 4 * messages.length;
  const outMax = Math.min(maxTokens || info?.max_completion || 4096, info?.max_completion || Infinity);
  const pIn = info?.prompt_price, pOut = info?.completion_price;
  const known = pIn != null && pOut != null;
  const promptCost = known ? promptTokens * pIn : null;
  const replyMaxCost = known ? outMax * pOut : null;
  return {
    chars,
    words: countPlainWords(messages.map((m) => m.content).join(' ')),
    promptTokens,
    outMax,
    promptCost,
    replyMaxCost,
    max: known ? promptCost + replyMaxCost : null,
    known,
    tooLong: info?.context_length ? promptTokens + Math.min(outMax, 1024) > info.context_length : false,
  };
}

export function money(x) {
  if (x == null || Number.isNaN(x)) return 'unknown';
  if (x === 0) return '$0.00';
  if (x < 0.0001) return '<$0.0001';
  if (x < 0.01) return '$' + x.toFixed(4);
  if (x < 1) return '$' + x.toFixed(3);
  return '$' + x.toFixed(2);
}

export const perMillion = (p) => (p == null ? '?' : p === 0 ? 'free' : '$' + (p * 1e6).toFixed(p * 1e6 < 1 ? 3 : 2));
