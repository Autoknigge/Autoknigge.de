// Kern: Datenmodell, Berechnung, Prüfungen. Entspricht der Android-App (Core.kt), damit Sicherungsdateien austauschbar sind.
export const UNITS = [["C62","Stück"],["HUR","Stunde"],["DAY","Tag"],["LS","Pauschale"],["SET","Satz"],["KMT","km"],["KGM","kg"],["MTR","m"],["MTK","m²"],["LTR","Liter"]];
export const PAY_METHODS = [["transfer","Überweisung"],["cash","Barzahlung bei Übergabe"],["card","EC-/Girocard vor Ort"],["credit","Kreditkarte"],["wallet","Google Pay / Apple Pay"],["paypal","PayPal"],["instant","Sofortüberweisung"],["other","Andere Online-Zahlung"]];
export const unitName = c => (UNITS.find(u => u[0] === c) || [0, c])[1];
/** Zahlungslink (PayPal.Me o. Ä.) für den Beleg, mit Betrag bei PayPal.Me; null, wenn keiner nötig oder hinterlegt. */
export const payLinkUrl = inv => {
  let l = ((inv.seller && inv.seller.payLink) || "").trim();
  if (!l || inv.credit || inv.offer || inv.receipt) return null;
  if (inv.payMethod !== "paypal" && !(inv.payAlt || []).includes("paypal")) return null;
  if (!/^https?:\/\//i.test(l)) l = "https://" + l;
  const total = totals(inv).gross; if (!(total > 0)) return null;
  const rest = /paypal\.me\//i.test(l) ? l.replace(/\/+$/, "").split(/paypal\.me\//i)[1] : null;
  if (rest && !rest.includes("/")) l = l.replace(/\/+$/, "") + "/" + total.toFixed(2) + "EUR";
  return l;
};
/** Satz mit den zusätzlich erlaubten Zahlarten, leer wenn keine. */
export const payAltText = inv => { const l = (inv.payAlt || []).filter(c => c !== inv.payMethod && PAY_METHODS.some(m => m[0] === c)); return !l.length || inv.credit || inv.offer || inv.receipt ? "" : "Alternativ ist auch möglich: " + l.map(payVerb).join(", ") + "."; };
export const payMethodName = c => (PAY_METHODS.find(u => u[0] === c) || [0, "Überweisung"])[1];
export const payVerb = c => ({cash:"bar",card:"per EC-/Girocard",credit:"per Kreditkarte",wallet:"per Google Pay / Apple Pay",instant:"per Sofortüberweisung",paypal:"per PayPal",other:"online"})[c] || "per Überweisung";

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now() + "-" + Math.random().toString(16).slice(2));

export const newParty = () => ({ name:"", contact:"", street:"", zip:"", city:"", country:"DE", vatId:"", taxNo:"", email:"", phone:"", mobile:"", iban:"", bic:"", bank:"", payLink:"", leitweg:"", kind:"", payMethods:[], vehicles:[], objs:[], discountPct:0, hourlyRate:0 });
export const newExpense = () => ({ id:uid(), supplier:newParty(), number:"", date:"", dueDate:"", net:0, tax:0, gross:0, rate:19, paidDate:"", note:"" });
export const newPosition = (vat = 19) => ({ desc:"", qty:1, unit:"C62", price:0, vat });
export const newData = () => ({ company:newParty(), customers:[], invoices:[], vehicleMode:false, objTypes:[], objTypesInit:false, prefix:"", prefixV2:true, kleinunternehmer:false, payDays:14,
  catalog:[], pakete:[], expenses:[], trash:[], defaultVat:19, autoCatalog:true, catalogName:"", catalogId:"", catalogMerker:{}, signature:"", skontoPct:0, skontoDays:14, payMethod:"transfer", payMethods:[], freeNumbers:[] });
export const newInvoice = () => ({ id:uid(), number:"", date:"", serviceDate:"", dueDate:"", seller:newParty(), buyer:newParty(), positions:[newPosition()], note:"", kleinunternehmer:false,
  buyerRef:"", orderRef:"", plate:"", fin:"", vehMake:"", vehEz:"", huDate:"", objs:[], hsn:"", tsn:"", propertyAddr:"", paid:false, credit:false, refNumber:"", exported:false,
  offer:false, receipt:false, offerRef:"", convertedTo:"", discountPct:0, skontoPct:0, skontoDays:0, payments:[], sign:false, custSig:"", custSigDate:"", payMethod:"transfer", payAlt:[],
  reminders:[], cashSale:false });

