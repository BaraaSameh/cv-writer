/* ===========================================================
   importui.js — the "import an existing CV" dialog.
   Two steps: pick a file, then look at what was read and fix it in
   the editor. Nothing is applied until the person presses the button.
   =========================================================== */

import { extractFile, applyImport, isBlankDoc } from "./import.js";
import { esc } from "./render.js";
import { blankSection, blankItem } from "./schema.js";

const FIELD_ORDER = ["name", "headline", "email", "phone", "location", "links"];
const SECTION_ORDER = ["summary", "experience", "education", "skills", "projects", "certifications", "languages"];

export function openImportModal(ctx) {
  const { t, modalRoot, close, getDoc, apply, toast } = ctx;
  let result = null;
  let includeLeftover = true;

  const show = html => {
    modalRoot.hidden = false;
    modalRoot.innerHTML = `<div class="modal imp-modal">${html}</div>`;
  };

  /* ---------- step 1: the file ---------- */
  function stepPick() {
    show(`
      <h3>${esc(t("imp.title"))}</h3>
      <p class="sub">${esc(t("imp.intro"))}</p>
      <label class="drop" id="dropZone">
        <input type="file" id="impFile" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden>
        <span class="drop-icon" aria-hidden="true">⤒</span>
        <span class="drop-main">${esc(t("imp.pick"))}</span>
        <span class="drop-sub">${esc(t("imp.pickHint"))}</span>
      </label>
      <p class="imp-privacy">${esc(t("imp.privacy"))}</p>
      <div class="modal-actions">
        <button type="button" class="btn" data-close="1">${esc(t("btn.cancel"))}</button>
      </div>
    `);
    const zone = modalRoot.querySelector("#dropZone");
    const input = modalRoot.querySelector("#impFile");
    modalRoot.querySelector("[data-close]").onclick = close;

    input.onchange = () => {
      const file = input.files && input.files[0];
      if (file) run(file);
    };
    zone.addEventListener("dragover", ev => { ev.preventDefault(); zone.classList.add("is-over"); });
    zone.addEventListener("dragleave", () => zone.classList.remove("is-over"));
    zone.addEventListener("drop", ev => {
      ev.preventDefault();
      zone.classList.remove("is-over");
      const file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      if (file) run(file);
    });
  }

  /* ---------- step 2: reading ---------- */
  function stepReading(file, pages) {
    show(`
      <h3>${esc(t("imp.reading"))}</h3>
      <p class="sub">${esc(file.name || "")}</p>
      <div class="imp-progress"><div class="imp-bar"></div></div>
      <p class="imp-note" id="impProgress">${esc(pages ? t("imp.pageOf", { n: pages }) : t("imp.working"))}</p>
    `);
  }

  async function run(file) {
    stepReading(file, 0);
    let res;
    try {
      res = await extractFile(file, (page, pages) => {
        const el = modalRoot.querySelector("#impProgress");
        if (el) el.textContent = t("imp.pageOf", { n: page, total: pages });
      });
    } catch (err) {
      return stepError(err && err.message ? err.message : "unreadable", file);
    }
    if (!res.ok) return stepError(res.code, file, res);
    result = res;
    stepReview(file);
  }

  /* ---------- step 3: an honest error ---------- */
  function stepError(code, file, res) {
    const key = "imp.err." + code;
    const known = ["unsupported", "unreadable", "scanned", "encrypted", "doc-old", "too-big", "no-file", "old-browser"];
    const title = t(known.includes(code) ? key + ".title" : "imp.err.unreadable.title");
    const body = t(known.includes(code) ? key + ".body" : "imp.err.unreadable.body");
    show(`
      <h3>${esc(t("imp.title"))}</h3>
      <div class="notice danger"><strong>${esc(title)}</strong><br>${esc(body)}</div>
      ${res && res.chars ? `<p class="imp-note">${esc(t("imp.charsFound", { n: res.chars }))}</p>` : ""}
      <div class="modal-actions">
        <button type="button" class="btn" data-close="1">${esc(t("btn.close"))}</button>
        <button type="button" class="btn primary" id="impAgain">${esc(t("imp.tryAnother"))}</button>
      </div>
    `);
    modalRoot.querySelector("[data-close]").onclick = close;
    modalRoot.querySelector("#impAgain").onclick = stepPick;
  }

  /* ---------- step 4: what was read ---------- */
  function stepReview(file) {
    const r = result;
    const rep = r.report;
    const blank = isBlankDoc(getDoc());
    const lang = r.lang;

    const fieldRow = item => {
      const label = t("imp.field." + item.key);
      const value = item.value ? item.value : "";
      const isCount = ["links", "summary", "experience", "education", "skills", "projects", "certifications", "languages"].includes(item.key);
      const shown = isCount ? t("imp.count", { n: value }) : value;
      return `<li class="imp-row is-ok"><span class="imp-tick">✓</span><span class="imp-key">${esc(label)}</span><span class="imp-val" dir="auto">${esc(shown)}</span></li>`;
    };
    const missRow = key =>
      `<li class="imp-row is-miss"><span class="imp-tick">—</span><span class="imp-key">${esc(t("imp.field." + key))}</span><span class="imp-val">${esc(t("imp.notFound"))}</span></li>`;

    const filledKeys = new Set(rep.filled.map(f => f.key));
    const metaHTML = FIELD_ORDER.map(k => (filledKeys.has(k) ? fieldRow(rep.filled.find(f => f.key === k)) : missRow(k))).join("");
    const secHTML = SECTION_ORDER.map(k => (filledKeys.has(k) ? fieldRow(rep.filled.find(f => f.key === k)) : missRow(k))).join("");

    const warnings = [];
    warnings.push(`<li>${esc(t("imp.warn.imperfect"))}</li>`);
    if (r.warnings.includes("columns")) warnings.push(`<li>${esc(t("imp.warn.columns"))}</li>`);
    if (r.warnings.includes("noSections")) warnings.push(`<li>${esc(t("imp.warn.noSections"))}</li>`);
    if (lang === "ar") warnings.push(`<li>${esc(t("imp.warn.arabic"))}</li>`);

    const preview = r.lines.slice(0, 80).map(l => l.text).join("\n");

    show(`
      <h3>${esc(t("imp.reviewTitle"))}</h3>
      <p class="sub">${esc(t("imp.fileInfo", {
        name: file.name || "",
        pages: r.pages || 1,
        chars: r.chars
      }))}</p>
      <p class="imp-lang">${esc(t("imp.detected", { lang: lang === "ar" ? t("imp.langAr") : t("imp.langEn") }))}</p>

      <ul class="imp-warns">${warnings.join("")}</ul>

      <div class="imp-grid">
        <div>
          <h4 class="imp-h4">${esc(t("imp.personal"))}</h4>
          <ul class="imp-list">${metaHTML}</ul>
        </div>
        <div>
          <h4 class="imp-h4">${esc(t("imp.sections"))}</h4>
          <ul class="imp-list">${secHTML}</ul>
        </div>
      </div>

      ${r.leftover.length ? `
        <div class="imp-leftover">
          <label class="inline-check">
            <input type="checkbox" id="impLeftover" ${includeLeftover ? "checked" : ""}>
            ${esc(t("imp.leftover", { n: r.leftover.length }))}
          </label>
          <p class="imp-note">${esc(t("imp.leftoverHint"))}</p>
        </div>` : ""}

      <details class="imp-details">
        <summary>${esc(t("imp.showText"))}</summary>
        <pre class="plaintext" dir="${lang === "ar" ? "rtl" : "ltr"}">${esc(preview)}</pre>
      </details>

      <div class="imp-mode">
        <span class="imp-mode-label">${esc(t("imp.mode"))}</span>
        <label class="inline-check"><input type="radio" name="impMode" value="fill" ${blank ? "" : "checked"}> ${esc(t("imp.modeFill"))}</label>
        <label class="inline-check"><input type="radio" name="impMode" value="replace" ${blank ? "checked" : ""}> ${esc(t("imp.modeReplace"))}</label>
      </div>

      <div class="modal-actions">
        <button type="button" class="btn" id="impBack">${esc(t("imp.tryAnother"))}</button>
        <button type="button" class="btn primary" id="impApply">${esc(t("imp.apply"))}</button>
      </div>
    `);

    const left = modalRoot.querySelector("#impLeftover");
    if (left) left.onchange = () => { includeLeftover = left.checked; };
    modalRoot.querySelector("#impBack").onclick = stepPick;
    modalRoot.querySelector("#impApply").onclick = () => {
      const modeEl = modalRoot.querySelector('input[name="impMode"]:checked');
      const mode = modeEl ? modeEl.value : "replace";
      const out = applyImport(getDoc(), withLeftover(result, includeLeftover, lang), mode);
      apply(out);
      close();
      toast(t("imp.done"));
    };
  }

  function withLeftover(r, include, lang) {
    if (!include || !r.leftover.length) return r;
    const sec = blankSection("custom", lang);
    sec.title = lang === "ar" ? "نص مستورد" : "Imported text";
    sec.titleAuto = false;
    const item = blankItem("custom");
    item.bullets = r.leftover.slice(0, 60);
    sec.items = [item];
    const doc = JSON.parse(JSON.stringify(r.doc));
    doc.sections.push(sec);
    return Object.assign({}, r, { doc });
  }

  stepPick();
}
