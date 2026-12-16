#!/usr/bin/env python3
"""Baut search-index.js aus den aktuellen HTML-Seiten neu auf (Artikel + Glossar)."""
import json,re,sys,os,html
from html.parser import HTMLParser
root=sys.argv[1] if len(sys.argv)>1 else '.'
old=open(os.path.join(root,'search-index.js'),encoding='utf-8').read()
old=json.loads(old[old.index('['):old.rindex(']')+1])
known={x['url']:x['cat'] for x in old if x['cat']!='Glossar' and '#' not in x['url'] and x['url'].endswith('.html')}
EXCL={'artikel-parken-alltag.html','artikel-umweltzonen-ausland.html','404.html','suche.html','datenschutz.html','impressum.html'}
pages=[(u,c) for u,c in known.items() if u not in EXCL]
for f in sorted(os.listdir(root)):
    if f.endswith('.html') and f not in known and f not in EXCL:
        t=open(os.path.join(root,f),encoding='utf-8').read()
        if len(t)<2500 and 'refresh' in t.lower(): continue
        pages.append((f,'Nützliche Tools' if f=='kfz-glossar.html' else 'Ratgeber')); print('NEU im Index:',f)
# Zusätzliche Stichwörter je Seite (Synonyme, Fachbegriffe, Umgangssprache) – werden unsichtbar dem Suchtext hinzugefügt
KEYWORDS={
 'artikel-anhaenger-anhaengerkupplung.html':'Wohnwagen Caravan Wohnanhänger Wohnwagengespann Camping Campingwagen Pkw-Anhänger Gespann Anhängerkupplung AHK Anhängelast Stützlast Zuladung Tempo 100 Plakette Tempo-100-Zulassung Massenverhältnis Faktor Stabilisierung Anhängerführerschein B96 BE Bootsanhänger Pferdeanhänger Trailer Motorradanhänger Anhänger-HU',
 'neuwagen-angebote.html':'Neuwagen Rabatt Rabatte Angebot Angebote Hersteller Bonus Prämie Elektroauto Leasing Finanzierung Fristen Dienstwagen 0,25 Prozent Regel Plug-in-Hybride PHEV Förderung Zulassung 30.06.2027 günstigste Neuwagen Tesla Tessla Model 3 Model Y Cupra Kupra Seat Zeat Skoda Škoda Schkoda Porsche Porshe Porsch Mercedes Mercedez Mercedes-Benz Mercedess BMW Bmw Audi Audie VW Volkswagen Wolfsburg Folkswagen Toyota Toyoda Nissan Nisan Hyundai Hyunday Huyndai Hundai Kia Kya Ford Opel Dacia Datscha Fiat Fiaat Renault Reno Renault Peugeot Pezo Peugot Pösch Citroen Citroën Sitroen Citron Volvo Wolwo BYD Byd Build Your Dreams MG Morris Garage XPENG Xpeng Xpenk Polestar Polstar Pohlstar Leapmotor Leapmotor Lepmotor Zeekr Zeker Seekr Lynk Co Link Mazda Masda Subaru Subarru Lexus Lexuss Honda Mini Jeep Dschip Alfa Romeo Lancia Maserati Maserrati Ferrari Ferarri Ferari Lamborghini Lamborgini Lamburgini Lotus Rolls-Royce Rolls Royce Roll Royce Genesis smart Smart',
 'wallbox.html':'mobile Wallbox mobile Ladestation Reiseladegerät Notladekabel Ladekabel Steckdose Schuko Schukostecker CEE CEE-Stecker blauer Stecker roter Stecker Campingstecker 16A Adapter Drehstrom Starkstrom einphasig dreiphasig Camping Urlaub Ferienwohnung Mieter günstig Ladeziegel WLAN App Ladezeit planen Ladestrom einstellen Ampere günstiger Strom dynamischer Tarif',
 'artikel-hauptuntersuchung-tuev.html':'HU-Reform EU-Reform strengere Regeln geplant Assistenzsysteme Software Rückruf Isolationsmessung Potenzialausgleich PTI-Richtlinie HU-Kosten Gebühren Preis AU-Kosten Nachprüfung Elektroauto Hochvolt Isolationsmessung HU TÜV Hauptuntersuchung Plakette Prüfplakette Mängel Mängelbericht Mängelklassen erhebliche Mängel Nachprüfung DEKRA GTÜ KÜS AU Abgasuntersuchung TÜV-Report Durchfallquote TÜV abgelaufen Frist überzogen Bußgeld HW OM GM EM VM VU Mängelart gefährliche Mängel verkehrsunsicher Ölverlust Abblendlicht Achsaufhängung Bremsscheiben Langzeitqualität TÜV SÜD TÜV NORD TÜV Rheinland TÜV-Verband DEKRA Prüforganisation TÜV-Report 2026 Mazda CX-60 Tesla Model Y Gesamtsieger Schlusslicht Sieger Ranking Mängelquote Dacia Duster T-Roc',
 'artikel-tuev-report-grafiken.html':'TÜV-Report Grafiken Diagramm Fahrzeugfinder Qualität Statistik Mängelquote Durchfallquote Marken Langzeitqualität Sieger Schlusslicht Modelle Alter TÜV-Verband Ranking Zuverlässigkeit Gebrauchtwagen Fahrzeugfinder Käufer Kaufberatung Schwachstellen',
 'downloads.html':'Download Downloads Formular Formulare Vordruck Vorlage Vorlagen PDF herunterladen ausdrucken Kaufvertrag Vollmacht Notfallcheckliste Checkliste Unfall SF-Rabatt Zusatzblatt Muster Übergabeprotokoll Fahrzeugübergabe Unfallbericht Unfallskizze Skizze Unfallformular Europäischer Unfallbericht',
 'artikel-kfz-versicherung-wechseln.html':'Versicherung wechseln Versicherungswechsel Anbieterwechsel Versicherer wechseln Versicherung kündigen Kündigung Kündigungsfrist Kündigungsstichtag 30. November Sonderkündigung Beitragserhöhung eVB eVB-Nummer Doppelkarte Versicherungsbestätigung Versicherungslücke Lücke Schadenfreiheitsklasse mitnehmen Kündigungsbestätigung neuer Versicherer neue Versicherung Autoversicherung Haftpflicht Vollkasko Teilkasko Anbieter wechseln',
    'sf-klassen-rechner.html':'Schadensfreiheitsrabatt Schadenfreiheitsrabatt Schadensfreiheitsklasse Schadenfreiheitsklasse SF-Rabatt SFR Rabatt übertragen Rabattübertragung Übertragung Formular Formulare Vordruck Antrag Download herunterladen PDF Vorlage Zusatzblatt Verzichtserklärung Angehörige Kind Eltern Ehepartner Rabatt weitergeben',
    'artikel-autokauf-verhandeln.html':'verhandeln Rabatt Preis feilschen Neuwagen Gebrauchtwagen Händler Nachlass Gewährleistung Kaufvertrag Probefahrt',
 'artikel-wertverlust-restwert.html':'AfA Abschreibung Absetzung für Abnutzung Wertminderung Zeitwert Marktwert Fahrzeugwert Wertverfall Wiederverkaufswert Restwert Schwacke DAT Wertentwicklung',
 'dienstwagenrechner.html':'AfA Abschreibung Absetzung für Abnutzung Firmenwagen Firmenauto Geschäftswagen Dienstauto Fahrtenbuch 1 Prozent Regelung geldwerter Vorteil',
 'leasing-kauf-rechner.html':'AfA Abschreibung Restwert Wertverlust Mietkauf leasen',
 'auto-kostenrechner.html':'AfA Abschreibung Wertverlust Restwert Unterhaltskosten Betriebskosten Fixkosten',
 'fahrzeugvergleich.html':'Fahrzeugvergleich Vergleichsrechner Autovergleich Auto A Auto B Elektro Benzin Diesel Gesamtkosten Kostenrechner zwei Autos vergleichen Hybrid Plug-in-Hybrid PHEV Vollhybrid Strom Spritverbrauch',
 'artikel-e-auto-vs-benziner.html':'Vergleichsrechner Kostenvergleich Autovergleich Elektro Benzin Diesel Gesamtkosten Rechner',
 'artikel-reifen.html':'Schluffen Gummis Pneus Walzen Latschen Profiltiefe Reifendruck Bereifung',
 'artikel-bussgeldkatalog.html':'Knöllchen Strafzettel Verwarngeld Blitzer Geblitzt Raser Flensburg Punkte Lappen Ordnungswidrigkeit',
 'artikel-umweltplakette.html':'Umweltzone Ausland Umweltzonen Ausland Crit Air Critair Crit\'Air Frankreich ZFE Belgien LEZ Niederlande Milieuzone Österreich Schweiz Italien ZTL Urlaub Reise Feinstaubplakette Umweltplakette Feinstaubplakette grüne Plakette Umweltzone Deutschland Inland Inlandsregeln Plakette kleben Plakette kaufen Bußgeld ohne Plakette E-Kennzeichen Elektroauto Plakette befreit Plug-in-Hybrid keine Plakette 35. BImSchV Fahrverbot Zone Feinstaub',
 'artikel-maut-vignetten-ausland.html':'Maut Ausland Vignette Autobahnvignette Mautbox Flatrate Österreich Schweiz Tschechien Slowenien Ungarn Italien Frankreich Telepass Go-Box Mautgebühr Urlaubsfahrt Reise Vignette kaufen',
 'kategorie-reise.html':'Reise Urlaub Ausland Auto Urlaubsfahrt Maut Vignette Umweltzone Plakette Ausland Tankrechner',
 'artikel-parkvorschriften.html':'Parken Parkverbot Parkregeln Halteverbot Abstand Kreuzung 5 Meter Bushaltestelle 15 Meter Zebrastreifen Durchfahrt Durchfahrtsbreite Restbreite Feuerwehr Müllwagen Einfahrt Grundstückseinfahrt Bordstein Gehweg Gehwegparken Falschparken Knöllchen Strafzettel Parkscheibe einstellen Parkscheibe Österreich Schweiz Blaue Zone Kurzparkzone Parken verboten Parken erlaubt 3 Minuten Halten Parken Anhänger zwei Wochen rechts parken Einbahnstraße',
 'artikel-das-glaubt-dir-kein-autofahrer.html':'kurios ungewöhnlich Verkehrsregeln überraschend wenig bekannt Regeln Wusstest du Parkscheibe Österreich Blaue Zone Schweiz Gehweg Anhänger',
 'artikel-auto-verkaufen.html':'Auto verkaufen verkauft Verkauf melden Veräußerungsanzeige Verkaufsanzeige Verkaufsmeldung Zulassungsstelle Versicherung informieren Kfz-Steuer Nachhaftung Ummeldung Käufer meldet nicht um Privatverkauf Kaufvertrag Händler Export',
}
SKIP={'script','style','noscript','header','footer','nav','svg','button','form'}
class T(HTMLParser):
    def __init__(s): super().__init__(); s.d=0; s.out=[]; s.title=''; s.intitle=False; s.main=0
    def handle_starttag(s,t,a):
        if t=='title': s.intitle=True
        if t in SKIP: s.d+=1
        if t in('br','p','li','h1','h2','h3','h4','div','tr'): s.out.append(' ')
    def handle_endtag(s,t):
        if t=='title': s.intitle=False
        if t in SKIP and s.d>0: s.d-=1
    def handle_data(s,x):
        if s.intitle: s.title+=x
        elif s.d==0: s.out.append(x)
