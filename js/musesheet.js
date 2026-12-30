// Character sheets for muses and partners' characters: a blank Excel template to fill in, and importing a filled
// one as a muse. Tabs: how to fill, profile, stats, verses, HCs,
// playlists, writing samples.

const PROFILE = [
  ['name', 'name', 'the muse\'s full name (required)'],
  ['title', 'page title', 'e.g. the ghost hunter'],
  ['subtitle', 'subtitle bar', 'e.g. the believer'],
  ['summary', 'short summary', 'a paragraph for the muses list ("who they are" for a partner\'s character)'],
  ['personality', 'personality', 'paragraphs separated by a blank line'],
  ['bioSubtitle', 'biography subtitle', 'e.g. everyone has a story.'],
  ['bio', 'biography', 'paragraphs separated by a blank line'],
  ['likes', 'likes', 'one per line'],
  ['dislikes', 'dislikes', 'one per line'],
  ['fears', 'fears', 'one per line'],
  ['habits', 'habits', 'one per line'],
  ['strengths', 'strengths', 'one per line'],
  ['flaws', 'flaws', 'one per line'],
  ['goals', 'goals', 'one per line or a paragraph'],
  ['secrets', 'secrets', 'one per line or a paragraph'],
  ['versesSubtitle', 'verses subtitle', 'e.g. other lives, other hauntings.']
];
const STATS = ['name', 'age', 'dob', 'nationality', 'species', 'gender', 'occupation', 'height', 'hair', 'eyes', 'faceclaim'];
const LISTS = {
  stats: { tab: 'stats', cols: [['k', 'label', 18], ['v', 'value', 60]] },
  extras: { tab: 'custom sections', cols: [['title', 'section title', 26], ['text', 'text', 100]] },
  verses: { tab: 'verses', cols: [['name', 'verse name', 22], ['text', 'description', 90]] },
  hcs: { tab: 'HCs', cols: [['text', 'HC', 110]] },
  playlists: { tab: 'playlists', cols: [['title', 'title', 30], ['url', 'spotify or youtube link', 70]] },
  samples: { tab: 'writing samples', cols: [['title', 'title', 26], ['link', 'document link (optional)', 40], ['text', 'sample text (optional)', 90]] }
};

const fileName = n => String(n || 'character').replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'character';

let loading = null;
function loadExcel() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (!loading) loading = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = new URL('./vendor/exceljs.js', import.meta.url).href;
    s.onload = () => res(window.ExcelJS);
    s.onerror = () => { loading = null; rej(new Error('could not load the excel reader')); };
    document.head.appendChild(s);
  });
  return loading;
}

function header(ws, labels) {
  const r = ws.getRow(1);
  labels.forEach((l, i) => {
    const c = r.getCell(i + 1);
    c.value = l;
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF791613' } };
  });
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}
const wrap = col => { col.alignment = { wrapText: true, vertical: 'top' }; };

