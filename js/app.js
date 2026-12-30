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
function taleRow(t) {
  const p = store.get('partners', t.partnerId), r = store.get('relationships', t.relationshipId);
  return `<a class="item" data-id="${esc(t.id)}" href="${href('tales', t.id)}">${grip(t.name)}
    <span class="nm">${esc(t.name)}</span>
    <span class="meta">${esc([p?.name, r ? relName(r) : ''].filter(Boolean).join(' · '))}</span>
    <span class="meta">${esc(t.stage || '')} · ${chaptersOf(t.id).length} thread${chaptersOf(t.id).length === 1 ? '' : 's'}${t.last ? ` · ${esc(ago(t.last))}` : ''}</span>
    <span>${turnChip(t.turn)}</span></a>`;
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
  const face = i => {
    const r = i.kind === 'tales' && store.get('relationships', i.x.relationshipId);
    const c = r && store.get('characters', r.characterId);
    const name = c ? c.name.split(' ')[0] : i.p?.name || '?';
    const late = i.due.date < now;
    const chapters = i.kind === 'tales' ? chaptersOf(i.x.id) : [];
    const cur = chapters[chapters.length - 1];
    const tip = `<span class="tip" role="tooltip"><span class="chip">${late ? 'overdue · was due ' + esc(tr.niceDate(i.due.date)) : 'your turn · due ' + (i.due.date === now ? 'today' : esc(tr.niceDate(i.due.date)))}</span>
      <span class="t" style="font-size:20px;display:block;margin-top:8px">${esc(name)}.</span>
      ${c && i.p ? `<span style="display:block">${esc(i.p.name)}'s muse${r ? ' · ' + esc(relName(r)) : ''}</span>` : ''}
      ${i.kind === 'tales' ? `<span style="display:block"><b style="color:#fff">${esc(i.x.name)}</b>${cur ? `, thread ${ROMAN(chapters.length)}. ${esc(cur.name)}` : ''}</span>` : '<span style="display:block">ooc, no tale yet</span>'}
      ${i.p?.tz ? `<span style="display:block">their time: ${theirTime(i.p, true)}</span>` : ''}
      <span class="muted" style="display:block">${i.x.last ? 'they replied ' + esc(tr.niceDate(i.x.last)) + ' · ' : ''}${i.due.manual ? 'date you set' : 'pace: ' + esc(PACE_LABEL(i.due.pace))}</span></span>`;
    return `<a class="av${late ? ' late' : ''}" href="${href(i.kind, i.x.id)}" aria-label="${esc(name)}, ${esc(i.x.name)}">${c?.portrait ? pic(c.portrait, 'avimg', name) : `<span class="avname">${esc(name)}</span>`}${tip}</a>`;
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
  return `<section><div class="head"><div class="grow"><h2 class="t">replies due.</h2></div>
      <button class="tab" type="button" data-act="calmonth" data-m="${prev}" aria-label="Previous month">‹</button><button class="tab on" type="button" data-act="calmonth" data-m="">${esc(label)}</button><button class="tab" type="button" data-act="calmonth" data-m="${next}" aria-label="Next month">›</button></div>
    <div class="sub">who's next, by your own pace.</div>
    <div class="cal">${cells}</div>
    <p class="muted" style="margin-top:10px;font-size:13px">hover a face for the tale, thread and partner; click to open it. overdue replies sit on today with a pink ring.${nopace.length ? ` ${nopace.length} repl${nopace.length === 1 ? 'y' : 'ies'} owed with no pace or date: ${nopace.map(i => link(i.kind, i.x.id, i.x.name)).join(', ')}.` : ''}</p></section>`;
}

function todoSection() {
  const open = store.all('todos').filter(t => !t.done).sort(todoSort);
  const done = store.all('todos').filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  return sec('to do.', 'everything besides replies.',
    (open.length ? `<div class="todos">${open.map(todoRow).join('')}</div>` : '<p class="empty">nothing on the list.</p>')
    + `<div class="head" style="margin-top:10px">${newBtn('todos', '+ add a to-do')}${done.length ? `<button class="add" type="button" data-act="showdone">${showDone ? 'hide' : 'show'} done (${done.length})</button>` : ''}</div>`
    + (showDone && done.length ? `<div class="todos" style="margin-top:12px">${done.map(todoRow).join('')}</div><button class="add del" type="button" data-act="cleardone" style="margin-top:10px">clear done</button>` : ''));
}

function vDashboard() {
  const owe = turnItems('me'), wait = turnItems('them');
  const plotting = livePartners().filter(p => p.stage === 'plotting').length;
  const active = liveTales().filter(t => t.stage === 'active').length;
  const tallies = [[owe.length, 'i owe a reply', '#/partners?turn=me'], [wait.length, 'waiting on them', '#/partners?turn=them'], [plotting, 'partners plotting', '#/partners?stage=plotting'], [active, 'active tales', '#/tales?stage=active']];
  const muses = store.all('muses');
  const wanted = store.all('plots').filter(p => (p.status || 'wanted') === 'wanted');
  return `<section><h1 class="t">the ledger.</h1><div class="sub">where every story stands.</div>
    <div class="grid4">${tallies.map(([n, l, h]) => `<a class="box tally" href="${h}"><b>${n}</b><span>${l}</span></a>`).join('')}</div></section>
    ${calendarSection()}
    ${todoSection()}
    ${sec('your turn.', 'replies i owe.', owe.length ? `<div class="list" data-order="partners">${owe.map(x => x.row).join('')}</div>` : '<p class="empty">all caught up. nobody is waiting on you.</p>')}
    ${sec('waiting on them.', 'no rush, ever.', wait.length ? `<div class="list" data-order="partners">${wait.map(x => x.row).join('')}</div>` : '<p class="empty">nothing pending.</p>')}
    ${sec('partners.', "who's writing with me.", `<div class="list" data-order="partners">${byPriority('partners', livePartners()).map(partnerRow).join('')}</div>`)}
    <div class="row">
      ${sec('muses.', 'mine, all mine.', `<div class="grid2" style="grid-template-columns:repeat(auto-fill,minmax(140px,1fr))">${muses.map(m => `<a class="pcard" href="${href('muses', m.id)}">${pic(m.portrait, '', m.name + "'s portrait")}<span class="t" style="font-size:19px">${esc(m.name)}.</span><span class="muted">${esc(m.title || '')}</span></a>`).join('')}</div>`)}
      ${sec('plots wanted.', 'stories looking for a partner.', `<div class="list">${wanted.map(p => `<a class="item" style="grid-template-columns:minmax(0,1fr) auto" href="${href('plots', p.id)}"><span style="color:#fff">${esc(p.name)}</span><span class="meta" style="text-align:right">${esc((p.tags || [])[0] || '')}</span></a>`).join('') || '<p class="empty">none listed.</p>'}</div>`)}
    </div>`;
}

function vMuses() {
  const muses = store.all('muses');
  return `<section><div class="head"><div class="grow"><h1 class="t">muses.</h1></div>
      <button class="add" type="button" data-act="sheettemplate">download blank sheet</button>
      <label class="add" style="display:inline-flex;align-items:center;cursor:pointer">import a muse sheet<input type="file" class="sheetimport" data-kind="muses" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label>
      ${newBtn('muses', '+ new muse')}</div><div class="sub">every one of my ocs.</div>
    <div class="grid2">${muses.map(m => `<a class="card" href="${href('muses', m.id)}" style="flex-direction:row;align-items:flex-start;gap:14px">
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
  return `<section><div class="head"><div class="grow"><h1 class="t">partners.</h1></div>
      <button class="add" type="button" data-act="partnersheet">blank partners sheet</button>
      <label class="add" style="display:inline-flex;align-items:center;cursor:pointer">import partners<input type="file" id="partnerimport" accept=".xlsx" hidden></label>
      ${newBtn('partners', '+ new partner')}</div><div class="sub">who's writing with me. drag ⋮⋮ to put the ones that matter most first.</div>
    <p class="count"><span class="n">${livePartners().length}</span> partner${livePartners().length === 1 ? '' : 's'}${stage || turn ? ` · ${list.length} shown here` : ''}</p>
    <nav class="tabs" aria-label="Filter partners" style="margin-bottom:14px">${tab('all', 'stage', '')}${PARTNER_STAGES.filter(s => s !== 'ended').map(s => tab(s, 'stage', s)).join('')}${tab('i owe', 'turn', 'me')}${tab('waiting', 'turn', 'them')}<a class="tab" href="#/archive">ended ›</a></nav>
    <div class="list" data-order="partners">${list.map(partnerRow).join('') || '<p class="empty">nobody here.</p>'}</div></section>`;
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
function plate(label, title, vine, boxes) {
  return `<section class="plate"><img class="garland" src="img/garland.webp" alt="">
    <div class="plate-in"><div class="plate-lbl">${label}</div><h1 class="t plate-t">${title}</h1>
    <img class="vine" src="img/${vine}.webp" alt=""><div class="plate-boxes">${boxes}</div></div></section>`;
}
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
    <div class="plate-acts">${quick('partners', p)}${editBtn('partners', id)}</div>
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
  return `<section><div class="head"><div class="grow"><h1 class="t">plots.</h1></div>${newBtn('plots', '+ new plot')}</div><div class="sub">the stories, and who's telling them with me.</div>
    <nav class="tabs" aria-label="Filter plots" style="margin-bottom:16px"><a class="tab${!status ? ' on' : ''}" href="#/plots">all</a>${PLOT_STATUS.map(s => `<a class="tab${status === s ? ' on' : ''}" href="#/plots?status=${encodeURIComponent(s)}">${s}</a>`).join('')}</nav>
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
  return `<section><div class="head"><div class="grow"><h1 class="t">tales.</h1></div>${newBtn('tales', '+ new tale')}</div><div class="sub">every story, thread by thread. drag ⋮⋮ to put the ones that matter most first.</div>
    <nav class="tabs" aria-label="Filter tales" style="margin-bottom:14px">${tab('all', '', '')}${tab('i owe', 'turn', 'me')}${tab('waiting', 'turn', 'them')}${TALE_STAGES.filter(s => s !== 'finished').map(s => tab(s, 'stage', s)).join('')}<a class="tab" href="#/archive">finished ›</a></nav>
    ${list.length ? `<div class="list" data-order="tales">${list.map(taleRow).join('')}</div>` : (extra.length ? '' : '<p class="empty">no tales here.</p>')}</section>
    ${extra.length ? sec('partners.', 'no tale yet, listed by their ooc turn.', `<div class="list" data-order="partners">${extra.map(partnerRow).join('')}</div>`) : ''}`;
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
    <div class="plate-acts">${quick('tales', t)}${editBtn('tales', id, 'edit tale')}<button class="btn" type="button" data-act="finishtale" data-id="${esc(id)}">${done ? 'reopen tale' : 'finish tale'}</button></div>
    ${t.link ? `<p style="text-align:center;margin-top:12px"><a class="keep" href="${esc(safeUrl(t.link))}" target="_blank" rel="noopener">open where it lives ›</a></p>` : ''}
    ${replyByBar('tales', t, p)}
    <section><div class="head"><div class="grow"><h2 class="t">threads.</h2></div><button class="btn solid" type="button" data-new="threads" data-preset='${esc(JSON.stringify({ taleId: id }))}'>+ new thread</button></div><div class="sub">chapter by chapter.</div>
      ${chapters.length ? `<ol class="chapters" reversed>${chapters.map((c, i) => `<li><a class="ch" href="${href('threads', c.id)}"><span class="num">${ROMAN(i + 1)}.</span><span><span class="t" style="font-size:22px;display:block">${esc(c.name)}.</span>${c.description ? `<span style="display:block">${esc(c.description)}</span>` : ''}</span><span class="muted" style="text-align:right;font-size:13px">${(c.posts || []).length} post${(c.posts || []).length === 1 ? '' : 's'}<br>${esc(span(c))}</span></a></li>`).reverse().join('')}</ol>
      <div class="head" style="margin-top:12px"><span class="lbl">download the whole tale:</span><button class="add" type="button" data-act="taledocx" data-id="${esc(id)}">word</button><button class="add" type="button" data-act="talepdf" data-id="${esc(id)}">pdf</button></div>` : '<p class="empty">no threads yet. each scene, from start to end, is a thread.</p>'}
    </section>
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
    <div class="head" style="margin-top:10px"><div class="grow"><h1 class="t">${esc(c.name)}.</h1></div>${editBtn('threads', id, 'edit thread')}</div>
    <div class="sub">${t ? esc(t.name) + '.' : 'a thread.'}</div>
    ${c.description ? `<div class="just" style="max-width:760px">${paras(c.description)}</div>` : ''}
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
  return `<section><h1 class="t">archive.</h1><div class="sub">finished tales and ended partners, kept but out of the way.</div>
    <p class="muted">a tale lands here when you set it to finished, and a partner when you set them to ended (their tales come along). change the stage back to bring them out again.</p></section>
    ${sec('finished tales.', 'the stories we told.', tales.length ? `<div class="list">${tales.map(taleRow).join('')}</div>` : '<p class="empty">nothing finished yet.</p>')}
    ${sec('ended partners.', 'who i used to write with.', partners.length ? `<div class="list">${partners.map(partnerRow).join('')}</div>` : '<p class="empty">nobody here.</p>')}`;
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
function render() {
  const { page, id, anchor, q } = parse();
  const views = { '': vDashboard, muses: vMuses, muse: () => vMuse(id), partners: () => vPartners(q), partner: () => vPartner(id), character: () => vCharacter(id), relationship: () => vRelationship(id), plots: () => vPlots(q), plot: () => vPlot(id), tales: () => vTales(q), tale: () => vTale(id), thread: () => vChapter(id), read: () => vRead(id, q), readtale: () => vReadTale(id, q), sheet: () => vSheet(id, anchor, q), archive: vArchive, settings: vSettings };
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
  if (page === 'settings') { paintSync(); sync.preload(); remindState(); }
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
  if (act === 'reminders') { await toggleReminders(); return; }
  if (act === 'testremind') { await testReminder(); return; }
  const kind = a.dataset.kind;
  const id = a.dataset.id;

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
  store.onChange(e => { if (!e.remote) sync.scheduleSync(); render(); saveReminders(); });
  window.addEventListener('hashchange', render);
  render();
  sync.start();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  saveReminders();
})();
