/* ===========================================================
   ats.js — the checks behind the "ATS check" tab.
   It reads the document (the same data that produces the PDF) and
   reports what hiring software looks for. Nothing here is a guess
   about a specific vendor: these are the rules parsers follow.
   =========================================================== */

import { SECTION_TYPES } from "./schema.js";
import { plainText, dateRange } from "./render.js";

const STANDARD_HEADINGS = {
  en: {
    summary: ["summary", "professional summary", "profile", "objective", "about", "about me"],
    experience: ["experience", "work experience", "professional experience", "employment", "employment history"],
    education: ["education", "academic background", "education and training"],
    projects: ["projects", "personal projects", "selected projects", "side projects"],
    skills: ["skills", "technical skills", "core skills", "skills and tools", "technologies"],
    certifications: ["certifications", "certificates", "licenses", "certifications and courses", "courses"],
    languages: ["languages", "language skills"],
    custom: []
  },
  ar: {
    summary: ["الملخص المهني", "الملخص", "ملخص", "نبذة", "النبذة", "نبذة عني", "الهدف الوظيفي", "الملف الشخصي"],
    experience: ["الخبرات العملية", "الخبرة العملية", "الخبرات", "الخبرة", "الخبرات المهنية", "الخبرة المهنية"],
    education: ["التعليم", "المؤهل العلمي", "التعليم والمؤهلات", "المؤهلات العلمية"],
    projects: ["المشاريع", "المشروعات", "مشاريع شخصية"],
    skills: ["المهارات", "المهارات التقنية", "المهارات والخبرات التقنية"],
    certifications: ["الشهادات", "شهادات", "الدورات", "الشهادات والدورات"],
    languages: ["اللغات", "اللغات الأجنبية"],
    custom: []
  }
};

const VERBS = {
  en: new Set(("built led developed designed implemented architected created improved reduced increased delivered launched migrated automated optimized optimised refactored maintained managed mentored taught trained coordinated integrated deployed tested analysed analyzed audited wrote documented negotiated supported resolved troubleshot monitored supervised collaborated spearheaded established achieved grew scaled cut saved shipped owned drove ran rebuilt upgraded configured migrated migrated handled processed reviewed streamlined secured migrated forecasted planned organised organized scheduled reported presented advised coached facilitated translated negotiated won sold recruited hired onboarded").split(/\s+/)),
  ar: new Set(("بنيت قدت طورت صممت نفذت أنشأت انشأت حسنت حسّنت خفضت خفّضت زدت أطلقت اطلقت أتمتت أعدت هيكلة دعمت أدرت ادرت دربت نسقت دمجت نشرت اختبرت حللت وثقت راقبت عالجت ساهمت أشرفت اشرفت نظمت خططت قدمت راجعت طورت أنجزت انجزت رفعت قللت حققت سلمت أكملت اكملت حولت جمعت بنيت ساعدت حللت كتبت بحثت استخدمت دققت").split(/\s+/))
};

const STOPWORDS = {
  en: new Set(("a an the and or of to in for with on at by from as is are be been being will would can could should may might must have has had do does did not no nor but if then than that this these those you your our their his her its we they i it he she them us my me about into over under between across per via using use used work works working experience years year role job team teams company companies position candidate candidates applicant applicants required require requirements preferred plus etc new all any more most other some such only own same so too very just also well able strong good excellent great must need needs needed within without while during before after above below up down out off again further once here there when where why how what which who whom whose both each few many much please apply application applications send sent email contact details please looking look join joining help helping support supporting build building develop developing manage managing lead leading create creating design designing deliver delivering drive driving ensure ensuring provide providing including include includes").split(/\s+/)),
  ar: new Set(("في من على إلى الى عن مع أن ان أو او ثم قد كان كانت يكون تكون هو هي هم نحن أنا انا لك له لها لهم هذا هذه ذلك تلك التي الذي الذين ما لا لم لن إن إذا اذا كل بعض غير بين عند لدى حتى كما أيضا ايضا فقط حول خلال بعد قبل فوق تحت أي اي أي من إلى خلال يكون يعمل تعمل العمل وظيفة وظائف الشركة شركة فريق فرق خبرة سنوات سنة مطلوب مطلوبة مطلوبين يفضل يفضل أن يكون لديه لديها لديكم لدينا نحن يمكن ممكن يجب سوف تم يتم ومن وعلى وفي إلى عن هذا هذه تلك هناك هنا حيث بشكل جدا جدًا معنا معك لدينا علي علينا إن من نحن أنت انتم انتمي الوظيفة الوظائف إعلان اعلان تقديم السيرة الذاتية الرجاء يرجى نرجو برجاء").split(/\s+/))
};

