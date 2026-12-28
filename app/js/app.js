/* ===========================================================
   app.js — state, editor, preview, ATS panel, export, account.
   =========================================================== */

import { makeT, SECTION_TITLES } from "./i18n.js";
import {
  blankDoc, blankSection, blankItem, normalize, sampleDoc,
  SECTION_TYPES, TYPE_ORDER, TEMPLATES, FONTS, DENSITIES, ACCENTS
} from "./schema.js";
import { pageHTML, plainText, esc } from "./render.js";
import { analyze } from "./ats.js";
import { extractFile, applyImport } from "./import.js";
import { openImportModal } from "./importui.js";

/* ---------------- storage keys ---------------- */
const K = {
  ui: "cvwriter.ui.v1",
  doc: "cvwriter.doc.v1"
};

const state = {
  ui: { lang: "ar", view: "preview", pane: "editor" },
  doc: null,
  jd: "",
  zoom: 1
};

const t = makeT(() => state.ui.lang);
const $ = sel => document.querySelector(sel);
const $$ = sel => [...document.querySelectorAll(sel)];

/* ===========================================================
   boot
   =========================================================== */
function boot() {
  const nav = (navigator.language || "en").toLowerCase();
  let savedUi = {};
  try { savedUi = JSON.parse(localStorage.getItem(K.ui) || "{}"); } catch (e) {}
  state.ui.lang = savedUi.lang === "en" || savedUi.lang === "ar"
    ? savedUi.lang
    : (nav.startsWith("ar") ? "ar" : "en");

  const params = new URLSearchParams(location.search);
  const pUi = params.get("ui");
  if (pUi === "ar" || pUi === "en") state.ui.lang = pUi;
  const pView = params.get("view");
  if (pView === "ats" || pView === "text" || pView === "preview") state.ui.view = pView;
  if (params.get("pane") === "preview") state.ui.pane = "preview";

  let doc = null;
  const demo = params.get("demo");
  if (demo) doc = sampleDoc(demo === "ar" ? "ar" : "en");
  if (!doc) {
    try {
      const raw = localStorage.getItem(K.doc);
      if (raw) doc = normalize(JSON.parse(raw), state.ui.lang);
    } catch (e) {}
  }
  state.doc = doc || blankDoc(state.ui.lang);

  document.documentElement.lang = state.ui.lang;
  document.documentElement.dir = state.ui.lang === "ar" ? "rtl" : "ltr";
  document.title = t("app.title");

  applyStaticText();
  renderEditor();
  wire();
  renderView();
  updatePreview();
  fitZoom();

  window.addEventListener("resize", () => { fitZoom(); updatePageCount(); });
  window.addEventListener("beforeprint", () => { fitZoom(true); });
  window.addEventListener("afterprint", () => { document.title = t("app.title"); fitZoom(); });
}

/* ===========================================================
   i18n plumbing
   =========================================================== */
function applyStaticText() {
  $$("[data-i18n]").forEach(n => { n.textContent = t(n.dataset.i18n); });
  $$("#uiLangSeg .seg-btn").forEach(b => b.classList.toggle("is-on", b.dataset.uilang === state.ui.lang));
  $$("#mobileSwitch .ms-btn").forEach(b => b.classList.toggle("is-on", b.dataset.pane === state.ui.pane));
  document.body.dataset.pane = state.ui.pane;
  document.documentElement.dir = state.ui.lang === "ar" ? "rtl" : "ltr";
  document.documentElement.lang = state.ui.lang;
}

function setUiLang(lang) {
  state.ui.lang = lang === "en" ? "en" : "ar";
  try { localStorage.setItem(K.ui, JSON.stringify({ lang: state.ui.lang })); } catch (e) {}
  applyStaticText();
  renderEditor();
  renderDesignBar();
  renderView();
}

/* ===========================================================
   persistence
   =========================================================== */
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(K.doc, JSON.stringify(state.doc)); } catch (e) {}
  }, 250);
}

