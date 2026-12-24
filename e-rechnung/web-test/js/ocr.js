// Texterkennung im Browser (Tesseract, komplett lokal: nichts wird hochgeladen). Wird erst beim ersten Foto geladen.
const base = new URL("../vendor/tess/", import.meta.url).href;
let workerP = null, onProg = null;
const loadScript = src => new Promise((res, rej) => { if (window.Tesseract) return res(); const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Texterkennung konnte nicht geladen werden.")); document.head.appendChild(s); });
async function worker() {
  if (!workerP) workerP = (async () => {
    await loadScript(base + "tesseract.min.js");
    return window.Tesseract.createWorker("deu", 1, { workerPath: base + "worker.min.js", corePath: base, langPath: base, gzip: true, logger: m => onProg && onProg(m) });
  })().catch(e => { workerP = null; throw e; });
  return workerP;
}
async function toCanvas(file, maxSide = 2400) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const sc = Math.min(1, maxSide / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
  c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); return c;
}
function rotate(c, deg) {
  if (!deg) return c; const o = document.createElement("canvas"), sw = deg % 180 !== 0;
  o.width = sw ? c.height : c.width; o.height = sw ? c.width : c.height; const g = o.getContext("2d");
  g.translate(o.width / 2, o.height / 2); g.rotate(deg * Math.PI / 180); g.drawImage(c, -c.width / 2, -c.height / 2); return o;
}
/** Zeilen mit großen Lücken bekommen zwei Leerzeichen, damit der Leser einzelne Felder trennen kann. */
function textOf(data) {
  const out = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
    const ws = (l.words || []).filter(w => w.text && w.text.trim()); if (!ws.length) continue;
    const h = Math.max(8, l.bbox ? l.bbox.y1 - l.bbox.y0 : 20); let s = ws[0].text;
    for (let i = 1; i < ws.length; i++) s += (ws[i].bbox.x0 - ws[i - 1].bbox.x1 > h * 0.9 ? "  " : " ") + ws[i].text;
    out.push(s);
  }
  return out.length ? out.join("\n") : (data.text || "");
}
const KEYS = /kennzeichen|zulassung|bescheinigung|fahrzeug|identifizierung|halter|hersteller|erstzulassung|handelsbezeichnung/gi;
const score = t => (t.match(KEYS) || []).length + (/\b[A-HJ-NPR-Z0-9]{17}\b/.test(t.toUpperCase()) ? 3 : 0);
/** Liest den Text eines Fotos; probiert bei Bedarf gedrehte Fassungen. Liefert { text, score, rotation }. */
export async function readPhoto(file, progress) {
  onProg = progress ? (m => { if (m.status) progress(m.status, m.progress || 0); }) : null;
  const w = await worker(), src = await toCanvas(file); let best = null;
  for (const deg of [0, 90, 270, 180]) {
    progress && progress("rotation", deg);
    const { data } = await w.recognize(rotate(src, deg), {}, { blocks: true });
    const t = textOf(data), s = score(t);
    if (!best || s > best.score) best = { text: t, score: s, rotation: deg };
    if (s >= 5) break;
  }
  return best;
}

const pdfBase = new URL("../vendor/pdfjs/", import.meta.url).href;
async function recognizeCanvas(c) { const w = await worker(); const { data } = await w.recognize(c, {}, { blocks: true }); return textOf(data); }
const alnum = t => (t.match(/[\p{L}\p{N}]/gu) || []).length;
async function pdfPageTexts(file, progress) {
  const pdfjs = await import(pdfBase + "pdf.min.mjs"); pdfjs.GlobalWorkerOptions.workerSrc = pdfBase + "pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; const out = [];
  for (let n = 1; n <= Math.min(2, doc.numPages); n++) {
    const page = await doc.getPage(n), tc = await page.getTextContent();
    const items = tc.items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], h: Math.max(6, i.height || 10), w: i.width || 0 }));
    items.sort((a, b) => b.y - a.y || a.x - b.x); const rows = [];
    for (const it of items) { const r = rows[rows.length - 1]; if (r && Math.abs(r.y - it.y) < 0.5 * r.h) r.items.push(it); else rows.push({ y: it.y, h: it.h, items: [it] }); }
    let text = rows.map(r => { r.items.sort((a, b) => a.x - b.x); let s = r.items[0].s; for (let i = 1; i < r.items.length; i++) { const p = r.items[i - 1]; s += (r.items[i].x - (p.x + p.w) > r.h * 1.2 ? "  " : " ") + r.items[i].s; } return s; }).join("\n");
    if (alnum(text) < 40) { // Scan ohne Textebene: Seite als Bild lesen
      progress && progress("Seite wird gelesen", 0);
      const vp0 = page.getViewport({ scale: 1 }), sc = 2000 / Math.max(vp0.width, vp0.height), vp = page.getViewport({ scale: sc });
      const c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: g, viewport: vp }).promise; text = await recognizeCanvas(c);
    }
    out.push(text);
  }
  return out.join("\n");
}
/** Liest den Text eines Fotos oder PDFs (Briefbogen, Rechnung, Visitenkarte). PDFs mit Textebene werden direkt gelesen. */
export async function readDocument(file, progress) {
  onProg = progress ? (m => { if (m.status) progress(m.status, m.progress || 0); }) : null;
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head.subarray(0, 4)) === "%PDF") return { text: await pdfPageTexts(file, progress), rotation: 0 };
  const src = await toCanvas(file); let best = null;
  for (const deg of [0, 90, 270, 180]) {
    progress && progress("rotation", deg);
    const t = await recognizeCanvas(rotate(src, deg)), s = alnum(t);
    if (!best || s > best.n) best = { text: t, n: s, rotation: deg };
    if (s >= 120) break;
  }
  return { text: best.text, rotation: best.rotation };
}