// Fehlende Felder aus älteren/anderen Sicherungen ergänzen
export function normalize(d) {
  const base = newData();
  const out = Object.assign(base, d || {});
  if (!out.prefixV2) { if (out.prefix === "RE-") out.prefix = ""; out.prefixV2 = true; } // früherer Standard „RE-“ ist nicht mehr voreingestellt
  out.company = Object.assign(newParty(), out.company || {});
  out.customers = (out.customers || []).map(c => Object.assign(newParty(), c));
  out.expenses = (out.expenses || []).map(e => Object.assign(newExpense(), e, { supplier: Object.assign(newParty(), e.supplier || {}) }));
  out.invoices = (out.invoices || []).map(i => Object.assign(newInvoice(), i, { seller: Object.assign(newParty(), i.seller || {}), buyer: Object.assign(newParty(), i.buyer || {}) }));
  out.pakete = (Array.isArray(out.pakete) ? out.pakete : []).map(k => ({ id: k.id || uid(), nr: String(k.nr || "").trim(), name: String(k.name || "").trim(), zus: !!k.zus,
    pos: (Array.isArray(k.pos) ? k.pos : []).map(x => ({ desc: String(x.desc || ""), qty: +x.qty || 0, unit: x.unit || "C62", price: +x.price || 0, vat: x.vat === undefined ? 19 : +x.vat })).filter(x => x.desc.trim()) })).filter(k => k.name && k.pos.length);
  out.catalog = (out.catalog || []).map(c => ({ kat: c.kat || "910 Sonstiges", text: c.text || "", einheit: c.einheit || "C62", preis: +c.preis || 0, ust: c.ust === undefined ? 19 : +c.ust, nr: c.nr || "" })).filter(c => c.text);
  out.catalogId = String(out.catalogId || "");
  out.catalogMerker = out.catalogMerker && typeof out.catalogMerker === "object" && !Array.isArray(out.catalogMerker) ? out.catalogMerker : {};
  return out;
}

// ---- Rechnen (kaufmännisch auf 2 Stellen, halbe Cent aufrunden) ----
export const r2 = v => { const s = v < 0 ? -1 : 1; return s * Math.round((Math.abs(v) + 1e-9) * 100) / 100; };
export const lineTotal = p => r2((+p.qty || 0) * (+p.price || 0));
/** Bruttobetrag einer Position (nur zur Anzeige; die Summen auf dem Beleg bleiben maßgeblich) */
const RECHTSFORM = /(\b(gmbh|ug|ag|kg|ohg|gbr|se|mbh|e\.?\s?k\.?|e\.?\s?v\.?|co\.?|inc|ltd)\b|&)/i;
const FIRMENWORT = /\b(autohaus|werkstatt|service|handel|bau|technik|praxis|hotel|gasthof|büro|verein|stadt|gemeinde|kreis|firma|partner|gruppe|center|zentrum|studio|salon|apotheke|bank|versicherung|verwaltung|schule|kirche|stiftung|und)\b/i;
/** Vorschlag für die Kundenart aus Name und USt-IdNr.: "business", "consumer" oder "" (unklar). */
export function guessKind(name, vatId) {
  const n = (name || "").trim(); if (!n) return "";
  if ((vatId || "").trim() || RECHTSFORM.test(n) || FIRMENWORT.test(n)) return "business";
  const words = n.split(/\s+/);
  if (/^(herr|frau|hr\.|fr\.)(\s|$)/i.test(n)) return "consumer";
  if (words.length >= 2 && words.length <= 4 && !/\d/.test(n)) return "consumer";
  return "";
}
/** Kundenart des Kunden, bei "nicht festgelegt" der Vorschlag aus Name und USt-IdNr. */
export const effKind = p => p.kind || guessKind(p.name, p.vatId);
/** Einzelpreis brutto (für Privatkunden), auf Cent gerundet. */
export const unitGross = (inv, p) => r2(p.price * (1 + effRate(inv, p) / 100));
export const lineGross = (inv, p) => r2(lineTotal(p) * (1 + effRate(inv, p) / 100));
export const effRate = (inv, p) => inv.kleinunternehmer ? 0 : (+p.vat || 0);

