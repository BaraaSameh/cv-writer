/* ===========================================================
   import.js — one entry point: a File in, a document + a report out.
   Everything runs in the browser. Nothing is uploaded anywhere.
   =========================================================== */

import { pdfToLines } from "./pdftext.js";
import { docxToLines } from "./docx.js";
import { linesToDoc } from "./cvmap.js";

function sniff(bytes) {
  if (bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "pdf";
  if (bytes.length > 3 && bytes[0] === 0x50 && bytes[1] === 0x4b) return "docx";
  return "";
}

export async function extractFile(file, onProgress) {
  if (!file) throw new Error("no-file");
  if (file.size > 25 * 1024 * 1024) throw new Error("too-big");

  const buffer = await file.arrayBuffer();
  const kind = sniff(new Uint8Array(buffer.slice(0, 8)));
  const name = String(file.name || "");
  if (!kind) {
    if (/\.pdf$/i.test(name)) throw new Error("unreadable");
    if (/\.docx?$/i.test(name)) throw new Error("doc-old"); /* .doc is a different format */
    throw new Error("unsupported");
  }

  let lines = [];
  let pages = 0;
  let chars = 0;
  let columns = false;

  if (kind === "pdf") {
    let res;
    try {
      res = await pdfToLines(buffer, onProgress);
    } catch (err) {
      const msg = String((err && err.name) || (err && err.message) || err);
      if (/password/i.test(msg)) throw new Error("encrypted");
      if (/no-decompression-stream/i.test(msg)) throw new Error("old-browser");
      throw new Error("unreadable");
    }
    lines = res.lines;
    pages = res.pages;
    chars = res.chars;
    columns = res.columns;
  } else {
    let res;
    try {
      res = await docxToLines(buffer);
    } catch (err) {
      throw new Error("unreadable");
    }
    lines = res.lines;
    chars = lines.reduce((n, l) => n + String(l.text || "").length, 0);
  }

  const usable = lines.filter(l => String(l.text || "").trim().length > 0);
  if (chars < 40 || usable.length < 3) {
    return { ok: false, code: "scanned", kind, pages, chars, fileName: name, lines: usable };
  }

  const mapped = linesToDoc(usable, {});
  const warnings = [];
  if (columns) warnings.push("columns");
  if (chars < 200) warnings.push("short");
  if (!mapped.report.filled.some(f => ["experience", "education", "skills"].includes(f.key))) warnings.push("noSections");

  return {
    ok: true,
    kind,
    fileName: name,
    pages,
    chars,
    columns,
    lines: usable,
    lang: mapped.lang,
    doc: mapped.doc,
    report: mapped.report,
    leftover: mapped.leftover,
    warnings
  };
}

export function isBlankDoc(doc) {
  if (!doc) return true;
  const m = doc.meta || {};
  if (["name", "headline", "email", "phone", "location"].some(k => String(m[k] || "").trim())) return false;
  if ((m.links || []).length) return false;
  return !(doc.sections || []).some(sectionHasContent);
}

/* Fill the editor with what was read.
   mode "replace": the imported CV wins.
   mode "fill":    only empty fields get values, nothing already typed is lost.
   The template, font, colour and density always stay as the person set them. */
export function applyImport(current, result, mode) {
  const incoming = JSON.parse(JSON.stringify(result.doc));
  if (current && current.design) incoming.design = current.design;

  if (mode === "replace" || !current || isBlankDoc(current)) return incoming;

  const out = JSON.parse(JSON.stringify(current));
  const m = out.meta;
  const im = incoming.meta;
  for (const key of ["name", "headline", "email", "phone", "location"]) {
    if (!String(m[key] || "").trim() && im[key]) m[key] = im[key];
  }
  if (!(m.links || []).length && (im.links || []).length) m.links = im.links.slice();

  const taken = new Set();
  for (const sec of incoming.sections) {
    if (!sectionHasContent(sec)) continue;
    const idx = out.sections.findIndex((s, i) => !taken.has(i) && s.type === sec.type && !sectionHasContent(s));
    if (idx >= 0) { taken.add(idx); out.sections[idx] = sec; }
    else out.sections.push(sec);
  }
  return out;
}

function sectionHasContent(sec) {
  if (sec.type === "summary") return String(sec.text || "").trim().length > 0;
  return (sec.items || []).some(it => (it.bullets || []).length || Object.keys(it).some(k => k !== "bullets" && String(it[k] || "").trim()));
}
