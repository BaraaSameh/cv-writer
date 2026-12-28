/* ===========================================================
   docx.js — .docx -> lines of text, with the structure Word kept.
   Word stores a document as XML: paragraphs (w:p), runs (w:r) with
   text (w:t), paragraph styles (w:pStyle) and list info (w:numPr).
   Reading that directly is more faithful than converting to HTML:
   we keep headings, bullets, bold and table rows.
   =========================================================== */

import { unzip } from "./zip.js";

function attr(el, name) {
  if (!el || !el.attributes) return "";
  for (const a of el.attributes || []) {
    if (a.localName === name || a.nodeName === name || a.nodeName === "w:" + name) return a.value;
  }
  return "";
}

function kids(el, localName) {
  const out = [];
  if (!el) return out;
  for (const c of el.children || []) if (c.localName === localName) out.push(c);
  return out;
}

function firstKid(el, localName) {
  if (!el || !el.children) return null;
  for (const c of el.children || []) if (c.localName === localName) return c;
  return null;
}

/* every w:t / w:tab / w:br under a node, in document order */
function runText(node) {
  let text = "";
  let bold = false;
  let size = 0;
  const walk = el => {
    for (const c of el.children || []) {
      const n = c.localName;
      if (n === "t") text += c.textContent || "";
      else if (n === "tab") text += "\t";
      else if (n === "br" || n === "cr") text += "\n";
      else if (n === "noBreakHyphen") text += "-";
      else if (n === "rPr") {
        if (firstKid(c, "b")) {
          const v = attr(firstKid(c, "b"), "val");
          if (v !== "0" && v !== "false") bold = true;
        }
        const sz = firstKid(c, "sz");
        if (sz) {
          const v = parseFloat(attr(sz, "val"));
          if (Number.isFinite(v)) size = Math.max(size, v / 2); /* half-points -> pt */
        }
      } else if (n === "r" || n === "hyperlink" || n === "ins" || n === "smartTag" || n === "fldSimple") {
        walk(c);
      }
    }
  };
  walk(node);
  return { text, bold, size };
}

function paragraphLine(p) {
  const pPr = firstKid(p, "pPr");
  const style = attr(firstKid(pPr, "pStyle"), "val");
  const bullet = !!(pPr && firstKid(pPr, "numPr"));
  const outline = attr(firstKid(pPr, "outlineLvl"), "val");
  const { text, bold, size } = runText(p);
  const clean = text.replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").trim();
  return {
    text: clean,
    style: style || "",
    bullet,
    bold,
    size,
    heading: isHeadingStyle(style) || (outline !== "" && Number(outline) === 0)
  };
}

function isHeadingStyle(style) {
  const s = String(style || "").toLowerCase().replace(/[\s_-]/g, "");
  return s === "title" || s === "subtitle" || s === "heading" || /^heading\d$/.test(s) || /^h[1-3]$/.test(s);
}

function collectBody(node, out) {
  for (const c of node.children || []) {
    const n = c.localName;
    if (n === "p") {
      const line = paragraphLine(c);
      if (line.text) out.push(line);
    } else if (n === "tbl") {
      for (const tr of kids(c, "tr")) {
        for (const tc of kids(tr, "tc")) collectBody(tc, out);
      }
    } else if (n === "sdt" || n === "sdtContent" || n === "body" || n === "tc" || n === "customXml") {
      collectBody(c, out);
    }
  }
}

/* .docx -> { lines, meta } where lines look like the PDF lines:
   { text, bullet, heading, size, bold, x0 } */
export async function docxToLines(buffer) {
  const files = await unzip(buffer);
  const docFile = files.get("word/document.xml");
  if (!docFile) throw new Error("not-a-docx");

  const xml = new TextDecoder("utf-8").decode(docFile);
  const dom = new DOMParser().parseFromString(xml, "application/xml");
  if (dom.getElementsByTagName("parsererror").length) throw new Error("bad-docx-xml");

  const body = dom.getElementsByTagName("*");
  let root = null;
  for (const el of body) {
    if (el.localName === "body") { root = el; break; }
  }
  if (!root) throw new Error("bad-docx-xml");

  const raw = [];
  collectBody(root, raw);

  const lines = raw.map(l => ({
    text: l.text,
    bullet: l.bullet,
    heading: l.heading,
    bold: l.bold,
    size: l.size || (l.heading ? 13 : 10.5),
    x0: 0,
    source: "docx"
  }));

  return { lines };
}
