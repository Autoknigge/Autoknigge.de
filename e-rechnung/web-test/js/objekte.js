// Bezugsobjekte (Immobilie, Haustier, Pferd, Anlage …): Port von Objekte.kt, gleiches Datenformat wie die App.
const F = (key, label, caps = false) => ({ key, label, caps });
export const OBJ_TYPES = [
  { id: "immobilie", label: "Immobilie / Mietobjekt", plural: "Immobilien und Mietobjekte", fields: [F("bez", "Lage / Bezeichnung (z. B. Whg. 3, 2. OG links)"), F("str", "Straße und Hausnummer"), F("plz", "PLZ"), F("ort", "Ort"), F("nr", "Objekt- oder Wohnungsnummer"), F("fl", "Fläche in m²"), F("hin", "Hinweis")] },
  { id: "einsatzort", label: "Einsatzort / Baustelle", plural: "Einsatzorte und Baustellen", fields: [F("bez", "Bezeichnung (Baustelle, Projekt)"), F("str", "Straße und Hausnummer"), F("plz", "PLZ"), F("ort", "Ort"), F("nr", "Auftrags- oder Bauvorhaben-Nr."), F("hin", "Hinweis")] },
  { id: "anlage", label: "Anlage / Technik", plural: "Anlagen und Technik", fields: [F("art", "Art (z. B. Solaranlage, Heizung, Aufzug)"), F("bez", "Bezeichnung"), F("ort", "Standort / Anschrift"), F("typ", "Hersteller und Typ"), F("sn", "Seriennummer", true), F("bj", "Baujahr / Inbetriebnahme"), F("lei", "Leistung (z. B. 9,8 kWp)"), F("zn", "Zählernummer")] },
  { id: "geraet", label: "Gerät / Maschine", plural: "Geräte und Maschinen", fields: [F("art", "Art (z. B. Waschmaschine, Fahrrad, Boot)"), F("typ", "Hersteller und Typ"), F("sn", "Seriennummer", true), F("bj", "Baujahr"), F("hin", "Hinweis")] },
  { id: "gebaeude", label: "Stall / Gebäude / Hof", plural: "Ställe, Gebäude und Höfe", fields: [F("bez", "Bezeichnung (z. B. Stall 2, Bienenstand)"), F("art", "Art des Gebäudes"), F("ort", "Standort / Anschrift"), F("fs", "Flurstück / Betriebsnummer"), F("hin", "Hinweis")] },
  { id: "haustier", label: "Haustier (Hund, Katze …)", plural: "Haustiere", fields: [F("art", "Tierart (Hund, Katze …)"), F("name", "Name"), F("rasse", "Rasse"), F("geb", "Geburtsdatum (TT.MM.JJJJ)"), F("chip", "Chipnummer"), F("farbe", "Farbe / Merkmale"), F("hin", "Besonderheiten (z. B. Allergien)")] },
  { id: "pferd", label: "Pferd", plural: "Pferde", fields: [F("name", "Name"), F("geb", "Geburtsdatum (TT.MM.JJJJ)"), F("sex", "Geschlecht (Stute, Hengst, Wallach)"), F("rasse", "Rasse"), F("farbe", "Farbe"), F("vater", "Abstammung: Vater"), F("mutter", "Abstammung: Mutter (Muttervater)"), F("ueln", "Lebensnummer (UELN)", true), F("chip", "Chipnummer"), F("box", "Stall / Box"), F("hin", "Besonderheiten")] },
  { id: "nutztier", label: "Nutztier / Herde", plural: "Nutztiere und Herden", fields: [F("art", "Tierart"), F("kz", "Ohrmarke / Kennzeichen"), F("anz", "Anzahl"), F("ort", "Standort / Betriebsnummer"), F("hin", "Hinweis")] },
  { id: "person", label: "Teilnehmer / Schüler / Patient", plural: "Teilnehmer, Schüler und Patienten", fields: [F("name", "Name"), F("geb", "Geburtsdatum (TT.MM.JJJJ)"), F("kurs", "Kurs / Klasse / Anlass"), F("vnr", "Versichertennummer o. Ä."), F("hin", "Hinweis")] },
  { id: "veranstaltung", label: "Veranstaltung / Anlass", plural: "Veranstaltungen und Anlässe", fields: [F("bez", "Anlass (z. B. Hochzeit, Firmenfeier)"), F("datum", "Datum (TT.MM.JJJJ)"), F("ort", "Ort / Location"), F("anz", "Personenzahl"), F("hin", "Hinweis")] },
];
export const objType = id => OBJ_TYPES.find(t => t.id === id);
const val = (o, k) => String((o.f || {})[k] ?? "").trim();
export const newObj = type => ({ id: crypto.randomUUID(), type, f: {} });
export function objTitle(o) {
  const t = objType(o.type); if (!t) return "Objekt";
  const first = t.fields.map(fd => val(o, fd.key)).find(Boolean) || "";
  const place = ["str", "plz", "ort"].map(k => val(o, k)).filter(Boolean).join(" ");
  return [first, place && place !== first ? place : ""].filter(Boolean).join(", ") || t.label;
}
export function objLine(o) {
  const t = objType(o.type); if (!t) return "";
  const parts = t.fields.map(fd => { const v = val(o, fd.key); if (!v) return ""; return fd.key === "name" || fd.key === "bez" ? v : fd.label.split(" (")[0].split(":")[0] + " " + v; }).filter(Boolean);
  return parts.length ? t.label.split(" /")[0].split(" (")[0] + ": " + parts.join(", ") : "";
}
export const objHay = o => Object.values(o.f || {}).join(" ");