export function totals(inv) {
  const groups = new Map();
  for (const p of inv.positions) { const rate = effRate(inv, p); groups.set(rate, r2((groups.get(rate) || 0) + lineTotal(p))); }
  const pct = Math.min(100, Math.max(0, +inv.discountPct || 0));
  const factor = 1 - pct / 100;
  const taxes = [...groups.entries()].sort((a, b) => b[0] - a[0]).map(([rate, raw]) => {
    const basis = pct > 0 ? r2(raw * factor) : raw;
    return { rate, raw, basis, tax: r2(basis * rate / 100) };
  });
  const sum = k => r2(taxes.reduce((a, t) => a + t[k], 0));
  const net = sum("basis"), tax = sum("tax"), lineSum = sum("raw");
  return { net, taxes, taxTotal: tax, gross: r2(net + tax), lineSum, allowance: r2(lineSum - net) };
}

export const skontoAmount = inv => (inv.skontoPct > 0 && inv.skontoDays > 0 && !inv.credit) ? r2(totals(inv).gross * inv.skontoPct / 100) : 0;
export const paidSum = inv => inv.payments.length ? r2(inv.payments.reduce((a, p) => a + r2(+p.amount || 0) + r2(+p.discount || 0), 0)) : (inv.paid ? totals(inv).gross : 0);
export const openAmount = inv => Math.max(0, r2(totals(inv).gross - paidSum(inv)));
export const payState = inv => { const g = totals(inv).gross, p = paidSum(inv); return p <= 0 ? 0 : p >= g ? 2 : 1; }; // 0 offen, 1 teilweise, 2 bezahlt

export const money = v => new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
export const fmtDate = iso => { const p = (iso || "").split("-"); return p.length === 3 ? `${p[2]}.${p[1]}.${p[0]}` : (iso || ""); };
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const plusDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);

export const docName = inv => inv.receipt ? "Quittung" : inv.offer ? "Angebot" : inv.credit ? "Gutschrift" : "Rechnung";

export function nextNumber(data, { credit = false, offer = false, receipt = false } = {}) {
  const t = today(), ym = t.slice(2, 4) + t.slice(5, 7); // JJMM, z. B. 2606 für Juni 2026
  const pre = receipt ? "QU-" : offer ? "AN-" : credit ? "GS-" : (data.prefix || "");
  const base = `${pre}${ym}`;
  const same = data.invoices.filter(i => !!i.credit === credit && !!i.offer === offer && !!i.receipt === receipt && i.number.startsWith(base) && /^\d{3,}$/.test(i.number.slice(base.length)));
  const max = Math.max(0, ...same.map(i => parseInt(i.number.slice(base.length), 10)).filter(n => !isNaN(n)));
  const used = new Set(data.invoices.map(i => i.number));
  const free = (data.freeNumbers || []).filter(n => n.startsWith(base) && !used.has(n) && parseInt(n.slice(base.length), 10) < max).sort()[0];
  return free || base + String(max + 1).padStart(3, "0");
}

export function problems(inv) {
  const out = [], s = inv.seller, b = inv.buyer;
  const noAddr = p => !p.name.trim() || !p.street.trim() || !p.zip.trim() || !p.city.trim();
  if (inv.receipt) {
    if (!inv.number) out.push("Quittungsnummer fehlt");
    if (!inv.date) out.push("Datum fehlt");
    if (noAddr(s)) out.push("Absender: Name und Anschrift fehlen");
    if (!inv.positions.length) out.push("Keine Position");
    if (inv.positions.some(p => !p.desc.trim())) out.push("Eine Position hat keine Beschreibung");
    return out;
  }
  if (!inv.number) out.push(inv.offer ? "Angebotsnummer fehlt" : "Rechnungsnummer fehlt");
  if (inv.credit && !inv.refNumber) out.push("Gutschrift: Nummer der ursprünglichen Rechnung fehlt");
  if (!inv.date) out.push(inv.offer ? "Angebotsdatum fehlt" : "Rechnungsdatum fehlt");
  if (noAddr(s)) out.push("Absender: Name und Anschrift fehlen");
  if (!inv.offer) {
    if (!s.vatId.trim() && !s.taxNo.trim()) out.push("Absender: Steuernummer oder USt-IdNr. fehlt");
    if (!s.email.trim()) out.push("Absender: E-Mail fehlt");
    if (!s.phone.trim() && !s.mobile.trim()) out.push("Absender: Telefon fehlt");
    if (!s.iban.trim() && (inv.payMethod === "transfer" || inv.credit)) out.push("Absender: IBAN fehlt");
  }
  if (noAddr(b)) out.push("Kunde: Name und Anschrift fehlen");
  if (!inv.positions.length) out.push("Keine Position");
  if (inv.positions.some(p => !p.desc.trim())) out.push("Eine Position hat keine Beschreibung");
  return out;
}

