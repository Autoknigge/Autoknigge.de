// Liest Firmendaten (Name, Anschrift, Steuer- und Bankdaten) aus dem erkannten Text eines Briefbogens, einer Rechnung oder
// Visitenkarte. Port von LetterParser.kt. Es werden nur Felder gefüllt, die sicher erkannt wurden.
const LEGAL = /\b(GmbH(?:\s*&\s*Co\.?\s*KG)?|UG(?:\s*\(haftungsbeschränkt\))?|e\.\s?K\.|e\.\s?Kfm\.|e\.\s?Kfr\.|KG|OHG|GbR|AG|eG|SE|PartG(?:\s*mbB)?|mbB|Ltd\.?|GmbH\s*&\s*Co)(?![\p{L}])/iu;
const EMAIL = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/;
const ZIP_CITY = /(?:(?:D|DE|A|AT|CH)\s?[-–]\s?)?\b(\d{4,5})\s+([A-ZÄÖÜ][\p{L}.\-]*(?:[ \-/][\p{L}.\-/()]+){0,4})/u;
const STREET_WORD = /(?:str\.|straße|strasse|weg|platz|allee|gasse|ring|damm|ufer|chaussee|steig|pfad|hof|markt|berg|anger|zeile|park|stieg|kai|brücke|winkel|graben|tor)\s*\d{1,4}\s?[A-Za-z]?(?:\s?[-/]\s?\d{1,4}\s?[A-Za-z]?)?$/i;
const STREET_GENERIC = /^[A-ZÄÖÜ][\p{L}.\-]*(?:\s[\p{L}.\-]+){0,4}\s\d{1,4}\s?[A-Za-z]?(?:\s?[-/]\s?\d{1,4})?$/u;
const PHONE_LABEL = /\b(?:Tel(?:efon)?|Fon|Phone|Mobil|Handy|Mob)\.?\s*(?:[:/])?\s*(\+?[\d(][\d\s()/.\-]{5,22}\d)/i;
const PHONE_LABEL_G = /\b(Tel(?:efon)?|Fon|Phone|Mobil|Handy|Mob)\.?\s*(?:[:/])?\s*(\+?[\d(][\d\s()/.\-]{5,22}\d)/gi;
const PHONE_PLAIN = /(?<![\d.])(\+49[\d\s()/\-]{7,18}\d|0\d{2,5}[\s/\-]\d[\d\s/\-]{4,14}\d)/;
const PHONE_PLAIN_G = new RegExp(PHONE_PLAIN.source, "g");
const TAXNO = /(?:Steuer\s?[-.]?\s?(?:Nr|nummer)\.?|St\.?\s?[-.]?\s?Nr\.?|StNr\.?)\s*[:.]?\s*(\d{2,3}\s?\/\s?\d{3}\s?\/\s?\d{4,5}|\d{10,13})/i;
const USTID_DE = /(?<![A-Za-z0-9])DE\s?(\d{3})\s?(\d{3})\s?(\d{3})(?![0-9])/;
const USTID_AT = /(?<![A-Za-z0-9])ATU\s?(\d{8})(?![0-9])/;
const BIC = /(?:[Bb][Ii][Cc]|[Ss][Ww][Ii][Ff][Tt])[\s:./\-]*([A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)(?![A-Za-z0-9])/;
const BANKWORD = /\b(bank|sparkasse|volksbank|raiffeisen|postbank|commerzbank|sparda|targobank|n26|ing[- ]diba|santander|hypovereinsbank|kreissparkasse|genobank|kreditinstitut)\b/i;
const CONTACT = /(?:Inhaber(?:in)?|Inh\.|Geschäftsführer(?:in)?|Geschäftsführung|GF|Ansprechpartner(?:in)?|Vertreten durch)[ \t]*[:\-]?[ \t]*((?:Dr\.|Prof\.|Dipl\.-[A-Za-z]+\.?)?\s*[A-ZÄÖÜ][\p{L}.\-]+(?:[ \t]+[A-ZÄÖÜ][\p{L}.\-]+){1,3})/iu;
const IBAN_LEN = { DE: 22, AT: 20, CH: 21, LI: 21, NL: 18, BE: 16, LU: 20, FR: 27, IT: 27, ES: 24, PT: 25, PL: 28, CZ: 24, DK: 18, SE: 24, FI: 18, IE: 22, GB: 22, HU: 28 };
const isD = c => c >= "0" && c <= "9", isL = c => /\p{L}/u.test(c);
const trimEnd = (s, chars) => { let e = s.length; while (e > 0 && chars.includes(s[e - 1])) e--; return s.slice(0, e); };

function ibanOk(s) {
  if (s.length < 15) return false;
  const r = s.substring(4) + s.substring(0, 4); let rem = 0;
  for (const c of r) { let v; if (isD(c)) v = +c; else if (c >= "A" && c <= "Z") v = c.charCodeAt(0) - 55; else return false; rem = v < 10 ? (rem * 10 + v) % 97 : (rem * 100 + v) % 97; }
  return rem === 1;
}
function scanIban(seg, base) {
  let s = ""; const pos = [];
  [...seg].forEach((ch, i) => { const u = ch.toUpperCase(); if (u.length === 1 && u.charCodeAt(0) < 128 && /[A-Z0-9]/.test(u)) { s += u; pos.push(base + i); } });
  for (let i = 0; i < s.length - 14; i++) {
    if (!(s[i] >= "A" && s[i] <= "Z" && s[i + 1] >= "A" && s[i + 1] <= "Z" && isD(s[i + 2]) && isD(s[i + 3]))) continue;
    const len = IBAN_LEN[s.substring(i, i + 2)]; if (!len || i + len > s.length) continue;
    const cand = s.substring(i, i + len); if (ibanOk(cand)) return { iban: cand, start: pos[i], end: pos[i + len - 1] };
  }
  return null;
}
export function findIban(text) {
  let off = 0; const segs = text.split("\n").map(l => { const o = off; off += l.length + 1; return [o, l]; });
  for (const [o, l] of segs) { const k = l.toLowerCase().indexOf("iban"); if (k >= 0) { const r = scanIban(l.substring(k + 4), o + k + 4); if (r) return r; } }
  for (const [o, l] of segs) { const r = scanIban(l, o); if (r) return r; }
  return null;
}
const cleanLine = s => s.replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
function isStreet(s) {
  const t = trimEnd(s.trim(), ",;.").trim();
  if (t.length < 4 || t.length > 45) return false;
  if (t.includes("@") || /www/i.test(t)) return false;
  return STREET_WORD.test(t) || STREET_GENERIC.test(t);
}

export function parseBriefbogen(raw) {
  const lines = raw.split(/\r\n|\n|\r/).map(cleanLine).filter(Boolean);
  const text = lines.join("\n");
  const iban = findIban(text);
  const noIban = iban ? text.slice(0, iban.start) + " ".repeat(iban.end - iban.start + 1) + text.slice(iban.end + 1) : text;
  const bic = (BIC.exec(noIban) || [])[1] || "";
  const email = trimEnd((EMAIL.exec(text) || [""])[0], ".");

  let vat = ""; { const d = USTID_DE.exec(noIban); if (d) vat = "DE" + d[1] + d[2] + d[3]; else { const a = USTID_AT.exec(noIban); if (a) vat = "ATU" + a[1]; } }
  const taxNo = vat ? "" : ((TAXNO.exec(noIban) || [])[1] || "").replace(/\s+/g, "");

  let phone = "";
  for (const l of lines) {
    if (/fax/i.test(l) && !/tel|fon|phone/i.test(l)) continue;
    const m = PHONE_LABEL.exec(l); if (m) { phone = cleanLine(m[1]); break; }
  }
  const digits = s => [...s].filter(isD).length;
  if (!phone) for (const l of lines) {
    if (/fax/i.test(l) || /iban/i.test(l) || (iban && l.replace(/ /g, "").includes(iban.iban))) continue;
    if (l.includes("@") && !/tel|fon/i.test(l)) continue;
    const m = PHONE_PLAIN.exec(l); if (m && digits(m[1]) >= 7) { phone = cleanLine(m[1]); break; }
  }
  const isMob = n => { let d = [...n].filter(c => isD(c) || c === "+").join(""); if (d.startsWith("+49")) d = "0" + d.substring(3); else if (d.startsWith("0049")) d = "0" + d.substring(4); return d.startsWith("015") || d.startsWith("016") || d.startsWith("017"); };
  let landline = "", mobile = "";
  for (const l of lines) {
    if (/fax/i.test(l) && !/tel|fon|phone|mobil|handy/i.test(l)) continue;
    if (iban && l.replace(/ /g, "").includes(iban.iban)) continue;
    const found = [];
    for (const m of l.matchAll(PHONE_LABEL_G)) { const num = cleanLine(m[2]); if (digits(num) >= 6) { const lab = m[1].toLowerCase(); found.push([num, lab.startsWith("mob") || lab === "handy" || isMob(num)]); } }
    if (!found.length && !(l.includes("@") && !/tel|fon|mobil|handy/i.test(l))) for (const m of l.matchAll(PHONE_PLAIN_G)) { const num = cleanLine(m[1]); if (digits(num) >= 7) found.push([num, isMob(num)]); }
    for (const [num, mob] of found) { if (mob) { if (!mobile) mobile = num; } else if (!landline) landline = num; }
  }
  if (landline) phone = landline; else if (phone && isMob(phone)) { if (!mobile) mobile = phone; phone = ""; }

  let street = "", zip = "", city = "", country = "DE", nameFromSender = "";
  const bad = /\b(iban|bic|swift|steuer\w*|ust|ust-?id\w*|konto\w*|blz|tel|tel\.|telefon|fax|fon|hrb|hra|amtsgericht|registergericht|bankleitzahl|seite|rechnung|datum|nr\.?)(?![\p{L}])/iu;
  for (let idx = 0; idx < lines.length; idx++) {
    const l = lines[idx], segs = l.split(/\s*[·|•]\s*|\s+[–-]\s+|,\s*/).map(x => x.trim()).filter(Boolean);
    const zi = segs.findIndex(x => ZIP_CITY.test(x) && !bad.test(x) && x.length < 45);
    if (zi < 0) continue;
    const m = ZIP_CITY.exec(segs[zi]);
    const before = trimEnd(segs[zi].substring(0, m.index).trim(), ",");
    const st = isStreet(before) ? before : zi > 0 && isStreet(segs[zi - 1]) ? segs[zi - 1] : idx > 0 && isStreet(lines[idx - 1]) ? lines[idx - 1] : "";
    zip = m[1]; city = trimEnd(m[2].trim(), ".,"); street = trimEnd(st.trim(), ",;");
    if (segs.length >= 3 && zi >= 2 && isStreet(segs[zi - 1])) nameFromSender = segs[0];
    else if (segs.length >= 2 && zi >= 1 && isStreet(before || segs[zi - 1]) && zi >= 2) nameFromSender = segs[0];
    break;
  }
  const whole = text.toLowerCase();
  if (/(?<![\p{L}\d_])(österreich|austria)(?![\p{L}\d_])/u.test(whole) || vat.startsWith("AT")) country = "AT";
  else if (/(?<![\p{L}\d_])(schweiz|switzerland|suisse)(?![\p{L}\d_])/u.test(whole)) country = "CH";
  else if (iban && iban.iban.slice(0, 2) !== "DE" && ["AT", "CH", "NL", "BE", "LU", "FR", "IT", "ES", "PL", "DK"].includes(iban.iban.slice(0, 2))) country = !zip ? iban.iban.slice(0, 2) : country;
  if (zip.length === 4 && country === "DE") country = "AT";

  const nameOk = l => l.length >= 3 && l.length <= 70 && [...l].filter(isL).length >= 3 && !l.includes("@") && !bad.test(l) && !ZIP_CITY.test(l) && !isStreet(l) && !/^(www\.|http)/i.test(l) && !/\d{5,}/.test(l);
  const cutName = l => { let n = l.split(/\s*[·|•]\s*|,\s*/)[0].trim(); n = n.replace(/\s+(inh\.|inhaber(in)?)\b.*$/i, "").trim(); n = trimEnd(n, "-–,.").trim(); return n.endsWith("e.K") ? n + "." : n; };
  let name = "";
  if (nameFromSender && nameOk(nameFromSender)) name = cutName(nameFromSender);
  if (!name) {
    const first = l => l.split(/\s*[·|•,]\s*/)[0];
    const legalLine = lines.slice(0, 14).find(l => LEGAL.test(l) && nameOk(first(l))) || lines.find(l => LEGAL.test(l) && nameOk(first(l)));
    if (legalLine) name = cutName(legalLine);
  }
  if (!name) { const f = lines.slice(0, 6).find(nameOk); if (f) name = cutName(f); }
  if (name.toLowerCase() === street.toLowerCase() || name.toLowerCase() === city.toLowerCase()) name = "";

  let contact = ((CONTACT.exec(text) || [])[1] || "").trim();
  if (contact && contact.toLowerCase() === name.toLowerCase()) contact = "";
  if (/\b(GmbH|UG|KG|AG)\b/i.test(contact)) contact = "";
  if (!contact) { const inh = /\binh\.?[ \t]+((?:Dr\.[ \t]*)?[A-ZÄÖÜ][\p{L}.\-]+(?:[ \t]+[A-ZÄÖÜ][\p{L}.\-]+){1,3})/iu.exec(text); if (inh) contact = inh[1].trim(); }

  let bank = "";
  for (const l of lines) {
    const m = /\bbank(?:verbindung)?\s*[:\-]\s*(.+)/i.exec(l);
    let cand = (m ? m[1] : (BANKWORD.test(l) && !/^(iban|bic)/i.test(l) ? l : "")).trim();
    if (!cand) continue;
    cand = cand.replace(/(iban|bic|swift|konto(nr)?\.?|blz)\b.*$/i, "").replace(/\b[A-Z]{2}\d{2}[\dA-Z ]{10,}/g, "").trim();
    cand = trimEnd(cand, ",;|·-").trim().replace(/^bank(verbindung)?\s*[:\-]\s*/i, "").trim();
    if (cand.length >= 3 && cand.length <= 45 && [...cand].filter(isL).length >= 3) { bank = cand; break; }
  }
  return { name, contact, street, zip, city, country, vatId: vat, taxNo, email, phone, mobile, iban: iban ? iban.iban : "", bic, bank };
}
export const countBriefbogen = p => ["name", "contact", "street", "zip", "city", "vatId", "taxNo", "email", "phone", "mobile", "iban", "bic", "bank"].filter(k => p[k] && String(p[k]).trim()).length;
