// Google Drive sync. Everything goes in Drive's hidden app folder
// (appDataFolder): one ghostlight.json plus one file per picture.
// The newest copy wins, the same way Ember works.
import * as store from './store.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const API = 'https://www.googleapis.com/drive/v3';
const UP = 'https://www.googleapis.com/upload/drive/v3';
const LS = { client: 'gl.clientId', token: 'gl.token', on: 'gl.syncOn' };

let tokenClient = null;
let status = 'off';
let statusText = '';
const statusListeners = new Set();
export function onStatus(fn) { statusListeners.add(fn); fn(status, statusText); }
function setStatus(s, t = '') { status = s; statusText = t; statusListeners.forEach(fn => fn(s, t)); }

const ls = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} }
};

export const clientId = () => ls.get(LS.client) || '';
export const isOn = () => ls.get(LS.on) === '1' && !!clientId();

function token() {
  try {
    const t = JSON.parse(ls.get(LS.token) || 'null');
    if (t && t.exp > Date.now() + 60000) return t.value;
  } catch {}
  return null;
}

function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = res;
    s.onerror = () => rej(new Error('Could not load Google sign-in.'));
    document.head.appendChild(s);
  });
}

// Load Google's script early, so the sign-in window opens straight from a tap.
export const preload = () => loadGis().catch(() => {});

let pendingToken = null;
async function requestToken(prompt) {
  await loadGis();
  if (!tokenClient) {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId(),
      scope: SCOPE,
      callback: r => {
        if (r.error) { pendingToken?.rej(new Error(r.error)); return; }
        ls.set(LS.token, JSON.stringify({ value: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000 }));
        pendingToken?.res(r.access_token);
      },
      error_callback: e => pendingToken?.rej(new Error(e?.message || e?.type || 'Sign-in closed.'))
    });
  }
  return new Promise((res, rej) => {
    pendingToken = { res, rej };
    tokenClient.requestAccessToken({ prompt });
  });
}

async function api(url, opts = {}) {
  const t = token();
  if (!t) throw new Error('needs-sign-in');
  const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + t } });
  if (r.status === 401) { ls.set(LS.token, null); throw new Error('needs-sign-in'); }
  if (!r.ok) throw new Error('Drive said ' + r.status);
  return r;
}

async function listFiles() {
  let files = [], pageToken = '';
  do {
    const q = new URLSearchParams({ spaces: 'appDataFolder', fields: 'nextPageToken,files(id,name,modifiedTime)', pageSize: '1000' });
    if (pageToken) q.set('pageToken', pageToken);
    const j = await (await api(`${API}/files?${q}`)).json();
    files = files.concat(j.files || []);
    pageToken = j.nextPageToken || '';
  } while (pageToken);
  return files;
}

async function createFile(name, blob) {
  const meta = new Blob([JSON.stringify({ name, parents: ['appDataFolder'] })], { type: 'application/json' });
  const body = new FormData();
  body.append('metadata', meta);
  body.append('file', blob);
  return (await api(`${UP}/files?uploadType=multipart&fields=id`, { method: 'POST', body })).json();
}

async function updateFile(id, blob) {
  await api(`${UP}/files/${id}?uploadType=media`, { method: 'PATCH', body: blob, headers: { 'Content-Type': blob.type || 'application/octet-stream' } });
}

let busy = false;
let again = false;

// Bring both sides level: newest state wins, missing pictures move across.
export async function syncNow() {
  if (!isOn()) return;
  if (!token()) { setStatus('signin', 'tap to reconnect drive'); return; }
  if (busy) { again = true; return; }
  busy = true;
  setStatus('busy', 'syncing…');
  try {
    const files = await listFiles();
    const byName = new Map(files.map(f => [f.name, f]));
    const main = byName.get('ghostlight.json');
    let remote = null;
    if (main) remote = await (await api(`${API}/files/${main.id}?alt=media`)).json();

    if (remote && (remote.updatedAt || 0) > (store.state.updatedAt || 0)) {
      await store.replaceAll(remote);
    } else if (!remote || (store.state.updatedAt || 0) > (remote.updatedAt || 0)) {
      const blob = new Blob([JSON.stringify(store.state)], { type: 'application/json' });
      if (main) await updateFile(main.id, blob); else await createFile('ghostlight.json', blob);
    }

    // Pictures: upload new local ones, download ones this device lacks.
    const used = store.usedImageIds();
    const local = new Set(await store.imageIds());
    for (const id of local) {
      if (!used.has(id)) continue;
      const rec = await store.getImage(id);
      const name = 'img-' + id;
      if (!byName.has(name)) { await createFile(name, rec.blob); await store.markImageClean(id); }
      else if (rec.dirty) { await updateFile(byName.get(name).id, rec.blob); await store.markImageClean(id); }
    }
    let fetched = 0;
    for (const id of used) {
      if (local.has(id)) continue;
      const f = byName.get('img-' + id);
      if (!f) continue;
      const blob = await (await api(`${API}/files/${f.id}?alt=media`)).blob();
      await store.putImage(id, blob);
      fetched++;
    }
    if (fetched) store.replaceAll(store.state); // redraw with the new pictures
    setStatus('ok', 'synced ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  } catch (e) {
    if (e.message === 'needs-sign-in') setStatus('signin', 'tap to reconnect drive');
    else setStatus('error', 'sync failed: ' + e.message);
  } finally {
    busy = false;
    if (again) { again = false; syncNow(); }
  }
}

let timer = null;
export function scheduleSync() {
  if (!isOn()) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, 2500);
}

// Called from a click, so Google's sign-in window is allowed to open.
export async function connect(newClientId) {
  if (newClientId != null) { ls.set(LS.client, newClientId.trim()); tokenClient = null; }
  if (!clientId()) throw new Error('Add your Google client ID first.');
  await requestToken(ls.get(LS.on) === '1' ? '' : 'consent');
  ls.set(LS.on, '1');
  await syncNow();
}

export function disconnect() {
  const t = token();
  if (t && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(t, () => {});
  ls.set(LS.token, null);
  ls.set(LS.on, null);
  setStatus('off');
}

export function start() {
  if (clientId()) preload();
  if (!isOn()) { setStatus('off'); return; }
  if (token()) syncNow();
  else {
    setStatus('signin', 'tap to reconnect drive');
    // Google only opens its window after a tap, so reconnect on the first one.
    const once = () => { document.removeEventListener('click', once, true); if (!token()) connect().catch(() => setStatus('signin', 'tap to reconnect drive')); };
    document.addEventListener('click', once, true);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
}
