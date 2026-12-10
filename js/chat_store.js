// Chat Markdown serialization, storage, and variable/passage helpers (matches kalamo/chat.py format).
import * as fs from './vfs.js';
import { nowIso } from './util.js';

const guard = (t) => String(t || '').replace(/<!-- kalamo-/g, '<!-- kalamo‑');

export function whenText(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getDate())} ${d.toLocaleString('en-GB', { month: 'short' })} ${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function chatToMarkdown(chat) {
  const head = { id: chat.id, created: chat.created, updated: chat.updated, model: chat.model || '' };
  const out = [`# ${chat.title || 'Chat'}`, '', `<!-- kalamo-chat ${JSON.stringify(head)} -->`, ''];
  for (const m of chat.messages) {
    const meta = {};
    for (const k of ['role', 'time', 'model', 'cost', 'provider', 'refs', 'vars', 'found', 'picture']) if (m[k] != null) meta[k] = m[k];
    let label;
    if (m.role === 'user') label = `**You** · ${whenText(m.time)}`;
    else label = `**Assistant**${m.model ? ` (${m.model})` : ''} · ${whenText(m.time)}${typeof m.cost === 'number' ? ` · $${m.cost.toFixed(4)}` : ''}`;
    out.push(`<!-- kalamo-msg ${JSON.stringify(meta)} -->`, label, '', guard(m.content).replace(/\s+$/, ''), '');
  }
  return out.join('\n').replace(/\s+$/, '') + '\n';
}

/** A chat file back into a chat (kalamo/chat.py from_markdown). Throws on a file that is not a Kalamo chat. */
export function chatFromMarkdown(text) {
  text = String(text || '').replace(/\r\n/g, '\n');
  const hm = /^<!-- kalamo-chat (\{.*\}) -->$/m.exec(text);
  if (!hm) throw new Error('Not a Kalamo chat file.');
  const head = JSON.parse(hm[1]);
  const titleLine = text.slice(0, hm.index).trim().split('\n')[0] || '';
  const title = titleLine.startsWith('# ') ? titleLine.slice(2).trim() : 'Chat';
  const re = /^<!-- kalamo-msg (\{.*\}) -->$/gm;
  const marks = [...text.matchAll(re)];
  const messages = marks.map((mk, i) => {
    const meta = JSON.parse(mk[1]);
    const body = text.slice(mk.index + mk[0].length, i + 1 < marks.length ? marks[i + 1].index : text.length);
    let lines = body.replace(/^\n+/, '').split('\n');
    if (lines.length && (lines[0].startsWith('**You**') || lines[0].startsWith('**Assistant**'))) lines = lines.slice(1);
    const content = lines.join('\n').replace(/^\n+|\n+$/g, '').replace(/<!-- kalamo‑/g, '<!-- kalamo-');
    return { ...meta, content };
  });
  if (!head.id) throw new Error('Not a Kalamo chat file.');
  return { id: head.id, title, created: head.created || null, updated: head.updated || null, model: head.model || '', messages };
}

const CHAT_FILE = /^\.kalamo\/chats\/([0-9]{8}-[0-9]{6}-[0-9a-f]{4})\.md$/;
const when = (c) => Date.parse(c.updated || c.created || '') || 0;

/** The library's saved chats on this phone, newest first: [{id, title, updated, messages, last}] */
export function listChats() {
  const out = [];
  for (const e of fs.under('.kalamo/chats')) {
    if (e.kind !== 'file' || !CHAT_FILE.test(e.path) || e.text == null) continue;
    let c;
    try { c = chatFromMarkdown(e.text); } catch (err) { continue; }
    const last = [...c.messages].reverse().find((m) => m.role === 'user');
    out.push({ id: c.id, title: c.title, updated: c.updated || c.created, messages: c.messages.length, last: last ? last.content.slice(0, 80) : '' });
  }
  return out.sort((a, b) => (when(b) - when(a)) || b.id.localeCompare(a.id));
}

export function readChat(id) {
  const t = fs.read(`.kalamo/chats/${id}.md`);
  return t == null ? null : chatFromMarkdown(t);
}

// {{variables}} in a chat message (DECISIONS 16, the desktop's rewriteVars)
const CHAT_VAR_RE = /\{\{\s*(before|after|selected_text|selected_documents)\s*\}\}/g;
export function varsIn(text) {
  const out = [];
  for (const m of String(text).matchAll(CHAT_VAR_RE)) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}

export function rewriteVars(text, vars) {
  const used = varsIn(text);
  if (!used.length) return text;
  const body = text.replace(CHAT_VAR_RE, (_, name) => `the text in the <${name}> tags below`);
  return body + '\n\n' + used.map((name) => `<${name}>\n${(vars[name] || '').replace(/\s+$/, '') || '(empty)'}\n</${name}>`).join('\n\n');
}

/** The project search passages of a desktop chat message, as the desktop sends them (kalamo/static/js/chat.js). */
export function passagesBlock(found) {
  const q = (x) => String(x || '').replace(/"/g, "'");
  return `Passages from the project "${q(found.project)}" that a word search found for this message. They may be incomplete: ` +
    'if they do not answer the question, say so.\n\n' +
    found.passages.map((p) => `<passage document="${q(String(p.path || '').replace(/\.(md|txt)$/i, ''))}"${p.heading ? ` heading="${q(p.heading)}"` : ''}>\n${String(p.text || '').replace(/\s+$/, '')}\n</passage>`).join('\n\n');
}

export function stampId(withSeconds = true) {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${withSeconds ? p(d.getSeconds()) : ''}`;
}

export const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(Math.ceil(n / 2))), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, n);

export async function saveChatToDisk(chat, model) {
  const msgs = chat.messages.filter((m) => !m.waiting);
  if (!msgs.length) return false;
  const out = [];
  for (const m of msgs) {
    const item = { role: m.role, content: m.content, time: m.time };
    if (m.model) item.model = m.model;
    if (m.cost != null) item.cost = m.cost;
    if (m.provider) item.provider = m.provider;
    if (m.refs && m.refs.length) item.refs = m.refs;
    if (m.vars) item.vars = m.vars;
    if (m.found) item.found = m.found;
    if (m.picture) {
      if (!m.picture.file) {
        const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[m.picture.mime] || 'png';
        m.picture.file = `${stampId()}-${hex(6)}.${ext}`;
        await fs.write(`.kalamo/chats/pictures/${m.picture.file}`, { blob: m.picture.blob, mime: m.picture.mime });
      }
      item.picture = { file: m.picture.file, mime: m.picture.mime, description: String(m.picture.description || '').slice(0, 8000) };
    }
    out.push(item);
  }
  const first = out.find((m) => m.role === 'user');
  if (!chat.reopened || !chat.title) chat.title = (first ? first.content : 'Chat').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Chat';
  if (!chat.created) chat.created = nowIso();
  chat.updated = nowIso();
  chat.model = model;
  await fs.write(`.kalamo/chats/${chat.id}.md`, chatToMarkdown({ ...chat, messages: out }));
  return true;
}
