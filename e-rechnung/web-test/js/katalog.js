// Katalog-Logik (gleich wie Merker.kt und mergeCatalog in der App): Zuordnung nach Bezeichnung und Artikelnummer, Merker pro Katalog.
// Positionen: { kat, text, einheit, preis, ust, nr }
const numOk = n => !!n && /^\d+$/.test(String(n));
const count = (list, f) => { const m = new Map(); for (const x of list) if (numOk(x.nr)) m.set(f(x), (m.get(f(x)) || 0) + 1); return m; };
export const mkey = name => String(name || "").trim().toLowerCase() || "eigener katalog";
export const isOwn = c => String(c.kat || "").trim() === "950 Eigene Positionen";
/** Individuelles: Positionen mit Preis und alles in „950 Eigene Positionen“. */
export const individual = items => items.filter(c => (+c.preis || 0) !== 0 || isOwn(c));

export function saveMerker(m, name, id, items) {
  const ind = individual(items), k = mkey(name);
  if (!ind.length) delete m[k];
  else m[k] = { name: name || "", id: id || "", saved: Date.now(), items: structuredClone(ind) };
}
export function findMerker(m, name, id) {
  for (const k of Object.keys(m || {})) {
    const o = m[k];
    if (((id && o.id === id) || k === mkey(name)) && Array.isArray(o.items) && o.items.length) return o.items;
  }
  return null;
}
/** [nach Bezeichnung, nach Nummer]: wie viele Preise im neuen Katalog zugeordnet würden. */
export function preview(keep, items) {
  const oldNr = count(keep, c => c.nr), newNr = count(items, c => c.nr), texts = new Set(items.map(c => c.text));
  const priced = keep.filter(c => (+c.preis || 0) !== 0);
  return [priced.filter(c => texts.has(c.text)).length, priced.filter(c => !texts.has(c.text) && numOk(c.nr) && oldNr.get(c.nr) === 1 && newNr.get(c.nr) === 1).length];
}
/** Überträgt Individuelles in den Katalog cat (wird verändert). onlyEmpty: vorhandene Preise nicht überschreiben. */
export function carry(cat, keep, onlyEmpty) {
  const oldNr = count(keep, c => c.nr), newNr = count(cat, c => c.nr);
  const byText = new Map(), byNr = new Map();
  cat.forEach((c, i) => { if (!byText.has(c.text)) byText.set(c.text, i); if (numOk(c.nr) && newNr.get(c.nr) === 1 && !byNr.has(c.nr)) byNr.set(c.nr, i); });
  let prices = 0, own = 0; const add = [];
  for (const o of keep) {
    let hit = byText.get(o.text);
    if (hit === undefined && numOk(o.nr) && oldNr.get(o.nr) === 1) hit = byNr.get(o.nr);
    if (hit !== undefined) {
      if ((+o.preis || 0) !== 0 && (!onlyEmpty || !(+cat[hit].preis))) { cat[hit] = Object.assign({}, cat[hit], { preis: o.preis, einheit: o.einheit, ust: o.ust }); prices++; }
    } else if (((+o.preis || 0) !== 0 || isOwn(o)) && !add.some(a => a.text === o.text)) { add.push(Object.assign({}, o, { kat: "950 Eigene Positionen", nr: "" })); own++; }
  }
  cat.push(...add);
  return { prices, own };
}
/** Aktualisiert denselben Katalog: gleiche Bezeichnung oder Artikelnummer = gleiche Leistung, Preis bleibt, neue Positionen kommen dazu. */
export function update(cat, items) {
  const byKey = new Map(), byText = new Map();
  cat.forEach((c, i) => { if (!byKey.has(c.kat + "|" + c.text)) byKey.set(c.kat + "|" + c.text, i); (byText.get(c.text) || byText.set(c.text, []).get(c.text)).push(i); });
  const newTexts = new Set(items.map(c => c.text)), newNr = count(items, c => c.nr), oldNr = count(cat, c => c.nr);
  const byNr = new Map();
  cat.forEach((c, j) => { if (numOk(c.nr) && oldNr.get(c.nr) === 1 && newNr.get(c.nr) === 1 && !newTexts.has(c.text)) byNr.set(c.nr, j); });
  const taken = new Set(), fresh = []; let updated = 0, same = 0;
  for (const it of items) {
    const nr = numOk(it.nr) ? String(it.nr) : "";
    let i = byKey.get(it.kat + "|" + it.text), viaNr = false;
    if (i === undefined) { const l = byText.get(it.text); const f = l && l.find(j => !taken.has(j) && cat[j].kat !== it.kat); if (f !== undefined) i = f; }
    if (i === undefined) { const j = byNr.get(nr); if (nr && j !== undefined && !taken.has(j)) { i = j; viaNr = true; } }
    if (i !== undefined && !taken.has(i)) {
      taken.add(i); const o = cat[i];
      if (viaNr) { cat[i] = Object.assign({}, o, { kat: it.kat, text: it.text, nr }); updated++; }
      else if (o.kat !== it.kat || (nr && o.nr !== nr)) { cat[i] = Object.assign({}, o, { kat: it.kat, nr }); updated++; } else same++;
    } else if (i !== undefined) same++; else fresh.push(Object.assign({}, it, { nr }));
  }
  const firstNew = cat.length; cat.push(...fresh);
  const catNrs = new Set(items.map(c => c.nr).filter(numOk)); let renumbered = 0;
  for (let i = 0; i < firstNew; i++) if (!taken.has(i) && catNrs.has(cat[i].nr)) { cat[i] = Object.assign({}, cat[i], { nr: "" }); renumbered++; }
  return { fresh: fresh.length, updated, same, renumbered };
}
