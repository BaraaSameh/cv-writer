/* ===========================================================
   cvmap.js — lines of text -> the document the editor edits.
   Every guess here is a guess. The report says what was filled,
   what was left empty and what could not be placed, so the UI can
   show it and the person can fix it.
   =========================================================== */

import { normalize, blankSection, blankItem, SECTION_TYPES } from "./schema.js";
import { SECTION_TITLES } from "./i18n.js";

/* ---------------- section headings ---------------- */

const HEADING_WORDS = {
  summary: [
    "summary", "professionalsummary", "personalsummary", "profilesummary", "profile", "about",
    "aboutme", "objective", "careerobjective", "personalstatement", "overview", "introduction",
    "الملخص", "الملخصالمهني", "الملخصالشخصي", "نبذة", "نبذةعني", "عني", "الهدفالوظيفي", "الهدف",
    "الملفالشخصي", "تعريف", "مقدمة", "منأنا"
  ],
  experience: [
    "experience", "workexperience", "professionalexperience", "employment", "employmenthistory",
    "workhistory", "careerhistory", "professionalbackground", "relevantexperience", "jobs",
    "internships", "internship", "trainingships", "industrial training",
    "الخبرات", "الخبرة", "الخبرات العملية", "الخبرة العملية", "الخبرات المهنية", "خبرات العمل",
    "خبرة العمل", "المسار المهني", "الخبرات الوظيفية", "العمل", "فترات التدريب", "التدريب الصيفي"
  ],
  education: [
    "education", "academicbackground", "academics", "educationandtraining", "qualifications",
    "educationalbackground", "degrees", "study",
    "التعليم", "التعليموالمؤهلات", "المؤهلاتالعلمية", "المؤهلات", "الدراسة", "المؤهلالدراسي",
    "التعليمالأكاديمي", "التحصيلالدراسي"
  ],
  skills: [
    "skills", "technicalskills", "coreskills", "corecompetencies", "competencies", "keycompetencies",
    "technologies", "techstack", "technicalproficiency", "skillssummary", "areasofexpertise",
    "softskills", "personalskills", "interpersonalskills",
    "المهارات", "المهارات التقنية", "المهارات الفنية", "مهارات", "الكفاءات", "القدرات",
    "المهارات الشخصية", "المهارات البرمجية"
  ],
  projects: [
    "projects", "projectexperience", "personalprojects", "selectedprojects", "keyprojects",
    "sideprojects", "portfolio", "opensource",
    "المشاريع", "المشروعات", "مشاريع", "أعمالي", "الأعمال", "المشاريعالمميزة"
  ],
  certifications: [
    "certifications", "certificates", "certification", "licenses", "licensesandcertifications",
    "courses", "training", "professionaldevelopment", "coursesandcertificates",
    "الشهادات", "الشهاداتوالدورات", "الدورات", "الدوراتالتدريبية", "الشهاداتالمهنية",
    "الاعتمادات", "كورسات", "التدريب", "التدريبالعملي"
  ],
  languages: [
    "languages", "languageproficiency", "languageskills",
    "اللغات", "إجادةاللغات", "اللغة", "اللغاتالأجنبية"
  ],
  leadership: [
    "leadership", "leadershipexperience", "activities", "extracurricular", "extracurricularactivities",
    "volunteer", "volunteering", "volunteerexperience", "community", "communityservice",
    "القيادة", "الأنشطة", "الأنشطةالطلابية", "العملالتطوعي", "التطوع", "الأنشطةالقيادية"
  ],
  awards: [
    "awards", "honors", "honours", "achievements", "awardsandhonors", "accomplishments",
    "الجوائز", "الإنجازات", "الإنجازاتوالجوائز", "التكريمات"
  ],
  interests: ["interests", "hobbies", "personalinterests", "الاهتمامات", "الهوايات", "اهتمامات"],
  references: ["references", "referees", "المراجع", "التوصيات", "المراجع الشخصية"],
  personal: [
    "personalinformation", "personaldetails", "contact", "contactdetails", "contactinformation",
    "البياناتالشخصية", "المعلوماتالشخصية", "بياناتالاتصال", "البياناتالأساسية"
  ]
};

