// Liest die verschlüsselte Sicherung der Android-App (.erbackup): "ERBK"+1, Salt 16, IV 12, AES-256-GCM, PBKDF2-SHA256 200000, darin ein ZIP mit daten.json und logo.jpg.
const MAGIC = [69, 82, 66, 75, 1];
export const isErBackup = u8 => u8.length > 33 && MAGIC.every((b, i) => u8[i] === b);
async function inflateRaw(u8) { const ds = new DecompressionStream("deflate-raw"); const w = ds.writable.getWriter(); w.write(u8); w.close(); return new Uint8Array(await new Response(ds.readable).arrayBuffer()); }
export async function decryptErBackup(u8, password) {
  const key0 = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: u8.slice(5, 21), iterations: 200000, hash: "SHA-256" }, key0, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u8.slice(21, 33), additionalData: new Uint8Array(MAGIC), tagLength: 128 }, key, u8.slice(33))); }
  catch (e) { return null; }
}
/** ZIP über das Inhaltsverzeichnis lesen (Android schreibt die Größen oft erst hinter die Daten). */
export async function unzip(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let e = u8.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("Die Sicherung ist beschädigt.");
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = {};
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("Die Sicherung ist beschädigt.");
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), raw = u8.subarray(start, start + csize);
    if (!name.endsWith("/")) out[name] = method === 0 ? raw : await inflateRaw(raw);
  }
  return out;
}

// ---- Erzeugen (für „Wiederherstellen“ in der App) ----
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u8 => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
/** ZIP ohne Kompression (genügt: die Sicherung ist ohnehin klein). files: { name: Uint8Array } */
export function zipStore(files) {
  const enc = new TextEncoder(), parts = [], cd = []; let off = 0;
  for (const [name, data] of Object.entries(files)) {
    const nb = enc.encode(name), crc = crc32(data), lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(lh.buffer), nb, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nb.length, true); ch.setUint32(42, off, true);
    cd.push(new Uint8Array(ch.buffer), nb); off += 30 + nb.length + data.length;
  }
  const cdLen = cd.reduce((a, x) => a + x.length, 0), eo = new DataView(new ArrayBuffer(22));
  eo.setUint32(0, 0x06054b50, true); eo.setUint16(8, Object.keys(files).length, true); eo.setUint16(10, Object.keys(files).length, true); eo.setUint32(12, cdLen, true); eo.setUint32(16, off, true);
  const all = [...parts, ...cd, new Uint8Array(eo.buffer)], out = new Uint8Array(all.reduce((a, x) => a + x.length, 0)); let o = 0; for (const x of all) { out.set(x, o); o += x.length; } return out;
}
export async function encryptErBackup(plain, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key0 = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 200000, hash: "SHA-256" }, key0, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new Uint8Array(MAGIC), tagLength: 128 }, key, plain));
  const out = new Uint8Array(33 + ct.length); out.set(MAGIC, 0); out.set(salt, 5); out.set(iv, 21); out.set(ct, 33); return out;
}
