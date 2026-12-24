// E-Rechnung als CII-XML (XRechnung 3.0 bzw. EN 16931 für ZUGFeRD). Port von Core.kt (buildXml).
import { totals, lineTotal, effRate, skontoAmount, payMethodName, payVerb } from "./core.js";

export const PROFILES = {
  xrechnung: { guideline: "urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0", label: "XRechnung" },
  zugferd: { guideline: "urn:cen.eu:en16931:2017", label: "ZUGFeRD" }
};
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const d8 = iso => String(iso || "").replace(/-/g, "");
const num = v => (+v).toFixed(2);
const qty = v => String(parseFloat((+v).toFixed(4)));
const price = v => { const s = String(parseFloat((+v).toFixed(4))); const dec = (s.split(".")[1] || "").length; return dec < 2 ? (+v).toFixed(2) : s; };
const blank = s => !String(s ?? "").trim();
const or = (a, b) => blank(a) ? b : a;

function addr(p) {
  return `<ram:PostalTradeAddress><ram:PostcodeCode>${esc(p.zip)}</ram:PostcodeCode><ram:LineOne>${esc(p.street)}</ram:LineOne><ram:CityName>${esc(p.city)}</ram:CityName><ram:CountryID>${esc(or(p.country, "DE"))}</ram:CountryID></ram:PostalTradeAddress>`;
}
export function vehicleLine(inv) {
  const parts = [inv.vehMake, inv.plate && `Kennzeichen ${inv.plate.trim()}`, inv.fin && `FIN ${inv.fin.trim()}`, inv.vehEz && `EZ ${inv.vehEz.trim()}`, inv.huDate && `HU (TÜV) bis ${inv.huDate.trim()}`]
    .map(x => (x || "").trim()).filter(Boolean);
  const hs = [inv.hsn, inv.tsn].map(x => (x || "").trim()).filter(Boolean);
  if (hs.length) parts.push("HSN/TSN " + hs.join("/"));
  return parts.length ? "Fahrzeug: " + parts.join(", ") : null;
}