/* ===========================================================
   preview
   =========================================================== */
let previewRaf = null;
function updatePreview() {
  if (previewRaf) cancelAnimationFrame(previewRaf);
  previewRaf = requestAnimationFrame(() => {
    const mount = $("#cvMount");
    if (!mount) return;
    mount.innerHTML = pageHTML(state.doc);
    const page = mount.querySelector(".cv-page");
    if (page) page.style.zoom = state.zoom;
    updatePageCount();
    save();
    if (state.ui.view === "ats") renderAts();
    if (state.ui.view === "text") renderText();
  });
}

function fitZoom(forceOne) {
  const scroll = $("#previewScroll");
  if (!scroll) return;
  const page = $("#cvMount .cv-page");
  if (!page) return;
  const avail = scroll.clientWidth - (window.innerWidth <= 900 ? 12 : 44);
  const pagePx = 210 * (96 / 25.4); // 210mm in CSS px
  let z = forceOne ? 1 : Math.min(1, avail / pagePx);
  z = Math.max(0.35, Math.round(z * 100) / 100);
  state.zoom = z;
  page.style.zoom = z;
}

function updatePageCount() {
  const page = $("#cvMount .cv-page");
  const out = $("#pageCount");
  if (!page || !out) return;
  const z = state.zoom || 1;
  const rect = page.getBoundingClientRect();
  const naturalH = rect.height / z;
  const cs = getComputedStyle(page);
  const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
  const contentH = Math.max(0, naturalH - pad);
  const perPage = 267 * (96 / 25.4); // A4 height minus @page margins
  const pages = Math.max(1, Math.ceil((contentH - 2) / perPage));
  out.textContent = pages === 1 ? t("pageCount", { n: pages }) : t("pageCountMany", { n: pages });
}

/* ===========================================================
   design bar
   =========================================================== */
function renderDesignBar() {
  const bar = $("#designBar");
  if (!bar) return;
  const d = state.doc.design;
  bar.innerHTML = `
    <div class="design-group">
      <span class="design-label">${esc(t("design.template"))}</span>
      <div class="tpl-chips">
        ${TEMPLATES.map(id => `<button type="button" class="chip ${d.template === id ? "is-on" : ""}" data-tpl="${id}">${esc(t("tpl." + id))}</button>`).join("")}
      </div>
    </div>
    <div class="design-group">
      <span class="design-label">${esc(t("design.font"))}</span>
      <select class="sel" id="fontSel">
        ${FONTS.map(id => `<option value="${id}" ${d.font === id ? "selected" : ""}>${esc(t("font." + id))}</option>`).join("")}
      </select>
    </div>
    <div class="design-group">
      <span class="design-label">${esc(t("design.accent"))}</span>
      <div class="swatches">
        ${ACCENTS.map(c => `<button type="button" class="swatch ${d.accent.toLowerCase() === c ? "is-on" : ""}" data-accent="${c}" style="background:${c}" title="${c}" aria-label="${c}"></button>`).join("")}
      </div>
    </div>
    <div class="design-group">
      <span class="design-label">${esc(t("design.density"))}</span>
      <div class="tpl-chips">
        ${DENSITIES.map(id => `<button type="button" class="chip ${d.density === id ? "is-on" : ""}" data-density="${id}">${esc(t("density." + id))}</button>`).join("")}
      </div>
    </div>
    <div class="design-group">
      <span class="design-label">${esc(t("design.size"))}</span>
      <input type="range" class="range" id="sizeRange" min="85" max="118" step="1" value="${Math.round((d.scale || 1) * 100)}">
    </div>
    <div class="design-group" style="margin-inline-start:auto; gap:6px;">
      <button type="button" class="btn tiny" id="saveJsonBtn">${esc(t("action.saveJson"))}</button>
      <button type="button" class="btn tiny" id="importJsonBtn">${esc(t("action.importJson"))}</button>
      <button type="button" class="btn primary" id="exportBtn">${esc(t("action.exportPdf"))}</button>
    </div>
  `;

  bar.querySelectorAll("[data-tpl]").forEach(b => b.onclick = () => {
    state.doc.design.template = b.dataset.tpl; renderDesignBar(); updatePreview();
  });
  bar.querySelectorAll("[data-density]").forEach(b => b.onclick = () => {
    state.doc.design.density = b.dataset.density; renderDesignBar(); updatePreview();
  });
  bar.querySelectorAll("[data-accent]").forEach(b => b.onclick = () => {
    state.doc.design.accent = b.dataset.accent; renderDesignBar(); updatePreview();
  });
  const fs = bar.querySelector("#fontSel");
  if (fs) fs.onchange = () => { state.doc.design.font = fs.value; updatePreview(); };
  const sr = bar.querySelector("#sizeRange");
  if (sr) sr.oninput = () => { state.doc.design.scale = Number(sr.value) / 100; updatePreview(); };
  const ex = bar.querySelector("#exportBtn");
  if (ex) ex.onclick = openExportModal;
  const sj = bar.querySelector("#saveJsonBtn");
  if (sj) sj.onclick = downloadJson;
  const ij = bar.querySelector("#importJsonBtn");
  if (ij) ij.onclick = pickJson;
}

