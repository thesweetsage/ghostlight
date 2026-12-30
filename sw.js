// Network first, so updates show straight away; the cache keeps
// ghostlight opening when the connection drops.
const CACHE = 'ghostlight-v28';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});

// Reply reminders: chrome wakes this about once a day (periodic background sync,
// for the installed app). The app keeps the list of what's due in IndexedDB.
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function kv(mode, fn) {
  return new Promise((res, rej) => {
    const r = indexedDB.open('ghostlight', 1);
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const t = r.result.transaction('kv', mode), s = t.objectStore('kv');
      let out; const q = fn(s); if (q) q.onsuccess = () => { out = q.result; };
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error);
    };
  });
}
async function remind() {
  const rec = await kv('readonly', s => s.get('reminders'));
  if (!rec || !rec.on) return;
  const day = localDay();
  if (rec.lastShown === day) return;
  const due = (rec.items || []).filter(i => i.date <= day);
  if (!due.length) return;
  const late = due.filter(i => i.date < day).length;
  await self.registration.showNotification(`${due.length} repl${due.length === 1 ? 'y' : 'ies'} due${late ? ` · ${late} overdue` : ''}`, {
    body: due.slice(0, 6).map(i => i.name).join('\n') + (due.length > 6 ? `\n+ ${due.length - 6} more` : ''),
    icon: 'img/icon-192.png', tag: 'gl-reminders', data: { url: './#/' }
  });
  await kv('readwrite', s => s.put({ ...rec, lastShown: day }, 'reminders'));
}
self.addEventListener('periodicsync', e => { if (e.tag === 'gl-reminders') e.waitUntil(remind()); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow('./#/')));
});