const TYPE_OF_HEADING = {
  summary: "summary",
  experience: "experience",
  education: "education",
  skills: "skills",
  projects: "projects",
  certifications: "certifications",
  languages: "languages",
  leadership: "custom",
  awards: "custom",
  interests: "custom",
  references: "custom",
  personal: "custom"
};

const HEADING_INDEX = (() => {
  const index = new Map();
  /* the keys go through the same normalisation as the text being matched,
     so "الخبرات العملية" and "الخبرات العمليه" both land on one key */
  for (const kind of Object.keys(HEADING_WORDS)) {
    for (const w of HEADING_WORDS[kind]) index.set(normHeading(w), kind);
  }
  return index;
})();

function normHeading(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[\u0640\u064B-\u0652\u0670]/g, "") /* tatweel + Arabic diacritics */
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^a-z\u0621-\u064A0-9]/g, "")
    .trim();
}

/* Levenshtein distance, small strings only. */
function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = new Array(n + 1);
  let cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    const t = prev; prev = cur; cur = t;
  }
  return prev[n];
}

/* Text pulled out of a PDF is not always letter perfect (Chrome drops a
   character in some Arabic words), so a heading a letter or two off still
   counts as that heading. */
function headingKind(text) {
  const key = normHeading(text);
  if (!key) return null;
  const exact = HEADING_INDEX.get(key);
  if (exact) return exact;
  if (key.length < 5) return null;
  let best = null;
  let bestD = Infinity;
  for (const [word, kind] of HEADING_INDEX) {
    if (Math.abs(word.length - key.length) > 2) continue;
    const d = editDistance(key, word);
    const limit = word.length <= 8 ? 1 : 2;
    if (d <= limit && d < bestD) { best = kind; bestD = d; }
  }
  return best;
}

/* ---------------- small helpers ---------------- */

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE_RE = /(?:\+|00)?[\d\u0660-\u0669][\d\u0660-\u0669\s().\u2013-]{6,}\d/;
const URL_RE = /(?:https?:\/\/)?(?:www\.)?(?:[a-z0-9-]+\.)+(?:com|net|org|io|dev|me|co|info|ai|app|xyz|so|sh|tech|site|online|blog|link|page|design|studio|portfolio|vercel\.app|github\.io)(?:\/[^\s|,;]*)?/gi;
const DATE_TOKEN = /(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s*)?(?:19|20)\d{2}|(?:0?[1-9]|1[0-2])\s*\/\s*(?:19|20)\d{2}|[\u0660-\u0669]{4}/gi;

const ROLE_WORDS = [
  "engineer", "developer", "instructor", "specialist", "intern", "internship", "lead", "leader",
  "head", "manager", "designer", "analyst", "teacher", "trainer", "coordinator", "consultant",
  "administrator", "architect", "technician", "assistant", "officer", "founder", "owner", "director",
  "supervisor", "tester", "programmer", "researcher", "scientist", "accountant", "sales", "support",
  "مطور", "مهندس", "مدرس", "مدرب", "أخصائي", "اخصائي", "رئيس", "مدير", "متدرب", "منسق", "استشاري",
  "مصمم", "محلل", "معلم", "فني", "مساعد", "مسؤول", "مؤسس", "مبرمج", "باحث", "محاسب"
];

const ORG_WORDS = [
  "inc", "llc", "ltd", "company", "co", "corp", "corporation", "group", "university", "college",
  "academy", "institute", "school", "bank", "foundation", "agency", "studio", "labs", "solutions",
  "systems", "software", "technologies", "consulting", "freelance", "remote",
  "شركة", "جامعة", "أكاديمية", "اكاديمية", "معهد", "بنك", "مؤسسة", "مجموعة", "مركز", "كلية", "مدرسة"
];