export function buildXml(inv, profile) {
  const prof = PROFILES[profile] || PROFILES.xrechnung;
  const t = totals(inv), s = inv.seller, b = inv.buyer;
  let x = "";
  x += '<?xml version="1.0" encoding="UTF-8"?>\n';
  x += '<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n';
  x += `<rsm:ExchangedDocumentContext><ram:BusinessProcessSpecifiedDocumentContextParameter><ram:ID>urn:fdc:peppol.eu:2017:poid:billing:01:1.0</ram:ID></ram:BusinessProcessSpecifiedDocumentContextParameter><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>${prof.guideline}</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>\n`;
  x += `<rsm:ExchangedDocument><ram:ID>${esc(inv.number)}</ram:ID><ram:TypeCode>${inv.credit ? 381 : 380}</ram:TypeCode>`;
  x += `<ram:IssueDateTime><udt:DateTimeString format="102">${d8(inv.date)}</udt:DateTimeString></ram:IssueDateTime>`;
  const notes = [];
  const vl = vehicleLine(inv); if (vl) notes.push(vl);
  if (!blank(inv.propertyAddr)) notes.push("Objekt: " + inv.propertyAddr.trim());
  if (!blank(inv.note)) notes.push(inv.note.trim());
  if (inv.kleinunternehmer) notes.push("Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.");
  for (const n of notes) x += `<ram:IncludedNote><ram:Content>${esc(n)}</ram:Content></ram:IncludedNote>`;
  x += "</rsm:ExchangedDocument>\n<rsm:SupplyChainTradeTransaction>\n";

  const catOf = rate => inv.kleinunternehmer ? "E" : (rate === 0 ? "Z" : "S");
  inv.positions.forEach((p, i) => {
    const rate = effRate(inv, p), cat = catOf(rate);
    x += "<ram:IncludedSupplyChainTradeLineItem>";
    x += `<ram:AssociatedDocumentLineDocument><ram:LineID>${i + 1}</ram:LineID></ram:AssociatedDocumentLineDocument>`;
    x += `<ram:SpecifiedTradeProduct><ram:Name>${esc(p.desc)}</ram:Name></ram:SpecifiedTradeProduct>`;
    x += `<ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>${price(p.price)}</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>`;
    x += `<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${esc(p.unit)}">${qty(p.qty)}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>`;
    x += "<ram:SpecifiedLineTradeSettlement>";
    x += `<ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>${cat}</ram:CategoryCode><ram:RateApplicablePercent>${num(rate)}</ram:RateApplicablePercent></ram:ApplicableTradeTax>`;
    x += `<ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${num(lineTotal(p))}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>`;
    x += "</ram:SpecifiedLineTradeSettlement>";
    x += "</ram:IncludedSupplyChainTradeLineItem>\n";
  });

  x += "<ram:ApplicableHeaderTradeAgreement>";
  x += `<ram:BuyerReference>${esc(or(inv.buyerRef, or(b.leitweg, inv.number)))}</ram:BuyerReference>`;
  x += "<ram:SellerTradeParty>";
  if (blank(s.vatId) && !blank(s.taxNo)) x += `<ram:ID>${esc(s.taxNo)}</ram:ID>`;
  x += `<ram:Name>${esc(s.name)}</ram:Name>`;
  x += `<ram:DefinedTradeContact><ram:PersonName>${esc(or(s.contact, s.name))}</ram:PersonName>`;
  x += `<ram:TelephoneUniversalCommunication><ram:CompleteNumber>${esc(or(s.phone, s.mobile))}</ram:CompleteNumber></ram:TelephoneUniversalCommunication>`;
  x += `<ram:EmailURIUniversalCommunication><ram:URIID>${esc(s.email)}</ram:URIID></ram:EmailURIUniversalCommunication></ram:DefinedTradeContact>`;
  x += addr(s);
  x += `<ram:URIUniversalCommunication><ram:URIID schemeID="EM">${esc(s.email)}</ram:URIID></ram:URIUniversalCommunication>`;
  if (!blank(s.vatId)) x += `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${esc(s.vatId)}</ram:ID></ram:SpecifiedTaxRegistration>`;
  if (!blank(s.taxNo)) x += `<ram:SpecifiedTaxRegistration><ram:ID schemeID="FC">${esc(s.taxNo)}</ram:ID></ram:SpecifiedTaxRegistration>`;
  x += "</ram:SellerTradeParty>";
  x += `<ram:BuyerTradeParty><ram:Name>${esc(b.name)}</ram:Name>`;
  x += addr(b);
  x += `<ram:URIUniversalCommunication><ram:URIID schemeID="EM">${esc(or(b.email, "keine@angabe.invalid"))}</ram:URIID></ram:URIUniversalCommunication>`;
  if (!blank(b.vatId)) x += `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${esc(b.vatId)}</ram:ID></ram:SpecifiedTaxRegistration>`;
  x += "</ram:BuyerTradeParty>";
  if (!blank(inv.orderRef)) x += `<ram:BuyerOrderReferencedDocument><ram:IssuerAssignedID>${esc(inv.orderRef)}</ram:IssuerAssignedID></ram:BuyerOrderReferencedDocument>`;
  x += "</ram:ApplicableHeaderTradeAgreement>\n";

  const sd = or(inv.serviceDate, inv.date);
  x += `<ram:ApplicableHeaderTradeDelivery><ram:ActualDeliverySupplyChainEvent><ram:OccurrenceDateTime><udt:DateTimeString format="102">${d8(sd)}</udt:DateTimeString></ram:OccurrenceDateTime></ram:ActualDeliverySupplyChainEvent></ram:ApplicableHeaderTradeDelivery>\n`;

  x += "<ram:ApplicableHeaderTradeSettlement>";
  x += `<ram:PaymentReference>${esc(inv.number)}</ram:PaymentReference><ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>`;
  const method = inv.credit ? "transfer" : inv.payMethod;
  if (method === "transfer") {
    x += '<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>58</ram:TypeCode>';
    x += `<ram:PayeePartyCreditorFinancialAccount><ram:IBANID>${esc(s.iban.replace(/ /g, ""))}</ram:IBANID></ram:PayeePartyCreditorFinancialAccount>`;
    if (!blank(s.bic)) x += `<ram:PayeeSpecifiedCreditorFinancialInstitution><ram:BICID>${esc(s.bic.replace(/ /g, ""))}</ram:BICID></ram:PayeeSpecifiedCreditorFinancialInstitution>`;
    x += "</ram:SpecifiedTradeSettlementPaymentMeans>";
  } else {
    const code = method === "cash" ? 10 : (method === "card" || method === "credit") ? 1 : 68;
    const info = code === 1 ? `<ram:Information>${esc(payMethodName(method))}</ram:Information>` : "";
    x += `<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>${code}</ram:TypeCode>${info}</ram:SpecifiedTradeSettlementPaymentMeans>`;
  }
  for (const l of t.taxes) {
    const cat = catOf(l.rate);
    x += `<ram:ApplicableTradeTax><ram:CalculatedAmount>${num(l.tax)}</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode>`;
    if (cat === "E") x += "<ram:ExemptionReason>Kein Ausweis von Umsatzsteuer, da Kleinunternehmer gemäß § 19 UStG</ram:ExemptionReason>";
    x += `<ram:BasisAmount>${num(l.basis)}</ram:BasisAmount><ram:CategoryCode>${cat}</ram:CategoryCode><ram:RateApplicablePercent>${num(l.rate)}</ram:RateApplicablePercent></ram:ApplicableTradeTax>`;
  }
  for (const l of t.taxes) {
    const allow = Math.round((l.raw - l.basis) * 100) / 100;
    if (allow <= 0) continue;
    const cat = catOf(l.rate);
    x += '<ram:SpecifiedTradeAllowanceCharge><ram:ChargeIndicator><udt:Indicator>false</udt:Indicator></ram:ChargeIndicator>';
    x += `<ram:CalculationPercent>${num(inv.discountPct)}</ram:CalculationPercent>`;
    x += `<ram:BasisAmount>${num(l.raw)}</ram:BasisAmount><ram:ActualAmount>${num(allow)}</ram:ActualAmount>`;
    x += "<ram:ReasonCode>95</ram:ReasonCode><ram:Reason>Rabatt</ram:Reason>";
    x += `<ram:CategoryTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>${cat}</ram:CategoryCode><ram:RateApplicablePercent>${num(l.rate)}</ram:RateApplicablePercent></ram:CategoryTradeTax>`;
    x += "</ram:SpecifiedTradeAllowanceCharge>";
  }
  const due = or(inv.dueDate, inv.date);
  const skonto = skontoAmount(inv) > 0 ? `\n#SKONTO#TAGE=${inv.skontoDays}#PROZENT=${num(inv.skontoPct)}#\n` : "";
  const terms = method !== "transfer" ? `Zahlbar ${payVerb(method)} bei Übergabe bzw. Fertigstellung.` : `Zahlbar bis ${due.split("-").reverse().join(".")} ohne Abzug.`;
  x += `<ram:SpecifiedTradePaymentTerms><ram:Description>${esc(terms)}${skonto}</ram:Description>`;
  x += `<ram:DueDateDateTime><udt:DateTimeString format="102">${d8(due)}</udt:DateTimeString></ram:DueDateDateTime></ram:SpecifiedTradePaymentTerms>`;
  x += "<ram:SpecifiedTradeSettlementHeaderMonetarySummation>";
  x += `<ram:LineTotalAmount>${num(t.lineSum)}</ram:LineTotalAmount>`;
  if (t.allowance > 0) x += `<ram:AllowanceTotalAmount>${num(t.allowance)}</ram:AllowanceTotalAmount>`;
  x += `<ram:TaxBasisTotalAmount>${num(t.net)}</ram:TaxBasisTotalAmount><ram:TaxTotalAmount currencyID="EUR">${num(t.taxTotal)}</ram:TaxTotalAmount>`;
  x += `<ram:GrandTotalAmount>${num(t.gross)}</ram:GrandTotalAmount><ram:DuePayableAmount>${num(t.gross)}</ram:DuePayableAmount>`;
  x += "</ram:SpecifiedTradeSettlementHeaderMonetarySummation>";
  if (inv.credit && !blank(inv.refNumber)) x += `<ram:InvoiceReferencedDocument><ram:IssuerAssignedID>${esc(inv.refNumber)}</ram:IssuerAssignedID></ram:InvoiceReferencedDocument>`;
  x += "</ram:ApplicableHeaderTradeSettlement>\n";
  x += "</rsm:SupplyChainTradeTransaction>\n</rsm:CrossIndustryInvoice>\n";
  return x;
}