/* ===========================================================
   editor
   =========================================================== */
function fieldRow(labelKey, attrs, value, opts) {
  opts = opts || {};
  const type = opts.type || "text";
  const dirAttr = /dir=/.test(attrs) ? "" : ' dir="auto"';
  const common = `class="inp" ${attrs}${dirAttr} ${opts.placeholder ? `placeholder="${esc(opts.placeholder)}"` : ""}`;
  let input;
  if (type === "textarea") {
    input = `<textarea ${common} rows="${opts.rows || 4}">${esc(value || "")}</textarea>`;
  } else if (type === "check") {
    return `<label class="inline-check"><input type="checkbox" ${attrs} ${value ? "checked" : ""}> ${esc(t(labelKey))}</label>`;
  } else {
    input = `<input type="${type}" ${common} value="${esc(value || "")}">`;
  }
  return `<label class="field"><span>${esc(t(labelKey))}</span>${input}${opts.hint ? `<span class="hint">${esc(opts.hint)}</span>` : ""}</label>`;
}

function personalCard() {
  const m = state.doc.meta;
  const links = (m.links || []).map((l, i) => `
    <div class="item-card" style="padding:6px;">
      <div class="item-top">
        <span class="item-label">${esc(t("sec.linkLabel", { n: i + 1 }))}</span>
        <button type="button" class="icon-btn danger" data-act="dellink" data-i="${i}" title="${esc(t("f.removeItem"))}">✕</button>
      </div>
      <input type="text" class="inp" dir="ltr" data-link="${i}" value="${esc(l.url || "")}" placeholder="linkedin.com/in/username">
    </div>`).join("");

  return `
  <div class="card">
    <div class="card-head">
      <span class="card-grip">◼</span>
      <span class="card-title-input" style="cursor:default;">${esc(t("sec.personal"))}</span>
    </div>
    <div class="card-body">
      ${fieldRow("sec.name", `data-bind="meta.name"`, m.name, { placeholder: state.doc.lang === "ar" ? "الاسم الكامل" : "Full name" })}
      ${fieldRow("sec.headline", `data-bind="meta.headline"`, m.headline, { placeholder: state.doc.lang === "ar" ? "مطور Backend" : "Backend Developer" })}
      <div class="grid-2">
        ${fieldRow("sec.email", `data-bind="meta.email" type="email" dir="ltr"`, m.email)}
        ${fieldRow("sec.phone", `data-bind="meta.phone" dir="ltr"`, m.phone)}
      </div>
      ${fieldRow("sec.location", `data-bind="meta.location"`, m.location, { placeholder: state.doc.lang === "ar" ? "القاهرة، مصر" : "Cairo, Egypt" })}
      <div class="field">
        <span>${esc(t("sec.links"))}</span>
        <div class="cv-list" id="linkRows">${links || `<div class="empty-hint">${esc(t("ats.links.detail"))}</div>`}</div>
        <div class="add-row"><button type="button" class="btn tiny" data-act="addlink">+ ${esc(t("sec.addLink"))}</button></div>
      </div>
      <div class="field">
        <span>${esc(t("sec.cvLang"))}</span>
        <div class="tpl-chips" id="docLangSeg">
          <button type="button" class="chip ${state.doc.lang === "ar" ? "is-on" : ""}" data-doclang="ar">عربي</button>
          <button type="button" class="chip ${state.doc.lang === "en" ? "is-on" : ""}" data-doclang="en">English</button>
        </div>
        <span class="hint">${esc(t("sec.cvLangHint"))}</span>
      </div>
    </div>
  </div>`;
}