const PLACE_WORDS = [
  "cairo", "giza", "alexandria", "egypt", "riyadh", "jeddah", "dubai", "doha", "kuwait", "amman",
  "remote", "onsite", "hybrid", "online", "benha", "mansoura", "tanta", "sheikh zayed", "new cairo",
  "مصر", "القاهرة", "الجيزة", "الإسكندرية", "الاسكندرية", "الرياض", "جدة", "دبي", "الدوحة", "الكويت",
  "عمان", "عن بعد", "أونلاين", "اونلاين", "بنها", "المنصورة", "طنطا", "مدينة نصر", "الشيخ زايد",
  "السعودية", "الإمارات", "الامارات", "قطر", "الأردن", "الاردن", "الأقصر", "أسوان"
];

function hasArabic(s) { return /[\u0621-\u064A]/.test(s); }
function digitsOnly(s) { return String(s).replace(/[^\d\u0660-\u0669]/g, "").length; }
function clean(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
function titleish(s) { return /^[\p{Lu}\d\s&/()'’.,+-]+$/u.test(s) && s === s.toUpperCase(); }
function wordCount(s) { return clean(s).split(/\s+/).filter(Boolean).length; }
function hasRoleWord(s) {
  const low = s.toLowerCase();
  return ROLE_WORDS.some(w => low.includes(w));
}
function hasOrgWord(s) {
  const low = s.toLowerCase();
  return ORG_WORDS.some(w => low.includes(w));
}
function hasPlaceWord(s) {
  const low = s.toLowerCase();
  return PLACE_WORDS.some(w => low.includes(w));
}
function looksLikePlace(s) {
  const t = clean(s);
  if (!t || t.length > 48) return false;
  if (digitsOnly(t) > 2) return false;
  if (hasPlaceWord(t)) return true;
  return t.includes(",") && wordCount(t) <= 4;
}

/* ---------------- dates ---------------- */

export function parseDates(text) {
  const t = clean(text);
  const out = { start: "", end: "", current: false, rest: t, found: false };
  if (!t) return out;

  const present = /(present|current|now|ongoing|till date|to date|الآن|الان|حتى الآن|حتي الان|حاليا|حالياً|مستمر)/i.test(t);
  const tokens = [];
  let m;
  DATE_TOKEN.lastIndex = 0;
  while ((m = DATE_TOKEN.exec(t))) tokens.push({ value: m[0].trim(), index: m.index });

  if (tokens.length >= 2) {
    out.start = tokens[0].value;
    out.end = present ? "" : tokens[tokens.length - 1].value;
    out.current = present;
    out.found = true;
  } else if (tokens.length === 1) {
    out.start = tokens[0].value;
    out.current = present;
    out.found = true;
  } else if (present) {
    out.current = true;
    out.found = true;
  }
  if (!out.found) return out;

  /* take the dates (and the separators around them) out of the text */
  let rest = t;
  rest = rest.replace(DATE_TOKEN, " ");
  rest = rest.replace(/(present|current|now|ongoing|till date|to date|الآن|الان|حتى الآن|حتي الان|حاليا|حالياً|مستمر)/gi, " ");
  rest = rest.replace(/[–—-]\s*$/g, " ").replace(/^\s*[–—-]/g, " ");
  rest = rest.replace(/\(\s*\)/g, " ").replace(/\s*[|·•]\s*$/g, " ").replace(/^\s*[|·•]\s*/g, " ");
  out.rest = clean(rest);
  return out;
}

/* ---------------- entry heads ---------------- */

const SEPARATORS = /\s*[|—–]\s*|\s+-\s+|\s+at\s+|\s+@\s+|\s*،\s*|,\s+/i;

function splitParts(text) {
  return clean(text)
    .split(SEPARATORS)
    .map(p => clean(p.replace(/^[-–—|·•,\s]+|[-–—|·•,\s]+$/g, "")))
    .filter(Boolean);
}

function looksLikeEntryHead(line, bodySize, type) {
  const t = clean(line.text);
  if (!t) return false;
  if (line.bullet) return false;
  if (t.length > 140) return false;
  const dates = parseDates(t);
  if (dates.found) return true;
  if (SEPARATORS.test(t) && (hasRoleWord(t) || hasOrgWord(t) || type === "education")) return true;
  if (hasRoleWord(t) && t.length <= 70 && wordCount(t) <= 9 && !/[.!?]$/.test(t)) return true;
  return false;
}

function assignRoleOrg(parts, type) {
  const out = { primary: "", org: "", location: "" };
  const pool = parts.slice();
  const place = pool.find(p => looksLikePlace(p));
  if (place && pool.length > 1) {
    out.location = place;
    pool.splice(pool.indexOf(place), 1);
  }
  if (!pool.length) return out;

  if (type === "projects") {
    out.primary = pool[0] || "";
    out.org = pool.slice(1).join(", ");
    return out;
  }

  if (type === "education" && !hasRoleWord(pool[0]) && pool.length > 1) {
    out.primary = pool[0];
    out.org = pool.slice(1).join(" — ");
    return out;
  }

  const roleIdx = pool.findIndex(p => hasRoleWord(p));
  if (roleIdx === 0) {
    out.primary = pool[0];
    out.org = pool.slice(1).join(" — ");
  } else if (roleIdx > 0) {
    out.org = pool.slice(0, roleIdx).join(" — ");
    out.primary = pool[roleIdx];
    if (pool.length > roleIdx + 1) out.location = out.location || pool.slice(roleIdx + 1).join(" — ");
  } else {
    const orgIdx = pool.findIndex(p => hasOrgWord(p));
    if (orgIdx > 0) {
      out.primary = pool[orgIdx];
      out.org = pool.filter((_, i) => i !== orgIdx).join(" — ");
    } else {
      out.primary = pool[0];
      out.org = pool.slice(1).join(" — ");
    }
  }
  return out;
}

function newItem(type) {
  const item = blankItem(type);
  return item;
}

/* ---------------- section body parsers ---------------- */

function parseEntries(lines, type, bodySize) {
  const items = [];
  let cur = null;

  for (const line of lines) {
    const text = clean(line.text);
    if (!text) continue;
    const dates = parseDates(text);
    const rest = clean(dates.rest || "");
    const placeOnly = dates.found && !hasRoleWord(rest) && !hasOrgWord(rest) && (rest === "" || looksLikePlace(rest) || rest.length <= 24);

    /* "Cairo · 2025 – now" under a job is that job's meta line, not a new job */
    if (cur && placeOnly && ("location" in cur) && (!cur.start || !cur.location)) {
      if (!cur.location && rest) cur.location = rest;
      if (!cur.start) { cur.start = dates.start; cur.end = dates.end; cur.current = dates.current; }
      continue;
    }

    /* "Company — Cairo" or a stack of technologies on its own line belongs to
       the entry above it, not to a new one */
    const metaish = !dates.found && !hasRoleWord(text) && !line.bullet && text.length <= 80 && !/[.!]$/.test(text);
    if (cur && metaish) {
      if (!cur.org && (type === "projects" || type === "certifications")) { cur.org = text; continue; }
      if (!cur.org && (type === "experience" || type === "education")) { cur.org = text; continue; }
      if ("location" in cur && !cur.location) { cur.location = text; continue; }
    }

    const head = looksLikeEntryHead(line, bodySize, type);

    if (!cur || head) {
      cur = newItem(type);
      const parts = splitParts(rest || text);
      const { primary, org, location } = assignRoleOrg(parts, type);

      if (type === "experience") { cur.role = primary; cur.org = org; }
      else if (type === "education") { cur.degree = primary; cur.org = org; }
      else if (type === "projects") { cur.name = primary; cur.org = org; }
      else { cur.title = primary; cur.subtitle = org; }

      if ("location" in cur && !cur.location && location) cur.location = location;
      if ("start" in cur) { cur.start = dates.start; cur.end = dates.end; cur.current = dates.current; }
      items.push(cur);
      continue;
    }

    if ("bullets" in cur) {
      if (text.length > 1) cur.bullets.push(text);
    } else if ("year" in cur) {
      cur.org = cur.org ? cur.org : text;
    }
  }
  return items.filter(it => {
    if (type === "experience") return it.role || it.org || (it.bullets || []).length;
    if (type === "education") return it.degree || it.org || (it.bullets || []).length;
    if (type === "projects") return it.name || it.org || (it.bullets || []).length;
    return it.title || it.subtitle || (it.bullets || []).length;
  });
}

function splitLabeled(text) {
  const re = /([\p{Lu}\u0621-\u064A][\p{L}\u0621-\u064A&/ ()]{1,30}?)\s*[:：]\s/gu;
  const parts = [];
  let last = 0;
  let label = "";
  let m;
  while ((m = re.exec(text))) {
    const before = text.slice(last, m.index).trim();
    if (before) parts.push({ label, items: before.replace(/[,;،]+$/, "").trim() });
    label = clean(m[1]);
    last = m.index + m[0].length;
  }
  const rest = text.slice(last).trim();
  if (rest) parts.push({ label, items: rest });
  return parts;
}

function parseSkills(lines) {
  const items = [];
  let loose = null;
  for (const line of lines) {
    const text = clean(line.text);
    if (!text) continue;
    const parts = splitLabeled(text);
    if (parts.length > 1 || (parts.length === 1 && parts[0].label)) {
      for (const part of parts) if (part.items) items.push({ label: part.label, items: part.items });
      loose = null;
      continue;
    }
    if (!loose) {
      loose = { label: "", items: text };
      items.push(loose);
    } else {
      loose.items = clean(loose.items + ", " + text);
    }
  }
  return items;
}

function parseLanguages(lines) {
  const LEVEL = /(A1|A2|B1|B2|C1|C2|native|fluent|intermediate|beginner|advanced|proficient|basic|excellent|good|اللغة الأم|لغة أم|مبتدئ|متوسط|متقدم|بطلاقة|جيد جدا|جيد|ممتاز)/i;
  const items = [];
  for (const line of lines) {
    const text = clean(line.text).replace(/[()\[\]（）]/g, " ").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const m = /^(.+?)\s*[:：\-–—]\s*(.+)$/.exec(text);
    if (m) { items.push({ name: clean(m[1]), level: clean(m[2]) }); continue; }
    const lv = LEVEL.exec(text);
    if (lv) {
      const name = clean(text.replace(lv[0], " "));
      items.push({ name: name || clean(text), level: clean(lv[0]) });
      continue;
    }
    items.push({ name: text, level: "" });
  }
  return items;
}

function parseCertifications(lines) {
  const items = [];
  for (const line of lines) {
    const text = clean(line.text);
    if (!text) continue;
    const dates = parseDates(text);
    const parts = splitParts(dates.rest || text);
    const item = { name: parts[0] || text, org: parts.slice(1).join(" — "), year: dates.start || "" };
    if (!dates.found) {
      const year = /(19|20)\d{2}/.exec(text);
      if (year) item.year = year[0];
    }
    items.push(item);
  }
  return items;
}

function parseSummary(lines) {
  const parts = [];
  let buf = "";
  for (const line of lines) {
    const text = clean(line.text);
    if (!text) continue;
    buf = buf ? buf + " " + text : text;
  }
  if (buf) parts.push(buf);
  return parts.join("\n\n");
}

/* ---------------- header ---------------- */

function parseHeader(lines) {
  const meta = { name: "", headline: "", email: "", phone: "", location: "", links: [] };
  const texts = [];
  const used = new Set();

  lines.forEach((line, i) => {
    let text = clean(line.text);
    if (!text) return;

    const email = EMAIL_RE.exec(text);
    if (email && !meta.email) { meta.email = email[0]; text = text.replace(email[0], " "); used.add(i); }

    const phone = PHONE_RE.exec(text);
    if (phone && !meta.phone && digitsOnly(phone[0]) >= 8) {
      meta.phone = clean(phone[0]);
      text = text.replace(phone[0], " ");
      used.add(i);
    }

    URL_RE.lastIndex = 0;
    let url;
    while ((url = URL_RE.exec(text))) {
      const v = clean(url[0]).replace(/[.,;·•|]+$/, "");
      if (!v || EMAIL_RE.test(v)) continue;
      if (!meta.links.some(l => l.url.toLowerCase() === v.toLowerCase())) meta.links.push({ label: "", url: v });
      text = text.replace(url[0], " ");
    }
    if (meta.links.length) used.add(i);

    text = clean(text.replace(/^[\s|·•,;:/–—-]+|[\s|·•,;:/–—-]+$/g, ""));
    if (!text) return;

    /* a contact line can hold the city between separators */
    const segs = text.split(/\s*[|·•]\s*/).map(clean).filter(Boolean);
    for (const seg of segs) {
      if (!meta.location && looksLikePlace(seg) && !hasRoleWord(seg)) {
        meta.location = seg;
        used.add(i);
        continue;
      }
      texts.push({ text: seg, size: line.size, index: i });
    }
  });

  const candidates = texts.filter(t => t.text.length >= 2 && digitsOnly(t.text) === 0);
  if (candidates.length) {
    const sorted = candidates.slice().sort((a, b) => b.size - a.size || a.index - b.index);
    const name = sorted[0];
    if (name && wordCount(name.text) <= 6 && name.text.length <= 60) {
      meta.name = name.text;
      used.add(name.index);
      texts.splice(texts.indexOf(name), 1);
    }
  }

  for (const cand of texts) {
    if (cand.text === meta.name) continue;
    if (!meta.headline && cand.text.length <= 90 && wordCount(cand.text) <= 12 && !/[.!?]$/.test(cand.text)) {
      meta.headline = cand.text;
      used.add(cand.index);
      continue;
    }
    if (!meta.location && looksLikePlace(cand.text)) {
      meta.location = cand.text;
      used.add(cand.index);
    }
  }

  const leftover = lines.filter((_, i) => !used.has(i)).map(l => clean(l.text)).filter(Boolean);
  return { meta, leftover };
}

/* ---------------- the whole mapping ---------------- */

function detectLang(lines) {
  let ar = 0;
  let lat = 0;
  for (const line of lines) {
    const t = line.text || "";
    ar += (t.match(/[\u0621-\u064A]/g) || []).length;
    lat += (t.match(/[A-Za-z]/g) || []).length;
  }
  return ar > lat ? "ar" : "en";
}

export function linesToDoc(lines, opts) {
  const options = opts || {};
  const body = lines.filter(l => clean(l.text));
  const lang = options.lang || detectLang(body);

  const sizes = body.map(l => l.size || 10).sort((a, b) => a - b);
  const bodySize = sizes.length ? sizes[Math.floor(sizes.length / 2)] : 10;

  /* 1. find headings, so the header ends at the first one */
  const marks = [];
  let sawDict = false;
  body.forEach((line, i) => {
    const kind = headingKind(line.text);
    if (kind) { marks.push({ i, kind, text: line.text }); sawDict = true; return; }
    if (!sawDict) return; /* before the first real heading nothing is trusted as one */
    if (line.heading && clean(line.text).length <= 40) {
      marks.push({ i, kind: "custom", text: line.text });
      return;
    }
    const text = clean(line.text);
    if (text.length > 40 || wordCount(text) > 6 || /[.!?؟]$/.test(text)) return;
    const shortCaps = titleish(text);
    const bigger = line.size >= bodySize + 1.3;
    /* a heading is also larger than the text under it, which keeps a bold
       line of content from being mistaken for one */
    const next = body[i + 1];
    const largerThanBody = next && next.size <= line.size - 0.5;
    if (shortCaps || (bigger && largerThanBody)) {
      marks.push({ i, kind: "custom", text: line.text });
    }
  });

  const firstMark = marks.length ? marks[0].i : body.length;
  const header = parseHeader(body.slice(0, firstMark));

  /* 2. build sections in the document's own order */
  const sections = [];
  const leftover = [];
  for (let m = 0; m < marks.length; m++) {
    const start = marks[m].i + 1;
    const end = m + 1 < marks.length ? marks[m + 1].i : body.length;
    const slice = body.slice(start, end);
    const type = TYPE_OF_HEADING[marks[m].kind] || "custom";
    const sec = blankSection(type, lang);
    const exactHeading = HEADING_INDEX.get(normHeading(marks[m].text));
    /* a heading we only recognised by approximation is a heading the PDF
       mangled, so use the normal name for that section instead of the
       broken spelling */
    sec.title = exactHeading
      ? clean(marks[m].text).replace(/[:：]\s*$/, "")
      : (type === "custom" ? clean(marks[m].text).replace(/[:：]\s*$/, "") : (SECTION_TITLES[lang] || SECTION_TITLES.en)[type]);
    sec.titleAuto = false;
    sec.id = "sec-imp-" + m;

    if (type === "summary") {
      sec.text = parseSummary(slice);
      if (!sec.text) continue;
    } else if (type === "skills") {
      sec.items = parseSkills(slice);
      if (!sec.items.length) continue;
    } else if (type === "languages") {
      sec.items = parseLanguages(slice);
      if (!sec.items.length) continue;
    } else if (type === "certifications") {
      sec.items = parseCertifications(slice);
      if (!sec.items.length) continue;
    } else if (type === "custom") {
      const items = parseEntries(slice, "custom", bodySize);
      if (!items.length) {
        const text = parseSummary(slice);
        if (text) { sec.text = text; sec.items = []; }
      } else {
        sec.items = items;
      }
    } else {
      sec.items = parseEntries(slice, type, bodySize);
      if (!sec.items.length) continue;
    }
    sections.push(sec);
  }

  /* 3. text that belongs to no section: keep it, do not drop it */
  if (!marks.length) {
    /* no headings at all: the whole file is one block of text */
    const rest = body.slice(firstMark).map(l => clean(l.text)).filter(Boolean);
    leftover.push(...rest);
  } else {
    leftover.push(...header.leftover);
  }

  const doc = normalize({
    lang,
    meta: header.meta,
    sections
  }, lang);

  const report = buildReport(doc, body, leftover, lang);
  return { doc, report, leftover, lang, bodySize };
}

function buildReport(doc, body, leftover, lang) {
  const m = doc.meta || {};
  const filled = [];
  const empty = [];
  const push = (key, ok, value) => (ok ? filled : empty).push({ key, value: value || "" });

  push("name", !!clean(m.name), m.name);
  push("headline", !!clean(m.headline), m.headline);
  push("email", !!clean(m.email), m.email);
  push("phone", !!clean(m.phone), m.phone);
  push("location", !!clean(m.location), m.location);
  push("links", (m.links || []).length > 0, String((m.links || []).length));

  const counts = {};
  for (const sec of doc.sections) {
    const type = sec.type;
    if (type === "summary") counts.summary = clean(sec.text) ? 1 : 0;
    else counts[type] = (counts[type] || 0) + (sec.items || []).filter(it => {
      if ((it.bullets || []).length) return true;
      return SECTION_TYPES[type].fields.some(f => f.type === "text" && clean(it[f.key]));
    }).length;
  }
  for (const type of ["summary", "experience", "education", "skills", "projects", "certifications", "languages"]) {
    if (!(type in counts)) empty.push({ key: type, value: "" });
    else filled.push({ key: type, value: String(counts[type]) });
  }

  return {
    lang,
    filled,
    empty,
    leftover,
    sections: doc.sections.length,
    lines: body.length
  };
}
