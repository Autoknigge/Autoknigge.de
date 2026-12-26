import * as C from "./core.js";
import * as K from "./katalog.js";
import * as S from "./store.js";
import { MAKES, fixMake } from "./makes.js";
import { renderPdf, renderReminder, pdfFileName, nameKey } from "./pdf.js";
import * as F from "./folder.js";
import { buildXml } from "./xml.js";
import { embedFacturX } from "./embed.js";
import { SRGB_ICC_B64 } from "./icc.js";
import * as OB from "./objekte.js";
import * as ER from "./erbackup.js";
import { mergeSync } from "./sync.js";
import * as L from "./lizenz.js";

let data = S.load();
function purgeTrashAtStart() { const n = data.trash.length; data.trash = data.trash.filter(t => Date.now() - t.deletedAt < 30 * 86400000); }
purgeTrashAtStart();
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const CATALOG_BASE = "https://autoknigge.de/e-rechnung/kataloge/";
const logo = () => localStorage.getItem(S.LOGO) || "";

function toast(msg) { const t = $("#toast"); t.textContent = msg; t.style.display = "block"; clearTimeout(toast.t); toast.t = setTimeout(() => t.style.display = "none", Math.max(2600, msg.length * 70)); }
let saveTimer, folder = null, folderOk = false, folderMsg = "";
const FILE = S.TAG + "E-Rechnung-Daten.json";
let lastFolderText = "", folderConflict = false;
const hhmm = () => new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
async function folderText() { try { return await F.read(folder, FILE); } catch (e) { return ""; } }
/** Schreibt nur, wenn im Ordner nichts Fremdes (z. B. vom Handy) liegt; sonst erst abgleichen, damit nichts überschrieben wird. */
async function writeFolder() {
  if (!folder || !folderOk) return false;
  try {
    const cur = await folderText();
    if (cur && cur !== lastFolderText) { folderConflict = true; folderMsg = "⚠ Im Ordner liegen Änderungen vom Handy – bitte unter Einstellungen „Abgleichen“ tippen"; return false; }
    const txt = S.exportJson(data); await F.write(folder, FILE, txt); lastFolderText = txt; folderConflict = false;
    folderMsg = "In Ordner „" + folder.name + "“ gespeichert " + hhmm(); return true;
  } catch (e) { folderOk = false; folderMsg = "⚠ Ordner nicht beschreibbar"; return false; }
}
/** Datei im Ordner mit den Daten hier zusammenführen und das Ergebnis zurückschreiben. Liefert die Zusammenfassung. */
const syncText = r => r.st ? `Abgeglichen: ${r.st.added} neu, ${r.st.updated} aktualisiert, ${r.st.removed} gelöscht` + (r.st.conflicts ? `, ${r.st.conflicts} Konflikte (lokale Fassung behalten)` : "") : `Abgeglichen: ${r.newInv} Belege und ${r.newCust} Kunden neu, ${r.changedInv + r.changedCust} aktualisiert`;
async function syncFolder() {
  const cur = await folderText(); let r = { newInv: 0, newCust: 0, changedInv: 0, changedCust: 0 };
  if (cur) { const inc = S.importJson(cur); if (inc.sync && inc.sync.meta && Object.keys(inc.sync.meta).length) { const m = mergeSync(data, inc); data = m.data; r = { newInv: m.stats.added, newCust: m.stats.removed, changedInv: m.stats.updated, changedCust: 0, st: m.stats }; } else { const m = mergeData(data, inc); data = m.data; r = m; } }
  S.save(data); const txt = S.exportJson(data); await F.write(folder, FILE, txt); lastFolderText = txt; folderConflict = false;
  folderMsg = "Abgeglichen mit Ordner „" + folder.name + "“ um " + hhmm(); status(true); return r;
}
function status(ok) { $("#saved").textContent = !ok ? "⚠ Speichern im Browser fehlgeschlagen – bitte Sicherung herunterladen!" : folderMsg || ("Im Browser gespeichert " + new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })); }
function persist() { clearTimeout(saveTimer); saveTimer = setTimeout(async () => { const ok = S.save(data); await writeFolder(); status(ok); renderProf(); }, 300); }
async function persistNow() { clearTimeout(saveTimer); const ok = S.save(data); await writeFolder(); status(ok); }
async function initFolder() {
  if (!F.supported()) return;
  folder = await F.getHandle(); folderOk = !!folder && await F.hasPermission(folder, false);
  // Logo der App aus dem Ordner übernehmen, wenn hier noch keins hinterlegt ist
  if (folderOk && !logo()) { try { const u = await F.readDataUrl(folder, S.TAG + "E-Rechnung-Logo.jpg"); if (u && u.startsWith("data:image")) localStorage.setItem(S.LOGO, u); } catch (e) {} }
  if (folderOk) { folderMsg = "Sicherungsordner: " + folder.name; status(true); try { await syncFolder(); } catch (e) { folderMsg = "⚠ Abgleich mit dem Ordner fehlgeschlagen: " + e.message; status(true); } }
}

// ---- Bindung von Eingabefeldern an Objekte: data-b="pfad" data-t="num|bool" ----
function getp(o, path) { return path.split(".").reduce((a, k) => a == null ? a : a[k], o); }
function setp(o, path, v) { const ks = path.split("."); const last = ks.pop(); const t = ks.reduce((a, k) => a[k], o); t[last] = v; }
function wire(root, obj, onChange, noPersist) {
  root.querySelectorAll("[data-b]").forEach(el => {
    const path = el.dataset.b, type = el.dataset.t;
    const v = getp(obj, path);
    if (el.type === "checkbox") el.checked = !!v; else el.value = v ?? "";
    const h = () => {
      let val = el.type === "checkbox" ? el.checked : el.value;
      if (type === "num") val = parseFloat(String(val).replace(",", ".")) || 0;
      setp(obj, path, val); if (onChange) onChange(path); if (!noPersist) persist();
    };
    el.addEventListener(el.tagName === "SELECT" || el.type === "checkbox" ? "change" : "input", h);
    vehicleInput(el, path);
  });
}
/** Eingabehilfen: Kennzeichen/FIN/HSN/TSN groß; FIN 17 Zeichen; Erstzulassung/HU als MM/JJJJ mit automatischem „/“. */
const MONTHS = { jan: 1, feb: 2, mär: 3, mar: 3, mae: 3, apr: 4, mai: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, nov: 11, dez: 12 };
function normMonthYear(raw, kind) {
  const t = String(raw || "").trim().toLowerCase(); if (!t) return "";
  let mo, yr, m;
  if ((m = /^([a-zäöü]+)\.?[\s/.\-]*(\d{2}|\d{4})$/.exec(t))) { mo = MONTHS[m[1].slice(0, 3)]; yr = m[2]; }
  else if ((m = /^(\d{1,2})[\s/.\-]*(\d{2}|\d{4})$/.exec(t))) { mo = +m[1]; yr = m[2]; }
  if (!mo || mo < 1 || mo > 12) return null;
  const now = new Date(), cy = now.getFullYear(), cm = now.getMonth() + 1; let y = +yr;
  if (yr.length === 2) y = kind === "ez" ? (2000 + y > cy ? 1900 + y : 2000 + y) : 2000 + y;
  if (kind === "ez" && (y < 1900 || y > cy || (y === cy && mo > cm))) return null;
  if (kind === "hu" && (y < 2000 || y > cy + 10)) return null;
  return String(mo).padStart(2, "0") + "/" + y;
}
function vehicleInput(el, path) {
  const k = path.split(".").pop(); if (el.tagName !== "INPUT") return;
  const setVal = v => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); };
  if (k === "vehMake" || k === "make") {
    if (!document.getElementById("makes")) { const dl = document.createElement("datalist"); dl.id = "makes"; dl.innerHTML = MAKES.map(m => `<option value="${m}">`).join(""); document.body.appendChild(dl); }
    el.setAttribute("list", "makes"); el.setAttribute("autocomplete", "off");
    el.addEventListener("change", () => { const n = fixMake(el.value); if (n !== el.value) setVal(n); });
  }
  if (["plate", "fin", "hsn", "tsn"].includes(k)) el.addEventListener("input", () => { let v = el.value.toUpperCase(); if (k === "fin") v = v.replace(/[^A-Z0-9]/g, ""); if (v !== el.value) { const p = el.selectionStart; el.value = v; try { el.setSelectionRange(p, p); } catch (e) {} } });
  if (k === "fin") el.addEventListener("change", () => { const t = el.value; el.setCustomValidity(""); if (!t) return; if (t.length !== 17) alert(`Eine FIN hat 17 Zeichen, hier sind es ${t.length}. Bitte prüfen.`); else if (/[IOQ]/.test(t)) alert("In einer FIN gibt es kein I, O und Q. Bitte prüfen."); });
  if (k === "vehEz" || k === "ez" || k === "huDate" || k === "hu") {
    const kind = k === "vehEz" || k === "ez" ? "ez" : "hu";
    el.addEventListener("input", ev => { if (ev.inputType && ev.inputType.startsWith("delete")) return; if (/^\d{2}$/.test(el.value) && +el.value >= 1 && +el.value <= 12) { el.value += "/"; } });
    el.addEventListener("change", () => { const n = normMonthYear(el.value, kind); if (n === null) alert(kind === "ez" ? "Bitte Monat/Jahr der Erstzulassung eintragen, z. B. 03/2012 (nicht in der Zukunft)." : "Bitte Monat/Jahr der nächsten HU eintragen, z. B. 07/2026."); else if (n !== el.value) setVal(n); });
  }
}
const inp = (path, label, o = {}) => `<div><label>${esc(label)}</label><input data-b="${path}" ${o.t ? `data-t="${o.t}"` : ""} ${o.type ? `type="${o.type}"` : ""} ${o.ph ? `placeholder="${esc(o.ph)}"` : ""} ${o.step ? `step="${o.step}"` : ""} ${o.inputmode ? `inputmode="${o.inputmode}"` : ""}></div>`;
const sel = (path, label, opts, o = {}) => `<div><label>${esc(label)}</label><select data-b="${path}" ${o.t ? `data-t="${o.t}"` : ""}>${opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("")}</select></div>`;
const chk = (path, label) => `<label class="chk"><input type="checkbox" data-b="${path}">${esc(label)}</label>`;
const partyForm = (p, kind) => `<div class="grid">
 ${inp(p + ".name", kind === "company" ? "Firmenname / Name" : "Name / Firma")}${inp(p + ".contact", "Ansprechpartner / Inhaber")}
 ${inp(p + ".street", "Straße und Nr.")}${inp(p + ".zip", "PLZ", { inputmode: "numeric" })}${inp(p + ".city", "Ort")}${inp(p + ".country", "Land (Kürzel, z. B. DE)")}
 ${inp(p + ".phone", "Telefon Festnetz")}${inp(p + ".mobile", "Telefon Mobil")}${inp(p + ".email", "E-Mail", { type: "email" })}
 ${kind === "company" ? `${inp(p + ".vatId", "USt-IdNr.")}${inp(p + ".taxNo", "Steuernummer")}${inp(p + ".iban", "IBAN")}${inp(p + ".bic", "BIC")}${inp(p + ".bank", "Bank")}${inp(p + ".payLink", "PayPal-Link (z. B. paypal.me/DeinName)", { ph: "paypal.me/DeinName" })}`
 : `${inp(p + ".vatId", "USt-IdNr. (falls vorhanden)")}${inp(p + ".leitweg", "Leitweg-ID / Käuferreferenz (Behörden)")}${sel(p + ".kind", "Kundenart", [["", "nicht festgelegt"], ["business", "Unternehmer (mit Vorsteuerabzug)"], ["business_nodeduct", "Unternehmer ohne Vorsteuerabzug (z. B. Kleinunternehmer)"], ["consumer", "Privatperson"]])}${inp(p + ".discountPct", "Rabatt auf die Gesamtsumme in % (leer = keiner)", { t: "num", inputmode: "decimal" })}${inp(p + ".hourlyRate", "Stundensatz netto in € (leer = Katalogpreis)", { t: "num", inputmode: "decimal" })}`}
</div>`;

// ---- Navigation ----
const NAV = [["start", "Start"], ["belege", "Belege"], ["mahnwesen", "Mahnwesen"], ["auswertung", "Auswertung"], ["eingang", "Eingang"], ["kunden", "Kunden"], ["katalog", "Katalog"], ["einstellungen", "Einstellungen"]];
function renderNav(cur) { $("#nav").innerHTML = NAV.map(([k, l]) => `<a href="#${k}" class="${cur === k ? "on" : ""}">${l}</a>`).join(""); }
function route() {
  const [view, arg] = (location.hash.slice(1) || "start").split("/");
  renderNav(view.replace(/^(beleg)$/, "belege").replace(/^kunde$/, "kunden").replace(/^eingangsbeleg$/, "eingang"));
  const v = { start: viewStart, mahnwesen: viewMahn, auswertung: viewAuswertung, eingang: viewEingang, eingangsbeleg: viewEingangsbeleg, beleg: viewBeleg, belege: viewBelege, beleg: viewBeleg, kunden: viewKunden, kunde: viewKunde, katalog: viewKatalog, einstellungen: viewSettings }[view] || viewStart;
  window.scrollTo(0, 0); v(arg);
}
window.addEventListener("hashchange", route);
const go = h => { location.hash = h; };
const app = () => $("#app");

// ---- Hilfsfunktionen für Belege ----
const typeLabel = i => C.docName(i);
const statusOf = i => {
  if (i.offer) return i.convertedTo ? ["erledigt", "ok"] : ["Angebot", ""];
  if (i.receipt) return ["bezahlt", "ok"];
  if (i.credit) return ["Gutschrift", ""];
  const st = C.payState(i);
  if (st === 2) return ["bezahlt", "ok"];
  if (i.dueDate && C.daysBetween(i.dueDate, C.today()) > 0) return [st === 1 ? "teilweise · überfällig" : "überfällig", "bad"];
  return [st === 1 ? "teilweise bezahlt" : "offen", "warn"];
};
function makeInvoice(kind) {
  const d = C.today();
  const inv = Object.assign(C.newInvoice(), {
    offer: kind === "offer", credit: kind === "credit", receipt: kind === "receipt",
    number: C.nextNumber(data, { credit: kind === "credit", offer: kind === "offer", receipt: kind === "receipt" }),
    date: d, serviceDate: d, dueDate: C.plusDays(d, kind === "offer" ? 30 : data.payDays),
    seller: structuredClone(data.company), kleinunternehmer: data.kleinunternehmer,
    payMethod: kind === "receipt" ? "cash" : data.payMethod,
    skontoPct: kind === "credit" ? 0 : data.skontoPct, skontoDays: kind === "credit" || data.skontoPct <= 0 ? 0 : data.skontoDays,
    positions: [C.newPosition(data.defaultVat)], sign: kind === "offer" && !!data.signature
  });
  if (kind === "receipt") inv.cashSale = true;
  return inv;
}

// ---- Vollversion (Zugangscode) ----
function belegOk() {
  if (L.isPro()) return true;
  const month = C.today().slice(0, 7), n = data.invoices.filter(i => i.date.startsWith(month)).length;
  if (n < L.FREE_PER_MONTH) return true;
  paywall(`In der kostenlosen Version sind ${L.FREE_PER_MONTH} Belege pro Monat möglich (diesen Monat: ${n}).`);
  return false;
}
function paywall(msg) {
  const ov = document.createElement("div"); ov.style.cssText = "position:fixed;inset:0;background:#000a;z-index:40;display:flex;align-items:center;justify-content:center;padding:14px;overflow:auto";
  ov.innerHTML = `<div class="card" style="max-width:480px;width:100%;margin:auto"><h2 style="margin-top:0">Vollversion</h2><p>${esc(msg)}</p>
   <p class="dim">Die Vollversion enthält beliebig viele Belege, bis zu 3 Unternehmen sowie Zahlungserinnerungen und Mahnungen. Du bekommst sie in der Android-App „E-Rechnung für Selbstständige“ (Jahresabo oder Einmalkauf) und erhältst dort den Zugangscode für diese Web-Version.</p>
   <p><a href="${L.PLAY_URL}" target="_blank" rel="noopener">App bei Google Play ansehen</a></p>
   <label>Zugangscode</label><input id="pwc" placeholder="ER1-…" autocomplete="off"><p id="pwm" class="dim" style="min-height:1.2em"></p>
   <div class="row"><button class="primary" id="pwok">Freischalten</button><button id="pwx">Schließen</button></div></div>`;
  document.body.appendChild(ov);
  ov.querySelector("#pwx").onclick = () => ov.remove();
  ov.querySelector("#pwok").onclick = async () => {
    const r = await L.activate(ov.querySelector("#pwc").value);
    if (!r.ok) { ov.querySelector("#pwm").textContent = r.why; return; }
    ov.remove(); toast("Vollversion freigeschaltet"); route();
  };
}
function lizenzCard() {
  if (!L.gated()) return "";
  const h = L.holder();
  return `<div class="card"><h3 style="margin-top:0">Vollversion</h3>${h
    ? `<p>✓ Freigeschaltet${h.label ? " für " + esc(h.label) : ""}${h.until ? ", gültig bis " + h.until.split("-").reverse().join(".") : ""}.</p><button class="small danger" id="lzx">Code entfernen</button>`
    : `<p class="dim">Kostenlose Version: ${L.FREE_PER_MONTH} Belege pro Monat, ein Unternehmen, keine Mahnungen. Die Vollversion kaufst du in der Android-App und bekommst dort den Zugangscode für diese Web-Version.</p><button class="primary" id="lzin">Zugangscode eingeben</button>`}<p class="dim" style="margin-bottom:0"><a href="https://autoknigge.de/e-rechnung/web-anleitung.html" target="_blank" rel="noopener">Anleitung: Browser, Zugangscode und Abgleich mit dem Handy (Syncthing)</a></p></div>`;
}
function bindLizenz() {
  const a = $("#lzin"); if (a) a.onclick = () => paywall("Gib deinen Zugangscode ein.");
  const x = $("#lzx"); if (x) x.onclick = () => { if (confirm("Zugangscode von diesem Browser entfernen? Du kannst ihn später erneut eingeben.")) { L.remove(); route(); } };
}

