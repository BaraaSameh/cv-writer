/* ===========================================================
   pdftext.js — PDF -> lines of text, in reading order.
   Uses pdf.js (vendored in app/js/vendor) only to pull text items,
   then rebuilds lines here so Arabic and mixed Arabic/Latin lines
   come out in logical order, not mirrored visual order.
   =========================================================== */

const RTL_CHAR = /[\u0591-\u07FF\u0870-\u089F\u08A0-\u08FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;
const LTR_CHAR = /[A-Za-z\u00C0-\u02AF\u0370-\u058F]/;
const DIGIT = /[0-9\u0660-\u0669\u06F0-\u06F9]/;
const BIDI_CONTROL = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const CLOSING = /^[)\]}>»]$/;

const BULLET_RE = /^\s*(?:[•·▪◦‣∙●○■□➢*+]\s*|[-\u2013\u2014]\s+|\d{1,2}[.)]\s+|[\u0660-\u0669]{1,2}[.)]\s+)/;

function classify(str) {
  const s = String(str || "");
  if (!s.trim()) return "gap";
  if (RTL_CHAR.test(s)) return "R";
  if (LTR_CHAR.test(s)) return "L";
  if (DIGIT.test(s)) return "L"; /* numbers keep their own direction */
  return "N";
}

/* One visual line -> logical text.

   pdf.js hands back text items in the order they were painted, which for a
   right-to-left line is left-to-right on the page. Items are grouped into
   runs of one script (a run of Latin words is one run, not one per word);
   then, for a right-to-left line, the order of the runs and the order of the
   items inside an Arabic run are flipped back.

   Punctuation is the fiddly part: a closing bracket painted before a Latin
   word belongs after it, and the same bracket painted before an Arabic word
   belongs before it once the run is flipped. */
function buildLine(items, docRtl) {
  const runs = [];
  let cur = null;
  let pending = [];

  for (const it of items) {
    const str = it.str;
    const cls = classify(str);
    if (cls === "gap" || cls === "N") { pending.push(str); continue; }

    if (cur && cur.dir === cls) {
      cur.parts.push(...pending, str);
      pending = [];
      continue;
    }

    /* a new run starts here */
    let k = 0;
    const gapTokens = [];
    while (k < pending.length && !pending[k].trim()) { gapTokens.push(pending[k]); k++; }
    const rest = pending.slice(k);
    pending = [];

    const opening = [];
    const closing = [];
    for (const t of rest) {
      if (cls === "L" && CLOSING.test(t.trim())) closing.push(t);
      else opening.push(t);
    }

    if (cur) runs.push(cur);
    cur = {
      dir: cls,
      parts: opening.concat([str], cls === "L" ? closing : []),
      gapBefore: gapTokens.join("")
    };
  }

  if (cur) {
    cur.parts.push(...pending);
    runs.push(cur);
  }
  if (!runs.length) return { text: "", rtl: false };

  const base = docRtl && runs.some(r => r.dir === "R") ? "R" : "L";
  const order = base === "R" ? runs.slice().reverse() : runs;

  let out = "";
  for (let k = 0; k < order.length; k++) {
    const r = order[k];
    if (k > 0) out += (base === "R" ? order[k - 1].gapBefore : r.gapBefore) || " ";
    out += r.dir === "R" ? r.parts.slice().reverse().join("") : r.parts.join("");
  }

  return { text: out.replace(/\s+/g, " ").trim(), rtl: base === "R" };
}

/* A bracket painted next to Arabic is the mirrored glyph, so swap it back
   when its neighbour is Arabic. */
function mirrorBrackets(text) {
  const MIRROR = { "(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{", "«": "»", "»": "«" };
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    const m = MIRROR[chars[i]];
    if (!m) continue;
    const prev = i > 0 ? chars[i - 1] : "";
    const next = i + 1 < chars.length ? chars[i + 1] : "";
    const touchingArabic = (prev && RTL_CHAR.test(prev)) || (next && RTL_CHAR.test(next));
    if (touchingArabic) chars[i] = m;
  }
  return chars.join("");
}

function lineOf(items, docRtl) {
  const sorted = items.slice().sort((a, b) => a.x - b.x);
  const built = buildLine(sorted, docRtl);
  const text = built.rtl ? mirrorBrackets(built.text) : built.text;
  const rtl = built.rtl;
  const size = Math.max(...sorted.map(i => i.height || 0), 0) || 10;
  let bullet = false;
  let contentX = sorted.length ? sorted[0].x : 0;

  /* a bullet can be its own item ("•" at the margin) or the start of the text */
  const first = sorted[0];
  if (first && BULLET_RE.test(first.str.trim()) && first.str.trim().length <= 3) {
    bullet = true;
    const rest = sorted.slice(1).filter(i => i.str.trim());
    if (rest.length) contentX = rest[0].x;
  } else if (BULLET_RE.test(text)) {
    bullet = true;
  }

  const clean = text.replace(BULLET_RE, "").trim();
  return {
    text: clean,
    raw: text,
    bullet,
    size,
    x0: sorted.length ? sorted[0].x : 0,
    x1: sorted.length ? Math.max(...sorted.map(i => i.x + (i.width || 0))) : 0,
    contentX,
    rtl,
    page: 0
  };
}

