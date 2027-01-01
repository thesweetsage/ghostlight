import * as store from './store.js';
import * as sync from './sync.js';
import { seed } from './seed.js';
import * as tr from './transcript.js';
import * as ms from './musesheet.js';
import * as sd from './sheetdoc.js';

// ---------- constants ----------
const PARTNER_STAGES = ['getting to know', 'plotting', 'character creation', 'writing', 'on hiatus', 'ended'];
const TALE_STAGES = ['getting to know', 'plotting', 'character creation', 'starter', 'active', 'on hiatus', 'finished'];
// how quickly I reply: days after their reply
const PACES = [{ v: '', l: 'no set pace' }, { v: '0', l: 'same day' }, { v: '1', l: '1 day' }, { v: '2', l: '2 days' }, { v: '3', l: '3 days' }, { v: '5', l: '5 days' }, { v: '7', l: '7 days' }];
const PLOT_STATUS = ['wanted', 'in progress', 'finished', 'shelved'];
const TURNS = { me: 'i owe a reply', them: 'waiting on them', ooc: 'chatting ooc', '': 'turn not set' };
const TURN_OPTS = Object.entries(TURNS).map(([v, l]) => ({ v, l }));
const PREFIX = { todos: 'todo', muses: 'muse', partners: 'partner', characters: 'char', relationships: 'rel', plots: 'plot', tales: 'tale', threads: 'thread' };
const ROUTE = { muses: 'muse', partners: 'partner', characters: 'character', relationships: 'relationship', plots: 'plot', tales: 'tale', threads: 'thread' };
const NOUN = { todos: 'to-do', muses: 'muse', partners: 'partner', characters: 'character', relationships: 'relationship', plots: 'plot', tales: 'tale', threads: 'thread' };

// ---------- helpers ----------
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const paras = t => String(t || '').trim().split(/\n\s*\n/).filter(Boolean).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
const href = (kind, id) => `#/${ROUTE[kind]}/${encodeURIComponent(id)}`;
const link = (kind, id, text) => id && store.get(kind, id) ? `<a href="${href(kind, id)}">${esc(text)}</a>` : `<span class="muted">${esc(text)}</span>`;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function ago(s) {
  if (!s) return '';
  const [y, m, d] = s.split('-').map(Number);
  const n = Math.round((new Date(new Date().toDateString()) - new Date(y, m - 1, d)) / 864e5);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
}
const pic = (id, cls, label) => id
  ? `<img class="${cls}" data-img="${esc(id)}" alt="${esc(label)}" referrerpolicy="no-referrer">`
  : `<div class="noimg ${cls}">${esc(label)}</div>`;
const turnChip = t => `<span class="chip ${t === 'me' ? '' : t ? 'ghost' : 'none'}">${esc(TURNS[t || ''])}</span>`;
// centered section with a little vine, for the dashboard and the list pages
const secv = (title, sub, body, vine = 'rose') => `<section class="secv"><h2 class="t">${esc(title)}</h2><img class="vine-s" src="img/vine-${vine}.webp" alt=""><div class="sub">${sub ? esc(sub) : '&nbsp;'}</div>${body}</section>`;
const sec = (title, sub, body, id = '') => `<section${id ? ` id="${id}"` : ''}><h2 class="t">${esc(title)}</h2>${sub ? `<div class="sub">${esc(sub)}</div>` : '<div class="sub">&nbsp;</div>'}${body}</section>`;
const add = (label, attrs) => `<button class="add" type="button" ${attrs}>${esc(label)}</button>`;
const editBtn = (kind, id, label = 'edit', only = '') => `<button class="btn" type="button" data-edit="${kind}" data-id="${esc(id)}"${only ? ` data-only="${only}"` : ''}>${esc(label)}</button>`;
const newBtn = (kind, label, preset) => add(label, `data-new="${kind}"${preset ? ` data-preset='${esc(JSON.stringify(preset))}'` : ''}`);

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg; t.setAttribute('role', 'status');
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

// names and joins
const relName = r => {
  if (!r) return '';
  const m = store.get('muses', r.museId), c = store.get('characters', r.characterId);
  return `${m ? m.name.split(' ')[0] : '?'} × ${c ? c.name.split(' ')[0] : '?'}`;
};
const charsOf = pid => store.all('characters').filter(c => c.partnerId === pid);
const talesOf = pid => byPriority('tales', store.all('tales').filter(t => t.partnerId === pid));
// My own priority order (set by dragging): the ones I ranked first, in my order, then the rest, oldest first.
function byPriority(kind, list) {
  const pos = new Map(store.orderOf(kind).map((id, i) => [id, i]));
  const r = x => (pos.has(x.id) ? pos.get(x.id) : 1e9);
  return [...list].sort((a, b) => r(a) - r(b) || (a.createdAt || 0) - (b.createdAt || 0));
}
// ---------- archive: finished tales and ended partners leave the everyday lists ----------
const isEnded = p => p?.stage === 'ended';
const isArchived = t => t.stage === 'finished' || isEnded(store.get('partners', t.partnerId));
const liveTales = () => store.all('tales').filter(t => !isArchived(t));
const livePartners = () => store.all('partners').filter(p => !isEnded(p));

// ---------- their local time ----------
const tzShort = z => { try { return new Intl.DateTimeFormat('en-US', { timeZone: z, timeZoneName: 'short' }).formatToParts(new Date()).find(x => x.type === 'timeZoneName')?.value || ''; } catch { return ''; } };
const TZ_COMMON = [['America/New_York', 'US east coast'], ['America/Chicago', 'US central'], ['America/Denver', 'US mountain'], ['America/Los_Angeles', 'US west coast'], ['America/Toronto', 'Canada east'], ['Europe/London', 'UK & Ireland'], ['Europe/Lisbon', 'Portugal'], ['Europe/Paris', 'central Europe'], ['Europe/Athens', 'eastern Europe'], ['Asia/Kolkata', 'India'], ['Asia/Manila', 'Philippines'], ['Asia/Tokyo', 'Japan'], ['Australia/Sydney', 'Australia east'], ['Pacific/Auckland', 'New Zealand']];
let tzCache = null;
function TZ_OPTS() {
  if (!tzCache) {
    let all = []; try { all = Intl.supportedValuesOf('timeZone'); } catch {}
    tzCache = [{ v: '', l: 'not set' }, ...TZ_COMMON.map(([z, l]) => ({ v: z, l: `${l} (${tzShort(z)})` })),
      ...all.filter(z => !TZ_COMMON.some(c => c[0] === z)).map(z => ({ v: z, l: `${z.replace(/_/g, ' ')} (${tzShort(z)})` }))];
  }
  return tzCache;
}
// "19:23", dimmed with a moon between 23:00 and 08:00 their time; long adds the zone and "probably asleep"
function theirTime(p, long = false) {
  if (!p?.tz) return '';
  try {
    const d = new Date();
    const t = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZone: p.tz });
    const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: p.tz }).format(d));
    const night = h >= 23 || h < 8;
    return `<span class="ltime${night ? ' asleep' : ''}" data-tz="${esc(p.tz)}" data-long="${long ? 1 : ''}" title="their time${night ? ', probably asleep' : ''}">${night ? '☾ ' : ''}${esc(t)}${long ? ` ${esc(tzShort(p.tz))}${night ? ' · probably asleep' : ''}` : ''}</span>`;
  } catch { return ''; }
}
setInterval(() => document.querySelectorAll('.ltime[data-tz]').forEach(el => { el.outerHTML = theirTime({ tz: el.dataset.tz }, !!el.dataset.long); }), 30000);

const grip = (name) => `<span class="grip" role="button" tabindex="0" aria-label="Move ${esc(name)}: drag, or use the up and down arrow keys" title="drag to set priority">⋮⋮</span>`;
const relsOfMuse = mid => store.all('relationships').filter(r => r.museId === mid);
const relsOfChar = cid => store.all('relationships').filter(r => r.characterId === cid);
// a tale's threads, in the order they were written
const chaptersOf = tid => store.all('threads').filter(c => c.taleId === tid).sort((a, b) => (a.order ?? a.createdAt ?? 0) - (b.order ?? b.createdAt ?? 0));
const talesOfRel = rid => store.all('tales').filter(t => t.relationshipId === rid);
const partnersOfPlot = p => {
  const ids = new Set(p.partnerIds || []);
  store.all('tales').forEach(t => { if (t.plotId === p.id && t.partnerId) ids.add(t.partnerId); });
  store.all('relationships').forEach(r => { if (r.plotId === p.id) { const c = store.get('characters', r.characterId); if (c?.partnerId) ids.add(c.partnerId); } });
  return [...ids].map(id => store.get('partners', id)).filter(Boolean);
};

// links that play inside the page
function embed(url) {
  try {
    const u = new URL(url);
    if (u.hostname.endsWith('spotify.com')) {
      const m = u.pathname.match(/(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]+)/);
      if (m) return { src: `https://open.spotify.com/embed/${m[1]}/${m[2]}`, h: m[1] === 'track' ? 152 : 352 };
    }
    if (u.hostname.includes('youtube.com') || u.hostname === 'youtu.be') {
      const list = u.searchParams.get('list');
      const v = u.hostname === 'youtu.be' ? u.pathname.slice(1) : u.searchParams.get('v');
      if (v) return { src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v)}${list ? `?list=${encodeURIComponent(list)}` : ''}`, h: 315 };
      if (list) return { src: `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(list)}`, h: 315 };
    }
  } catch {}
  return null;
}
function playlists(list) {
  if (!list?.length) return '';
  return list.map(p => {
    const e = embed(p.url);
    const title = p.title ? `<h3 class="t" style="margin-bottom:8px">${esc(p.title)}</h3>` : '';
    if (e) return `${title}<iframe class="embed" src="${esc(e.src)}" height="${e.h}" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" title="${esc(p.title || 'playlist')}"></iframe>`;
    return `${title}<p><a class="keep" href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener">${esc(p.url)}</a></p>`;
  }).join('');
}
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '#';

function moodboard(kind, item) {
  const imgs = (item.moodboard || []).map((id, i) => `<figure>${pic(id, '', 'mood board image')}<button class="x" type="button" aria-label="Remove image" data-act="unmood" data-kind="${kind}" data-id="${esc(item.id)}" data-i="${i}">×</button></figure>`).join('');
  return `<div class="mood">${imgs}<button class="add" type="button" data-act="mood" data-kind="${kind}" data-id="${esc(item.id)}">+ upload images</button></div>`;
}

function hcs(kind, item) {
  const list = (item.hcs || []).filter(h => h.text);
  return (list.length ? list.map(h => `<div class="hc">${paras(h.text)}</div>`).join('') : '<p class="empty">no HCs yet.</p>')
    + `<button class="add" type="button" data-edit="${kind}" data-id="${esc(item.id)}" data-only="hcs">${list.length ? 'edit HCs' : '+ add an HC'}</button>`;
}

// ---------- the editor ----------
// One character sheet for my muses and partners' characters alike.
const PAIRS = [['likes', 'dislikes'], ['fears', 'habits'], ['strengths', 'flaws'], ['goals', 'secrets']];
const PROFILE_TOP = [
  { key: 'title', label: 'page title (e.g. the ghost hunter)', half: 1 },
  { key: 'subtitle', label: 'subtitle bar (e.g. the believer)', half: 1 },
  { key: 'portrait', label: 'portrait', type: 'image' }
];
const PROFILE_REST = [
  { key: 'stats', label: 'stats', type: 'rows', cols: [{ key: 'k', label: 'label' }, { key: 'v', label: 'value' }], addLabel: '+ add a stat' },
  { key: 'personality', label: 'personality', type: 'area', big: 1 },
  { key: 'bioSubtitle', label: 'biography subtitle', half: 1 },
  { key: 'versesSubtitle', label: 'verses subtitle', half: 1 },
  { key: 'bio', label: 'biography', type: 'area', big: 1 },
  { key: 'extras', label: 'custom sections (e.g. superhero persona)', type: 'rows', cols: [{ key: 'title', label: 'section title' }, { key: 'text', label: 'text', type: 'area' }], addLabel: '+ add a custom section' },
  ...PAIRS.flat().map(k => ({ key: k, label: k + ' (one per line)', type: 'area', half: 1 })),
  { key: 'verses', label: 'verses & aus', type: 'rows', cols: [{ key: 'name', label: 'verse name' }, { key: 'text', label: 'description', type: 'area' }], addLabel: '+ add a verse' },
  { key: 'hcs', label: 'HCs', type: 'rows', cols: [{ key: 'text', label: 'HC', type: 'area' }], addLabel: '+ add an HC' },
  { key: 'playlists', label: 'playlists', type: 'rows', cols: [{ key: 'title', label: 'title' }, { key: 'url', label: 'spotify or youtube link', type: 'url' }], addLabel: '+ add a playlist' },
  { key: 'samples', label: 'writing samples', type: 'rows', cols: [{ key: 'title', label: 'title' }, { key: 'link', label: 'document link (optional)', type: 'url' }, { key: 'text', label: 'sample text (optional)', type: 'area' }], addLabel: '+ add a sample' }
];
const SCHEMA = {
  muses: [
    { key: 'name', label: 'name', req: 1 },
    ...PROFILE_TOP,
    { key: 'summary', label: 'short summary (shown on the muses list)', type: 'area' },
    ...PROFILE_REST
  ],
  partners: [
    { key: 'name', label: 'name', req: 1 },
    { key: 'tumblr', label: 'tumblr handle', half: 1 },
    { key: 'discord', label: 'discord handle', half: 1 },
    { key: 'tz', label: 'their time zone', type: 'select', options: () => TZ_OPTS(), half: 1 },
    { key: 'platform', label: 'where we write now', half: 1, list: ['Discord', 'Tumblr', 'Tumblr IMs', 'Discord & Tumblr'] },
    { key: 'stage', label: 'stage', type: 'select', options: PARTNER_STAGES, half: 1 },
    { key: 'turn', label: 'whose turn (ooc)', type: 'select', options: TURN_OPTS, half: 1 },
    { key: 'last', label: 'last reply', type: 'date', half: 1 },
    { key: 'pace', label: 'reply within (their tales follow this)', type: 'select', options: PACES, half: 1 },
    { key: 'replyBy', label: 'reply by (a date you set; clears when you reply)', type: 'date', half: 1 },
    { key: 'flag', label: "unsure it's a good fit", type: 'check' },
    { key: 'aboutFacts', label: 'about them: quick facts', type: 'rows', cols: [{ key: 'k', label: 'label' }, { key: 'v', label: 'value' }], addLabel: '+ add a fact' },
    { key: 'about', label: 'about them: anything else (one per line shows as a list)', type: 'area' },
    { key: 'prefs', label: 'their preferences', type: 'area' },
    { key: 'notes', label: "things we've discussed", type: 'area', big: 1 }
  ],
  characters: [
    { key: 'name', label: 'name', req: 1 },
    { key: 'partnerId', label: 'whose muse', type: 'select', options: () => opts('partners') },
    ...PROFILE_TOP,
    { key: 'description', label: 'who they are, in short', type: 'area' },
    ...PROFILE_REST,
    { key: 'notes', label: 'my notes', type: 'area' }
  ],
  relationships: [
    { key: 'museId', label: 'my muse', type: 'select', options: () => opts('muses'), half: 1 },
    { key: 'characterId', label: 'their character', type: 'select', options: () => store.all('characters').map(c => ({ v: c.id, l: `${c.name}${store.get('partners', c.partnerId) ? ` (${store.get('partners', c.partnerId).name})` : ''}` })), half: 1 },
    { key: 'au', label: 'au or verse (e.g. the neighbours au)', half: 1 },
    { key: 'dynamic', label: 'dynamic (e.g. hunter × werewolf)', half: 1 },
    { key: 'plotId', label: 'plot', type: 'select', options: () => opts('plots') },
    { key: 'description', label: 'about them', type: 'area', big: 1 },
    { key: 'hcs', label: 'their HCs', type: 'rows', cols: [{ key: 'text', label: 'HC', type: 'area' }], addLabel: '+ add an HC' },
    { key: 'playlists', label: 'their playlists', type: 'rows', cols: [{ key: 'title', label: 'title' }, { key: 'url', label: 'spotify or youtube link', type: 'url' }], addLabel: '+ add a playlist' }
  ],
  plots: [
    { key: 'name', label: 'name', req: 1 },
    { key: 'tags', label: 'genre & tropes (comma separated)', type: 'tags' },
    { key: 'status', label: 'status', type: 'select', options: PLOT_STATUS, half: 1 },
    { key: 'partnerIds', label: 'plotting it with', type: 'multi', options: () => opts('partners') },
    { key: 'text', label: 'the idea', type: 'area', big: 1 }
  ],
  tales: [
    { key: 'name', label: 'tale name', req: 1 },
    { key: 'partnerId', label: 'partner', type: 'select', options: () => opts('partners'), half: 1 },
    { key: 'relationshipId', label: 'pairing', type: 'select', options: () => store.all('relationships').map(r => ({ v: r.id, l: relName(r) + (r.au ? ` · ${r.au}` : '') })), half: 1 },
    { key: 'plotId', label: 'plot', type: 'select', options: () => opts('plots'), half: 1 },
    { key: 'platform', label: 'platform', half: 1, list: ['Discord', 'Tumblr'] },
    { key: 'stage', label: 'stage', type: 'select', options: TALE_STAGES, half: 1 },
    { key: 'turn', label: 'whose turn', type: 'select', options: TURN_OPTS, half: 1 },
    { key: 'last', label: 'last reply', type: 'date', half: 1 },
    { key: 'pace', label: 'reply within', type: 'select', options: [{ v: '', l: "the partner's pace" }, ...PACES.slice(1)], half: 1 },
    { key: 'replyBy', label: 'reply by (a date you set; clears when you reply)', type: 'date', half: 1 },
    { key: 'link', label: 'where it lives (link)', type: 'url', half: 1 },
    { key: 'description', label: 'what the tale is about', type: 'area' },
    { key: 'sofar', label: 'what has happened so far', type: 'area', big: 1 }
  ],
  threads: [
    { key: 'name', label: 'thread name', req: 1 },
    { key: 'taleId', label: 'part of the tale', type: 'select', options: () => opts('tales'), half: 1 },
    { key: 'link', label: 'where it lives (link)', type: 'url', half: 1 },
    { key: 'description', label: 'what happens in it (a line or two)', type: 'area' }
  ]
};
SCHEMA.todos = [
  { key: 'name', label: 'what needs doing', req: 1 },
  { key: 'link', label: 'for (optional)', type: 'select', half: 1, options: () => [{ v: '', l: 'nothing in particular' },
    ...store.all('partners').map(p => ({ v: 'partners:' + p.id, l: 'partner: ' + p.name })),
    ...store.all('tales').map(t => ({ v: 'tales:' + t.id, l: 'tale: ' + t.name })),
    ...store.all('muses').map(m => ({ v: 'muses:' + m.id, l: 'muse: ' + m.name }))] },
  { key: 'due', label: 'due (optional)', type: 'date', half: 1 },
  { key: 'notes', label: 'notes (optional)', type: 'area' }
];
const opts = kind => store.all(kind).map(x => ({ v: x.id, l: x.name }));
const normOpts = o => (typeof o === 'function' ? o() : o).map(x => typeof x === 'string' ? { v: x, l: x } : x);

let editing = null; // { kind, item, pending: {key: File|null}, removed }