// ---- Start ----
function viewStart() {
  const inv = data.invoices.filter(i => !i.offer && !i.receipt);
  const open = inv.filter(i => !i.credit && C.payState(i) < 2);
  const over = open.filter(i => i.dueDate && C.daysBetween(i.dueDate, C.today()) > 0);
  const year = C.today().slice(0, 4);
  const rev = inv.filter(i => i.date.startsWith(year)).reduce((a, i) => a + (i.credit ? -1 : 1) * C.totals(i).net, 0);
  const openSum = open.reduce((a, i) => a + C.openAmount(i), 0), overSum = over.reduce((a, i) => a + C.openAmount(i), 0);
  const last = S.lastSave();
  const recent = [...data.invoices].sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number)).slice(0, 6);
  app().innerHTML = `
  ${!data.company.name ? `<div class="notice">Willkommen! Trage zuerst unter <a href="#einstellungen" style="color:#e8d9a8">Einstellungen</a> deine Firmendaten ein. Hast du schon die Android-App, kannst du dort auch deine Sicherungsdatei (E-Rechnung-Daten.json) einlesen.</div>` : ""}
  ${folderBanner()}
  <div class="notice">Deine Daten liegen nur in diesem Browser auf diesem Gerät. Lade regelmäßig unter „Einstellungen“ eine Sicherung herunter${last ? ` (zuletzt gespeichert im Browser: ${new Date(last).toLocaleString("de-DE")})` : ""}.</div>
  ${(() => { const n = data.invoices.filter(i => C.reminderDue(i, C.today())).length; return n ? `<div class="notice"><b>${n} Rechnung(en)</b> sind überfällig und können gemahnt werden. <a href="#mahnwesen" style="color:#e8d9a8">Zum Mahnwesen</a></div>` : ""; })()}
  <div class="row"><button id="nR">＋ Neue Rechnung</button><button class="sec" id="nA">＋ Neues Angebot</button><button class="sec" id="nQ">＋ Quittung</button></div>
  <div class="stats" style="margin:14px 0">
   <div class="stat"><span class="dim">Umsatz ${year} (netto)</span><b>${C.money(rev)} €</b></div>
   <div class="stat"><span class="dim">Offene Forderungen</span><b>${C.money(openSum)} €</b></div>
   <div class="stat"><span class="dim">Davon überfällig</span><b class="${over.length ? "bad" : ""}">${C.money(overSum)} €</b><span class="dim">${over.length} Beleg(e)</span></div>
   <div class="stat"><span class="dim">Katalog</span><b style="font-size:16px">${data.catalogName ? esc(data.catalogName) : "keiner"}</b><span class="dim">${data.catalog.length} Positionen</span></div>
  </div>
  <h2>Zuletzt bearbeitet</h2>${belegTable(recent) || `<p class="dim">Noch keine Belege.</p>`}`;
  $("#nR").onclick = () => newBeleg("invoice"); $("#nA").onclick = () => newBeleg("offer"); $("#nQ").onclick = () => newBeleg("receipt");
  bindRows(); bindFolderPerm();
}
function folderBanner() {
  if (folder && folderOk) return `<div class="notice" style="border-color:#2f5a3c;background:#14241a;color:#bfe3c9">✓ Automatische Sicherung in deinen Ordner „${esc(folder.name)}“ ist aktiv.</div>`;
  if (folder) return `<div class="notice">Der Sicherungsordner „${esc(folder.name)}“ braucht nach dem Neustart des Browsers deine Erlaubnis. <button class="small" id="fperm">Zugriff erlauben</button></div>`;
  if (F.supported()) return `<div class="notice">Tipp: Wähle unter <a href="#einstellungen" style="color:#e8d9a8">Einstellungen</a> einen Sicherungsordner. Dann speichert die Seite deine Daten bei jeder Änderung selbst dorthin.</div>`;
  const dl = +localStorage.getItem("erechnung-web-lastdl") || 0, days = dl ? Math.floor((Date.now() - dl) / 86400000) : null;
  return `<div class="notice">Dein Browser kann nicht selbst in einen Ordner speichern. Lege dir deshalb einen Ordner an, der <b>außerhalb des Browsers</b> liegt (z. B. „Dokumente/E-Rechnung“), und lade dort regelmäßig die Sicherung ab (Einstellungen → Sicherung herunterladen). ${days === null ? "Du hast noch keine Sicherung heruntergeladen." : days > 7 ? `<b>Die letzte Sicherung ist ${days} Tage alt.</b>` : `Letzte Sicherung: vor ${days} Tag(en).`}</div>`;
}
function bindFolderPerm() { const b = $("#fperm"); if (b) b.onclick = async () => { folderOk = await F.hasPermission(folder, true); if (folderOk) { await writeFolder(); status(true); toast("Sicherungsordner aktiv"); route(); } }; }
function belegTable(list) {
  if (!list.length) return "";
  return `<div class="card" style="padding:4px 12px"><table><thead><tr><th>Nr.</th><th>Art</th><th>Datum</th><th>Kunde</th><th class="r">Betrag</th><th>Status</th></tr></thead><tbody>${list.map(i => { const [s, c] = statusOf(i);
    return `<tr class="click" data-go="beleg/${i.id}"><td>${esc(i.number)}</td><td>${typeLabel(i)}</td><td>${C.fmtDate(i.date)}</td><td>${esc(i.receipt ? "Barverkauf" : i.buyer.name)}</td><td class="r">${C.money(C.totals(i).gross)} €</td><td><span class="pill ${c}">${s}</span></td></tr>`; }).join("")}</tbody></table></div>`;
}
function bindRows() { document.querySelectorAll("[data-go]").forEach(r => r.onclick = () => go(r.dataset.go)); }
let draft = null; // Beleg im Editor (Kopie)
function newBeleg(kind) { if (!belegOk()) return; draft = makeInvoice(kind); draft._new = true; go("beleg/neu"); }

// ---- Belegliste ----
let bq = "", bf = "all";
function viewBelege() {
  app().innerHTML = `<h2>Belege</h2><div class="row"><input id="q" placeholder="Suchen: Nummer, Kunde, Position …" style="max-width:340px" value="${esc(bq)}">
   <select id="f" style="max-width:200px">${[["all", "Alle"], ["invoice", "Rechnungen"], ["offer", "Angebote"], ["credit", "Gutschriften"], ["receipt", "Quittungen"], ["open", "Offene Rechnungen"], ["over", "Überfällige"]].map(([v, l]) => `<option value="${v}" ${bf === v ? "selected" : ""}>${l}</option>`).join("")}</select>
   <span class="sp"></span><button id="nR">＋ Rechnung</button><button class="sec" id="nA">＋ Angebot</button><button class="sec" id="nQ">＋ Quittung</button></div><div id="list"></div>`;
  const draw = () => {
    const q = bq.toLowerCase();
    const l = data.invoices.filter(i => {
      if (bf === "invoice" && (i.offer || i.credit || i.receipt)) return false; if (bf === "offer" && !i.offer) return false; if (bf === "credit" && !i.credit) return false; if (bf === "receipt" && !i.receipt) return false;
      if (bf === "open" && (i.offer || i.receipt || i.credit || C.payState(i) === 2)) return false;
      if (bf === "over" && !(!i.offer && !i.receipt && !i.credit && C.payState(i) < 2 && i.dueDate && C.daysBetween(i.dueDate, C.today()) > 0)) return false;
      if (!q) return true;
      return [i.number, i.buyer.name, i.buyer.city, i.plate, i.note, i.positions.map(p => p.desc).join(" ")].join(" ").toLowerCase().includes(q);
    }).sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
    $("#list").innerHTML = belegTable(l) || `<p class="dim">Nichts gefunden.</p>`; bindRows();
  };
  $("#q").oninput = e => { bq = e.target.value; draw(); }; $("#f").onchange = e => { bf = e.target.value; draw(); };
  $("#nR").onclick = () => newBeleg("invoice"); $("#nA").onclick = () => newBeleg("offer"); $("#nQ").onclick = () => newBeleg("receipt"); draw();
}

