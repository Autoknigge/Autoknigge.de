// Zugangscodes für die Vollversion der Web-Version. Die Prüfung läuft ganz im Browser (ECDSA P-256),
// es wird nichts übertragen. Codeformat: ER1-<Daten>.<Signatur>, beide base64url.
import { PUBKEY } from "./lizenz-key.js";
export const FREE_PER_MONTH = 5;
export const PLAY_URL = "https://play.google.com/store/apps/details?id=de.autoknigge.erechnung";
const KEY = "erechnung-web-lizenz";
let info = null; // { label, type, until } bei gültigem Code

const b64u = s => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };

/** Prüft einen Code. Gibt { ok, label, type, until } oder { ok:false, why } zurück. */
export async function check(code) {
  try {
    code = String(code || "").replace(/\s+/g, "");
    if (!code.startsWith("ER1-")) return { ok: false, why: "Das ist kein gültiger Zugangscode." };
    const [p, s] = code.slice(4).split(".");
    if (!p || !s) return { ok: false, why: "Der Code ist unvollständig. Bitte komplett kopieren." };
    const key = await crypto.subtle.importKey("jwk", PUBKEY, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, b64u(s), new TextEncoder().encode(p));
    if (!ok) return { ok: false, why: "Der Code ist nicht gültig." };
    const d = JSON.parse(new TextDecoder().decode(b64u(p)));
    if (d.e && d.e < new Date().toISOString().slice(0, 10)) return { ok: false, why: "Der Code ist am " + d.e.split("-").reverse().join(".") + " abgelaufen." };
    return { ok: true, label: String(d.n || ""), type: d.t || "pro", until: d.e || "" };
  } catch (e) { return { ok: false, why: "Der Code konnte nicht geprüft werden." }; }
}

/** Beim Start: gespeicherten Code prüfen. */
export async function init() {
  info = null;
  if (!PUBKEY) return;
  const c = localStorage.getItem(KEY);
  if (c) { const r = await check(c); if (r.ok) info = r; }
}
export const gated = () => !!PUBKEY;
export const isPro = () => !PUBKEY || !!info;
export const holder = () => info;
export async function activate(code) {
  const r = await check(code);
  if (r.ok) { localStorage.setItem(KEY, String(code).replace(/\s+/g, "")); info = r; }
  return r;
}
export function remove() { localStorage.removeItem(KEY); info = null; }
