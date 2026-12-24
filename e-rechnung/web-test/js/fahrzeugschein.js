// Liest Kennzeichen, FIN, Erstzulassung, Hersteller/Modell, HSN/TSN, HU und Halter aus dem erkannten Text einer
// Zulassungsbescheinigung Teil I. Port von VehicleParser.kt (gleiche Regeln wie die Android-App).
const FIN = /^[A-HJ-NPR-Z0-9]{17}$/;
const DATE = /\b(\d{2})\s?[.,]\s?(\d{2})\s?[.,]\s?((?:19|20)\d{2})\b/;
const DATE2G = /(?<!\d)(\d{2})\s?[.,]\s?(\d{2})\s?[.,]?\s?((?:19|20)\d{2})(?!\d)/g;
const MAKE_LABEL = /(?:\bD\s?[.,]?\s?1\b|\bMarke\b|\bHersteller\b)\s*[:.\-]?\s*(.*)/i;
const MODEL_LABEL = /(?:\bD\s?[.,]?\s?3\b|Handelsbezeichnung)\s*[:.\-]?\s*(.*)/i;
const STOP = /^(typ|variante|version|fahrzeug|amtliches|kennzeichen|tag|halter|name|anschrift|zulassung|hersteller|d\.?\s?[0-9]|e\b|[a-z]\.?\s?[0-9]\b)/i;
const CODES = new Set("A AA AB AC AE AIC AK AM AN AP AS AUR AW AZ B BA BAD BB BC BI BIR BIT BL BM BN BO BOR BOT BRA BS BT BZ C CA CB CE CHA CLP CO COC COE CUX CW D DA DAH DAN DAU DB DD DE DEG DEL DGF DH DL DLG DN DO DON DU DÜW E EA EBE ED EF EI EL EM EMD EMS EN ER ERB ES ESW EU F FB FD FDS FF FG FL FN FO FR FRG FS FT FÜ G GAP GE GER GF GG GI GL GM GN GOA GP GR GS GT GÜ GZ H HA HAL HAM HAS HB HBN HD HDH HE HEF HEI HEL HER HF HG HH HI HL HM HN HO HOL HOM HP HR HRO HS HSK HST HU HV HVL HX HZ IGB IK IL IN IZ J JL K KA KB KC KE KEH KF KG KH KI KL KLE KM KN KO KR KS KT KU KÜN KW KYF L LA LAU LB LD LDK LDS LER LEV LG LI LIF LIP LL LM LÖ LOS LU LWL M MA MB MD ME MEI MG MH MI MIL MK MKK ML MM MN MOL MOS MQ MR MS MSP MST MTK MÜ MÜR MW MYK MZ MZG N NB ND NDH NE NEA NEB NES NEU NF NI NK NM NMS NOH NOM NR NU NVP NW NWM OA OAL OB OD OE OF OG OH OHA OHV OHZ OK OL OPR OS OSL OVL OZ P PA PAF PAN PB PCH PE PF PI PIR PL PLÖ PM PN PR PS R RA RD RE REG RG RH RL RO ROW RP RPL RS RT RU RV RW RZ S SB SBK SC SDL SE SG SH SHA SHG SI SIG SIM SK SL SLF SLK SLS SM SN SO SOK SON SP SPN SR ST STA STD SU SÜW SW SWA SZ TBB TF TG THL TIR TO TÖL TR TS TÜ TUT UE UH UL UM UN V VB VEC VER VIE VK VR VS W WAF WAK WB WE WEN WES WF WHV WI WIL WL WM WN WND WO WOB WST WT WTM WUG WUN WÜ WW WZL Y Z ZI ZW".split(" "));
const BAD = new Set(["DE", "EU", "TEIL", "TYP", "NR", "TAG", "AM", "ZU", "UND", "DER", "DIE", "DAS", "VON", "FÜR", "BEI", "MIT", "KG", "KW", "CM", "MM", "NO"]);

const isLetter = c => /\p{L}/u.test(c), isDigit = c => /\d/.test(c);
const nLetters = s => [...s].filter(isLetter).length;
const unglue = s => s.replace(/^[a-zäöüß]{2,3}(?=[A-ZÄÖÜ])/, "");
const clean = s => unglue(s.trim()).replace(/^[:.\- ]+|[:.\- ]+$/g, "").replace(/\s+/g, " ");
const segments = text => text.split(/\r\n|\n|\r/).flatMap(l => l.split(/\s{2,}/)).map(s => s.trim()).filter(Boolean);
const minBy = (arr, f) => arr.reduce((b, x) => (b === undefined || f(x) < f(b) ? x : b), undefined);
const tc = w => w === w.toUpperCase() ? w.toLowerCase().split(" ").map(x => x.split("-").map(y => y ? y[0].toUpperCase() + y.slice(1) : y).join("-")).join(" ") : w;
const cmpArr = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
const count = v => [v.plate, v.fin, v.ez, v.make, v.hsn, v.tsn, v.hu].filter(x => x && x.trim()).length + (v.holder ? 1 : 0);

