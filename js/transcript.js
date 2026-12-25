// Thread transcripts: posts pasted from Discord or Tumblr, shown as a
// timeline, read in full, and downloaded as Word or PDF.
import * as store from './store.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Discord formatting ----------
// **bold**  *italic* or _italic_  ***both***  __underline__  ~~strike~~  > quote
const MARK = /(\*\*\*|\*\*|__|~~|\*|_)/;
const EFFECT = { '***': ['b', 'i'], '**': ['b'], '__': ['u'], '~~': ['s'], '*': ['i'], '_': ['i'] };

function runsOf(line) {
  const parts = line.split(MARK);
  const on = {};
  const runs = [];
  parts.forEach((p, i) => {
    if (EFFECT[p]) {
      // A single underscore inside a word (like snake_case) stays as text.
      if (p === '_' && !on[p]) {
        const before = parts[i - 1] || '', after = parts[i + 1] || '';
        if (/\w$/.test(before) && /^\w/.test(after)) { runs.push({ t: p }); return; }
      }
      if (on[p]) { on[p] = false; return; }
      if (parts.slice(i + 1).includes(p)) { on[p] = true; return; }
    }
    if (!p) return;
    const fx = {};
    Object.keys(on).forEach(m => { if (on[m]) EFFECT[m].forEach(k => (fx[k] = true)); });
    runs.push({ t: p, ...fx });
  });
  return runs;
}

// Each non-empty line is a paragraph; a blank line adds a gap before the next.
export function parse(text) {
  const out = [];
  let gap = false;
  String(text || '').replace(/\r/g, '').split('\n').forEach(raw => {
    if (!raw.trim()) { gap = true; return; }
    let line = raw, quote = false;
    const m = raw.match(/^\s*>\s?(.*)$/);
    if (m) { quote = true; line = m[1]; }
    out.push({ quote, gap: gap && out.length > 0, runs: runsOf(line) });
    gap = false;
  });
  return out;
}

export function toHtml(text) {
  return parse(text).map(p => {
    const inner = p.runs.map(r => {
      let h = esc(r.t);
      if (r.b) h = `<strong>${h}</strong>`;
      if (r.i) h = `<em>${h}</em>`;
      if (r.u) h = `<u>${h}</u>`;
      if (r.s) h = `<s>${h}</s>`;
      return h;
    }).join('');
    return `<p class="${p.quote ? 'q' : ''}${p.gap ? ' gap' : ''}">${inner}</p>`;
  }).join('');
}

export function preview(text, max = 120) {
  const plain = String(text || '').replace(/[*_~>|]/g, '').replace(/\s+/g, ' ').trim();
  const first = plain.match(/^.{20,}?[.!?…](\s|$)/);
  let s = first && first[0].length <= max ? first[0].trim() : plain.slice(0, max);
  if (s.length < plain.length && !first) s = s.replace(/\s+\S*$/, '') + '…';
  return s;
}

// ---------- names ----------
// A thread's pairing and partner live on its tale.
const base = x => (x && x.taleId && store.get('tales', x.taleId)) || x;
const ROMAN = n => { const r = [['x', 10], ['ix', 9], ['v', 5], ['iv', 4], ['i', 1]]; let o = ''; r.forEach(([k, v]) => { while (n >= v) { o += k; n -= v; } }); return o; };
export function speakers(x) {
  const t = base(x);
  const r = t.relationshipId && store.get('relationships', t.relationshipId);
  const m = r && store.get('muses', r.museId);
  const c = r && store.get('characters', r.characterId);
  const p = t.partnerId && store.get('partners', t.partnerId);
  return {
    me: m ? m.name.split(' ')[0] : 'me',
    them: c ? c.name.split(' ')[0] : (p ? p.name : 'them'),
    meWriter: 'diana',
    themWriter: p ? p.name : ''
  };
}