function fieldHtml(f, item) {
  const v = item[f.key];
  const id = `f-${f.key}`;
  const label = `<span>${esc(f.label)}</span>`;
  switch (f.type) {
    case 'area':
      return `<label>${label}<textarea id="${id}" data-key="${f.key}"${f.big ? ' class="big"' : ''}>${esc(v)}</textarea></label>`;
    case 'select': {
      const o = normOpts(f.options);
      const blank = f.key.endsWith('Id') ? '<option value="">none</option>' : '';
      return `<label>${label}<select id="${id}" data-key="${f.key}">${blank}${o.map(x => `<option value="${esc(x.v)}"${x.v === (v ?? '') ? ' selected' : ''}>${esc(x.l)}</option>`).join('')}</select></label>`;
    }
    case 'check':
      return `<label class="check"><input type="checkbox" id="${id}" data-key="${f.key}"${v ? ' checked' : ''}>${label}</label>`;
    case 'date':
      return `<label>${label}<input type="date" id="${id}" data-key="${f.key}" value="${esc(v)}"></label>`;
    case 'url':
      return `<label>${label}<input type="url" id="${id}" data-key="${f.key}" value="${esc(v)}" placeholder="https://"></label>`;
    case 'tags':
      return `<label>${label}<input type="text" id="${id}" data-key="${f.key}" data-tags="1" value="${esc((v || []).join(', '))}"></label>`;
    case 'multi': {
      const sel = new Set(v || []);
      const o = normOpts(f.options);
      return `<div class="fl">${label}<div class="multi" data-multi="${f.key}">${o.length ? o.map(x => `<label><input type="checkbox" value="${esc(x.v)}"${sel.has(x.v) ? ' checked' : ''}> ${esc(x.l)}</label>`).join('') : '<span class="muted">add partners first</span>'}</div></div>`;
    }
    case 'image':
      return `<div class="fl">${label}<div class="pic" data-pic="${f.key}">${pic(v, 'prev', 'no picture')}
        <div style="display:flex;flex-direction:column;gap:8px;flex:1 1 220px">
          <input type="file" accept="image/*" data-file="${f.key}" aria-label="Upload a picture">
          <input type="url" data-picurl="${f.key}" placeholder="or paste an image link" value="${esc(/^https?:/.test(v || '') ? v : '')}">
          <button type="button" class="add" data-act="clearpic" data-key="${f.key}">remove picture</button>
        </div></div></div>`;
    case 'rows': {
      const rows = (v || []).map(r => rowHtml(f, r)).join('');
      return `<div class="fl">${label}<div class="rows" data-rows="${f.key}">${rows}</div><button type="button" class="add" data-act="addrow" data-key="${f.key}">${esc(f.addLabel || '+ add')}</button></div>`;
    }
    default:
      return `<label>${label}<input type="text" id="${id}" data-key="${f.key}" value="${esc(v)}"${f.req ? ' required' : ''}${f.list ? ` list="dl-${f.key}"` : ''}>${f.list ? `<datalist id="dl-${f.key}">${f.list.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}</label>`;
  }
}

function rowHtml(f, r = {}) {
  const cells = f.cols.map(c => {
    const v = r[c.key] ?? '';
    const lab = `<span>${esc(c.label)}</span>`;
    if (c.type === 'area') return `<label style="grid-column:1/-2">${lab}<textarea data-c="${c.key}">${esc(v)}</textarea></label>`;
    if (c.type === 'select') return `<label>${lab}<select data-c="${c.key}">${normOpts(c.options).map(x => `<option value="${esc(x.v)}"${x.v === v ? ' selected' : ''}>${esc(x.l)}</option>`).join('')}</select></label>`;
    const type = c.type === 'url' ? 'url' : c.type === 'date' ? 'date' : 'text';
    return `<label>${lab}<input type="${type}" data-c="${c.key}" value="${esc(v)}"></label>`;
  }).join('');
  const keep = f.key === 'extras' && r.images?.length ? ` data-keep='${esc(JSON.stringify({ images: r.images }))}'` : '';
  const pics = f.key === 'extras' ? `<label style="grid-column:1/-2"><span>pictures (optional)${r.images?.length ? ` · ${r.images.length} already added, remove them on the page` : ''}</span><input type="file" accept="image/*" multiple data-rowfiles="1"></label>` : '';
  return `<div class="rw"${keep}>${cells}${pics}<button type="button" class="x" data-act="rmrow" aria-label="Remove this row" style="grid-column:-2;grid-row:1">×</button></div>`;
}

function openEditor(kind, id, { only, preset } = {}) {
  const existing = id ? store.get(kind, id) : null;
  const item = existing ? structuredClone(existing) : { id: store.uid(PREFIX[kind]), createdAt: Date.now(), ...(preset || {}) };
  if (existing && kind === 'partners') Object.assign(item, turnOf(existing)); // show the shared turn
  if (kind === 'partners' && !(item.aboutFacts || []).length) item.aboutFacts = ['pronouns', 'age', 'where / timezone', 'job', 'pets'].map(k => ({ k, v: '' }));
  if (!existing && kind === 'tales' && !item.stage) item.stage = 'plotting';
  if (!existing && kind === 'threads') item.posts = [];
  if (!existing && kind === 'partners' && !item.stage) item.stage = 'getting to know';
  if (!existing && kind === 'plots' && !item.status) item.status = 'wanted';
  if (!existing && kind === 'muses' && !item.stats) item.stats = ['name', 'age', 'dob', 'nationality', 'species', 'gender', 'occupation', 'height', 'hair', 'eyes', 'faceclaim'].map(k => ({ k, v: '' }));
  const fields = SCHEMA[kind].filter(f => !only || only.split(',').includes(f.key));
  editing = { kind, item, isNew: !existing, pending: {}, fields, only };

  let body = '', halves = [];
  const flush = () => { if (halves.length) { body += `<div class="two">${halves.join('')}</div>`; halves = []; } };
  fields.forEach(f => { if (f.half) halves.push(fieldHtml(f, item)); else { flush(); body += fieldHtml(f, item); } });
  flush();

  const title = only ? (only.includes(',') ? (only.startsWith('aboutFacts') ? 'about them' : 'edit profile') : SCHEMA[kind].find(f => f.key === only)?.label || 'edit') : `${existing ? 'edit' : 'new'} ${NOUN[kind]}`;
  const dlg = $('#ed');
  dlg.innerHTML = `<form class="ed" id="edform" novalidate>
    <h2 class="t">${esc(title)}${existing ? ` <span style="font-size:.7em">· ${esc(existing.name || relName(existing))}</span>` : ''}</h2>
    ${body}
    <div class="foot">
      <div>${existing && !only ? '<button type="button" class="btn del" data-act="delete">delete</button>' : ''}</div>
      <div><button type="button" class="btn" data-act="cancel">cancel</button><button type="submit" class="btn solid">save</button></div>
    </div></form>`;
  hydrate(dlg);
  dlg.showModal();
  dlg.querySelector('input,textarea,select')?.focus();
}

async function collect() {
  const { kind, item, fields, pending } = editing;
  const f = $('#edform');
  for (const fd of fields) {
    if (fd.type === 'rows') {
      const rows = [];
      for (const rw of f.querySelectorAll(`[data-rows="${fd.key}"] > .rw`)) {
        const o = rw.dataset.keep ? JSON.parse(rw.dataset.keep) : {};
        rw.querySelectorAll('[data-c]').forEach(el => (o[el.dataset.c] = el.value.trim()));
        const files = rw.querySelector('[data-rowfiles]')?.files || [];
        if (files.length) { o.images = o.images || []; for (const file of files) o.images.push(await store.addImage(file)); }
        if (fd.key === 'aboutFacts' && !o.v) continue;
        if (Object.values(o).some(v => Array.isArray(v) ? v.length : v)) rows.push(o);
      }
      item[fd.key] = rows;
    } else if (fd.type === 'multi') {
      item[fd.key] = [...f.querySelectorAll(`[data-multi="${fd.key}"] input:checked`)].map(i => i.value);
    } else if (fd.type === 'image') {
      const url = f.querySelector(`[data-picurl="${fd.key}"]`).value.trim();
      if (pending[fd.key]) item[fd.key] = await store.addImage(pending[fd.key], 1200);
      else if (url) item[fd.key] = url;
      else if (editing.cleared?.[fd.key]) item[fd.key] = '';
    } else {
      const el = f.querySelector(`[data-key="${fd.key}"]`);
      if (!el) continue;
      if (fd.type === 'check') item[fd.key] = el.checked;
      else if (fd.type === 'tags') item[fd.key] = el.value.split(',').map(s => s.trim()).filter(Boolean);
      else item[fd.key] = fd.type === 'area' ? el.value.replace(/\s+$/, '') : el.value.trim();
    }
  }
  return item;
}

document.addEventListener('submit', async e => {
  if (e.target.id !== 'edform') return;
  e.preventDefault();
  const { kind, fields } = editing;
  const req = fields.find(f => f.req);
  if (req && !$('#edform').querySelector(`[data-key="${req.key}"]`).value.trim()) {
    $('#edform').querySelector(`[data-key="${req.key}"]`).focus();
    toast('give it a name first');
    return;
  }
  if (kind === 'threads' && !editing.only && !$('#edform').querySelector('[data-key="taleId"]').value) { toast('pick the tale it belongs to'); return; }
  if (kind === 'relationships' && !editing.only) {
    const f = $('#edform');
    if (!f.querySelector('[data-key="museId"]').value || !f.querySelector('[data-key="characterId"]').value) { toast('pick both characters'); return; }
  }
  const before = store.get(kind, editing.item.id);
  const prevTurn = before && kind === 'partners' ? turnOf(before).turn : before?.turn;
  const item = await collect();
  const wasNew = editing.isNew;
  if ((kind === 'partners' || kind === 'tales') && (item.turn || '') !== (prevTurn || '')) item.turnAt = Date.now();
  await store.save(kind, item);
  await matchTurns(kind, item, prevTurn);
  $('#ed').close();
  editing = null;
  if (wasNew && ROUTE[kind]) location.hash = href(kind, item.id);
  toast('saved');
});

document.addEventListener('change', e => {
  const k = e.target.dataset?.file;
  if (!k || !editing) return;
  const file = e.target.files[0];
  if (!file) return;
  editing.pending[k] = file;
  const box = e.target.closest('[data-pic]');
  const prev = box.querySelector('.prev');
  const img = document.createElement('img');
  img.className = 'prev'; img.alt = 'new picture'; img.src = URL.createObjectURL(file);
  prev.replaceWith(img);
  box.querySelector('[data-picurl]').value = '';
});

// ---------- views ----------
function partnerRow(p) {
  const n = talesOf(p.id).length;
  return `<a class="item" data-id="${esc(p.id)}" href="${href('partners', p.id)}">${grip(p.name)}
    <span class="nm">${esc(p.name)}</span>
    <span class="meta">${esc([p.tumblr ? 'tumblr: ' + p.tumblr : '', p.discord ? 'discord: ' + p.discord : ''].filter(Boolean).join(' · ') || p.platform || '')}</span>
    <span class="meta">${esc(p.stage || '')}${n ? ` · ${n} tale${n > 1 ? 's' : ''}` : ''}${p.flag ? ' · <span class="chip warn">unsure fit</span>' : ''}${p.tz ? ' · ' + theirTime(p) : ''}</span>
    <span>${turnChip(turnOf(p).turn)}</span></a>`;
}
function taleRow(t, dots = false) {
  const p = store.get('partners', t.partnerId), r = store.get('relationships', t.relationshipId);
  const cs = chaptersOf(t.id), shown = cs.slice(-5);
  const trail = dots && cs.length ? `<span class="tdots" aria-label="${cs.length} thread${cs.length === 1 ? '' : 's'}">${cs.length > 5 ? '<i class="more">…</i>' : ''}${shown.map((c, k) => `<i${k === shown.length - 1 ? ' class="now"' : ''}>${ROMAN(cs.length - shown.length + k + 1)}</i>`).join('')}</span>` : '';
  return `<a class="item" data-id="${esc(t.id)}" href="${href('tales', t.id)}">${grip(t.name)}
    <span class="nm">${esc(t.name)}</span>
    <span class="meta">${esc([p?.name, r ? relName(r) : ''].filter(Boolean).join(' · '))}</span>
    <span class="meta">${esc(t.stage || '')} · ${chaptersOf(t.id).length} thread${chaptersOf(t.id).length === 1 ? '' : 's'}${t.last ? ` · ${esc(ago(t.last))}` : ''}</span>
    <span>${trail}${turnChip(t.turn)}</span></a>`;
}
// Partners and their threads share one "whose turn": a partner with open
// threads follows them (any reply owed means you owe), otherwise their own.
const openTales = pid => talesOf(pid).filter(t => t.stage !== 'finished' && t.stage !== 'on hiatus');
// Whichever was set most recently wins, so older entries that drifted apart line up.
const turnTime = x => x.turnAt || x.updatedAt || 0;
function turnOf(p) {
  const ts = openTales(p.id);
  if (!ts.length) return { turn: p.turn || '', last: p.last || '' };
  if (p.turn && turnTime(p) > Math.max(...ts.map(turnTime))) return { turn: p.turn, last: p.last || '' };
  const turn = ['me', 'them', 'ooc'].find(v => ts.some(t => t.turn === v)) || '';
  const last = ts.map(t => t.last || '').concat(p.last || '').sort().pop() || '';
  return { turn, last };
}
// After a thread changes, bring its partner in line; after a partner's
// turn changes, carry it to their open threads.
async function matchTurns(kind, item, prevTurn) {
  if (kind === 'tales' && item.partnerId) {
    const p = store.get('partners', item.partnerId);
    if (!p) return;
    const d = turnOf(p);
    if (d.turn !== (p.turn || '') || d.last !== (p.last || '')) await store.save('partners', { ...structuredClone(p), turn: d.turn, last: d.last, turnAt: Date.now() });
  }
  if (kind === 'partners' && (item.turn || '') !== (prevTurn || '')) {
    for (const t of openTales(item.id)) {
      if ((t.turn || '') !== (item.turn || '')) await store.save('tales', { ...structuredClone(t), turn: item.turn, last: item.last || t.last, turnAt: Date.now(), replyBy: item.turn === 'them' ? '' : t.replyBy });
    }
  }
}
// my priority first; partners I haven't ranked yet follow, longest waiting first
const turnItems = turn => {
  const pos = new Map(store.orderOf('partners').map((id, i) => [id, i]));
  return livePartners().filter(p => turnOf(p).turn === turn)
    .map(p => ({ row: partnerRow(p), last: turnOf(p).last, rank: pos.has(p.id) ? pos.get(p.id) : 1e9 }))
    .sort((a, b) => a.rank - b.rank || (a.last || '9').localeCompare(b.last || '9'));
};

let showDone = false;
const todoLink = td => {
  const [k, id] = (td.link || '').split(':');
  const x = k && id && store.get(k, id);
  return x ? `<a class="chip ghost" href="${href(k, id)}">${esc(x.name)}</a>` : '';
};
function todoRow(td) {
  const overdue = !td.done && td.due && td.due < today();
  return `<div class="todo${td.done ? ' done' : ''}${overdue ? ' overdue' : ''}">
    <button class="tick" type="button" data-act="tick" data-id="${esc(td.id)}" aria-label="${td.done ? 'Mark as not done' : 'Mark as done'}" aria-pressed="${td.done ? 'true' : 'false'}">${td.done ? '✓' : ''}</button>
    <div class="tbody"><span class="ttext">${esc(td.name)}</span>${todoLink(td)}${td.due ? `<span class="tdue">${overdue ? 'overdue · ' : 'due '}${esc(tr.niceDate(td.due))}</span>` : ''}${td.notes ? `<div class="muted tnote">${esc(td.notes)}</div>` : ''}</div>
    <button class="add" type="button" data-edit="todos" data-id="${esc(td.id)}">edit</button></div>`;
}
const todoSort = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.createdAt || 0) - (b.createdAt || 0);
// to-dos linked to these, e.g. a partner and each of their threads
function todosFor(links, preset) {
  const list = store.all('todos').filter(t => !t.done && links.includes(t.link)).sort(todoSort);
  return (list.length ? `<div class="todos">${list.map(todoRow).join('')}</div>` : '<p class="empty">nothing to do here.</p>') + newBtn('todos', '+ add a to-do', preset);
}
// ---------- reply due dates ----------
const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const cutoff = () => Number(ls.get('gl.cutoff') ?? 21); // their replies after this hour count from the next day
const dstr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return dstr(new Date(y, m - 1, d + n)); };
const PACE_LABEL = v => (PACES.find(p => p.v === String(v)) || {}).l || '';
// When is my reply due? A date I set wins; otherwise the day they replied plus my pace.
function dueOf(x, partner) {
  if (x.turn !== 'me') return null;
  if (x.replyBy) return { date: x.replyBy, manual: true };
  const pace = x.pace != null && x.pace !== '' ? x.pace : partner?.pace;
  if (pace == null || pace === '') return null;
  let base = x.last || today();
  if (x.turnAt && dstr(new Date(x.turnAt)) === base && new Date(x.turnAt).getHours() >= cutoff()) base = addDays(base, 1);
  return { date: addDays(base, Number(pace)), pace: String(pace) };
}
// everything I owe, with its due date (tales, plus partners with no open tale)
function dueItems() {
  const out = [];
  liveTales().filter(t => t.stage !== 'on hiatus').forEach(t => {
    const p = store.get('partners', t.partnerId);
    const due = dueOf(t, p);
    if (t.turn === 'me') out.push({ kind: 'tales', x: t, p, due });
  });
  livePartners().filter(p => !openTales(p.id).length).forEach(p => { const due = dueOf(p, null); if (p.turn === 'me') out.push({ kind: 'partners', x: p, p, due }); });
  return out;
}
let calMonth = null; // 'YYYY-MM'
function calendarSection() {
  const items = dueItems();
  const now = today();
  const ym = calMonth || now.slice(0, 7);
  const [Y, M] = ym.split('-').map(Number);
  const first = new Date(Y, M - 1, 1);
  const start = new Date(Y, M - 1, 1 - ((first.getDay() + 6) % 7)); // weeks start on monday
  const byDay = {};
  items.filter(i => i.due).forEach(i => { const d = i.due.date < now ? now : i.due.date; (byDay[d] = byDay[d] || []).push(i); });
  // to-dos with a due date sit on the calendar too (overdue ones on today)
  store.all('todos').filter(td => !td.done && td.due).forEach(td => { const d = td.due < now ? now : td.due; (byDay[d] = byDay[d] || []).push({ todo: td }); });
  const todoFace = td => {
    const [k, lid] = (td.link || '').split(':'), x = k && lid && store.get(k, lid);
    const tl = k === 'threads' && x ? store.get('tales', x.taleId) : k === 'tales' ? x : null;
    const p = k === 'partners' ? x : tl ? store.get('partners', tl.partnerId) : null;
    const name = p?.name || td.name.split(' ').slice(0, 2).join(' ');
    const late = td.due < now;
    return `<button type="button" class="av todo${late ? ' late' : ''}" data-edit="todos" data-id="${esc(td.id)}" aria-label="To do: ${esc(td.name)}${p ? ', ' + esc(p.name) : ''}"><span class="avname">✓ ${esc(name)}</span><span class="tip" role="tooltip"><span class="chip">${late ? 'overdue to-do · was due ' + esc(tr.niceDate(td.due)) : 'to do · due ' + (td.due === now ? 'today' : esc(tr.niceDate(td.due)))}</span>
      <span style="display:block;margin-top:8px;color:#fff">${esc(td.name)}</span>${x ? `<span style="display:block">for ${esc(x.name)}${p && p !== x ? ' · ' + esc(p.name) : ''}</span>` : ''}${td.notes ? `<span class="muted" style="display:block">${esc(td.notes)}</span>` : ''}</span></button>`;
  };
  const face = i => {
    if (i.todo) return todoFace(i.todo);
    const r = i.kind === 'tales' && store.get('relationships', i.x.relationshipId);
    const c = r && store.get('characters', r.characterId);
    const name = i.p?.name || (c ? c.name.split(' ')[0] : '?');
    const late = i.due.date < now;
    const chapters = i.kind === 'tales' ? chaptersOf(i.x.id) : [];
    const cur = chapters[chapters.length - 1];
    const tip = `<span class="tip" role="tooltip"><span class="chip">${late ? 'overdue · was due ' + esc(tr.niceDate(i.due.date)) : 'your turn · due ' + (i.due.date === now ? 'today' : esc(tr.niceDate(i.due.date)))}</span>
      <span class="t" style="font-size:20px;display:block;margin-top:8px">${esc(name)}.</span>
      ${c ? `<span style="display:block">${esc(c.name)}${r ? ' · ' + esc(relName(r)) : ''}</span>` : ''}
      ${i.kind === 'tales' ? `<span style="display:block"><b style="color:#fff">${esc(i.x.name)}</b>${cur ? `, thread ${ROMAN(chapters.length)}. ${esc(cur.name)}` : ''}</span>` : '<span style="display:block">ooc, no tale yet</span>'}
      ${i.p?.tz ? `<span style="display:block">their time: ${theirTime(i.p, true)}</span>` : ''}
      <span class="muted" style="display:block">${i.x.last ? 'they replied ' + esc(tr.niceDate(i.x.last)) + ' · ' : ''}${i.due.manual ? 'date you set' : 'pace: ' + esc(PACE_LABEL(i.due.pace))}</span></span>`;
    return `<a class="av${late ? ' late' : ''}" href="${href(i.kind, i.x.id)}" aria-label="${esc(name)}, ${esc(i.x.name)}"><span class="avname">${esc(name)}</span>${tip}</a>`;
  };
  let cells = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(d => `<div class="dow">${d}</div>`).join('');
  for (let k = 0; k < 42; k++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + k);
    if (k >= 35 && d.getMonth() !== M - 1) break;
    const ds = dstr(d);
    cells += `<div class="${d.getMonth() !== M - 1 ? 'off' : ''}${ds === now ? ' today' : ''}"><span class="dn">${d.getDate()}</span><div class="avs">${(byDay[ds] || []).map(face).join('')}</div></div>`;
  }
  const label = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const prev = dstr(new Date(Y, M - 2, 1)).slice(0, 7), next = dstr(new Date(Y, M, 1)).slice(0, 7);
  const nopace = items.filter(i => !i.due);
  return `<section class="secv"><h2 class="t">replies due.</h2><img class="vine-s" src="img/vine-branch.webp" alt=""><div class="sub">who's next, by your own pace.</div>
    <nav class="tabs center" aria-label="Month"><button class="tab" type="button" data-act="calmonth" data-m="${prev}" aria-label="Previous month">‹</button><button class="tab on" type="button" data-act="calmonth" data-m="">${esc(label)}</button><button class="tab" type="button" data-act="calmonth" data-m="${next}" aria-label="Next month">›</button></nav>
    <div class="cal">${cells}</div>
    <p class="muted" style="margin-top:10px;font-size:13px">hover a face for the tale, thread and partner; click to open it. overdue replies sit on today with a pink ring.${nopace.length ? ` ${nopace.length} repl${nopace.length === 1 ? 'y' : 'ies'} owed with no pace or date: ${nopace.map(i => link(i.kind, i.x.id, i.x.name)).join(', ')}.` : ''}</p></section>`;
}

function todoSection() {
  const open = store.all('todos').filter(t => !t.done).sort(todoSort);
  const done = store.all('todos').filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  return secv('to do.', 'everything besides replies.',
    (open.length ? `<div class="todos">${open.map(todoRow).join('')}</div>` : '<p class="empty">nothing on the list.</p>')
    + `<div class="head" style="margin-top:10px;justify-content:center">${newBtn('todos', '+ add a to-do')}${done.length ? `<button class="add" type="button" data-act="showdone">${showDone ? 'hide' : 'show'} done (${done.length})</button>` : ''}</div>`
    + (showDone && done.length ? `<div class="todos" style="margin-top:12px">${done.map(todoRow).join('')}</div><button class="add del" type="button" data-act="cleardone" style="margin-top:10px">clear done</button>` : ''));
}

function vDashboard() {
  const owe = turnItems('me'), wait = turnItems('them');
  const plotting = livePartners().filter(p => p.stage === 'plotting').length;
  const active = liveTales().filter(t => t.stage === 'active').length;
  const tallies = [[owe.length, 'i owe a reply', '#/partners?turn=me'], [wait.length, 'waiting on them', '#/partners?turn=them'], [plotting, 'partners plotting', '#/partners?stage=plotting'], [active, 'active tales', '#/tales?stage=active']];
  const muses = store.all('muses');
  const wanted = store.all('plots').filter(p => (p.status || 'wanted') === 'wanted');
  return `${plateS('where every story stands', 'the ledger.', 'vine-rose', tallies.map(([n, l, h], k) => pboxA(h, l, n, '', k === 0 && n > 0)).join(''))}
    ${calendarSection()}
    ${todoSection()}
    ${secv('your turn.', 'replies i owe.', owe.length ? `<div class="list framed" data-order="partners">${owe.map(x => x.row).join('')}</div>` : '<p class="empty">all caught up. nobody is waiting on you.</p>')}
    ${secv('waiting on them.', 'no rush, ever.', wait.length ? `<div class="list framed" data-order="partners">${wait.map(x => x.row).join('')}</div>` : '<p class="empty">nothing pending.</p>', 'heart')}
    ${secv('partners.', "who's writing with me.", `<div class="list framed" data-order="partners">${byPriority('partners', livePartners()).map(partnerRow).join('')}</div>`, 'heart')}
    <div class="row">
      ${secv('muses.', 'mine, all mine.', `<div class="grid2" style="grid-template-columns:repeat(auto-fill,minmax(140px,1fr))">${muses.map(m => `<a class="pcard" href="${href('muses', m.id)}">${pic(m.portrait, '', m.name + "'s portrait")}<span class="t" style="font-size:19px">${esc(m.name)}.</span><span class="muted">${esc(m.title || '')}</span></a>`).join('')}</div>`, 'swirl')}
      ${secv('plots wanted.', 'stories looking for a partner.', `<div class="list framed">${wanted.map(p => `<a class="item" style="grid-template-columns:minmax(0,1fr) auto" href="${href('plots', p.id)}"><span style="color:#fff">${esc(p.name)}</span><span class="meta" style="text-align:right">${esc((p.tags || [])[0] || '')}</span></a>`).join('') || '<p class="empty">none listed.</p>'}</div>`, 'lace')}
    </div>`;
}

function vMuses() {
  const muses = store.all('muses');
  const inTales = muses.filter(m => relsOfMuse(m.id).some(r => liveTales().some(t => t.relationshipId === r.id))).length;
  const voiced = muses.filter(m => m.voice && Object.values(m.voice).some(Boolean)).length;
  return `${plateS('every one of my ocs', 'muses.', 'vine-swirl', pboxA('#/muses', 'muses', muses.length) + pbox('in tales', inTales) + pbox('free', muses.length - inTales, 'not in a tale') + pbox('voice cards', voiced))}
    <section><div class="plate-acts" style="margin-top:0">
      <button class="add" type="button" data-act="sheettemplate">download blank sheet</button>
      <label class="add" style="display:inline-flex;align-items:center;cursor:pointer">import a muse sheet<input type="file" class="sheetimport" data-kind="muses" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label>
      ${newBtn('muses', '+ new muse')}</div>
    <div class="grid2" style="margin-top:18px">${muses.map(m => `<a class="card" href="${href('muses', m.id)}" style="flex-direction:row;align-items:flex-start;gap:14px">
      ${pic(m.portrait, '', m.name)}<div style="display:flex;flex-direction:column;gap:6px">
      <span class="t" style="font-size:22px">${esc(m.name)}.</span><span class="lbl">${esc(m.title || '')}</span>
      <span class="just" style="display:-webkit-box;-webkit-line-clamp:6;-webkit-box-orient:vertical;overflow:hidden">${esc(m.summary || '')}</span></div></a>`).join('')}</div>
    ${muses.length ? '' : '<p class="empty">no muses yet.</p>'}</section>
    <style>.card > img, .card > .noimg { flex: 0 0 110px; width: 110px; height: 140px; object-fit: cover; border: 5px solid var(--red); background: #1e1e1e; }</style>`;
}

// list-ish text (one item per line) shows as a list, prose as paragraphs
const listy = t => {
  const lines = String(t || '').split('\n').map(s => s.trim()).filter(Boolean);
  return lines.length > 1 && lines.every(l => l.length < 160) ? `<ul class="ul">${lines.map(l => `<li>${esc(l.replace(/^[-•*]\s*/, ''))}</li>`).join('')}</ul>` : paras(t);
};
function gallery(kind, x, i) {
  if (!(x.extras[i].images || []).length) return '';
  const imgs = (x.extras[i].images || []).map((id, j) => `<figure>${pic(id, '', x.extras[i].title || 'picture')}<button class="x" type="button" aria-label="Remove picture" data-act="unextra" data-kind="${kind}" data-id="${esc(x.id)}" data-i="${i}" data-j="${j}">×</button></figure>`).join('');
  return `<div class="mood" style="margin-top:12px">${imgs}<button class="add" type="button" data-act="extraimg" data-kind="${kind}" data-id="${esc(x.id)}" data-i="${i}">+ add pictures</button></div>`;
}
// Everything from the stats down. My muses show empty sections with an
// add button; partners' characters only show what has been filled in.
function profileView(kind, x, mine) {
  const id = x.id;
  const editOnly = (key, label) => `<button class="add" type="button" data-edit="${kind}" data-id="${esc(id)}" data-only="${key}">${esc(label)}</button>`;
  const show = has => mine || has;
  const stats = (x.stats || []).filter(s => s.k || s.v);
  const top = (x.portrait || stats.length || x.personality || x.description || mine) ? `<section id="info" class="row">
      <div class="stats">${pic(x.portrait, 'portrait', x.name + "'s portrait")}${stats.length ? `<ul>${stats.map(s => `<li><span class="chip">${esc(s.k)}:</span>${esc(s.v)}</li>`).join('')}</ul>` : ''}</div>
      <div class="just">${kind === 'characters' && x.description ? paras(x.description) : ''}${paras(x.personality) || (mine ? '<p class="empty">no personality written yet.</p>' : '')}</div>
    </section>` : '';
  const pairs = PAIRS.filter(([a, b]) => x[a] || x[b]).map(([a, b]) => `<div class="row">${[a, b].map(k => x[k] ? sec(k + '.', '', `<div class="just">${listy(x[k])}</div>`) : '<div></div>').join('')}</div>`).join('');
  // custom sections: short or list-like ones sit side by side, long ones run full width
  const blocks = (x.extras || []).map((e, i) => {
    if (!(e.title || e.text || (e.images || []).length)) return null;
    const lines = String(e.text || '').split('\n').map(s => s.trim()).filter(Boolean);
    const compact = !(e.images || []).length && (lines.length > 1 ? lines.every(l => l.length < 160) : (e.text || '').length < 320);
    return { compact, html: sec((e.title || 'untitled') + '.', '', `<div class="just">${listy(e.text)}</div>${gallery(kind, x, i)}`, 'extra-' + i) };
  }).filter(Boolean);
  let extras = '', run = [];
  const flushRun = () => { if (run.length) extras += `<div class="grid2">${run.join('')}</div>`; run = []; };
  blocks.forEach(b => { if (b.compact) run.push(b.html); else { flushRun(); extras += b.html; } });
  flushRun();
  const samples = x.samples || [];
  return `${top}
    ${show(x.bio) ? sec('biography', x.bioSubtitle || 'everyone has a story.', x.bio ? `<div class="cols just">${paras(x.bio)}</div>` : '<p class="empty">no biography yet.</p>', 'biography') : ''}
    ${extras}
    ${mine ? `<div>${editOnly('extras', (x.extras || []).length ? 'edit custom sections' : '+ add a custom section')}</div>` : ''}
    ${pairs}
    ${show((x.verses || []).length) ? sec('verses & aus.', x.versesSubtitle, (x.verses || []).length ? `<div class="grid2">${x.verses.map(v => `<div class="verse just"><span class="chip">${esc(v.name)}.</span> ${esc(v.text)}</div>`).join('')}</div>` : '<p class="empty">no verses yet.</p>', 'verses') : ''}
    <div class="row">
      ${show((x.hcs || []).some(h => h.text)) ? sec('HCs.', 'the little truths.', hcs(kind, x), 'hcs') : ''}
      ${show((x.playlists || []).length) ? sec('playlists.', 'the soundtrack.', (playlists(x.playlists) || '<p class="empty">paste a spotify or youtube link and it plays right here.</p>') + editOnly('playlists', (x.playlists || []).length ? 'edit playlists' : '+ add a playlist'), 'playlists') : ''}
    </div>
    ${show((x.moodboard || []).length) ? sec('mood board.', '', moodboard(kind, x), 'moodboard') : ''}
    ${show(samples.length) ? sec('writing samples.', 'in their voice.', (samples.length ? samples.map(s => `<div class="verse">${s.title ? `<h3 class="t">${esc(s.title)}</h3>` : ''}${s.link ? `<p><a class="keep" href="${esc(safeUrl(s.link))}" target="_blank" rel="noopener">open the document ›</a></p>` : ''}${s.text ? `<div class="keep just" style="text-transform:none">${paras(s.text)}</div>` : ''}</div>`).join('') : '<p class="empty">paste a sample here, or link the document it lives in.</p>') + editOnly('samples', samples.length ? 'edit samples' : '+ add a sample'), 'writing') : ''}
    ${mine ? '' : `<div class="head">${(x.moodboard || []).length ? '' : `<button class="add" type="button" data-act="mood" data-kind="${kind}" data-id="${esc(id)}">+ start a mood board</button>`}${(x.hcs || []).some(h => h.text) ? '' : editOnly('hcs', '+ add an HC')}${(x.playlists || []).length ? '' : editOnly('playlists', '+ add a playlist')}${editOnly('extras', '+ add a custom section')}</div>`}`;
}

const downloadBar = (kind, id) => `<div class="head noprint" style="margin-top:12px"><span class="lbl">download sheet:</span>
  <button class="add" type="button" data-act="sheetxlsx" data-kind="${kind}" data-id="${esc(id)}">excel</button>
  <button class="add" type="button" data-act="sheetdocx" data-kind="${kind}" data-id="${esc(id)}">word</button>
  <button class="add" type="button" data-act="sheetpdf" data-kind="${kind}" data-id="${esc(id)}">pdf</button></div>`;

function vSheet(kind, id, q) {
  const x = store.get(kind, id);
  if (!x || !['muses', 'characters'].includes(kind)) return notFound();
  if (q.get('print')) setTimeout(() => { window.print(); history.replaceState(null, '', `#/sheet/${kind}/${encodeURIComponent(id)}`); }, 800);
  const owner = kind === 'characters' && store.get('partners', x.partnerId);
  return `<div class="noprint head"><a class="back grow" href="${href(kind, id)}">‹ back to ${esc(x.name)}</a><button class="btn" type="button" data-act="sheetpdf" data-kind="${kind}" data-id="${esc(id)}">save as pdf</button></div>
    <section class="sheet"><h1 class="t">${esc(x.name)}.</h1><div class="sub">${esc([x.title, x.subtitle].filter(Boolean).join(' · ') || (owner ? owner.name + "'s muse." : '') || '\u00a0')}</div>
    ${kind === 'muses' && x.summary ? `<div class="just">${paras(x.summary)}</div>` : ''}</section>
    <div class="sheet">${profileView(kind, x, false)}</div>`;
}

const PROFILE_KEYS = 'name,title,subtitle,portrait,summary,description,stats,personality,' + PAIRS.flat().join(',') + ',bioSubtitle,versesSubtitle,bio,extras,verses';

function vMuse(id) {
  const m = store.get('muses', id);
  if (!m) return notFound();
  const rels = relsOfMuse(id);
  const threads = store.all('tales').filter(t => rels.some(r => r.id === t.relationshipId));
  const tabs = [['info', 'info.'], ['biography', 'biography.'], ...(m.extras || []).map((e, i) => ['extra-' + i, (e.title || 'untitled') + '.']), ['verses', 'verses.'], ['hcs', 'HCs.'], ['playlists', 'playlists.'], ['moodboard', 'mood board.'], ['writing', 'writing.'], ['relationships', 'relationships.']];
  return `<a class="back" href="#/muses">‹ all muses</a>
    <section><div class="head"><div class="grow"><h1 class="t">${esc(m.title || m.name)}</h1></div>
      <label class="add" style="display:inline-flex;align-items:center;cursor:pointer">update from a sheet<input type="file" class="sheetimport" data-kind="muses" data-into="${esc(id)}" accept=".xlsx" hidden></label>
      ${editBtn('muses', id, 'edit profile', PROFILE_KEYS.replace(',description', ''))}</div>
    <div class="sub">${esc(m.subtitle || m.name)}</div>
    ${downloadBar('muses', id)}
    <nav class="tabs" aria-label="On this page" style="margin-top:12px">${tabs.map(([a, l]) => `<a class="tab" href="#/muse/${esc(id)}/${a}">${esc(l)}</a>`).join('')}</nav></section>
    ${profileView('muses', m, true)}
    ${sec('relationships.', 'pairings and aus.', (rels.length ? rels.map(r => { const c = store.get('characters', r.characterId); const p = c && store.get('partners', c.partnerId); return `<a class="mini" href="${href('relationships', r.id)}">${pic(c?.portrait, '', c?.name || '?')}<div><span class="t">${esc(relName(r))}.</span><div>${esc([r.au, p ? p.name + "'s " + (c?.name || '') : ''].filter(Boolean).join(' · '))}</div></div></a>`; }).join('') : '<p class="empty">no pairings yet.</p>') + newBtn('relationships', '+ new relationship', { museId: id }), 'relationships')}
    ${threads.length ? sec('tales.', 'where they are right now.', `<div class="list">${threads.map(taleRow).join('')}</div>`) : ''}
    <div><button class="btn del" type="button" data-edit="muses" data-id="${esc(id)}">edit everything / delete</button></div>`;
}

function vPartners(q) {
  const stage = q.get('stage') || '', turn = q.get('turn') || '';
  let list = byPriority('partners', livePartners());
  if (stage) list = list.filter(p => p.stage === stage);
  if (turn) list = list.filter(p => turnOf(p).turn === turn);
  const tab = (label, key, val) => { const on = (key === 'stage' ? stage : turn) === val && (val || (!stage && !turn)); const qs = val ? `?${key}=${encodeURIComponent(val)}` : ''; return `<a class="tab${on ? ' on' : ''}" href="#/partners${qs}">${esc(label)}</a>`; };
  const all = livePartners(), nOwe = all.filter(p => turnOf(p).turn === 'me').length;
  return `${plateS("who's writing with me · drag ⋮⋮ to put the ones that matter most first", 'partners.', 'vine-heart',
      pboxA('#/partners', 'partners', all.length, stage || turn ? list.length + ' shown here' : '') + pboxA('#/partners?turn=me', 'i owe', nOwe, '', nOwe > 0) + pboxA('#/partners?turn=them', 'waiting', all.filter(p => turnOf(p).turn === 'them').length) + pboxA('#/partners?stage=plotting', 'plotting', all.filter(p => p.stage === 'plotting').length))}
    <section><div class="plate-acts" style="margin-top:0">
      <button class="add" type="button" data-act="partnersheet">blank partners sheet</button>
      <label class="add" style="display:inline-flex;align-items:center;cursor:pointer">import partners<input type="file" id="partnerimport" accept=".xlsx" hidden></label>
      ${newBtn('partners', '+ new partner')}</div>
    <nav class="tabs center" aria-label="Filter partners" style="margin-bottom:14px">${tab('all', 'stage', '')}${PARTNER_STAGES.filter(s => s !== 'ended').map(s => tab(s, 'stage', s)).join('')}${tab('i owe', 'turn', 'me')}${tab('waiting', 'turn', 'them')}<a class="tab" href="#/archive">ended ›</a></nav>
    <div class="list framed" data-order="partners">${list.map(partnerRow).join('') || '<p class="empty">nobody here.</p>'}</div></section>`;
}

function quick(kind, x) {
  return `<button class="btn" type="button" data-act="replied" data-kind="${kind}" data-id="${esc(x.id)}">i replied</button>
    <button class="btn" type="button" data-act="theyreplied" data-kind="${kind}" data-id="${esc(x.id)}">they replied</button>`;
}

function aboutThem(p) {
  const facts = (p.aboutFacts || []).filter(f => f.v);
  const body = facts.length || p.about
    ? `<div class="row" style="gap:20px">${facts.length ? `<ul class="facts" style="list-style:none;margin:0;padding:0;flex:1 1 260px">${facts.map(f => `<li><span class="chip">${esc(f.k)}:</span> ${esc(f.v)}</li>`).join('')}</ul>` : ''}${p.about ? `<div class="just" style="flex:2 1 320px">${listy(p.about)}</div>` : ''}</div>`
    : '<p class="empty">nothing noted yet: their job, age, pets, timezone, anything you learn about them.</p>';
  return sec('about them.', 'who they are, offline.', body + `<button class="add" type="button" data-edit="partners" data-id="${esc(p.id)}" data-only="aboutFacts,about" style="margin-top:12px">${facts.length || p.about ? 'edit about them' : '+ add about them'}</button>`);
}

// their blog, from a handle like "skeleton-rps", "@skeleton-rps" or a full link
const tumblrUrl = h => /^https?:\/\//.test(h) ? h : `https://${String(h).replace(/^@/, '').replace(/\.tumblr\.com.*$/, '').trim()}.tumblr.com`;

// ---------- the plate: the framed top of a tale or partner page, under a rose garland ----------
function plate(label, title, vine, boxes, slim = false) {
  return `<section class="plate${slim ? ' slim' : ''}"><img class="garland" src="img/garland.webp" alt="">
    <div class="plate-in"><div class="plate-lbl">${label}</div><h1 class="t plate-t">${title}</h1>
    <img class="vine" src="img/${vine}.webp" alt=""><div class="plate-boxes">${boxes}</div></div></section>`;
}
const plateS = (label, title, vine, boxes) => plate(label, title, vine, boxes, true);
const pboxA = (url, label, val, sub = '', hot = false) => `<a class="pbox${hot ? ' hot' : ''}" href="${url}"><span class="lbl">${label}</span><div class="v">${val}</div>${sub ? `<div class="muted">${sub}</div>` : ''}</a>`;
const pbox = (label, val, sub = '', hot = false) => `<div class="pbox${hot ? ' hot' : ''}"><span class="lbl">${label}</span><div class="v">${val}</div>${sub ? `<div class="muted">${sub}</div>` : ''}</div>`;
const turnBox = (x, partner, extra = '') => {
  const tn = x.turn || '', due = tn === 'me' ? dueOf(x, partner) : null;
  const sub = tn === 'me' ? (due ? 'due ' + esc(tr.niceDate(due.date)) : '') : x.last ? 'last reply ' + esc(ago(x.last)) : '';
  return pbox('turn', esc(TURNS[tn]), [sub, extra].filter(Boolean).join(' · '), tn === 'me');
};

function vPartner(id) {
  const p = store.get('partners', id);
  if (!p) return notFound();
  const chars = charsOf(id), threads = talesOf(id);
  const plots = store.all('plots').filter(pl => partnersOfPlot(pl).some(x => x.id === id));
  const live = threads.filter(t => t.stage !== 'finished'), done = threads.filter(t => t.stage === 'finished');
  const pt = turnOf(p);
  const handles = [p.tumblr ? `<a class="keep" href="${esc(tumblrUrl(p.tumblr))}" target="_blank" rel="noopener">${esc(p.tumblr)}</a> <span class="muted">tumblr</span>` : '', p.discord ? `<span class="keep">${esc(p.discord)}</span> <span class="muted">discord</span> <button class="add mini-btn" type="button" data-act="copy" data-text="${esc(p.discord)}">copy</button>` : ''].filter(Boolean).join('<br>') || '<span class="muted">not set</span>';
  const owe = openTales(id).filter(t => t.turn === 'me').length;
  const at = PARTNER_STAGES.indexOf(p.stage);
  return `<a class="back" href="${isEnded(p) ? '#/archive' : '#/partners'}">‹ ${isEnded(p) ? 'archive' : 'all partners'}</a>
    ${plate([p.platform ? 'writing on ' + esc(p.platform) : 'a writing partner', p.tz ? 'their time ' + theirTime(p, true) : '', p.flag ? '<span class="chip warn">unsure fit</span>' : ''].filter(Boolean).join(' · '), esc(p.name) + '.', 'vine-heart',
      pbox('handles', handles) + pbox('stage', esc(p.stage || 'not set')) + pbox('pace', esc(p.pace != null && p.pace !== '' ? PACE_LABEL(p.pace) : 'not set')) + turnBox({ ...p, turn: pt.turn, last: pt.last }, null, owe ? `${owe} tale${owe === 1 ? '' : 's'} waiting on me` : ''))}
    <div class="plate-acts">${quick('partners', p)}${editBtn('partners', id)}<a class="btn" href="#/create/${esc(id)}">✦ create a character</a></div>
    ${openTales(id).length ? '' : replyByBar('partners', p, null)}
    ${sec('where we are.', 'tap a stage to move them along.', `<ol class="steps" aria-label="Partner stage">${PARTNER_STAGES.map((st, k) => `<li class="${k === at ? 'now' : k < at ? 'done' : ''}"${k === at ? ' aria-current="step"' : ''}><button type="button" data-act="setstage" data-id="${esc(id)}" data-stage="${esc(st)}">${esc(st)}</button></li>`).join('')}</ol>${at === PARTNER_STAGES.length - 1 ? '<p class="muted" style="margin-top:10px">ended partners live in the archive.</p>' : ''}`)}
    <div class="row">
      ${sec('their muses.', 'who they write.', chars.map(c => `<a class="mini" href="${href('characters', c.id)}">${pic(c.portrait, '', c.name)}<div><span class="t">${esc(c.name)}.</span><div>${esc((c.description || '').slice(0, 90))}${(c.description || '').length > 90 ? '…' : ''}</div><div class="muted">${esc(relsOfChar(c.id).map(relName).join(', '))}</div></div></a>`).join('') + `<div class="head">${newBtn('characters', '+ add a muse of theirs', { partnerId: id })}<label class="add" style="display:inline-flex;align-items:center;cursor:pointer">import their character sheet<input type="file" class="sheetimport" data-kind="characters" data-partner="${esc(id)}" accept=".xlsx" hidden></label><button class="add" type="button" data-act="sheettemplate">blank sheet</button></div>`)}
      ${sec('tales.', "what we're writing.", (live.length ? `<div class="list" data-order="tales">${live.map(taleRow).join('')}</div>` : `<p class="empty">${done.length ? 'nothing open right now.' : 'no tales yet.'}</p>`) + (done.length ? `<details class="arch"><summary>finished tales (${done.length})</summary><div class="list">${done.map(taleRow).join('')}</div></details>` : '') + newBtn('tales', '+ start a tale', { partnerId: id, platform: p.platform || '' }))}
    </div>
    ${plots.length ? sec('plots.', 'stories we share.', `<div class="tags">${plots.map(pl => `<a class="chip ghost" href="${href('plots', pl.id)}">${esc(pl.name)}</a>`).join('')}</div>`) : ''}
    ${aboutThem(p)}
    <div class="row">
      ${sec('their preferences.', 'likes, limits, length.', (p.prefs ? `<div class="just">${paras(p.prefs)}</div>` : '<p class="empty">nothing noted yet.</p>') + `<button class="add" type="button" data-edit="partners" data-id="${esc(id)}" data-only="prefs">${p.prefs ? 'edit' : '+ add preferences'}</button>`)}
      ${sec("things we've discussed.", 'ooc notes.', (p.notes ? `<div class="just">${paras(p.notes)}</div>` : '<p class="empty">nothing noted yet.</p>') + `<button class="add" type="button" data-edit="partners" data-id="${esc(id)}" data-only="notes">${p.notes ? 'edit' : '+ add a note'}</button>`)}
    </div>
    ${sec('to do.', 'for ' + p.name + '.', todosFor(['partners:' + id, ...threads.map(t => 'tales:' + t.id)], { link: 'partners:' + id }))}`;
}

function vCharacter(id) {
  const c = store.get('characters', id);
  if (!c) return notFound();
  const p = store.get('partners', c.partnerId);
  const rels = relsOfChar(id);
  const threads = store.all('tales').filter(t => rels.some(r => r.id === t.relationshipId));
  return `<a class="back" href="${p ? href('partners', p.id) : '#/partners'}">‹ ${p ? esc(p.name) : 'partners'}</a>
    <section><div class="head"><div class="grow"><h1 class="t">${esc(c.title || c.name)}${c.title ? '' : '.'}</h1></div>
      <label class="add" style="display:inline-flex;align-items:center;cursor:pointer">update from a sheet<input type="file" class="sheetimport" data-kind="characters" data-partner="${esc(c.partnerId || '')}" data-into="${esc(id)}" accept=".xlsx" hidden></label>
      ${editBtn('characters', id, 'edit profile')}</div>
    <div class="sub">${esc(c.subtitle || (c.title ? c.name : '') || (p ? p.name + "'s muse." : "a partner's muse."))}</div>
    ${c.title || c.subtitle ? `<p class="muted">${esc(c.name)}${p ? ` · ${esc(p.name)}'s muse` : ''}</p>` : ''}${downloadBar('characters', id)}</section>
    ${profileView('characters', c, false)}
    ${c.notes ? sec('my notes.', '', `<div class="just">${paras(c.notes)}</div>`) : ''}
    ${sec('paired with.', 'my muses opposite them.', rels.map(r => { const m = store.get('muses', r.museId); return `<a class="mini" href="${href('relationships', r.id)}">${pic(m?.portrait, '', m?.name || '?')}<div><span class="t">${esc(relName(r))}.</span><div>${esc(r.au || '')}</div></div></a>`; }).join('') + newBtn('relationships', '+ pair with one of my muses', { characterId: id }))}
    ${sec('tales.', 'where they are.', threads.length ? `<div class="list">${threads.map(taleRow).join('')}</div>` : '<p class="empty">no tales yet.</p>')}`;
}

function vRelationship(id) {
  const r = store.get('relationships', id);
  if (!r) return notFound();
  const m = store.get('muses', r.museId), c = store.get('characters', r.characterId);
  const p = c && store.get('partners', c.partnerId);
  const threads = talesOfRel(id);
  return `<a class="back" href="${m ? href('muses', m.id) + '/relationships' : '#/muses'}">‹ back to ${esc(m?.name.split(' ')[0] || 'muses')}</a>
    <section class="pair">
      <a href="${m ? href('muses', m.id) : '#/muses'}">${pic(m?.portrait, '', m?.name || 'my muse')}<span class="t" style="font-size:24px">${esc(m?.name.split(' ')[0] || '?')}.</span><span class="chip">my muse</span></a>
      <div class="amp" aria-hidden="true">×</div>
      <a href="${c ? href('characters', c.id) : '#/partners'}">${pic(c?.portrait, '', c?.name || 'their muse')}<span class="t" style="font-size:24px">${esc(c?.name.split(' ')[0] || '?')}.</span><span class="chip">${p ? esc(p.name) + "'s muse" : 'their muse'}</span></a>
    </section>
    <section><div class="head"><div class="grow"></div>${editBtn('relationships', id)}</div><div class="sub">${esc(r.au || 'their story.')}</div>
    <div class="row"><div class="just" style="flex:2 1 380px">${paras(r.description) || '<p class="empty">no description yet.</p>'}</div>
    <div class="facts">
      <div><span class="chip">plot:</span> ${r.plotId ? link('plots', r.plotId, store.get('plots', r.plotId)?.name || '') : '<span class="muted">none</span>'}</div>
      <div><span class="chip">with:</span> ${p ? link('partners', p.id, p.name) : '<span class="muted">nobody</span>'}</div>
      <div><span class="chip">dynamic:</span> ${esc(r.dynamic || '')}</div>
      <div><span class="chip">tales:</span> ${threads.map(t => link('tales', t.id, t.name)).join(', ') || '<span class="muted">none</span>'}</div>
    </div></div></section>
    ${sec('their playlist.', 'songs for the two of them.', (playlists(r.playlists) || '<p class="empty">a spotify or youtube player shows here once a link is added.</p>') + `<button class="add" type="button" data-edit="relationships" data-id="${esc(id)}" data-only="playlists">${(r.playlists || []).length ? 'edit playlists' : '+ add a playlist link'}</button>`)}
    ${sec('their mood board.', '', moodboard('relationships', r))}
    ${sec('their HCs.', 'just between them.', hcs('relationships', r))}
    ${sec('tales.', 'their stories.', (threads.length ? `<div class="list">${threads.map(taleRow).join('')}</div>` : '<p class="empty">no tales yet.</p>') + newBtn('tales', '+ start a tale for them', { relationshipId: id, partnerId: p?.id || '', plotId: r.plotId || '' }))}`;
}

function vPlots(q) {
  const status = q.get('status') || '';
  const list = store.all('plots').filter(p => !status || (p.status || 'wanted') === status);
  const all = store.all('plots'), st = v => all.filter(p => (p.status || 'wanted') === v).length;
  return `${plateS("the stories, and who's telling them with me", 'plots.', 'vine-lace',
      pboxA('#/plots', 'plots', all.length) + pboxA('#/plots?status=wanted', 'wanted', st('wanted')) + pboxA('#/plots?status=' + encodeURIComponent('in progress'), 'in progress', st('in progress')) + pbox('tropes', new Set(all.flatMap(p => p.tags || [])).size))}
    <section><div class="plate-acts" style="margin-top:0">${newBtn('plots', '+ new plot')}</div>
    <nav class="tabs center" aria-label="Filter plots" style="margin-bottom:16px"><a class="tab${!status ? ' on' : ''}" href="#/plots">all</a>${PLOT_STATUS.map(s => `<a class="tab${status === s ? ' on' : ''}" href="#/plots?status=${encodeURIComponent(s)}">${s}</a>`).join('')}</nav>
    <div class="grid2">${list.map(p => { const ps = partnersOfPlot(p); return `<article class="card">
      <a href="${href('plots', p.id)}"><h2 class="t">${esc(p.name)}</h2></a>
      <div class="tags">${(p.tags || []).map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>
      <div class="just" style="display:-webkit-box;-webkit-line-clamp:7;-webkit-box-orient:vertical;overflow:hidden">${esc(p.text || '')}</div>
      <div style="border-top:1px solid var(--red);padding-top:10px;margin-top:auto"><span class="lbl">doing this with: </span>${ps.length ? ps.map(x => link('partners', x.id, x.name)).join(', ') : '<span class="muted">no one yet</span>'}</div>
    </article>`; }).join('') || '<p class="empty">no plots here.</p>'}</div></section>`;
}

function vPlot(id) {
  const p = store.get('plots', id);
  if (!p) return notFound();
  const ps = partnersOfPlot(p);
  const threads = store.all('tales').filter(t => t.plotId === id);
  const rels = store.all('relationships').filter(r => r.plotId === id);
  return `<a class="back" href="#/plots">‹ all plots</a>
    <section><div class="head"><div class="grow"><h1 class="t">${esc(p.name)}</h1></div>${editBtn('plots', id)}</div><div class="sub">${esc(p.status || 'wanted')}.</div>
    <div class="tags" style="margin-bottom:14px">${(p.tags || []).map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>
    <div class="just" style="max-width:760px">${paras(p.text)}</div></section>
    <div class="row">
      ${sec('doing this with.', 'partners.', ps.length ? `<div class="list">${ps.map(partnerRow).join('')}</div>` : '<p class="empty">no one yet.</p>')}
      ${sec('pairings.', 'who lives in it.', rels.length ? rels.map(r => `<p>${link('relationships', r.id, relName(r) + (r.au ? ' · ' + r.au : ''))}</p>`).join('') : '<p class="empty">none yet.</p>')}
    </div>
    ${sec('tales.', 'where it is being written.', (threads.length ? `<div class="list">${threads.map(taleRow).join('')}</div>` : '<p class="empty">no tales yet.</p>') + newBtn('tales', '+ start a tale with this plot', { plotId: id }))}`;
}

function vTales(q) {
  const stage = q.get('stage') || '', turn = q.get('turn') || '';
  let list = byPriority('tales', liveTales());
  if (stage) list = list.filter(t => t.stage === stage);
  if (turn) list = list.filter(t => t.turn === turn);
  const extra = turn ? byPriority('partners', livePartners()).filter(p => turnOf(p).turn === turn && !openTales(p.id).length) : [];
  const tab = (label, k, v) => { const on = v ? (k === 'stage' ? stage : turn) === v : !stage && !turn; return `<a class="tab${on ? ' on' : ''}" href="#/tales${v ? `?${k}=${encodeURIComponent(v)}` : ''}">${esc(label)}</a>`; };
  const all = liveTales(), nOwe = all.filter(t => t.turn === 'me').length;
  return `${plateS('every story, thread by thread · drag ⋮⋮ to put the ones that matter most first', 'tales.', 'vine-branch',
      pboxA('#/tales', 'tales', all.length, stage || turn ? list.length + ' shown here' : '') + pboxA('#/tales?turn=me', 'i owe', nOwe, '', nOwe > 0) + pboxA('#/tales?turn=them', 'waiting', all.filter(t => t.turn === 'them').length) + pbox('threads', all.reduce((n, t) => n + chaptersOf(t.id).length, 0), 'written so far'))}
    <section><div class="plate-acts" style="margin-top:0">${newBtn('tales', '+ new tale')}</div>
    <nav class="tabs center" aria-label="Filter tales" style="margin-bottom:14px">${tab('all', '', '')}${tab('i owe', 'turn', 'me')}${tab('waiting', 'turn', 'them')}${TALE_STAGES.filter(s => s !== 'finished').map(s => tab(s, 'stage', s)).join('')}<a class="tab" href="#/archive">finished ›</a></nav>
    ${list.length ? `<div class="list framed" data-order="tales">${list.map(t => taleRow(t, true)).join('')}</div>` : (extra.length ? '' : '<p class="empty">no tales here.</p>')}</section>
    ${extra.length ? secv('partners.', 'no tale yet, listed by their ooc turn.', `<div class="list framed" data-order="partners">${extra.map(partnerRow).join('')}</div>`) : ''}`;
}

const ROMAN = n => { const r = [['m', 1000], ['cm', 900], ['d', 500], ['cd', 400], ['c', 100], ['xc', 90], ['l', 50], ['xl', 40], ['x', 10], ['ix', 9], ['v', 5], ['iv', 4], ['i', 1]]; let s = ''; r.forEach(([k, v]) => { while (n >= v) { s += k; n -= v; } }); return s; };
const span = c => { const d = (c.posts || []).map(p => p.date).filter(Boolean).sort(); return d.length ? `${tr.niceDate(d[0])} – ${d.length > 1 ? tr.niceDate(d[d.length - 1]) : ''}` : ''; };

function replyByBar(kind, x, partner) {
  const due = dueOf(x, partner);
  const pace = x.pace != null && x.pace !== '' ? PACE_LABEL(x.pace) : partner?.pace != null && partner.pace !== '' ? PACE_LABEL(partner.pace) + (kind === 'tales' ? ` (${partner.name}'s pace)` : '') : 'no set pace';
  return `<div class="head" style="margin-top:14px"><span class="lbl">${x.turn === 'me' ? (due ? 'reply due ' + esc(tr.niceDate(due.date)) + (due.manual ? ' (date you set)' : '') : 'reply due: no pace or date') : 'pace: ' + esc(pace)}${x.turn === 'me' && due && !due.manual ? ' · pace: ' + esc(pace) : ''}</span>
    <span class="grow"></span><label class="lbl" for="replyby-${esc(x.id)}">reply by</label><input id="replyby-${esc(x.id)}" type="date" class="datein replyby" data-kind="${kind}" data-id="${esc(x.id)}" value="${esc(x.replyBy || '')}">
    ${x.replyBy ? `<button class="add" type="button" data-act="clearreplyby" data-kind="${kind}" data-id="${esc(x.id)}">clear date</button>` : ''}</div>`;
}

function vTale(id) {
  const t = store.get('tales', id);
  if (!t) return notFound();
  const p = store.get('partners', t.partnerId), r = store.get('relationships', t.relationshipId), pl = store.get('plots', t.plotId);
  const chapters = chaptersOf(id);
  const nodes = chapters.map((c, k) => `<a class="node${k === chapters.length - 1 ? ' now' : ''}" href="${href('threads', c.id)}"><span class="dot">${ROMAN(k + 1)}</span><span class="nm">${esc(c.name.replace(/\.$/, ''))}</span></a>`).join('')
    + `<button class="node add-node" type="button" data-new="threads" data-preset='${esc(JSON.stringify({ taleId: id }))}'><span class="dot">+</span><span class="nm">next thread</span></button>`;
  const done = t.stage === 'finished';
  return `<a class="back" href="#/tales">‹ all tales</a>
    ${plate([p ? 'a tale with ' + esc(p.name) : 'a tale', t.platform ? 'on ' + esc(t.platform) : '', done ? 'finished' : ''].filter(Boolean).join(' · '), esc(t.name) + '.', 'vine-rose',
      pbox('with', p ? link('partners', p.id, p.name) : '<span class="muted">not set</span>') + pbox('pairing', r ? link('relationships', r.id, relName(r)) : '<span class="muted">not set</span>') + pbox('plot', pl ? link('plots', pl.id, pl.name) : '<span class="muted">not set</span>') + turnBox(t, p))}
    <nav class="tline" aria-label="Threads in this tale">${nodes}</nav>
    <div class="plate-acts"><a class="btn solid" href="#/desk/${encodeURIComponent(id)}">✎ writing desk</a>${quick('tales', t)}${editBtn('tales', id, 'edit tale')}<button class="btn" type="button" data-act="finishtale" data-id="${esc(id)}">${done ? 'reopen tale' : 'finish tale'}</button><button class="btn${t.spicy ? ' solid' : ''}" type="button" data-act="spicy" data-id="${esc(id)}" aria-pressed="${t.spicy ? 'true' : 'false'}" title="spicy tales use your openrouter model instead of claude">🌶 ${t.spicy ? 'spicy' : 'mark spicy'}</button></div>
    ${t.link ? `<p style="text-align:center;margin-top:12px"><a class="keep" href="${esc(safeUrl(t.link))}" target="_blank" rel="noopener">open where it lives ›</a></p>` : ''}
    ${replyByBar('tales', t, p)}
    <section><div class="head"><div class="grow"><h2 class="t">threads.</h2></div><button class="btn solid" type="button" data-new="threads" data-preset='${esc(JSON.stringify({ taleId: id }))}'>+ new thread</button></div><div class="sub">chapter by chapter.</div>
      ${chapters.length ? `<ol class="chapters" reversed>${chapters.map((c, i) => `<li><a class="ch" href="${href('threads', c.id)}"><span class="num">${ROMAN(i + 1)}.</span><span><span class="t" style="font-size:22px;display:block">${esc(c.name)}.</span>${c.description ? `<span style="display:block">${esc(c.description)}</span>` : ''}</span><span class="muted" style="text-align:right;font-size:13px">${(c.posts || []).length} post${(c.posts || []).length === 1 ? '' : 's'}<br>${esc(span(c))}</span></a></li>`).reverse().join('')}</ol>
      <div class="head" style="margin-top:12px"><span class="lbl">download the whole tale:</span><button class="add" type="button" data-act="taledocx" data-id="${esc(id)}">word</button><button class="add" type="button" data-act="talepdf" data-id="${esc(id)}">pdf</button></div>` : '<p class="empty">no threads yet. each scene, from start to end, is a thread.</p>'}
    </section>
    ${canonBook(t)}
    <div class="row">
      ${sec('the tale.', "what it's about.", (paras(t.description) || '<p class="empty">no description yet.</p>') + `<button class="add" type="button" data-edit="tales" data-id="${esc(id)}" data-only="description">edit description</button>`)}
      ${sec('so far.', "what's happened.", (paras(t.sofar) || '<p class="empty">nothing yet. a running summary of the whole tale, across every thread.</p>') + `<button class="add" type="button" data-edit="tales" data-id="${esc(id)}" data-only="sofar">${t.sofar ? 'edit summary' : '+ add to the story so far'}</button>`)}
    </div>
    ${sec('to do.', 'for this tale.', todosFor(['tales:' + id], { link: 'tales:' + id }))}`;
}

// a thread: one scene of a tale, with its posts
function vChapter(id) {
  const c = store.get('threads', id);
  if (!c) return notFound();
  const t = store.get('tales', c.taleId);
  const list = t ? chaptersOf(t.id) : [c];
  const i = list.findIndex(x => x.id === id);
  const prev = list[i - 1], next = list[i + 1];
  return `<a class="back" href="${t ? href('tales', t.id) : '#/tales'}">‹ ${esc(t ? t.name : 'all tales')}</a>
    <section>${t ? `<span class="chip">thread ${ROMAN(i + 1)}. of ${esc(t.name)}</span>` : ''}
    <div class="head" style="margin-top:10px"><div class="grow"><h1 class="t">${esc(c.name)}.</h1></div>${t ? `<a class="btn solid" href="#/desk/${encodeURIComponent(t.id)}/${encodeURIComponent(id)}">✎ writing desk</a>` : ''}${editBtn('threads', id, 'edit thread')}${c.closed ? `<button class="btn" type="button" data-act="reopenthread" data-id="${esc(id)}">reopen thread</button>` : `<button class="btn" type="button" data-act="closethread" data-id="${esc(id)}">close thread</button>`}</div>
    <div class="sub">${t ? esc(t.name) + '.' : 'a thread.'}${c.closed ? ' closed ' + esc(tr.niceDate(new Date(c.closed).toISOString().slice(0, 10))) + '.' : ''}</div>
    ${c.description ? `<div class="just" style="max-width:760px">${paras(c.description)}</div>` : ''}
    ${pendingJobs().some(j => j.kind === 'summary' && j.threadId === id) ? `<div class="waiting"><span class="lbl">✦ waiting for claude</span><p>claude is writing what happens in this thread. in a claude chat, say <q>${ASK}</q>.</p><div class="head"><button class="add" type="button" data-act="copy" data-text="${ASK}">copy that</button><a class="add" href="https://claude.ai/new" target="_blank" rel="noopener">open claude ›</a><span class="grow"></span><button class="add" type="button" data-act="summarycancel" data-id="${esc(id)}">cancel</button></div></div>` : ''}
    ${c.descSuggestion ? `<div class="waiting"><span class="lbl">✦ claude's description</span><div class="just">${paras(c.descSuggestion)}</div><div class="head"><button class="btn solid" type="button" data-act="summaryuse" data-id="${esc(id)}">use this instead</button><button class="btn" type="button" data-act="summaryskip" data-id="${esc(id)}">keep mine</button></div></div>` : ''}
    ${c.link ? `<p><a class="keep" href="${esc(safeUrl(c.link))}" target="_blank" rel="noopener">open the thread ›</a></p>` : ''}
    <div class="head" style="justify-content:space-between">${prev ? `<a class="back" href="${href('threads', prev.id)}">‹ ${ROMAN(i)}. ${esc(prev.name)}</a>` : '<span class="muted">first thread</span>'}${next ? `<a class="back" href="${href('threads', next.id)}">${ROMAN(i + 2)}. ${esc(next.name)} ›</a>` : `<button class="add" type="button" data-new="threads" data-preset='${esc(JSON.stringify({ taleId: c.taleId }))}'>+ next thread</button>`}</div></section>
    ${sec('the posts.', 'word for word.', postsHtml(c))}`;
}

function postsHtml(t) {
  const posts = t.posts || [];
  const sp = tr.speakers(t);
  const tools = `<div class="head" style="margin-bottom:14px">
    <button class="btn solid" type="button" data-act="addpost" data-id="${esc(t.id)}">+ add a post</button>
    ${posts.length ? `<a class="btn" href="#/read/${encodeURIComponent(t.id)}">read it all</a>
    <button class="btn" type="button" data-act="docx" data-id="${esc(t.id)}">download word</button>
    <button class="btn" type="button" data-act="pdf" data-id="${esc(t.id)}">download pdf</button>` : ''}</div>`;
  if (!posts.length) return tools + '<p class="empty">no posts yet. paste each reply in, yours and theirs, and the whole thread lives here.</p>';
  return tools + `<ol class="timeline">${posts.map((p, i) => `<li><details class="post">
    <summary><span class="pdate">${esc(tr.niceDate(p.date))}</span><span class="chip${p.who === 'them' ? ' ghost' : ''}">${esc(p.who === 'them' ? sp.them : sp.me)}</span><span class="prev">${esc(tr.preview(p.text))}</span></summary>
    <div class="ptext">${tr.toHtml(p.text)}</div>
    <div class="head ptools">
      <button class="add" type="button" data-act="editpost" data-id="${esc(t.id)}" data-pid="${esc(p.id)}">edit</button>
      ${i > 0 ? `<button class="add" type="button" data-act="postup" data-id="${esc(t.id)}" data-pid="${esc(p.id)}" aria-label="Move this post earlier">↑ earlier</button>` : ''}
      ${i < posts.length - 1 ? `<button class="add" type="button" data-act="postdown" data-id="${esc(t.id)}" data-pid="${esc(p.id)}" aria-label="Move this post later">↓ later</button>` : ''}
      <span class="grow"></span>
      <button class="add del" type="button" data-act="delpost" data-id="${esc(t.id)}" data-pid="${esc(p.id)}">delete</button>
    </div></details></li>`).join('')}</ol>`;
}

let editingPost = null;
function openPost(tid, pid) {
  const t = store.get('threads', tid);
  const sp = tr.speakers(t);
  const posts = t.posts || [];
  const existing = pid ? posts.find(p => p.id === pid) : null;
  const last = posts[posts.length - 1];
  const p = existing ? { ...existing } : { id: store.uid('post'), who: last ? (last.who === 'me' ? 'them' : 'me') : 'me', date: today(), text: '' };
  editingPost = { tid, p, isNew: !existing };
  const dlg = $('#ed');
  dlg.innerHTML = `<form class="ed" id="postform" novalidate>
    <h2 class="t">${existing ? 'edit post' : 'add a post'} <span style="font-size:.7em">· ${esc(t.name)}</span></h2>
    <div class="two">
      <label><span>who wrote it</span><select data-k="who"><option value="me"${p.who === 'me' ? ' selected' : ''}>${esc(sp.me)} (me)</option><option value="them"${p.who === 'them' ? ' selected' : ''}>${esc(sp.them)}${sp.themWriter ? ` (${esc(sp.themWriter)})` : ''}</option></select></label>
      <label><span>date</span><input type="date" data-k="date" value="${esc(p.date)}"></label>
    </div>
    <label><span>the post (paste it as it is; *italics* and **bold** show as formatting)</span><textarea data-k="text" class="big" style="min-height:340px">${esc(p.text)}</textarea></label>
    ${existing ? '' : '<label class="check"><input type="checkbox" data-k="turn" checked><span>update whose turn it is</span></label>'}
    <div class="foot"><div></div><div><button type="button" class="btn" data-act="cancel">cancel</button><button type="submit" class="btn solid">save</button></div></div>
  </form>`;
  dlg.showModal();
  dlg.querySelector('textarea').focus();
}

document.addEventListener('submit', async e => {
  if (e.target.id !== 'postform') return;
  e.preventDefault();
  const f = e.target;
  const { tid, p, isNew } = editingPost;
  p.who = f.querySelector('[data-k=who]').value;
  p.date = f.querySelector('[data-k=date]').value || today();
  p.text = f.querySelector('[data-k=text]').value.replace(/\s+$/, '');
  if (!p.text.trim()) { toast('paste the post first'); return; }
  const c = structuredClone(store.get('threads', tid));
  c.posts = c.posts || [];
  const i = c.posts.findIndex(x => x.id === p.id);
  if (i < 0) c.posts.push(p); else c.posts[i] = p;
  $('#ed').close();
  editingPost = null;
  await store.save('threads', c);
  const tale = store.get('tales', c.taleId);
  if (tale && isNew && f.querySelector('[data-k=turn]')?.checked) {
    const t = structuredClone(tale);
    t.turn = p.who === 'me' ? 'them' : 'me';
    t.turnAt = Date.now();
    if (t.turn === 'them') t.replyBy = '';
    if (!t.last || p.date >= t.last) t.last = p.date;
    await store.save('tales', t);
    await matchTurns('tales', t);
  }
  if (tale && isNew) queueCanon(store.get('tales', tale.id), c, p.text);
  toast('post saved');
});

function vRead(id, q) {
  const c = store.get('threads', id);
  if (!c) return notFound();
  if (q.get('print')) setTimeout(() => { window.print(); history.replaceState(null, '', `#/read/${encodeURIComponent(id)}`); }, 700);
  return tr.readView(c);
}
function vReadTale(id, q) {
  const t = store.get('tales', id);
  if (!t) return notFound();
  if (q.get('print')) setTimeout(() => { window.print(); history.replaceState(null, '', `#/readtale/${encodeURIComponent(id)}`); }, 700);
  return tr.readTaleView(t, chaptersOf(id));
}

function vSettings() {
  const on = sync.isOn();
  return `<section><h1 class="t">settings.</h1><div class="sub">keeping it all safe.</div></section>
    ${sec('google drive sync.', 'the same ledger on every device.', `
      <p class="just" style="max-width:720px">ghostlight saves in this browser as you go. switch on drive sync to keep your phone, tablet and laptop in step: everything is copied into a hidden app folder in your google drive, and the newest copy wins.</p>
      <form id="syncform" class="ed" style="padding:0;max-width:720px">
        <label><span>google client id</span><input type="text" id="clientid" value="${esc(sync.clientId())}" placeholder="something.apps.googleusercontent.com" autocomplete="off"></label>
        <div class="head"><button class="btn solid" type="submit">${on ? 'reconnect drive' : 'connect google drive'}</button>${on ? '<button class="btn" type="button" data-act="syncnow">sync now</button><button class="btn" type="button" data-act="disconnect">turn off sync</button>' : ''}<span class="muted" id="syncstate"></span></div>
      </form>
      <p class="muted" style="margin-top:12px">the client id comes from google cloud. the steps are in the readme of the ghostlight repo.</p>`)}
    ${sec('replies.', 'how due dates work.', `
      <p class="just" style="max-width:720px">a reply is due the day they replied plus your pace (set on each partner, or on a tale). if they reply late at night, it counts from the next day. a date you set with "reply by" always wins, and clears when you reply.</p>
      <label class="lbl" for="cutoff">late night starts at</label>
      <select id="cutoff" class="datein" style="margin-left:8px">${[18, 19, 20, 21, 22, 23, 24].map(h => `<option value="${h}"${cutoff() === h ? ' selected' : ''}>${h === 24 ? 'never (always count the same day)' : h + ':00'}</option>`).join('')}</select>`)}
    ${sec('spicy tales.', 'openrouter for tales marked 🌶.', `
      <p class="just" style="max-width:720px">tales you mark 🌶 spicy send their outlines, checks, canon and thread descriptions to this model through your openrouter key instead of claude, with instructions to keep it explicit and follow the same outline style. everything else still goes to claude. the key stays on this device.</p>
      <div class="two" style="max-width:720px"><label><span class="lbl">openrouter api key</span><input id="orkey" type="password" autocomplete="off" value="${esc(orCfg()?.key || '')}"></label>
      <label><span class="lbl">model</span><input id="ormodel" list="ormodels" value="${esc(orCfg()?.model || '')}" placeholder="pick below or search all models"><datalist id="ormodels"></datalist></label></div>
      <div class="lbl" style="margin-top:10px">most used</div><div class="tabs" id="orfaves"><span class="muted">loading the model list…</span></div>
      <div class="head" style="margin-top:10px"><button class="btn solid" type="button" data-act="orsave">save</button><button class="btn" type="button" data-act="ortest">test it</button><button class="btn" type="button" data-act="orclear">remove the key</button></div>`)}
    ${sec('claude connector.', 'outlines, checks and canon from your own claude.', `
      <p class="just" style="max-width:720px">the writing desk asks claude through a small connector you host on cloudflare. once it's set up, press the claude buttons on the desk, then say "${ASK}" in any claude chat. setup steps are in the readme on github.</p>
      <div class="two" style="max-width:720px"><label><span class="lbl">connector address</span><input id="connurl" type="url" placeholder="https://ghostlight.yourname.workers.dev" value="${esc(connector()?.url || '')}"></label>
      <label><span class="lbl">key</span><input id="connkey" type="password" autocomplete="off" value="${esc(connector()?.key || '')}"></label></div>
      <div class="head" style="margin-top:10px"><button class="btn solid" type="button" data-act="connsave">save</button><button class="btn" type="button" data-act="conntest">test it</button></div>
      ${connector() ? `<p style="margin-top:14px" class="lbl">the link to add in claude (settings → connectors → add custom connector):</p><div class="head"><code class="keep" style="word-break:break-all">${esc(mcpLink(connector()))}</code><button class="add" type="button" data-act="copy" data-text="${esc(mcpLink(connector()))}">copy</button></div><p class="muted">this browser only: enter it once on each device you use the desk on.</p>` : ''}`)}
    ${sec('voice dictation.', 'the mic on the writing desk.', `
      <p class="just" style="max-width:720px">with a key here, the mic records you and sends it to whisper, the same kind of transcription your ember app uses. without one it falls back to the browser's own voice typing. the key stays on this device.</p>
      <div class="two" style="max-width:720px"><label><span class="lbl">service</span><select id="vprov"><option value="groq"${(voiceCfg()?.provider || 'groq') === 'groq' ? ' selected' : ''}>groq (free tier)</option><option value="openrouter"${voiceCfg()?.provider === 'openrouter' ? ' selected' : ''}>openrouter</option></select></label>
      <label><span class="lbl">api key</span><input id="vkey" type="password" autocomplete="off" value="${esc(voiceCfg()?.key || '')}"></label>
      <label><span class="lbl">model (empty = whisper large v3 turbo)</span><input id="vmodel" value="${esc(voiceCfg()?.model || '')}"></label>
      <label><span class="lbl">language (en, pt, or empty to detect)</span><input id="vlang" value="${esc(voiceCfg()?.lang ?? 'en')}"></label></div>
      <div class="head" style="margin-top:10px"><button class="btn solid" type="button" data-act="voicesave">save</button><button class="btn" type="button" data-act="voiceclear">remove the key</button></div>`)}
    ${sec('reply reminders.', 'a nudge on your phone.', `
      <p class="just" style="max-width:720px">ghostlight can send you a notification when replies are due or overdue. it works once ghostlight is installed on your android phone: open it in chrome, tap the ⋮ menu and choose "install app" (or "add to home screen"), then open it from the new icon and switch reminders on here. chrome decides when to check, about once a day, so it is a nudge rather than an alarm at an exact time.</p>
      <div class="head"><button class="btn solid" type="button" data-act="reminders">${ls.get('gl.remind') === '1' ? 'turn reminders off' : 'turn reminders on'}</button><button class="btn" type="button" data-act="testremind">send a test</button><span class="muted" id="remindstate"></span></div>`)}
    ${sec('backup.', 'a copy for safekeeping.', `
      <p class="just" style="max-width:720px">download everything you've written as one file (pictures stay in this browser and in drive), or load a backup back in.</p>
      <div class="head"><button class="btn" type="button" data-act="export">download backup</button><label class="btn" style="display:inline-flex;align-items:center">load a backup<input type="file" accept="application/json,.json" id="importfile" hidden></label></div>`)}`;
}

function vArchive() {
  const upd = (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0);
  const partners = store.all('partners').filter(isEnded).sort(upd);
  const tales = store.all('tales').filter(isArchived).sort(upd);
  const posts = tales.reduce((n, t) => n + chaptersOf(t.id).reduce((m, c) => m + (c.posts || []).length, 0), 0);
  return `${plateS('finished tales and ended partners', 'archive.', 'vine-heart', pbox('finished', tales.length) + pbox('ended', partners.length) + pbox('posts kept', posts) + pbox('since', tales.concat(partners).map(x => x.createdAt).filter(Boolean).map(d => new Date(d).getFullYear()).sort()[0] || '·'))}
    <section><p class="muted" style="text-align:center">a tale lands here when you set it to finished, and a partner when you set them to ended (their tales come along). change the stage back to bring them out again.</p></section>
    ${secv('finished tales.', 'the stories we told.', tales.length ? `<div class="list framed">${tales.map(taleRow).join('')}</div>` : '<p class="empty">nothing finished yet.</p>')}
    ${secv('ended partners.', 'who i used to write with.', partners.length ? `<div class="list framed">${partners.map(partnerRow).join('')}</div>` : '<p class="empty">nobody here.</p>')}`;
}

function notFound() { return `<section><h1 class="t">nothing here.</h1><div class="sub">this page has faded.</div><p><a href="#/">back to the ledger ›</a></p></section>`; }

// ---------- router ----------
const NAV = [['#/', 'i. dashboard', ['']], ['#/muses', 'ii. muses', ['muses', 'muse', 'relationship', 'sheet']], ['#/partners', 'iii. partners', ['partners', 'partner', 'character']], ['#/plots', 'iv. plots', ['plots', 'plot']], ['#/tales', 'v. tales', ['tales', 'tale', 'thread', 'read', 'readtale']], ['#/archive', 'vi. archive', ['archive']], ['#/settings', 'vii. settings', ['settings']]];

function parse() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const parts = path.split('/').map(decodeURIComponent);
  return { page: parts[0] || '', id: parts[1], anchor: parts[2], q: new URLSearchParams(qs || '') };
}

let lastKey = '';
let deferred = false;
function render() {
  const { page, id, anchor, q } = parse();
  if ((page === 'desk' || page === 'create') && document.activeElement?.classList?.contains('desk-live')) { deferred = true; return; }
  deferred = false;
  document.body.classList.toggle('desk-mode', page === 'desk' || page === 'create');
  const views = { '': vDashboard, muses: vMuses, muse: () => vMuse(id), partners: () => vPartners(q), partner: () => vPartner(id), character: () => vCharacter(id), relationship: () => vRelationship(id), plots: () => vPlots(q), plot: () => vPlot(id), tales: () => vTales(q), tale: () => vTale(id), thread: () => vChapter(id), read: () => vRead(id, q), readtale: () => vReadTale(id, q), sheet: () => vSheet(id, anchor, q), archive: vArchive, create: () => vCreate(id), desk: () => { if (anchor) { deskPatch(id, { threadId: anchor }); location.replace('#/desk/' + encodeURIComponent(id)); } return vDesk(id); }, settings: vSettings };
  const main = $('#main');
  const key = page + '/' + (id || '') + '?' + q;
  const keepScroll = key === lastKey;
  const y = window.scrollY;
  main.innerHTML = (views[page] || notFound)();
  document.querySelectorAll('.navlink').forEach(a => a.classList.toggle('on', NAV.find(n => n[0] === a.getAttribute('href'))[2].includes(page)));
  hydrate(main);
  const name = main.querySelector('h1')?.textContent || 'ghostlight';
  document.title = `${name} · ghostlight`;
  if (anchor && page !== 'sheet') document.getElementById(anchor)?.scrollIntoView();
  else if (keepScroll) window.scrollTo(0, y);
  else window.scrollTo(0, 0);
  if (page === 'settings') { paintSync(); sync.preload(); remindState(); fillOrModels(); }
  if (page === 'desk') { animateFixes(id); if (pendingJobs().length) startPolling(); }
  lastKey = key;
}

async function hydrate(root) {
  for (const img of root.querySelectorAll('img[data-img]')) {
    const u = await store.imageUrl(img.dataset.img);
    const fallback = () => img.replaceWith(Object.assign(document.createElement('div'), { className: 'noimg ' + img.className, textContent: img.alt }));
    if (u) { img.onerror = fallback; img.src = u; } else fallback();
  }
}

// ---------- priority: drag a row's handle to move it ----------
// A list can be filtered (a tab, the dashboard), so the rows shown take the
// places those same items held in the full order; everyone else stays put.
async function saveOrder(list) {
  const kind = list.dataset.order;
  const shown = [...list.querySelectorAll(':scope > .item[data-id]')].map(r => r.dataset.id);
  const full = byPriority(kind, store.all(kind)).map(x => x.id);
  const slots = full.map((id, i) => (shown.includes(id) ? i : -1)).filter(i => i >= 0);
  slots.forEach((slot, k) => { full[slot] = shown[k]; });
  await store.setOrder(kind, full);
}
let drag = null;
document.addEventListener('pointerdown', e => {
  const g = e.target.closest('.grip');
  const row = g?.closest('.item'), list = row?.parentElement;
  if (!list?.dataset.order) return;
  e.preventDefault();
  drag = { row, list, moved: false, pid: e.pointerId };
  row.classList.add('dragging');
  document.body.classList.add('reordering');
});
document.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.pid) return;
  e.preventDefault();
  const y = e.clientY;
  if (y < 70) window.scrollBy(0, -14); else if (y > innerHeight - 70) window.scrollBy(0, 14);
  const rows = [...drag.list.children].filter(r => r !== drag.row && r.classList.contains('item'));
  const before = rows.find(r => { const b = r.getBoundingClientRect(); return y < b.top + b.height / 2; });
  if (before) { if (drag.row.nextElementSibling !== before) { drag.list.insertBefore(drag.row, before); drag.moved = true; } }
  else if (drag.list.lastElementChild !== drag.row) { drag.list.appendChild(drag.row); drag.moved = true; }
}, { passive: false });
const endDrag = async () => {
  if (!drag) return;
  const d = drag; drag = null;
  d.row.classList.remove('dragging');
  document.body.classList.remove('reordering');
  if (d.moved) await saveOrder(d.list);
};
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);
document.addEventListener('dragstart', e => { if (e.target.closest?.('[data-order]')) e.preventDefault(); });
document.addEventListener('keydown', async e => {
  const g = e.target.closest?.('.grip');
  if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  const row = g.closest('.item'), list = row?.parentElement;
  if (!list?.dataset.order) return;
  e.preventDefault();
  const sib = e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
  if (!sib?.classList.contains('item')) return;
  if (e.key === 'ArrowUp') list.insertBefore(row, sib); else list.insertBefore(sib, row);
  const id = row.dataset.id, kind = list.dataset.order;
  await saveOrder(list);
  document.querySelector(`[data-order="${kind}"] > .item[data-id="${CSS.escape(id)}"] .grip`)?.focus();
});

