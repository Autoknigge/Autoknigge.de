// Bezugsobjekte (Immobilie, Haustier, Pferd, Anlage …): Port von Objekte.kt, gleiches Datenformat wie die App.
const F = (key, label, caps = false, intern = false) => ({ key, label, caps, intern });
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
  { id: "trauerfall", label: "Trauerfall / Bestattung", plural: "Trauerfälle und Bestattungen", fields: [
    F("name", "Name der verstorbenen Person", false, false),
    F("geb", "Geburtsdatum (TT.MM.JJJJ)", false, true),
    F("sterbe", "Sterbedatum (TT.MM.JJJJ)", false, false),
    F("sterbeort", "Sterbeort", false, true),
    F("anschr", "Letzte Anschrift", false, true),
    F("rel", "Religion / Konfession", false, true),
    F("art", "Art der Bestattung (Erd-, Feuer-, See-, Naturbestattung)", false, true),
    F("a1", "Angehörige/r 1: Name und Verhältnis", false, true),
    F("a1t", "Angehörige/r 1: Telefon", false, true),
    F("a1z", "Angehörige/r 1: erreichbar (Tage, Zeiten)", false, true),
    F("a2", "Angehörige/r 2: Name und Verhältnis", false, true),
    F("a2t", "Angehörige/r 2: Telefon", false, true),
    F("a2z", "Angehörige/r 2: erreichbar (Tage, Zeiten)", false, true),
    F("a3", "Angehörige/r 3: Name und Verhältnis", false, true),
    F("a3t", "Angehörige/r 3: Telefon", false, true),
    F("a3z", "Angehörige/r 3: erreichbar (Tage, Zeiten)", false, true),
    F("aufb", "Aufbahrung: Ort und Zeit", false, true),
    F("tfdat", "Trauerfeier: Datum und Uhrzeit", false, false),
    F("tfort", "Trauerfeier: Kapelle / Ort", false, true),
    F("redner", "Trauerfeier: Redner / Pfarrer", false, true),
    F("musik", "Trauerfeier: Musik / Lieder", false, true),
    F("blumen", "Blumen / Schmuck", false, true),
    F("anzeige", "Traueranzeige / Trauerkarten", false, true),
    F("bdat", "Beisetzung: Datum und Uhrzeit", false, false),
    F("fried", "Friedhof", false, true),
    F("grab", "Grabstelle / Grabart (z. B. Wahlgrab, Urnengrab)", false, true),
    F("hin", "Wünsche der Familie / Hinweise", false, true)] },
  { id: "schaden", label: "Schadensfall / Versicherung", plural: "Schadensfälle und Versicherungsfälle", fields: [
    F("snr", "Schadennummer / Vorgangsnummer", false, false),
    F("vers", "Versicherung", false, false),
    F("vnr", "Versicherungsnummer / Police", false, true),
    F("sdat", "Schadentag (TT.MM.JJJJ)", false, false),
    F("art", "Art des Schadens (z. B. Wasser, Sturm, Unfall, Brand)", false, true),
    F("ort", "Schadenort / Anschrift", false, true),
    F("sb", "Sachbearbeiter und Telefon", false, true),
    F("sbet", "Selbstbeteiligung (€)", false, true),
    F("gegner", "Unfallgegner / Verursacher", false, true),
    F("kz", "Kennzeichen / Objekt", false, true),
    F("hin", "Hinweis", false, true)] },
  { id: "mandat", label: "Mandat / Akte", plural: "Mandate und Akten", fields: [
    F("az", "Aktenzeichen / Mandatsnummer", false, false),
    F("art", "Mandatsart / Sache (z. B. Betreuung, Vertrag, Steuer)", false, false),
    F("gericht", "Gericht / Behörde / Amt", false, true),
    F("gaz", "Gerichtliches Aktenzeichen", false, true),
    F("gegner", "Gegenseite / Beteiligte", false, true),
    F("beginn", "Beginn (TT.MM.JJJJ)", false, true),
    F("frist", "Nächste Frist / Termin (TT.MM.JJJJ)", false, true),
    F("hin", "Hinweis", false, true)] },
  { id: "fahrt", label: "Fahrt / Transport / Umzug", plural: "Fahrten, Transporte und Umzüge", fields: [
    F("von", "Abholort / Beladestelle", false, false),
    F("nach", "Zielort / Entladestelle", false, false),
    F("datum", "Datum und Uhrzeit", false, false),
    F("km", "Strecke (km)", false, true),
    F("fracht", "Ladung / Personenzahl / Tiere", false, true),
    F("etage", "Etage / Zugang / Aufzug (Be- und Entladestelle)", false, true),
    F("fzg", "Fahrzeug / Fahrer", false, true),
    F("kont", "Ansprechpartner vor Ort und Telefon", false, true),
    F("hin", "Hinweis", false, true)] },
  { id: "reise", label: "Reise / Buchung", plural: "Reisen und Buchungen", fields: [
    F("ziel", "Reiseziel / Leistung", false, false),
    F("von", "Beginn (TT.MM.JJJJ)", false, false),
    F("bis", "Ende (TT.MM.JJJJ)", false, false),
    F("bnr", "Buchungsnummer", false, false),
    F("anz", "Teilnehmer (Anzahl)", false, true),
    F("namen", "Namen der Teilnehmer", false, true),
    F("veranst", "Veranstalter / Anbieter", false, true),
    F("hin", "Hinweis", false, true)] },
  { id: "foerderung", label: "Förderantrag", plural: "Förderanträge", fields: [
    F("prog", "Förderprogramm (z. B. BEG, BAFA, KfW)", false, false),
    F("antrag", "Antragsnummer / Vorhabennummer", false, false),
    F("stelle", "Bewilligungsstelle", false, true),
    F("summe", "Fördersumme / Zuschuss (€)", false, true),
    F("bdat", "Bewilligung vom (TT.MM.JJJJ)", false, true),
    F("objekt", "Vorhaben / Standort", false, true),
    F("hin", "Hinweis", false, true)] },
  { id: "patient", label: "Patient / Kasse / Verordnung", plural: "Patienten mit Kasse oder Verordnung", fields: [
    F("name", "Name", false, false),
    F("geb", "Geburtsdatum (TT.MM.JJJJ)", false, true),
    F("kasse", "Krankenkasse / Kostenträger", false, true),
    F("vnr", "Versichertennummer", false, true),
    F("pflege", "Pflegegrad", false, true),
    F("verord", "Verordnung vom (TT.MM.JJJJ)", false, false),
    F("arzt", "Verordnender Arzt / Praxis", false, true),
    F("diag", "Diagnose / Indikation (nur wenn nötig)", false, true),
    F("hin", "Hinweis", false, true)] },
  { id: "betreuung", label: "Betreute Person / Ansprechpartner", plural: "Betreute Personen", fields: [
    F("name", "Name der betreuten Person", false, false),
    F("geb", "Geburtsdatum (TT.MM.JJJJ)", false, true),
    F("anschr", "Anschrift / Einrichtung", false, true),
    F("az", "Aktenzeichen (Betreuungsgericht)", false, false),
    F("gericht", "Betreuungsgericht", false, true),
    F("kreis", "Aufgabenkreise", false, true),
    F("a1", "Ansprechpartner 1: Name und Verhältnis", false, true),
    F("a1t", "Ansprechpartner 1: Telefon", false, true),
    F("a1z", "Ansprechpartner 1: erreichbar (Tage, Zeiten)", false, true),
    F("a2", "Ansprechpartner 2: Name und Verhältnis", false, true),
    F("a2t", "Ansprechpartner 2: Telefon", false, true),
    F("a2z", "Ansprechpartner 2: erreichbar (Tage, Zeiten)", false, true),
    F("a3", "Ansprechpartner 3: Name und Verhältnis", false, true),
    F("a3t", "Ansprechpartner 3: Telefon", false, true),
    F("a3z", "Ansprechpartner 3: erreichbar (Tage, Zeiten)", false, true),
    F("arzt", "Hausarzt / Facharzt und Telefon", false, true),
    F("pflege", "Pflegedienst / Einrichtung und Telefon", false, true),
    F("kasse", "Krankenkasse / Versichertennummer", false, true),
    F("hin", "Hinweis", false, true)] }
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
  const parts = t.fields.filter(fd => !fd.intern).map(fd => { const v = val(o, fd.key); if (!v) return ""; return fd.key === "name" || fd.key === "bez" ? v : fd.label.split(" (")[0].split(":")[0].split(" /")[0] + " " + v; }).filter(Boolean);
  return parts.length ? t.label.split(" /")[0].split(" (")[0] + ": " + parts.join(", ") : "";
}
export const objHay = o => Object.values(o.f || {}).join(" ");
