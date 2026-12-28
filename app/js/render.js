/* ===========================================================
   render.js — turns a document into (a) the CV markup and
   (b) the plain text that mirrors the PDF text layer.
   Reading order is DOM order, on purpose: what you see is the
   order an ATS gets.
   =========================================================== */

import { SECTION_TYPES } from "./schema.js";

const PRESENT = { ar: "الآن", en: "Present" };

export function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function clean(s) {
  return String(s == null ? "" : s).replace(/\s+/g, " ").trim();
}

export function dateRange(item, lang) {
  const start = clean(item.start);
  const end = item.current ? PRESENT[lang] || PRESENT.en : clean(item.end);
  if (start && end) return start + " – " + end;
  return start || end || "";
}

function visibleSections(doc) {
  return (doc.sections || []).filter(s => !s.hidden);
}

function hasContent(sec) {
  if (sec.type === "summary") return clean(sec.text).length > 0;
  return (sec.items || []).some(it => {
    if (it.bullets && it.bullets.length) return true;
    return SECTION_TYPES[sec.type].fields.some(f => f.type === "text" && clean(it[f.key]).length > 0);
  });
}

/* ---------------- markup ---------------- */

function headLine(primary, secondary) {
  const p = clean(primary);
  const s = clean(secondary);
  if (!p && !s) return "";
  if (p && s) {
    return `<p class="cv-item-head"><span class="cv-role">${esc(p)}</span><span class="cv-dash"> — </span><span class="cv-org">${esc(s)}</span></p>`;
  }
  return `<p class="cv-item-head"><span class="cv-role">${esc(p || s)}</span></p>`;
}

function metaLine(parts) {
  const clean_parts = parts.map(clean).filter(Boolean);
  if (!clean_parts.length) return "";
  const sep = '<span class="cv-sep">·</span>';
  return `<p class="cv-item-meta">${clean_parts.map(p => `<span dir="auto">${esc(p)}</span>`).join(sep)}</p>`;
}

function bullets(list) {
  const items = (list || []).map(clean).filter(Boolean);
  if (!items.length) return "";
  return `<ul class="cv-bullets">${items.map(b => `<li><span class="cv-bullet-mark">•</span>${esc(b)}</li>`).join("")}</ul>`;
}

function itemHTML(sec, item, lang) {
  switch (sec.type) {
    case "experience":
      return `<div class="cv-item">${headLine(item.role, item.org)}${metaLine([item.location, dateRange(item, lang)])}${bullets(item.bullets)}</div>`;
    case "education":
      return `<div class="cv-item">${headLine(item.degree, item.org)}${metaLine([item.location, dateRange(item, lang)])}${bullets(item.bullets)}</div>`;
    case "projects":
      return `<div class="cv-item">${headLine(item.name, item.org)}${metaLine([item.link])}${bullets(item.bullets)}</div>`;
    case "certifications":
      return `<div class="cv-item">${headLine(item.name, item.org)}${metaLine([item.year])}</div>`;
    case "languages": {
      const name = clean(item.name);
      const level = clean(item.level);
      if (!name) return "";
      const line = level ? `${esc(name)} (${esc(level)})` : esc(name);
      return `<p class="cv-skill-row">${line}</p>`;
    }
    case "skills": {
      const label = clean(item.label);
      const items = clean(item.items);
      if (!label && !items) return "";
      return `<p class="cv-skill-row">${label ? `<span class="cv-skill-label">${esc(label)}:</span> ` : ""}${esc(items)}</p>`;
    }
    case "custom":
      return `<div class="cv-item">${headLine(item.title, item.subtitle)}${metaLine([dateRange(item, lang)])}${bullets(item.bullets)}</div>`;
    default:
      return "";
  }
}

function sectionHTML(sec, lang) {
  if (!hasContent(sec)) return "";
  let body = "";
  if (sec.type === "summary") {
    body = `<p class="cv-text">${esc(clean(sec.text))}</p>`;
  } else {
    body = (sec.items || []).map(it => itemHTML(sec, it, lang)).filter(Boolean).join("");
  }
  if (!body) return "";
  return `<section class="cv-sec"><h2 class="cv-sec-title">${esc(clean(sec.title) || "Section")}</h2><div class="cv-sec-body">${body}</div></section>`;
}