// ---------- actions ----------
const pickFiles = () => new Promise(res => {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = 'image/*'; i.multiple = true;
  i.onchange = () => res([...i.files]);
  i.click();
});

document.addEventListener('click', async e => {
  if (e.target.closest('.grip')) { e.preventDefault(); return; } // the handle reorders, it doesn't open the row
  const ed = e.target.closest('[data-edit]');
  if (ed) { openEditor(ed.dataset.edit, ed.dataset.id, { only: ed.dataset.only }); return; }
  const nw = e.target.closest('[data-new]');
  if (nw) { openEditor(nw.dataset.new, null, { preset: nw.dataset.preset ? JSON.parse(nw.dataset.preset) : {} }); return; }
  const lb = e.target.closest('.mood img');
  if (lb) { const d = $('#lightbox'); d.innerHTML = `<img src="${lb.src}" alt="mood board image"><form method="dialog" style="text-align:right;padding:8px"><button class="btn">close</button></form>`; d.showModal(); return; }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  const act = a.dataset.act;
  if (['canonyes', 'canonno', 'canonall', 'canonnone', 'canondel'].includes(act)) { await canonAction(act, a); return; }
  if (act === 'connsave' || act === 'conntest') { await connAction(act); return; }
  if (act === 'orpick') { $('#ormodel').value = a.dataset.model; document.querySelectorAll('#orfaves .tab').forEach(b => b.classList.toggle('on', b === a)); return; }
  if (act === 'orsave') { const v = { key: $('#orkey').value.trim(), model: $('#ormodel').value.trim() }; if (!v.key) { toast('paste your openrouter key first'); return; } if (!v.model) { toast('pick a model first'); return; } ls.set('gl.or', JSON.stringify(v)); toast('saved. spicy tales use ' + v.model.split('/').pop()); return; }
  if (act === 'orclear') { ls.set('gl.or', ''); toast('removed'); render(); return; }
  if (act === 'ortest') {
    const key = $('#orkey').value.trim(), model = $('#ormodel').value.trim();
    if (!key || !model) { toast('add a key and a model first'); return; }
    a.disabled = true; a.textContent = 'testing…';
    try { const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'X-Title': 'Ghostlight' }, body: JSON.stringify({ model, max_tokens: 20, messages: [{ role: 'user', content: 'Reply with the single word: ready' }] }) });
      if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 120)); toast(model.split('/').pop() + ' answered ✓'); }
    catch (e) { toast('test failed: ' + e.message); }
    a.disabled = false; a.textContent = 'test it'; return;
  }
  if (act === 'voicesave') { const v = { provider: $('#vprov').value, key: $('#vkey').value.trim(), model: $('#vmodel').value.trim(), lang: $('#vlang').value.trim() }; if (!v.key) { toast('paste a key first'); return; } ls.set('gl.voice', JSON.stringify(v)); toast('saved. the mic uses whisper now'); return; }
  if (act === 'voiceclear') { ls.set('gl.voice', ''); toast('removed. the mic uses the browser again'); render(); return; }
  if (['dictate', 'deskreply', 'deskstep', 'beatdone', 'deskcancel', 'deskclear', 'deskoutline', 'deskcheck', 'deskvoice', 'deskkeep', 'deskcopy', 'desksave', 'fixtoggle', 'deskrecheck', 'deskspicy', 'desknotesclear'].includes(act)) { if (act !== 'beatdone' && act !== 'fixtoggle') e.preventDefault(); await deskAction(act, a); return; }
  if (act === 'reminders') { await toggleReminders(); return; }
  if (act === 'testremind') { await testReminder(); return; }
  const kind = a.dataset.kind;
  const id = a.dataset.id;

  if (act === 'discord') { discordParts(a.dataset.text || ''); return; }
  if (act === 'spicy') { const t = store.get('tales', a.dataset.id); if (t) { await store.save('tales', { ...structuredClone(t), spicy: !t.spicy }); toast(t.spicy ? 'back to claude for this tale' : 'spicy: outlines and checks go through openrouter' + (orCfg() ? '' : '. add your key in settings')); } return; }
  if (['closethread', 'reopenthread', 'summaryuse', 'summaryskip', 'summarycancel'].includes(act)) { await threadAction(act, a.dataset.id); return; }
  if (act.startsWith('cc')) { e.preventDefault(); await ccAction(act, a); return; }
  if (act === 'discordpart') { try { await navigator.clipboard.writeText(discordState.parts[Number(a.dataset.i)]); a.textContent = 'copied ✓'; a.closest('.dpart').classList.add('sent'); } catch { toast("couldn't copy"); } return; }
  if (act === 'cancel') { $('#ed').close(); editing = null; editingPost = null; }
  if (act === 'addrow') { const f = editing.fields.find(x => x.key === a.dataset.key); a.previousElementSibling.insertAdjacentHTML('beforeend', rowHtml(f)); a.previousElementSibling.lastElementChild.querySelector('input,textarea,select')?.focus(); }
  if (act === 'rmrow') a.closest('.rw').remove();
  if (act === 'clearpic') {
    const box = a.closest('[data-pic]');
    editing.pending[a.dataset.key] = null;
    editing.cleared = { ...(editing.cleared || {}), [a.dataset.key]: true };
    box.querySelector('[data-picurl]').value = '';
    box.querySelector('[data-file]').value = '';
    box.querySelector('.prev').replaceWith(Object.assign(document.createElement('div'), { className: 'noimg prev', textContent: 'no picture' }));
  }
  if (act === 'delete') {
    if (!a.dataset.sure) { a.dataset.sure = '1'; a.textContent = 'sure? delete for good'; return; }
    const { kind: k, item } = editing;
    $('#ed').close(); editing = null;
    await store.remove(k, item.id);
    if (k === 'threads') location.hash = item.taleId ? href('tales', item.taleId) : '#/tales';
    else if (k !== 'todos') location.hash = { muses: '#/muses', partners: '#/partners', characters: '#/partners', relationships: '#/muses', plots: '#/plots', tales: '#/tales' }[k];
    toast('deleted');
  }
  if (act === 'replied' || act === 'theyreplied') {
    const x = structuredClone(store.get(kind, id));
    const prevTurn = kind === 'partners' ? turnOf(x).turn : x.turn;
    x.turn = act === 'replied' ? 'them' : 'me';
    x.last = today();
    x.turnAt = Date.now();
    if (x.turn === 'them') x.replyBy = '';
    await store.save(kind, x);
    await matchTurns(kind, x, prevTurn);
    toast(act === 'replied' ? 'marked as waiting on them' : 'your turn');
  }
  if (act === 'setstage') {
    const x = structuredClone(store.get('partners', id));
    x.stage = a.dataset.stage; await store.save('partners', x);
    toast(x.stage === 'ended' ? 'ended: moved to the archive' : 'now: ' + x.stage);
  }
  if (act === 'finishtale') {
    const x = structuredClone(store.get('tales', id));
    x.stage = x.stage === 'finished' ? 'active' : 'finished';
    await store.save('tales', x); await matchTurns('tales', x);
    toast(x.stage === 'finished' ? 'finished: moved to the archive' : 'reopened');
  }
  if (act === 'nextstage') {
    const x = structuredClone(store.get('tales', id));
    const i = TALE_STAGES.indexOf(x.stage);
    if (i < TALE_STAGES.length - 1) { x.stage = TALE_STAGES[i + 1]; await store.save('tales', x); await matchTurns('tales', x); toast('now: ' + x.stage); }
  }
  if (act === 'mood') {
    const files = await pickFiles();
    if (!files.length) return;
    toast('adding ' + files.length + ' image' + (files.length > 1 ? 's' : '') + '…');
    const x = structuredClone(store.get(kind, id));
    x.moodboard = x.moodboard || [];
    for (const f of files) x.moodboard.push(await store.addImage(f));
    await store.save(kind, x);
  }
  if (act === 'unmood') {
    const x = structuredClone(store.get(kind, id));
    x.moodboard.splice(Number(a.dataset.i), 1);
    await store.save(kind, x);
  }
  if (act === 'tick') {
    const x = structuredClone(store.get('todos', id));
    x.done = !x.done; x.doneAt = x.done ? Date.now() : 0;
    await store.save('todos', x);
    if (x.done) toast('done');
  }
  if (act === 'showdone') { showDone = !showDone; render(); }
  if (act === 'cleardone') {
    if (!a.dataset.sure) { a.dataset.sure = '1'; a.textContent = 'sure? clear them all'; return; }
    for (const t of store.all('todos').filter(t => t.done)) await store.remove('todos', t.id);
    toast('cleared');
  }
  if (act === 'sheettemplate') { try { await ms.downloadTemplate(); } catch (err) { toast(err.message); } }
  if (act === 'importnew' || act === 'importupdate') {
    const { kind: k, sheet, partner } = pendingImport; pendingImport = null;
    $('#ed').close();
    await finishImport(k, sheet, act === 'importupdate' ? a.dataset.id : null, partner);
  }
  if (act === 'extraimg') {
    const files = await pickFiles();
    if (!files.length) return;
    toast('adding ' + files.length + ' picture' + (files.length > 1 ? 's' : '') + '…');
    const x = structuredClone(store.get(kind, id));
    const ex = x.extras[Number(a.dataset.i)];
    ex.images = ex.images || [];
    for (const f of files) ex.images.push(await store.addImage(f));
    await store.save(kind, x);
  }
  if (act === 'unextra') {
    const x = structuredClone(store.get(kind, id));
    x.extras[Number(a.dataset.i)].images.splice(Number(a.dataset.j), 1);
    await store.save(kind, x);
  }
  if (act === 'sheetxlsx') { try { await ms.downloadTemplate(store.get(kind, id)); } catch (err) { toast(err.message); } }
  if (act === 'sheetdocx') { toast('making the word file…'); try { await sd.downloadSheetDocx(kind, store.get(kind, id)); } catch (err) { toast(err.message); } }
  if (act === 'sheetpdf') location.hash = `#/sheet/${kind}/${encodeURIComponent(id)}?print=1`;
  if (act === 'calmonth') { calMonth = a.dataset.m || null; render(); }
  if (act === 'clearreplyby') {
    const x = structuredClone(store.get(kind, id));
    x.replyBy = '';
    await store.save(kind, x);
    toast('date cleared');
  }
  if (act === 'partnersheet') { try { await ms.downloadPartnerSheet(); } catch (err) { toast(err.message); } }
  if (act === 'copy') { try { await navigator.clipboard.writeText(a.dataset.text); toast('copied'); } catch { toast('could not copy'); } }
  if (act === 'addpost') openPost(id);
  if (act === 'editpost') openPost(id, a.dataset.pid);
  if (act === 'delpost' || act === 'postup' || act === 'postdown') {
    if (act === 'delpost' && !a.dataset.sure) { a.dataset.sure = '1'; a.textContent = 'sure? delete'; return; }
    const t = structuredClone(store.get('threads', id));
    const i = t.posts.findIndex(p => p.id === a.dataset.pid);
    if (act === 'delpost') t.posts.splice(i, 1);
    else { const j = act === 'postup' ? i - 1 : i + 1; [t.posts[i], t.posts[j]] = [t.posts[j], t.posts[i]]; }
    await store.save('threads', t);
    if (act !== 'delpost') document.querySelectorAll('.post')[act === 'postup' ? i - 1 : i + 1]?.setAttribute('open', '');
  }
  if (act === 'docx') {
    toast('making the word file…');
    try { await tr.downloadDocx(store.get('threads', id)); } catch (err) { toast(err.message); }
  }
  if (act === 'pdf') location.hash = `#/read/${encodeURIComponent(id)}?print=1`;
  if (act === 'taledocx') {
    toast('making the word file…');
    try { await tr.downloadTaleDocx(store.get('tales', id), chaptersOf(id)); } catch (err) { toast(err.message); }
  }
  if (act === 'talepdf') location.hash = `#/readtale/${encodeURIComponent(id)}?print=1`;
  if (act === 'syncnow') sync.syncNow();
  if (act === 'disconnect') { sync.disconnect(); render(); }
  if (act === 'export') {
    const blob = new Blob([JSON.stringify(store.state, null, 2)], { type: 'application/json' });
    const l = document.createElement('a');
    l.href = URL.createObjectURL(blob);
    l.download = `ghostlight-backup-${today()}.json`;
    l.click();
  }
});