function itemEditor(sec, item, idx) {
  const fields = SECTION_TYPES[sec.type].fields;
  const parts = [];
  let buffer = [];
  const flush = () => { if (buffer.length) { parts.push(`<div class="grid-2">${buffer.join("")}</div>`); buffer = []; } };

  for (const f of fields) {
    const attrs = `data-field="${f.key}" data-item="${idx}"`;
    if (f.type === "bullets") {
      flush();
      const val = (item.bullets || []).join("\n");
      parts.push(fieldRow(f.label, `${attrs}`, val, { type: "textarea", rows: 4, hint: t(f.hint || "f.bulletsHint") }));
      continue;
    }
    if (f.type === "check") {
      flush();
      parts.push(fieldRow(f.label, `${attrs}`, item[f.key], { type: "check" }));
      continue;
    }
    const html = fieldRow(f.label, `${attrs}${f.type === "date" ? ' dir="ltr"' : ""}`, item[f.key], { type: "text", placeholder: f.type === "date" ? (state.doc.lang === "ar" ? "2024" : "2024") : "" });
    if (f.span === 2) { flush(); parts.push(html); } else { buffer.push(html); }
  }
  flush();

  return `
    <div class="item-card">
      <div class="item-top">
        <span class="item-label">${esc(t("f.item"))} ${idx + 1}</span>
        <div class="item-tools">
          <button type="button" class="icon-btn danger" data-act="delitem" data-i="${idx}" title="${esc(t("f.removeItem"))}">✕</button>
        </div>
      </div>
      ${parts.join("")}
    </div>`;
}

function sectionCard(sec, idx) {
  const isItems = SECTION_TYPES[sec.type].kind === "items";
  const body = isItems
    ? `<div class="cv-list">${(sec.items || []).map((it, i) => itemEditor(sec, it, i)).join("")}</div>
       <div class="add-row"><button type="button" class="btn tiny" data-act="additem">+ ${esc(t("f.addItem"))}</button></div>`
    : fieldRow("f.summary", `data-sec-text="1"`, sec.text, { type: "textarea", rows: 5, hint: t("f.summaryHint") });

  return `
    <div class="card ${sec.hidden ? "is-hidden" : ""}" data-sec="${sec.id}">
      <div class="card-head">
        <span class="card-grip">${idx + 1}</span>
        <input class="card-title-input" type="text" data-act="title" value="${esc(sec.title)}" placeholder="${esc(t("sec.renameHint"))}" aria-label="${esc(t("sec.renameHint"))}">
        <div class="card-tools">
          <button type="button" class="icon-btn" data-act="up" title="${esc(t("sec.moveUp"))}">↑</button>
          <button type="button" class="icon-btn" data-act="down" title="${esc(t("sec.moveDown"))}">↓</button>
          <button type="button" class="icon-btn" data-act="hide" title="${esc(sec.hidden ? t("sec.show") : t("sec.hide"))}">${sec.hidden ? "◌" : "◉"}</button>
          <button type="button" class="icon-btn danger" data-act="delsec" title="${esc(t("sec.remove"))}">✕</button>
        </div>
      </div>
      <div class="card-body">${body}</div>
    </div>`;
}

