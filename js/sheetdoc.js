// A muse's or partner's character's sheet as a Word document.
import * as store from './store.js';
import { loadDocx, parse } from './transcript.js';

const RED = '791613';
const PAIRS = [['likes', 'dislikes'], ['fears', 'habits'], ['strengths', 'flaws'], ['goals', 'secrets']];
const fileName = n => String(n || 'character').replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'character';

export async function downloadSheetDocx(kind, x) {
  const D = await loadDocx();
  const kids = [];
  const heading = text => kids.push(new D.Paragraph({
    spacing: { before: 320, after: 120 },
    border: { bottom: { color: RED, style: D.BorderStyle.SINGLE, size: 6, space: 4 } },
    children: [new D.TextRun({ text, bold: true, color: RED, allCaps: true, size: 24 })]
  }));
  // prose keeps its *italics* and **bold**; one item per line becomes bullets
  const body = text => {
    const lines = String(text || '').split('\n').map(s => s.trim()).filter(Boolean);
    const bullets = lines.length > 1 && lines.every(l => l.length < 160);
    parse(text).forEach(par => kids.push(new D.Paragraph({
      bullet: bullets ? { level: 0 } : undefined,
      spacing: { before: par.gap && !bullets ? 160 : 0, after: bullets ? 40 : 120, line: 290 },
      children: par.runs.map(r => new D.TextRun({ text: bullets ? r.t.replace(/^[-•*]\s*/, '') : r.t, bold: !!r.b, italics: !!r.i, strike: !!r.s, underline: r.u ? {} : undefined }))
    })));
  };
  const label = (k, v) => kids.push(new D.Paragraph({ spacing: { after: 60 }, children: [new D.TextRun({ text: k.toUpperCase() + ': ', bold: true, color: RED, size: 20 }), new D.TextRun({ text: v })] }));

  kids.push(new D.Paragraph({ heading: D.HeadingLevel.TITLE, children: [new D.TextRun({ text: x.name || 'character', font: 'Georgia' })] }));
  const sub = [x.title, x.subtitle].filter(Boolean).join(' · ');
  const owner = kind === 'characters' && store.get('partners', x.partnerId);
  if (sub || owner) kids.push(new D.Paragraph({ spacing: { after: 200 }, children: [new D.TextRun({ text: [sub, owner ? `${owner.name}'s muse` : ''].filter(Boolean).join('  ·  '), italics: true, color: '666666' })] }));

  // the portrait, when it's a picture saved in ghostlight
  if (x.portrait && !/^https?:/.test(x.portrait)) {
    try {
      const rec = await store.getImage(x.portrait);
      if (rec) {
        const bmp = await createImageBitmap(rec.blob);
        const w = 200, h = Math.round(200 * bmp.height / bmp.width);
        kids.push(new D.Paragraph({ spacing: { after: 160 }, children: [new D.ImageRun({ type: rec.blob.type.includes('png') ? 'png' : 'jpg', data: await rec.blob.arrayBuffer(), transformation: { width: w, height: h } })] }));
      }
    } catch {}
  }

  const stats = (x.stats || []).filter(s => s.k && s.v);
  if (stats.length) { heading('stats'); stats.forEach(s => label(s.k, s.v)); }
  const summary = kind === 'characters' ? x.description : x.summary;
  if (summary) { heading(kind === 'characters' ? 'who they are' : 'summary'); body(summary); }
  if (x.personality) { heading('personality'); body(x.personality); }
  if (x.bio) { heading('biography'); body(x.bio); }
  (x.extras || []).filter(e => e.title || e.text).forEach(e => { heading(e.title || 'untitled'); body(e.text); });
  PAIRS.flat().forEach(k => { if (x[k]) { heading(k); body(x[k]); } });
  if ((x.verses || []).length) { heading('verses & aus'); x.verses.forEach(v => { kids.push(new D.Paragraph({ spacing: { before: 80, after: 40 }, children: [new D.TextRun({ text: v.name || '', bold: true })] })); body(v.text); }); }
  const hcs = (x.hcs || []).filter(h => h.text);
  if (hcs.length) { heading('HCs'); hcs.forEach(h => body(h.text)); }
  if ((x.playlists || []).length) { heading('playlists'); x.playlists.forEach(p => label(p.title || 'playlist', p.url || '')); }
  const samples = (x.samples || []).filter(s => s.title || s.text || s.link);
  if (samples.length) {
    heading('writing samples');
    samples.forEach(s => {
      if (s.title) kids.push(new D.Paragraph({ spacing: { before: 80, after: 40 }, children: [new D.TextRun({ text: s.title, bold: true })] }));
      if (s.link) label('document', s.link);
      if (s.text) body(s.text);
    });
  }
  if (kind === 'characters' && x.notes) { heading('my notes'); body(x.notes); }

  const doc = new D.Document({
    creator: 'ghostlight',
    title: x.name || 'character sheet',
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    numbering: undefined,
    sections: [{ properties: { page: { margin: { top: 1100, bottom: 1100, left: 1250, right: 1250 } } }, children: kids }]
  });
  const blob = await D.Packer.toBlob(doc);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${fileName(x.name)} character sheet.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
