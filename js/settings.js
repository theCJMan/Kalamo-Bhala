// Phone-only settings: kept in the phone's own storage (IndexedDB "kv"), never in the library, so the OpenRouter key
// and the Google, Microsoft and Dropbox sign-ins never reach Google Drive, OneDrive, Dropbox, the desktop or any export.
import { kvGet, kvSet, kvDel } from './vfs.js';
import { CONFIG } from './config.js';

export const getKey = () => kvGet('openrouter_key', '');
export const setKey = (k, how = 'pasted') => Promise.all([kvSet('openrouter_key', String(k || '').trim()), kvSet('openrouter_key_how', how)]);
export const clearKey = () => Promise.all([kvDel('openrouter_key'), kvDel('openrouter_key_how')]);
export const keyHow = () => kvGet('openrouter_key_how', '');

export const getProviderKey = (pid) => (!pid || pid === 'openrouter' ? getKey() : String(kvGet(`provider_key_${pid}`, '') || '').trim());
export const setProviderKey = (pid, k) => (!pid || pid === 'openrouter' ? setKey(k) : kvSet(`provider_key_${pid}`, String(k || '').trim()));
export const clearProviderKey = (pid) => (!pid || pid === 'openrouter' ? clearKey() : kvDel(`provider_key_${pid}`));
export const configuredProviders = (pids = []) => Array.from(pids).filter((pid) => !!getProviderKey(pid));

/** 'phone' | 'drive' (Google Drive) | 'onedrive' | 'dropbox' | null (setup not done). The cloud ones: storage.js */
export const storageMode = () => kvGet('storage', null);
export const driveFolder = () => kvGet('drive_folder', null);   // {id, name, path}
export const googleClientId = () => kvGet('google_client_id', '') || CONFIG.GOOGLE_CLIENT_ID;

// The colour schemes: the desktop's nine (otter-20). The phone's old Light and Dark were the browns: Sand and Walnut.
export const SCHEMES = [
  ['system', 'Follow the phone (Sand or Walnut)'], ['walnut', 'Walnut (dark brown)'], ['sand', 'Sand (light brown)'],
  ['dark', 'Dark (grey-blue)'], ['light', 'Light (grey-blue)'], ['contrast', 'High contrast (for low vision)'],
  ['forest', 'Forest (dark green)'], ['lavender', 'Lavender (light purple)'], ['sky', 'Sky (light blue)'],
];
const DARK_SCHEMES = new Set(['walnut', 'dark', 'contrast', 'forest']);
export const scheme = () => {
  const s = kvGet('scheme', '');
  if (SCHEMES.some(([v]) => v === s)) return s;
  const old = kvGet('theme', 'system');   // before otter-20: system | light | dark (the browns)
  return old === 'light' ? 'sand' : old === 'dark' ? 'walnut' : 'system';
};
export const theme = scheme;
export const TEXT_SIZES = [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'], ['xlarge', 'Extra large']];
export const textSize = () => kvGet('text_size', 'medium');     // small | medium | large | xlarge
export function applyLook() {
  let s = scheme();
  if (s === 'system') s = matchMedia('(prefers-color-scheme: dark)').matches ? 'walnut' : 'sand';
  document.documentElement.dataset.theme = s;
  document.documentElement.dataset.dark = DARK_SCHEMES.has(s) ? '1' : '0';
  document.documentElement.dataset.size = textSize();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#f4ede1';
}
// Writing and language, start, chat (otter-20)
export const SPELL_LANGS = [['', 'As the phone is set'], ['en-GB', 'English (UK)'], ['en-US', 'English (US)'], ['en-ZA', 'English (South Africa)'],
  ['en-AU', 'English (Australia)'], ['af', 'Afrikaans'], ['zu', 'isiZulu'], ['xh', 'isiXhosa'], ['st', 'Sesotho'], ['tn', 'Setswana'], ['nso', 'Sepedi'],
  ['nl', 'Dutch'], ['de', 'German'], ['fr', 'French'], ['es', 'Spanish'], ['pt', 'Portuguese']];
export const spellcheckOn = () => kvGet('spellcheck', 'on') !== 'off';
export const spellLang = () => kvGet('spell_lang', '');
export const dictationMode = () => (kvGet('dictation_mode', 'browser') === 'ai' ? 'ai' : 'browser');
export const spokenPunctOn = () => kvGet('spoken_punct', 'on') !== 'off';
export const speechLang = () => kvGet('speech_lang', '');
export const voiceModel = () => kvGet('voice_model', '') || 'google/gemini-3.1-flash-lite';
export const readAloudMode = () => { const m = kvGet('read_aloud', 'browser'); return m === 'ai' || m === 'offline' ? m : 'browser'; };
export const speakModel = () => kvGet('speak_model', '');
export const aiVoice = () => kvGet('ai_voice', 'alloy');
export const readRate = () => kvGet('read_rate', '1');
export const offlineVoice = () => kvGet('offline_voice', '');
export const aiReadLangs = () => String(kvGet('ai_read_langs', '') || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 5);
// the tools in the / list's Insert group, by kind (lion test round F4): all on unless switched off in Settings
export const TOOLS = [['math', 'Maths', 'Formulas and symbols, geometry and tariff tables, dictating maths, the maths guide'],
  ['sci', 'Science', 'Chemistry and physics, the periodic table, molecules, circuits, forces, the science guide'],
  ['graph', 'Graphs and diagrams', 'Function graphs, motion graphs, flowcharts and timelines'],
  ['draw', 'Drawing (Excalidraw)', 'Sketches and callouts on photos']];
export const toolOn = (kind) => kvGet('tools_' + kind, 'on') !== 'off';
export const startView = () => kvGet('start_view', 'projects');   // projects | last
export const multiLibraryOn = () => kvGet('multi_library', 'off') === 'on';   // App-level setting (B35)
export const chatContext = () => { const n = Number(kvGet('chat_context', 6)); return Number.isFinite(n) ? Math.max(0, Math.min(50, Math.round(n))) : 6; };
/** Reset library settings: look, spelling, tools and AI choices; Global settings (start_view, multi_library), writing, storage, sign-ins and keys stay. */
export async function resetSettings() {
  const { kvDel } = await import('./vfs.js');
  for (const k of ['scheme', 'theme', 'text_size', 'spellcheck', 'spell_lang', 'dictation_mode', 'spoken_punct', 'speech_lang', 'voice_model', 'read_aloud', 'speak_model', 'ai_voice', 'ai_read_langs', 'read_rate', 'offline_voice', 'chat_context', 'chat_model', 'import_model', 'picture_model', 'picture_count', 'tools_math', 'tools_sci', 'tools_graph', 'tools_draw']) await kvDel(k);
}
export { kvGet, kvSet };

// The models for reading photos and scanned pages, and for making pictures (the desktop's defaults, DECISIONS 33, 40)
export const IMPORT_MODEL = 'google/gemini-3.1-flash-lite';
export const PICTURE_MODEL = 'google/gemini-3.1-flash-image';   // Nano Banana 2
export const importModel = () => kvGet('import_model', '') || IMPORT_MODEL;
export const pictureModel = () => kvGet('picture_model', '') || PICTURE_MODEL;
export const chatModel = () => kvGet('chat_model', '');
