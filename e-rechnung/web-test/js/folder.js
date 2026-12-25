// Sicherungsordner auf dem Rechner (File System Access API: Chrome, Edge). Das Handle bleibt in IndexedDB erhalten.
const DB = "erechnung-web-fs", ST = "h", KEY = "ordner";
export const supported = () => typeof window.showDirectoryPicker === "function";
const idb = () => new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export async function getHandle() { try { const db = await idb(); return await new Promise(res => { const q = db.transaction(ST).objectStore(ST).get(KEY); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch (e) { return null; } }
async function setHandle(h) { const db = await idb(); await new Promise((res, rej) => { const t = db.transaction(ST, "readwrite"); t.objectStore(ST).put(h, KEY); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
export async function forget() { try { const db = await idb(); db.transaction(ST, "readwrite").objectStore(ST).delete(KEY); } catch (e) {} }
export async function pick() { const h = await window.showDirectoryPicker({ id: "erechnung", mode: "readwrite", startIn: "documents" }); await setHandle(h); return h; }
export async function hasPermission(h, ask) {
  try { let p = await h.queryPermission({ mode: "readwrite" }); if (p === "granted") return true; if (ask) p = await h.requestPermission({ mode: "readwrite" }); return p === "granted"; } catch (e) { return false; }
}
export async function write(h, name, text) { const fh = await h.getFileHandle(name, { create: true }); const w = await fh.createWritable(); await w.write(text); await w.close(); }
export async function read(h, name) { const fh = await h.getFileHandle(name); return await (await fh.getFile()).text(); }
export async function readDataUrl(h, name) { const fh = await h.getFileHandle(name); const f = await fh.getFile(); return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); }); }
