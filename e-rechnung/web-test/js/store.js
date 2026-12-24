import { newData, normalize } from "./core.js";
import { stamp } from "./sync.js";
// Speicherung im Browser (localStorage). Format = Sicherungsdatei der Android-App (E-Rechnung-Daten.json).
const KEY = "erechnung-web-daten";
export function load() {
  try { const t = localStorage.getItem(KEY); if (t) return normalize(JSON.parse(t)); } catch (e) { try { localStorage.setItem(KEY + "-defekt", localStorage.getItem(KEY) || ""); } catch (_) {} }
  return normalize(newData());
}
export function save(data) {
  try { stamp(data); } catch (e) {}
  try { localStorage.setItem(KEY, JSON.stringify(data)); localStorage.setItem(KEY + "-zeit", String(Date.now())); return true; } catch (e) { return false; }
}
export const lastSave = () => +localStorage.getItem(KEY + "-zeit") || 0;
export function exportJson(data) { return JSON.stringify(data, null, 1); }
export function importJson(text) {
  const o = JSON.parse(text);
  if (!o || typeof o !== "object" || !("company" in o || "invoices" in o)) throw new Error("Keine Sicherungsdatei der E-Rechnung-App.");
  return normalize(o);
}
export function download(name, mime, content) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
