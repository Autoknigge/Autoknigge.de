import { objLine } from "./objekte.js";
import { totals, lineTotal, lineGross, unitGross, effKind, money, fmtDate, unitName, docName, skontoAmount, payVerb, payMethodName, payAltText, payLinkUrl, payState, effRate, r2, epcPayload, vehicleLine, huNotice, reminderCalc, reminderName, paidSum } from "./core.js";

const ML = 48, MR = 547, W = 595, H = 842;
const qtyText = v => Number.isInteger(+v) ? String(+v) : String(+(+v).toFixed(3)).replace(".", ",");
const eur = v => money(v) + " €";

/** Erzeugt das PDF (A4) und liefert ein jsPDF-Dokument. */
export function renderPdf(inv, opts = {}) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const s = inv.seller, b = inv.buyer, t = totals(inv);
  const name = docName(inv);
  let page = 1, y = 0;
  const font = (style = "normal", size = 10.5, color = 0) => { doc.setFont("helvetica", style); doc.setFontSize(size); doc.setTextColor(color); };
  const text = (str, x, yy, o) => doc.text(String(str), x, yy, o);
  const lines = (str, width) => doc.splitTextToSize(String(str), width);

  const footer = () => {
    font("normal", 8, 90);
    const l1 = [s.name, `${s.street}, ${s.zip} ${s.city}`, s.phone || s.mobile, s.email].filter(Boolean).join(" · ");
    const l2 = [s.vatId && `USt-IdNr. ${s.vatId}`, s.taxNo && `Steuernr. ${s.taxNo}`, s.bank && s.bank, s.iban && `IBAN ${s.iban}`, s.bic && `BIC ${s.bic}`].filter(Boolean).join(" · ");
    doc.setDrawColor(200); doc.setLineWidth(0.6); doc.line(ML, 796, MR, 796);
    text(l1, ML, 807); text(l2, ML, 818);
    text(`Seite ${page}`, MR, 832, { align: "right" });
  };
  const newPage = () => { footer(); doc.addPage(); page++; y = 60; };
  const ensure = need => { if (y + need > 780) newPage(); };

  // Kopf: Logo oder Name links, Anschrift rechts
  y = 60;
  let leftTop = y;
  if (opts.logo) {
    try { const p = doc.getImageProperties(opts.logo); const sc = Math.min(190 / p.width, 48 / p.height); doc.addImage(opts.logo, p.fileType, ML, y - 12, p.width * sc, p.height * sc); } catch (e) {}
  }
  font("bold", 12); text(s.name, MR, y, { align: "right" });
  font("normal", 10); let sy = y + 13;
  for (const l of [s.contact && s.contact !== s.name ? s.contact : "", s.street, `${s.zip} ${s.city}`, s.phone && `Tel. ${s.phone}`, s.mobile && `Mobil ${s.mobile}`, s.email]) { if (l) { text(l, MR, sy, { align: "right" }); sy += 12; } }

  // Absenderzeile + Empfänger (Fensterumschlag)
  font("normal", 7.5, 110); text(`${s.name} · ${s.street} · ${s.zip} ${s.city}`, ML, 150);
  doc.setDrawColor(150); doc.line(ML, 152, ML + 230, 152);
  font("normal", 10.5); let by = 168;
  if (!inv.receipt) for (const l of [b.name, b.contact && b.contact !== b.name ? b.contact : "", b.street, `${b.zip} ${b.city}`.trim(), b.country && b.country !== "DE" ? b.country : ""]) { if (l) { text(l, ML, by); by += 13; } }

  // Meta-Block rechts
  const meta = [];
  meta.push([inv.receipt ? "Quittungs-Nr." : inv.offer ? "Angebots-Nr." : inv.credit ? "Gutschrifts-Nr." : "Rechnungs-Nr.", inv.number]);
  meta.push(["Datum", fmtDate(inv.date)]);
  if (inv.serviceDate && !inv.receipt && !inv.offer) meta.push(["Leistungsdatum", fmtDate(inv.serviceDate)]);
  if (inv.dueDate && !inv.credit && !inv.receipt) meta.push([inv.offer ? "Gültig bis" : "Fällig am", fmtDate(inv.dueDate)]);
  if (inv.credit && inv.refNumber) meta.push(["zur Rechnung", inv.refNumber]);
  if (inv.offerRef) meta.push(["zum Angebot", inv.offerRef]);
  if (inv.buyerRef) meta.push(["Ihre Referenz", inv.buyerRef]);
  if (inv.orderRef) meta.push(["Bestellnummer", inv.orderRef]);
  if (b.leitweg && !inv.receipt) meta.push(["Leitweg-ID", b.leitweg]);
  let my = 168;
  for (const [k, v] of meta) { font("normal", 9.5, 100); text(k, 400, my); font("normal", 9.5, 0); text(v, MR, my, { align: "right" }); my += 12.5; }

  y = Math.max(by, my) + 26;
  font("bold", 20); text(inv.receipt ? "Quittung" : `${name} ${inv.number}`, ML, y); y += 22;
  font("normal", 10.5);
  const intro = inv.offer ? "vielen Dank für Ihre Anfrage. Wir bieten Ihnen an:" : inv.receipt ? "Hiermit bestätigen wir den Erhalt der folgenden Zahlung:" : inv.credit ? "wir schreiben Ihnen folgende Positionen gut:" : "für unsere Leistungen erlauben wir uns zu berechnen:";
  for (const l of lines(intro, 500)) { text(l, ML, y); y += 14; }
  y += 6;

  // Tabelle
  // Bei allen Kunden je Position Netto, Steuersatz und Brutto ausweisen (nicht bei Quittungen und Kleinunternehmern ohne USt)
  const gross = !inv.receipt && !inv.kleinunternehmer;
  const cons = gross && inv.buyer && effKind(inv.buyer) === "consumer"; // Privatperson: nur Brutto-Spalten, Aufschlüsselung unten
  const COL = cons ? { pos: ML, desc: ML + 24, qty: 366, unit: 376, price: 470, vat: 0, tot: MR } : gross ? { pos: ML, desc: ML + 24, qty: 315, unit: 323, price: 406, vat: 432, net: 494, tot: MR } : { pos: ML, desc: ML + 24, qty: 330, unit: 340, price: 440, vat: 470, tot: MR };
  const head = () => {
    font("bold", 9, 0); doc.setFillColor(240, 240, 240); doc.rect(ML, y - 10, MR - ML, gross ? 27 : 16, "F");
    text("Pos.", COL.pos + 2, y + 1); text("Beschreibung", COL.desc, y + 1); text("Menge", COL.qty, y + 1, { align: "right" }); text("Einheit", COL.unit, y + 1);
    if (cons) {
      text("Einzelpreis", COL.price, y + 1, { align: "right" }); text("Betrag", COL.tot, y + 1, { align: "right" });
      text("brutto", COL.price, y + 12, { align: "right" }); text("brutto", COL.tot, y + 12, { align: "right" });
      y += 29; return;
    }
    text("Einzelpreis", COL.price, y + 1, { align: "right" }); text("USt", COL.vat + 10, y + 1, { align: "right" });
    if (gross) {
      text("Betrag", COL.net, y + 1, { align: "right" }); text("Betrag", COL.tot, y + 1, { align: "right" });
      text("netto", COL.price, y + 12, { align: "right" }); text("netto", COL.net, y + 12, { align: "right" }); text("brutto", COL.tot, y + 12, { align: "right" });
      y += 29;
    } else { text("Gesamt", COL.tot, y + 1, { align: "right" }); y += 18; }
  };
  head();
  inv.positions.forEach((p, i) => {
    const dl = lines(p.desc || "", COL.qty - COL.desc - 38);
    ensure(dl.length * 12 + 8);
    if (y === 60) head();
    font("normal", 9.5, 0);
    text(String(i + 1), COL.pos + 2, y);
    dl.forEach((l, k) => text(l, COL.desc, y + k * 12));
    text(qtyText(p.qty), COL.qty, y, { align: "right" }); text(unitName(p.unit), COL.unit, y);
    if (cons) { text(money(unitGross(inv, p)), COL.price, y, { align: "right" }); text(money(lineGross(inv, p)), COL.tot, y, { align: "right" }); y += dl.length * 12 + 4; doc.setDrawColor(225); doc.setLineWidth(0.4); doc.line(ML, y - 8, MR, y - 8); return; }
    text(money(p.price), COL.price, y, { align: "right" }); text(inv.kleinunternehmer ? "–" : `${qtyText(effRate(inv, p))} %`, COL.vat + 10, y, { align: "right" });
    if (gross) { text(money(lineTotal(p)), COL.net, y, { align: "right" }); text(money(lineGross(inv, p)), COL.tot, y, { align: "right" }); }
    else text(money(lineTotal(p)), COL.tot, y, { align: "right" });
    y += dl.length * 12 + 4; doc.setDrawColor(225); doc.setLineWidth(0.4); doc.line(ML, y - 8, MR, y - 8);
  });
  y += 4;

  // Summen
  ensure(90 + t.taxes.length * 15);
  const row = (label, val, bold) => { font(bold ? "bold" : "normal", bold ? 11.5 : 10, 0); text(label, 452, y, { align: "right" }); text(val, MR, y, { align: "right" }); y += bold ? 17 : 15; };
  if (t.allowance > 0) { row("Zwischensumme", eur(t.lineSum)); row(`Rabatt ${qtyText(inv.discountPct)} %`, "− " + eur(t.allowance)); }
  if (inv.kleinunternehmer) row(inv.receipt ? "Gesamtbetrag" : "Gesamtbetrag (ohne USt)", eur(t.gross), true);
  else {
    row(inv.receipt ? "Summe netto" : "Nettobetrag", eur(t.net));
    for (const x of t.taxes) if (x.rate > 0 || t.taxes.length > 1) row(`USt ${qtyText(x.rate)} % auf ${money(x.basis)} €`, eur(x.tax));
    doc.setDrawColor(120); doc.line(400, y - 10, MR, y - 10);
    row(inv.receipt || inv.offer ? "Gesamtbetrag" : inv.credit ? "Gutschriftbetrag" : "Rechnungsbetrag", eur(t.gross), true);
  }
  y += 8;

  const para = (str, bold) => { font(bold ? "bold" : "normal", 10, 0); for (const l of lines(str, 500)) { ensure(14); text(l, ML, y); y += 13.5; } y += 4; };
  if (inv.kleinunternehmer) para("Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.");
  else if (cons) para("Alle Positionspreise enthalten die gesetzliche Umsatzsteuer. Maßgeblich sind die Summen oben.")
  else if (gross) para("Die Bruttobeträge je Position enthalten die Umsatzsteuer und sind rechnerisch gerundet" + (t.allowance > 0 ? " (vor Rabatt)" : "") + ". Maßgeblich sind die Summen oben.");
  if (inv.receipt) {
    para(`Betrag von ${eur(t.gross)} am ${fmtDate(inv.date)} ${payVerb(inv.payMethod) === "per Überweisung" ? "bar" : payVerb(inv.payMethod)} erhalten.`, true);
    para("Diese Quittung ist keine Rechnung im Sinne des § 14 UStG.");
  }
  { const vl = vehicleLine(inv); if (vl) para(vl); }
  for (const o of inv.objs || []) { const l = objLine(o); if (l) para(l); }
  if ((inv.propertyAddr || "").trim()) para("Objekt: " + inv.propertyAddr.trim());
  if (inv.note) para(inv.note);
  if (!inv.receipt && !inv.credit && !inv.offer) {
    const sk = skontoAmount(inv);
    if (inv.payMethod === "transfer") para(s.iban ? `Bitte überweisen Sie den Betrag bis ${fmtDate(inv.dueDate)} unter Angabe der Rechnungsnummer ${inv.number} auf das unten genannte Konto.` : `Bitte zahlen Sie den Betrag bis ${fmtDate(inv.dueDate)} unter Angabe der Rechnungsnummer ${inv.number}.`);
    else para(`Zahlungsart: ${payMethodName(inv.payMethod)}.`);
    { const alt = payAltText(inv); if (alt) para(alt); const pl = payLinkUrl(inv); if (pl && payState(inv) !== 2) para("Zahlung per PayPal: " + pl); }
    if (sk > 0) para(`Bei Zahlung ${payVerb(inv.payMethod)} innerhalb von ${inv.skontoDays} Tagen gewähren wir ${qtyText(inv.skontoPct)} % Skonto (${eur(sk)}). Zu zahlen sind dann ${eur(r2(t.gross - sk))}.`);
  }
  { const hn = huNotice(inv); if (hn) para(hn); }
  if (inv.credit) para("Der Betrag wird mit offenen Forderungen verrechnet bzw. auf Ihr Konto erstattet.");
  if (inv.offer) para(`Dieses Angebot ist gültig bis ${fmtDate(inv.dueDate)}.`);
  { const giro = epcPayload(inv), pl = payLinkUrl(inv);
    if (giro || pl) { ensure(100); font("normal", 9, 0);
      if (giro) { try { drawQr(doc, giro, ML, y, 78); text("GiroCode für die Überweisung:", ML + 90, y + 34); text("mit der Banking-App scannen.", ML + 90, y + 47); } catch (e) {} }
      if (pl) { const x0 = giro ? 310 : ML; try { drawQr(doc, pl, x0, y, 78); text("PayPal: Scannen und bezahlen.", x0 + 90, y + 34); text("Der Betrag ist eingetragen.", x0 + 90, y + 47); } catch (e) {} }
      y += 90; } }
  ensure(40); y += 6; font("normal", 10); text("Mit freundlichen Grüßen", ML, y); y += 14;
  if (opts.signature) { try { const p = doc.getImageProperties(opts.signature); const sc = Math.min(140 / p.width, 50 / p.height); ensure(60); doc.addImage(opts.signature, p.fileType, ML, y, p.width * sc, p.height * sc); y += p.height * sc + 4; } catch (e) {} }
  else y += 22;
  text(s.contact || s.name, ML, y);
  footer();
  return doc;
}