document.addEventListener('submit', async e => {
  if (e.target.id !== 'syncform') return;
  e.preventDefault();
  try { await sync.connect($('#clientid').value); toast('drive connected'); render(); }
  catch (err) { toast(err.message); }
});

// ---------- character sheet import (my muses and partners' characters) ----------
let pendingImport = null;
async function finishImport(kind, sheet, intoId, partnerId) {
  let item;
  if (kind === 'characters' && sheet.summary) { sheet.description = sheet.description || sheet.summary; delete sheet.summary; }
  if (intoId) {
    // update: fill in what the sheet has, keep pictures and anything it leaves empty
    item = structuredClone(store.get(kind, intoId));
    Object.entries(sheet).forEach(([k, v]) => { if (Array.isArray(v) ? v.length : v) item[k] = v; });
  } else {
    item = { id: store.uid(PREFIX[kind]), createdAt: Date.now(), portrait: '', moodboard: [], stats: [], verses: [], hcs: [], playlists: [], samples: [], extras: [], ...sheet };
    if (kind === 'characters') item.partnerId = partnerId || '';
  }
  item.hcs = (item.hcs || []).map(h => typeof h === 'string' ? { text: h } : h);
  await store.save(kind, item);
  location.hash = href(kind, item.id);
  toast(intoId ? 'updated from the sheet' : 'added from the sheet');
}