// ---- Beleg-Editor ----
function viewBeleg(id) {
  let inv;
  if (id === "neu" && draft) inv = draft;
  else { const f = data.invoices.find(i => i.id === id); if (!f) return go("belege"); if (!draft || draft.id !== id) draft = structuredClone(f); inv = draft; }
  const isNew = !!inv._new, kind = inv.receipt ? "Quittung" : inv.offer ? "Angebot" : inv.credit ? "Gutschrift" : "Rechnung";
  const cust = data.customers.map(c => [c.name + (c.city ? " · " + c.city : ""), c]).sort((a, b) => a[0].localeCompare(b[0], "de"));
  app().innerHTML = `
  <div class="row"><h2 style="margin:0">${isNew ? "Neue" : ""} ${kind} ${esc(inv.number)}</h2><span class="sp"></span><a href="#belege" class="dim">← zurück</a></div>
  <div id="probs"></div>
  <div class="card"><div class="grid">
    ${inp("number", kind + "snummer")}${inp("date", "Datum", { type: "date" })}${inv.offer ? "" : inp("serviceDate", "Leistungsdatum", { type: "date" })}
    ${inv.credit || inv.receipt ? "" : inp("dueDate", inv.offer ? "Gültig bis" : "Zahlbar bis", { type: "date" })}
    ${inv.credit ? inp("refNumber", "Zur Rechnung Nr.") : ""}${inv.receipt || inv.offer ? "" : inp("buyerRef", "Ihre Referenz (optional)")}${inv.receipt ? "" : inp("orderRef", "Bestellnummer (optional)")}
  </div></div>
  ${inv.receipt ? "" : `<div class="card" id="buyercard"><h3 style="margin-top:0">Kunde</h3>
    <div class="row"><select id="cpick" style="max-width:360px"><option value="">– Kunde aus der Liste wählen –</option>${cust.map(([l, c]) => `<option value="${c.name ? esc(data.customers.indexOf(c)) : ""}">${esc(l)}</option>`).join("")}</select>
    <label class="chk" style="margin:0"><input type="checkbox" id="savecust">Als neuen Kunden speichern</label></div>${partyForm("buyer", "buyer")}</div>`}
  <div id="bezug"></div>
  <div class="card"><h3 style="margin-top:0">Positionen</h3><div id="pos"></div>
    <div class="row"><div style="flex:1;min-width:240px;position:relative"><input id="cs" placeholder="Aus dem Katalog suchen und hinzufügen …" autocomplete="off"><div id="sg" class="sugg" style="display:none;position:absolute;left:0;right:0;z-index:4"></div></div>
    <button class="sec" id="addp">＋ Freie Position</button><button class="sec" id="savepk" title="Positionen dieses Belegs als wiederverwendbares Paket speichern">📦 Als Paket speichern</button></div></div>
  <div class="grid"><div class="card"><div class="grid">
    ${inp("discountPct", "Rabatt auf alles (%)", { t: "num", inputmode: "decimal" })}${inv.credit || inv.receipt ? "" : `<div><label>Zahlarten</label><button type="button" class="zbtn" id="zbtn"></button></div>`}
    ${inv.credit || inv.offer || inv.receipt ? "" : inp("skontoPct", "Skonto (%)", { t: "num", inputmode: "decimal" })}${inv.credit || inv.offer || inv.receipt ? "" : inp("skontoDays", "Skonto: Tage", { t: "num", inputmode: "numeric" })}
    </div>${chk("kleinunternehmer", "Kleinunternehmer (§ 19 UStG, keine Umsatzsteuer)")}${data.signature ? chk("sign", "Meine Unterschrift aufs Dokument") : ""}
    <label style="margin-top:8px">Hinweis / Bemerkung (steht auf dem Dokument)</label><textarea data-b="note"></textarea></div>
  <div class="card"><div class="tot" id="tot"></div></div></div>
  ${inv.offer || inv.receipt || isNew ? "" : `<div class="card"><h3 style="margin-top:0">Zahlungen</h3><div id="pay"></div></div>`}
  <div class="row"><button id="sv">Speichern</button><button class="sec" id="pdf">PDF herunterladen</button>
   ${inv.offer || inv.receipt ? "" : `<button class="sec" id="xr">XRechnung (XML)</button><button class="sec" id="zf">ZUGFeRD-PDF</button>`}
   ${!isNew && !inv.offer && !inv.credit && !inv.receipt ? `<button class="sec" id="gs">Gutschrift dazu</button>` : ""}
   ${!isNew && C.isOverdue(inv, C.today()) ? `<button class="sec" id="mh">${C.reminderName(C.nextReminderLevel(inv))} erstellen</button>` : ""}
   ${!isNew && inv.offer && !inv.convertedTo ? `<button class="sec" id="toR">In Rechnung umwandeln</button>` : ""}
   <span class="sp"></span>${!isNew ? `<button class="danger" id="del">Löschen</button>` : ""}</div>`;
  const redraw = () => { $("#tot").innerHTML = totalsHtml(inv); $("#probs").innerHTML = C.problems(inv).length ? `<div class="notice"><b>Noch fehlt:</b><ul class="pr" style="color:#e8d9a8">${C.problems(inv).map(p => `<li>${esc(p)}</li>`).join("")}</ul></div>` : ""; };
  wire(app(), inv, redraw); drawPositions(inv, redraw); redraw(); drawBezug(inv, redraw);
  attachLetterScan($("#buyercard"), inv.buyer, () => viewBeleg(isNew ? "neu" : id), ["iban", "bic", "bank", "taxNo"]);
  if (!inv.offer && !inv.receipt && !isNew) drawPayments(inv, redraw);
  const cp = $("#cpick"); if (cp) cp.onchange = () => { if (cp.value === "") return; inv.buyer = structuredClone(data.customers[+cp.value]); if (!(+inv.discountPct > 0) && +inv.buyer.discountPct > 0) inv.discountPct = +inv.buyer.discountPct; viewBeleg(isNew ? "neu" : id); };
  // Katalogsuche
  const cs = $("#cs"), sg = $("#sg");
  cs.oninput = () => {
    const q = cs.value.trim().toLowerCase(); if (!q) { sg.style.display = "none"; return; }
    const words = q.split(/\s+/); const hits = data.catalog.filter(c => words.every(w => (c.text + " " + c.kat + " " + c.nr).toLowerCase().includes(w))).slice(0, 40);
    const pk = data.pakete.filter(k => words.every(w => (k.name + " " + k.nr + " " + k.pos.map(x => x.desc).join(" ")).toLowerCase().includes(w))).slice(0, 10);
    sg.innerHTML = pk.map(k => `<div data-p="${esc(k.id)}"><b>📦 ${esc(k.name)}</b><br><span class="dim" style="font-size:12px">Paket ${esc(k.nr)} · ${k.pos.length} Positionen · ${C.money(C.paketSum(k))} € netto${k.zus ? " · zusammengefasst" : ""}</span></div>`).join("") + hits.map((c, i) => `<div data-i="${data.catalog.indexOf(c)}"><b>${esc(c.text)}</b><br><span class="dim" style="font-size:12px">${esc(c.kat)} · ${C.unitName(c.einheit)} · ${C.money(c.preis)} € · ${c.ust} %</span></div>`).join("") || (pk.length ? "" : `<div class="dim">Nichts gefunden${data.catalog.length ? "" : " – lade zuerst einen Katalog"}</div>`);
    sg.style.display = "block";
    sg.querySelectorAll("[data-p]").forEach(d => d.onclick = () => { const k = data.pakete.find(o => o.id === d.dataset.p); if (!k) return; addPaket(inv, k); cs.value = ""; sg.style.display = "none"; drawPositions(inv, redraw); redraw(); persist(); });
    sg.querySelectorAll("[data-i]").forEach(d => d.onclick = () => { const c = data.catalog[+d.dataset.i]; const first = inv.positions.length === 1 && !inv.positions[0].desc && !inv.positions[0].price;
      const hr = +inv.buyer.hourlyRate > 0 && c.einheit === "HUR" ? +inv.buyer.hourlyRate : c.preis; const np = { desc: c.text, qty: 1, unit: c.einheit, price: hr, vat: c.ust }; if (first) inv.positions = [np]; else inv.positions.push(np);
      cs.value = ""; sg.style.display = "none"; drawPositions(inv, redraw); redraw(); persist(); });
  };
  $("#savepk").onclick = () => { const pos = inv.positions.filter(x => String(x.desc).trim()); if (!pos.length) { toast("Erst Positionen mit Beschreibung eintragen."); return; } paketDialog({ pos: structuredClone(pos) }, null); };
  $("#addp").onclick = () => { inv.positions.push(C.newPosition(data.defaultVat)); drawPositions(inv, redraw); redraw(); };
  const drawAlt = () => {
    const b = $("#zbtn"); if (!b) return;
    inv.payAlt = (inv.payAlt || []).filter(c => c !== inv.payMethod);
    b.innerHTML = `<span>${[inv.payMethod, ...inv.payAlt].map(c => `${PAY_ICON[c] || "•"} ${esc(C.payMethodName(c))}`).join(" · ")}</span><span class="dim">ändern ▾</span>`;
  };
  if ($("#zbtn")) $("#zbtn").onclick = async () => {
    const single = inv.offer; let main = inv.payMethod; const sel = new Set([main, ...(inv.payAlt || [])]);
    const draw = box => {
      box.innerHTML = C.PAY_METHODS.map(([c, n]) => `<div class="zrow ${sel.has(c) ? "on" : ""}" data-c="${c}"><span class="zic">${PAY_ICON[c] || "•"}</span><span class="znm">${esc(n)}</span>${sel.has(c) ? (c === main ? `<span class="chip gold">★ Haupt</span>` : `<span class="chip" data-h="${c}">als Haupt</span>`) : ""}<span class="zck">${sel.has(c) ? "✓" : ""}</span></div>`).join("")
        + `<p class="dim" style="font-size:12px;margin:10px 2px 0">★ Haupt bestimmt Fälligkeit, GiroCode und E-Rechnung. Alle angehakten Zahlarten stehen auf der Rechnung.</p>`;
      box.querySelectorAll(".zrow").forEach(r => r.onclick = e => {
        const c = r.dataset.c;
        if (e.target.dataset.h) { main = e.target.dataset.h; draw(box); return; }
        if (single) { sel.clear(); sel.add(c); main = c; } else if (sel.has(c)) { if (sel.size > 1) sel.delete(c); } else sel.add(c);
        if (!sel.has(main)) main = [...sel][0];
        draw(box);
      });
    };
    const w = await choiceDialog("Zahlarten", `<div id="zbox"></div>`, [{ label: "Übernehmen", cls: "", val: "ok" }, { label: "Abbrechen", val: null }], box => draw(box.querySelector("#zbox")));
    if (w === "ok") { inv.payMethod = main; inv.payAlt = [...sel].filter(c => c !== main); drawAlt(); redraw(); persist(); }
  };
  drawAlt();
  $("#sv").onclick = () => saveBeleg(inv, isNew);
  $("#pdf").onclick = () => { try { const d = renderPdf(inv, { logo: logo(), signature: inv.sign && data.signature ? "data:image/png;base64," + data.signature : "" }); d.save(pdfFileName(inv)); } catch (e) { toast("PDF-Fehler: " + e.message); } };
  const safe = x => String(x).replace(/[^A-Za-z0-9_.-]/g, "_");
  const markExported = () => { if (!isNew) { const k = data.invoices.findIndex(i => i.id === inv.id); if (k >= 0 && !data.invoices[k].exported) { data.invoices[k].exported = true; inv.exported = true; persist(); } } };
  const pre = () => { const pr = C.problems(inv); if (pr.length) { toast("Erst fehlende Angaben ergänzen (siehe oben)."); window.scrollTo(0, 0); return false; } return true; };
  const xr = $("#xr"); if (xr) xr.onclick = () => { if (!pre()) return; S.download(`${safe(inv.number)}_xrechnung.xml`, "application/xml", buildXml(inv, "xrechnung")); markExported(); toast("XRechnung erzeugt"); };
  const zf = $("#zf"); if (zf) zf.onclick = async () => {
    if (!pre()) return;
    try {
      const pdf = new Uint8Array(renderPdf(inv, { logo: logo(), signature: inv.sign && data.signature ? "data:image/png;base64," + data.signature : "" }).output("arraybuffer"));
      const icc = Uint8Array.from(atob(SRGB_ICC_B64), c => c.charCodeAt(0));
      const out = await embedFacturX(pdf, buildXml(inv, "zugferd"), icc, C.docName(inv) + " " + inv.number);
      if (!out) return toast("Das ZUGFeRD-PDF konnte nicht erzeugt werden. Bitte XRechnung (XML) nutzen.");
      S.download(`${safe(inv.number)}${nameKey(inv.buyer.name) ? "_" + nameKey(inv.buyer.name) : ""}_zugferd.pdf`, "application/pdf", new Blob([out], { type: "application/pdf" })); markExported(); toast("ZUGFeRD-PDF erzeugt");
    } catch (e) { toast("Fehler: " + e.message); }
  };
  const mh = $("#mh"); if (mh) mh.onclick = () => reminderDialog(inv);
  const del = $("#del"); if (del) del.onclick = () => { if (confirm("Diesen Beleg wirklich löschen?")) { toTrash("invoice", `${inv.number || "Entwurf"} · ${inv.buyer.name || ""}`, inv); data.invoices = data.invoices.filter(i => i.id !== inv.id); data.freeNumbers.push(inv.number); draft = null; persistNow(); go("belege"); } };
  const gs = $("#gs"); if (gs) gs.onclick = () => { if (!belegOk()) return; const g = makeInvoice("credit"); g.buyer = structuredClone(inv.buyer); g.refNumber = inv.number; g.positions = structuredClone(inv.positions); g.kleinunternehmer = inv.kleinunternehmer; for (const k of ["orderRef", "buyerRef", "plate", "fin", "vehMake", "vehEz", "huDate", "hsn", "tsn", "propertyAddr", "payMethod"]) g[k] = inv[k]; g.objs = structuredClone(inv.objs || []); g.discountPct = inv.discountPct; g._new = true; draft = g; go("beleg/neu"); route(); };
  const toR = $("#toR"); if (toR) toR.onclick = () => { if (!belegOk()) return; saveBeleg(inv, false, true); const r = makeInvoice("invoice"); r.buyer = structuredClone(inv.buyer); r.positions = structuredClone(inv.positions); r.offerRef = inv.number; r.discountPct = inv.discountPct; r.note = inv.note; r.kleinunternehmer = inv.kleinunternehmer; r._new = true; draft = r; go("beleg/neu"); route(); };
}
function saveBeleg(inv, isNew, quiet) {
  const copy = structuredClone(inv); delete copy._new;
  if (isNew) {
    if (data.invoices.some(i => i.number === copy.number && i.credit === copy.credit && i.offer === copy.offer && i.receipt === copy.receipt)) { toast("Diese Nummer gibt es schon."); return false; }
    data.invoices.push(copy); data.freeNumbers = data.freeNumbers.filter(n => n !== copy.number);
    const sc = $("#savecust"); if (sc && sc.checked && copy.buyer.name && !data.customers.some(c => c.name === copy.buyer.name && c.street === copy.buyer.street)) data.customers.push(structuredClone(copy.buyer));
  } else { const k = data.invoices.findIndex(i => i.id === copy.id); if (k >= 0) data.invoices[k] = copy; }
  if (copy.receipt && !copy.payments.length) { copy.payments = [{ date: copy.date, amount: C.totals(copy).gross, discount: 0 }]; copy.paid = true; }
  persistNow(); draft = null; if (!quiet) { toast("Gespeichert"); go("belege"); } return true;
}
function totalsHtml(inv) {
  const t = C.totals(inv); let h = "";
  if (t.allowance > 0) h += `<div><span>Zwischensumme</span><span>${C.money(t.lineSum)} €</span></div><div><span>Rabatt ${inv.discountPct} %</span><span>− ${C.money(t.allowance)} €</span></div>`;
  if (inv.kleinunternehmer) return h + `<div class="g"><span>Gesamt</span><span>${C.money(t.gross)} €</span></div>`;
  h += `<div><span>Netto</span><span>${C.money(t.net)} €</span></div>`;
  for (const x of t.taxes) if (x.rate > 0 || t.taxes.length > 1) h += `<div><span>USt ${x.rate} %</span><span>${C.money(x.tax)} €</span></div>`;
  return h + `<div class="g"><span>Brutto</span><span>${C.money(t.gross)} €</span></div>`;
}
function drawPositions(inv, redraw) {
  const box = $("#pos");
  box.innerHTML = `<table class="pos"><thead><tr><th style="width:38%">Beschreibung</th><th>Menge</th><th>Einheit</th><th>Preis netto</th><th>USt %</th><th class="r">Summe</th><th></th></tr></thead><tbody>${inv.positions.map((p, i) => `<tr>
   <td class="poscell"><textarea data-b="positions.${i}.desc" style="min-height:44px"></textarea></td>
   <td class="poscell"><input data-b="positions.${i}.qty" data-t="num" inputmode="decimal" style="width:80px"></td>
   <td class="poscell"><select data-b="positions.${i}.unit">${C.UNITS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></td>
   <td class="poscell"><input data-b="positions.${i}.price" data-t="num" inputmode="decimal" style="width:100px"></td>
   <td class="poscell"><input data-b="positions.${i}.vat" data-t="num" inputmode="decimal" style="width:64px" ${inv.kleinunternehmer ? "disabled" : ""}></td>
   <td class="r" id="lt${i}">${C.money(C.lineTotal(p))}</td><td><button class="danger small" data-rm="${i}">✕</button></td></tr>`).join("")}</tbody></table>`;
  wire(box, inv, () => { inv.positions.forEach((p, i) => { const e = $("#lt" + i); if (e) e.textContent = C.money(C.lineTotal(p)); }); redraw(); });
  box.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { inv.positions.splice(+b.dataset.rm, 1); if (!inv.positions.length) inv.positions.push(C.newPosition(data.defaultVat)); drawPositions(inv, redraw); redraw(); });
}
function drawPayments(inv, redraw) {
  const box = $("#pay"), t = C.totals(inv).gross, open = C.openAmount(inv);
  box.innerHTML = `<p>Rechnungsbetrag <b>${C.money(t)} €</b> · bezahlt <b>${C.money(C.paidSum(inv))} €</b> · offen <b class="${open > 0 ? "warn" : "ok"}">${C.money(open)} €</b></p>
   ${inv.payments.map((p, i) => `<div class="row" style="margin:3px 0">${C.fmtDate(p.date)} · ${C.money(p.amount)} €${p.discount ? ` (+ Skonto ${C.money(p.discount)} €)` : ""} <button class="danger small" data-pd="${i}">✕</button></div>`).join("")}
   <div class="row"><input type="date" id="pdt" value="${C.today()}" style="max-width:170px"><input id="pam" inputmode="decimal" placeholder="Betrag" value="${open > 0 ? String(open).replace(".", ",") : ""}" style="max-width:130px"><button class="sec small" id="padd">Zahlung erfassen</button></div>`;
  box.querySelectorAll("[data-pd]").forEach(b => b.onclick = () => { inv.payments.splice(+b.dataset.pd, 1); inv.paid = false; persist(); drawPayments(inv, redraw); });
  $("#padd").onclick = () => { const a = parseFloat($("#pam").value.replace(",", ".")); if (!(a > 0)) return toast("Bitte einen Betrag eingeben."); inv.payments.push({ date: $("#pdt").value, amount: a, discount: 0 }); persist(); drawPayments(inv, redraw); };
}

// ---- Papierkorb (30 Tage, wird mit dem Handy abgeglichen) ----
const TRASH_MS = 30 * 86400000;
function toTrash(kind, label, item) { data.trash.push({ id: C.uid(), kind, label, deletedAt: Date.now(), item: structuredClone(item) }); }
function purgeTrash() { const n = data.trash.length; data.trash = data.trash.filter(t => Date.now() - t.deletedAt < TRASH_MS); return n !== data.trash.length; }
function restoreTrash(id) {
  const k = data.trash.findIndex(t => t.id === id); if (k < 0) return false; const t = data.trash[k], it = t.item;
  if (t.kind === "invoice") { if (data.invoices.some(i => i.id === it.id)) return false; data.invoices.push(C.normalize({ invoices: [it] }).invoices[0]); }
  else if (t.kind === "customer") { if (data.customers.some(c => (c.name + "|" + c.zip).toLowerCase() === (it.name + "|" + it.zip).toLowerCase())) return false; data.customers.push(C.normalize({ customers: [it] }).customers[0]); }
  else if (t.kind === "expense") { if (data.expenses.some(e => e.id === it.id)) return false; data.expenses.push(C.normalize({ expenses: [it] }).expenses[0]); }
  data.trash.splice(k, 1); return true;
}
const trashCard = () => {
  const KN = { invoice: "Beleg", customer: "Kunde", expense: "Eingangsrechnung" };
  const rows = [...data.trash].sort((a, b) => b.deletedAt - a.deletedAt).map(t => `<div class="row" style="margin:6px 0"><span>${KN[t.kind] || "Eintrag"}: ${esc(t.label)} <span class="dim">(gelöscht vor ${Math.floor((Date.now() - t.deletedAt) / 86400000)} Tagen)</span></span><span class="sp"></span><button class="sec" data-tr="${t.id}">Zurückholen</button></div>`).join("");
  return `<div class="card"><h3 style="margin-top:0">Papierkorb</h3><p class="dim" style="font-size:13px">Gelöschte Belege, Kunden und Eingangsrechnungen bleiben 30 Tage hier und lassen sich zurückholen. Der Papierkorb wird auch mit dem Handy abgeglichen.</p>${rows || '<p class="dim">Leer</p>'}</div>`;
};

