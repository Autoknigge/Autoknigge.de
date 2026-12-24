import { totals, lineTotal, money, fmtDate, unitName, docName, skontoAmount, payVerb, payMethodName, effRate, r2 } from "./core.js";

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
  const COL = { pos: ML, desc: ML + 24, qty: 330, unit: 340, price: 440, vat: 470, tot: MR };
  const head = () => {
    font("bold", 9, 0); doc.setFillColor(240, 240, 240); doc.rect(ML, y - 10, MR - ML, 16, "F");
    text("Pos.", COL.pos + 2, y + 1); text("Beschreibung", COL.desc, y + 1); text("Menge", COL.qty, y + 1, { align: "right" }); text("Einheit", COL.unit, y + 1);
    text("Einzelpreis", COL.price, y + 1, { align: "right" }); text("USt", COL.vat + 10, y + 1, { align: "right" }); text("Gesamt", COL.tot, y + 1, { align: "right" });
    y += 18;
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
    text(money(p.price), COL.price, y, { align: "right" }); text(inv.kleinunternehmer ? "–" : `${qtyText(effRate(inv, p))} %`, COL.vat + 10, y, { align: "right" });
    text(money(lineTotal(p)), COL.tot, y, { align: "right" });
    y += dl.length * 12 + 4; doc.setDrawColor(225); doc.setLineWidth(0.4); doc.line(ML, y - 8, MR, y - 8);
  });
  y += 4;

  // Summen
  ensure(90 + t.taxes.length * 15);
  const row = (label, val, bold) => { font(bold ? "bold" : "normal", bold ? 11.5 : 10, 0); text(label, 400, y); text(val, MR, y, { align: "right" }); y += bold ? 17 : 15; };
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
  if (inv.receipt) {
    para(`Betrag von ${eur(t.gross)} am ${fmtDate(inv.date)} ${payVerb(inv.payMethod) === "per Überweisung" ? "bar" : payVerb(inv.payMethod)} erhalten.`, true);
    para("Diese Quittung ist keine Rechnung im Sinne des § 14 UStG.");
  }
  if (inv.note) para(inv.note);
  if (!inv.receipt && !inv.credit && !inv.offer) {
    const sk = skontoAmount(inv);
    if (inv.payMethod === "transfer") para(s.iban ? `Bitte überweisen Sie den Betrag bis ${fmtDate(inv.dueDate)} unter Angabe der Rechnungsnummer ${inv.number} auf das unten genannte Konto.` : `Bitte zahlen Sie den Betrag bis ${fmtDate(inv.dueDate)} unter Angabe der Rechnungsnummer ${inv.number}.`);
    else para(`Zahlungsart: ${payMethodName(inv.payMethod)}.`);
    if (sk > 0) para(`Bei Zahlung ${payVerb(inv.payMethod)} innerhalb von ${inv.skontoDays} Tagen gewähren wir ${qtyText(inv.skontoPct)} % Skonto (${eur(sk)}). Zu zahlen sind dann ${eur(r2(t.gross - sk))}.`);
  }
  if (inv.credit) para("Der Betrag wird mit offenen Forderungen verrechnet bzw. auf Ihr Konto erstattet.");
  if (inv.offer) para(`Dieses Angebot ist gültig bis ${fmtDate(inv.dueDate)}.`);
  ensure(40); y += 6; font("normal", 10); text("Mit freundlichen Grüßen", ML, y); y += 14;
  if (opts.signature) { try { const p = doc.getImageProperties(opts.signature); const sc = Math.min(140 / p.width, 50 / p.height); ensure(60); doc.addImage(opts.signature, p.fileType, ML, y, p.width * sc, p.height * sc); y += p.height * sc + 4; } catch (e) {} }
  else y += 22;
  text(s.contact || s.name, ML, y);
  footer();
  return doc;
}

export const pdfFileName = inv => `${docName(inv)}-${inv.number || "Entwurf"}.pdf`.replace(/[^\w.\-äöüÄÖÜß]+/g, "_");
