import { newData, normalize } from "./core.js";
import { stamp } from "./sync.js";
// Speicherung im Browser (localStorage). Format = Sicherungsdatei der Android-App (E-Rechnung-Daten.json).
const BASE = "erechnung-web-daten";
// Bis zu drei Unternehmen: Profil 1 behält die bisherigen Schlüssel, Profil 2 und 3 bekommen -2 / -3 (Dateien im Ordner: P2-, P3-)
export const MAX = 3;
export const count = () => Math.min(MAX, Math.max(1, +localStorage.getItem("erechnung-web-profile") || 1));
export const active = () => Math.min(count() - 1, Math.max(0, +localStorage.getItem("erechnung-web-aktiv") || 0));
export const setActive = i => localStorage.setItem("erechnung-web-aktiv", String(i));
export const setCount = n => localStorage.setItem("erechnung-web-profile", String(n));
const sfx = i => i <= 0 ? "" : "-" + (i + 1);
export const TAG = active() <= 0 ? "" : "P" + (active() + 1) + "-";
export const LOGO = "erechnung-web-logo" + sfx(active());
const KEY = BASE + sfx(active());
export function nameOf(i) { try { const t = localStorage.getItem(BASE + sfx(i)); const n = t && JSON.parse(t).company.name; if (n && n.trim()) return n.trim(); } catch (e) {} return "Unternehmen " + (i + 1); }
/** Entfernt das zuletzt angelegte Profil; die Daten bleiben als Kopie im Browser (…-geloescht-…). */
export function removeLast() {
  const n = count(); if (n <= 1) return false; const i = n - 1, ts = Date.now();
  for (const k of [BASE, "erechnung-web-logo"]) { const v = localStorage.getItem(k + sfx(i)); if (v != null) { localStorage.setItem(k + sfx(i) + "-geloescht-" + ts, v); localStorage.removeItem(k + sfx(i)); } }
  setCount(n - 1); if (active() >= n - 1) setActive(0); return true;
}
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