// ---- Eingangsrechnungen (Lieferanten) ----
const eur = v => C.money(+v || 0) + " €";
const expOpen = e => !e.paidDate;
function viewEingang() {
  const td = C.today(), list = [...data.expenses].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const open = list.filter(expOpen), openSum = open.reduce((a, e) => a + (+e.gross || 0), 0), over = open.filter(e => e.dueDate && e.dueDate < td);
  app().innerHTML = `<div class="row"><h2 style="margin:0">Eingangsrechnungen</h2><span class="sp"></span><button id="ne">＋ Neu / aus Foto oder PDF</button></div>
   <p class="dim">Rechnungen, die du von Lieferanten bekommst. Die Seite liest sie aus einem PDF oder Foto (nur auf deinem Rechner) und trägt Nummer, Datum, Beträge und Lieferant ein. Das ist eine Hilfe zum Eintragen, keine Buchhaltung. Die Daten bleiben in der Sicherung und gehen nicht in die Android-App.</p>
   <div class="stats" style="margin:10px 0"><div class="stat"><span class="dim">Noch zu bezahlen</span><b>${eur(openSum)}</b><span class="dim">${open.length} Rechnung(en)</span></div><div class="stat"><span class="dim">Davon überfällig</span><b class="${over.length ? "bad" : ""}">${eur(over.reduce((a, e) => a + (+e.gross || 0), 0))}</b><span class="dim">${over.length} Rechnung(en)</span></div></div>
   ${list.length ? `<div class="card" style="padding:4px 12px;overflow:auto"><table><thead><tr><th>Lieferant</th><th>Nr.</th><th>Datum</th><th>Fällig</th><th class="r">Brutto</th><th>Status</th></tr></thead><tbody>${list.map(e => `<tr class="click" data-go="eingangsbeleg/${e.id}"><td>${esc(e.supplier.name)}</td><td>${esc(e.number)}</td><td>${C.fmtDate(e.date)}</td><td>${C.fmtDate(e.dueDate)}</td><td class="r">${eur(e.gross)}</td><td>${e.paidDate ? `<span class="pill ok">bezahlt ${C.fmtDate(e.paidDate)}</span>` : e.dueDate && e.dueDate < td ? `<span class="pill bad">überfällig</span>` : `<span class="pill warn">offen</span>`}</td></tr>`).join("")}</tbody></table></div>` : `<p class="dim">Noch keine Eingangsrechnungen.</p>`}`;
  $("#ne").onclick = () => { const e = C.newExpense(); e.date = C.today(); data.expenses.push(e); persistNow(); go("eingangsbeleg/" + e.id + "?scan"); };
  bindRows();
}
function viewEingangsbeleg(arg) {
  const [id, q] = String(arg || "").split("?"); const e = data.expenses.find(x => x.id === id); if (!e) return go("eingang");
  app().innerHTML = `<div class="row"><h2 style="margin:0">Eingangsrechnung</h2><span class="sp"></span><a href="#eingang" class="dim">← zurück</a></div>
   <div class="card"><div class="row"><button id="xs">📷 Aus Foto oder PDF lesen</button><input type="file" id="xsf" accept="image/*,application/pdf" style="display:none"></div><div id="xsm"></div></div>
   <div class="card"><h3 style="margin-top:0">Rechnung</h3><div class="grid">${inp("number", "Rechnungsnummer")}${inp("date", "Rechnungsdatum", { type: "date" })}${inp("dueDate", "Fällig am", { type: "date" })}${inp("paidDate", "Bezahlt am (leer = offen)", { type: "date" })}
    ${inp("net", "Netto (€)", { t: "num", inputmode: "decimal" })}${inp("tax", "Umsatzsteuer (€)", { t: "num", inputmode: "decimal" })}${inp("gross", "Brutto (€)", { t: "num", inputmode: "decimal" })}${inp("rate", "Steuersatz (%)", { t: "num", inputmode: "decimal" })}</div>
    <p class="dim" id="xchk" style="margin:6px 0 0"></p><label style="margin-top:8px">Notiz</label><textarea data-b="note"></textarea></div>
   <div class="card"><h3 style="margin-top:0">Lieferant</h3>${partyForm("supplier", "company")}</div>
   <div class="row"><button id="ok">Fertig</button><span class="sp"></span><button class="danger" id="del">Löschen</button></div>`;
  const chk = () => { const d = Math.round(((+e.net || 0) + (+e.tax || 0) - (+e.gross || 0)) * 100) / 100; $("#xchk").innerHTML = (+e.gross && Math.abs(d) > 0.02) ? `<span class="warn">Netto + Steuer ergibt nicht Brutto (Differenz ${C.money(d)} €). Bitte prüfen.</span>` : ""; };
  wire(app(), e, chk); chk();
  $("#ok").onclick = () => { persistNow(); go("eingang"); };
  $("#del").onclick = () => { if (confirm("Eingangsrechnung löschen? Sie bleibt 30 Tage im Papierkorb.")) { toTrash("expense", `${e.number || "ohne Nr."} · ${e.supplier.name || ""}`, e); data.expenses = data.expenses.filter(x => x.id !== e.id); persistNow(); go("eingang"); } };
  $("#xs").onclick = () => $("#xsf").click();
  $("#xsf").onchange = async ev => {
    const f = ev.target.files[0]; ev.target.value = ""; if (!f) return; const msg = $("#xsm");
    msg.innerHTML = `<p class="dim">Texterkennung wird geladen und läuft auf deinem Rechner (nichts wird hochgeladen) …</p>`;
    try {
      const [OCR, LF] = await Promise.all([import("./ocr.js"), import("./lieferant.js")]);
      const r = await OCR.readDocument(f, (st, pr) => { msg.innerHTML = `<p class="dim">Texterkennung: ${esc(st === "rotation" ? "Foto wird gedreht probiert (" + pr + "°)" : st)}${st !== "rotation" && pr ? " " + Math.round(pr * 100) + " %" : ""} …</p>`; });
      const x = LF.parseLieferantenrechnung(r.text);
      if (!LF.countLieferant(x)) { msg.innerHTML = `<p class="bad">Nichts gefunden. Bitte ein schärferes Foto oder ein PDF versuchen oder von Hand eintragen.</p><details><summary>Erkannter Text</summary><pre style="white-space:pre-wrap;font-size:12px">${esc(r.text) || "(kein Text erkannt)"}</pre></details>`; return; }
      for (const k of ["number", "date", "dueDate", "net", "tax", "gross", "rate"]) if (x[k]) e[k] = x[k];
      for (const k of Object.keys(x.supplier)) if (x.supplier[k] && !(k === "country" && x.supplier[k] === "DE" && e.supplier.country)) e.supplier[k] = x.supplier[k];
      persistNow(); toast("Gelesen. Bitte alles kurz prüfen."); viewEingangsbeleg(id);
      $("#xsm").innerHTML = `<div class="notice"><b>Gelesen, bitte prüfen!</b> Bei mehreren Steuersätzen auf einer Rechnung bitte die Beträge von Hand zusammenrechnen. <details><summary>Erkannter Text</summary><pre style="white-space:pre-wrap;font-size:12px">${esc(r.text)}</pre></details></div>`;
    } catch (err) { msg.innerHTML = `<p class="bad">Konnte nicht gelesen werden: ${esc(err.message)}</p>`; }
  };
  if (q === "scan") setTimeout(() => $("#xsf").click(), 50);
}

// ---- Briefbogen, Rechnung oder Visitenkarte aus Foto/PDF lesen ----
function attachLetterScan(host, target, onDone, skip) {
  if (!host) return;
  host.insertAdjacentHTML("beforeend", `<div class="row" style="margin-top:10px"><button class="sec small" data-ls>📷 Brief/Visitenkarte fotografieren oder PDF lesen</button><input type="file" data-lsf accept="image/*,application/pdf" style="display:none"></div><div data-lsm></div>`);
  const btn = host.querySelector("[data-ls]"), inpF = host.querySelector("[data-lsf]"), msg = host.querySelector("[data-lsm]");
  btn.onclick = () => inpF.click();
  inpF.onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    msg.innerHTML = `<p class="dim">Texterkennung wird geladen und läuft auf deinem Rechner (nichts wird hochgeladen) …</p>`;
    try {
      const [OCR, BB] = await Promise.all([import("./ocr.js"), import("./briefbogen.js")]);
      const r = await OCR.readDocument(f, (st, pr) => { msg.innerHTML = `<p class="dim">Texterkennung: ${esc(st === "rotation" ? "Foto wird gedreht probiert (" + pr + "°)" : st)}${st !== "rotation" && pr ? " " + Math.round(pr * 100) + " %" : ""} …</p>`; });
      const p = BB.parseBriefbogen(r.text); let n = 0;
      for (const k of Object.keys(p)) { if (skip.includes(k) || !p[k] || (k === "country" && p[k] === "DE" && target.country)) continue; if (String(p[k]).trim() && target[k] !== p[k]) { target[k] = p[k]; } if (String(p[k]).trim()) n++; }
      if (!BB.countBriefbogen(p)) { msg.innerHTML = `<p class="bad">Keine Firmendaten gefunden. Bitte ein schärferes Foto oder ein PDF versuchen oder von Hand eintragen.</p><details><summary>Erkannter Text</summary><pre style="white-space:pre-wrap;font-size:12px">${esc(r.text) || "(kein Text erkannt)"}</pre></details>`; return; }
      persist(); toast(`${n} Angaben eingetragen. Bitte kurz prüfen.`); onDone();
    } catch (err) { msg.innerHTML = `<p class="bad">Konnte nicht gelesen werden: ${esc(err.message)}</p>`; }
  };
}

// ---- Datenabgleich (Zusammenführen) ----
function mergeData(cur, inc) {
  const out = structuredClone(cur); let newInv = 0, newCust = 0, changedInv = 0, changedCust = 0;
  const score = i => (i.payments || []).length + (i.reminders || []).length + (i.exported ? 1 : 0) + (i.paid ? 1 : 0);
  for (const i of inc.invoices) {
    const k = out.invoices.findIndex(x => x.id === i.id);
    if (k < 0) { out.invoices.push(structuredClone(i)); newInv++; }
    else if (JSON.stringify(out.invoices[k]) !== JSON.stringify(i)) { if (score(out.invoices[k]) <= score(i)) { out.invoices[k] = structuredClone(i); } changedInv++; }
  }
  const key = c => (c.name + "|" + c.zip).toLowerCase();
  for (const c of inc.customers) {
    const k = out.customers.findIndex(x => key(x) === key(c));
    if (k < 0) { out.customers.push(structuredClone(c)); newCust++; continue; }
    const o = out.customers[k], m = Object.assign({}, o, c);
    m.vehicles = [...o.vehicles]; for (const v of c.vehicles || []) { const j = m.vehicles.findIndex(x => C.sameVehicle(x, v)); if (j >= 0) m.vehicles[j] = v; else m.vehicles.push(v); }
    m.objs = [...o.objs]; for (const ob of c.objs || []) { const j = m.objs.findIndex(x => x.id === ob.id); if (j >= 0) m.objs[j] = ob; else m.objs.push(ob); }
    if (JSON.stringify(m) !== JSON.stringify(o)) changedCust++;
    out.customers[k] = m;
  }
  for (const e of inc.expenses || []) { const k = out.expenses.findIndex(x => x.id === e.id); if (k < 0) out.expenses.push(structuredClone(e)); else if (!out.expenses[k].paidDate && e.paidDate) out.expenses[k] = structuredClone(e); }
  if (!out.company.name && inc.company.name) out.company = inc.company;
  if (!out.catalog.length && inc.catalog.length) { out.catalog = inc.catalog; out.catalogName = inc.catalogName; out.catalogId = inc.catalogId || ""; }
  out.catalogMerker = Object.assign({}, inc.catalogMerker || {}, out.catalogMerker || {});
  { const have = new Set((out.pakete || []).map(k => k.id)); out.pakete = (out.pakete || []).concat((inc.pakete || []).filter(k => !have.has(k.id))); }
  if (!out.signature && inc.signature) out.signature = inc.signature;
  if (!out.objTypesInit && inc.objTypesInit) { out.vehicleMode = inc.vehicleMode; out.objTypes = inc.objTypes; out.objTypesInit = true; }
  return { data: out, newInv, newCust, changedInv, changedCust };
}

// ---- Fahrzeuge & Bezugsobjekte ----
const VEH = [["plate", "Kennzeichen"], ["make", "Hersteller / Modell"], ["fin", "FIN (17 Zeichen)"], ["ez", "Erstzulassung"], ["hsn", "HSN (Feld 2.1)"], ["tsn", "TSN (Feld 2.2)"], ["hu", "Nächste HU (MM/JJJJ)"]];
const huBadge = hu => { const [st, tx] = C.huStatus(hu); return st ? `<p class="${st === 2 ? "bad" : "warn"}" style="font-size:13px">${esc(tx)}</p>` : ""; };
const custOf = inv => data.customers.find(c => c.name && c.name === inv.buyer.name && c.zip === inv.buyer.zip);
const objForm = (pre, o) => `<div class="grid">${OB.objType(o.type).fields.map(f => inp(pre + ".f." + f.key, f.label)).join("")}</div>`;
function drawBezug(inv, redraw) {
  const box = $("#bezug"); if (!box || inv.receipt) return;
  const cu = custOf(inv), vs = cu ? cu.vehicles : [];
  const hasVeh = data.vehicleMode || ["plate", "fin", "vehMake", "hsn", "tsn", "vehEz", "huDate"].some(k => inv[k]);
  const types = OB.OBJ_TYPES.filter(t => data.objTypes.includes(t.id) || inv.objs.some(o => o.type === t.id));
  if (!hasVeh && !types.length) { box.innerHTML = ""; return; }
  let scanMsg = "";
  const draw = () => {
    const sync = () => { if (!cu) return; for (const o of inv.objs) { const k = cu.objs.findIndex(x => x.id === o.id); if (k >= 0) cu.objs[k] = structuredClone(o); } };
    box.innerHTML = `<div class="card"><h3 style="margin-top:0">Bezug zum Auftrag</h3>
     ${hasVeh ? `<h4 style="margin:6px 0">Fahrzeug</h4>
      ${vs.length ? `<select id="vpick" style="max-width:380px;margin-bottom:8px"><option value="">– Fahrzeug des Kunden wählen –</option>${vs.map((v, i) => `<option value="${i}">${esc(C.vehicleLabel(v))}</option>`).join("")}</select>` : ""}
      <div class="grid">${inp("inv.plate", "Kennzeichen")}${inp("inv.vehMake", "Hersteller / Modell")}${inp("inv.fin", "FIN (17 Zeichen)")}${inp("inv.vehEz", "Erstzulassung")}${inp("inv.hsn", "HSN (Feld 2.1)")}${inp("inv.tsn", "TSN (Feld 2.2)")}${inp("inv.huDate", "Nächste HU (MM/JJJJ)")}</div>
      <div id="hub">${huBadge(inv.huDate)}</div>
      <div class="row"><button class="sec small" id="vsave">Fahrzeug beim Kunden speichern</button><button class="sec small" id="vscan">📷 Fahrzeugschein aus Foto lesen</button><input type="file" id="vscanf" accept="image/*" style="display:none"></div>
      <div id="vscanmsg">${scanMsg}</div>` : ""}
     ${types.map(t => { const own = cu ? cu.objs.filter(o => o.type === t.id) : []; const extra = inv.objs.filter(o => o.type === t.id && !own.some(x => x.id === o.id));
       return `<h4 style="margin:12px 0 4px">${esc(t.plural)}</h4>${[...own, ...extra].map(o => `<label class="chk"><input type="checkbox" data-pick="${esc(o.id)}" ${inv.objs.some(x => x.id === o.id) ? "checked" : ""}>${esc(OB.objTitle(o))}</label>`).join("") || `<p class="dim" style="margin:2px 0">Noch keine gespeichert.</p>`}
       <button class="sec small" data-new="${t.id}">＋ ${esc(t.label)} neu</button>`; }).join("")}
     ${inv.objs.map((o, i) => `<div style="border-top:1px solid var(--line);margin-top:10px;padding-top:8px"><div class="row"><b>${esc(OB.objType(o.type)?.label || "Objekt")}</b><span class="sp"></span><button class="danger small" data-rm="${i}">Vom Beleg entfernen</button></div>${OB.objType(o.type) ? objForm("inv.objs." + i, o) : ""}</div>`).join("")}
    </div>`;
    wire(box, { inv }, p => { if (p.startsWith("inv.objs.")) sync(); if (p === "inv.huDate") $("#hub").innerHTML = huBadge(inv.huDate); redraw(); });
    const vp = $("#vpick"); if (vp) vp.onchange = () => { if (vp.value === "") return; const v = vs[+vp.value]; Object.assign(inv, { plate: v.plate, fin: v.fin, vehMake: v.make, vehEz: v.ez, hsn: v.hsn, tsn: v.tsn, huDate: v.hu }); draw(); redraw(); persist(); };
    const sf = $("#vscanf"), sb = $("#vscan"); if (sb) sb.onclick = () => sf.click();
    if (sf) sf.onchange = async e => {
      const f = e.target.files[0]; e.target.value = ""; if (!f) return; const msg = $("#vscanmsg");
      msg.innerHTML = `<p class="dim">Texterkennung wird geladen und läuft auf deinem Rechner (nichts wird hochgeladen). Beim ersten Mal dauert das etwas …</p>`;
      try {
        const [OCR, FZ] = await Promise.all([import("./ocr.js"), import("./fahrzeugschein.js")]);
        const r = await OCR.readPhoto(f, (st, pr) => { msg.innerHTML = `<p class="dim">Texterkennung: ${esc(st === "rotation" ? "Foto wird gedreht probiert (" + pr + "°)" : st)}${st !== "rotation" && pr ? " " + Math.round(pr * 100) + " %" : ""} …</p>`; });
        const v = FZ.parseFahrzeugschein(r.text);
        const set = (k, val) => { if (val) inv[k] = val; };
        set("plate", v.plate); set("fin", v.fin); set("vehMake", v.make); set("vehEz", v.ez); set("hsn", v.hsn); set("tsn", v.tsn); set("huDate", v.hu);
        const got = [["Kennzeichen", v.plate], ["FIN", v.fin], ["Erstzulassung", v.ez], ["Hersteller/Modell", v.make], ["HSN", v.hsn], ["TSN", v.tsn], ["HU", v.hu]];
        const miss = got.filter(g => !g[1]).map(g => g[0]);
        scanMsg = `<div class="notice"><b>Gelesen, bitte prüfen!</b> ${miss.length ? "Nicht erkannt: " + miss.join(", ") + ". " : ""}${v.holder ? `Halter: ${esc(v.holder.name)}, ${esc(v.holder.street)}, ${esc(v.holder.zip)} ${esc(v.holder.city)}. <button class="small" id="vholder">Als Kunden übernehmen</button>` : ""}
          <details><summary>Erkannter Text</summary><pre style="white-space:pre-wrap;font-size:12px">${esc(r.text)}</pre></details></div>`;
        draw(); redraw(); persist();
        const hb = $("#vholder"); if (hb) hb.onclick = () => { Object.assign(inv.buyer, { name: v.holder.name, street: v.holder.street, zip: v.holder.zip, city: v.holder.city }); persist(); viewBeleg(inv._new ? "neu" : inv.id); };
      } catch (err) { scanMsg = ""; msg.innerHTML = `<p class="bad">Foto konnte nicht gelesen werden: ${esc(err.message)}</p>`; }
    };
    const vs2 = $("#vsave"); if (vs2) vs2.onclick = () => { if (!cu) return toast("Bitte erst den Kunden speichern („Als neuen Kunden speichern“), dann kann das Fahrzeug bei ihm abgelegt werden."); const v = { plate: inv.plate, fin: inv.fin, make: inv.vehMake, ez: inv.vehEz, hsn: inv.hsn, tsn: inv.tsn, hu: inv.huDate };
      if (!v.plate && !v.fin) return toast("Kennzeichen oder FIN fehlt."); const k = cu.vehicles.findIndex(x => C.sameVehicle(x, v)); if (k >= 0) cu.vehicles[k] = v; else cu.vehicles.push(v); persistNow(); toast("Fahrzeug beim Kunden gespeichert"); draw(); };
    box.querySelectorAll("[data-pick]").forEach(cb => cb.onchange = () => { const id = cb.dataset.pick; if (cb.checked) { const o = (cu ? cu.objs : []).find(x => x.id === id); if (o && !inv.objs.some(x => x.id === id)) inv.objs.push(structuredClone(o)); } else inv.objs = inv.objs.filter(x => x.id !== id); draw(); redraw(); persist(); });
    box.querySelectorAll("[data-new]").forEach(b => b.onclick = () => { const o = OB.newObj(b.dataset.new); inv.objs.push(o); if (cu) cu.objs.push(structuredClone(o)); draw(); redraw(); persist(); });
    box.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { inv.objs.splice(+b.dataset.rm, 1); draw(); redraw(); persist(); });
  };
  draw();
}
function drawCustBezug(c) {
  const box = $("#cbezug"); if (!box) return;
  const draw = () => {
    const types = OB.OBJ_TYPES.filter(t => data.objTypes.includes(t.id) || c.objs.some(o => o.type === t.id));
    if (!data.vehicleMode && !c.vehicles.length && !types.length) { box.innerHTML = `<div class="card"><p class="dim">Zusatzangaben (Fahrzeug, Immobilie, Haustier, Pferd, Trauerfall …) schaltest du unter <a href="#einstellungen" style="color:var(--gold)">Einstellungen</a> ein.</p></div>`; return; }
    box.innerHTML = `<div class="card"><h3 style="margin-top:0">Fahrzeuge</h3>${c.vehicles.map((v, i) => `<div style="border-top:1px solid var(--line);padding-top:8px;margin-top:8px"><div class="grid">${VEH.map(([k, l]) => inp(`c.vehicles.${i}.${k}`, l)).join("")}</div>${huBadge(v.hu)}<button class="danger small" data-vr="${i}">Fahrzeug löschen</button></div>`).join("") || `<p class="dim">Noch kein Fahrzeug.</p>`}
      <div class="row"><button class="sec small" id="vadd">＋ Fahrzeug</button></div></div>
     ${types.map(t => `<div class="card"><h3 style="margin-top:0">${esc(t.plural)}</h3>${c.objs.map((o, i) => [o, i]).filter(([o]) => o.type === t.id).map(([o, i]) => `<div style="border-top:1px solid var(--line);padding-top:8px;margin-top:8px">${objForm("c.objs." + i, o)}<button class="danger small" data-or="${i}">Löschen</button></div>`).join("") || `<p class="dim">Noch nichts gespeichert.</p>`}
      <div class="row"><button class="sec small" data-oa="${t.id}">＋ ${esc(t.label)}</button></div></div>`).join("")}`;
    wire(box, { c }, p => { if (p.endsWith(".hu")) { const k = +p.split(".")[2]; const el = box.querySelectorAll("[data-vr]")[k]; if (el) { const old = el.previousElementSibling; if (old && old.matches("p")) old.remove(); el.insertAdjacentHTML("beforebegin", huBadge(c.vehicles[k].hu)); } } });
    $("#vadd").onclick = () => { c.vehicles.push(C.newVehicle()); persist(); draw(); };
    box.querySelectorAll("[data-vr]").forEach(b => b.onclick = () => { if (confirm("Fahrzeug löschen?")) { c.vehicles.splice(+b.dataset.vr, 1); persist(); draw(); } });
    box.querySelectorAll("[data-oa]").forEach(b => b.onclick = () => { c.objs.push(OB.newObj(b.dataset.oa)); persist(); draw(); });
    box.querySelectorAll("[data-or]").forEach(b => b.onclick = () => { if (confirm("Löschen?")) { c.objs.splice(+b.dataset.or, 1); persist(); draw(); } });
  };
  draw();
}