function renderEditor() {
  const host = $("#editorBody");
  if (!host) return;
  const addOptions = TYPE_ORDER.map(id => `<option value="${id}">${esc(t("type." + id))}</option>`).join("");
  host.innerHTML = personalCard()
    + state.doc.sections.map((s, i) => sectionCard(s, i)).join("")
    + `<div class="card"><div class="card-body">
         <div class="add-row">
           <select class="sel" id="addTypeSel" style="flex:1 1 auto; max-width:none;">${addOptions}</select>
           <button type="button" class="btn" data-act="addsec">+ ${esc(t("sec.addSection"))}</button>
         </div>
       </div></div>`;
}

/* delegated editor events */
function bindEditorOnce() {
  const host = $("#editorBody");
  if (!host || host.dataset.bound) return;
  host.dataset.bound = "1";

  const sectionOf = node => {
    const card = node.closest("[data-sec]");
    if (!card) return null;
    return state.doc.sections.find(s => s.id === card.dataset.sec) || null;
  };

  host.addEventListener("input", ev => {
    const el = ev.target;
    if (el.dataset.bind) {
      const path = el.dataset.bind.split(".");
      let obj = state.doc;
      for (let i = 0; i < path.length - 1; i++) obj = obj[path[i]];
      obj[path[path.length - 1]] = el.value;
      updatePreview();
      return;
    }
    if (el.dataset.link !== undefined) {
      const i = Number(el.dataset.link);
      if (state.doc.meta.links[i]) { state.doc.meta.links[i].url = el.value; updatePreview(); }
      return;
    }
    const sec = sectionOf(el);
    if (!sec) return;
    if (el.dataset.secText) { sec.text = el.value; updatePreview(); return; }
    if (el.dataset.field) {
      const item = sec.items[Number(el.dataset.item)];
      if (!item) return;
      const f = el.dataset.field;
      if (SECTION_TYPES[sec.type].fields.find(x => x.key === f && x.type === "bullets")) {
        item.bullets = el.value.split("\n").map(s => s.trim()).filter(Boolean);
      } else if (el.type === "checkbox") {
        item[f] = el.checked;
      } else {
        item[f] = el.value;
      }
      updatePreview();
      return;
    }
    if (el.dataset.act === "title") {
      sec.title = el.value;
      sec.titleAuto = false;
      updatePreview();
    }
  });

  host.addEventListener("change", ev => {
    const el = ev.target;
    if (el.type === "checkbox" && el.dataset.field) {
      const sec = sectionOf(el);
      const item = sec && sec.items[Number(el.dataset.item)];
      if (item) { item[el.dataset.field] = el.checked; updatePreview(); }
    }
  });

  host.addEventListener("click", ev => {
    const btn = ev.target.closest("[data-act]");
    const docLangBtn = ev.target.closest("[data-doclang]");
    if (docLangBtn) { setDocLang(docLangBtn.dataset.doclang); return; }
    if (!btn) return;
    const act = btn.dataset.act;
    const sec = sectionOf(btn);
    const i = state.doc.sections.indexOf(sec);

    if (act === "addlink") {
      state.doc.meta.links.push({ url: "" });
      renderEditor(); updatePreview(); return;
    }
    if (act === "dellink") {
      state.doc.meta.links.splice(Number(btn.dataset.i), 1);
      renderEditor(); updatePreview(); return;
    }
    if (act === "addsec") {
      const sel = $("#addTypeSel");
      const type = sel ? sel.value : "custom";
      state.doc.sections.push(blankSection(type, state.doc.lang));
      renderEditor(); updatePreview(); return;
    }
    if (!sec) return;
    if (act === "additem") {
      sec.items.push(blankItem(sec.type));
      renderEditor(); updatePreview(); return;
    }
    if (act === "delitem") {
      sec.items.splice(Number(btn.dataset.i), 1);
      renderEditor(); updatePreview(); return;
    }
    if (act === "up" && i > 0) {
      state.doc.sections.splice(i - 1, 0, state.doc.sections.splice(i, 1)[0]);
      renderEditor(); updatePreview(); return;
    }
    if (act === "down" && i < state.doc.sections.length - 1) {
      state.doc.sections.splice(i + 1, 0, state.doc.sections.splice(i, 1)[0]);
      renderEditor(); updatePreview(); return;
    }
    if (act === "hide") {
      sec.hidden = !sec.hidden;
      renderEditor(); updatePreview(); return;
    }
    if (act === "delsec") {
      state.doc.sections.splice(i, 1);
      renderEditor(); updatePreview(); return;
    }
  });
}

