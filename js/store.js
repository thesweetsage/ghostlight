// Ghostlight storage: everything lives in this browser's IndexedDB,
// and sync.js copies it to Google Drive when that is switched on.

const DB_NAME = 'ghostlight';
const KINDS = ['muses', 'partners', 'characters', 'relationships', 'plots', 'tales', 'threads', 'todos'];

let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      if (!d.objectStoreNames.contains('images')) d.createObjectStore('images');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then(v => { out = v; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
  });
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export function emptyState() {
  const s = { version: 3, updatedAt: 0, order: {} };
  KINDS.forEach(k => (s[k] = []));
  return s;
}

export let state = emptyState();
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// Version 2: tales hold threads. Each old thread (which carried the turn,
// stage and posts) becomes a tale with itself as thread i.; old threads with
// the same pairing join one tale. Ids are derived from the old ones, so every
// device makes the same tales, and nothing here counts as a new edit.
export function migrate(s) {
  return migrate3(migrate2(s));
}
// Version 3: partners get a Tumblr and a Discord handle; the old single handle
// goes into whichever matches where they write.
function migrate3(s) {
  if ((s.version || 1) >= 3) return s;
  const partners = (s.partners || []).map(p => {
    if (!p.handle || p.tumblr || p.discord) return p;
    return /discord/i.test(p.platform || '') ? { ...p, discord: p.handle } : { ...p, tumblr: p.handle };
  });
  return { ...s, version: 3, partners };
}
function migrate2(s) {
  if ((s.version || 1) >= 2) return s;
  const old = s.threads || [];
  const when = t => t.createdAt || t.updatedAt || 0;
  const groups = new Map();
  [...old].sort((a, b) => when(a) - when(b) || String(a.id).localeCompare(String(b.id))).forEach(t => {
    const key = t.relationshipId ? 'rel:' + t.relationshipId : 'one:' + t.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  });
  const tales = [], threads = [], taleOf = {};
  groups.forEach(list => {
    const first = list[0];
    const newest = [...list].sort((a, b) => (b.turnAt || b.updatedAt || 0) - (a.turnAt || a.updatedAt || 0))[0];
    const id = 'tale-' + String(first.id).replace(/^thread-/, '');
    tales.push({
      id, name: first.name, partnerId: first.partnerId || '', relationshipId: first.relationshipId || '', plotId: first.plotId || '',
      platform: first.platform || '', stage: newest.stage || 'plotting', turn: newest.turn || '', last: list.map(t => t.last || '').sort().pop() || '',
      turnAt: newest.turnAt || 0, link: first.link || '', description: first.description || '',
      sofar: list.map(t => t.sofar).filter(Boolean).join('\n\n'), createdAt: when(first), updatedAt: newest.updatedAt || 0
    });
    list.forEach(t => {
      taleOf[t.id] = id;
      threads.push({ id: t.id, taleId: id, name: t.name, description: '', link: t.link || '', posts: t.posts || [], createdAt: when(t), updatedAt: t.updatedAt || 0 });
    });
  });
  (s.todos || []).forEach(td => { const m = /^threads:(.+)$/.exec(td.link || ''); if (m && taleOf[m[1]]) td.link = 'tales:' + taleOf[m[1]]; });
  return { ...s, version: 2, tales, threads };
}

export async function load() {
  const saved = await tx('kv', 'readonly', s => req(s.get('state')));
  if (saved) {
    state = migrate({ ...emptyState(), ...saved });
    return true;
  }
  return false;
}

async function persist() {
  await tx('kv', 'readwrite', s => s.put(state, 'state'));
}

// Replace everything (used by first run, import and sync).
export async function replaceAll(next, { silent = false } = {}) {
  state = migrate({ ...emptyState(), ...next });
  await persist();
  if (!silent) listeners.forEach(fn => fn({ remote: true }));
}