export function parseFahrzeugschein(text) {
  const segs = segments(text);
  const kz = segs.findIndex(s => /kennzeichen/i.test(s)), zb = segs.findIndex(s => /bescheinigung/i.test(s));
  const prefRev = (kz >= 0 && zb >= 0 && kz < zb) || (zb > segs.length * 0.6);
  const a = parseWith(text, false), b = parseWith(text, true);
  const q = v => count(v) + (v.make.trim().includes(" ") ? 1 : 0);
  return q(b) > q(a) ? b : q(a) > q(b) ? a : prefRev ? b : a;
}

function parseWith(text, rev) {
  let lines = segments(text); if (rev) lines = lines.reverse();
  const up = lines.map(l => l.toUpperCase());

  let fin = "";
  const finOk = t => FIN.test(t) && [...t].filter(isDigit).length >= 4 && nLetters(t) >= 4 && !t.includes("ZULASSUNG");
  outer: for (const l of up) {
    const toks = l.split(/\s+/).filter(Boolean);
    for (const t of toks) if (finOk(t)) { fin = t; break outer; }
    for (let i = 0; i < toks.length - 1; i++) { const t = toks[i] + toks[i + 1]; if (finOk(t)) { fin = t; break outer; } }
  }
  if (!fin) outer2: for (const l of up) for (const t of l.split(/\s+/)) {
    if (t.length === 16 && /^[A-HJ-NPR-Z0-9]{16}$/.test(t) && [...t].filter(isDigit).length >= 4 && nLetters(t) >= 4 && t.startsWith("W")) { fin = t; break outer2; }
  }

  let ez = "";
  for (let i = 0; i < lines.length; i++) if (/erstzulassung/i.test(lines[i])) {
    const m = DATE.exec(lines[i]) || (lines[i + 1] !== undefined ? DATE.exec(lines[i + 1]) : null);
    if (m) { ez = `${m[1]}.${m[2]}.${m[3]}`; break; }
  }
  let ezIdx = -1;
  if (!ez) {
    const fiIdx = up.findIndex(x => fin && x.replace(/ /g, "").includes(fin));
    const cs = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (l.includes("*") || /zul.{1,2}ssig|emission|\btag\b|ausgewiesen|datum|richtlinie|ausn\b|\bart\b/i.test(l)) continue;
      for (const m of l.matchAll(DATE2G)) { const d = +m[1], mo = +m[2], y = +m[3]; if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y >= 1950 && y <= 2100) cs.push({ idx: i, y, mo, d }); }
    }
    const pick = fiIdx >= 0 ? cs.reduce((b, c) => (!b || cmpArr([Math.abs(c.idx - fiIdx), c.y, c.mo, c.d], [Math.abs(b.idx - fiIdx), b.y, b.mo, b.d]) < 0 ? c : b), null)
      : cs.reduce((b, c) => (!b || cmpArr([c.y, c.mo, c.d], [b.y, b.mo, b.d]) < 0 ? c : b), null);
    if (pick) { ez = `${String(pick.d).padStart(2, "0")}.${String(pick.mo).padStart(2, "0")}.${String(pick.y).padStart(4, "0")}`; ezIdx = pick.idx; }
  }
  let hsn = "", tsn = "";
  if (ezIdx >= 0) for (const dlt of [1, -1, 2, -2, 3, -3]) {
    const l = up[ezIdx + dlt]; if (l === undefined) continue;
    if (DATE.test(l)) continue;
    const m = /(?<![A-Z0-9.,/])(\d{4})(?!\d)(?![.,/]\d)\s?([A-Z]{3})?/.exec(l.replace(/\b[A-Z]\b/g, " ")); if (!m) continue;
    if (m[1].startsWith("19") || (m[1].startsWith("20") && dlt < -2)) continue;
    hsn = m[1]; if (m[2] && m[2].length === 3 && new Set(m[2]).size > 1) tsn = m[2]; break;
  }
  const tokAfter = (i, label, tok) => {
    const l = up[i], m = label.exec(l), tail = m ? l.substring(m.index + m[0].length) : l, t = tok.exec(tail);
    if (t) return t[1];
    const nx = up[i + 1]; const t2 = nx !== undefined ? tok.exec(nx) : null; return t2 ? t2[1] : "";
  };
  for (let i = 0; i < up.length; i++) {
    if (!hsn && /\b2\.?1\b|HSN|HERSTELLERSCHL/.test(up[i])) hsn = tokAfter(i, /(HERSTELLERSCHL\S*|HSN|\b2\.?1\b)/, /^\s*(\d{4})(?![A-Z0-9])/);
    if (!tsn && /\b2\.?2\b|TSN|TYPSCHL/.test(up[i])) { const t = tokAfter(i, /(TYPSCHL\S*|TSN|\b2\.?2\b)/, /^\s*([A-Z0-9]{3})(?![A-Z0-9])/); tsn = [...t].some(isLetter) ? t : ""; }
  }
  if (!hsn) for (const l of up) {
    const dm = DATE.exec(l); if (!dm) continue;
    const toks = l.substring(dm.index + dm[0].length).split(/[\s*]+/).filter(t => t && !["21", "2.1", "22", "2.2", "2,1", "2,2"].includes(t));
    const h = toks[0]; if (!h) continue;
    if (/^\d{4}$/.test(h)) {
      hsn = h;
      if (!tsn) { const t = toks[1]; if (t && /^[A-Z0-9]{3}$/.test(t) && [...t].some(isLetter) && ![...t].every(c => c === "0")) tsn = t; }
      break;
    }
  }
  if (!hsn || !tsn) for (const l of up) {
    if (DATE.test(l)) continue;
    const m = /(?<![A-Z0-9])(\d{4}) ([A-Z]{2}[A-Z0-9]|[A-Z][0-9]{2}|[0-9][A-Z]{2})(?![A-Z0-9])/.exec(l); if (!m) continue;
    if (!hsn) hsn = m[1]; if (!tsn) tsn = m[2]; break;
  }

  let hu = "";
  const HUX = /(?<![\d.])(0[1-9]|1[0-2])\s?[./]?\s?(20\d{2})(?!\d)/;
  for (let i = 0; i < lines.length; i++) if (/n.{1,3}chste\s*hu|\bHU\b|monat\s*und\s*jahr|chste/i.test(lines[i])) {
    let m = null; for (let k = i; k <= Math.min(i + 2, lines.length - 1) && !m; k++) m = HUX.exec(lines[k]);
    if (m) { hu = `${m[1]}/${m[2]}`; break; }
  }
  if (!hu) { const m = HUX.exec(text); if (m) hu = `${m[1]}/${m[2]}`; }

  // Kennzeichen
  const labelIdx = lines.map((_, i) => i).filter(i => /kennzeichen/i.test(lines[i]) || /amtliches/i.test(lines[i]));
  const norm = l => { let t = l.toUpperCase(); if (fin) t = t.split(fin).join(" "); return t.replace(/[^A-ZÄÖÜ0-9]+/g, " ").trim(); };
  const PL = /(?<![A-Z0-9ÄÖÜ])([A-ZÄÖÜ]{1,3}) ?([A-Z]{1,2}) ?(\d{1,4}) ?([EH])?(?![A-Z0-9ÄÖÜ])/g;
  let best = "", bestScore = -1; const cands = new Map();
  const offer = (p, sc) => { if (sc > (cands.has(p) ? cands.get(p) : -1)) cands.set(p, sc); if (sc > bestScore) { bestScore = sc; best = p; } };
  const nearTo = i => labelIdx.length ? Math.min(...labelIdx.map(x => Math.abs(x - i))) : 99;
  for (let i = 0; i < lines.length; i++) for (let variant = 0; variant <= 1; variant++) {
    let src;
    if (variant === 0) src = norm(lines[i]); else if (i + 1 < lines.length) src = norm(lines[i] + " " + lines[i + 1]); else continue;
    if (!src) continue;
    const lineHasDate = DATE.test(lines[i]);
    for (const m of src.matchAll(PL)) {
      const a1 = m[1], b1 = m[2], n1 = m[3], e1 = m[4] || "";
      if (["M", "N", "L", "O", "T"].includes(b1) && n1.length === 1 && n1 >= "1" && n1 <= "3") continue;
      if (a1.length + b1.length + n1.length < 4 || BAD.has(a1) || BAD.has(b1) || n1.startsWith("0")) continue;
      if (lineHasDate && !labelIdx.some(x => Math.abs(x - i) <= 3)) continue;
      const rest = src.split(m[0]).join(" ").trim().length;
      let score = 1; const near = nearTo(i);
      if (near === 0) score += 8; else if (near <= 3) score += 10 - near;
      if (rest <= 3) score += 4; else if (rest <= 12) score += 1;
      if (m.index === 0) score += 1;
      score += Math.min(n1.length, 3);
      if (variant === 1) score += (m.index === 0 && /^[A-ZÄÖÜ]{1,3}$/.test(norm(lines[i]))) ? 4 : -1;
      if (CODES.has(a1)) score += 5;
      const rel = i / Math.max(lines.length, 1);
      if (near > 3) { if (i < 3) score -= 3; else if (rel >= 0.2 && rel <= 0.7) score += 2; }
      offer(`${a1}-${b1} ${n1}${e1}`, score);
    }
    if (variant === 0) { const m = /^[DA] ([A-ZÄÖÜ]{1,3}) ([A-Z]{1,2}) ?(\d{1,4}) ?([EH])?$/.exec(src);
      if (m) { const sc = 12 + (labelIdx.some(x => Math.abs(x - i) <= 3) ? 4 : 0); offer(`${m[1]}-${m[2]} ${m[3]}${m[4] || ""}`, sc + (CODES.has(m[1]) ? 5 : 0)); } }
  }
  {
    const ns = /^([A-ZÄÖÜ]{2,6})(\d{1,4})([EH])?$/;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes("/")) continue;
      for (const tok of lines[i].toUpperCase().split(/[^A-ZÄÖÜ0-9]+/)) {
        const m = ns.exec(tok); if (!m) continue;
        const letters = m[1], n = m[2];
        if (n.startsWith("0") || tok === fin) continue;
        for (let pl = 3; pl >= 1; pl--) {
          const rl = letters.length - pl; if (rl < 1 || rl > 2) continue;
          const a = letters.substring(0, pl), b = letters.substring(pl);
          if (CODES.has(a) && !BAD.has(a) && !BAD.has(b)) { offer(`${a}-${b} ${n}${m[3] || ""}`, 14 + (nearTo(i) <= 3 ? 6 : 0) + (i < 3 ? -4 : 0)); break; }
        }
      }
    }
  }
  const plate = best;
  const plates = [...cands.entries()].sort((x, y) => y[1] - x[1]).map(e => e[0]).slice(0, 6);

  // Hersteller und Modell
  const after = rx => {
    for (let i = 0; i < lines.length; i++) {
      const m = rx.exec(lines[i]); if (!m) continue;
      let v = clean(m[1]); if (!v) v = clean(lines[i + 1] || "");
      if (v && !STOP.test(v)) return v;
    }
    return "";
  };
  let make = "", model = "";
  (() => {
    const fi = up.findIndex(x => fin && x.replace(/ /g, "").includes(fin)); if (fi < 0) return;
    const nm = sx => {
      const toks = sx.split(" ").filter(Boolean); let s0 = 0; while (s0 < toks.length && toks[s0].length <= 2) s0++;
      const t = clean(toks.slice(s0).join(" "));
      return nLetters(t) >= 4 && ![...t].some(isDigit) && !STOP.test(t) && !/identifizierung/i.test(t) && !t.includes("(") ? t : "";
    };
    let mi = -1;
    for (const d of [1, 2, 3, -1, -2]) { const c = lines[fi + d] !== undefined ? nm(lines[fi + d]) : ""; if (c) { make = c.split(",")[0]; mi = fi + d; break; } }
    if (mi < 0) return;
    const key = make.toUpperCase().slice(0, 5);
    for (let k = mi + 1; k < Math.min(mi + 40, lines.length); k++) {
      const sx = up[k];
      if ((sx.startsWith(key) && lines[k] !== lines[mi]) || /\([A-Z]\)\s*$/.test(sx)) {
        let j = k - 1; while (j > mi && nLetters(lines[j]) < 2) j--;
        if (j > mi) {
          const ws = lines[j].split(" "); let s0 = 0; while (s0 < ws.length && ws[s0].length <= 2 && ws[s0] && ws[s0][0] === ws[s0][0].toLowerCase() && ws[s0][0] !== ws[s0][0].toUpperCase()) s0++;
          const cand = clean(ws.slice(s0).join(" "));
          if (cand && cand.toLowerCase() !== make.toLowerCase() && !(/^[A-Z0-9]{8,}$/.test(cand.toUpperCase()) && [...cand].some(isDigit))) model = cand;
        }
        break;
      }
    }
  })();
  if (!make) make = after(MAKE_LABEL);
  if (!model) model = after(MODEL_LABEL);
  if (fin && !make) {
    const fi = up.findIndex(x => x.replace(/ /g, "").includes(fin));
    if (fi >= 0) {
      const seq = lines.slice(fi + 1, fi + 11).map(x => clean(x.replace(/^(D\s?[.,]?\s?[123]|E)\b\s*[:.\-]?/i, "").replace(/(\s+\d{1,4})+$/, ""))).filter(x => nLetters(x) >= 2);
      if (!make) { const f = seq.find(x => !STOP.test(x) && ![...x].some(isDigit)); if (f) make = f; }
      if (!model) {
        const mk = make.split(",")[0].slice(0, 6).toUpperCase();
        let stop = seq.findIndex(x => x.toUpperCase().startsWith(mk) && x !== make && make); if (stop < 0) stop = seq.length;
        const cs = seq.slice(0, stop).slice(1).filter(w => ![...w].some(isDigit) && w.length >= 2 && w.length <= 24 && !STOP.test(w) && !/identifizierung/i.test(w));
        if (cs.length) model = cs[cs.length - 1];
      }
    }
  }
  make = make.split(",")[0].trim();
  let code = "";
  for (let i = 0; i < lines.length; i++) if (/\bD\s?[.,]?\s?1\b/i.test(lines[i])) {
    const nxt = lines.slice(i + 1, i + 3).map(x => clean(x.replace(/^D\s?[.,]?\s?2\b\s*[:.\-]?/i, "")));
    code = nxt.find(x => x.length >= 2 && x.length <= 4 && [...x].some(isDigit) && [...x].some(isLetter) && !x.includes(" ") && !STOP.test(x) && x.toLowerCase() !== model.toLowerCase()) || "";
    break;
  }
  const full = ([make, model].filter(Boolean).join(" ") + (code && make ? ` (${code})` : "")).slice(0, 60);
  return { plate, fin, ez, make: full, plates, hsn, tsn, hu, holder: holder(lines) || holderLoose(lines, plate, full) };
}