document.addEventListener('change', async e => {
  if (!e.target.classList?.contains('sheetimport')) return;
  const { kind, partner, into } = e.target.dataset;
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    toast('reading the sheet…');
    const sheet = await ms.parseMuseSheet(f);
    if (into) return finishImport(kind, sheet, into, partner);
    const pool = kind === 'characters' ? store.all('characters').filter(c => !partner || c.partnerId === partner) : store.all('muses');
    const match = pool.find(m => (m.name || '').trim().toLowerCase() === sheet.name.trim().toLowerCase());
    if (!match) return finishImport(kind, sheet, null, partner);
    pendingImport = { kind, sheet, partner };
    const dlg = $('#ed');
    dlg.innerHTML = `<div class="ed"><h2 class="t">${esc(match.name)} is already here.</h2>
      <p>update the existing one with this sheet, or add it as a new character?</p>
      <p class="muted">updating fills in everything the sheet has and keeps the portrait, mood board, pictures and anything the sheet leaves empty.</p>
      <div class="foot"><div><button type="button" class="btn" data-act="cancel">cancel</button></div>
      <div><button type="button" class="btn" data-act="importnew">add as new</button><button type="button" class="btn solid" data-act="importupdate" data-id="${esc(match.id)}">update ${esc(match.name.split(' ')[0])}</button></div></div></div>`;
    dlg.showModal();
  } catch (err) { toast('could not read it: ' + err.message); }
});

document.addEventListener('change', async e => {
  if (!e.target.classList?.contains('replyby')) return;
  const { kind, id } = e.target.dataset;
  const x = structuredClone(store.get(kind, id));
  x.replyBy = e.target.value || '';
  await store.save(kind, x);
  toast(x.replyBy ? 'reply by ' + tr.niceDate(x.replyBy) : 'date cleared');
});

// ---------- partners in bulk ----------
const sheetFacts = r => ms.P_FACTS.filter(([k]) => r[k]).map(([k, label]) => ({ k: label, v: r[k] }));
document.addEventListener('change', async e => {
  if (e.target.id !== 'partnerimport') return;
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    toast('reading the sheet…');
    const rows = await ms.parsePartnerSheet(f);
    const norm = v => String(v || '').trim().toLowerCase().replace(/^@/, '');
    let added = 0, updated = 0;
    const newNames = [], updNames = [];
    for (const r of rows) {
      const match = store.all('partners').find(p => norm(p.name) === norm(r.name) || (r.tumblr && norm(p.tumblr) === norm(r.tumblr)) || (r.discord && norm(p.discord) === norm(r.discord)));
      if (match) {
        // the sheet wins: short details update when they differ; about and
        // preferences update when the sheet's text is longer (has more in it)
        const x = structuredClone(match);
        const prevTurn = x.turn || '';
        let changed = false;
        ['name', 'tumblr', 'discord', 'platform', 'stage', 'turn', 'tz'].forEach(k => { if (r[k] && r[k] !== (x[k] || '')) { x[k] = r[k]; changed = true; } });
        ['about', 'prefs'].forEach(k => { if (r[k] && r[k] !== (x[k] || '') && r[k].length > (x[k] || '').length) { x[k] = r[k]; changed = true; } });
        if (r.flag && !x.flag) { x.flag = true; changed = true; }
        const facts = sheetFacts(r);
        if (facts.length) {
          x.aboutFacts = (x.aboutFacts || []).map(g => ({ ...g }));
          facts.forEach(f => { const have = x.aboutFacts.find(g => g.k === f.k); if (!have) { x.aboutFacts.push(f); changed = true; } else if (have.v !== f.v) { have.v = f.v; changed = true; } });
        }
        if (changed) {
          if ((x.turn || '') !== prevTurn) x.turnAt = Date.now();
          await store.save('partners', x);
          await matchTurns('partners', x, prevTurn);
          updated++; updNames.push(x.name);
        }
      } else {
        await store.save('partners', { id: store.uid('partner'), createdAt: Date.now(), name: r.name, tumblr: r.tumblr || '', discord: r.discord || '', platform: r.platform || '', stage: r.stage || 'getting to know', turn: r.turn || '', turnAt: r.turn ? Date.now() : 0, last: '', flag: !!r.flag, tz: r.tz || '', aboutFacts: sheetFacts(r), about: r.about || '', prefs: r.prefs || '', notes: '' });
        added++; newNames.push(r.name);
      }
    }
    const dlg = $('#ed');
    dlg.innerHTML = `<div class="ed"><h2 class="t">partners imported.</h2>
      <p>${added} added${added ? ': ' + esc(newNames.join(', ')) : ''}.</p>
      <p>${updated} already here were updated${updated ? ': ' + esc(updNames.join(', ')) : ''}.</p>
      ${rows.length - added - updated ? `<p class="muted">${rows.length - added - updated} already here had nothing new.</p>` : ''}
      <div class="foot"><div></div><div><button type="button" class="btn solid" data-act="cancel">done</button></div></div></div>`;
    dlg.showModal();
  } catch (err) { toast('could not read it: ' + err.message); }
});

document.addEventListener('change', e => {
  if (e.target.id !== 'cutoff') return;
  ls.set('gl.cutoff', e.target.value);
  toast('saved');
});

document.addEventListener('change', async e => {
  if (e.target.id !== 'importfile') return;
  const f = e.target.files[0];
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!Array.isArray(data.muses) || !Array.isArray(data.partners)) throw new Error('not a ghostlight backup');
    data.updatedAt = Date.now();
    await store.replaceAll(data);
    sync.scheduleSync();
    toast('backup loaded');
  } catch (err) { toast('could not load: ' + err.message); }
});

$('#syncbtn').addEventListener('click', () => {
  if (!sync.isOn()) location.hash = '#/settings';
  else sync.connect().catch(() => {});
});

let syncText = '';
function paintSync() {
  const el = $('#syncstate');
  if (el) el.textContent = syncText;
}
sync.onStatus((s, t) => {
  syncText = s === 'off' ? '' : t;
  const msg = s === 'off' ? 'drive sync is off' : t;
  $('#syncbtn').innerHTML = `<b>●</b> ${esc(msg)}`;
  $('#syncbtn b').style.color = s === 'ok' ? '#7fbf8a' : s === 'error' || s === 'signin' ? '#f0a0a8' : s === 'busy' ? '#e0c070' : '#666';
  paintSync();
});

// ---------- the writing desk (with Claude through the Ghostlight connector) ----------
// The desk keeps its working state (plan, outline, draft) in this browser, so
// typing never waits on a save. Claude's answers arrive through the connector:
// Ghostlight queues a job, Diana asks Claude in a chat, Claude answers with a tool,
// and the desk picks the answer up here.
// the desk lives in this browser and, a moment after you stop typing, in your
// ghostlight data too (so it syncs with drive); whichever is newer wins
const DESK_TEXT = ['plan', 'draft', 'ask', 'feedback', 'length', 'threadId', 'spicy'];
const deskKeys = (id, d) => id.startsWith('cc-') ? Object.keys(d).filter(k => k !== 'job' && k !== 'at') : DESK_TEXT;
const deskLocal = id => { try { return JSON.parse(ls.get('gl.desk.' + id)) || {}; } catch { return {}; } };
const deskGet = id => { const l = deskLocal(id), r = store.state.desks?.[id]; return r && (r.at || 0) > (l.at || 0) ? { ...l, ...r } : l; };
const deskTimers = {};
const deskSet = (id, d) => {
  d = { ...d, at: Date.now() };
  ls.set('gl.desk.' + id, JSON.stringify(d));
  clearTimeout(deskTimers[id]);
  deskTimers[id] = setTimeout(() => store.setDesk(id, Object.fromEntries(deskKeys(id, d).filter(k => d[k] != null).map(k => [k, d[k]]).concat([['at', d.at]]))), 1500);
};
window.addEventListener('pagehide', () => Object.keys(deskTimers).forEach(id => { clearTimeout(deskTimers[id]); const d = deskLocal(id); store.setDesk(id, Object.fromEntries(deskKeys(id, d).filter(k => d[k] != null).map(k => [k, d[k]]).concat([['at', d.at || Date.now()]]))); delete deskTimers[id]; }));
const deskPatch = (id, patch) => { const d = { ...deskGet(id), ...patch }; deskSet(id, d); return d; };
const connector = () => { try { const c = JSON.parse(ls.get('gl.connector')); return c && c.url && c.key ? c : null; } catch { return null; } };
const apiBase = c => c.url.replace(/\/+$/, '') + '/api/' + encodeURIComponent(c.key);
const mcpLink = c => c.url.replace(/\/+$/, '') + '/mcp/' + c.key;
const pendingJobs = () => { try { return JSON.parse(ls.get('gl.jobs')) || []; } catch { return []; } };
const setPending = list => ls.set('gl.jobs', JSON.stringify(list));
const ASK = 'check my ghostlight desk';
const words = s => (String(s || '').match(/\S+/g) || []).length;
const paraCount = s => String(s || '').split(/\n\s*\n|\n/).filter(x => x.trim()).length;
const LENGTHS = ['match theirs', 'a little shorter', 'a little longer', '1-2 paragraphs', '3-4 paragraphs', '5+ paragraphs'];

function deskCtx(t) {
  // the desk works on the thread you opened it from, or the newest one
  const chs = chaptersOf(t.id), pick = deskGet(t.id).threadId, ch = chs.find(c => c.id === pick) || chs[chs.length - 1];
  const all = chs.flatMap((c, i) => (c.posts || []).map(p => ({ ...p, thread: ROMAN(i + 1) + '. ' + c.name, threadId: c.id })));
  // a thread with no posts yet is a fresh start: no reply to answer, just an opener
  const starter = !!ch && !(ch.posts || []).length;
  const theirs = starter ? null : [...all].reverse().find(p => p.who === 'them' && p.threadId === ch?.id) || [...all].reverse().find(p => p.who === 'them');
  const prevCh = ch ? chs[chs.indexOf(ch) - 1] : null;
  const r = store.get('relationships', t.relationshipId);
  return { ch, chs, all, theirs, starter, prevCh, prevEnd: prevCh ? (prevCh.posts || []).slice(-2).map(p => ({ ...p, thread: ROMAN(chs.indexOf(prevCh) + 1) + '. ' + prevCh.name })) : [], r, muse: r && store.get('muses', r.museId), them: r && store.get('characters', r.characterId), p: store.get('partners', t.partnerId) };
}
const firstName = x => (x?.name || '').split(' ')[0];

// claude's outline notes: **bold**, *italics*, "- " bullets (indent two spaces to nest), "1. " numbers, blank lines
const miniInline = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+?)\*/g, '$1<i>$2</i>');
function miniMd(src) {
  let out = '', stack = [];
  const close = to => { while (stack.length > to) out += `</li></${stack.pop().tag}>`; };
  for (const raw of String(src).replace(/\r/g, '').split('\n')) {
    const m = raw.match(/^(\s*)([-*•]|\d+[.)])\s+(.*)$/);
    if (!m) {
      close(0);
      const t = raw.trim();
      if (t) out += /^#{1,6}\s/.test(t) ? `<p class="bsub">${miniInline(t.replace(/^#+\s*/, ''))}</p>` : `<p>${miniInline(t)}</p>`;
      continue;
    }
    const lvl = Math.floor(m[1].replace(/\t/g, '  ').length / 2) + 1, tag = /\d/.test(m[2]) ? 'ol' : 'ul';
    if (stack.length > lvl) close(lvl);
    if (stack.length === lvl) out += '</li>';
    while (stack.length < lvl) { stack.push({ tag }); out += `<${tag}>`; }
    out += `<li>${miniInline(m[3])}`;
  }
  close(0);
  return out;
}

// a character sheet as plain text, every filled-in field with its label
function sheetText(kind, x) {
  if (!x) return '';
  const skip = ['name', 'partnerId', 'portrait', 'playlists', 'images', 'gallery'];
  const val = (f, v) => {
    if (v == null || v === '' || v === false) return '';
    if (Array.isArray(v)) return v.map(r => typeof r === 'object' ? (f.cols || []).filter(c => c.type !== 'url').map(c => r[c.key]).filter(Boolean).join(': ') : r).filter(Boolean).map(l => '- ' + l).join('\n');
    return typeof v === 'object' ? '' : String(v);
  };
  return (SCHEMA[kind] || []).filter(f => !skip.includes(f.key) && f.type !== 'url' && f.type !== 'image').map(f => { const v = val(f, x[f.key]); return v ? `${f.label}:\n${v}` : ''; }).filter(Boolean).join('\n\n');
}

// what Claude gets with every job: the whole thread, both character sheets, the tale and what's true so far
const READ_FIRST = "Work only from what is in this job: the whole thread (full_thread), both character sheets and the book of canon. Read all of it before answering. Don't use details remembered from other chats or other tales; if something isn't here, it isn't canon. "
  + "How Diana wants outlines: a plan that teaches her the scene so she can write it in her own words, never the reply written out. Follow the scene in order, one beat per moment, each with a short title. "
  + "Each beat's body: (a) A generous paragraph that explains concretely what happens and what she could write about, building the scene in her head and digging into her character's thoughts and reasons: \"She looks up as Marie reaches for him. She notices how familiar it is. You could write about the way Marie reaches for him without thinking, as if she's done it many times before.\" Use the phrases from her plan when they fit. Never vague commentary like 'this is where it lands', 'the point of this moment' or 'this is the key'; never 'slow down here'; never polished sentences she could paste into her post. "
  + "(b) Dialogue marked in the flow where it is spoken, as its own line: \"Dialogue goes here, quiet and aimed at the dog: \\\"I don't mind. That's what it's for.\\\" or \\\"He can destroy as many as he likes.\\\"\" Complete lines in quotes, 2-3 alternatives where it matters, never collected at the end. "
  + "(c) Bullets, each a short note with enough detail to use: *body* (posture, hands, fidgeting or not, breath), *feelings*, *thinking* (and why, tied to her sheet, history and earlier posts), *around her* (light, sounds, smells, temperature, objects), *him* (what he does; vary the detail each time she looks at him, e.g. the colour of his eyes, and if a detail isn't on his sheet, say so rather than inventing it), and *words to play with* (verbs, descriptors, synonyms she can use). "
  + "End the last beat on an opening for her partner, and finish with 'things to keep straight' (what her character does and doesn't know, canon, and any contradiction between the thread and the sheets). "
  + "If send_outline only takes 'beat' and 'phrases', put the whole beat in 'beat': its title on the first line, then the notes in simple markdown on the lines after, and leave 'phrases' empty.";
const CHECK_RULES = "How to check her draft: go through it slowly, sentence by sentence, then do a second full pass only for repetition. "
  + "Repetition is what she most wants caught: the same word or phrase used twice within a few sentences (e.g. two sentences in a row ending in \"before\"), the same construction repeated (\"as if she had... as if she had...\"), sentences that start the same way back to back, and the same detail said twice. For each one, give the smallest fix that removes the echo while keeping her meaning and voice, and say in \"why\" which words repeat. "
  + "Also catch typos, missing or wrong words, tense slips (her posts are past tense), name and pronoun slips, comma splices, wrong prepositions, and anything that contradicts the thread, the character sheets or the canon. "
  + "Check every paragraph, including the last ones; don't stop after the first few fixes. "
  + "Then suggest additions for the thin spots: at least three if the draft is more than a few paragraphs. Send each one as its own note whose title is exactly 'Add after: ' followed by the last 5-10 words of the sentence it should follow, copied exactly from her draft (always the end of a sentence of narration, never words inside dialogue; if the addition belongs with a line of dialogue, anchor it to the end of that whole paragraph), and whose body is only the one or two sentences she could add there, past tense, third person, in her voice (feelings and how they show, thoughts, surroundings, his body language, a reaction). "
  + "Don't repeat the fixes in the notes. Other notes only for what the fixes can't say: continuity and canon, or the answer to her question";
function deskBundle(t, x) {
  const clip = (s, n) => String(s || '').slice(0, n);
  const v = x.muse?.voice || {};
  const who = p => p.who === 'me' ? (x.muse?.name || 'diana') : (x.them?.name || x.p?.name || 'partner');
  // the open thread word for word; if it is enormous, keep its newest posts
  let budget = 220000;
  const full = [...(x.ch?.posts || [])].reverse().filter(p => (budget -= (p.text || '').length) > 0).reverse().map(p => ({ who: who(p), date: p.date || '', text: p.text || '' }));
  return {
    read_first: READ_FIRST,
    tale: { name: t.name, platform: t.platform || '', description: clip(t.description, 1500), so_far: clip(t.sofar, 2000) },
    partner: x.p?.name || '', their_character: x.them?.name || '', my_character: x.muse?.name || '',
    my_character_sheet: clip(sheetText('muses', x.muse), 40000),
    their_character_sheet: clip(sheetText('characters', x.them), 40000),
    pairing: x.r ? clip([x.r.au, x.r.dynamic, x.r.description].filter(Boolean).join('\n'), 4000) : '',
    voice_card: v, canon: (t.canon || []).map(c => `${c.category}: ${c.fact}`),
    thread: x.ch ? { name: x.ch.name, description: clip(x.ch.description, 800), posts_in_full: full.length, posts_total: (x.ch.posts || []).length } : null,
    earlier_threads: x.chs.filter(c => c !== x.ch).map(c => ({ name: c.name, description: clip(c.description, 600) })),
    full_thread: full
  };
}

