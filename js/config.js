// Addresses and the version. tools/build_mobile.py writes the version; the tests serve their own copy of this file
// (pointing at stand-ins for OpenRouter, Google Drive, OneDrive and Dropbox), so the app itself never has test switches.
export const CONFIG = {
  VERSION: '1.13.65',
  CHANNEL: 'live',
  OPENROUTER: 'https://openrouter.ai/api/v1',
  OPENROUTER_AUTH: 'https://openrouter.ai/auth',
  DRIVE: 'https://www.googleapis.com/drive/v3',
  DRIVE_UPLOAD: 'https://www.googleapis.com/upload/drive/v3',
  GIS_SCRIPT: 'https://accounts.google.com/gsi/client',
  // The Google Cloud "OAuth client ID" (Web application) for app.kalamobhala.com and localhost:8766 (17 Nov 2026).
  // Not a secret: it is in every page that signs in with Google. A different one pasted in Settings wins.
  GOOGLE_CLIENT_ID: '436017564829-ah2ulf574l1bpo0ntc95ca3b64v2reou.apps.googleusercontent.com',
  // Microsoft OneDrive (docs/ONEDRIVE_SETUP.md): sign-in and Microsoft Graph.
  MS_LOGIN: 'https://login.microsoftonline.com/common/oauth2/v2.0',
  GRAPH: 'https://graph.microsoft.com/v1.0',
  // The Microsoft "Application (client) ID" of the single-page app registered in the Azure portal (4 Dec 2026).
  // Not a secret: it is in every page that signs in with Microsoft (PKCE, no client secret).
  ONEDRIVE_CLIENT_ID: '676af672-9b56-407b-b40b-80e106341c69',
  // Dropbox (docs/DROPBOX_SETUP.md): sign-in page, the API (RPC calls and the token) and the content host (files).
  DROPBOX_AUTH: 'https://www.dropbox.com/oauth2/authorize',
  DROPBOX_API: 'https://api.dropboxapi.com',
  DROPBOX_CONTENT: 'https://content.dropboxapi.com',
  // The "App key" of the Kalamo app in the Dropbox App Console. Not a secret (PKCE, no app secret).
  // While it is empty, Dropbox shows as "Coming soon".
  DROPBOX_APP_KEY: '',
  // Where the app lives (OpenRouter's sign-in sends the browser back here; also sent as HTTP-Referer).
  APP_URL: location.origin + location.pathname.replace(/[^/]*$/, ''),
  // Counting phone users (js/stats.js, DECISIONS otter-2): GoatCounter, only on the live site.
  STATS: 'https://kalamobhala.goatcounter.com/count',
  STATS_HOST: 'app.kalamobhala.com',
};