const AUTH = /landkreis|landratsamt|stadt\b|gemeinde|zulassung|straßenverkehr|bürgerservice|behörde|amt\b|kfz-|kreis|regierung|polizei|tüv|dekra|prüf/i;
const LABELC = /^\s*(?:C\.?\s?1\.?\s?[123]?|C\.?\s?2\.?\s?[123]?)\s*[:.\-]?\s*/i;
const COMPANY = /gmbh|\bkg\b|\bug\b|\bag\b|e\.\s?k|gbr|\bohg\b|\bse\b|\bco\b|verein|stiftung|firma/i;
const CLEANLABEL = /^(name|vornamen?(?:\s*\(n\))?|anschrift|halter|name oder firmenname|c\.?\s?1\.?\s?[123])\b[:.\- ]*/i;

function holder(lines) {
  const zipRx = /^(?:D[- ]?)?(\d{5})\s*([A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß .\-/()]{1,40})$/;
  const labelish = /(name|firmen|vorn|ansch|c\.?\s?1\.?\s?[123]|c1:|ci\s|nr\.?$|halter)/i;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].replace(LABELC, "").trim(), m = zipRx.exec(l); if (!m) continue;
    if (i < 2) continue;
    let auth = false; for (let k = Math.max(0, i - 4); k <= i; k++) if (AUTH.test(lines[k])) auth = true; if (auth) continue;
    let si = i - 1;
    while (si >= 0 && labelish.test(lines[si]) && !/\d/.test(lines[si].replace(/c\.?\s?1[.:]?\s?\d/gi, ""))) si--;
    if (si < 1) continue;
    let street = lines[si].replace(LABELC, "").replace(CLEANLABEL, "").trim();
    street = street.replace(/(\p{L}\.?)(\d)/gu, "$1 $2");
    if (!/\p{L}.*\d/u.test(street) || street.length < 4) continue;
    const names = []; let k = si - 1;
    while (k >= 0 && names.length < 2 && si - k <= 10) {
      const raw = lines[k];
      if (labelish.test(raw) && nLetters(raw) < 24 && !/^[A-ZÄÖÜa-zäöüß\- ]{3,30}$/.test(raw)) { k--; continue; }
      const t = raw.replace(LABELC, "").replace(CLEANLABEL, "").trim();
      if (nLetters(t) < 3) { k--; continue; }
      if ([...t].some(isDigit) || AUTH.test(t) || /zulassungsbescheinigung/i.test(t)) break;
      if (labelish.test(t)) { k--; continue; }
      names.unshift(t); k--;
    }
    if (!names.length) continue;
    const name = names.length === 2 && !COMPANY.test(names.join(" ")) ? tc(names[1]) + " " + tc(names[0]) : names.map(tc).join(" ");
    return { name, street: tc(street.replace(/\s+/g, " ")), zip: m[1], city: tc(m[2].trim()) };
  }
  return null;
}