function setDocLang(lang) {
  const next = lang === "ar" ? "ar" : "en";
  if (state.doc.lang === next) return;
  state.doc.lang = next;
  for (const s of state.doc.sections) {
    if (s.titleAuto) s.title = (SECTION_TITLES[next] || SECTION_TITLES.en)[s.type] || s.title;
  }
  renderEditor();
  renderView();
  updatePreview();
}

/* ===========================================================
   views: preview / ats / text
   =========================================================== */
function setView(view) {
  state.ui.view = view;
  renderView();
}

function renderView() {
  const v = state.ui.view;
  $$(".ptab").forEach(b => b.classList.toggle("is-on", b.dataset.view === v));
  $("#previewScroll").hidden = v !== "preview";
  $("#atsPanel").hidden = v !== "ats";
  $("#textPanel").hidden = v !== "text";
  if (v === "ats") renderAts();
  if (v === "text") renderText();
}

function renderText() {
  const host = $("#textPanel");
  if (!host) return;
  host.innerHTML = `<div class="side-inner">
      <div class="panel-box">
        <h3>${esc(t("text.title"))}</h3>
        <p>${esc(t("text.intro"))}</p>
      </div>
      <pre class="plaintext" dir="${state.doc.lang === "ar" ? "rtl" : "ltr"}">${esc(plainText(state.doc))}</pre>
    </div>`;
}

function scoreColor(score) {
  return score >= 80 ? "#15803d" : score >= 55 ? "#b45309" : "#b91c1c";
}