const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{1F1E6}-\u{1F1FF}\u{2190}-\u{21FF}\u{2700}-\u{27BF}]/u;
const ARABIC = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;

function words(s) {
  return String(s || "").trim().split(/\s+/).filter(Boolean);
}

function visibleContentSections(doc) {
  return (doc.sections || []).filter(s => {
    if (s.hidden) return false;
    if (s.type === "summary") return String(s.text || "").trim().length > 0;
    return (s.items || []).some(it =>
      (it.bullets && it.bullets.length) ||
      SECTION_TYPES[s.type].fields.some(f => f.type === "text" && String(it[f.key] || "").trim())
    );
  });
}

function allBullets(doc) {
  const out = [];
  for (const s of visibleContentSections(doc)) {
    if (SECTION_TYPES[s.type].kind !== "items") continue;
    for (const it of s.items || []) for (const b of it.bullets || []) if (String(b).trim()) out.push(String(b).trim());
  }
  return out;
}

function itemLines(doc) {
  const out = [];
  for (const s of visibleContentSections(doc)) {
    if (SECTION_TYPES[s.type].kind !== "items") continue;
    for (const it of s.items || []) {
      const primary = it.role || it.degree || it.name || it.title || it.label || it.name || "";
      const secondary = it.org || it.subtitle || it.items || "";
      if (String(primary).trim() || String(secondary).trim()) {
        out.push({ sec: s, item: it, text: (String(primary) + " " + String(secondary)).trim() });
      }
    }
  }
  return out;
}

function startsWithVerb(bullet, lang) {
  let first = String(bullet).trim().split(/\s+/)[0] || "";
  first = first.replace(/^[^\p{L}\p{N}]+/u, "").replace(/[^\p{L}\p{N}]+$/u, "").toLowerCase();
  if (lang === "ar") first = first.replace(/^و/, "");
  return (VERBS[lang] || VERBS.en).has(first);
}