function holderLoose(lines, plate, vehicle) {
  const cityRx = /^\p{L}[\p{L} .\-]{2,30}$/u;
  let zi = -1, zip = "", city = "";
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].replace(LABELC, "").trim();
    let auth = false; for (let k = Math.max(0, i - 4); k <= i; k++) if (AUTH.test(lines[k])) auth = true; if (auth) continue;
    const m = /^(?:D[- ]?)?(\d{5})\s+(\p{L}[\p{L} .\-]{2,30})$/u.exec(l);
    if (m) { zip = m[1]; city = m[2]; zi = i; }
    if (zi < 0 && /^\d{5}$/.test(l)) {
      const c = [i + 1, i - 1].find(k => lines[k] !== undefined && cityRx.test(lines[k].trim()));
      if (c !== undefined) { zip = l; city = lines[c].trim(); zi = i; }
    }
    if (zi >= 0) break;
  }
  if (zi < 0) return null;
  const pl = plate.replace(/[^\p{L}\p{N}]/gu, "").toUpperCase();
  const streetRx = /^\p{L}[\p{L} .\-]{2,}\s\d{1,4}\s?[a-zA-Z]?$/u;
  const sis = lines.map((_, i) => i).filter(i => streetRx.test(lines[i]) && nLetters(lines[i]) >= 4 && lines[i].replace(/[^\p{L}\p{N}]/gu, "").toUpperCase() !== pl);
  const si = minBy(sis, i => Math.abs(i - zi)); if (si === undefined) return null;
  const street = lines[si].replace(/\s+/g, " ");
  const bad = new Set(["limousine", "diesel", "benzin", "schwarz", "deutschland", "bundesrepublik", "gemeinschaft", "europäische", "europaische", "europäishe", "fahrzeugschein", "teil", "zulassungsbescheinigung", "datum", "kombi", "stufenheck", "gelb", "weiß", "weiss", "blau", "rot", "grau", "silber", "grün", "braun"]);
  const labelRx = /name|firmen|vorn|vama|vonam|ansch|oder|monat|jahr|nächste|nãdh|\bHU\b|datum|fahrz|kennz|\bOT\b/i;
  const vehLow = vehicle.toLowerCase();
  const nameRx = /^\p{Lu}[\p{L}'\-]+(\s\p{Lu}[\p{L}'\-]+){0,2}$/u;
  const cands = lines.map((_, i) => i).filter(i => {
    const t = lines[i].trim();
    return nameRx.test(t) && t !== t.toUpperCase() && nLetters(t) >= 3 && !labelRx.test(t) && !bad.has(t.toLowerCase()) && !t.split(" ").some(w => bad.has(w.toLowerCase())) &&
      city.toLowerCase() !== t.toLowerCase() && !vehLow.includes(t.toLowerCase()) && !AUTH.test(t) && t.length <= 30;
  });
  if (!cands.length) return null;
  const labName = lines.findIndex(x => /name\s*oder|firmenn/i.test(x)), labVor = lines.findIndex(x => /vorn|vama|vonam/i.test(x));
  const nearest = (to, not) => minBy(cands.filter(c => !not.includes(c)), c => Math.abs(c - to));
  let sur, giv;
  if (labName >= 0 && labVor >= 0) { sur = nearest(labName, []); giv = nearest(labVor, sur === undefined ? [] : [sur]); }
  else { sur = nearest(si, []); giv = nearest(si, sur === undefined ? [] : [sur]); }
  if (sur === undefined) return null;
  const sn = lines[sur].trim(), gn = giv !== undefined ? lines[giv].trim() : null;
  const name = gn === null ? tc(sn) : COMPANY.test(`${sn} ${gn}`) ? tc(sn) + " " + tc(gn) : sn.includes(" ") && !gn.includes(" ") ? tc(sn) + " " + tc(gn) : tc(gn) + " " + tc(sn);
  return { name, street: tc(street), zip, city: tc(city.trim()) };
}