export function niceDate(s) {
  if (!s) return '';
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function meta(x) {
  const t = base(x);
  const p = t.partnerId && store.get('partners', t.partnerId);
  const r = t.relationshipId && store.get('relationships', t.relationshipId);
  const pl = t.plotId && store.get('plots', t.plotId);
  const sp = speakers(t);
  return [x !== t ? t.name : '', p ? `with ${p.name}` : '', r ? `${sp.me} × ${sp.them}` : '', r?.au || '', pl ? pl.name : '', t.platform || ''].filter(Boolean).join(' · ');
}

// ---------- the read-it-all views ----------
const postsHtml = (sp, posts) => posts.length ? posts.map((p, i) => `<section class="dpost">
        <div class="dhead"><span class="chip${p.who === 'them' ? ' ghost' : ''}">${esc(p.who === 'them' ? sp.them : sp.me)}</span><span class="muted">${esc(niceDate(p.date))}</span><span class="muted">#${i + 1}</span></div>
        <div class="ptext">${toHtml(p.text)}</div></section>`).join('') : '<p class="empty">no posts yet.</p>';

export function readTaleView(t, chapters) {
  const sp = speakers(t);
  return `<div class="noprint head"><a class="back grow" href="#/tale/${encodeURIComponent(t.id)}">‹ back to the tale</a>
      <button class="btn" type="button" data-act="taledocx" data-id="${esc(t.id)}">download word</button>
      <button class="btn" type="button" data-act="talepdf" data-id="${esc(t.id)}">download pdf</button></div>
    <article class="doc">
      <h1 class="t">${esc(t.name)}.</h1>
      <div class="sub">${esc(meta(t)) || '&nbsp;'}</div>
      ${chapters.map((c, i) => `<section class="dchapter"><h2 class="t">${ROMAN(i + 1)}. ${esc(c.name)}.</h2>${c.description ? `<p class="muted">${esc(c.description)}</p>` : ''}${postsHtml(sp, c.posts || [])}</section>`).join('') || '<p class="empty">no threads yet.</p>'}
    </article>`;
}

export function readView(t) {
  const sp = speakers(t);
  const posts = t.posts || [];
  return `<div class="noprint head"><a class="back grow" href="#/thread/${encodeURIComponent(t.id)}">‹ back to the thread</a>
      <button class="btn" type="button" data-act="docx" data-id="${esc(t.id)}">download word</button>
      <button class="btn" type="button" data-act="pdf" data-id="${esc(t.id)}">download pdf</button></div>
    <article class="doc">
      <h1 class="t">${esc(t.name)}.</h1>
      <div class="sub">${esc(meta(t)) || '&nbsp;'}</div>
      ${postsHtml(sp, posts)}
    </article>`;
}

// ---------- downloads ----------
let docxLoading = null;
export function loadDocx() {
  if (window.docx) return Promise.resolve(window.docx);
  if (!docxLoading) docxLoading = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = new URL('./vendor/docx.js', import.meta.url).href;
    s.onload = () => res(window.docx);
    s.onerror = () => { docxLoading = null; rej(new Error('could not load the word maker')); };
    document.head.appendChild(s);
  });
  return docxLoading;
}

const fileName = t => (t.name || 'thread').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, ' ') || 'thread';

const RED = '791613';
function addPosts(D, kids, sp, posts) {
  posts.forEach((p, i) => {
    kids.push(new D.Paragraph({
      spacing: { before: 360, after: 120 },
      border: { bottom: { color: RED, style: D.BorderStyle.SINGLE, size: 6, space: 4 } },
      children: [
        new D.TextRun({ text: p.who === 'them' ? sp.them : sp.me, bold: true, color: RED, allCaps: true }),
        new D.TextRun({ text: `   ${niceDate(p.date)}   #${i + 1}`, color: '888888', size: 18 })
      ]
    }));
    parse(p.text).forEach(par => kids.push(new D.Paragraph({
      spacing: { before: par.gap ? 200 : 0, after: 120, line: 300 },
      indent: par.quote ? { left: 480 } : undefined,
      children: par.runs.map(r => new D.TextRun({ text: r.t, bold: !!r.b, italics: !!r.i || par.quote, strike: !!r.s, underline: r.u ? {} : undefined }))
    })));
  });
}
const header = (D, t) => [
  new D.Paragraph({ heading: D.HeadingLevel.TITLE, children: [new D.TextRun({ text: t.name || 'thread', font: 'Georgia' })] }),
  new D.Paragraph({ spacing: { after: 300 }, children: [new D.TextRun({ text: meta(t), italics: true, color: '666666' })] })
];

export async function downloadDocx(t) {
  const D = await loadDocx();
  const kids = header(D, t);
  addPosts(D, kids, speakers(t), t.posts || []);
  await save(D, t, kids);
}

export async function downloadTaleDocx(t, chapters) {
  const D = await loadDocx();
  const sp = speakers(t);
  const kids = header(D, t);
  chapters.forEach((c, i) => {
    kids.push(new D.Paragraph({ heading: D.HeadingLevel.HEADING_1, pageBreakBefore: i > 0, spacing: { before: 240, after: 80 }, children: [new D.TextRun({ text: `${ROMAN(i + 1)}. ${c.name || 'thread'}`, font: 'Georgia', color: RED })] }));
    if (c.description) kids.push(new D.Paragraph({ spacing: { after: 160 }, children: [new D.TextRun({ text: c.description, italics: true, color: '666666' })] }));
    addPosts(D, kids, sp, c.posts || []);
  });
  await save(D, t, kids);
}

async function save(D, t, kids) {
  const doc = new D.Document({
    creator: 'ghostlight',
    title: t.name || 'thread',
    styles: { default: { document: { run: { font: 'Calibri', size: 23 } } } },
    sections: [{ properties: { page: { margin: { top: 1200, bottom: 1200, left: 1300, right: 1300 } } }, children: kids }]
  });
  const blob = await D.Packer.toBlob(doc);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName(t) + '.docx';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
