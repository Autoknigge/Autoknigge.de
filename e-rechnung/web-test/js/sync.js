// Abgleich zwischen Handy (App) und Browser: jeder Beleg/Kunde merkt sich seine Änderungszeit, Löschungen werden vermerkt.
// Dieselbe Logik steckt in Sync.kt der App. Zustand: data.sync = { meta: { schlüssel: {h, t} }, deleted: { schlüssel: t } }
const SECTIONS = {
  "s:company": d => d.company,
  "s:catalog": d => ({ catalog: d.catalog, catalogName: d.catalogName, catalogId: d.catalogId || "", catalogMerker: d.catalogMerker || {} }),
  "s:pakete": d => ({ pakete: d.pakete || [] }),
  "s:signature": d => d.signature,
  "s:settings": d => ({ prefix: d.prefix, kleinunternehmer: d.kleinunternehmer, payDays: d.payDays, defaultVat: d.defaultVat, autoCatalog: d.autoCatalog, skontoPct: d.skontoPct, skontoDays: d.skontoDays, payMethod: d.payMethod, payMethods: d.payMethods, vehicleMode: d.vehicleMode, objTypes: d.objTypes, objTypesInit: d.objTypesInit, freeNumbers: d.freeNumbers }),
};
const SECTION_APPLY = {
  "s:company": (d, v) => { d.company = v; },
  "s:catalog": (d, v) => { d.catalog = v.catalog; d.catalogName = v.catalogName; d.catalogId = v.catalogId || ""; d.catalogMerker = v.catalogMerker || {}; },
  "s:pakete": (d, v) => { d.pakete = v.pakete || []; },
  "s:signature": (d, v) => { d.signature = v; },
  "s:settings": (d, v) => { Object.assign(d, v); },
};
const LISTS = [["invoices", "i:", i => i.id], ["customers", "c:", c => (c.name || "").trim().toLowerCase() + "|" + (c.zip || "").trim()], ["expenses", "e:", e => e.id], ["trash", "t:", t => t.id]];
const DAY = 86400000, KEEP_DELETED = 400 * DAY;

export function canon(v) {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number") return String(+v);
  if (typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  return "{" + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
}
export function hash(v) { const s = canon(v); let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16) + ":" + s.length; }

function items(d) {
  const out = [];
  for (const [name, pre, kf] of LISTS) for (const it of d[name] || []) if (kf(it) && kf(it) !== "|") out.push([pre + kf(it), it, "list"]);
  for (const [k, f] of Object.entries(SECTIONS)) out.push([k, f(d), "section"]);
  return out;
}
/** Aktualisiert d.sync: neue/geänderte Einträge bekommen die Zeit jetzt, verschwundene werden als gelöscht vermerkt. */
export function stamp(d, now = Date.now()) {
  const prev = d.sync && d.sync.meta ? d.sync : null, initial = !prev;
  const meta = {}, deleted = Object.assign({}, prev ? prev.deleted : {});
  for (const [key, it] of items(d)) {
    const h = hash(it), p = prev && prev.meta[key];
    if (p && (p.h === h || p.h === "")) meta[key] = { h, t: p.t };
    else meta[key] = { h, t: initial ? 0 : now };
  }
  if (prev) for (const key of Object.keys(prev.meta)) if (!(key in meta) && /^[icet]:/.test(key)) deleted[key] = now;
  for (const key of Object.keys(deleted)) if (key in meta && deleted[key] <= meta[key].t) delete deleted[key]; else if (now - deleted[key] > KEEP_DELETED) delete deleted[key];
  d.sync = { meta, deleted };
  return d.sync;
}
const score = it => ((it.payments || []).length + (it.reminders || []).length + (it.exported ? 1 : 0) + (it.paid ? 1 : 0)) || 0;

/** Führt incoming (Daten aus der Datei) in local ein. Gibt { data, stats } zurück; local wird nicht verändert. */
export function mergeSync(local, incoming, now = Date.now()) {
  stamp(local, now); if (!incoming.sync || !incoming.sync.meta) incoming = Object.assign({}, incoming, { sync: { meta: {}, deleted: {} } });
  const out = structuredClone(local), stats = { added: 0, updated: 0, removed: 0, conflicts: 0 };
  const lm = local.sync.meta, rm = incoming.sync.meta, ld = local.sync.deleted || {}, rd = incoming.sync.deleted || {};
  const meta = {}, deleted = {};
  for (const [k, v] of Object.entries(ld)) deleted[k] = v; for (const [k, v] of Object.entries(rd)) deleted[k] = Math.max(deleted[k] || 0, v);
  for (const [name, pre, kf] of LISTS) {
    const L = new Map((local[name] || []).filter(x => kf(x) && kf(x) !== "|").map(x => [kf(x), x])), R = new Map((incoming[name] || []).filter(x => kf(x) && kf(x) !== "|").map(x => [kf(x), x]));
    const res = [];
    for (const key of new Set([...L.keys(), ...R.keys()])) {
      const k = pre + key, l = L.get(key), r = R.get(key), tL = (lm[k] || {}).t || 0, tR = (rm[k] || {}).t || 0;
      if (l && r) {
        if (canon(l) === canon(r)) { res.push(l); meta[k] = { h: "", t: Math.max(tL, tR) }; }
        else if (tR > tL) { res.push(r); meta[k] = { h: "", t: tR }; stats.updated++; }
        else if (tL > tR) { res.push(l); meta[k] = { h: "", t: tL }; }
        else { stats.conflicts++; if (score(r) > score(l)) { res.push(r); stats.updated++; } else res.push(l); meta[k] = { h: "", t: tL }; }
      } else if (l) { if ((rd[k] || 0) > tL) { stats.removed++; continue; } res.push(l); meta[k] = { h: "", t: tL }; }
      else { if ((ld[k] || 0) > tR) continue; res.push(structuredClone(r)); meta[k] = { h: "", t: tR }; stats.added++; }
    }
    out[name] = res;
  }
  for (const [k, f] of Object.entries(SECTIONS)) {
    const tL = (lm[k] || {}).t || 0, tR = (rm[k] || {}).t || 0, inc = incoming.company === undefined && k === "s:company" ? undefined : f(incoming);
    if (tR > tL && inc !== undefined && canon(inc) !== canon(f(local))) { SECTION_APPLY[k](out, structuredClone(inc)); stats.updated++; meta[k] = { h: "", t: tR }; } else meta[k] = { h: "", t: tL };
  }
  for (const key of Object.keys(deleted)) if (key in meta && deleted[key] <= meta[key].t) delete deleted[key];
  out.sync = { meta, deleted };
  return { data: out, stats };
}
