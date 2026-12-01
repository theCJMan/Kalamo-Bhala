// Counting phone users (DECISIONS otter-2). The live app tells GoatCounter (no cookies, no personal data) three things:
//   1. the app was opened, with its version (a page view "/open/<version>", plus the address that led here);
//   2. "new-phone": this phone opened the app for the first time (an event, sent once per phone);
//   3. "home-screen": this phone added the app to the home screen or opened it from there (an event, once per phone).
// Nothing about projects, writing, keys or accounts is sent. Only the live site counts (CONFIG.STATS_HOST): test
// copies, the USB build and local runs never send anything. The tests point CONFIG.STATS at their own server.
import { CONFIG } from './config.js';

const SEEN = 'kalamo.stats.seen', HOME = 'kalamo.stats.home';

function flag(k) { try { return localStorage.getItem(k) === '1'; } catch (e) { return true; } }   // no storage: count nothing extra
function setFlag(k) { try { localStorage.setItem(k, '1'); } catch (e) { /* private window */ } }

function send(path, title, extra = {}) {
  const q = new URLSearchParams({ p: path, t: title, s: `${screen.width},${screen.height},${devicePixelRatio || 1}`, ...extra,
                                  rnd: Math.random().toString(36).slice(2) });
  const img = new Image();
  img.referrerPolicy = 'origin';
  img.src = `${CONFIG.STATS}?${q}`;
}

const fromHomeScreen = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export function startStats() {
  if (!CONFIG.STATS || location.hostname !== CONFIG.STATS_HOST) return;
  const v = CONFIG.VERSION;
  const ref = document.referrer && !document.referrer.startsWith(location.origin) ? { r: document.referrer } : {};
  send(`/open/${v}`, `Kalamo phone ${v}`, ref);
  if (!flag(SEEN)) { setFlag(SEEN); send('new-phone', 'First open on a phone', { e: 'true' }); }
  const home = () => { if (!flag(HOME)) { setFlag(HOME); send('home-screen', 'Added to the home screen', { e: 'true' }); } };
  if (fromHomeScreen()) home();
  addEventListener('appinstalled', home);
}