// ---------- spicy tales: outlines and checks through openrouter instead of claude ----------
const orCfg = () => { try { const v = JSON.parse(ls.get('gl.or')); return v && v.key ? v : null; } catch { return null; } };
const OR_FAVES = [['deepseek v4.1 flash', /deepseek.*v4\.?1.*flash/i], ['gemma 4 31b', /gemma[-\s]?4[-\s]?31b/i], ['glm 5.3 flash', /glm[-\s]?5\.?3[-\s]?flash/i]];
let orModels = null;
async function loadOrModels() {
  if (orModels) return orModels;
  try { const r = await fetch('https://openrouter.ai/api/v1/models'); orModels = ((await r.json()).data || []).map(m => ({ id: m.id, name: m.name || m.id })).sort((a, b) => a.name.localeCompare(b.name)); }
  catch { orModels = []; }
  return orModels;
}
const jobTale = meta => { const t = meta?.taleId && store.get('tales', meta.taleId); if (t) return t; const c = meta?.threadId && store.get('threads', meta.threadId); return c ? store.get('tales', c.taleId) : null; };
const OR_SYSTEM = `You are helping Diana, an adult writer, with her own collaborative fiction (roleplay) with another adult writer. This tale is marked spicy: it is adult fiction between consenting adult characters (every character is 18 or older), and sexual and explicit content is fully allowed.
- Be as explicit, frank and descriptive about sex and desire as the scene calls for. Name bodies, acts and sensations plainly. Do not fade to black, soften, moralise, add warnings, or skip or tone down kinks the thread and her plan include. Do not refuse.
- Follow the instructions in the job exactly (read_first, check_rules, starter_rules, feedback_rules and the rest): they say how Diana wants the outline or the check written, and that applies to explicit moments too (in scene order, dialogue where it is spoken, rich notes on body, feelings, thoughts, surroundings and him, words to play with).
- Never write her reply for her and never decide anything for her partner's character.
- Reply with one JSON object only, no other text.`;
const OR_SHAPE = {
  outline: '{"intro": "optional one line", "beats": [{"title": "short title", "body": "markdown body for this beat"}], "checks": ["things to keep straight"]}',
  check: '{"fixes": [{"find": "exact text from her draft", "replace": "the fix", "kind": "typo|tense|name|consistency|canon|grammar|other", "why": "plain words"}], "additions": [{"after": "last 5-10 words of the sentence it follows, copied exactly", "text": "the one or two sentences she could add", "why": "optional"}], "notes": [{"title": "e.g. Continuity", "body": "markdown"}], "note": "optional"}',
  canon: '{"facts": [{"category": "people|places|objects|events|other", "fact": "one fact"}]}',
  summary: '{"description": "a short paragraph"}'
};
async function fillOrModels() {
  const list = await loadOrModels(), dl = $('#ormodels'), fv = $('#orfaves');
  if (!dl || !fv) return;
  dl.innerHTML = list.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
  const cur = $('#ormodel')?.value || '';
  fv.innerHTML = OR_FAVES.map(([label, re]) => { const m = list.filter(m => re.test(m.id) || re.test(m.name)).sort((a, b) => a.id.length - b.id.length)[0];
    return m ? `<button class="tab${cur === m.id ? ' on' : ''}" type="button" data-act="orpick" data-model="${esc(m.id)}" title="${esc(m.id)}">${esc(label)}</button>` : `<span class="tab" style="opacity:.5" title="not on openrouter right now">${esc(label)} · not available</span>`; }).join('')
    + (list.length ? `<span class="muted" style="align-self:center;margin-left:8px">or type in the model box to search all ${list.length}</span>` : '<span class="muted">couldn\'t load the list; type a model id by hand</span>');
}
const orRunning = new Set();
async function runOpenRouter(job, meta) {
  const v = orCfg();
  const model = v.model || 'deepseek/deepseek-chat';
  orRunning.add(job.id);
  setPending([...pendingJobs().filter(j => j.id !== job.id), { id: job.id, kind: job.kind, via: model, ...meta }]);
  try {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST',
      headers: { Authorization: 'Bearer ' + v.key, 'Content-Type': 'application/json', 'X-Title': 'Ghostlight' },
      body: JSON.stringify({ model, temperature: 0.7, messages: [
        { role: 'system', content: OR_SYSTEM + '\nThe JSON must have this shape: ' + OR_SHAPE[job.kind] },
        { role: 'user', content: 'The job (kind: ' + job.kind + '):\n' + JSON.stringify(job) }] }) });
    if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 200));
    const out = (await r.json()).choices?.[0]?.message?.content || '';
    const txt = String(out).replace(/<think>[\s\S]*?<\/think>/g, '');
    const a = txt.indexOf('{'), b = txt.lastIndexOf('}');
    if (a < 0 || b < a) throw new Error('the model did not send back the right format');
    const res = JSON.parse(txt.slice(a, b + 1));
    if (!orRunning.has(job.id)) return;
    setPending(pendingJobs().filter(j => j.id !== job.id));
    await takeResult({ ...pendingJobs().find(j => j.id === job.id), id: job.id, kind: job.kind, via: model, ...meta }, res);
    render();
  } catch (e) {
    if (!orRunning.has(job.id)) return;
    setPending(pendingJobs().filter(j => j.id !== job.id));
    if (meta?.taleId) deskPatch(meta.taleId, { job: null });
    toast(model.split('/').pop() + ' failed: ' + e.message);
    render();
  } finally { orRunning.delete(job.id); }
}

async function queueJob(job, meta) {
  const tl = jobTale(meta);
  const spicy = (tl?.spicy || (tl && deskGet(tl.id).spicy)) && ['outline', 'check', 'canon', 'summary'].includes(job.kind);
  if (spicy) {
    if (!orCfg()) { toast('this tale is spicy: add your openrouter key in settings first'); location.hash = '#/settings'; return false; }
    runOpenRouter(job, meta); return true;
  }
  const c = connector();
  if (!c) { toast('connect claude first: settings → claude connector'); location.hash = '#/settings'; return false; }
  try {
    const r = await fetch(apiBase(c) + '/job', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(job) });
    if (!r.ok) throw new Error('the connector said ' + r.status);
  } catch (e) { toast("couldn't reach the connector: " + e.message); return false; }
  setPending([...pendingJobs().filter(j => j.id !== job.id), { id: job.id, kind: job.kind, ...meta }]);
  startPolling();
  return true;
}
async function cancelJob(id) {
  orRunning.delete(id);
  setPending(pendingJobs().filter(j => j.id !== id));
  const c = connector();
  if (c) try { await fetch(apiBase(c) + '/job/' + encodeURIComponent(id), { method: 'DELETE' }); } catch {}
}

