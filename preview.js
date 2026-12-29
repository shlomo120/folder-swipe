// Runs in a sandboxed frame with no access to the app or to other files: it gets one file's bytes and draws them.
const out = document.getElementById('out');
const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'node_modules/' + src; s.onload = ok; s.onerror = () => no(new Error('load ' + src)); document.head.append(s); });
const ROWS = 300, COLS = 60;

const draw = {
  async docx(d) {
    await load('jszip/dist/jszip.min.js'); await load('docx-preview/dist/docx-preview.min.js');
    await docx.renderAsync(d.bytes, out, null, { renderAltChunks: false, useBase64URL: true });
  },
  async pptx(d) {
    await load('pptx-preview/dist/pptx-preview.umd.js');
    const w = Math.min(innerWidth - 40, 1100);
    await pptxPreview.init(out, { width: w, height: Math.round(w * 9 / 16) }).preview(d.bytes);
  },
  async sheet(d) {
    await load('xlsx/dist/xlsx.full.min.js');
    const wb = d.text != null ? XLSX.read(d.text, { type: 'string', sheetRows: ROWS + 1, raw: true }) : XLSX.read(d.bytes, { sheetRows: ROWS + 1 });
    const nav = document.createElement('nav'), body = document.createElement('div');
    const show = name => {
      for (const b of nav.children) b.setAttribute('aria-pressed', b.textContent === name);
      const ws = wb.Sheets[name], rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
      const table = document.createElement('table');
      for (const r of rows.slice(0, ROWS)) { const tr = table.insertRow(); for (const c of r.slice(0, COLS)) { const td = tr.insertCell(); td.textContent = c; td.dir = 'auto'; } }
      body.dir = wb.Workbook?.Views?.[0]?.RTL || (d.text != null && /[א-ת]/.test(rows[0])) ? 'rtl' : 'ltr';
      body.replaceChildren(table);
      if (!rows.length || rows.length > ROWS) { const p = document.createElement('p'); p.dir = 'rtl'; p.textContent = rows.length ? `מוצגות ${ROWS} השורות הראשונות` : 'הגיליון ריק'; body.append(p); }
    };
    if (wb.SheetNames.length > 1) for (const n of wb.SheetNames) { const b = document.createElement('button'); b.textContent = n; b.onclick = () => show(n); nav.append(b); }
    out.append(...(nav.children.length ? [nav] : []), body);
    show(wb.SheetNames[0]);
  },
};
// ---- a line of text that could name the file: the title, or the biggest line on the first page
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', A = 'http://schemas.openxmlformats.org/drawingml/2006/main', P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const letters = s => (s.match(/\p{L}/gu) || []).length;
const xml = async (d, name) => { await load('jszip/dist/jszip.min.js'); const z = await JSZip.loadAsync(d.bytes); return new DOMParser().parseFromString(await z.file(name).async('string'), 'text/xml'); };
const textOf = (n, ns) => [...n.getElementsByTagNameNS(ns, 't')].map(t => t.textContent).join('');
const suggest = {
  async docx(d) {
    const ps = [...(await xml(d, 'word/document.xml')).getElementsByTagNameNS(W, 'p')].slice(0, 200).filter(p => letters(textOf(p, W)) >= 3);
    const styled = ps.find(p => /^(title|heading ?1|1|a3)$/i.test(p.getElementsByTagNameNS(W, 'pStyle')[0]?.getAttributeNS(W, 'val') || ''));
    return textOf(styled || ps[0], W);
  },
  async pptx(d) {
    const sps = [...(await xml(d, 'ppt/slides/slide1.xml')).getElementsByTagNameNS(P, 'sp')].filter(s => letters(textOf(s, A)) >= 3);
    return textOf(sps.find(s => /title/i.test(s.getElementsByTagNameNS(P, 'ph')[0]?.getAttribute('type') || '')) || sps[0], A);
  },
  async pdf(d) {
    const base = 'fswipe://app/node_modules/pdfjs-dist/build/';
    globalThis.pdfjsWorker = await import(base + 'pdf.worker.min.mjs'); // same thread: a sandboxed frame may not start a worker
    const doc = await (await import(base + 'pdf.min.mjs')).getDocument({ data: d.bytes, isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
    const lines = [];
    for (const i of (await (await doc.getPage(1)).getTextContent()).items) {
      const y = i.transform[5], h = Math.round(Math.hypot(i.transform[2], i.transform[3])), l = lines.at(-1);
      if (l && Math.abs(l.y - y) < 2) { l.text += i.str; l.h = Math.max(l.h, h); } else lines.push({ y, h, text: i.str });
    }
    const good = lines.filter(l => letters(l.text) >= 4);
    return good.length ? good.reduce((a, b) => b.h > a.h ? b : a).text : (await doc.getMetadata()).info.Title;
  },
};
addEventListener('message', async e => {
  if (e.source !== parent) return;
  if (e.data.suggest) return parent.postMessage({ text: await suggest[e.data.suggest](e.data).catch(() => null) }, '*');
  try { await draw[e.data.kind](e.data); parent.postMessage({ ok: true }, '*'); } catch (err) { parent.postMessage({ ok: false, error: String(err) }, '*'); }
});
