// Kern: Datenmodell, Berechnung, Prüfungen. Entspricht der Android-App (Core.kt), damit Sicherungsdateien austauschbar sind.
export const UNITS = [["C62","Stück"],["HUR","Stunde"],["DAY","Tag"],["LS","Pauschale"],["SET","Satz"],["KMT","km"],["KGM","kg"],["MTR","m"],["MTK","m²"],["LTR","Liter"]];
export const PAY_METHODS = [["transfer","Überweisung"],["cash","Barzahlung bei Übergabe"],["card","EC-/Girocard vor Ort"],["credit","Kreditkarte"],["wallet","Google Pay / Apple Pay"],["paypal","PayPal"],["instant","Sofortüberweisung"],["other","Andere Online-Zahlung"]];
export const unitName = c => (UNITS.find(u => u[0] === c) || [0, c])[1];
export const payMethodName = c => (PAY_METHODS.find(u => u[0] === c) || [0, "Überweisung"])[1];
export const payVerb = c => ({cash:"bar",card:"per EC-/Girocard",credit:"per Kreditkarte",wallet:"per Google Pay / Apple Pay",instant:"per Sofortüberweisung",paypal:"per PayPal",other:"online"})[c] || "per Überweisung";

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now() + "-" + Math.random().toString(16).slice(2));

export const newParty = () => ({ name:"", contact:"", street:"", zip:"", city:"", country:"DE", vatId:"", taxNo:"", email:"", phone:"", mobile:"", iban:"", bic:"", bank:"", leitweg:"", kind:"", payMethods:[], vehicles:[], objs:[] });
export const newPosition = (vat = 19) => ({ desc:"", qty:1, unit:"C62", price:0, vat });
export const newData = () => ({ company:newParty(), customers:[], invoices:[], vehicleMode:false, objTypes:[], objTypesInit:false, prefix:"RE-", kleinunternehmer:false, payDays:14,
  catalog:[], defaultVat:19, autoCatalog:true, catalogName:"", signature:"", skontoPct:0, skontoDays:14, payMethod:"transfer", payMethods:[], freeNumbers:[] });
export const newInvoice = () => ({ id:uid(), number:"", date:"", serviceDate:"", dueDate:"", seller:newParty(), buyer:newParty(), positions:[newPosition()], note:"", kleinunternehmer:false,
  buyerRef:"", orderRef:"", plate:"", fin:"", vehMake:"", vehEz:"", huDate:"", objs:[], hsn:"", tsn:"", propertyAddr:"", paid:false, credit:false, refNumber:"", exported:false,
  offer:false, receipt:false, offerRef:"", convertedTo:"", discountPct:0, skontoPct:0, skontoDays:0, payments:[], sign:false, custSig:"", custSigDate:"", payMethod:"transfer",
  reminders:[], cashSale:false });

// Fehlende Felder aus älteren/anderen Sicherungen ergänzen
export function normalize(d) {
  const base = newData();
  const out = Object.assign(base, d || {});
  out.company = Object.assign(newParty(), out.company || {});
  out.customers = (out.customers || []).map(c => Object.assign(newParty(), c));
  out.invoices = (out.invoices || []).map(i => Object.assign(newInvoice(), i, { seller: Object.assign(newParty(), i.seller || {}), buyer: Object.assign(newParty(), i.buyer || {}) }));
  out.catalog = (out.catalog || []).map(c => ({ kat: c.kat || "910 Sonstiges", text: c.text || "", einheit: c.einheit || "C62", preis: +c.preis || 0, ust: c.ust === undefined ? 19 : +c.ust, nr: c.nr || "" })).filter(c => c.text);
  return out;
}

// ---- Rechnen (kaufmännisch auf 2 Stellen, halbe Cent aufrunden) ----
export const r2 = v => { const s = v < 0 ? -1 : 1; return s * Math.round((Math.abs(v) + 1e-9) * 100) / 100; };
export const lineTotal = p => r2((+p.qty || 0) * (+p.price || 0));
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
  const year = today().slice(0, 4);
  const pre = receipt ? "QU-" : offer ? "AN-" : credit ? "GS-" : data.prefix;
  const base = `${pre}${year}-`;
  const same = data.invoices.filter(i => !!i.credit === credit && !!i.offer === offer && !!i.receipt === receipt && i.number.startsWith(base));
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