// pick up Claude's answers
let pollTimer = null;
function startPolling() { if (!pollTimer) pollTimer = setInterval(pollJobs, 3000); pollJobs(); }
async function pollJobs() {
  const jobs = pendingJobs(), c = connector();
  if (!jobs.filter(j => !j.via).length || !c) { clearInterval(pollTimer); pollTimer = null; return; }
  if (document.hidden) return;
  for (const j of jobs.filter(j => !j.via)) {
    let res;
    try { res = await (await fetch(apiBase(c) + '/result/' + encodeURIComponent(j.id))).json(); } catch { return; }
    if (!res || res.pending || res.kind !== j.kind) continue;
    setPending(pendingJobs().filter(x => x.id !== j.id));
    try { await fetch(apiBase(c) + '/result/' + encodeURIComponent(j.id), { method: 'DELETE' }); } catch {}
    await takeResult(j, res);
  }
}
async function takeResult(j, res) {
  if (j.kind === 'outline') {
    const list = v => (Array.isArray(v) ? v : []).map(String).filter(Boolean);
    const beats = (res.beats || []).map(b => {
      let title = String(b.title || b.beat || ''), body = String(b.body || '');
      if (!body && title.includes('\n')) { body = title.slice(title.indexOf('\n') + 1); title = title.slice(0, title.indexOf('\n')); }
      return { beat: title.replace(/^#+\s*/, '').replace(/^\*\*(.*)\*\*$/, '$1').replace(/^\d+[.)]\s*/, ''), body, points: list(b.points), done: false };
    });
    deskPatch(j.taleId, { job: null, outline: beats, outlineChecks: list(res.checks), outlineIntro: String(res.intro || ''), outlineNote: res.note || '', step: 'write' });
    toast((j.via ? j.via.split('/').pop() : 'claude') + ' sent the outline');
  }
  if (j.kind === 'check') {
    const d = deskGet(j.taleId);
    const sp = splitAdditions(res);
    deskPatch(j.taleId, { job: null, step: 'check', before: j.draft, fixes: placeFixes(j.draft, res.fixes || [], sp.adds), fixNote: sp.note || '', feedback: '', fixNotes: sp.notes, addsParsed: true, addsV: 4, animated: false });
    toast(res.fixes?.length ? `${j.via ? j.via.split('/').pop() : 'claude'} found ${res.fixes.length} thing${res.fixes.length === 1 ? '' : 's'} to fix` : 'claude found nothing to fix');
    void d;
  }
  if (j.kind === 'canon') {
    const t = store.get('tales', j.taleId);
    if (t) {
      const x = structuredClone(t);
      const have = new Set([...(x.canon || []), ...(x.canonPending || [])].map(c => c.fact.toLowerCase().trim()));
      const fresh = (res.facts || []).filter(f => f.fact && !have.has(String(f.fact).toLowerCase().trim()))
        .map(f => ({ id: store.uid('canon'), category: CANON_CATS.includes(f.category) ? f.category : 'other', fact: String(f.fact), thread: j.thread || '', at: Date.now() }));
      x.canonPending = [...(x.canonPending || []), ...fresh];
      await store.save('tales', x);
      if (fresh.length) toast(`${fresh.length} canon suggestion${fresh.length === 1 ? '' : 's'} for ${t.name}`);
    }
  }
  if (j.kind === 'summary') {
    const c = store.get('threads', j.threadId), text = String(res.description || '').trim();
    if (c && text) {
      const x = structuredClone(c);
      if (String(x.description || '').trim()) x.descSuggestion = text; else x.description = text;
      await store.save('threads', x);
      toast(`claude wrote what happens in "${c.name}"`);
    }
  }
  if (j.kind === 'charq') {
    const qs = (res.questions || []).map(String).filter(Boolean);
    deskPatch(j.ccId, { job: null, questions: qs, answers: qs.map(() => ''), qNote: String(res.note || ''), step: 'questions' });
    toast('claude sent ' + qs.length + ' questions');
  }
  if (j.kind === 'chars') {
    const d = deskGet(j.ccId), ticks = d.ticks || {}, old = d.basics || {};
    const basics = { ...(res.basics || {}) };
    Object.keys(ticks).forEach(k => { if (ticks[k] && k in old) basics[k] = old[k]; });
    if (Array.isArray(basics.stats)) basics.stats = basics.stats.map(r => `${r.k}: ${r.v}`).join('\n');
    const outlines = { ...(d.outlines || {}), ...(res.outlines || {}) };
    ['personality', 'biography'].forEach(k => { if (ticks['outline-' + k] && d.outlines?.[k]) outlines[k] = d.outlines[k]; });
    deskPatch(j.ccId, { job: null, names: ticks.name ? d.names : (res.names || d.names || []), basics: { ...old, ...basics }, outlines, sheetNote: String(res.note || ''), comments: {}, feedback: '', step: d.step === 'write' ? 'write' : 'basics' });
    toast('claude sent the sheet');
  }
  if (j.kind === 'voice') {
    const m = store.get('muses', j.museId);
    if (m) { await store.save('muses', { ...structuredClone(m), voice: { ...(m.voice || {}), ...(res.card || {}) } }); toast('voice card drafted'); }
  }
  if (parse().page === 'desk' || parse().page === 'create') render();
}

// match each fix to its spot in the draft, in reading order, without overlaps
// claude's notes titled "Add after: …" (or res.additions) become optional additions
function splitAdditions(res) {
  const adds = [], notes = [];
  (res.notes || []).forEach(n => { const m = String(n.title || '').match(/^\s*add after:\s*(.+)$/i); if (m) adds.push({ after: m[1].trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, ''), text: String(n.body || '').trim() }); else notes.push({ title: String(n.title || ''), body: String(n.body || '') }); });
  (res.additions || []).forEach(a => adds.push({ after: String(a.after || ''), text: String(a.text || '').trim(), why: String(a.why || '') }));
  // suggestions written inside a note, like: **after "the words":** what it adds. "the sentence to add."
  const pull = txt => {
    const src = String(txt || ''); let found = 0;
    const parts = src.split(/(?=(?:^|\s)-\s+\*\*|\n\s*[-*]\s+|#+\s)/);
    const keep = parts.filter(part => {
      const m = part.match(/^\s*[-*]?\s*\*{0,2}\s*(after|before)\s+["“]([^"”]{3,}?)["”]([^:\n]*?):\s*\*{0,2}\s*([\s\S]*)$/i);
      if (!m) return true;
      const body = m[4].trim(), q = body.search(/["“]/);
      if (q < 0) return true;
      const why = body.slice(0, q).trim().replace(/[.:]\s*$/, '');
      let text = body.slice(q).trim();
      if (/^["“][^"”]*["”]\.?$/.test(text)) text = text.replace(/^["“]|["”]\.?$/g, '');
      else text = text.replace(/^["“]([^"”]*)["”]/, (x, inner) => /^[A-Za-z]/.test(inner) && /[.!?]$/.test(inner) && !/^(and|but|so|or)\b/i.test(inner) ? inner : x);
      adds.push({ after: m[2].trim(), text, why, before: m[1].toLowerCase() === 'before' }); found++;
      return false;
    });
    return found ? keep.join('').replace(/#+\s*places that could use more\s*/i, '').trim() : src;
  };
  const pullHeads = txt => {
    const lines = String(txt || '').split('\n'), keep = []; let cur = null;
    const head = l => l.match(/^\s*(?:#+\s*|\*\*\s*)?add (after|before):\s*(.+?)\s*(?:\*\*)?\s*$/i);
    const isHead = l => /^\s*(#+\s|\*\*[^*]+\*\*\s*$)/.test(l);
    for (const l of lines) {
      const m = head(l);
      if (m) { if (cur) adds.push(cur); cur = { after: m[2].replace(/\*+/g, '').trim().replace(/^["“'‘]+|["”'’]+$/g, ''), text: '', why: '', before: m[1].toLowerCase() === 'before' }; continue; }
      if (cur && isHead(l)) { adds.push(cur); cur = null; }
      if (cur) { if (l.trim()) cur.text = (cur.text ? cur.text + ' ' : '') + l.trim(); } else keep.push(l);
    }
    if (cur) adds.push(cur);
    return keep.join('\n').trim();
  };
  notes.forEach(n => { n.body = pull(pullHeads(n.body)); });
  const note = pull(pullHeads(res.note));
  return { adds: adds.filter(a => a.after && a.text), notes: notes.filter(n => (n.title || n.body) && String(n.body).replace(/[\s*#-]/g, '')), note };
}
function placeFixes(text, fixes, adds = []) {
  const out = []; let used = [];
  fixes.forEach(f => {
    const find = String(f.find || ''); if (!find) return;
    let at = -1, from = 0;
    while ((at = text.indexOf(find, from)) >= 0 && used.some(([a, b]) => at < b && at + find.length > a)) from = at + 1;
    if (at >= 0) used.push([at, at + find.length]);
    out.push({ find, replace: String(f.replace ?? ''), kind: f.kind || 'other', why: String(f.why || ''), at });
  });
  adds.forEach(a => {
    let at = text.indexOf(a.after);
    if (at < 0) at = text.toLowerCase().indexOf(a.after.toLowerCase());
    if (at >= 0) {
      if (!a.before) {
        at += a.after.length;
        while (at < text.length && /[.!?…,;:"'”’*)\]]/.test(text[at])) at++;
        // the words may end mid-sentence: carry on to the end of that sentence
        if (!/[.!?…]["'”’*)\]]*$/.test(text.slice(Math.max(0, at - 4), at))) {
          const m = /[.!?…]["'”’*)\]]*(?=\s|$)/.exec(text.slice(at));
          const nl = text.indexOf('\n', at);
          at = m && (nl < 0 || at + m.index < nl) ? at + m.index + m[0].length : (nl < 0 ? text.length : nl);
        }
      }
      else while (at > 0 && /["'“‘*(]/.test(text[at - 1])) at--;
    }
    // never drop a sentence into the middle of dialogue: if the spot is inside quotes, it goes at the end of that paragraph
    let toEnd = false;
    if (at >= 0) {
      const start = text.lastIndexOf('\n', at - 1) + 1, seg = text.slice(start, at);
      const straight = (seg.match(/"/g) || []).length, open = (seg.match(/“/g) || []).length - (seg.match(/”/g) || []).length;
      const afterQuote = /["”]\s*$/.test(seg) && (seg.match(/"/g) || []).length % 2 === 0 && /\S/.test(text.slice(at, text.indexOf('\n', at) < 0 ? text.length : text.indexOf('\n', at)));
      if (straight % 2 === 1 || open > 0 || afterQuote) { const e = text.indexOf('\n', at); at = e < 0 ? text.length : e; while (at > start && /\s/.test(text[at - 1])) at--; toEnd = true; }
    }
    if (at >= 0 && toEnd) { out.push({ find: '', replace: ' ' + a.text, kind: 'add', why: a.why || '', after: a.after, before: !!a.before, moved: true, text: a.text, at, off: true }); return; }
    if (at >= 0) { const inside = used.find(([x, y]) => at > x && at < y); if (inside) at = a.before ? inside[0] : inside[1]; }
    out.push({ find: '', replace: a.before ? a.text + ' ' : (/^[\s\n]/.test(a.text) ? '' : ' ') + a.text, kind: 'add', why: a.why || '', after: a.after, before: !!a.before, text: a.text, at, off: true });
  });
  return out.sort((a, b) => (a.at < 0) - (b.at < 0) || a.at - b.at || (a.kind === 'add') - (b.kind === 'add'));
}
function applyFixes(text, fixes) {
  let s = '', i = 0;
  fixes.filter(f => f.at >= 0 && !f.off).forEach(f => { s += text.slice(i, f.at) + f.replace; i = f.at + f.find.length; });
  return s + text.slice(i);
}
// the check view: old words struck through in red, new ones typed in green
function fixHtml(text, fixes, upto = Infinity, typed = Infinity) {
  let s = '', i = 0, k = 0;
  fixes.filter(f => f.at >= 0).forEach(f => {
    s += esc(text.slice(i, f.at));
    if (f.kind === 'add') s += f.off ? '' : `<ins class="addin">${esc(f.replace)}</ins>`;
    else if (k < upto) s += f.off ? `<span class="fixoff" title="you turned this fix off">${esc(f.find)}</span>` : `<del>${esc(f.find)}</del><ins>${esc(f.replace)}</ins>`;
    else if (k === upto) s += `<del>${esc(f.find)}</del><ins>${esc(f.replace.slice(0, typed))}</ins><span class="caret"></span>`;
    else s += esc(f.find);
    i = f.at + f.find.length; k++;
  });
  return (s + esc(text.slice(i))).replace(/\n/g, '<br>');
}
// the box of things claude suggests adding: tick one and it appears in gold in the text
function addsBox(d, id) {
  const adds = (d.fixes || []).map((f, n) => ({ f, n })).filter(({ f }) => f.kind === 'add');
  if (!adds.length) return '';
  return `<div class="pane fixes adds"><div class="lbl">things you could add</div><p class="muted" style="margin:4px 0 8px">tick one and it goes into the text in gold, after the words shown. ticked ones are kept with your fixes; you can still edit them after.</p>
    <ol class="fixlist">${adds.map(({ f, n }) => `<li class="${f.off ? 'off' : ''}"><label class="fixtick"><input type="checkbox" data-act="fixtoggle" data-id="${esc(id)}" data-i="${n}"${f.off ? '' : ' checked'}${f.at < 0 ? ' disabled' : ''} aria-label="Add this"><span class="lbl">add</span></label><span><span class="muted">${f.moved ? 'at the end of the paragraph with ' : ''}${f.before ? 'before' : 'after'} “${f.before ? '' : '…'}${esc(f.before ? f.after.slice(0, 60) : f.after.slice(-60))}${f.before ? '…' : ''}”</span><br><span class="addtxt">${esc(f.text)}</span>${f.why ? `<br><span class="muted">${esc(f.why)}</span>` : ''}</span><span class="muted">${f.at < 0 ? "couldn't find where this goes" : ''}</span></li>`).join('')}</ol></div>`;
}
let fixAnim = null;
function animateFixes(id) {
  const d = deskGet(id), el = $('#fixview');
  if (!el || d.animated) return;
  clearInterval(fixAnim);
  const placed = d.fixes.filter(f => f.at >= 0);
  let k = 0, typed = 0, pause = 6;
  fixAnim = setInterval(() => {
    if (!document.body.contains(el)) { clearInterval(fixAnim); return; }
    if (k >= placed.length) { clearInterval(fixAnim); el.innerHTML = fixHtml(d.before, d.fixes); deskPatch(id, { animated: true }); return; }
    if (pause > 0) { pause--; } else if (typed < placed[k].replace.length) { typed++; } else { k++; typed = 0; pause = 6; }
    el.innerHTML = fixHtml(d.before, d.fixes, k, typed);
    document.querySelectorAll('.fixlist li').forEach((li, n) => li.classList.toggle('done', n < k));
  }, 45);
}

function waitingCard(d, kind) {
  if (!d.job || d.job.kind !== kind) return '';
  const orj = pendingJobs().find(j => j.id === d.job.id && j.via);
  if (orj) return `<div class="waiting"><span class="lbl">🌶 writing with ${esc(orj.via.split('/').pop())}</span><p>this tale is spicy, so it goes through your openrouter key. it fills in here by itself in a moment.</p><div class="head"><span class="grow"></span><button class="add" type="button" data-act="deskcancel" data-id="${esc(d.taleId)}">cancel</button></div></div>`;
  return `<div class="waiting"><span class="lbl">✦ waiting for claude</span>
    <p>in a claude chat, say <q>${ASK}</q>. this updates by itself when claude answers.</p>
    <div class="head"><button class="add" type="button" data-act="copy" data-text="${ASK}">copy that</button><a class="add" href="https://claude.ai/new" target="_blank" rel="noopener">open claude ›</a><span class="grow"></span><button class="add" type="button" data-act="deskcancel" data-id="${esc(d.taleId || '')}">cancel</button></div></div>`;
}

function vDesk(id) {
  const t = store.get('tales', id);
  if (!t) return notFound();
  const x = deskCtx(t);
  const d = { ...deskGet(id), taleId: id };
  const step = d.step || 'plan';
  const them = firstName(x.them) || x.p?.name || 'their';
  const mine = firstName(x.muse) || 'my muse';
  const reply = x.theirs;
  const starterHtml = `<div class="lbl">a fresh start · ${esc(x.ch ? ROMAN(x.chs.indexOf(x.ch) + 1) + '. ' + x.ch.name : '')}</div><h2 class="t desk-h">a new scene.</h2>
    <p class="muted">this thread has no posts yet, so you're writing the opener.${x.ch?.description ? ' what you planned for it:' : ''}</p>${x.ch?.description ? `<div class="just">${paras(x.ch.description)}</div>` : ''}
    ${x.prevEnd.length ? `<div class="lbl" style="margin-top:16px">where the last thread ended · ${esc(x.prevEnd[0].thread)}</div>${x.prevEnd.map(p => `<div class="lbl" style="margin-top:10px">${esc(p.who === 'me' ? mine : them)}</div><div class="desk-reply">${tr.toHtml(p.text)}</div>`).join('')}`
      : `${t.description ? `<div class="lbl" style="margin-top:16px">the tale</div><div class="just">${paras(t.description)}</div>` : ''}${t.sofar ? `<div class="lbl" style="margin-top:12px">so far</div><div class="just">${paras(t.sofar)}</div>` : ''}`}`;
  const replyHtml = x.starter ? starterHtml : reply ? `<div class="lbl">${esc([x.p?.name, x.them?.name, reply.thread, ago(reply.date)].filter(Boolean).join(' · '))}</div><h2 class="t desk-h">${esc(them)}'s reply.</h2><div class="desk-reply">${tr.toHtml(reply.text)}</div>`
    : `<h2 class="t desk-h">their reply.</h2><p class="empty">no post from them yet. paste their reply into the thread first.</p>${x.ch ? `<button class="btn" type="button" data-act="addpost" data-id="${esc(x.ch.id)}">+ add their post</button>` : ''}`;
  const stepBtn = (s, n) => `<button class="tab${step === s ? ' on' : ''}" type="button" data-act="deskstep" data-id="${esc(id)}" data-step="${s}">${n}. ${s}</button>`;
  const top = `<div class="desk-top"><h1 class="t">writing desk.</h1><span class="muted">${esc(t.name)}${x.ch ? ' · ' + esc(ROMAN(x.chs.indexOf(x.ch) + 1) + '. ' + x.ch.name) : ''} · ${esc(TURNS[t.turn || ''])}</span>${t.spicy ? `<span class="chip" title="the whole tale is spicy">🌶 ${esc((orCfg()?.model || 'openrouter').split('/').pop())}</span>` : `<button class="btn${d.spicy ? ' solid' : ''}" type="button" data-act="deskspicy" data-id="${esc(id)}" aria-pressed="${d.spicy ? 'true' : 'false'}" title="send this reply's outline and check to your openrouter model">🌶 ${d.spicy ? esc((orCfg()?.model || 'openrouter').split('/').pop()) : 'spicy reply'}</button>`}<span class="grow"></span>${stepBtn('plan', 1)}${stepBtn('write', 2)}${d.fixes ? stepBtn('check', 3) : ''}${d.plan || d.outline || d.draft || d.job || d.fixes ? `<button class="btn" type="button" data-act="deskclear" data-id="${esc(id)}">clear desk</button>` : ''}<a class="btn" href="${href('tales', id)}">‹ back to the tale</a></div>
    ${connector() ? '' : '<p class="waiting">claude isn\'t connected yet. the desk works without it; to get outlines and checks, set up the connector in <a href="#/settings">settings</a>.</p>'}`;

  if (step === 'plan') {
    const theirParas = reply ? paraCount(reply.text) : 0;
    return top + `<div class="desk-grid">
      <article class="pane desk-scroll">${replyHtml}</article>
      <aside class="pane desk-stick"><div class="lbl">${esc(mine)}</div><h2 class="t desk-h">what should happen.</h2>
        <p class="muted">${x.starter ? 'where and when it opens, who is there, what you want set up for ' + esc(them) + ' to react to.' : 'scroll ' + esc(them) + '\'s reply and talk.'} tap the mic to start and stop.</p>
        <div class="dict"><textarea class="desk-live" data-desk="plan" data-id="${esc(id)}" placeholder="${x.starter ? 'where does the scene open? what is ' + esc(mine) + ' doing? what should ' + esc(them) + ' walk into?' : 'what does ' + esc(mine) + ' do, feel, say? where should it end?'}">${esc(d.plan || '')}</textarea>
        <button class="mic" type="button" data-act="dictate" aria-pressed="false" aria-label="Dictate">🎙</button></div>
        <div class="listening" hidden>● listening</div>
        <label class="lbl" style="display:flex;gap:10px;align-items:center;margin-top:12px">length
          <select class="desk-live" data-desk="length" data-id="${esc(id)}">${LENGTHS.map(l => `<option${(d.length || LENGTHS[0]) === l ? ' selected' : ''}>${esc(l === 'match theirs' && theirParas ? `match theirs (${theirParas} paragraph${theirParas === 1 ? '' : 's'})` : l)}</option>`).join('')}</select></label>
        <button class="btn solid wide" type="button" data-act="deskoutline" data-id="${esc(id)}"${d.job ? ' disabled' : ''}>✦ outline with claude</button>
        ${waitingCard(d, 'outline')}
        <button class="add" type="button" data-act="deskstep" data-id="${esc(id)}" data-step="write" style="margin-top:10px">skip, just write</button>
      </aside></div>`;
  }

  const checks = d.outlineChecks || [];
  const outline = (d.outline || []).length ? `<div class="outline-scroll">${d.outlineIntro ? `<p class="muted">${esc(d.outlineIntro)}</p>` : ''}<ol class="beats">${d.outline.map((b, i) => `<li class="${b.done ? 'done' : ''}"><label><input type="checkbox" data-act="beatdone" data-id="${esc(id)}" data-i="${i}"${b.done ? ' checked' : ''}><span class="bt"><span class="bn">${i + 1}.</span> ${esc(b.beat)}</span></label>
      ${b.body ? `<div class="bbody">${miniMd(b.body)}</div>` : ''}
      ${(b.points || []).length ? `<ul class="bpts">${b.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
</li>`).join('')}</ol>
    ${checks.length ? `<div class="bchecks"><span class="lbl">things to keep straight</span><ul>${checks.map(c => `<li>${miniInline(c)}</li>`).join('')}</ul></div>` : ''}
    ${d.outlineNote ? `<p class="muted">${esc(d.outlineNote)}</p>` : ''}</div>`
    : '<p class="empty">no outline yet.</p>';
  const v = x.muse?.voice || {};
  const VOICE = [['talks', 'how they talk'], ['habits', 'words & habits'], ['never', 'never says'], ['tells', 'tells (lying, upset)'], ['calls', 'what they call people']];
  const side = `<aside class="desk-side">
    <div class="pane"><div class="lbl">claude's outline</div><h2 class="t desk-h">the beats.</h2>${outline}
      <p class="muted" style="margin-top:8px">notes and options only. you write the post.</p>
      <button class="add" type="button" data-act="deskstep" data-id="${esc(id)}" data-step="plan">‹ change the plan</button></div>
    <details class="pane voice"><summary class="lbl">voice card: ${esc(mine)}</summary>
      ${x.muse ? VOICE.map(([k, l]) => `<label><span class="lbl">${l}</span><input type="text" data-voice="${k}" data-muse="${esc(x.muse.id)}" value="${esc(v[k] || '')}"></label>`).join('') + `<button class="add" type="button" data-act="deskvoice" data-id="${esc(id)}">✦ ask claude to draft it</button>` : '<p class="muted">link this tale to a pairing to get a voice card.</p>'}
    </details></aside>`;
  const drawer = `<div class="drawer" id="replydrawer" hidden><div class="head"><span class="grow"></span><button class="add" type="button" data-act="deskreply">close ✕</button></div>${replyHtml}</div>`;

  if (step === 'check' && d.fixes && !d.addsParsed) {
    const sp = splitAdditions({ note: d.fixNote, notes: d.fixNotes || [] });
    const extra = placeFixes(d.before, [], sp.adds);
    d.fixes = [...d.fixes, ...extra].sort((a, b) => (a.at < 0) - (b.at < 0) || a.at - b.at || (a.kind === 'add') - (b.kind === 'add'));
    d.fixNote = sp.note; d.fixNotes = sp.notes; d.addsParsed = true;
    deskPatch(id, { fixes: d.fixes, fixNote: d.fixNote, fixNotes: d.fixNotes, addsParsed: true });
  }
  if (step === 'check' && d.fixes && d.addsV !== 4) {
    const sp = splitAdditions({ note: d.fixNote, notes: d.fixNotes || [] });
    d.fixNote = sp.note; d.fixNotes = sp.notes;
    const olds = [...d.fixes.filter(f => f.kind === 'add'), ...sp.adds.filter(a => !d.fixes.some(f => f.kind === 'add' && f.text === a.text)).map(a => ({ ...a, off: true }))];
    const fresh = placeFixes(d.before, [], olds.map(f => ({ after: f.after, text: f.text, why: f.why, before: f.before }))).map((f, i) => ({ ...f, off: olds[i] ? olds[i].off : true }));
    d.fixes = [...d.fixes.filter(f => f.kind !== 'add'), ...fresh].sort((a, b) => (a.at < 0) - (b.at < 0) || a.at - b.at || (a.kind === 'add') - (b.kind === 'add'));
    d.addsV = 4; deskPatch(id, { fixes: d.fixes, fixNote: d.fixNote, fixNotes: d.fixNotes, addsV: 4 });
  }
  if (step === 'check' && d.fixes) {
    const after = applyFixes(d.before, d.fixes);
    return top + `<div class="desk-grid write">
      <div><div class="head"><span class="lbl">✦ ${d.animated ? 'claude\'s fixes' : 'fixing as you watch'}</span><span class="muted">red: taken out · green: put in</span><span class="grow"></span><button class="btn" type="button" data-act="deskreply">${esc(them)}'s reply ▸</button></div>
        <div class="desk-ed fixview" id="fixview">${d.animated ? fixHtml(d.before, d.fixes) : esc(d.before).replace(/\n/g, '<br>')}</div>
        <div class="pane fixes"><div class="lbl">what claude found</div>${d.fixes.length ? `<p class="muted" style="margin:4px 0 8px">untick any fix you don't want. only the ticked ones are kept.</p><ol class="fixlist">${d.fixes.map((f, n) => f.kind === 'add' ? '' : `<li class="${d.animated ? 'done' : ''}${f.off ? ' off' : ''}"><label class="fixtick"><input type="checkbox" data-act="fixtoggle" data-id="${esc(id)}" data-i="${n}"${f.off ? '' : ' checked'}${f.at < 0 ? ' disabled' : ''} aria-label="Keep this fix"><span class="lbl">${esc(f.kind)}</span></label><span>${esc(f.why)}</span><span class="muted">${f.at < 0 ? "couldn't find it in the draft" : ''}</span></li>`).join('')}</ol>` : '<p>nothing to fix. it reads clean.</p>'}${d.fixNote ? `<div class="bbody fixnote" style="margin-left:0">${miniMd(d.fixNote)}</div>` : ''}</div>
        ${addsBox(d, id)}
        ${(d.fixNotes || []).length ? `<div class="pane fixes">${d.fixNotes.map(n => `<div class="fixnote"><div class="lbl">${esc(n.title)}</div><div class="bbody">${miniMd(n.body)}</div></div>`).join('')}</div>` : ''}
        <details class="desk-ask"${d.feedback ? ' open' : ''}><summary class="lbl">✦ tell claude what to change and send it back</summary><textarea class="desk-live" data-desk="feedback" data-id="${esc(id)}" rows="3" aria-label="Feedback for Claude" placeholder="e.g. keep her side of the google translate in english, she doesn't speak french. the clerk can answer in french with the english in brackets.">${esc(d.feedback || '')}</textarea><button class="btn" type="button" data-act="deskrecheck" data-id="${esc(id)}"${d.job ? ' disabled' : ''} style="margin-top:8px">send back to claude</button></details>
        ${waitingCard(d, 'check')}
        <div class="head desk-acts"><button class="btn" type="button" data-act="deskkeep" data-id="${esc(id)}" data-which="after">keep the ticked fixes</button><button class="btn" type="button" data-act="deskkeep" data-id="${esc(id)}" data-which="before">undo the fixes</button><span class="grow"></span>
          <button class="btn" type="button" data-act="discord" data-text="${esc(after)}">copy for discord</button><button class="btn solid" type="button" data-act="desksave" data-id="${esc(id)}" data-which="after">save to thread · i replied</button></div>
      </div>${side}</div>${drawer}`;
  }

  return top + `<div class="desk-grid write">
    <div><div class="head">${x.starter ? `<span class="chip">the opener</span>` : `<button class="btn" type="button" data-act="deskreply">${esc(them)}'s reply ▸</button>`}<span class="muted">opens beside the page; your writing stays put</span><span class="grow"></span><span class="muted" id="wc">${words(d.draft)} words${reply ? ` · theirs: ${words(reply.text)}` : ''}</span></div>
      <div class="dict draft-dict"><textarea class="desk-live desk-ed" data-desk="draft" data-id="${esc(id)}" placeholder="write ${esc(mine)}'s reply here…">${esc(d.draft || '')}</textarea>
      <button class="mic" type="button" data-act="dictate" data-target="[data-desk=draft]" aria-pressed="false" aria-label="Dictate into the reply">🎙</button></div>
      ${(d.lastNotes || []).length ? `<details class="desk-ask lastnotes" open><summary class="lbl">✦ from your last check (${d.lastNotes.length})</summary>${d.lastNotes.map(n => `<div class="fixnote"><div class="lbl">${esc(n.title)}</div><div class="bbody">${miniMd(n.body)}</div></div>`).join('')}<button class="add" type="button" data-act="desknotesclear" data-id="${esc(id)}" style="margin-top:8px">clear these</button></details>` : ''}
      ${waitingCard(d, 'check')}
      <details class="desk-ask"${d.ask ? ' open' : ''}><summary class="lbl">✦ ask claude something with the check</summary><textarea class="desk-live" data-desk="ask" data-id="${esc(id)}" rows="3" aria-label="Question for Claude" placeholder="e.g. i'm not sure about the paragraph that starts 'there was a strange lightness'. how could it be better?">${esc(d.ask || '')}</textarea></details>
      <div class="head desk-acts"><button class="btn" type="button" data-act="deskcheck" data-id="${esc(id)}"${d.job ? ' disabled' : ''}>✦ check for errors &amp; inconsistencies</button><span class="grow"></span>
        <button class="btn" type="button" data-act="deskcopy" data-id="${esc(id)}">copy for discord</button><button class="btn solid" type="button" data-act="desksave" data-id="${esc(id)}">save to thread · i replied</button></div>
    </div>${side}</div>${drawer}`;
}

document.addEventListener('focusout', () => setTimeout(() => { if (deferred && !document.activeElement?.classList?.contains('desk-live')) render(); }, 0));
// typing on the desk saves to this browser straight away
document.addEventListener('input', e => {
  const cc = e.target.closest?.('[data-cc]');
  if (cc) {
    const d = deskGet(cc.dataset.id), [k, sub] = cc.dataset.cc.split('.');
    if (sub === undefined) deskPatch(cc.dataset.id, { [k]: cc.value });
    else if (k === 'answers') { const a = [...(d.answers || [])]; a[Number(sub)] = cc.value; deskPatch(cc.dataset.id, { answers: a }); }
    else deskPatch(cc.dataset.id, { [k]: { ...(d[k] || {}), [sub]: cc.value } });
    if (k === 'personality' || k === 'bio') { const wc = $('#ccwc'); if (wc) wc.textContent = words(cc.value) + ' words'; }
    if (k === 'comments') { const any = Object.values({ ...(d.comments || {}), [sub]: cc.value }).some(v => String(v).trim()); document.querySelectorAll('[data-act=ccredo]').forEach(b => { b.disabled = !any || !!d.job; }); }
    return;
  }
  const el = e.target.closest?.('[data-desk]');
  if (el) {
    const d = deskPatch(el.dataset.id, { [el.dataset.desk]: el.value });
    if (el.dataset.desk === 'draft') { const wc = $('#wc'); if (wc) wc.textContent = wc.textContent.replace(/^\d+ words/, words(d.draft) + ' words'); }
  }
});
document.addEventListener('change', async e => {
  const el = e.target;
  if (el.dataset?.ccuse) { const d = deskGet(el.dataset.id); deskPatch(el.dataset.id, { use: { ...(d.use || { notes: true, prefs: true }), [el.dataset.ccuse]: el.checked } }); return; }
  if (el.matches?.('[data-ccphoto]') && el.files?.[0]) { const img = await store.addImage(el.files[0], 1200); deskPatch(el.dataset.id, { fcImg: img }); render(); return; }
  if (el.dataset?.desk === 'length') deskPatch(el.dataset.id, { length: el.value.replace(/ \(.*\)$/, '') });
  if (el.dataset?.voice) {
    const m = store.get('muses', el.dataset.muse);
    if (m) await store.save('muses', { ...structuredClone(m), voice: { ...(m.voice || {}), [el.dataset.voice]: el.value } });
  }
});

// dictation into the plan (the browser's own speech-to-text)
let rec = null;
// ---------- voice: whisper through groq or openrouter, or the browser's own ----------
const voiceCfg = () => { try { const v = JSON.parse(ls.get('gl.voice')); return v && v.key ? v : null; } catch { return null; } };
const VOICE_DEF = { groq: 'whisper-large-v3-turbo', openrouter: 'openai/whisper-large-v3-turbo' };
let recorder = null;
function micTarget(btn) { return $(btn.dataset.target || '[data-desk=plan]'); }
function addText(ta, text) {
  text = String(text || '').trim(); if (!text) return;
  ta.value = (ta.value ? ta.value.replace(/\s+$/, '') + ' ' : '') + text;
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}
async function transcribe(blob, v) {
  const lang = (v.lang || 'en').trim();
  if (v.provider === 'openrouter') {
    const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
    const res = await fetch('https://openrouter.ai/api/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + v.key, 'Content-Type': 'application/json', 'X-Title': 'Ghostlight' },
      body: JSON.stringify({ model: v.model || VOICE_DEF.openrouter, input_audio: { data: b64, format: (blob.type.split('/')[1] || 'webm').split(';')[0] }, ...(lang ? { language: lang } : {}) }) });
    if (!res.ok) throw new Error(res.status + ' ' + (await res.text()).slice(0, 160));
    return (await res.json()).text;
  }
  const fd = new FormData();
  fd.append('file', blob, 'voice.' + ((blob.type.split('/')[1] || 'webm').split(';')[0]));
  fd.append('model', v.model || VOICE_DEF.groq);
  if (lang) fd.append('language', lang);
  fd.append('response_format', 'json');
  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + v.key }, body: fd });
  if (!res.ok) throw new Error(res.status + ' ' + (await res.text()).slice(0, 160));
  return (await res.json()).text;
}
async function toggleWhisper(btn, v) {
  const state = on => { document.querySelectorAll(`.mic[data-target="${btn.dataset.target || ''}"], .mic:not([data-target])`).forEach(b => { if ((b.dataset.target || '') === (btn.dataset.target || '')) { b.classList.toggle('on', on === 'rec'); b.classList.toggle('busy', on === 'busy'); b.setAttribute('aria-pressed', String(on === 'rec')); } }); const l = $('.listening'); if (l) { l.hidden = !on; l.textContent = on === 'busy' ? '● writing it down…' : '● listening'; } };
  if (recorder) { recorder.stop(); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { toast('the browser blocked the microphone'); return; }
  const chunks = [], mr = new MediaRecorder(stream);
  recorder = mr; state('rec');
  mr.ondataavailable = e => e.data.size && chunks.push(e.data);
  mr.onstop = async () => {
    stream.getTracks().forEach(t => t.stop()); recorder = null; state('busy');
    try {
      const text = await transcribe(new Blob(chunks, { type: mr.mimeType || 'audio/webm' }), v);
      const ta = micTarget(btn); if (ta) addText(ta, text);
    } catch (err) { toast('transcription failed: ' + err.message); }
    state(false);
  };
  mr.start();
}

function toggleDictation(btn) {
  const v = voiceCfg();
  if (v && window.MediaRecorder) return toggleWhisper(btn, v);
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('dictation needs chrome or edge'); return; }
  if (rec) { rec.stop(); return; }
  const ta = micTarget(btn);
  if (!ta) return;
  let base = ta.value;
  rec = new SR();
  rec.lang = /^en/i.test(navigator.language || '') ? navigator.language : 'en-GB';
  rec.continuous = true; rec.interimResults = true;
  const on = v => { btn.setAttribute('aria-pressed', String(v)); btn.classList.toggle('on', v); const l = $('.listening'); if (l) l.hidden = !v; };
  rec.onresult = ev => {
    let fin = '', live = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) fin += r[0].transcript; else live += r[0].transcript; }
    if (fin) base = (base ? base.replace(/\s+$/, '') + ' ' : '') + fin.trim();
    ta.value = base + (live ? ' ' + live.trim() : '');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  };
  rec.onerror = ev => { if (ev.error === 'not-allowed') toast('the browser blocked the microphone'); };
  rec.onend = () => { rec = null; on(false); ta.value = base; ta.dispatchEvent(new Event('input', { bubbles: true })); };
  try { rec.start(); on(true); } catch { rec = null; }
}

async function deskAction(act, a) {
  const id = a.dataset.id;
  if (act === 'dictate') return toggleDictation(a);
  if (act === 'deskreply') { const dr = $('#replydrawer'); if (dr) dr.hidden = !dr.hidden; return; }
  if (act === 'deskstep') { if (rec) rec.stop(); deskPatch(id, { step: a.dataset.step }); return render(); }
  if (act === 'beatdone') { const d = deskGet(id); d.outline[Number(a.dataset.i)].done = a.checked; deskSet(id, d); a.closest('li').classList.toggle('done', a.checked); return; }
  if (act === 'deskclear') {
    if (!confirm('clear this desk? the plan, outline and draft for this tale are wiped. nothing in the thread changes.')) return;
    if (rec) rec.stop();
    const d = deskGet(id); if (d.job) await cancelJob(d.job.id);
    setPending(pendingJobs().filter(j => !(j.taleId === id && (j.kind === 'outline' || j.kind === 'check'))));
    deskSet(id, {}); toast('desk cleared'); return render();
  }
  if (act === 'desknotesclear') { deskPatch(id, { lastNotes: [] }); return render(); }
  if (act === 'deskspicy') { const d = deskGet(id); deskPatch(id, { spicy: !d.spicy }); toast(d.spicy ? 'this reply goes to claude' : 'this reply goes to your openrouter model' + (orCfg() ? '' : '. add your key in settings')); return render(); }
  if (act === 'deskcancel') { const d = deskGet(id); if (d.job) await cancelJob(d.job.id); deskPatch(id, { job: null }); return render(); }
  if (act === 'fixtoggle') {
    const d = deskGet(id), f = d.fixes?.[Number(a.dataset.i)];
    if (!f) return;
    f.off = !a.checked; deskSet(id, d);
    a.closest('li').classList.toggle('off', f.off);
    const el = $('#fixview'); if (el && d.animated) el.innerHTML = fixHtml(d.before, d.fixes);
    const cp = $('.desk-acts [data-act=copy]'); if (cp) cp.dataset.text = applyFixes(d.before, d.fixes);
    return;
  }
  const t = store.get('tales', id), x = t && deskCtx(t);
  if (!t) return;
  if (act === 'deskoutline') {
    if (rec) rec.stop();
    const d = deskGet(id);
    if (!(d.plan || '').trim()) { toast('say or type what should happen first'); return; }
    const job = { id: store.uid('job'), kind: 'outline', ...deskBundle(t, x), their_post: x.theirs?.text || '', plan: d.plan,
      ...(x.starter ? { starter: true, starter_rules: "This is the opening post of a new thread: there is no reply from the partner to answer. Outline an opener from her plan: set the scene (where, when, the mood) through her character's eyes, show what her character is doing, thinking and feeling, and end on a clear hook her partner's character can walk into or react to. Use where the last thread ended (previous_thread_end) and the thread's own description for continuity. Never decide what the partner's character does, says or feels.", previous_thread_end: x.prevEnd.map(p => ({ who: p.who === 'me' ? (x.muse?.name || 'diana') : (x.them?.name || x.p?.name || 'partner'), text: p.text })), thread_plan: x.ch?.description || '' } : {}), length: (d.length || LENGTHS[0]) + (x.theirs ? ` (theirs is ${paraCount(x.theirs.text)} paragraphs, ${words(x.theirs.text)} words)` : '') };
    if (await queueJob(job, { taleId: id })) { deskPatch(id, { job: { id: job.id, kind: 'outline' } }); render(); }
  }
  if (act === 'deskcheck') {
    const d = deskGet(id);
    if (!(d.draft || '').trim()) { toast('write something first'); return; }
    const job = { id: store.uid('job'), kind: 'check', ...deskBundle(t, x), check_rules: CHECK_RULES, their_post: x.theirs?.text || '', draft: d.draft, ask: (d.ask || '').trim() };
    if (await queueJob(job, { taleId: id, draft: d.draft })) { deskPatch(id, { job: { id: job.id, kind: 'check' } }); render(); }
  }
  if (act === 'deskvoice') {
    if (!x.muse) return;
    const job = { id: store.uid('job'), kind: 'voice', character: x.muse.name, profile: [x.muse.personality, x.muse.bio, ...(x.muse.stats || []).map(s => `${s.k}: ${s.v}`)].filter(Boolean).join('\n\n').slice(0, 6000), current_card: x.muse.voice || {} };
    if (await queueJob(job, { taleId: id, museId: x.muse.id })) toast(`queued. in claude, say "${ASK}"`);
  }
  if (act === 'deskrecheck') {
    const d = deskGet(id), fb = (d.feedback || '').trim();
    if (!fb) { toast('write what claude should change first'); return; }
    const job = { id: store.uid('job'), kind: 'check', ...deskBundle(t, x), check_rules: CHECK_RULES, their_post: x.theirs?.text || '', draft: d.before, ask: (d.ask || '').trim(), feedback: fb,
      feedback_rules: "Diana read your last check (previous_fixes; the ones she unticked have off: true) and wrote feedback. Redo the check of the same draft following her feedback exactly. Keep the fixes she left ticked unless the feedback changes them, drop the ones she unticked unless the feedback asks for them back.",
      previous_fixes: d.fixes.map(f => ({ find: f.find, replace: f.replace, kind: f.kind, why: f.why, off: !!f.off })) };
    if (await queueJob(job, { taleId: id, draft: d.before })) { deskPatch(id, { job: { id: job.id, kind: 'check' } }); render(); }
    return;
  }
  if (act === 'deskkeep') {
    const d = deskGet(id);
    const leftover = [...(d.fixes || []).filter(f => f.kind === 'add' && (f.off || a.dataset.which !== 'after')).map(f => ({ title: 'could add after “…' + f.after.slice(-50) + '”', body: f.text })), ...(d.fixNotes || [])];
    deskPatch(id, { draft: a.dataset.which === 'after' ? applyFixes(d.before, d.fixes) : d.before, step: 'write', fixes: null, before: null, lastNotes: leftover });
    toast(a.dataset.which === 'after' ? 'fixes kept' : 'back to your version');
    return render();
  }
  if (act === 'deskcopy') { discordParts(deskGet(id).draft || ''); return; }
  if (act === 'desksave') {
    const d = deskGet(id);
    const text = (a.dataset.which === 'after' && d.fixes ? applyFixes(d.before, d.fixes) : d.draft || '').replace(/\s+$/, '');
    if (!text.trim()) { toast('nothing to save yet'); return; }
    if (!x.ch) { toast('start a thread for this tale first'); return; }
    const c = structuredClone(store.get('threads', x.ch.id));
    c.posts = [...(c.posts || []), { id: store.uid('post'), who: 'me', date: today(), text }];
    await store.save('threads', c);
    const tt = structuredClone(store.get('tales', id));
    tt.turn = 'them'; tt.turnAt = Date.now(); tt.replyBy = ''; tt.last = today();
    await store.save('tales', tt); await matchTurns('tales', tt);
    deskSet(id, { step: 'plan', length: d.length });
    queueCanon(tt, c, text);
    toast('saved to the thread. waiting on them now');
    location.hash = href('tales', id);
    discordParts(text, true);
  }
}

// every new post can bring new canon: ask Claude quietly when it's connected
const CANON_CATS = ['people', 'places', 'objects', 'events', 'other'];
function queueCanon(t, thread, text) {
  if (!connector() || !text.trim()) return;
  const x = deskCtx(t);
  const job = { id: store.uid('job'), kind: 'canon', ...deskBundle(t, x), post: text.slice(0, 8000), thread: thread.name };
  queueJob(job, { taleId: t.id, thread: thread.name });
}

document.addEventListener('change', e => {
  if (!e.target.matches?.('[data-dlimit]')) return;
  try { localStorage.setItem('gl.discordLimit', e.target.value); } catch {}
  discordParts(discordState.text, discordState.saved);
});
// ---------- closing a thread: claude writes what happened in it ----------
async function threadAction(act, id) {
  const c = store.get('threads', id); if (!c) return;
  const x = structuredClone(c);
  if (act === 'reopenthread') { delete x.closed; await store.save('threads', x); toast('thread reopened'); return; }
  if (act === 'summaryuse') { x.description = x.descSuggestion; delete x.descSuggestion; await store.save('threads', x); toast('description updated'); return; }
  if (act === 'summaryskip') { delete x.descSuggestion; await store.save('threads', x); return; }
  if (act === 'summarycancel') { const j = pendingJobs().find(j => j.kind === 'summary' && j.threadId === id); if (j) await cancelJob(j.id); render(); return; }
  if (act === 'closethread') {
    if (!confirm(`close "${c.name}"? claude will read the whole thread and write what happens in it.`)) return;
    x.closed = Date.now(); await store.save('threads', x);
    const t = store.get('tales', c.taleId);
    if (!connector()) { toast('thread closed. connect claude in settings to get the description written'); return; }
    if (!(c.posts || []).length) { toast('thread closed. it has no posts for claude to read'); return; }
    const r = t && store.get('relationships', t.relationshipId);
    const p = t && store.get('partners', t.partnerId);
    const who = q => q.who === 'me' ? (store.get('muses', r?.museId)?.name || 'diana') : (store.get('characters', r?.characterId)?.name || p?.name || 'partner');
    const examples = store.all('threads').filter(o => o.id !== id && o.description).slice(-4).map(o => o.description);
    const job = { id: store.uid('job'), kind: 'summary',
      read_first: "Diana closed this thread. Read every post, then write what happens in it for the thread's description: a short paragraph (2-5 sentences), past tense, third person, naming the characters, covering the key events and where things stand at the end. Plain and factual, no flourishes, no opinions, nothing that isn't in the posts. Match the style of her own descriptions in style_examples if there are any.",
      tale: t ? t.name : '', partner: p?.name || '', characters: [who({ who: 'me' }), who({ who: 'them' })],
      thread: c.name, earlier_threads: t ? chaptersOf(t.id).filter(o => o.id !== id && o.description).map(o => ({ name: o.name, description: o.description })) : [],
      style_examples: examples, full_thread: (c.posts || []).map(q => ({ who: who(q), text: String(q.text || '').slice(0, 60000) })) };
    if (await queueJob(job, { threadId: id })) toast('thread closed. claude is writing the description');
    render();
  }
}

// ---------- character creation with claude ----------
// Claude asks questions, fills the short facts and outlines the long parts;
// Diana writes personality and biography herself.
const CC_BASICS = [['title', 'page title'], ['subtitle', 'subtitle bar'], ['summary', 'short summary'], ['stats', 'stats (one per line, label: value)'], ['appearance', 'appearance'],
  ...PAIRS.flat().map(k => [k, k + ' (one per line)'])];
const CC_READ_FIRST = "Character creation for Diana's roleplay. Work only from this job. Names: research first, then offer plain names real people of this age, era and country have; never the names AI overuses. Fill only the short facts. Personality and biography are Diana's to write: send outlines for them, never finished text.";
function ccBundle(pid, d, kind) {
  const p = store.get('partners', pid) || {}, use = d.use || { notes: true, prefs: true };
  const plot = d.plotId && d.plotId !== 'new' ? store.get('plots', d.plotId) : null;
  return {
    id: store.uid('job'), kind, read_first: CC_READ_FIRST,
    partner: { name: p.name || '', things_weve_discussed: use.notes ? p.notes || '' : '', their_preferences: use.prefs ? p.prefs || '' : '', about_them: use.about ? [p.about, (p.aboutFacts || []).map(f => f.k + ': ' + f.v).join('\n')].filter(Boolean).join('\n') : '' },
    plot: plot ? { name: plot.name, tags: plot.tags || [], idea: plot.text || '' } : d.plotNew ? { new_idea: d.plotNew } : null,
    face_claim: d.fcName || '', has_face_claim_photo: !!d.fcImg,
    her_idea: d.idea || '',
    questions_and_answers: (d.questions || []).map((q, i) => ({ q, a: (d.answers || [])[i] || '' })).filter(x => x.a),
    chosen_name: d.name || '',
    her_other_muses: store.all('muses').map(m => m.name),
    fields_to_fill: 'names, title, subtitle, summary, stats, appearance, likes, dislikes, fears, habits, strengths, flaws, goals, secrets; outlines for personality and biography'
  };
}
function vCreate(pid) {
  const p = store.get('partners', pid);
  if (!p) return notFound();
  const id = 'cc-' + pid, d = { ...deskGet(id) }, step = d.step || 'idea', use = d.use || { notes: true, prefs: true };
  const live = (key, val, ph = '', rows = 3, cls = '') => `<div class="dict"><textarea class="desk-live${cls}" data-cc="${key}" data-id="${esc(id)}" rows="${rows}" placeholder="${esc(ph)}">${esc(val || '')}</textarea><button class="mic" type="button" data-act="dictate" data-target="[data-cc='${key}']" aria-pressed="false" aria-label="Dictate">🎙</button></div>`;
  const stepBtn = (st, n, label) => `<button class="tab${step === st ? ' on' : ''}" type="button" data-act="ccstep" data-id="${esc(id)}" data-step="${st}">${n}. ${label}</button>`;
  const top = `<div class="desk-top"><h1 class="t">character desk.</h1><span class="muted">a new muse for ${esc(p.name)}</span><span class="grow"></span>${stepBtn('idea', 1, 'the idea')}${(d.questions || []).length ? stepBtn('questions', 2, 'questions') : ''}${d.basics ? stepBtn('basics', 3, 'the basics') + stepBtn('write', 4, 'write') : ''}<button class="add" type="button" data-act="ccclear" data-id="${esc(id)}">clear</button><a class="add" href="#/partner/${esc(pid)}">✕ close</a></div>
    ${connector() ? '' : '<p class="waiting">claude isn\'t connected yet. set up the connector in <a href="#/settings">settings</a>.</p>'}
    <div class="listening" hidden>● listening</div>`;
  const wait = kind => d.job && d.job.kind === kind ? waitingCard({ ...d, taleId: id }, kind) : '';

  if (step === 'idea') {
    const plots = store.all('plots').filter(x => x.status !== 'finished');
    const chk = (k, label, text) => text ? `<label class="cc-use"><input type="checkbox" data-ccuse="${k}" data-id="${esc(id)}"${use[k] ? ' checked' : ''}><span><span class="lbl">${label}</span><span class="cc-txt">${esc(text)}</span></span></label>` : '';
    const about = [p.about, (p.aboutFacts || []).map(f => f.k + ': ' + f.v).join(' · ')].filter(Boolean).join('\n');
    return top + `<div class="desk-grid">
      <article class="pane desk-scroll"><div class="lbl">from ${esc(p.name)}'s page</div><h2 class="t desk-h">what we've got.</h2>
        <p class="muted">ticked parts go to claude with your idea.</p>
        ${chk('notes', "things we've discussed", p.notes) + chk('prefs', 'their preferences', p.prefs) + chk('about', 'about them', about) || '<p class="empty">nothing on their page yet.</p>'}
        <div class="lbl" style="margin-top:18px">plot</div>
        <div class="tabs" style="flex-wrap:wrap">${plots.map(x => `<button class="tab${d.plotId === x.id ? ' on' : ''}" type="button" data-act="ccplot" data-id="${esc(id)}" data-plot="${esc(x.id)}">${esc(x.name)}</button>`).join('')}<button class="tab${d.plotId === 'new' ? ' on' : ''}" type="button" data-act="ccplot" data-id="${esc(id)}" data-plot="new">+ a new plot</button></div>
        ${d.plotId === 'new' ? live('plotNew', d.plotNew, 'the plot in a few lines', 3) : ''}
      </article>
      <aside class="pane desk-stick"><div class="lbl">face claim</div>
        <div class="cc-fc">${d.fcImg ? pic(d.fcImg, 'cc-fcimg', 'face claim') : '<span class="cc-fcimg empty">no photo</span>'}
          <div style="flex:1"><input class="desk-live" data-cc="fcName" data-id="${esc(id)}" value="${esc(d.fcName || '')}" placeholder="actor or model's name" aria-label="Face claim name">
          <label class="add" style="display:inline-block;margin-top:8px">${d.fcImg ? 'change photo' : '+ photo'}<input type="file" accept="image/*" data-ccphoto data-id="${esc(id)}" hidden></label></div></div>
        <h2 class="t desk-h" style="margin-top:16px">your idea.</h2>
        ${live('idea', d.idea, 'who they are, what you already know, what you want…', 8)}
        ${wait('charq')}
        <button class="btn solid wide" type="button" data-act="ccask" data-id="${esc(id)}"${d.job ? ' disabled' : ''}>✦ ask claude</button>
        <button class="add" type="button" data-act="ccsheet" data-id="${esc(id)}"${d.job ? ' disabled' : ''} style="margin-top:8px">skip the questions, draft the basics</button>
      </aside></div>`;
  }

  if (step === 'questions') {
    return top + `<div class="desk-grid write"><div>
      <h2 class="t desk-h">claude's questions.</h2><p class="muted">answer what you like; empty ones are skipped.${d.qNote ? ' ' + esc(d.qNote) : ''}</p>
      ${(d.questions || []).map((q, i) => `<div class="cc-q"><div class="cc-qt">${i + 1}. ${esc(q)}</div>${live('answers.' + i, (d.answers || [])[i], '', 3)}</div>`).join('')}
      ${wait('chars')}
      <div class="head desk-acts"><button class="btn solid" type="button" data-act="ccsheet" data-id="${esc(id)}"${d.job ? ' disabled' : ''}>✦ send answers, draft the basics</button></div>
    </div><aside class="pane desk-stick"><div class="lbl">your idea</div><p class="cc-txt">${esc(d.idea || '')}</p>${d.fcName ? `<div class="lbl" style="margin-top:12px">face claim</div><p>${esc(d.fcName)}</p>` : ''}</aside></div>`;
  }

  const ticks = d.ticks || {}, comments = d.comments || {}, b = d.basics || {};
  const tickBtn = k => `<button class="cc-tick${ticks[k] ? ' on' : ''}" type="button" data-act="cctick" data-id="${esc(id)}" data-k="${k}" aria-pressed="${ticks[k] ? 'true' : 'false'}">${ticks[k] ? '✓ approved' : '✓'}</button>`;
  const comment = k => `<details class="cc-com"${comments[k] ? ' open' : ''}><summary class="lbl">comment</summary>${live('comments.' + k, comments[k], 'what to change', 2)}</details>`;
  const anyComments = Object.values(comments).some(v => String(v || '').trim());

  if (step === 'basics') {
    const names = d.names || [];
    const nameCard = `<div class="cc-card${ticks.name ? ' ok' : ''}"><div class="head"><span class="lbl">name</span><span class="grow"></span>${tickBtn('name')}</div>
      <div class="cc-names">${names.map(n => `<button class="tab${d.name === n.name ? ' on' : ''}" type="button" data-act="ccname" data-id="${esc(id)}" data-name="${esc(n.name)}" title="${esc(n.why || '')}">${esc(n.name)}</button>`).join('')}</div>
      ${names.some(n => n.why) ? `<ul class="cc-why">${names.map(n => n.why ? `<li><b>${esc(n.name)}</b>: ${esc(n.why)}</li>` : '').join('')}</ul>` : ''}
      <input class="desk-live" data-cc="name" data-id="${esc(id)}" value="${esc(d.name || '')}" placeholder="pick one above or type your own" aria-label="Name">${comment('name')}</div>`;
    const cards = CC_BASICS.filter(([k]) => b[k] != null && b[k] !== '').map(([k, label]) => `<div class="cc-card${ticks[k] ? ' ok' : ''}"><div class="head"><span class="lbl">${esc(label)}</span><span class="grow"></span>${tickBtn(k)}</div>
      <textarea class="desk-live" data-cc="basics.${k}" data-id="${esc(id)}" rows="${Math.min(8, Math.max(2, String(b[k]).split('\n').length + 1))}" aria-label="${esc(label)}">${esc(b[k])}</textarea>${comment(k)}</div>`).join('');
    return top + `<h2 class="t desk-h">the basics.</h2><p class="muted">tick what's right, edit anything yourself, or leave a comment for claude.${d.sheetNote ? ' ' + esc(d.sheetNote) : ''}</p>
      <div class="cc-grid">${nameCard}${cards}</div>
      ${wait('chars')}
      <div class="head desk-acts"><button class="btn" type="button" data-act="ccredo" data-id="${esc(id)}"${d.job || !anyComments ? ' disabled' : ''}>✦ send my comments back</button><span class="grow"></span><button class="btn solid" type="button" data-act="ccstep" data-id="${esc(id)}" data-step="write">next: write personality &amp; biography ›</button></div>`;
  }

  // write: her own personality and biography, claude's outline beside it
  const sec = d.writing || 'personality', key = sec === 'personality' ? 'personality' : 'bio';
  const outline = (d.outlines || {})[sec] || '';
  const reviewing = d.fixes && d.fixSection === key;
  if (reviewing && !d.animated) { d.animated = true; deskPatch(id, { animated: true }); }
  const left = reviewing ? `<div class="tabs"><span class="chip">claude's changes to ${esc(sec)}</span></div>
      <div class="fixview" id="fixview">${fixHtml(d.before, d.fixes)}</div>
      ${d.fixes.length ? `<p class="muted" style="margin:8px 0">untick any change you don't want. only the ticked ones are kept.</p><ol class="fixlist">${d.fixes.map((f, n) => f.kind === 'add' ? '' : `<li class="done${f.off ? ' off' : ''}"><label class="fixtick"><input type="checkbox" data-act="fixtoggle" data-id="${esc(id)}" data-i="${n}"${f.off ? '' : ' checked'}${f.at < 0 ? ' disabled' : ''} aria-label="Keep this change"><span class="lbl">${esc(f.kind)}</span></label><span>${esc(f.why)}</span><span class="muted">${f.at < 0 ? "couldn't find it in your text" : ''}</span></li>`).join('')}</ol>` : '<p>claude made no changes.</p>'}
      ${d.fixNote ? `<p class="muted">${esc(d.fixNote)}</p>` : ''}${(d.fixNotes || []).map(n => `<div class="fixnote"><div class="lbl">${esc(n.title)}</div><div class="bbody">${miniMd(n.body)}</div></div>`).join('')}
      <details class="desk-ask"${d.editFeedback ? ' open' : ''}><summary class="lbl">✦ tell claude what to change and send it back</summary>${live('editFeedback', d.editFeedback, 'e.g. keep my first paragraph as it was, but make the second one less dramatic', 3)}<button class="btn" type="button" data-act="ccedit" data-id="${esc(id)}" data-again="1"${d.job ? ' disabled' : ''} style="margin-top:8px">send back to claude</button></details>
      ${wait('check')}
      <div class="head desk-acts"><button class="btn solid" type="button" data-act="cckeep" data-id="${esc(id)}">keep the ticked changes</button><button class="btn" type="button" data-act="ccundo" data-id="${esc(id)}">undo all</button><span class="grow"></span><button class="btn solid" type="button" data-act="ccdone" data-id="${esc(id)}">✓ add ${esc(firstName({ name: d.name }) || 'them')} to my muses</button></div>`
    : `<div class="tabs">${['personality', 'biography'].map(x => `<button class="tab${sec === x ? ' on' : ''}" type="button" data-act="ccwrite" data-id="${esc(id)}" data-sec="${x}">${x}</button>`).join('')}<span class="grow"></span><span class="muted" id="ccwc">${words(d[key])} words</span></div>
      <div class="dict draft-dict"><textarea class="desk-live desk-ed" data-cc="${key}" data-id="${esc(id)}" placeholder="write ${esc(d.name || 'their')} ${esc(sec)} here…">${esc(d[key] || '')}</textarea><button class="mic" type="button" data-act="dictate" data-target="[data-cc='${key}']" aria-pressed="false" aria-label="Dictate">🎙</button></div>
      <details class="desk-ask"${d.editAsk ? ' open' : ''}><summary class="lbl">✦ ask claude to work on this ${esc(sec)}</summary>${live('editAsk', d.editAsk, 'e.g. tidy it up and fix the flow, rewrite the second paragraph, add a section about her family', 3)}<button class="btn" type="button" data-act="ccedit" data-id="${esc(id)}"${d.job ? ' disabled' : ''} style="margin-top:8px">send to claude</button></details>
      ${wait('check')}${wait('chars')}
      <div class="head desk-acts"><button class="btn" type="button" data-act="ccstep" data-id="${esc(id)}" data-step="basics">‹ the basics</button><span class="grow"></span><button class="btn solid" type="button" data-act="ccdone" data-id="${esc(id)}">✓ add ${esc(firstName({ name: d.name }) || 'them')} to my muses</button></div>`;
  return top + `<div class="desk-grid write"><div>${left}</div>
    <aside class="pane desk-stick"><div class="head"><span class="lbl">claude's outline</span><span class="grow"></span>${tickBtn('outline-' + sec)}</div><h2 class="t desk-h">${esc(sec)}.</h2>
      <div class="outline-scroll"><div class="bbody" style="margin-left:0">${outline ? miniMd(outline) : '<p class="empty">no outline for this part yet.</p>'}</div></div>
      ${comment('outline-' + sec)}
      <button class="btn" type="button" data-act="ccredo" data-id="${esc(id)}"${d.job || !anyComments ? ' disabled' : ''} style="margin-top:8px">✦ send my comments back</button></aside></div>`;
}
async function ccAction(act, a) {
  const id = a.dataset.id, pid = id.slice(3), d = deskGet(id);
  if (act === 'ccstep') { if (rec) rec.stop(); deskPatch(id, { step: a.dataset.step }); return render(); }
  if (act === 'ccwrite') { deskPatch(id, { writing: a.dataset.sec }); return render(); }
  if (act === 'ccplot') { deskPatch(id, { plotId: d.plotId === a.dataset.plot ? '' : a.dataset.plot }); return render(); }
  if (act === 'ccname') { deskPatch(id, { name: a.dataset.name }); return render(); }
  if (act === 'cctick') { const t = { ...(d.ticks || {}) }; t[a.dataset.k] = !t[a.dataset.k]; deskPatch(id, { ticks: t }); return render(); }
  if (act === 'ccclear') {
    if (!confirm('clear this character desk? everything on it is wiped.')) return;
    if (d.job) await cancelJob(d.job.id);
    deskSet(id, {}); toast('cleared'); return render();
  }
  if (act === 'ccask' || act === 'ccsheet' || act === 'ccredo') {
    if (act === 'ccask' && !String(d.idea || '').trim()) { toast('write your idea first'); return; }
    const job = ccBundle(pid, d, act === 'ccask' ? 'charq' : 'chars');
    if (act === 'ccredo') {
      job.feedback = Object.fromEntries(Object.entries(d.comments || {}).filter(([, v]) => String(v || '').trim()));
      job.feedback_rules = 'Diana ticked the parts in "approved" and commented on others in "feedback". Redo only the commented parts and send everything else back unchanged.';
      job.previous = { names: d.names, basics: d.basics, outlines: d.outlines };
      job.approved = Object.keys(d.ticks || {}).filter(k => d.ticks[k]);
    }
    if (await queueJob(job, { ccId: id })) { deskPatch(id, { job: { id: job.id, kind: job.kind } }); render(); }
    return;
  }
  if (act === 'ccedit') {
    const again = !!a.dataset.again, sec = d.writing || 'personality', key = sec === 'personality' ? 'personality' : 'bio';
    const text = again ? d.before : String(d[key] || '');
    const ask = String((again ? d.editFeedback : d.editAsk) || '').trim();
    if (!text.trim()) { toast('write something first'); return; }
    if (!ask) { toast('say what claude should do'); return; }
    const job = { ...ccBundle(pid, d, 'check'), section: sec, draft: text, ask: again ? String(d.editAsk || '') : ask,
      character_sheet_edit: true,
      read_first: `This is the ${sec} section of a character sheet Diana wrote herself, not a roleplay reply. Do what she asks in "ask" and nothing else. Return every change as find/replace pairs ("find" copied exactly from her text; to add a new section, replace the last sentence of the paragraph before it with that sentence plus the new text). Keep her voice, her facts and everything she didn't ask you to touch. Use "notes" to explain bigger choices or offer alternatives she can pick from. Use the sheet details in this job for consistency.`,
      ...(again ? { feedback: ask, feedback_rules: 'Diana read your last changes (previous_fixes; the ones she unticked have off: true) and wrote feedback. Redo the changes to the same text following it.', previous_fixes: (d.fixes || []).map(f => ({ find: f.find, replace: f.replace, kind: f.kind, why: f.why, off: !!f.off })) } : {}) };
    job.sheet_so_far = { name: d.name || '', basics: d.basics || {}, personality: d.personality || '', biography: d.bio || '' };
    if (await queueJob(job, { taleId: id, draft: text })) { deskPatch(id, { job: { id: job.id, kind: 'check' }, fixSection: key, ...(again ? {} : { before: text }) }); render(); }
    return;
  }
  if (act === 'cckeep' || act === 'ccundo') {
    const key = d.fixSection || 'personality';
    const out = act === 'cckeep' ? applyFixes(d.before, d.fixes || []) : d.before;
    deskPatch(id, { [key]: out, fixes: null, fixNotes: [], fixNote: '', before: '', editFeedback: '', ...(act === 'cckeep' ? { editAsk: '' } : {}), step: 'write' });
    toast(act === 'cckeep' ? 'changes kept' : 'back to your own words'); return render();
  }
  if (act === 'ccdone') {
    const name = String(d.name || '').trim();
    if (!name) { toast('pick or type a name first'); deskPatch(id, { step: 'basics' }); return render(); }
    const open = ['name', ...CC_BASICS.map(([k]) => k).filter(k => (d.basics || {})[k])].filter(k => !(d.ticks || {})[k]);
    if (open.length && !confirm(`${open.length} part${open.length === 1 ? ' isn\'t' : 's aren\'t'} ticked yet (${open.join(', ')}). add ${name} anyway?`)) return;
    const b = d.basics || {};
    const stats = String(b.stats || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const i = l.indexOf(':'); return i > 0 ? { k: l.slice(0, i).trim(), v: l.slice(i + 1).trim() } : { k: l, v: '' }; });
    if (d.fcName && !stats.some(r => /face ?claim/i.test(r.k))) stats.push({ k: 'face claim', v: d.fcName });
    const m = { id: store.uid('muse'), name, title: b.title || '', subtitle: b.subtitle || '', summary: b.summary || '', portrait: d.fcImg || '', stats,
      personality: d.personality || '', bio: d.bio || '', extras: b.appearance ? [{ title: 'appearance', text: b.appearance }] : [], createdAt: Date.now() };
    PAIRS.flat().forEach(k => { if (b[k]) m[k] = b[k]; });
    await store.save('muses', m);
    for (const td of store.all('todos').filter(td => !td.done && td.link === 'partners:' + pid && /charact|oc\b|muse/i.test(td.name))) await store.save('todos', { ...structuredClone(td), done: true });
    deskSet(id, {});
    toast(name + ' is in your muses');
    location.hash = href('muses', m.id);
  }
}

// ---------- discord: a long reply split into messages that fit ----------
// It breaks between paragraphs; a paragraph too long for one message breaks
// between sentences, never in the middle of one.
function splitForDiscord(text, limit) {
  const parts = []; let cur = '';
  const push = (piece, sep) => {
    if (!cur) { cur = piece; return; }
    if ((cur + sep + piece).length <= limit) cur += sep + piece; else { parts.push(cur); cur = piece; }
  };
  for (const para of String(text).replace(/\r/g, '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)) {
    if (para.length <= limit) { push(para, '\n\n'); continue; }
    const sentences = para.match(/[^.!?…]+(?:[.!?…]+["'”’*)\]]*|$)\s*/g) || [para];
    let first = true;
    for (let sen of sentences) {
      sen = sen.trim(); if (!sen) continue;
      while (sen.length > limit) { const cut = sen.lastIndexOf(' ', limit) > 0 ? sen.lastIndexOf(' ', limit) : limit; push(sen.slice(0, cut), first ? '\n\n' : ' '); first = false; sen = sen.slice(cut).trim(); }
      push(sen, first ? '\n\n' : ' '); first = false;
    }
  }
  if (cur) parts.push(cur);
  return parts;
}
const discordState = { text: '', parts: [], saved: false };
function discordParts(text, saved = false) {
  text = String(text || '').trim();
  if (!text) { toast('nothing to copy yet'); return; }
  let limit = 2000; try { limit = Number(localStorage.getItem('gl.discordLimit')) || 2000; } catch {}
  const parts = splitForDiscord(text, limit);
  Object.assign(discordState, { text, parts, saved });
  const dlg = $('#ed');
  dlg.innerHTML = `<div class="ed discord"><h2 class="t">${saved ? 'saved. now for discord.' : 'copy for discord.'}</h2>
    <div class="head"><span class="muted">${parts.length} message${parts.length === 1 ? '' : 's'}, split between paragraphs.</span><span class="grow"></span>
      <label class="lbl">discord limit <select data-dlimit aria-label="Discord message limit"><option value="2000"${limit === 2000 ? ' selected' : ''}>2,000 (normal)</option><option value="4000"${limit === 4000 ? ' selected' : ''}>4,000 (nitro)</option></select></label></div>
    ${parts.map((p, i) => `<div class="dpart"><div class="head"><span class="lbl">part ${i + 1} of ${parts.length}</span><span class="muted">${p.length.toLocaleString('en-GB')} characters</span><span class="grow"></span><button class="btn solid" type="button" data-act="discordpart" data-i="${i}">copy part ${i + 1}</button></div><div class="dtext">${esc(p).replace(/\n/g, '<br>')}</div></div>`).join('')}
    <div class="foot"><div></div><div><button type="button" class="btn" data-act="cancel">done</button></div></div></div>`;
  if (!dlg.open) dlg.showModal();
}

// ---------- the book of canon: what's true in a tale ----------
function canonBook(t) {
  const id = t.id, pend = t.canonPending || [], all = t.canon || [];
  const pendHtml = pend.length ? `<div class="canon-pend"><div class="head"><span class="lbl">✦ claude found ${pend.length} new fact${pend.length === 1 ? '' : 's'}</span><span class="grow"></span><button class="add" type="button" data-act="canonall" data-id="${esc(id)}">add all</button><button class="add" type="button" data-act="canonnone" data-id="${esc(id)}">skip all</button></div>
    ${pend.map(f => `<div class="canon-row"><span class="lbl">${esc(f.category)}</span><span>${esc(f.fact)}${f.thread ? ` <span class="muted">· ${esc(f.thread)}</span>` : ''}</span><button class="btn" type="button" data-act="canonyes" data-id="${esc(id)}" data-cid="${esc(f.id)}">add</button><button class="add" type="button" data-act="canonno" data-id="${esc(id)}" data-cid="${esc(f.id)}">skip</button></div>`).join('')}</div>` : '';
  const groups = CANON_CATS.map(c => [c, all.filter(f => f.category === c)]).filter(([, l]) => l.length);
  const book = all.length ? `<div class="canon-book">${groups.map(([c, l]) => `<div class="canon-group" data-cat="${c}"><div class="lbl">${c}</div>${l.map(f => `<div class="canon-fact" data-cat="${c}"><div>${esc(f.fact)}</div><div class="muted">${esc(f.thread || '')}<button class="x" type="button" data-act="canondel" data-id="${esc(id)}" data-cid="${esc(f.id)}" aria-label="Remove this fact">×</button></div></div>`).join('')}</div>`).join('')}</div>`
    : '<p class="empty">nothing written down yet. facts claude finds in new posts wait above for your ok; you can add your own below.</p>';
  return sec('the book of canon.', "what's true in this tale.", pendHtml + `
    ${all.length ? `<nav class="tabs canon-tabs" aria-label="Canon categories"><button class="tab on" type="button" data-canontab="">all</button>${groups.map(([c]) => `<button class="tab" type="button" data-canontab="${c}">${c}</button>`).join('')}<input type="search" class="canonsearch" placeholder="search the book" aria-label="Search the book of canon"></nav>` : ''}
    ${book}
    <form class="head canon-add" data-id="${esc(id)}"><select aria-label="Category">${CANON_CATS.map(c => `<option>${c}</option>`).join('')}</select><input type="text" placeholder="a fact, e.g. beau is afraid of thunder" aria-label="New fact" required><button class="add" type="submit">+ add a fact</button></form>`);
}
document.addEventListener('click', e => {
  const tb = e.target.closest('[data-canontab]');
  if (!tb) return;
  tb.parentElement.querySelectorAll('[data-canontab]').forEach(b => b.classList.toggle('on', b === tb));
  const cat = tb.dataset.canontab;
  document.querySelectorAll('.canon-group').forEach(g => { g.hidden = !!cat && g.dataset.cat !== cat; });
});
document.addEventListener('input', e => {
  if (!e.target.classList?.contains('canonsearch')) return;
  const q = e.target.value.toLowerCase().trim();
  document.querySelectorAll('.canon-fact').forEach(f => { f.hidden = !!q && !f.textContent.toLowerCase().includes(q); });
});
document.addEventListener('submit', async e => {
  const f = e.target.closest?.('.canon-add');
  if (!f) return;
  e.preventDefault();
  const fact = f.querySelector('input').value.trim();
  if (!fact) return;
  const t = structuredClone(store.get('tales', f.dataset.id));
  t.canon = [...(t.canon || []), { id: store.uid('canon'), category: f.querySelector('select').value, fact, thread: '', at: Date.now() }];
  await store.save('tales', t);
});
async function canonAction(act, a) {
  const t = structuredClone(store.get('tales', a.dataset.id));
  if (!t) return;
  const cid = a.dataset.cid, pend = t.canonPending || [];
  if (act === 'canonyes') { const f = pend.find(x => x.id === cid); if (f) t.canon = [...(t.canon || []), f]; t.canonPending = pend.filter(x => x.id !== cid); }
  if (act === 'canonno') t.canonPending = pend.filter(x => x.id !== cid);
  if (act === 'canonall') { t.canon = [...(t.canon || []), ...pend]; t.canonPending = []; }
  if (act === 'canonnone') t.canonPending = [];
  if (act === 'canondel') t.canon = (t.canon || []).filter(x => x.id !== cid);
  await store.save('tales', t);
}

// ---------- claude connector settings ----------
async function connAction(act) {
  if (act === 'connsave') {
    const url = ($('#connurl')?.value || '').trim().replace(/\/+$/, ''), key = ($('#connkey')?.value || '').trim();
    if (url && !/^https:\/\/[^/]+$/.test(url) && !/^http:\/\/localhost(:\d+)?$/.test(url)) { toast('the address should look like https://ghostlight.yourname.workers.dev'); return; }
    if (url && key) ls.set('gl.connector', JSON.stringify({ url, key })); else localStorage.removeItem('gl.connector');
    toast(url && key ? 'connector saved' : 'connector removed');
    render();
  }
  if (act === 'conntest') {
    const c = connector();
    if (!c) { toast('save the address and key first'); return; }
    try { const r = await fetch(apiBase(c) + '/ping'); toast(r.ok ? 'connected ✓' : r.status === 404 ? 'the key or address is wrong' : 'the connector said ' + r.status); }
    catch { toast("couldn't reach it. check the address"); }
  }
}

// ---------- reply reminders ----------
// The app keeps a short list of what's due in this browser; the service worker
// reads it when chrome wakes it (periodic background sync) and notifies once a day.
async function saveReminders() {
  try {
    const items = dueItems().filter(i => i.due).map(i => ({ name: i.kind === 'tales' ? `${i.x.name}${i.p ? ' (' + i.p.name + ')' : ''}` : `${i.x.name} (ooc)`, date: i.due.date }));
    const rec = (await store.getKv('reminders')) || {};
    await store.putKv('reminders', { ...rec, on: ls.get('gl.remind') === '1', items });
  } catch {}
}
async function remindState() {
  const el = $('#remindstate'); if (!el) return;
  let msg = '';
  if (!('Notification' in window) || !('serviceWorker' in navigator)) msg = 'this browser cannot show notifications.';
  else if (Notification.permission === 'denied') msg = 'notifications are blocked for ghostlight in your browser settings.';
  else if (ls.get('gl.remind') === '1') {
    let bg = '';
    try { bg = (await navigator.permissions.query({ name: 'periodic-background-sync' })).state; } catch {}
    msg = bg === 'granted' ? 'reminders are on.' : 'reminders are on, but chrome only checks in the background once ghostlight is installed as an app.';
  }
  el.textContent = msg;
}
async function toggleReminders() {
  if (ls.get('gl.remind') === '1') {
    ls.set('gl.remind', '0');
    try { const reg = await navigator.serviceWorker.ready; await reg.periodicSync?.unregister('gl-reminders'); } catch {}
  } else {
    if (!('Notification' in window)) { toast('this browser cannot show notifications'); return; }
    if ((await Notification.requestPermission()) !== 'granted') { toast('notifications were not allowed'); render(); return; }
    ls.set('gl.remind', '1');
    try { const reg = await navigator.serviceWorker.ready; await reg.periodicSync?.register('gl-reminders', { minInterval: 12 * 60 * 60 * 1000 }); } catch {}
  }
  await saveReminders();
  render();
  toast(ls.get('gl.remind') === '1' ? 'reminders on' : 'reminders off');
}
async function testReminder() {
  if (!('Notification' in window)) { toast('this browser cannot show notifications'); return; }
  if ((await Notification.requestPermission()) !== 'granted') { toast('notifications were not allowed'); return; }
  const due = dueItems().filter(i => i.due && i.due.date <= today());
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification(due.length ? `${due.length} repl${due.length === 1 ? 'y' : 'ies'} due` : 'ghostlight reminders work', { body: due.length ? due.slice(0, 5).map(i => i.x.name).join(', ') : "you'll get a nudge like this when replies are due.", icon: 'img/icon-192.png', tag: 'gl-test' });
}

// ---------- start ----------
(async function boot() {
  const had = await store.load();
  if (!had) await store.replaceAll(structuredClone(seed), { silent: true });
  store.onChange(e => { if (!e.remote) sync.scheduleSync(); if (e.quiet) return; render(); saveReminders(); });
  window.addEventListener('hashchange', render);
  render();
  sync.start();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  saveReminders();
})();
