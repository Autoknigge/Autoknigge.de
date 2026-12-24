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