def clean(t): return re.sub(r'\s+',' ',html.unescape(t)).strip()
items=[]
for url,cat in pages:
    h=open(os.path.join(root,url),encoding='utf-8').read()
    p=T(); p.feed(h)
    m=re.search(r'<meta[^>]+name="description"[^>]+content="([^"]*)"',h) or re.search(r'<meta[^>]+content="([^"]*)"[^>]+name="description"',h)
    title=clean(p.title); text=clean(' '.join(p.out))[:9000]
    items.append({'url':url,'title':title,'desc':clean(m.group(1)) if m else '','text':clean(title+' '+text)[:9500]+(' '+KEYWORDS.get(url,'') if url in KEYWORDS else ''),'cat':cat})
g=open(os.path.join(root,'kfz-glossar.html'),encoding='utf-8').read()
for m in re.finditer(r'<article class="gl-term" id="([^"]+)"([^>]*)>(.*?)</article>',g,re.S):
    id_,attrs,body=m.groups()
    am=re.search(r'data-alias="([^"]*)"',attrs); alias=am.group(1) if am else ''
    h3=re.search(r'<h3>(.*?)</h3>',body,re.S).group(1)
    sub=re.search(r'<span class="gl-sub">(.*?)</span>',h3,re.S)
    name=clean(re.sub(r'<span class="gl-sub">.*?</span>','',h3,flags=re.S)); subt=clean(sub.group(1)) if sub else ''
    title=name+(' ('+subt+')' if subt else '')
    pm=re.search(r'<p>(.*?)</p>',body,re.S); para=clean(re.sub('<[^>]+>','',pm.group(1))) if pm else ''
    first=re.split(r'(?<=[.!?])\s',para)[0]
    al=clean(alias or '')
    items.append({'url':'kfz-glossar.html#'+id_,'title':title,'desc':first,'text':clean(para+' '+al+' '+name+' '+subt),'cat':'Glossar'})