/** Bis zu 6 Buchstaben des (Nach-)Namens für Dateinamen; Rechtsformen werden übersprungen. */
export function nameKey(name) {
  const w = String(name || "").split(/\s+/).map(x => x.replace(/[^\p{L}]/gu, "")).filter(x => x && !/^(gmbh|ug|kg|ag|ohg|gbr|ek|eg|co|mbh|und|e|v)$/i.test(x));
  return (w[w.length - 1] || "").slice(0, 6);
}
export const pdfFileName = inv => `${docName(inv)}-${inv.number || "Entwurf"}${nameKey(inv.buyer && inv.buyer.name) ? "-" + nameKey(inv.buyer.name) : ""}.pdf`.replace(/[^\w.\-äöüÄÖÜß]+/g, "_");

function drawQr(doc, payload, x, y, size) {
  const qr = window.qrcode(0, "M"); qr.stringToBytes = window.qrcode.stringToBytesFuncs["UTF-8"]; qr.addData(payload, "Byte"); qr.make();
  const n = qr.getModuleCount(), cell = size / n; doc.setFillColor(0, 0, 0);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) doc.rect(x + c * cell, y + r * cell, cell + 0.2, cell + 0.2, "F");
}

/** Anrede: Ansprechpartner namentlich, sonst bei erkennbarer Privatperson deren Name, sonst die allgemeine Anrede. */
export function salutation(b) {
  const person = (b.contact || "").trim();
  if (person) { const m = /^(Herr|Frau)\s+(.+)$/.exec(person); return m ? `Sehr geehrte${m[1] === "Herr" ? "r" : ""} ${person},` : `Guten Tag ${person},`; }
  const n = (b.name || "").trim(), w = n.split(/\s+/);
  const looksPerson = b.kind === "consumer" || (!String(b.kind || "").startsWith("business") && w.length >= 2 && w.length <= 4 && !/\d|&|@/.test(n) && w.every(x => /^\p{Lu}[\p{L}.\-]*$/u.test(x)) && !/\b(GmbH|UG|KG|AG|OHG|GbR|e\.K\.|eG|Co|Gesellschaft|Verein|Stadt|Gemeinde|Service|Handel|Bau|Technik)\b/i.test(n));
  return looksPerson ? `Guten Tag ${n},` : "Sehr geehrte Damen und Herren,";
}
/** Zahlungserinnerung (level 1) oder Mahnung (2, 3) zu einer überfälligen Rechnung, eine A4-Seite. */
export function renderReminder(inv, opts) {
  const { level, todayIso, deadlineIso, ratePct, fee } = opts;
  const { jsPDF } = window.jspdf; const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const s = inv.seller, b = inv.buyer, calc = reminderCalc(inv, todayIso, ratePct, fee), gross = totals(inv).gross;
  const font = (st = "normal", sz = 10.5, col = 0) => { doc.setFont("helvetica", st); doc.setFontSize(sz); doc.setTextColor(col); };
  let y = 60;
  if (opts.logo) { try { const p = doc.getImageProperties(opts.logo); const sc = Math.min(190 / p.width, 48 / p.height); doc.addImage(opts.logo, p.fileType, ML, y - 12, p.width * sc, p.height * sc); } catch (e) {} }
  font("bold", 12); doc.text(s.name, MR, y, { align: "right" }); font("normal", 10);
  doc.text(`${s.street}, ${s.zip} ${s.city}`, MR, y + 13, { align: "right" });
  font("normal", 7.5, 110); doc.text([s.name, s.street, `${s.zip} ${s.city}`.trim()].filter(Boolean).join(" · "), ML, y + 50);
  font("normal", 10.5); let by = y + 68;
  for (const l of [b.name, b.street, `${b.zip} ${b.city}`.trim()]) if (l) { doc.text(l, ML, by); by += 13; }
  doc.text(fmtDate(todayIso), MR, y + 68, { align: "right" });
  y = by + 34;
  font("bold", 14); doc.text(`${reminderName(level)} zur Rechnung ${inv.number}`, ML, y); y += 24;
  const para = str => { font("normal", 10.5); for (const l of doc.splitTextToSize(str, 500)) { doc.text(l, ML, y); y += 14; } y += 6; };
  para(salutation(b));
  para(`zu unserer Rechnung Nr. ${inv.number} vom ${fmtDate(inv.date)} über ${money(gross)} € (fällig am ${fmtDate(inv.dueDate || inv.date)}) konnten wir bis heute keinen vollständigen Zahlungseingang feststellen.`);
  if (level === 2) para("Leider haben wir auf unsere Rechnung und unsere Zahlungserinnerung bisher keine Rückmeldung von Ihnen erhalten. Deshalb wenden wir uns nun mit diesem Schreiben noch einmal freundlich an Sie. Sicher handelt es sich nur um ein Versehen.");
  if (level >= 3) para("Leider haben wir auf unsere Rechnung, unsere Zahlungserinnerung und unsere Mahnung bisher keine Rückmeldung von Ihnen erhalten. Deshalb wenden wir uns nun mit diesem Schreiben ein letztes Mal an Sie. Wir würden die Angelegenheit gern in Ruhe mit Ihnen klären. Bitte melden Sie sich bei uns, falls es Rückfragen gibt.");
  if (level >= 3) para(`Trotz unserer Zahlungserinnerung und Mahnung ist der Betrag weiterhin offen. Dies ist unsere letzte Mahnung. Wir fordern Sie auf, den unten genannten Gesamtbetrag bis zum ${fmtDate(deadlineIso)} zu begleichen. Nach fruchtlosem Ablauf der Frist werden wir die Forderung ohne weitere Ankündigung gerichtlich geltend machen bzw. ein Inkassounternehmen beauftragen.`);
  else if (level === 2) para(`Trotz unserer Zahlungserinnerung ist der Betrag noch offen. Wir bitten Sie, den unten genannten Gesamtbetrag bis zum ${fmtDate(deadlineIso)} zu begleichen. Andernfalls behalten wir uns weitere Schritte vor.`);
  else para(`Möglicherweise haben Sie die Zahlung übersehen. Wir bitten Sie, den offenen Betrag bis zum ${fmtDate(deadlineIso)} zu begleichen. Falls sich Ihre Zahlung mit diesem Schreiben überschnitten hat, betrachten Sie es bitte als gegenstandslos.`);
  if (skontoAmount(inv) > 0) para("Ein vereinbarter Skonto ist abgelaufen und kann nicht mehr abgezogen werden.");
  y += 4; doc.setDrawColor(200); doc.line(ML, y, MR, y); y += 16;
  const row = (label, v, strong) => { font(strong ? "bold" : "normal", 10.5); doc.text(label, 400, y, { align: "right" }); doc.text(money(v) + " €", MR, y, { align: "right" }); y += 15; };
  row("Rechnungsbetrag", gross); const paid = paidSum(inv); if (paid > 0) row("bereits bezahlt", -paid);
  row("Offener Betrag", calc.open);
  if (calc.interest > 0) row(`Verzugszinsen ${ratePct} % für ${calc.days} Tage`.replace(".", ","), calc.interest);
  if (calc.fee > 0) row("Pauschale", calc.fee);
  y += 2; doc.line(400, y - 8, MR, y - 8); row(`Zu zahlen bis ${fmtDate(deadlineIso)}`, calc.total, true); y += 6;
  para(s.iban ? `Bitte überweisen Sie den Betrag unter Angabe der Rechnungsnummer ${inv.number} auf das unten genannte Konto.` : `Bitte zahlen Sie den Betrag unter Angabe der Rechnungsnummer ${inv.number}.`);
  if (calc.fee > 0 || calc.interest > 0) para("Verzugszinsen und Pauschale beruhen auf § 288 BGB.");
  para("Mit freundlichen Grüßen");
  if (opts.signature) { try { const p = doc.getImageProperties(opts.signature); const sc = Math.min(190 / p.width, 46 / p.height); doc.addImage(opts.signature, p.fileType, ML, y, p.width * sc, p.height * sc); y += 50; } catch (e) { y += 20; } } else y += 20;
  font("normal", 10.5); doc.text(s.contact || s.name, ML, y);
  const payload = epcPayload(inv, calc.total, true);
  if (payload) { try { drawQr(doc, payload, ML, 700, 80); font("normal", 9); doc.text("GiroCode: Mit der Banking-App scannen,", ML + 92, 734); doc.text("dann sind IBAN, Betrag und Verwendungszweck ausgefüllt.", ML + 92, 747); } catch (e) {} }
  font("normal", 8, 90);
  doc.setDrawColor(200); doc.line(ML, 796, MR, 796);
  doc.text([s.name, `${s.street}, ${s.zip} ${s.city}`, s.phone || s.mobile, s.email].filter(Boolean).join(" · "), ML, 807);
  doc.text([s.vatId && `USt-IdNr. ${s.vatId}`, s.taxNo && `Steuernr. ${s.taxNo}`, s.bank, s.iban && `IBAN ${s.iban}`, s.bic && `BIC ${s.bic}`].filter(Boolean).join(" · "), ML, 818);
  return doc;
}