// ---- Mahnwesen ----
function reminderDialog(inv) {
  if (!L.isPro()) return paywall("Zahlungserinnerungen und Mahnungen gehören zur Vollversion.");
  const td = C.today(), kind = inv.buyer.kind || (data.customers.find(c => c.name === inv.buyer.name && c.zip === inv.buyer.zip) || {}).kind || "";
  const business = String(kind || "").startsWith("business"), add = business ? 9 : 5, rate0 = Math.round((C.basisZins(td) + add) * 100) / 100;
  let level = C.nextReminderLevel(inv);
  const ov = document.createElement("div"); ov.style.cssText = "position:fixed;inset:0;background:#000a;z-index:30;display:flex;align-items:center;justify-content:center;padding:14px;overflow:auto";
  ov.innerHTML = `<div class="card" style="max-width:520px;width:100%;margin:auto"><h2 style="margin-top:0">${esc(C.reminderName(level))}</h2>
   <p class="dim">Rechnung ${esc(inv.number)} · ${esc(inv.buyer.name)} · fällig ${C.fmtDate(inv.dueDate)}</p>
   ${[1, 2, 3].map(l => `<label class="chk"><input type="radio" name="lv" value="${l}" ${l === level ? "checked" : ""}>${["Zahlungserinnerung (freundlich)", "Mahnung (bestimmter)", "Letzte Mahnung (mit Hinweis auf Inkasso / gerichtliche Schritte)"][l - 1]}</label>`).join("")}
   <div class="grid" style="margin-top:8px"><div><label>Frist in Tagen ab heute</label><input id="rd" value="7" inputmode="numeric"></div>
   <div><label>Zinssatz % pro Jahr</label><input id="rr" value="${String(rate0).replace(".", ",")}" inputmode="decimal"></div></div>
   <label class="chk"><input type="checkbox" id="ri">Verzugszinsen berechnen</label>
   <label class="chk" style="${business ? "" : "color:var(--dim)"}"><input type="checkbox" id="rf" ${business ? "" : "disabled"}>${business ? "Pauschale 40 € berechnen (§ 288 Abs. 5 BGB)" : "Pauschale 40 € (nur bei Geschäftskunden; in der Kundenakte „Unternehmer“ wählen)"}</label>
   <p class="dim" style="font-size:12px">Vorbelegt: Basiszinssatz ${String(C.basisZins(td)).replace(".", ",")} % plus ${add} Prozentpunkte (${business ? "Geschäftskunde" : "Privatkunde bzw. Kundenart nicht festgelegt"}). Der Basiszinssatz ändert sich zum 1.1. und 1.7., bitte auf bundesbank.de prüfen. Keine Rechtsberatung.</p>
   <p id="rc" class="warn"></p><div class="row"><button id="rok">PDF erstellen</button><button class="sec" id="rcancel">Abbrechen</button></div></div>`;
  document.body.appendChild(ov);
  const num = id => parseFloat(ov.querySelector(id).value.replace(",", ".")) || 0;
  const upd = () => { const ri = ov.querySelector("#ri").checked, rf = ov.querySelector("#rf").checked; const c = C.reminderCalc(inv, td, ri ? num("#rr") : 0, rf ? 40 : 0);
    ov.querySelector("#rc").innerHTML = `Offen ${C.money(c.open)} €${c.interest > 0 ? ` + Zinsen ${C.money(c.interest)} € (${c.days} Tage)` : ""}${c.fee > 0 ? ` + Pauschale ${C.money(c.fee)} €` : ""}<br><b>Zu zahlen ${C.money(c.total)} €</b>`; };
  ov.addEventListener("input", upd); ov.addEventListener("change", e => { if (e.target.name === "lv") level = +e.target.value; upd(); }); upd();
  ov.querySelector("#rcancel").onclick = () => ov.remove();
  ov.querySelector("#rok").onclick = () => {
    const days = Math.min(60, Math.max(1, Math.round(num("#rd")) || 7)), ri = ov.querySelector("#ri").checked, rf = ov.querySelector("#rf").checked, deadline = C.plusDays(td, days);
    try {
      const doc = renderReminder(inv, { level, todayIso: td, deadlineIso: deadline, ratePct: ri ? num("#rr") : 0, fee: rf ? 40 : 0, logo: logo(), signature: data.signature ? "data:image/png;base64," + data.signature : "" });
      const k = data.invoices.findIndex(i => i.id === inv.id);
      if (k >= 0) { data.invoices[k].reminders = [...(data.invoices[k].reminders || []), `${td}|${level}|${deadline}`]; inv.reminders = data.invoices[k].reminders; persistNow(); }
      doc.save(`${String(inv.number).replace(/[^A-Za-z0-9_.-]/g, "_")}_${["", "ZahlErinn", "Mahn1", "Mahn2"][level]}_${nameKey(inv.buyer.name) || "Kunde"}_${td}.pdf`);
      ov.remove(); toast(C.reminderName(level) + " erstellt"); route();
    } catch (e) { toast("Fehler: " + e.message); }
  };
}
function viewMahn() {
  const td = C.today();
  const list = data.invoices.filter(i => C.isOverdue(i, td)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const sum = list.reduce((a, i) => a + C.openAmount(i), 0);
  app().innerHTML = `<h2>Mahnwesen</h2><p class="dim">Überfällige Rechnungen. Tippe auf eine Zeile und dann auf „… erstellen“, um die nächste Stufe als PDF zu schreiben.</p>
   ${list.length ? `<div class="notice">${list.length} überfällige Rechnung(en), zusammen offen: <b>${C.money(sum)} €</b></div><div class="card" style="padding:4px 12px"><table><thead><tr><th>Nr.</th><th>Kunde</th><th>Fällig</th><th class="r">Tage</th><th class="r">Offen</th><th>Stand</th></tr></thead><tbody>${list.map(i => { const lv = C.lastReminderLevel(i), due = C.reminderDue(i, td);
     return `<tr class="click" data-go="beleg/${i.id}"><td>${esc(i.number)}</td><td>${esc(i.buyer.name)}</td><td>${C.fmtDate(i.dueDate)}</td><td class="r">${C.daysBetween(i.dueDate, td)}</td><td class="r">${C.money(C.openAmount(i))} €</td>
     <td>${!i.exported ? `<span class="pill">noch nicht verschickt?</span>` : lv ? `<span class="pill ${lv >= 2 ? "bad" : "warn"}">${C.reminderName(lv)}${due ? " → nächste fällig" : ""}</span>` : `<span class="pill warn">Erinnerung fällig</span>`}</td></tr>`; }).join("")}</tbody></table></div>` : `<p class="ok">Keine überfälligen Rechnungen.</p>`}`;
  bindRows();
}

// ---- Auswertung ----
let ayear = C.today().slice(0, 4);
function viewAuswertung() {
  const years = [...new Set([C.today().slice(0, 4), ...data.invoices.map(i => i.date.slice(0, 4)).filter(Boolean)])].sort().reverse();
  const inv = data.invoices.filter(i => !i.offer && !i.receipt && i.date.startsWith(ayear));
  const sign = i => i.credit ? -1 : 1;
  const months = Array.from({ length: 12 }, (_, m) => { const l = inv.filter(i => +i.date.slice(5, 7) === m + 1); const o = { n: l.length, net: 0, tax: 0, gross: 0, rates: {} };
    for (const i of l) { const t = C.totals(i); o.net += sign(i) * t.net; o.tax += sign(i) * t.taxTotal; o.gross += sign(i) * t.gross; for (const x of t.taxes) { const r = (o.rates[x.rate] ||= { net: 0, tax: 0 }); r.net += sign(i) * x.basis; r.tax += sign(i) * x.tax; } } return o; });
  const rates = [...new Set(months.flatMap(m => Object.keys(m.rates).map(Number)))].sort((a, b) => b - a);
  const tot = months.reduce((a, m) => ({ n: a.n + m.n, net: a.net + m.net, tax: a.tax + m.tax, gross: a.gross + m.gross }), { n: 0, net: 0, tax: 0, gross: 0 });
  const byCust = new Map(); for (const i of inv) byCust.set(i.buyer.name, (byCust.get(i.buyer.name) || 0) + sign(i) * C.totals(i).net);
  const top = [...byCust.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const open = data.invoices.filter(i => !i.offer && !i.receipt && !i.credit && C.payState(i) < 2), openSum = open.reduce((a, i) => a + C.openAmount(i), 0);
  const ex = data.expenses.filter(e => (e.date || "").startsWith(ayear)), exNet = ex.reduce((a, e) => a + (+e.net || 0), 0), exTax = ex.reduce((a, e) => a + (+e.tax || 0), 0), exGross = ex.reduce((a, e) => a + (+e.gross || 0), 0);
  const MN = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"], f = C.money;
  app().innerHTML = `<h2>Auswertung</h2><div class="row"><select id="ay" style="max-width:140px">${years.map(y => `<option ${y === ayear ? "selected" : ""}>${y}</option>`).join("")}</select><span class="sp"></span><button class="sec" id="csv">Belege als CSV (für den Steuerberater)</button></div>
   <div class="stats" style="margin:10px 0"><div class="stat"><span class="dim">Umsatz netto ${ayear}</span><b>${f(tot.net)} €</b></div><div class="stat"><span class="dim">Umsatzsteuer ${ayear}</span><b>${f(tot.tax)} €</b></div><div class="stat"><span class="dim">Brutto ${ayear}</span><b>${f(tot.gross)} €</b></div><div class="stat"><span class="dim">Eingangsrechnungen ${ayear} (netto)</span><b>${f(exNet)} €</b><span class="dim">Vorsteuer ${f(exTax)} € · ${ex.length} Beleg(e)</span></div><div class="stat"><span class="dim">Umsatz minus Ausgaben (netto)</span><b>${f(tot.net - exNet)} €</b><span class="dim">nur Übersicht</span></div><div class="stat"><span class="dim">Noch offen (alle Jahre)</span><b>${f(openSum)} €</b><span class="dim">${open.length} Rechnung(en)</span></div></div>
   <div class="card" style="padding:4px 12px;overflow:auto"><table><thead><tr><th>Monat</th><th class="r">Belege</th>${rates.map(r => `<th class="r">Netto ${r} %</th><th class="r">USt ${r} %</th>`).join("")}<th class="r">Netto</th><th class="r">Brutto</th></tr></thead><tbody>
   ${months.map((m, k) => `<tr><td>${MN[k]}</td><td class="r">${m.n || ""}</td>${rates.map(r => `<td class="r">${m.rates[r] ? f(m.rates[r].net) : ""}</td><td class="r">${m.rates[r] ? f(m.rates[r].tax) : ""}</td>`).join("")}<td class="r">${m.n ? f(m.net) : ""}</td><td class="r">${m.n ? f(m.gross) : ""}</td></tr>`).join("")}
   <tr><th>Summe</th><th class="r">${tot.n}</th>${rates.map(r => `<th class="r">${f(months.reduce((a, m) => a + (m.rates[r]?.net || 0), 0))}</th><th class="r">${f(months.reduce((a, m) => a + (m.rates[r]?.tax || 0), 0))}</th>`).join("")}<th class="r">${f(tot.net)}</th><th class="r">${f(tot.gross)}</th></tr></tbody></table></div>
   <p class="dim" style="font-size:13px">Gezählt nach Rechnungsdatum (Gutschriften werden abgezogen), ohne Angebote und Quittungen. Das ist eine Übersicht, keine Umsatzsteuer-Voranmeldung und keine Steuerberatung.</p>
   <h3>Beste Kunden ${ayear} (netto)</h3>${top.length ? `<div class="card" style="padding:4px 12px"><table><tbody>${top.map(([n, v]) => `<tr><td>${esc(n)}</td><td class="r">${f(v)} €</td></tr>`).join("")}</tbody></table></div>` : `<p class="dim">Keine Belege.</p>`}`;
  $("#ay").onchange = e => { ayear = e.target.value; viewAuswertung(); };
  $("#csv").onclick = () => {
    const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`, n = v => String(v.toFixed(2)).replace(".", ",");
    const rows = [["Art", "Nummer", "Datum", "Leistungsdatum", "Fällig", "Kunde", "PLZ", "Ort", "Netto", "USt", "Brutto", "Bezahlt", "Offen", "Status"].map(q).join(";")];
    for (const i of data.invoices.filter(x => x.date.startsWith(ayear)).sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number))) { const t = C.totals(i), sg = i.credit ? -1 : 1;
      rows.push([C.docName(i), i.number, C.fmtDate(i.date), C.fmtDate(i.serviceDate), C.fmtDate(i.dueDate), i.receipt ? "Barverkauf" : i.buyer.name, i.buyer.zip, i.buyer.city].map(q).concat([n(sg * t.net), n(sg * t.taxTotal), n(sg * t.gross), n(C.paidSum(i)), n(i.credit || i.offer || i.receipt ? 0 : C.openAmount(i)), q(statusOf(i)[0])]).join(";")); }
    S.download(`Belege-${ayear}.csv`, "text/csv;charset=utf-8", "\uFEFF" + rows.join("\r\n")); toast("CSV heruntergeladen");
  };
}

// ---- Kunden ----
let kq = "";
const newCust = new WeakSet();
function viewKunden() {
  app().innerHTML = `<h2>Kunden</h2><div class="row"><input id="q" placeholder="Suchen: Name, Ort …" style="max-width:340px" value="${esc(kq)}"><span class="sp"></span><button id="nk">＋ Neuer Kunde</button></div><div id="list"></div>`;
  const draw = () => { const q = kq.toLowerCase(); const l = data.customers.map((c, i) => [c, i]).filter(([c]) => !q || [c.name, c.city, c.street, c.email, c.phone, c.mobile, c.vehicles.map(v => v.plate).join(" ")].join(" ").toLowerCase().includes(q)).sort((a, b) => a[0].name.localeCompare(b[0].name, "de"));
    $("#list").innerHTML = l.length ? `<div class="card" style="padding:4px 12px"><table><thead><tr><th>Name</th><th>Ort</th><th>Kontakt</th></tr></thead><tbody>${l.map(([c, i]) => `<tr class="click" data-go="kunde/${i}"><td>${esc(c.name)}</td><td>${esc(c.zip + " " + c.city)}</td><td>${esc(c.email || c.phone || c.mobile)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="dim">Keine Kunden.</p>`; bindRows(); };
  $("#q").oninput = e => { kq = e.target.value; draw(); };
  $("#nk").onclick = () => { const np0 = C.newParty(); newCust.add(np0); data.customers.push(np0); persist(); go("kunde/" + (data.customers.length - 1)); }; draw();
}
/** Führt Kunde o in Kunde c zusammen: c hat Vorrang, Lücken werden aus o gefüllt, Fahrzeuge und Zusatzangaben kommen dazu. */
function mergeCustomerInto(c, o) {
  for (const k of ["contact", "street", "zip", "city", "vatId", "taxNo", "email", "phone", "mobile", "iban", "bic", "bank", "leitweg", "kind"]) if (!String(c[k] || "").trim() && o[k]) c[k] = o[k];
  if (!(+c.discountPct > 0) && +o.discountPct > 0) c.discountPct = o.discountPct; if (!(+c.hourlyRate > 0) && +o.hourlyRate > 0) c.hourlyRate = o.hourlyRate;
  const cp = x => String(x || "").replace(/[^A-Za-z0-9ÄÖÜäöü]/g, "").toUpperCase();
  c.vehicles = c.vehicles || []; for (const v of o.vehicles || []) if (!c.vehicles.some(w => (cp(v.plate) && cp(v.plate) === cp(w.plate)) || (v.fin && String(v.fin).toUpperCase() === String(w.fin).toUpperCase()))) c.vehicles.push(v);
  c.objs = c.objs || []; for (const v of o.objs || []) if (!c.objs.some(w => w.id === v.id)) c.objs.push(v);
}
/** Gibt es schon einen ähnlichen Kunden (gleicher oder fast gleicher Name, gleiche E-Mail oder Telefonnummer)? */
function similarCustomerIndex(c, selfIdx) {
  const norm = x => String(x || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const tok = x => new Set(String(x || "").toLowerCase().split(/[^a-zäöüß0-9]+/).filter(t => t.length >= 3));
  const dig = x => String(x || "").replace(/\D/g, "").slice(-9);
  const nn = norm(c.name), nt = tok(c.name);
  return data.customers.findIndex((o, i) => {
    if (i === selfIdx) return false;
    const on = norm(o.name), ot = tok(o.name);
    const sub = (a, b) => [...a].every(x => b.has(x));
    return (nn && (nn === on || (Math.min(nn.length, on.length) >= 6 && (nn.includes(on) || on.includes(nn))))) ||
      (nt.size >= 2 && ot.size >= 2 && (sub(nt, ot) || sub(ot, nt))) ||
      (c.email && o.email && c.email.toLowerCase() === o.email.toLowerCase()) ||
      [c.phone, c.mobile].some(p => dig(p).length >= 7 && [o.phone, o.mobile].some(q => dig(q) === dig(p)));
  });
}
function viewKunde(idx) {
  const c = data.customers[+idx]; if (!c) return go("kunden");
  app().innerHTML = `<div class="row"><h2 style="margin:0">Kunde</h2><span class="sp"></span><a href="#kunden" class="dim">← zurück</a></div><div class="card" id="custcard">${partyForm("c", "customer")}</div>
   <div id="cbezug"></div>
   <div class="row"><button id="ok">Fertig</button><button class="sec" id="vcf">Als Kontakt speichern (.vcf)</button><button class="sec" id="mgb">Mit anderem Kunden zusammenlegen</button><span class="sp"></span><button class="danger" id="del">Kunden löschen</button></div>`;
  $("#vcf").onclick = () => {
    if (!c.name) return toast("Bitte einen Namen eintragen.");
    const e = t => String(t || "").replace(/\\/g, "\\\\").replace(/[;,]/g, m => "\\" + m).replace(/\r?\n/g, "\\n");
    const L = ["BEGIN:VCARD", "VERSION:3.0", `FN:${e(c.contact || c.name)}`, `N:${e(c.contact ? c.contact.split(" ").slice(-1)[0] : c.name)};${e(c.contact ? c.contact.split(" ").slice(0, -1).join(" ") : "")};;;`];
    if (c.contact) L.push(`ORG:${e(c.name)}`);
    if (c.phone) L.push(`TEL;TYPE=WORK,VOICE:${e(c.phone)}`); if (c.mobile) L.push(`TEL;TYPE=CELL:${e(c.mobile)}`); if (c.email) L.push(`EMAIL:${e(c.email)}`);
    if (c.street || c.zip || c.city) L.push(`ADR;TYPE=WORK:;;${e(c.street)};${e(c.city)};;${e(c.zip)};${e(c.country || "DE")}`);
    L.push("END:VCARD"); S.download((c.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "Kontakt") + ".vcf", "text/vcard;charset=utf-8", L.join("\r\n") + "\r\n");
  };
  wire(app(), { c }, null); attachLetterScan($("#custcard"), c, () => viewKunde(idx), ["iban", "bic", "bank", "taxNo"]); drawCustBezug(c); $("#ok").onclick = () => {
    if (newCust.has(c) && c.name) {
      const di = similarCustomerIndex(c, +idx);
      if (di >= 0) {
        const d = data.customers[di];
        if (confirm(`Ist das derselbe Kunde wie „${d.name}“${d.city ? " (" + d.zip + " " + d.city + ")" : ""}?\n\nOK = Angaben dort ergänzen (vorhandene bleiben, Lücken werden gefüllt, Fahrzeuge kommen dazu).\nAbbrechen = als neuen Kunden behalten.`)) {
          mergeCustomerInto(d, c); data.customers.splice(+idx, 1); newCust.delete(c); persistNow(); toast("Bei „" + d.name + "“ ergänzt."); return go("kunden");
        }
      }
      newCust.delete(c);
    }
    persistNow(); go("kunden");
  };
  $("#mgb").onclick = () => {
    const others = data.customers.map((o, i) => [o, i]).filter(([, i]) => i !== +idx);
    if (!others.length) return toast("Es gibt keinen zweiten Kunden.");
    const box = document.createElement("div"); box.className = "card";
    box.innerHTML = `<b>Welcher Kunde soll in „${esc(c.name)}“ hinein?</b><div class="row"><select id="mgs">${others.map(([o, i]) => `<option value="${i}">${esc(o.name + (o.city ? " · " + o.city : ""))}</option>`).join("")}</select><button id="mgo">Zusammenlegen</button></div><p class="dim" style="font-size:13px">Fehlende Angaben, Fahrzeuge und Zusatzangaben kommen dazu. Der andere Kunde verschwindet aus der Liste (30 Tage im Papierkorb). Schon erstellte Belege bleiben unverändert.</p>`;
    $("#mgb").after(box); $("#mgb").style.display = "none";
    $("#mgo").onclick = () => {
      const oi = +$("#mgs").value, o = data.customers[oi]; if (!o) return;
      if (!confirm("„" + o.name + "“ wirklich in „" + c.name + "“ zusammenlegen?")) return;
      mergeCustomerInto(c, o);
      toTrash("customer", o.name + " (zusammengelegt)", o);
      data.customers.splice(oi, 1); persistNow(); toast("Zusammengelegt."); go("kunden");
    };
  };
  $("#del").onclick = () => { if (confirm("Kunden löschen? Bereits geschriebene Belege bleiben erhalten. Du kannst ihn 30 Tage lang aus dem Papierkorb zurückholen.")) { toTrash("customer", c.name, c); data.customers.splice(+idx, 1); persistNow(); go("kunden"); } };
}

// ---- Eigene Pakete ----
/** Dialog zum Anlegen/Ändern eines Pakets. pos: vorbelegte Positionen (z. B. aus dem Beleg). */
function paketDialog(k, onSave) {
  const isNew = !k.id; const w = { id: k.id || C.uid(), nr: k.nr || C.nextPaketNr(data.pakete), name: k.name || "", zus: !!k.zus, pos: structuredClone(k.pos && k.pos.length ? k.pos : [C.newPosition(data.defaultVat)]) };
  const ov = document.createElement("div"); ov.style.cssText = "position:fixed;inset:0;background:#000a;z-index:40;display:flex;align-items:flex-start;justify-content:center;padding:14px;overflow:auto";
  ov.innerHTML = `<div class="card" style="max-width:760px;width:100%;margin:auto"><h2 style="margin-top:0">${isNew ? "Neues Paket" : "Paket bearbeiten"}</h2>
   <p class="dim">Ein Paket fasst Positionen zusammen, die immer wieder zusammen vorkommen (z. B. Ölwechsel). Beim Schreiben einer Rechnung fügst du das Paket mit einem Tipp ein und kannst danach jede Zeile noch ändern.</p>
   <div class="grid"><div><label>Nummer oder Kürzel (frei wählbar, z. B. A, B, P1)</label><input data-b="nr"></div><div><label>Name des Pakets</label><input data-b="name" placeholder="z. B. Ölwechsel-Service"></div></div>
   <label class="chk"><input type="radio" name="zus" value="0" ${w.zus ? "" : "checked"}>Auf der Rechnung aufgelistet (jede Zeile einzeln, empfohlen)</label>
   <label class="chk"><input type="radio" name="zus" value="1" ${w.zus ? "checked" : ""}>Auf der Rechnung zusammengefasst (eine Zeile mit der Summe)</label>
   <div id="pkpos"></div><div class="row"><button class="sec" id="pkadd">＋ Position</button><span class="sp"></span><b id="pksum"></b></div>
   <p id="pkmsg" class="dim" style="min-height:1.2em"></p>
   <div class="row"><button class="primary" id="pkok">Speichern</button><button id="pkx">Abbrechen</button></div></div>`;
  document.body.appendChild(ov);
  const sum = () => { ov.querySelector("#pksum").textContent = "Summe netto: " + C.money(C.paketSum({ pos: w.pos })) + " €"; };
  const drawPos = () => {
    const box = ov.querySelector("#pkpos");
    box.innerHTML = `<table class="pos"><thead><tr><th style="width:38%">Beschreibung</th><th>Menge</th><th>Einheit</th><th>Preis netto</th><th>USt %</th><th class="r">Summe</th><th></th></tr></thead><tbody>${w.pos.map((x, i) => `<tr>
     <td class="poscell"><textarea data-b="pos.${i}.desc" style="min-height:44px"></textarea></td>
     <td class="poscell"><input data-b="pos.${i}.qty" data-t="num" inputmode="decimal" style="width:80px"></td>
     <td class="poscell"><select data-b="pos.${i}.unit">${C.UNITS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></td>
     <td class="poscell"><input data-b="pos.${i}.price" data-t="num" inputmode="decimal" style="width:100px"></td>
     <td class="poscell"><input data-b="pos.${i}.vat" data-t="num" inputmode="decimal" style="width:64px"></td>
     <td class="r" id="pl${i}">${C.money(C.lineTotal(x))}</td><td><button class="danger small" data-rm="${i}">✕</button></td></tr>`).join("")}</tbody></table>`;
    wire(box, w, () => { w.pos.forEach((x, i) => { const e = ov.querySelector("#pl" + i); if (e) e.textContent = C.money(C.lineTotal(x)); }); sum(); }, true);
    box.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { w.pos.splice(+b.dataset.rm, 1); if (!w.pos.length) w.pos.push(C.newPosition(data.defaultVat)); drawPos(); });
    sum();
  };
  wire(ov.querySelector(".grid"), w, null, true);
  ov.querySelectorAll('input[name="zus"]').forEach(r => r.onchange = () => { w.zus = r.value === "1"; });
  ov.querySelector("#pkadd").onclick = () => { w.pos.push(C.newPosition(data.defaultVat)); drawPos(); };
  ov.querySelector("#pkx").onclick = () => ov.remove();
  ov.querySelector("#pkok").onclick = () => {
    const pos = w.pos.filter(x => String(x.desc).trim()), msg = ov.querySelector("#pkmsg");
    if (!w.name.trim()) { msg.textContent = "Bitte einen Namen eintragen."; return; }
    if (!pos.length) { msg.textContent = "Bitte mindestens eine Position mit Beschreibung eintragen."; return; }
    const nr = String(w.nr).trim();
    if (nr && data.pakete.some(o => o.id !== w.id && o.nr.toLowerCase() === nr.toLowerCase())) { msg.textContent = "Die Nummer „" + nr + "“ gibt es schon. Bitte eine andere wählen."; return; }
    const out = { id: w.id, nr, name: w.name.trim(), zus: w.zus, pos: pos.map(x => ({ desc: String(x.desc).trim(), qty: +x.qty || 0, unit: x.unit, price: +x.price || 0, vat: +x.vat })) };
    const i = data.pakete.findIndex(o => o.id === w.id); if (i >= 0) data.pakete[i] = out; else data.pakete.push(out);
    persistNow(); ov.remove(); toast("Paket gespeichert"); if (onSave) onSave(out);
  };
  drawPos();
}
/** Fügt ein Paket in den Beleg ein. Der Stundensatz des Kunden gilt für Zeilen in Stunden. */
function addPaket(inv, k) {
  const hr = +inv.buyer.hourlyRate > 0 ? +inv.buyer.hourlyRate : 0, np = C.paketPositionen(k, hr);
  const first = inv.positions.length === 1 && !inv.positions[0].desc && !inv.positions[0].price;
  if (first) inv.positions = np; else inv.positions.push(...np);
}

// ---- Katalog ----
let catIndex = null, kqs = "";
async function viewKatalog() {
  app().innerHTML = `<h2>Katalog</h2><div class="card"><p>Aktueller Katalog: <b>${data.catalogName ? esc(data.catalogName) : "keiner geladen"}</b> (${data.catalog.length} Positionen). Die Preise sind leer und werden von dir eingetragen (netto).</p>
   <div class="row"><button id="lc">${data.catalog.length ? "Katalogauswahl online …" : "Katalog für meine Branche laden …"}</button></div><div id="cl"></div>
   ${data.catalog.length ? `<div class="row"><button class="sec" id="kreset">Meine Änderungen aus dem Katalog entfernen</button>${data.catalogId ? "" : `<button class="sec" id="kren">Katalog umbenennen</button>`}<button class="sec" id="kown">Eigenen Katalog neu beginnen</button></div>${data.catalogId ? "" : `<p class="dim">Dein eigener Katalog kann nicht mit Standardkatalogen vermischt werden. Lädst du später einen Standardkatalog, ersetzt er deinen. Du wirst vorher gefragt, und deine Einträge werden gemerkt.</p>`}` : `<p class="dim">Du hast noch keinen Katalog. Lade einen fertigen Katalog für deine Branche oder baue deinen eigenen auf: Mit „＋ Eigene Position“ legst du Gruppen, Nummern, Preise und Einheiten selbst an. Ein eigener Katalog kann nicht mit Standardkatalogen vermischt werden.</p>`}
   <p class="dim">Jedes Unternehmen nutzt einen Katalog. Wählst du einen anderen, fragt die Seite, ob deine Preise und eigenen Einträge übernommen werden sollen. Sie werden außerdem gemerkt und lassen sich später wieder einspielen. Die Kataloge enthalten keine Preise, Preise und Steuersätze trägst und prüfst du selbst.</p></div>
   <div class="card" id="pk"></div>
   <div class="row"><input id="q" placeholder="Positionen suchen …" style="max-width:340px" value="${esc(kqs)}"><span class="sp"></span><button class="sec" id="addc">＋ Eigene Position</button></div><div id="tbl"></div>`;
  const drawPk = () => {
    $("#pk").innerHTML = `<h3 style="margin-top:0">Meine Pakete</h3><p class="dim">Eigene Pauschalen aus mehreren Positionen (z. B. Ölwechsel mit Öl, Filter, Arbeitszeit und Entsorgung). Im Beleg suchst du sie wie Katalogpositionen. Nummer oder Kürzel wählst du frei, auch A, B, C.</p>
     ${data.pakete.length ? `<table><thead><tr><th>Nr.</th><th>Name</th><th>Pos.</th><th class="r">Summe netto</th><th>Rechnung</th><th></th></tr></thead><tbody>${data.pakete.map((k, i) => `<tr><td>${esc(k.nr)}</td><td>${esc(k.name)}</td><td>${k.pos.length}</td><td class="r">${C.money(C.paketSum(k))}</td><td>${k.zus ? "zusammengefasst" : "aufgelistet"}</td><td><button class="small sec" data-pe="${i}">Bearbeiten</button> <button class="danger small" data-pd="${i}">✕</button></td></tr>`).join("")}</tbody></table>` : `<p class="dim">Noch keine Pakete.</p>`}
     <div class="row"><button class="sec" id="newpk">＋ Neues Paket</button></div>`;
    $("#newpk").onclick = () => paketDialog({}, drawPk);
    $("#pk").querySelectorAll("[data-pe]").forEach(b => b.onclick = () => paketDialog(data.pakete[+b.dataset.pe], drawPk));
    $("#pk").querySelectorAll("[data-pd]").forEach(b => b.onclick = () => { const k = data.pakete[+b.dataset.pd]; if (confirm("Paket „" + k.name + "“ löschen? Bestehende Belege bleiben unverändert.")) { data.pakete.splice(+b.dataset.pd, 1); persistNow(); drawPk(); } });
  };
  drawPk();
  const open = viewKatalog.open || (viewKatalog.open = new Set());
  const drawTbl = () => {
    const q = kqs.toLowerCase().split(/\s+/).filter(Boolean);
    const groups = new Map();
    data.catalog.forEach((c, i) => { if (q.every(w => (c.text + " " + c.kat + " " + c.nr).toLowerCase().includes(w))) { if (!groups.has(c.kat)) groups.set(c.kat, []); groups.get(c.kat).push(i); } });
    const keys = [...groups.keys()].sort((x, y) => x.localeCompare(y, "de", { numeric: true }));
    $("#tbl").innerHTML = keys.length ? keys.map(k => {
      const ids = groups.get(k), isOpen = q.length > 0 || open.has(k);
      return `<div class="card grp" style="padding:12px 16px"><div class="gh" data-k="${esc(k)}" style="cursor:pointer;color:var(--gold);font-size:17px">${isOpen ? "▾" : "▸"} ${esc(k)} <span class="dim">(${ids.length})</span></div>${isOpen ? ids.slice(0, 200).map(i => `<div class="crow"><span class="cnr">${esc(data.catalog[i].nr)}</span><input class="ctx" data-b="c.${i}.text"><select data-b="c.${i}.einheit">${C.UNITS.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select><input class="cpr" data-b="c.${i}.preis" data-t="num" inputmode="decimal" placeholder="Preis netto"><input class="cvat" data-b="c.${i}.ust" data-t="num" inputmode="decimal" title="USt %"><span class="dim">% USt</span></div>`).join("") : ""}</div>`;
    }).join("") : `<p class="dim">Keine Positionen.</p>`;
    $("#tbl").querySelectorAll(".gh").forEach(g => g.onclick = () => { const k = g.dataset.k; open.has(k) ? open.delete(k) : open.add(k); drawTbl(); });
    wire($("#tbl"), { c: data.catalog }, null);
  };
  $("#q").oninput = e => { kqs = e.target.value; drawTbl(); };
  $("#addc").onclick = () => { const t = prompt("Bezeichnung der neuen Position:"); if (!t) return; const wasEmpty = !data.catalog.length; data.catalog.unshift({ kat: "950 Eigene Positionen", text: t, einheit: "C62", preis: 0, ust: data.defaultVat, nr: C.nextCatalogNr(data.catalog, "950") }); persist(); if (wasEmpty) viewKatalog(); else drawTbl(); };
  if ($("#kreset")) $("#kreset").onclick = async () => {
    if (!await suggestBackup()) return;
    const ok = await choiceDialog("Meine Änderungen entfernen?", `<p>Alle von dir eingetragenen Preise werden wieder leer, und deine eigenen Einträge in „950 Eigene Positionen“ werden gelöscht. Der Katalog bleibt. Deine Rechnungen und Pakete bleiben unverändert. Die Änderungen werden nicht gemerkt.</p><p class="dim">Hinweis: Hast du bei einem Eintrag nur die Einheit oder den Steuersatz geändert, bleibt das stehen. Für den vollen Auslieferungszustand lade den Katalog über die Katalogauswahl neu, mit „Ohne Übernahme“.</p>`, [{ label: "Entfernen", cls: "danger", val: true }, { label: "Abbrechen", val: false }]);
    if (!ok) return;
    const n = data.catalog.filter(c => (+c.preis || 0) !== 0 || K.isOwn(c)).length;
    data.catalog = data.catalog.filter(c => !K.isOwn(c)).map(c => (+c.preis ? Object.assign({}, c, { preis: 0 }) : c));
    delete data.catalogMerker[K.mkey(data.catalogName)];
    persistNow(); toast(`${n} Änderungen entfernt`); viewKatalog();
  };
  if ($("#kown")) $("#kown").onclick = async () => {
    if (!await suggestBackup()) return;
    const ok = await choiceDialog("Eigenen Katalog neu beginnen?", `<p>Der geladene Katalog (${data.catalog.length} Einträge) wird entfernt, und du baust danach deinen eigenen auf. Deine Preise und eigenen Einträge werden gemerkt. Deine Rechnungen und Pakete bleiben unverändert.</p><p>Einen Standardkatalog kannst du jederzeit wieder über „Katalogauswahl online“ laden, die Auswahl bleibt bestehen. Ein eigener Katalog kann nicht mit Standardkatalogen vermischt werden: Lädst du später einen, ersetzt er deinen, nach einer Rückfrage.</p>`, [{ label: "Neu beginnen", cls: "danger", val: true }, { label: "Abbrechen", val: false }]);
    if (!ok) return;
    K.saveMerker(data.catalogMerker, data.catalogName, data.catalogId, data.catalog);
    data.catalog = []; data.catalogName = ""; data.catalogId = "";
    persistNow(); toast("Katalog entfernt. Lege jetzt eigene Positionen an."); viewKatalog();
  };
  if ($("#kren")) $("#kren").onclick = () => {
    const n = (prompt("Name des Katalogs (z. B. Mein Katalog Werkstatt):", data.catalogName || "") || "").trim();
    if (!n) return;
    delete data.catalogMerker[K.mkey(data.catalogName)]; data.catalogName = n; persistNow(); viewKatalog();
  };
  $("#lc").onclick = async () => {
    $("#cl").innerHTML = `<p class="dim">Lade Liste …</p>`;
    try {
      if (!catIndex) { const r = await fetch(CATALOG_BASE + "index.json"); catIndex = (await r.json()).kataloge; }
      $("#cl").innerHTML = `<input id="cq" placeholder="Branche suchen, z. B. Friseur, Elektriker, Steuerberater …" style="margin:10px 0"><div id="cr" class="sugg" style="max-height:340px"></div>`;
      const show = () => { const w = $("#cq").value.toLowerCase().split(/\s+/).filter(Boolean); $("#cr").innerHTML = catIndex.filter(k => w.every(x => (k.name + " " + (k.stichworte || "") + " " + (k.beschreibung || "")).toLowerCase().includes(x))).slice(0, 60).map(k => `<div data-f="${esc(k.datei)}"><b>${esc(k.name)}</b><br><span class="dim" style="font-size:12px">${esc((k.beschreibung || "").slice(0, 140))}</span></div>`).join("") || `<div class="dim">Nichts gefunden</div>`;
        $("#cr").querySelectorAll("[data-f]").forEach(d => d.onclick = () => loadCatalog(d.dataset.f)); };
      $("#cq").oninput = show; show(); $("#cq").focus();
    } catch (e) { $("#cl").innerHTML = `<p class="bad">Katalogliste konnte nicht geladen werden (${esc(e.message)}). Bitte Internetverbindung prüfen.</p>`; }
  };
  drawTbl();
}
/** Auswahldialog mit mehreren Knöpfen; liefert den Wert des gedrückten Knopfes (null bei Schließen). */
function choiceDialog(title, html, buttons, onOpen) {
  return new Promise(res => {
    const ov = document.createElement("div"); ov.className = "ov";
    ov.innerHTML = `<div class="dlg"><h2>${esc(title)}</h2>${html}<div class="row" style="margin-top:14px">${buttons.map((b, i) => `<button class="${b.cls || "sec"}" data-i="${i}">${esc(b.label)}</button>`).join("")}</div></div>`;
    document.body.appendChild(ov);
    const done = v => { ov.remove(); res(v); };
    ov.querySelectorAll("button[data-i]").forEach(b => b.onclick = () => done(buttons[+b.dataset.i].val));
    ov.onclick = e => { if (e.target === ov) done(null); };
    if (onOpen) onOpen(ov);
  });
}
const PAY_ICON = { transfer: "🏦", cash: "💶", card: "💳", credit: "💳", wallet: "📱", paypal: "🅿️", instant: "⚡", other: "🌐" };
/** Sind eigene Preise, Einträge oder Pakete vorhanden, vorher eine Datensicherung vorschlagen. true = weitermachen. */
async function suggestBackup() {
  const ind = K.individual(data.catalog).length, pk = (data.pakete || []).length;
  if (!ind && !pk) return true;
  const w = await choiceDialog("Erst eine Datensicherung machen?", `<p>Du hast schon Eigenes eingetragen: ${[ind ? ind + " eigene Preise oder Einträge im Katalog" : "", pk ? pk + " Pakete" : ""].filter(Boolean).join(" und ")}. Eine Datensicherung ist der sicherste Weg, nichts zu verlieren. Sie dauert einen Moment.</p>`,
    [{ label: "Sicherung jetzt herunterladen", cls: "", val: "backup" }, { label: "Weiter ohne Sicherung", val: "go" }, { label: "Abbrechen", val: null }]);
  if (!w) return false;
  if (w === "backup") { persistNow(); localStorage.setItem("erechnung-web-lastdl", String(Date.now())); S.download(S.TAG + "E-Rechnung-Daten.json", "application/json", S.exportJson(data)); toast("Sicherung heruntergeladen. Starte die Aktion danach noch einmal."); return false; }
  return true;
}
async function offerMerker(name, id) {
  const saved = K.findMerker(data.catalogMerker, name, id);
  if (!saved) return;
  const yes = await choiceDialog("Frühere Änderungen und Preise einspielen?", `<p>Für „${esc(name)}“ hast du schon einmal Preise und eigene Einträge gespeichert (${saved.length} Positionen). Sollen sie wieder eingespielt werden? Schon eingetragene Preise im Katalog bleiben dabei unverändert.</p>`, [{ label: "Ja, einspielen", cls: "", val: true }, { label: "Nein", val: false }]);
  if (!yes) return;
  const r = K.carry(data.catalog, saved, true);
  persistNow(); toast(`Eingespielt: ${r.prices} Preise, ${r.own} eigene Einträge`);
}
async function loadCatalog(file) {
  try {
    const o = await (await fetch(CATALOG_BASE + file)).json();
    if (o.format !== "e-rechnung-katalog") throw new Error("Falsches Dateiformat");
    const id = file.replace(/\.json$/, "");
    const items = o.positionen.map(c => ({ kat: c.kat || "910 Sonstiges", text: c.text, einheit: c.einheit || "C62", preis: +c.preis || 0, ust: c.ust ?? 19, nr: c.nr || "" }));
    const applyTypes = () => { if (Array.isArray(o.objekte)) { data.vehicleMode = o.objekte.includes("fahrzeug"); data.objTypes = o.objekte.filter(t => t !== "fahrzeug" && OB.objType(t)); data.objTypesInit = true; } };
    const same = data.catalog.length && ((data.catalogName || "").toLowerCase() === String(o.name).toLowerCase() || (data.catalogId && data.catalogId === id));
    if (data.catalog.length && !same) {
      const keep = structuredClone(data.catalog), [pt, pn] = K.preview(keep, items);
      const ind = K.individual(keep).length, pk = (data.pakete || []).length;
      if (ind || pk) {
        const w = await choiceDialog("Erst eine Datensicherung machen?", `<p>Du hast schon Eigenes eingetragen: ${[ind ? ind + " eigene Preise oder Einträge im Katalog" : "", pk ? pk + " Pakete" : ""].filter(Boolean).join(" und ")}. Preise und Einträge werden beim Wechsel gemerkt, Pakete bleiben erhalten. Eine Datensicherung ist trotzdem der sicherste Weg, nichts zu verlieren. Sie dauert einen Moment.</p>`,
          [{ label: "Sicherung jetzt herunterladen", cls: "", val: "backup" }, { label: "Trotzdem wechseln", val: "go" }, { label: "Abbrechen", val: null }]);
        if (!w) return;
        if (w === "backup") { persistNow(); localStorage.setItem("erechnung-web-lastdl", String(Date.now())); S.download(S.TAG + "E-Rechnung-Daten.json", "application/json", S.exportJson(data)); toast("Sicherung heruntergeladen. Wähle den Katalog danach noch einmal."); return; }
      }
      const choice = await choiceDialog("Katalog wechseln", `<p>Geladen ist schon ${data.catalogName ? "„" + esc(data.catalogName) + "“" : "ein anderer Katalog"} mit ${keep.length} Einträgen. Ein Unternehmen sollte nur einen Katalog nutzen, damit alle Positionen auf der Rechnung im selben Nummernsystem stehen.</p>
        <p>Soll er durch „${esc(o.name)}“ ersetzt werden? Deine Rechnungen und Pakete bleiben unverändert. Deine Preise und eigenen Einträge im bisherigen Katalog werden gemerkt. Wählst du ihn später wieder, kannst du sie einspielen.</p>
        <p><b>Mit meinen Preisen:</b> Eingetragene Preise, Einheiten und Steuersätze kommen in den neuen Katalog, wenn die Bezeichnung oder die Artikelnummer gleich ist. Bei dir wären das ${pt} Preise nach Bezeichnung und ${pn} nach Nummer. Die Nummer gilt nur dann als gleiche Leistung, wenn der neue Katalog dieselbe Nummerierung nutzt (z. B. eine neue Fassung desselben Katalogs). Bei einem Katalog für ein anderes Gewerbe lieber „Ohne Übernahme“ wählen. Eigene Einträge und Positionen mit Preis, die es dort nicht gibt, kommen in „950 Eigene Positionen“.</p>
        <p><b>Ohne Übernahme:</b> Der neue Katalog kommt unverändert.</p>`,
        [{ label: "Mit meinen Preisen", cls: "", val: "carry" }, { label: "Ohne Übernahme", val: "plain" }, { label: "Abbrechen", val: null }]);
      if (!choice) return;
      K.saveMerker(data.catalogMerker, data.catalogName, data.catalogId, keep);
      data.catalog = items; data.catalogName = o.name; data.catalogId = id; applyTypes();
      if (choice === "carry") { const r = K.carry(data.catalog, keep, false); toast(`Übernommen: ${r.prices} Preise, ${r.own} eigene Einträge`); }
      else toast(`Katalog „${o.name}“ geladen`);
      persistNow(); viewKatalog(); await offerMerker(o.name, id); viewKatalog(); return;
    }
    if (same) {
      applyTypes(); data.catalogName = o.name; data.catalogId = id;
      const r = K.update(data.catalog, items);
      persistNow(); toast(`${o.name}: ${r.fresh} neue Einträge, ${r.updated} aktualisiert, ${r.same} schon vorhanden${r.renumbered ? ", " + r.renumbered + " eigene neu nummeriert" : ""}`); viewKatalog(); return;
    }
    data.catalog = items; data.catalogName = o.name; data.catalogId = id; applyTypes();
    persistNow(); toast(`Katalog „${o.name}“ geladen`); viewKatalog(); await offerMerker(o.name, id); viewKatalog();
  } catch (e) { toast("Fehler: " + e.message); }
}

// ---- Einstellungen ----
function folderCard() {
  if (!F.supported()) return `<p>Dein Browser (z. B. Firefox, Safari oder ein Handy-Browser) darf nicht selbst in einen Ordner schreiben. So bleiben deine Daten trotzdem sicher:</p>
   <ol><li>Lege dir auf dem Gerät einen Ordner an, der <b>außerhalb des Browsers</b> liegt, z. B. <b>Dokumente/E-Rechnung</b>.</li>
   <li>Stelle im Browser ein, dass er beim Herunterladen nach dem Speicherort fragt (oder den Ordner als Download-Ordner festlegt).</li>
   <li>Lade regelmäßig, am besten nach jeder Arbeitssitzung, unten die Sicherung herunter und speichere sie in diesem Ordner.</li></ol>
   <p class="dim">Mit Chrome oder Edge am PC geht es automatisch.</p>`;
  return `<p class="dim"><b>Abgleich mit dem Handy:</b> Wählt die App denselben Ordner (z. B. in Google Drive, OneDrive oder Nextcloud) und du hier den synchronisierten Ordner am PC, dann gleichen beide ihre Daten über die Datei ab. Beim Öffnen der Seite und beim Zurückkehren zum Tab wird automatisch zusammengeführt. Nichts wird dabei gelöscht; ein hier gelöschter Beleg kann deshalb vom Handy wieder auftauchen.</p>
   <p class="dim">Wähle einmal einen Ordner auf deinem Rechner. Die Seite schreibt dann bei jeder Änderung die Datei <b>E-Rechnung-Daten.json</b> hinein.<br>
   Chrome erlaubt nicht den Ordner „Dokumente“ selbst, aber einen Unterordner: lege z. B. <b>Dokumente/E-Rechnung</b> an und wähle den.</p>
   <p>${folder ? `Aktueller Ordner: <b>${esc(folder.name)}</b> – ${folderOk ? `<span class="ok">aktiv</span>` : `<span class="warn">Zugriff muss erlaubt werden</span>`}` : "Noch kein Ordner gewählt."}</p>
   <div class="row"><button id="fpick">${folder ? "Anderen Ordner wählen …" : "Ordner wählen …"}</button>
   ${folder && !folderOk ? `<button class="sec" id="fperm">Zugriff erlauben</button>` : ""}
   ${folder && folderOk ? `<button class="sec" id="fnow">Jetzt speichern</button><button class="sec" id="fsync">Abgleichen</button><button class="sec" id="fread">Aus dem Ordner einlesen (ersetzt)</button>` : ""}
   ${folder ? `<button class="danger small" id="fdel">Ordner vergessen</button>` : ""}</div><p id="fmsg" class="dim"></p>`;
}
function bindFolderCard() {
  if (!F.supported()) return;
  const msg = t => { const m = $("#fmsg"); if (m) m.textContent = t; };
  $("#fpick").onclick = async () => { try { const h = await F.pick(); folder = h; folderOk = await F.hasPermission(h, true); if (folderOk) { await writeFolder(); status(true); toast("Sicherungsordner gewählt"); } viewSettings(); } catch (e) { if (e.name !== "AbortError") msg(e.name === "SecurityError" ? "Diesen Ordner erlaubt der Browser nicht (z. B. „Dokumente“ selbst). Lege einen Unterordner an, z. B. „E-Rechnung“, und wähle den." : "Fehler: " + e.message); } };
  const fp = $("#fperm"); if (fp) fp.onclick = async () => { folderOk = await F.hasPermission(folder, true); if (folderOk) await writeFolder(); status(true); viewSettings(); };
  const fn = $("#fnow"); if (fn) fn.onclick = async () => { await persistNow(); toast(folderOk ? "Im Ordner gespeichert" : "Ordner nicht beschreibbar"); };
  const fs = $("#fsync"); if (fs) fs.onclick = async () => { try { const r = await syncFolder(); toast(syncText(r)); viewSettings(); } catch (e) { toast("Fehler beim Abgleich: " + e.message); } };
  const fr = $("#fread"); if (fr) fr.onclick = async () => { try { const txt0 = await F.read(folder, FILE); const d = S.importJson(txt0); if (!confirm(`Aus dem Ordner einlesen? Enthalten: ${d.invoices.length} Belege, ${d.customers.length} Kunden. Die Daten hier werden ersetzt.`)) return; data = d; lastFolderText = txt0; await persistNow(); toast("Eingelesen"); viewSettings(); } catch (e) { msg("Keine lesbare Datei im Ordner: " + e.message); } };
  const fd = $("#fdel"); if (fd) fd.onclick = async () => { await F.forget(); folder = null; folderOk = false; folderMsg = ""; status(true); viewSettings(); };
}
function viewSettings() {
  app().innerHTML = `<h2>Einstellungen</h2>${lizenzCard()}<div class="card" id="firmcard"><h3 style="margin-top:0">Meine Firma</h3>${partyForm("company", "company")}
   <div class="row"><label>Logo für Belege:</label><input type="file" id="lg" accept="image/png,image/jpeg" style="max-width:260px">${logo() ? `<img src="${logo()}" style="height:36px;background:#fff;border-radius:4px"><button class="danger small" id="lgx">entfernen</button>` : ""}</div></div>
  <div class="card"><h3 style="margin-top:0">Voreinstellungen</h3><div class="grid">
   ${inp("prefix", "Rechnungsnummer beginnt mit")}${inp("payDays", "Zahlungsziel (Tage)", { t: "num", inputmode: "numeric" })}${inp("defaultVat", "Standard-USt (%)", { t: "num" })}
   ${sel("payMethod", "Standard-Zahlart", C.PAY_METHODS)}${inp("skontoPct", "Standard-Skonto (%)", { t: "num" })}${inp("skontoDays", "Skonto: Tage", { t: "num" })}</div>
   ${chk("kleinunternehmer", "Ich bin Kleinunternehmer nach § 19 UStG (keine Umsatzsteuer)")}</div>
  <div class="card"><h3 style="margin-top:0">Zusatzangaben zu Kunden und Rechnungen</h3><p class="dim">Hier legst du fest, was du zusätzlich festhalten willst, z. B. Fahrzeug, Immobilie, Pferd, Trauerfall oder Schadensfall. Die gewählten Angaben erscheinen bei Kunde und Beleg. Auf Rechnung und PDF steht nur der dafür vorgesehene Teil.</p>
   ${chk("vehicleMode", "Fahrzeuge (Kennzeichen, FIN, HSN/TSN, TÜV)")}${OB.OBJ_TYPES.map(t => `<label class="chk"><input type="checkbox" data-ot="${t.id}" ${data.objTypes.includes(t.id) ? "checked" : ""}>${esc(t.label)}</label>`).join("")}</div>
  <div class="card"><h3 style="margin-top:0">Sicherungsordner</h3>${folderCard()}</div>
  <div class="card">${folderOk ? `<details><summary style="cursor:pointer"><b>Weitere Möglichkeiten: manueller Austausch und Sicherung</b> <span class="dim" style="font-size:13px">(nicht nötig, solange der Sicherungsordner verbunden ist)</span></summary>` : ""}<h3 style="margin-top:0">Austausch mit dem Handy (ohne Datenverlust)</h3>
   <ol style="margin:4px 0 8px 18px"><li><b>Handy → PC:</b> In der App „Sicherung senden“ (z. B. per Telegram), am PC hier <b>„Vom Handy zusammenführen“</b> wählen. Es wird nichts ersetzt, beide Stände werden gemischt.</li>
   <li><b>PC → Handy:</b> Hier <b>„Für das Handy erstellen“</b>, die Datei per Telegram aufs Handy schicken und in der App unter <b>Wiederherstellen</b> öffnen (Passwort wie beim Erstellen).</li></ol>
   <p class="dim" style="font-size:13px">Wichtig: Immer erst Handy → PC, dann PC → Handy. So steckt in der Datei für das Handy beides. Löschungen werden nicht abgeglichen: ein hier gelöschter Beleg kommt vom Handy wieder.</p>
   <div class="row"><button id="mg">Vom Handy zusammenführen …</button><button class="sec" id="mk">Für das Handy erstellen (.erbackup)</button></div>
   <h4 style="margin:14px 0 4px">Weitere Möglichkeiten</h4><p class="dim" style="font-size:13px">Das Format der JSON-Datei ist dasselbe wie <b>E-Rechnung-Daten.json</b> der App.</p>
   <div class="row"><button class="sec" id="ex">Sicherung als JSON herunterladen</button><button class="sec" id="im">Sicherung einlesen (ersetzt alles) …</button><input type="file" id="imf" accept=".json,.erbackup,application/json,application/octet-stream" style="display:none"></div>
   <p class="dim" style="font-size:13px">Beim Einlesen mit „ersetzt alles“ werden alle jetzigen Daten in diesem Browser ersetzt.</p>${folderOk ? "</details>" : ""}</div>
  ${trashCard()}
  <div class="card"><h3 style="margin-top:0">Alles löschen</h3><button class="danger" id="wipe">Alle Daten in diesem Browser löschen</button></div>`;
  wire(app(), data, null); attachLetterScan($("#firmcard"), data.company, () => { persistNow(); viewSettings(); }, []);
  app().querySelectorAll("[data-ot]").forEach(cb => cb.onchange = () => { const id = cb.dataset.ot; data.objTypes = data.objTypes.filter(x => x !== id); if (cb.checked) data.objTypes.push(id); data.objTypesInit = true; persist(); });
  // Firmendaten auch in neuen Belegen: werden beim Anlegen kopiert
  bindFolderCard();
  $("#ex").onclick = () => { persistNow(); localStorage.setItem("erechnung-web-lastdl", String(Date.now())); S.download(S.TAG + "E-Rechnung-Daten.json", "application/json", S.exportJson(data)); toast("Sicherung heruntergeladen"); };
  $("#mk").onclick = async () => {
    const pw = prompt("Passwort für die Sicherung wählen (wie in der App, z. B. deine 6-stellige Zahl). Dieses Passwort brauchst du beim Wiederherstellen in der App."); if (!pw) return;
    if (prompt("Passwort zur Kontrolle nochmal eingeben:") !== pw) return toast("Die Passwörter stimmen nicht überein.");
    try {
      await persistNow(); const enc = new TextEncoder(), files = { "daten.json": enc.encode(S.exportJson(data)), "info.txt": enc.encode("E-Rechnung Sicherung (Web)\nErstellt " + Date.now()) };
      const lg = logo(); if (lg.startsWith("data:")) { const bin = atob(lg.split(",")[1]); files["logo.jpg"] = Uint8Array.from(bin, c => c.charCodeAt(0)); }
      const out = await ER.encryptErBackup(ER.zipStore(files), pw);
      S.download(`E-Rechnung-Sicherung-${C.today()}.erbackup`, "application/octet-stream", new Blob([out], { type: "application/octet-stream" }));
      toast("Datei erstellt. Schick sie aufs Handy und öffne sie in der App unter „Wiederherstellen“.");
    } catch (e) { toast("Fehler: " + e.message); }
  };
  let mergeMode = false;
  $("#im").onclick = () => { mergeMode = false; $("#imf").click(); };
  $("#mg").onclick = () => { mergeMode = true; $("#imf").click(); };
  $("#imf").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try {
      const buf = new Uint8Array(await f.arrayBuffer()); let d, logoData = null;
      if (ER.isErBackup(buf)) {
        let plain = null;
        for (let t = 1; t <= 3 && !plain; t++) {
          const pw = prompt((t === 1 ? "Das ist eine verschlüsselte Sicherung der App (.erbackup).\nBitte das Passwort eingeben, das du in der App für die Sicherung festgelegt hast." : `Passwort falsch (Versuch ${t - 1} von 3). Bitte nochmal eingeben.\nGroß- und Kleinschreibung zählt, Leerzeichen am Ende auch.`)); if (pw === null) return;
          plain = await ER.decryptErBackup(buf, pw);
        }
        if (!plain) return toast(`Passwort dreimal falsch oder die Datei ist beschädigt (Datei „${f.name}“, ${buf.length} Bytes, Kopf ${[...buf.slice(0, 5)].map(b => b.toString(16).padStart(2, "0")).join("")}, erwartet 4552424b01). Tipp: Die Sicherung kann in der App unter dem Passwort geöffnet werden, das dort bei „Sicherung“ gespeichert ist.`);
        const files = await ER.unzip(plain); if (!files["daten.json"]) return toast("In der Sicherung " + f.name + " fehlt die Datei daten.json (enthalten: " + Object.keys(files).join(", ") + ").");
        d = S.importJson(new TextDecoder().decode(files["daten.json"]));
        if (files["logo.jpg"]) { let bin = ""; for (const c of files["logo.jpg"]) bin += String.fromCharCode(c); logoData = "data:image/jpeg;base64," + btoa(bin); }
      } else d = S.importJson(new TextDecoder().decode(buf));
      let derived = 0;
      if (!d.customers.length && d.invoices.length) {
        const seen = new Set(); const list = [];
        for (const i of d.invoices) { const b = i.buyer; if (i.receipt || !b || !b.name) continue; const k = (b.name + "|" + b.zip).toLowerCase(); if (!seen.has(k)) { seen.add(k); list.push(structuredClone(b)); } }
        if (list.length && confirm(`In dieser Datei sind 0 gespeicherte Kunden, aber ${d.invoices.length} Belege mit ${list.length} verschiedenen Kunden. Sollen diese ${list.length} Kunden aus den Belegen angelegt werden?`)) { d.customers = list; derived = list.length; }
      }
      if (mergeMode) {
        const hasSync = d.sync && d.sync.meta && Object.keys(d.sync.meta).length;
        const r = hasSync ? (m => ({ data: m.data, newInv: m.stats.added, newCust: m.stats.removed, changedInv: m.stats.updated, changedCust: 0, sy: true }))(mergeSync(data, d)) : mergeData(data, d);
        if (!confirm(r.sy ? `Zusammenführen?\nNeu vom Handy: ${r.newInv}. Von dort aktualisiert (neuere Änderung gewinnt): ${r.changedInv}. Dort gelöscht, hier entfernt: ${r.newCust}. Gilt für Belege, Kunden, Firma, Katalog und Einstellungen.` : `Zusammenführen?\nNeu hinzu: ${r.newInv} Belege, ${r.newCust} Kunden. Geändert (die Version aus der Datei bzw. mit mehr Zahlungen/Mahnungen gewinnt): ${r.changedInv} Belege, ${r.changedCust} Kunden.\nNichts wird gelöscht.`)) return;
        data = r.data; if (logoData && !logo()) localStorage.setItem(S.LOGO, logoData); persistNow(); toast("Zusammengeführt"); viewSettings(); return;
      }
      const info = `Enthalten: ${d.invoices.length} Belege, ${d.customers.length} Kunden${derived ? " (aus den Belegen angelegt)" : ""}, ${d.catalog.length} Katalogpositionen, Firma: ${d.company.name || "nicht eingetragen"}.\nDie jetzigen Daten hier werden ersetzt. Fortfahren?`;
      if (!confirm("Sicherung einlesen?\n" + info)) return;
      data = d; if (logoData) localStorage.setItem(S.LOGO, logoData); persistNow(); toast("Sicherung eingelesen"); viewSettings();
    } catch (err) { toast("Fehler bei „" + f.name + "“ (" + Math.round(f.size / 1024) + " KB): " + (err instanceof SyntaxError ? "Das ist weder eine JSON-Sicherung (E-Rechnung-Daten.json) noch eine .erbackup-Datei." : err.message)); }
  };
  $("#lg").onchange = e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { localStorage.setItem(S.LOGO, r.result); viewSettings(); }; r.readAsDataURL(f); };
  const lx = $("#lgx"); if (lx) lx.onclick = () => { localStorage.removeItem(S.LOGO); viewSettings(); };
  document.querySelectorAll("[data-tr]").forEach(b => b.onclick = () => { if (restoreTrash(b.dataset.tr)) { persistNow(); toast("Zurückgeholt"); } else toast("Gibt es schon wieder."); viewSettings(); });
  $("#wipe").onclick = () => { if (confirm("Wirklich ALLE Daten in diesem Browser löschen? Das geht nicht rückgängig. Hast du eine Sicherung?")) { data = C.normalize(C.newData()); persistNow(); localStorage.removeItem(S.LOGO); go("start"); route(); } };
  bindLizenz();
}

window.addEventListener("beforeunload", () => S.save(data));
// Beim Zurückkehren zum Tab (z. B. nach der Arbeit am Handy) automatisch abgleichen, aber nie mitten in einer Eingabe
let autoBusy = false;
async function autoSync() {
  if (autoBusy || !folder || !folderOk || !/^#?(start|belege|mahnwesen|auswertung|eingang|kunden|katalog)?$/.test(location.hash)) return;
  autoBusy = true;
  try { const cur = await folderText(); if (cur && cur !== lastFolderText) { const r = await syncFolder(); if (r.newInv + r.newCust + r.changedInv + r.changedCust) { toast("Änderungen aus dem Ordner übernommen"); route(); } } } catch (e) {} finally { autoBusy = false; }
}
window.addEventListener("focus", autoSync);
// alle 30 Sekunden nachsehen, solange die Seite sichtbar ist
setInterval(() => { if (!document.hidden) autoSync(); }, 30000);
Promise.all([initFolder(), L.init()]).then(route);

// ---- Unternehmen (Profile) umschalten ----
function renderProf() {
  const sel = document.getElementById("prof"); if (!sel) return;
  const n = S.count(), act = S.active();
  let h = ""; for (let i = 0; i < n; i++) h += `<option value="${i}" ${i === act ? "selected" : ""}>${esc(i === act && data.company.name.trim() ? data.company.name.trim() : S.nameOf(i))}</option>`;
  h += `<option value="cfg">✎ Meine Firmenangaben bearbeiten</option>`;
  if (n < S.MAX) h += `<option value="neu">＋ Weiteres Unternehmen anlegen</option>`;
  if (n > 1) h += `<option value="weg">Zuletzt angelegtes entfernen …</option>`;
  sel.innerHTML = h;
  sel.onchange = () => {
    const v = sel.value; S.save(data);
    if (v === "cfg") { location.hash = "einstellungen"; renderProf(); return; }
    if (v === "neu") { if (!L.isPro()) { sel.value = String(act); return paywall("Mehrere Unternehmen gehören zur Vollversion."); } S.setCount(n + 1); S.setActive(n); }
    else if (v === "weg") { { const t = prompt("„" + S.nameOf(n - 1) + "“ wird mit allen Kunden, Belegen und dem Katalog entfernt (eine Kopie bleibt nur versteckt im Browser). Hast du eine Sicherung?\n\nZur Bestätigung tippe das Wort ENTFERNEN:"); if ((t || "").trim().toUpperCase() !== "ENTFERNEN") { sel.value = String(act); if (t !== null) toast("Nicht entfernt."); return; } } S.removeLast(); }
    else S.setActive(+v);
    location.hash = "start"; location.reload();
  };
}
renderProf();