export function cvInnerHTML(doc) {
  const lang = doc.lang === "ar" ? "ar" : "en";
  const m = doc.meta || {};
  const contact = [];
  if (clean(m.email)) contact.push(`<span class="cv-c" dir="auto">${esc(clean(m.email))}</span>`);
  if (clean(m.phone)) contact.push(`<span class="cv-c" dir="auto">${esc(clean(m.phone))}</span>`);
  if (clean(m.location)) contact.push(`<span class="cv-c" dir="auto">${esc(clean(m.location))}</span>`);
  for (const l of m.links || []) {
    const url = clean(l && l.url);
    if (url) contact.push(`<span class="cv-c" dir="auto"><a href="${esc(withScheme(url))}">${esc(url)}</a></span>`);
  }
  const sep = '<span class="cv-sep">·</span>';
  const head = `
    <header class="cv-head">
      <h1 class="cv-name">${esc(clean(m.name) || (lang === "ar" ? "الاسم" : "Your Name"))}</h1>
      ${clean(m.headline) ? `<p class="cv-headline">${esc(clean(m.headline))}</p>` : ""}
      ${contact.length ? `<p class="cv-contact">${contact.join(sep)}</p>` : ""}
    </header>`;
  const body = visibleSections(doc).map(s => sectionHTML(s, lang)).filter(Boolean).join("");
  return head + body;
}

export function pageAttrs(doc) {
  const d = doc.design || {};
  return {
    dir: doc.lang === "ar" ? "rtl" : "ltr",
    lang: doc.lang === "ar" ? "ar" : "en",
    "data-template": d.template || "classic",
    "data-font": d.font || "inter",
    "data-density": d.density || "normal"
  };
}

export function pageHTML(doc) {
  const a = pageAttrs(doc);
  const scale = (doc.design && doc.design.scale) || 1;
  return `<div class="cv-page" dir="${a.dir}" lang="${a.lang}" data-template="${a["data-template"]}" data-font="${a["data-font"]}" data-density="${a["data-density"]}" style="--cv-accent:${(doc.design && doc.design.accent) || "#1f2937"};--cv-scale:${scale}">${cvInnerHTML(doc)}</div>`;
}

function withScheme(url) {
  return /^[a-z]+:\/\//i.test(url) || /^mailto:|^tel:/i.test(url) ? url : "https://" + url;
}

/* ---------------- plain text (what a parser reads) ---------------- */

export function plainText(doc) {
  const lang = doc.lang === "ar" ? "ar" : "en";
  const m = doc.meta || {};
  const out = [];
  if (clean(m.name)) out.push(clean(m.name));
  if (clean(m.headline)) out.push(clean(m.headline));
  const contact = [clean(m.email), clean(m.phone), clean(m.location)]
    .concat((m.links || []).map(l => clean(l && l.url)))
    .filter(Boolean);
  if (contact.length) out.push(contact.join(" · "));
  out.push("");

  for (const sec of visibleSections(doc)) {
    if (!hasContent(sec)) continue;
    out.push((clean(sec.title) || "Section").toUpperCase());
    if (sec.type === "summary") {
      out.push(clean(sec.text));
    } else {
      for (const item of sec.items || []) {
        switch (sec.type) {
          case "experience":
          case "education": {
            const primary = sec.type === "experience" ? item.role : item.degree;
            const line = [clean(primary), clean(item.org)].filter(Boolean).join(" — ");
            if (line) out.push(line);
            const meta = [clean(item.location), dateRange(item, lang)].filter(Boolean).join(" · ");
            if (meta) out.push(meta);
            break;
          }
          case "projects": {
            const line = [clean(item.name), clean(item.org)].filter(Boolean).join(" — ");
            if (line) out.push(line);
            if (clean(item.link)) out.push(clean(item.link));
            break;
          }
          case "certifications": {
            const line = [clean(item.name), clean(item.org)].filter(Boolean).join(" — ");
            const y = clean(item.year);
            if (line || y) out.push([line, y].filter(Boolean).join(" · "));
            break;
          }
          case "languages": {
            const n = clean(item.name);
            const l = clean(item.level);
            if (n) out.push(l ? `${n} (${l})` : n);
            break;
          }
          case "skills": {
            const label = clean(item.label);
            const items = clean(item.items);
            if (label || items) out.push((label ? label + ": " : "") + items);
            break;
          }
          case "custom": {
            const line = [clean(item.title), clean(item.subtitle)].filter(Boolean).join(" — ");
            if (line) out.push(line);
            const meta = dateRange(item, lang);
            if (meta) out.push(meta);
            break;
          }
        }
        for (const b of item.bullets || []) {
          if (clean(b)) out.push("• " + clean(b));
        }
      }
    }
    out.push("");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