export function uid(prefix) {
  return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function all(kind) { return state[kind] || []; }
export function get(kind, id) { return all(kind).find(x => x.id === id); }

export async function save(kind, item) {
  const list = state[kind];
  const i = list.findIndex(x => x.id === item.id);
  item.updatedAt = Date.now();
  if (i < 0) list.push(item); else list[i] = item;
  state.updatedAt = Date.now();
  await persist();
  listeners.forEach(fn => fn({ kind, id: item.id }));
  return item;
}

// Your own priority order for a kind (partners, tales): a list of ids, first is most important.
export function orderOf(kind) { return (state.order && state.order[kind]) || []; }
// the writing desk's half-written replies, so they follow you to other devices
export async function setDesk(id, d) {
  state.desks = { ...(state.desks || {}), [id]: d };
  state.updatedAt = Date.now();
  await persist();
  listeners.forEach(fn => fn({ kind: 'desk', quiet: true }));
}

export async function setOrder(kind, ids) {
  state.order = { ...(state.order || {}), [kind]: ids };
  state.updatedAt = Date.now();
  await persist();
  listeners.forEach(fn => fn({ kind, order: true }));
}

export async function remove(kind, id) {
  state[kind] = state[kind].filter(x => x.id !== id);
  if (state.order && state.order[kind]) state.order[kind] = state.order[kind].filter(v => v !== id);
  // Unhook anything that pointed at it.
  const unlink = (k, field) => state[k].forEach(x => { if (x[field] === id) x[field] = ''; });
  if (kind === 'partners') { unlink('characters', 'partnerId'); unlink('tales', 'partnerId'); state.plots.forEach(p => p.partnerIds = (p.partnerIds || []).filter(v => v !== id)); }
  if (kind === 'muses') unlink('relationships', 'museId');
  if (kind === 'characters') unlink('relationships', 'characterId');
  if (kind === 'relationships') unlink('tales', 'relationshipId');
  if (kind === 'tales') state.threads = state.threads.filter(t => t.taleId !== id); // a tale's threads go with it
  if (kind === 'plots') { unlink('tales', 'plotId'); unlink('relationships', 'plotId'); }
  state.todos.forEach(t => { if (t.link === kind + ':' + id) t.link = ''; });
  state.updatedAt = Date.now();
  await persist();
  listeners.forEach(fn => fn({ kind, id }));
}

// Small extra records kept beside the main state (e.g. what to remind me about).
export async function getKv(key) { return tx('kv', 'readonly', s => req(s.get(key))); }
export async function putKv(key, val) { await tx('kv', 'readwrite', s => s.put(val, key)); }

// ---------- images ----------
// Pictures are shrunk before saving, so hundreds fit comfortably.
export async function addImage(file, maxSide = 1600) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const keepPng = file.type === 'image/png' || file.type === 'image/gif';
  const type = keepPng ? 'image/png' : 'image/jpeg';
  const blob = await new Promise(r => c.toBlob(r, type, 0.86));
  const id = uid('img');
  await putImage(id, blob, { dirty: true });
  return id;
}

export async function putImage(id, blob, { dirty = false } = {}) {
  await tx('images', 'readwrite', s => s.put({ blob, dirty }, id));
  urlCache.delete(id);
}

export async function getImage(id) {
  return tx('images', 'readonly', s => req(s.get(id)));
}

export async function imageIds() {
  return tx('images', 'readonly', s => req(s.getAllKeys()));
}

export async function markImageClean(id) {
  const rec = await getImage(id);
  if (rec) await tx('images', 'readwrite', s => s.put({ ...rec, dirty: false }, id));
}

export async function deleteImage(id) {
  await tx('images', 'readwrite', s => s.delete(id));
  urlCache.delete(id);
}

const urlCache = new Map();
export async function imageUrl(id) {
  if (!id) return '';
  if (/^https?:\/\//.test(id)) return id; // a pasted link
  if (urlCache.has(id)) return urlCache.get(id);
  const rec = await getImage(id);
  if (!rec) return '';
  const u = URL.createObjectURL(rec.blob);
  urlCache.set(id, u);
  return u;
}

// Every image id still in use, so sync can skip deleted ones.
export function usedImageIds() {
  const ids = new Set();
  const add = v => { if (v && !/^https?:/.test(v)) ids.add(v); };
  ['muses', 'characters', 'relationships'].forEach(k => all(k).forEach(x => {
    add(x.portrait);
    (x.moodboard || []).forEach(add);
    (x.extras || []).forEach(e => (e.images || []).forEach(add));
  }));
  return ids;
}

export { KINDS };