export function keywordTokens(text, lang) {
  const norm = String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#.\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const stop = STOPWORDS[lang] || STOPWORDS.en;
  const counts = new Map();
  for (const w of norm.split(" ")) {
    const tok = w.replace(/^\.+|\.+$/g, "");
    if (!tok || tok.length < 3) continue;
    if (/^\d+$/.test(tok)) continue;
    if (stop.has(tok)) continue;
    counts.set(tok, (counts.get(tok) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(e => e[0]);
}

export function keywordMatch(doc, jdText) {
  const lang = doc.lang === "ar" ? "ar" : "en";
  const tokens = keywordTokens(jdText, lang).slice(0, 24);
  if (tokens.length < 4) return { ok: false, tokens: [], found: [], missing: [], coverage: 0 };
  const cv = " " + keywordTokens(plainText(doc) + " " + JSON.stringify(doc), lang).join(" ") + " ";
  const found = tokens.filter(tk => cv.includes(" " + tk + " "));
  const missing = tokens.filter(tk => !found.includes(tk));
  return { ok: true, tokens, found, missing, coverage: Math.round((found.length / tokens.length) * 100) };
}

export function analyze(doc, jdText) {
  const lang = doc.lang === "ar" ? "ar" : "en";
  const checks = [];
  const m = doc.meta || {};
  const push = (id, level, weight, data) => checks.push({ id, level, weight, data: data || {} });

  /* --- contact --- */
  const email = String(m.email || "").trim();
  const emailOk = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email);
  push("email", emailOk ? "pass" : "fail", 12);

  const phoneDigits = String(m.phone || "").replace(/[^\d]/g, "");
  push("phone", phoneDigits.length >= 8 ? "pass" : "fail", 8);

  push("location", String(m.location || "").trim() ? "pass" : "warn", 4);

  const links = (m.links || []).filter(l => String(l && l.url || "").trim());
  push("links", links.length ? "pass" : "warn", 5);

  /* --- headings --- */
  const std = STANDARD_HEADINGS[lang];
  const odd = [];
  for (const s of visibleContentSections(doc)) {
    const title = String(s.title || "").trim().toLowerCase();
    const allowed = std[s.type] || [];
    if (!allowed.length) continue; // custom sections are free-form
    if (!allowed.includes(title)) odd.push(String(s.title || "").trim());
  }
  push("headings", odd.length ? "warn" : "pass", 8, { list: odd.join("، ") });

  /* --- dates --- */
  let missingDates = 0;
  for (const s of visibleContentSections(doc)) {
    if (!["experience", "education", "custom"].includes(s.type)) continue;
    for (const it of s.items || []) {
      const hasAny = String(it.role || it.degree || it.title || it.org || "").trim();
      if (!hasAny) continue;
      if (!dateRange(it, lang)) missingDates++;
    }
  }
  push("dates", missingDates ? "warn" : "pass", 10, { n: missingDates });

  /* --- bullets --- */
  let thin = 0;
  for (const s of visibleContentSections(doc)) {
    if (!["experience", "projects", "custom"].includes(s.type)) continue;
    for (const it of s.items || []) {
      const hasAny = String(it.role || it.name || it.title || it.org || "").trim();
      if (!hasAny) continue;
      const n = (it.bullets || []).filter(b => String(b).trim()).length;
      if (n < 2) thin++;
    }
  }
  push("bullets", thin ? "warn" : "pass", 8, { n: thin });

  /* --- bullet quality --- */
  const bs = allBullets(doc);
  if (bs.length >= 3) {
    const verbHits = bs.filter(b => startsWithVerb(b, lang)).length;
    const pct = Math.round((verbHits / bs.length) * 100);
    push("verbs", pct >= 60 ? "pass" : "warn", 6, { n: pct });
    const numHits = bs.filter(b => /\d/.test(b)).length;
    const npct = Math.round((numHits / bs.length) * 100);
    push("numbers", npct >= 25 ? "pass" : "warn", 6, { n: npct });
  } else {
    push("verbs", "pass", 6, { n: 0 });
    push("numbers", "pass", 6, { n: 0 });
  }

  /* --- summary --- */
  const summarySec = visibleContentSections(doc).find(s => s.type === "summary");
  const summaryWords = summarySec ? words(summarySec.text).length : 0;
  const summaryOk = summaryWords >= 25 && summaryWords <= 90;
  push("summary", summaryOk ? "pass" : (summaryWords === 0 ? "fail" : "warn"), 6, { n: summaryWords });

  /* --- skills --- */
  let skillCount = 0;
  for (const s of visibleContentSections(doc)) {
    if (s.type !== "skills") continue;
    for (const it of s.items || []) {
      skillCount += String(it.items || "").split(/[,،;]/).map(x => x.trim()).filter(Boolean).length;
    }
  }
  push("skills", skillCount >= 6 ? "pass" : "warn", 6, { n: skillCount });

  /* --- hygiene --- */
  const raw = plainText(doc);
  const dirty = EMOJI.test(raw) || /\t/.test(raw);
  push("hygiene", dirty ? "warn" : "pass", 4);

  /* --- length --- */
  const totalWords = words(raw).length;
  push("length", totalWords >= 180 && totalWords <= 950 ? "pass" : "warn", 6, { n: totalWords });

  /* --- arabic face: some Arabic sans faces lose letter order in the PDF text layer --- */
  if (lang === "ar") {
    const font = (doc.design && doc.design.font) || "inter";
    const sansArabic = font === "plex" || font === "cairo";
    push("font", sansArabic ? "warn" : "pass", 4, {});
  }

  /* --- bidi mixing --- */
  let mixed = 0;
  for (const line of raw.split("\n")) {
    if (line.length < 40) continue;
    if (ARABIC.test(line) && LATIN.test(line)) {
      const ar = (line.match(/[\u0600-\u06FF]/g) || []).length;
      const la = (line.match(/[A-Za-z]/g) || []).length;
      const share = Math.min(ar, la) / (ar + la);
      if (share > 0.25) mixed++;
    }
  }
  push("text", mixed >= 2 ? "warn" : "pass", 4, { n: mixed });

  /* --- keywords (only when an ad is pasted) --- */
  let kw = null;
  if (jdText && String(jdText).trim().length > 40) {
    kw = keywordMatch(doc, jdText);
    if (kw.ok) {
      const lvl = kw.coverage >= 55 ? "pass" : kw.coverage >= 30 ? "warn" : "fail";
      push("keywords", lvl, 10, { n: kw.coverage });
    }
  }

  let total = 0;
  let got = 0;
  for (const c of checks) {
    total += c.weight;
    got += c.weight * (c.level === "pass" ? 1 : c.level === "warn" ? 0.55 : 0);
  }
  const score = total ? Math.round((got / total) * 100) : 0;
  return { score, checks, keywords: kw };
}

export function keywordsCheckText(lang) {
  return lang === "ar"
    ? { title: "مطابقة كلمات الإعلان", detail: "{n}% من كلمات الإعلان موجودة في السيرة.", fix: "ضيف الكلمات الناقصة اللي عندك خبرة فيها فعلاً، من غير ما تخترع خبرة." }
    : { title: "Job ad keyword match", detail: "{n}% of the ad's words appear in your CV.", fix: "Add the missing words you genuinely have experience with. Do not invent experience." };
}