/* Split a page into columns when there is a clean vertical gutter.
   Sidebar CVs are common; without this their text interleaves. */
function columnBands(items, pageWidth) {
  if (items.length < 12) return null;
  const step = Math.max(2, pageWidth / 200);
  const covered = new Uint8Array(Math.ceil(pageWidth / step) + 2);
  for (const it of items) {
    const a = Math.max(0, Math.floor(it.x / step));
    const b = Math.min(covered.length - 1, Math.ceil((it.x + Math.max(it.width || 0, 1)) / step));
    for (let i = a; i <= b; i++) covered[i] = 1;
  }
  let best = null;
  let start = -1;
  for (let i = 0; i < covered.length; i++) {
    if (!covered[i]) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      const w = (i - start) * step;
      if (!best || w > best.w) best = { start: start * step, w };
      start = -1;
    }
  }
  if (!best || best.w < pageWidth * 0.06) return null;

  const cut = best.start + best.w / 2;
  const left = items.filter(i => i.x + (i.width || 0) / 2 < cut);
  const right = items.filter(i => i.x + (i.width || 0) / 2 >= cut);
  if (left.length < items.length * 0.15 || right.length < items.length * 0.15) return null;
  return [left, right];
}

function cluster(items, pageNo, pageWidth, docRtl) {
  const sorted = items.slice().sort((a, b) => b.y - a.y || a.x - b.x);
  const groups = [];
  for (const it of sorted) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(last.y - it.y) <= 2.6) { last.items.push(it); continue; }
    groups.push({ y: it.y, items: [it] });
  }
  const rightEdge = Math.max(...items.filter(i => i.str.trim()).map(i => i.x + (i.width || 0)));
  return groups.map(g => {
    const line = lineOf(g.items, docRtl);
    line.page = pageNo;
    line.y = g.y;
    line.rightEdge = rightEdge;
    line.pageWidth = pageWidth;
    return line;
  });
}

/* Join wrapped lines: a line that starts where the previous one started,
   with no bullet of its own, continues the sentence above it. */
function mergeContinuations(lines) {
  const out = [];
  for (const line of lines) {
    const prev = out[out.length - 1];
    const sameIndent = prev && Math.abs((line.contentX || line.x0) - (prev.contentX || prev.x0)) <= 4;
    /* only a line that ran to the edge of the page was wrapped */
    const filled = prev && prev.rightEdge
      && prev.x1 >= prev.rightEdge - (prev.pageWidth || 500) * 0.06;
    const continues = prev
      && !line.bullet
      && !line.heading
      && sameIndent
      && filled
      && line.size <= prev.size + 0.6
      && !/[.!?؟:;]$/.test(prev.text)
      && prev.text.length > 20;
    if (continues) {
      if (/-$/.test(prev.text)) prev.text = prev.text.replace(/-$/, "") + line.text;
      else prev.text = (prev.text + " " + line.text).replace(/\s+/g, " ").trim();
      continue;
    }
    out.push(line);
  }
  return out;
}

let pdfjsPromise = null;
function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("./vendor/pdf.min.mjs").then(mod => {
      mod.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;
      return mod;
    });
  }
  return pdfjsPromise;
}

export async function pdfToLines(buffer, onProgress) {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    useWorkerFetch: false,
    verbosity: 0
  }).promise;

  const pages = [];
  let chars = 0;
  let ar = 0;
  let lat = 0;

  for (let p = 1; p <= doc.numPages; p++) {
    if (onProgress) onProgress(p, doc.numPages);
    const page = await doc.getPage(p);
    const view = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = [];
    for (const raw of content.items) {
      if (typeof raw.str !== "string" || !raw.str.length) continue;
      const str = raw.str.replace(BIDI_CONTROL, "");
      if (!str.length) continue;
      if (str.trim()) chars += str.trim().length;
      ar += (str.match(/[\u0600-\u06FF]/g) || []).length;
      lat += (str.match(/[A-Za-z]/g) || []).length;
      items.push({
        str,
        x: raw.transform[4],
        y: raw.transform[5],
        width: raw.width || 0,
        height: str.trim() ? (raw.height || 0) : 0
      });
    }
    pages.push({ items, width: view.width, no: p });
  }

  /* the whole file decides the direction, so a mostly-Latin contact line
     inside an Arabic CV is still read right to left */
  const docRtl = ar > lat;
  const lines = [];
  let columnsSeen = false;

  for (const page of pages) {
    if (!page.items.length) continue;
    const bands = columnBands(page.items, page.width);
    if (bands) columnsSeen = true;
    const chunks = bands || [page.items];
    const ordered = chunks.length > 1 && docRtl ? chunks.slice().reverse() : chunks;
    for (const chunk of ordered) lines.push(...cluster(chunk, page.no, page.width, docRtl));
  }

  const merged = mergeContinuations(lines);
  return { lines: merged, pages: doc.numPages, chars, columns: columnsSeen };
}