export function nextCatalogNr(cat, kat) { // einfache Artikelnummer für eigene Einträge
  const code = (parseInt(String(kat).trim(), 10) || 900);
  const used = new Set(cat.map(c => c.nr));
  for (let n = code + 1; n < 1000; n++) { const s = String(n).padStart(3, "0"); if (!used.has(s)) return s; }
  return "";
}

// ---- Mahnwesen ----
const BASISZINS = [["2026-01-01", 1.27], ["2026-07-01", 1.52], ["2027-01-01", 2.02]]; // Basiszinssatz § 247 BGB (Bundesbank), prüfen auf bundesbank.de
export const basisZins = iso => { let r = BASISZINS[0][1]; for (const [d, v] of BASISZINS) if (d <= iso) r = v; return r; };
export const reminderName = l => l === 1 ? "Zahlungserinnerung" : l === 2 ? "Mahnung" : "Letzte Mahnung";
export const lastReminderLevel = inv => Math.max(0, ...(inv.reminders || []).map(r => parseInt(String(r).split("|")[1], 10) || 1));
export const lastReminderDeadline = inv => { const l = (inv.reminders || []).slice(-1)[0]; return l ? (String(l).split("|")[2] || "") : ""; };
export const nextReminderLevel = inv => Math.min(3, lastReminderLevel(inv) + 1);
export const isOverdue = (inv, todayIso) => !inv.offer && !inv.receipt && !inv.credit && !!inv.dueDate && inv.dueDate < todayIso && payState(inv) < 2;
export function reminderDue(inv, todayIso) {
  if (!isOverdue(inv, todayIso) || !inv.exported) return false;
  const last = lastReminderLevel(inv); if (last >= 3) return false; if (last === 0) return true;
  const dl = lastReminderDeadline(inv); return !dl || dl < todayIso;
}
export function reminderCalc(inv, todayIso, ratePct, fee) {
  const open = openAmount(inv), days = Math.max(0, daysBetween(inv.dueDate, todayIso));
  const interest = ratePct > 0 ? r2(open * ratePct * days / 36500) : 0;
  const f = r2(Math.max(0, fee || 0));
  return { open, days, interest, fee: f, total: r2(open + interest + f) };
}
/** Inhalt des GiroCodes (EPC-QR, Version 002); null wenn keine Zahlung nötig oder Angaben fehlen. */
export function epcPayload(inv, amount, force) {
  const iban = (inv.seller.iban || "").replace(/ /g, "").toUpperCase(), total = amount ?? totals(inv).gross;
  if (inv.credit || inv.offer || (inv.payMethod !== "transfer" && !(inv.payAlt || []).includes("transfer") && !(inv.payAlt || []).includes("instant") && !force) || !iban || total <= 0 || !inv.seller.name) return null;
  return ["BCD", "002", "1", "SCT", (inv.seller.bic || "").replace(/ /g, "").toUpperCase(), inv.seller.name.slice(0, 70), iban, "EUR" + total.toFixed(2), "", "", ("Rechnung " + inv.number).slice(0, 140), ""].join("\n");
}

