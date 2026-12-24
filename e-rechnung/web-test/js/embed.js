// Macht aus einem jsPDF-PDF ein ZUGFeRD-/Factur-X-PDF (PDF/A-3b-Aufbau): XML als Anhang, Farbprofil, XMP-Metadaten.
// Port von PdfEmbed.kt; das Original-PDF bleibt unverändert, die Ergänzung folgt als inkrementelles Update.
const lat = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
const toLat = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; };
const pad = (n, w) => String(n).padStart(w, "0");
const hex = u8 => [...u8].map(b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
const escXml = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Gibt das neue PDF (Uint8Array) zurück oder null, wenn die Struktur nicht passt. */
export async function embedFacturX(pdf, xmlText, icc, title = "Rechnung", conformance = "EN 16931", fileName = "factur-x.xml") {
  try {
    const xml = new TextEncoder().encode(xmlText);
    const txt = toLat(pdf);
    const sx = txt.lastIndexOf("startxref"); if (sx < 0) return null;
    const prev = parseInt(txt.substring(sx + 9).trim().split(/\r?\n/)[0].trim(), 10);
    const tr = txt.lastIndexOf("trailer"); if (tr < 0) return null;
    const trailer = txt.substring(tr, sx);
    const size = +(/\/Size\s+(\d+)/.exec(trailer) || [])[1]; const root = +(/\/Root\s+(\d+)\s+(\d+)\s+R/.exec(trailer) || [])[1];
    if (!size || !root) return null;
    const info = (/\/Info\s+(\d+)\s+(\d+)\s+R/.exec(trailer) || [""])[0];
    const idOld = (/\/ID\s*\[[^\]]*\]/.exec(trailer) || [null])[0];
    const m = new RegExp("(?:^|[\\r\\n])" + root + "\\s+0\\s+obj\\s*(<<[\\s\\S]*?>>)\\s*endobj").exec(txt); if (!m) return null;
    let cat = m[1]; if (!cat.startsWith("<<") || !cat.endsWith(">>")) return null;
    cat = cat.slice(2, -2).replace(/\/AF\s*\[[^\]]*\]/, "").replace(/\/Metadata\s+\d+\s+\d+\s+R/, "").replace(/\/OutputIntents\s*\[[^\]]*\]/, "");
    if (/\/Names\s*<</.test(cat) || /\/Names\s+\d+\s+\d+\s+R/.test(cat)) return null;

    const now = new Date(), z = v => pad(v, 2);
    const pdfDate = `D:${now.getUTCFullYear()}${z(now.getUTCMonth() + 1)}${z(now.getUTCDate())}${z(now.getUTCHours())}${z(now.getUTCMinutes())}${z(now.getUTCSeconds())}Z`;
    const xmpDate = `${now.getUTCFullYear()}-${z(now.getUTCMonth() + 1)}-${z(now.getUTCDate())}T${z(now.getUTCHours())}:${z(now.getUTCMinutes())}:${z(now.getUTCSeconds())}Z`;
    const nEmb = size, nSpec = size + 1, nXmp = size + 2, nIcc = size + 3, nOi = size + 4;

    const chunks = [pdf]; let pos = pdf.length; const offsets = new Map();
    const push = u8 => { chunks.push(u8); pos += u8.length; };
    if (pdf.length && pdf[pdf.length - 1] !== 10) push(lat("\n"));
    const obj = (n, body) => { offsets.set(n, pos); push(lat(`${n} 0 obj\n`)); push(body); push(lat("\nendobj\n")); };
    const stream = (dict, data) => { const head = lat(`<< ${dict} /Length ${data.length} >>\nstream\n`); const out = new Uint8Array(head.length + data.length + 10); out.set(head, 0); out.set(data, head.length); out.set(lat("\nendstream"), head.length + data.length); return out; };

    obj(nEmb, stream(`/Type /EmbeddedFile /Subtype /text#2Fxml /Params << /Size ${xml.length} /ModDate (${pdfDate}) >>`, xml));
    obj(nSpec, lat(`<< /Type /Filespec /F (${fileName}) /UF (${fileName}) /AFRelationship /Alternative /Desc (Rechnungsdaten) /EF << /F ${nEmb} 0 R /UF ${nEmb} 0 R >> >>`));
    const prop = (name, desc) => `<rdf:li rdf:parseType="Resource"><pdfaProperty:name>${name}</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>${desc}</pdfaProperty:description></rdf:li>`;
    const xmp = '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>\n' +
      '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n' +
      '<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>3</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>\n' +
      `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${escXml(title)}</rdf:li></rdf:Alt></dc:title><dc:creator><rdf:Seq><rdf:li>E-Rechnung</rdf:li></rdf:Seq></dc:creator></rdf:Description>\n` +
      '<rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdf:Producer>E-Rechnung</pdf:Producer></rdf:Description>\n' +
      `<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreatorTool>E-Rechnung</xmp:CreatorTool><xmp:CreateDate>${xmpDate}</xmp:CreateDate><xmp:ModifyDate>${xmpDate}</xmp:ModifyDate></rdf:Description>\n` +
      `<rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#"><fx:DocumentType>INVOICE</fx:DocumentType><fx:DocumentFileName>${fileName}</fx:DocumentFileName><fx:Version>1.0</fx:Version><fx:ConformanceLevel>${conformance}</fx:ConformanceLevel></rdf:Description>\n` +
      '<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">' +
      '<pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource"><pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>' +
      '<pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI><pdfaSchema:prefix>fx</pdfaSchema:prefix>' +
      '<pdfaSchema:property><rdf:Seq>' + prop("DocumentFileName", "Name der eingebetteten XML-Datei") + prop("DocumentType", "INVOICE") +
      prop("Version", "Version der Factur-X-Rechnungsdaten") + prop("ConformanceLevel", "Konformitaetsstufe der Rechnungsdaten") +
      '</rdf:Seq></pdfaSchema:property></rdf:li></rdf:Bag></pdfaExtension:schemas></rdf:Description>\n' +
      '</rdf:RDF></x:xmpmeta>\n<?xpacket end="w"?>';
    obj(nXmp, stream("/Type /Metadata /Subtype /XML", new TextEncoder().encode(xmp)));
    obj(nIcc, stream("/N 3", icc));
    obj(nOi, lat(`<< /Type /OutputIntent /S /GTS_PDFA1 /OutputConditionIdentifier (sRGB) /Info (sRGB) /RegistryName (http://www.color.org) /DestOutputProfile ${nIcc} 0 R >>`));
    obj(root, lat(`<<${cat} /AF [${nSpec} 0 R] /Names << /EmbeddedFiles << /Names [(${fileName}) ${nSpec} 0 R] >> >> /Metadata ${nXmp} 0 R /OutputIntents [${nOi} 0 R] >>`));

    const xrefPos = pos;
    const nums = [...offsets.keys()].sort((a, b) => a - b);
    let sb = "xref\n"; let i = 0;
    while (i < nums.length) {
      let j = i; while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
      sb += `${nums[i]} ${j - i + 1}\n`;
      for (let k = i; k <= j; k++) sb += `${pad(offsets.get(nums[k]), 10)} 00000 n \n`;
      i = j + 1;
    }
    let id = idOld;
    if (!id) { const buf = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(now.getTime()) + title + pdf.length))); const h = hex(buf.subarray(0, 16)); id = `/ID [<${h}> <${h}>]`; }
    sb += `trailer\n<< /Size ${size + 5} /Root ${root} 0 R /Prev ${prev} ${info} ${id} >>\nstartxref\n${xrefPos}\n%%EOF\n`;
    push(lat(sb));
    const out = new Uint8Array(pos); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
    return out;
  } catch (e) { return null; }
}