function renderAts() {
  const host = $("#atsPanel");
  if (!host) return;
  const res = analyze(state.doc, state.jd);
  const color = scoreColor(res.score);
  const circ = 2 * Math.PI * 34;
  const dash = circ * (res.score / 100);
  const issues = res.checks.filter(c => c.level !== "pass").length;

  const checksHTML = res.checks.map(c => {
    const title = c.id === "keywords"
      ? (state.ui.lang === "ar" ? "مطابقة كلمات الإعلان" : "Job ad keyword match")
      : t("ats." + c.id + ".title");
    const detail = t("ats." + c.id + ".detail", c.data || {});
    const fix = t("ats." + c.id + ".fix");
    return `<div class="check ${c.level}">
      <div class="check-dot">${c.level === "pass" ? "✓" : c.level === "warn" ? "!" : "×"}</div>
      <div>
        <div class="check-title">${esc(title)}</div>
        ${c.level === "pass" ? "" : `<div class="check-detail">${esc(detail)}</div><div class="check-fix">${esc(fix)}</div>`}
      </div>
    </div>`;
  }).join("");

  const kw = res.keywords;
  const kwHTML = kw && kw.ok ? `
    <div class="panel-box" style="margin-top:4px;">
      <h3>${esc(t("ats.jdFound"))} (${kw.found.length}/${kw.tokens.length})</h3>
      <div class="kw-wrap">${kw.found.map(k => `<span class="kw">${esc(k)}</span>`).join("") || `<span class="empty-hint">${esc(t("ats.jdNone"))}</span>`}</div>
      <h3 style="margin-top:12px;">${esc(t("ats.jdMissing"))}</h3>
      <div class="kw-wrap">${kw.missing.map(k => `<span class="kw miss">${esc(k)}</span>`).join("") || `<span class="empty-hint">${esc(t("ats.noIssues"))}</span>`}</div>
    </div>` : "";

  host.innerHTML = `<div class="side-inner">
    <div class="panel-box">
      <div class="score-row">
        <svg class="score-ring" width="86" height="86" viewBox="0 0 86 86" aria-hidden="true">
          <circle cx="43" cy="43" r="34" fill="none" stroke="#e5e7eb" stroke-width="8"/>
          <circle cx="43" cy="43" r="34" fill="none" stroke="${color}" stroke-width="8"
                  stroke-linecap="round" stroke-dasharray="${dash} ${circ}"
                  transform="rotate(-90 43 43)"/>
        </svg>
        <div class="score-meta">
          <span class="score-num" style="color:${color}">${res.score}</span>
          <span class="score-cap">${esc(t("ats.scoreOf"))}</span>
          <span class="score-cap">${issues === 0 ? esc(t("ats.noIssues")) : "• " + issues}</span>
        </div>
      </div>
      <p style="margin:10px 0 0; font-size:12.5px; color:var(--muted);">${esc(t("ats.intro"))}</p>
    </div>
    <div class="check-list">${checksHTML}</div>
    <div class="panel-box">
      <h3>${esc(t("ats.jdTitle"))}</h3>
      <p>${esc(t("ats.jdHint"))}</p>
      <label class="field"><textarea id="jdInput" rows="5" placeholder="${esc(t("ats.jdPlaceholder"))}">${esc(state.jd)}</textarea></label>
      <div class="add-row" style="margin-top:8px;">
        <button type="button" class="btn primary tiny" id="jdBtn">${esc(t("ats.jdButton"))}</button>
      </div>
    </div>
    ${kwHTML}
  </div>`;

  const jd = host.querySelector("#jdInput");
  if (jd) jd.addEventListener("input", () => { state.jd = jd.value; });
  const jdBtn = host.querySelector("#jdBtn");
  if (jdBtn) jdBtn.onclick = () => { state.jd = jd ? jd.value : ""; renderAts(); };
}

/* ===========================================================
   export / import
   =========================================================== */
function fileName() {
  const base = String(state.doc.meta.name || "").trim().replace(/\s+/g, "-").replace(/[^\p{L}\p{N}-]/gu, "");
  return (base || "CV") + "-CV";
}

function openExportModal() {
  const modal = $("#modalRoot");
  modal.hidden = false;
  modal.innerHTML = `<div class="modal">
    <h3>${esc(t("action.exportTitle"))}</h3>
    <p class="sub">${esc(t("action.exportIntro"))}</p>
    <div class="panel-box" style="background:#fbfbfc;">
      <div style="font-size:13px; line-height:1.9;">
        1. ${esc(t("action.exportStep1"))}<br>
        2. ${esc(t("action.exportStep2"))}<br>
        3. ${esc(t("action.exportStep3"))}
      </div>
    </div>
    <p style="font-size:12.5px; color:var(--muted); margin:12px 0 0;">${esc(t("action.exportNote"))}</p>
    <p style="font-size:12.5px; color:var(--ink-2); margin:6px 0 0;">${esc(t("action.fileName", { name: fileName() + ".pdf" }))}</p>
    <div class="modal-actions">
      <button type="button" class="btn" data-close="1">${esc(t("btn.cancel"))}</button>
      <button type="button" class="btn primary" id="doPrintBtn">${esc(t("action.print"))}</button>
    </div>
  </div>`;
  modal.querySelector("[data-close]").onclick = closeModal;
  modal.querySelector("#doPrintBtn").onclick = () => { closeModal(); doPrint(); };
}