# Zusätzliche Treffer für Downloads (Formulare), die auf Ratgeberseiten liegen
EXTRA=[
 {'url':'sf-klassen-rechner.html#sf-uebertragung','title':'Formular: SF-Rabatt übertragen (PDF-Download)','desc':'Ausfüllbares Formular zur Übertragung des Schadenfreiheitsrabatts auf einen Angehörigen, eine Seite DIN A4.','text':'Formular SF-Rabatt Übertragung Schadenfreiheitsrabatt Schadensfreiheitsrabatt übertragen Download PDF herunterladen Vordruck Antrag Verzichtserklärung Versicherungsnehmer Angehörige Kind Eltern Ehepartner Vorlage ausfüllbar ausdrucken Rabattübertragung','cat':'Versicherung'},
 {'url':'sf-klassen-rechner.html#sf-uebertragung','title':'Zusatzblatt für nicht verwandte Personen (PDF-Download)','desc':'Ausfüllbares Zusatzblatt zur SF-Rabatt-Übertragung, wenn Rabattinhaber und Empfänger nicht verwandt sind.','text':'Zusatzblatt Formular Download PDF herunterladen Vorlage Nutzungsverhältnis nicht verwandt Lebensgefährte Freund Nachbar SF-Rabatt Schadenfreiheitsrabatt Schadensfreiheitsrabatt Übertragung Erläuterung Nachweise','cat':'Versicherung'},
 {'url':'artikel-auto-verkaufen.html#kaufvertrag','title':'Kfz-Kaufvertrag für Privatverkauf (PDF-Download)','desc':'Kostenlose Vorlage: Kaufvertrag über ein gebrauchtes Kraftfahrzeug, Privatverkauf unter Ausschluss der Sachmängelhaftung.','text':'Kaufvertrag Auto Vorlage Formular Download PDF herunterladen Gebrauchtwagen Privatverkauf Kfz Fahrzeug verkaufen kaufen Vertrag Muster Gewährleistungsausschluss Sachmängelhaftung Verkäufer Käufer Übergabe Checkliste Autoverkauf Kaufvertragsvorlage ausdrucken','cat':'Kauf und Verkauf'},
 {'url':'artikel-auto-anmelden.html#vollmacht-download','title':'Vollmacht für die Kfz-Zulassung (PDF-Download)','desc':'Kostenlose Vorlage: Vollmacht für die An-, Um- oder Abmeldung eines Fahrzeugs durch eine dritte Person.','text':'Vollmacht Zulassung Kfz Vorlage Formular Download PDF herunterladen Anmeldung Ummeldung Abmeldung Zulassungsstelle Bevollmächtigter Vertretung Vollmachtsvorlage Muster ausdrucken Wunschkennzeichen Außerbetriebsetzung','cat':'Zulassung'},
 {'url':'artikel-unfall-schadensfall.html#notfall-download','title':'Notfallcheckliste Unfall zum Ausdrucken (PDF-Download)','desc':'Checkliste fürs Handschuhfach: Was nach einem Unfall zu tun ist und welche Daten des Unfallgegners du notieren solltest.','text':'Notfallcheckliste Unfall Checkliste Download PDF herunterladen Vorlage Formular Handschuhfach ausdrucken Unfallbericht Unfallgegner Daten notieren Zeugen Warnweste Warndreieck Polizei Versicherung melden Unfallprotokoll Unfallstelle Pannen','cat':'Versicherung'},
]
items.extend(EXTRA)
out='const AUTOKNIGGE_SEARCH_DATA='+json.dumps(items,ensure_ascii=False)+';'
open(os.path.join(root,'search-index.js'),'w',encoding='utf-8').write(out)
print(len(items),'Einträge;',sum(1 for i in items if i['cat']=='Glossar'),'Glossar')
