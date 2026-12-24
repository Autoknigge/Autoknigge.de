// Liest eine Eingangs-/Lieferantenrechnung aus erkanntem Text: Lieferant (wie Briefbogen), Rechnungsnummer, Datum, Fälligkeit,
// Netto, Umsatzsteuer und Brutto. Es werden nur sicher erkannte Werte geliefert; der Nutzer prüft.
import { parseBriefbogen } from "./briefbogen.js";
const NUM = "(\\d{1,3}(?:[.\\s]\\d{3})*,\\d{2}|\\d+,\\d{2})";
const toNum = s => parseFloat(String(s).replace(/[.\s]/g, "").replace(",", "."));
const iso = (d, m, y) => { y = +y; if (y < 100) y += 2000; d = +d; m = +m; if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return ""; return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; };
const plusDays = (isoDate, n) => { const t = new Date(isoDate + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const D = "(\\d{1,2})\\s?[.\\-/]\\s?(\\d{1,2})\\s?[.\\-/]\\s?(\\d{4}|\\d{2})";

function amountsAfter(lines, i, label) {
  const l = lines[i], m = label.exec(l); if (!m) return [];
  const tail = l.slice(m.index + m[0].length).replace(/\d{1,2}(?:,\d+)?\s?%/g, " ");
  let res = [...tail.matchAll(new RegExp(NUM, "g"))].map(x => toNum(x[1]));
  if (!res.length && lines[i + 1] !== undefined) res = [...lines[i + 1].replace(/\d{1,2}(?:,\d+)?\s?%/g, " ").matchAll(new RegExp(NUM, "g"))].map(x => toNum(x[1]));
  return res;
}
export function parseLieferantenrechnung(raw) {
  const lines = raw.split(/\r\n|\n|\r/).map(s => s.replace(/\u00A0/g, " ").replace(/\s{2,}/g, "  ").trim()).filter(Boolean);
  const text = lines.join("\n");
  const sup = parseBriefbogen(raw);

  let number = "";
  const nr = /(?:Rechnungs?\s*-?\s*(?:nr|nummer)\.?|Rechnung\s*(?:nr|nummer)\.?|Belegnummer|Beleg-?Nr\.?|Re\.?\s?-?\s?Nr\.?|Invoice\s*(?:no|number)\.?)\s*[:.#]?\s*([A-Z0-9][A-Z0-9\-\/_.]{2,24})/i;
  for (const l of lines) { const m = nr.exec(l); if (m && /\d/.test(m[1]) && !/^\d{1,2}\.\d{1,2}\.\d{2,4}$/.test(m[1])) { number = m[1].replace(/[.\-]+$/, ""); break; } }
  if (!number) { const m = /\bRechnung\s+([A-Z]{0,4}[-/]?\d{4,}[\w\-/]*)/i.exec(text); if (m) number = m[1]; }

  let date = "";
  for (const re of [new RegExp("(?:Rechnungsdatum|Belegdatum|Rechnung\\s+vom|Datum)\\s*[:.]?\\s*" + D, "i")]) { const m = re.exec(text); if (m) date = iso(m[1], m[2], m[3]); }
  if (!date) { const all = [...text.matchAll(new RegExp("(?<!\\d)" + D + "(?!\\d)", "g"))].map(m => iso(m[1], m[2], m[3])).filter(Boolean).sort(); if (all.length) date = all[0]; }

  let dueDate = "";
  { const m = new RegExp("(?:f.llig(?:\\s*am|\\s*zum)?|zahlbar\\s*bis|Zahlungsziel|Zahlung\\s*bis|f.lligkeit(?:sdatum)?)\\s*[:.]?\\s*" + D, "i").exec(text); if (m) dueDate = iso(m[1], m[2], m[3]); }
  if (!dueDate && date) { const m = /(?:innerhalb\s*(?:von)?|binnen|zahlbar\s*in|Zahlungsziel:?)\s*(\d{1,3})\s*Tage/i.exec(text); if (m) dueDate = plusDays(date, +m[1]); }

  const L = { gross: /(?:Gesamtbetrag|Rechnungsbetrag|Endbetrag|Gesamtsumme|Bruttobetrag|Brutto|zu\s*zahlen(?:der)?(?:\s*Betrag)?|Summe\s*brutto|Gesamt\s*(?:inkl|brutto)\w*|Zahlbetrag)\b\.?\s*(?:inkl\.?\s*(?:MwSt|USt)\.?)?[^\d\n]{0,25}?/i,
    net: /(?:Nettobetrag|Netto(?:summe)?|Zwischensumme|Summe\s*netto|Gesamt\s*netto|Warenwert)\b[^\d\n]{0,25}?/i,
    tax: /(?:MwSt\.?|Mehrwertsteuer|USt\.?|Umsatzsteuer|zzgl\.?\s*\d{1,2}\s?%?\s*(?:MwSt|USt)\.?)[^\d\n%]{0,18}(?:\d{1,2}(?:,\d+)?\s?%)?[^\d\n]{0,18}?/i };
  const cand = { gross: [], net: [], tax: [] };
  for (const k of Object.keys(L)) for (let i = 0; i < lines.length; i++) { if (/IBAN|BIC|Konto/i.test(lines[i]) && k !== "tax") continue; cand[k].push(...amountsAfter(lines, i, L[k])); }
  let gross = cand.gross.length ? Math.max(...cand.gross) : 0, net = 0, tax = 0;
  const near = (a, b) => Math.abs(a - b) <= 0.03;
  if (gross) {
    // Netto und Steuer so wählen, dass Netto + Steuer = Brutto
    outer: for (const n of [...new Set(cand.net)]) for (const t of [...new Set(cand.tax)]) if (n < gross && near(n + t, gross)) { net = n; tax = t; break outer; }
    if (!net) for (const n of [...new Set(cand.net)]) if (n < gross && [19, 7, 0].some(r => near(Math.round(n * r) / 100 + n, gross) || near(n * (1 + r / 100), gross))) { net = n; tax = Math.round((gross - n) * 100) / 100; break; }
    if (!net) for (const t of [...new Set(cand.tax)]) if (t < gross && t > 0) { net = Math.round((gross - t) * 100) / 100; tax = t; break; }
  } else { // nur Netto und Steuer gefunden
    for (const n of cand.net) for (const t of cand.tax) if (t < n && [19, 7].some(r => near(n * r / 100, t))) { net = n; tax = t; gross = Math.round((n + t) * 100) / 100; }
  }
  const rate = net > 0 ? Math.round(tax / net * 1000) / 10 : 0;
  return { supplier: { name: sup.name, contact: sup.contact, street: sup.street, zip: sup.zip, city: sup.city, country: sup.country, vatId: sup.vatId, taxNo: sup.taxNo, email: sup.email, phone: sup.phone, iban: sup.iban, bic: sup.bic, bank: sup.bank },
    number, date, dueDate, net, tax, gross, rate };
}
export const countLieferant = r => [r.supplier.name, r.number, r.date, r.dueDate, r.net, r.tax, r.gross].filter(Boolean).length;
