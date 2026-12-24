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