// With a muse or partner's character, the sheet comes filled in.
export async function downloadTemplate(item = null) {
  const X = await loadExcel();
  const wb = new X.Workbook();
  wb.creator = 'ghostlight';

  const how = wb.addWorksheet('how to fill');
  how.getColumn(1).width = 110;
  wrap(how.getColumn(1));
  [
    'ghostlight muse sheet',
    '',
    'fill in each tab, then on the muses page click "import a muse sheet" and choose this file.',
    'profile: one value per row in column B. only the name is required. leave anything you don\'t have yet empty.',
    'stats: one row per stat. the usual labels are already there; add or remove rows as you like.',
    'custom sections (e.g. a superhero persona), verses, HCs, playlists, writing samples: one row each. add as many rows as you need.',
    'this sheet works for my muses and for partners\' characters. anything left empty simply doesn\'t show.',
    'long text: start a new paragraph with a blank line (alt+enter twice in excel).',
    'pictures (portrait, mood board, custom section pictures) are added in the app after importing.',
    'don\'t rename the tabs or the first row of each tab.'
  ].forEach((t, i) => { const c = how.getCell(i + 1, 1); c.value = t; if (i === 0) c.font = { bold: true, size: 14 }; });

  const prof = wb.addWorksheet('profile');
  header(prof, ['field', 'value', 'notes', 'key']);
  prof.getColumn(1).width = 22;
  prof.getColumn(2).width = 100; wrap(prof.getColumn(2));
  prof.getColumn(3).width = 36;
  prof.getColumn(4).hidden = true;
  PROFILE.forEach(([key, label, note], i) => {
    const r = prof.getRow(i + 2);
    r.getCell(1).value = label; r.getCell(3).value = note; r.getCell(4).value = key;
    const v = item && (key === 'summary' ? item.summary || item.description : item[key]);
    if (v) r.getCell(2).value = v;
  });

  Object.entries(LISTS).forEach(([key, def]) => {
    const ws = wb.addWorksheet(def.tab);
    header(ws, def.cols.map(c => c[1]));
    def.cols.forEach((c, i) => { ws.getColumn(i + 1).width = c[2]; wrap(ws.getColumn(i + 1)); });
    const rows = item ? (item[key] || []).map(r => typeof r === 'string' ? { text: r } : r) : [];
    if (rows.length) rows.forEach((r, i) => def.cols.forEach(([k], j) => { if (r[k]) ws.getRow(i + 2).getCell(j + 1).value = r[k]; }));
    else if (key === 'stats') STATS.forEach((s, i) => { ws.getRow(i + 2).getCell(1).value = s; });
  });

  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = item ? `${fileName(item.name)} character sheet.xlsx` : 'ghostlight muse sheet.xlsx';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// Excel cells can hold plain text, numbers, dates, links or rich text.
function text(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (v.richText) return v.richText.map(r => r.text).join('');
  if (v.hyperlink) return v.text && typeof v.text === 'string' ? (v.hyperlink.startsWith('mailto:') ? v.text : v.hyperlink) : v.hyperlink;
  if ('result' in v) return text(v.result);
  if (v.text) return text(v.text);
  return '';
}
const clean = s => text(s).replace(/\r\n?/g, '\n').replace(/\s+$/, '').replace(/^\s+/, '');

function sheet(wb, name) {
  return wb.worksheets.find(w => w.name.trim().toLowerCase() === name.toLowerCase());
}

export async function parseMuseSheet(file) {
  const X = await loadExcel();
  const wb = new X.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const muse = {};

  const prof = sheet(wb, 'profile');
  if (!prof) throw new Error('this file has no "profile" tab');
  const byLabel = Object.fromEntries(PROFILE.map(([k, l]) => [l, k]));
  prof.eachRow((row, n) => {
    if (n === 1) return;
    const key = clean(row.getCell(4).value) || byLabel[clean(row.getCell(1).value).toLowerCase()];
    if (key && PROFILE.some(p => p[0] === key)) muse[key] = clean(row.getCell(2).value);
  });

  Object.entries(LISTS).forEach(([key, def]) => {
    const ws = sheet(wb, def.tab);
    if (!ws) return;
    const rows = [];
    ws.eachRow((row, n) => {
      if (n === 1) return;
      const o = {};
      def.cols.forEach(([k], i) => { o[k] = clean(row.getCell(i + 1).value); });
      // a stat label with no value is just the template's empty row
      if (key === 'stats' ? o.v : Object.values(o).some(Boolean)) rows.push(o);
    });
    muse[key] = rows;
  });

  if (!muse.name) throw new Error('the profile tab needs a name');
  return muse;
}

// ---------- partners in bulk ----------
// One row per partner. Blank cells are fine: only the name is needed.
const P_COLS = [
  ['name', 'name', 22], ['tumblr', 'tumblr handle', 22], ['discord', 'discord handle', 22],
  ['platform', 'where we write now', 18], ['stage', 'stage', 18], ['turn', 'whose turn', 16], ['flag', 'unsure fit', 12],
  ['pronouns', 'pronouns', 14], ['age', 'age', 8], ['where', 'where they live', 18], ['tz', 'time zone', 14], ['job', 'job', 20], ['pets', 'pets', 16],
  ['about', 'about them (one per line)', 50], ['prefs', 'their preferences', 50]
];
const P_STAGES = ['getting to know', 'plotting', 'character creation', 'writing', 'on hiatus', 'ended'];
// the quick facts on a partner's "about them", and the sheet column each comes from
export const P_FACTS = [['pronouns', 'pronouns'], ['age', 'age'], ['where', 'where / timezone'], ['job', 'job'], ['pets', 'pets']];
// "EST", "GMT", "new york" or a full zone like America/New_York
const TZ_WORDS = { est: 'America/New_York', edt: 'America/New_York', et: 'America/New_York', eastern: 'America/New_York', 'new york': 'America/New_York',
  cst: 'America/Chicago', cdt: 'America/Chicago', ct: 'America/Chicago', central: 'America/Chicago', mst: 'America/Denver', mdt: 'America/Denver', mountain: 'America/Denver',
  pst: 'America/Los_Angeles', pdt: 'America/Los_Angeles', pt: 'America/Los_Angeles', pacific: 'America/Los_Angeles',
  gmt: 'Europe/London', bst: 'Europe/London', uk: 'Europe/London', london: 'Europe/London', ireland: 'Europe/Dublin', wet: 'Europe/Lisbon', portugal: 'Europe/Lisbon',
  cet: 'Europe/Paris', cest: 'Europe/Paris', eet: 'Europe/Athens', ist: 'Asia/Kolkata', jst: 'Asia/Tokyo', aest: 'Australia/Sydney', aedt: 'Australia/Sydney', nzst: 'Pacific/Auckland' };
export function toZone(v) {
  const t = String(v || '').trim();
  if (!t) return '';
  const w = TZ_WORDS[t.toLowerCase()];
  if (w) return w;
  try { new Intl.DateTimeFormat('en', { timeZone: t.replace(/ /g, '_') }); return t.replace(/ /g, '_'); } catch { return ''; }
}
const P_TURNS = { 'i owe a reply': 'me', 'i owe': 'me', 'waiting on them': 'them', 'waiting': 'them', 'chatting ooc': 'ooc', 'ooc': 'ooc' };

export async function downloadPartnerSheet() {
  const X = await loadExcel();
  const wb = new X.Workbook();
  wb.creator = 'ghostlight';
  const how = wb.addWorksheet('how to fill');
  how.getColumn(1).width = 110;
  wrap(how.getColumn(1));
  [
    'ghostlight partners sheet',
    '',
    'one row per partner on the "partners" tab. only the name is required; leave anything you don\'t know empty.',
    'tumblr handle: their blog name (e.g. skeleton-rps). discord handle: their discord username.',
    'where we write now: tumblr, discord, or anything else.',
    'stage: getting to know, plotting, character creation, writing, on hiatus or ended.',
    'whose turn: i owe, waiting, ooc, or empty.',
    'unsure fit: yes if you\'re not sure they\'re a good match, otherwise empty.',
    'pronouns, age, where they live, job, pets: these fill the quick facts on "about them".',
    'time zone: EST, CST, MST, PST, GMT, CET, AEST, or a city zone like America/New_York. it gives them a clock in ghostlight.',
    'about them: one fact per line (alt+enter in excel), e.g. 31, front-end developer, 3 dogs.',
    'import it on the partners page with "import partners". anyone already in ghostlight (same name or handle) is updated from the sheet: details that differ are replaced, and about them / preferences are replaced when the sheet\'s text is longer.'
  ].forEach((t, i) => { const c = how.getCell(i + 1, 1); c.value = t; if (i === 0) c.font = { bold: true, size: 14 }; });
  const ws = wb.addWorksheet('partners');
  header(ws, P_COLS.map(c => c[1]));
  P_COLS.forEach((c, i) => { ws.getColumn(i + 1).width = c[2]; wrap(ws.getColumn(i + 1)); });
  for (let r = 2; r <= 200; r++) {
    ws.getCell(r, 5).dataValidation = { type: 'list', allowBlank: true, formulae: ['"' + P_STAGES.join(',') + '"'] };
    ws.getCell(r, 6).dataValidation = { type: 'list', allowBlank: true, formulae: ['"i owe,waiting,ooc"'] };
    ws.getCell(r, 7).dataValidation = { type: 'list', allowBlank: true, formulae: ['"yes"'] };
  }
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = 'ghostlight partners sheet.xlsx';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

export async function parsePartnerSheet(file) {
  const X = await loadExcel();
  const wb = new X.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = sheet(wb, 'partners');
  if (!ws) throw new Error('this file has no "partners" tab');
  // read columns by their header, so a moved column still works
  const head = {};
  ws.getRow(1).eachCell((c, n) => { const l = clean(c.value).toLowerCase(); const col = P_COLS.find(p => p[1] === l || p[0] === l); if (col) head[col[0]] = n; });
  if (!head.name) throw new Error('the partners tab needs a "name" column');
  const rows = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const o = {};
    Object.entries(head).forEach(([k, i]) => { const v = clean(row.getCell(i).value); if (v) o[k] = v; });
    if (!o.name) return;
    o.name = o.name.replace(/^@/, '');
    ['tumblr', 'discord'].forEach(k => { if (o[k]) o[k] = o[k].replace(/^@/, ''); });
    if (o.stage) o.stage = P_STAGES.find(s => s === o.stage.toLowerCase()) || '';
    if (o.turn) o.turn = P_TURNS[o.turn.toLowerCase()] ?? '';
    o.flag = /^(yes|y|true|x|unsure)$/i.test(o.flag || '');
    if (o.tz) o.tz = toZone(o.tz);
    rows.push(o);
  });
  return rows;
}