async function doPrint() {
  try { await document.fonts.ready; } catch (e) {}
  const prev = document.title;
  document.title = fileName();
  window.addEventListener("afterprint", () => { document.title = t("app.title"); }, { once: true });
  setTimeout(() => window.print(), 120);
  setTimeout(() => { document.title = prev; }, 60000);
}

function downloadJson() {
  const blob = new Blob([JSON.stringify(state.doc, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName() + ".json";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  toast(t("toast.saved"));
}

function pickJson() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json,.json";
  input.onchange = async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      state.doc = normalize(JSON.parse(text), state.ui.lang);
      renderEditor(); renderDesignBar(); renderView(); updatePreview();
      toast(t("toast.imported"));
    } catch (e) {
      toast(t("toast.error"));
    }
  };
  input.click();
}

/* ===========================================================
   toast + modal
   =========================================================== */
let toastTimer = null;
function toast(msg) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function closeModal() {
  const m = $("#modalRoot");
  m.hidden = true;
  m.innerHTML = "";
}

/* ===========================================================
   import an existing CV
   =========================================================== */
function openImport() {
  openImportModal({
    t,
    modalRoot: $("#modalRoot"),
    close: closeModal,
    getDoc: () => state.doc,
    apply: doc => {
      state.doc = doc;
      renderEditor();
      renderDesignBar();
      renderView();
      updatePreview();
      const body = $("#editorBody");
      if (body) body.scrollTop = 0;
    },
    toast
  });
}

/* ===========================================================
   wiring
   =========================================================== */
function wire() {
  bindEditorOnce();
  renderDesignBar();

  $$("#uiLangSeg .seg-btn").forEach(b => b.onclick = () => setUiLang(b.dataset.uilang));
  $$(".ptab").forEach(b => b.onclick = () => setView(b.dataset.view));
  $$("#mobileSwitch .ms-btn").forEach(b => b.onclick = () => {
    state.ui.pane = b.dataset.pane;
    applyStaticText();
    if (state.ui.pane === "preview") { fitZoom(); updatePageCount(); }
  });

  const imp = $("#importBtn");
  if (imp) imp.onclick = openImport;

  const ex = $("#exampleBtn");
  if (ex) ex.onclick = () => {
    state.doc = sampleDoc(state.doc.lang);
    renderEditor(); renderDesignBar(); renderView(); updatePreview();
    toast(t("toast.example"));
  };

  const rs = $("#resetBtn");
  if (rs) rs.onclick = () => {
    const modal = $("#modalRoot");
    modal.hidden = false;
    modal.innerHTML = `<div class="modal">
      <h3>${esc(t("resetDoc"))}</h3>
      <p class="sub">${esc(t("confirm.reset"))}</p>
      <div class="modal-actions">
        <button type="button" class="btn" data-close="1">${esc(t("btn.cancel"))}</button>
        <button type="button" class="btn danger" id="resetGo">${esc(t("confirm.resetYes"))}</button>
      </div>
    </div>`;
    modal.querySelector("[data-close]").onclick = closeModal;
    modal.querySelector("#resetGo").onclick = () => {
      state.doc = blankDoc(state.doc.lang);
      renderEditor(); renderDesignBar(); renderView(); updatePreview();
      closeModal();
      toast(t("toast.reset"));
    };
  };

  const modal = $("#modalRoot");
  modal.addEventListener("click", ev => { if (ev.target === modal) closeModal(); });
  document.addEventListener("keydown", ev => {
    if (ev.key === "Escape" && !modal.hidden) closeModal();
  });
}

/* go */
boot();

/* a small hook so the headless checks can read what the parser produced */
window.CVWriter = {
  get doc() { return state.doc; },
  setDoc(doc) { state.doc = doc; renderEditor(); renderDesignBar(); renderView(); updatePreview(); },
  extract: file => extractFile(file),
  applyImport: (res, mode) => {
    state.doc = applyImport(state.doc, res, mode);
    renderEditor(); renderDesignBar(); renderView(); updatePreview();
    return state.doc;
  }
};