// ---- Fahrzeug / HU ----
/** Letzter Tag des Monats, bis zu dem die HU (TÜV) gilt. Erkennt "03/2026", "3.26", "03.2026" und "15.03.2026". */
/** Hinweis zur nächsten Hauptuntersuchung für Rechnungen (null, wenn kein HU-Termin bekannt oder bei Gutschrift). */
export function huNotice(inv, todayIso = today()) {
  if (inv.credit) return null;
  const end = huEnd(inv.huDate); if (!end) return null;
  const m = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"][end.getUTCMonth()] + " " + end.getUTCFullYear();
  return end < new Date(todayIso + "T00:00:00Z")
    ? `Die Hauptuntersuchung (HU/TÜV) Ihres Fahrzeugs war im ${m} fällig. Gern kümmern wir uns darum. Melden Sie sich einfach bei uns.`
    : `Ihr Fahrzeug muss im ${m} zur Hauptuntersuchung (HU/TÜV). Wenn Sie möchten, schauen wir gern vorher einmal danach. Melden Sie sich dazu gern frühzeitig bei uns.`;
}
export function huEnd(s) {
  const m = /^(?:\d{1,2}[./\-])?(\d{1,2})[./\- ]\s?(\d{2}|\d{4})$/.exec(String(s || "").trim()); if (!m) return null;
  const mo = +m[1]; let y = +m[2]; if (mo < 1 || mo > 12) return null; if (y < 100) y += 2000;
  return new Date(Date.UTC(y, mo, 0));
}
/** 0 = in Ordnung oder unbekannt, 1 = in den nächsten 8 Wochen fällig, 2 = überzogen; dazu der Hinweistext. */
export function huStatus(s, todayIso = today()) {
  const end = huEnd(s); if (!end) return [0, ""];
  const days = Math.floor((end - new Date(todayIso + "T00:00:00Z")) / 86400000), t = String(s).trim();
  if (days < 0) return [2, `Achtung: Die Hauptuntersuchung (TÜV) war bis ${t} fällig und ist seit ${-days} Tagen überzogen. Bitte den Kunden darauf hinweisen.`];
  if (days <= 56) return [1, `Hinweis: Die Hauptuntersuchung (TÜV) ist bald fällig (bis ${t}, noch ${days} Tage). Bitte den Kunden darauf hinweisen.`];
  return [0, ""];
}
export const newVehicle = () => ({ plate: "", fin: "", make: "", ez: "", hsn: "", tsn: "", hu: "" });
export const vehicleLabel = v => [v.make, v.plate].filter(Boolean).join(" · ") || v.fin || "Fahrzeug";
const compact = s => String(s || "").replace(/[^A-Za-z0-9ÄÖÜäöü]/g, "").toUpperCase();
export const sameVehicle = (a, b) => (a.plate && compact(a.plate) === compact(b.plate)) || (a.fin && a.fin.toLowerCase() === (b.fin || "").toLowerCase());
export function vehicleLine(inv) {
  const parts = [inv.vehMake, inv.plate && `Kennzeichen ${inv.plate.trim()}`, inv.fin && `FIN ${inv.fin.trim()}`, inv.vehEz && `EZ ${inv.vehEz.trim()}`, huEnd(inv.huDate) && `HU (TÜV) bis ${inv.huDate.trim()}`]
    .map(x => (x || "").trim()).filter(Boolean);
  const hs = [inv.hsn, inv.tsn].map(x => (x || "").trim()).filter(Boolean);
  if (hs.length) parts.push("HSN/TSN " + hs.join("/"));
  return parts.length ? "Fahrzeug: " + parts.join(", ") : null;
}

// ---- Eigene Pakete (Pauschalen aus mehreren Positionen) ----
export const paketSum = k => r2(k.pos.reduce((a, x) => a + lineTotal(x), 0));
/** Nächste freie Paketnummer: P1, P2 … (frei änderbar, z. B. A, B, C). */
export function nextPaketNr(pakete) { const used = new Set(pakete.map(k => k.nr.toLowerCase())); for (let i = 1; ; i++) if (!used.has("p" + i)) return "P" + i; }
/** Positionen eines Pakets für den Beleg. Zusammengefasst: eine Zeile je Steuersatz (bei gemischten Sätzen mit Hinweis im Text). */
export function paketPositionen(k, hourly = 0) {
  const pos = k.pos.map(x => ({ desc: x.desc, qty: x.qty, unit: x.unit, price: hourly > 0 && x.unit === "HUR" ? hourly : x.price, vat: x.vat }));
  if (!k.zus) return pos;
  const byVat = new Map(); for (const x of pos) byVat.set(x.vat, r2((byVat.get(x.vat) || 0) + lineTotal(x)));
  return [...byVat].map(([vat, sum]) => ({ desc: byVat.size > 1 ? `${k.name} (Anteil ${String(vat).replace(".", ",")} % USt)` : k.name, qty: 1, unit: "LS", price: sum, vat }));
}
