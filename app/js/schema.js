/* ===========================================================
   schema.js — the document shape, the editor field map, and samples.
   A document is plain JSON so it can be stored, exported and imported.
   =========================================================== */

import { SECTION_TITLES } from "./i18n.js";

export const TEMPLATES = ["classic", "modern", "compact", "elegant"];
export const FONTS = ["inter", "serif", "plex", "cairo"];
export const DENSITIES = ["cozy", "normal", "tight"];
export const ACCENTS = ["#1f2937", "#0f3d5c", "#0f766e", "#7c2d12", "#4c1d95", "#166534"];

export const DOC_VERSION = 1;

export function uid(prefix) {
  return (prefix || "id") + "-" + Math.random().toString(36).slice(2, 9);
}

/* ------------------------------------------------------------------
   Section types.
   kind: "text" (one paragraph) or "items" (a list of entries).
   fields: what the editor shows for each item.
   ------------------------------------------------------------------ */
export const SECTION_TYPES = {
  summary: {
    kind: "text",
    fields: []
  },
  experience: {
    kind: "items",
    fields: [
      { key: "role", type: "text", label: "f.role", span: 2 },
      { key: "org", type: "text", label: "f.org" },
      { key: "location", type: "text", label: "f.location" },
      { key: "start", type: "date", label: "f.start" },
      { key: "end", type: "date", label: "f.end" },
      { key: "current", type: "check", label: "f.current" },
      { key: "bullets", type: "bullets", label: "f.bullets", hint: "f.bulletsHint" }
    ]
  },
  education: {
    kind: "items",
    fields: [
      { key: "degree", type: "text", label: "f.degree", span: 2 },
      { key: "org", type: "text", label: "f.school" },
      { key: "location", type: "text", label: "f.location" },
      { key: "start", type: "date", label: "f.start" },
      { key: "end", type: "date", label: "f.end" },
      { key: "bullets", type: "bullets", label: "f.bullets", hint: "f.bulletsHint" }
    ]
  },
  projects: {
    kind: "items",
    fields: [
      { key: "name", type: "text", label: "f.projectName", span: 2 },
      { key: "org", type: "text", label: "f.tech" },
      { key: "link", type: "text", label: "f.link" },
      { key: "bullets", type: "bullets", label: "f.bullets", hint: "f.bulletsHint" }
    ]
  },
  skills: {
    kind: "items",
    fields: [
      { key: "label", type: "text", label: "f.groupLabel" },
      { key: "items", type: "text", label: "f.skillItems", span: 2 }
    ]
  },
  certifications: {
    kind: "items",
    fields: [
      { key: "name", type: "text", label: "f.certName", span: 2 },
      { key: "org", type: "text", label: "f.issuer" },
      { key: "year", type: "text", label: "f.year" }
    ]
  },
  languages: {
    kind: "items",
    fields: [
      { key: "name", type: "text", label: "f.langName" },
      { key: "level", type: "text", label: "f.level" }
    ]
  },
  custom: {
    kind: "items",
    fields: [
      { key: "title", type: "text", label: "f.itemTitle", span: 2 },
      { key: "subtitle", type: "text", label: "f.subtitle" },
      { key: "start", type: "date", label: "f.start" },
      { key: "end", type: "date", label: "f.end" },
      { key: "bullets", type: "bullets", label: "f.bullets", hint: "f.bulletsHint" }
    ]
  }
};

export const TYPE_ORDER = ["summary", "experience", "education", "projects", "skills", "certifications", "languages"];

export function blankItem(type) {
  const item = {};
  for (const f of SECTION_TYPES[type].fields) {
    item[f.key] = f.type === "check" ? false : f.type === "bullets" ? [] : "";
  }
  return item;
}

export function blankSection(type, lang) {
  const s = {
    id: uid("sec"),
    type: type in SECTION_TYPES ? type : "custom",
    title: (SECTION_TITLES[lang] || SECTION_TITLES.en)[type] || (SECTION_TITLES[lang] || SECTION_TITLES.en).custom,
    titleAuto: true,
    hidden: false,
    text: "",
    items: []
  };
  if (SECTION_TYPES[s.type].kind === "items") s.items = [blankItem(s.type)];
  return s;
}

export function blankDoc(lang) {
  const L = lang === "ar" ? "ar" : "en";
  return {
    version: DOC_VERSION,
    lang: L,
    meta: { name: "", headline: "", email: "", phone: "", location: "", links: [] },
    design: { template: "classic", font: "inter", accent: "#1f2937", density: "normal", scale: 1 },
    sections: [
      blankSection("summary", L),
      blankSection("experience", L),
      blankSection("education", L),
      blankSection("skills", L)
    ]
  };
}

/* ------------------------------------------------------------------
   normalize: take anything (imported JSON, old shape) and return a doc
   that the rest of the app can trust.
   ------------------------------------------------------------------ */
export function normalize(input, fallbackLang) {
  const lang = input && (input.lang === "ar" || input.lang === "en") ? input.lang : (fallbackLang === "ar" ? "ar" : "en");
  const doc = blankDoc(lang);
  if (!input || typeof input !== "object") return doc;

  const meta = input.meta || {};
  doc.meta = {
    name: str(meta.name),
    headline: str(meta.headline),
    email: str(meta.email),
    phone: str(meta.phone),
    location: str(meta.location),
    links: Array.isArray(meta.links)
      ? meta.links.slice(0, 8).map(l => ({ label: str(l && l.label), url: str(l && l.url) }))
      : []
  };

  const d = input.design || {};
  doc.design = {
    template: TEMPLATES.includes(d.template) ? d.template : "classic",
    font: FONTS.includes(d.font) ? d.font : "inter",
    accent: /^#[0-9a-fA-F]{6}$/.test(String(d.accent)) ? d.accent : "#1f2937",
    density: DENSITIES.includes(d.density) ? d.density : "normal",
    scale: clampNum(d.scale, 0.85, 1.2, 1)
  };

  if (Array.isArray(input.sections)) {
    const out = [];
    for (const raw of input.sections) {
      if (!raw || typeof raw !== "object") continue;
      const type = raw.type in SECTION_TYPES ? raw.type : "custom";
      const sec = {
        id: str(raw.id) || uid("sec"),
        type,
        title: str(raw.title) || (SECTION_TITLES[lang] || SECTION_TITLES.en)[type] || "Section",
        titleAuto: raw.titleAuto !== false,
        hidden: raw.hidden === true,
        text: str(raw.text),
        items: []
      };
      if (SECTION_TYPES[type].kind === "items") {
        const items = Array.isArray(raw.items) ? raw.items : [];
        sec.items = items.slice(0, 30).map(it => {
          const base = blankItem(type);
          if (it && typeof it === "object") {
            for (const f of SECTION_TYPES[type].fields) {
              if (f.type === "check") base[f.key] = it[f.key] === true;
              else if (f.type === "bullets") {
                if (Array.isArray(it[f.key])) base[f.key] = it[f.key].map(str).filter(Boolean);
                else if (typeof it[f.key] === "string") base[f.key] = it[f.key].split("\n").map(s => s.trim()).filter(Boolean);
              } else base[f.key] = str(it[f.key]);
            }
          }
          return base;
        });
      }
      out.push(sec);
    }
    if (out.length) doc.sections = out;
  }
  return doc;
}

function str(v) { return typeof v === "string" ? v.slice(0, 4000) : (v == null ? "" : String(v).slice(0, 4000)); }
function clampNum(v, min, max, dflt) {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, n));
}

/* ------------------------------------------------------------------
   Example document (fictional person, not anyone's real CV).
   ------------------------------------------------------------------ */
export function sampleDoc(lang) {
  const L = lang === "ar" ? "ar" : "en";
  if (L === "ar") {
    return normalize({
      lang: "ar",
      meta: {
        name: "عمر خالد",
        headline: "مطور Backend ‏(.NET)",
        email: "omar.khaled@example.com",
        phone: "+20 100 000 0000",
        location: "القاهرة، مصر",
        links: [
          { label: "LinkedIn", url: "linkedin.com/in/omarkhaled" },
          { label: "GitHub", url: "github.com/omarkhaled" }
        ]
      },
      design: { template: "modern", font: "inter", accent: "#0f766e", density: "normal", scale: 1 },
      sections: [
        {
          type: "summary",
          title: "الملخص المهني",
          text: "مطور Backend خبرة سنتين في بناء REST APIs بـ ASP.NET Core و SQL Server. اشتغلت على أنظمة دفع ومصادقة، وبهتم بجودة الكود ومراجعة الـ SQL. بدور على دور Backend في فريق بيكتب كود بجد."
        },
        {
          type: "experience",
          items: [
            {
              role: "مطور Backend",
              org: "شركة سمارت سوفت",
              location: "القاهرة",
              start: "2025",
              end: "",
              current: true,
              bullets: [
                "طورت 14 endpoint لنظام مدفوعات داخلي بيخدم 3 آلاف مستخدم شهريًا.",
                "قللت زمن استعلام تقرير المبيعات من 4.2 ثانية لـ 0.6 ثانية بإعادة كتابة الفهارس.",
                "راجعت كود 60+ pull request وثقت معايير الكود للفريق."
              ]
            },
            {
              role: "متدرب Backend",
              org: "أكاديمية Next",
              location: "أونلاين",
              start: "2024",
              end: "2025",
              current: false,
              bullets: [
                "بنيت API لإدارة الكورسات بـ ASP.NET Core و EF Core.",
                "كتبت 120 اختبار وحدة غطّت مسارات التسجيل والدفع."
              ]
            }
          ]
        },
        {
          type: "education",
          items: [
            {
              degree: "بكالوريوس علوم الحاسب",
              org: "أكاديمية الشروق",
              location: "القاهرة",
              start: "2021",
              end: "2025",
              bullets: ["مشروع التخرج: نظام حجز عيادات بـ .NET 8 و SQL Server."]
            }
          ]
        },
        {
          type: "skills",
          items: [
            { label: "اللغات", items: "C#, SQL, JavaScript" },
            { label: "الأطر", items: "ASP.NET Core, Entity Framework Core, REST APIs" },
            { label: "قواعد البيانات", items: "SQL Server, PostgreSQL, Redis" },
            { label: "أدوات", items: "Git, Docker, GitHub Actions, Swagger" }
          ]
        },
        {
          type: "languages",
          items: [
            { name: "العربية", level: "اللغة الأم" },
            { name: "الإنجليزية", level: "B2" }
          ]
        }
      ]
    }, "ar");
  }

  return normalize({
    lang: "en",
    meta: {
      name: "Omar Khaled",
      headline: "Backend Developer (.NET)",
      email: "omar.khaled@example.com",
      phone: "+20 100 000 0000",
      location: "Cairo, Egypt",
      links: [
        { label: "LinkedIn", url: "linkedin.com/in/omarkhaled" },
        { label: "GitHub", url: "github.com/omarkhaled" }
      ]
    },
    design: { template: "classic", font: "inter", accent: "#1f2937", density: "normal", scale: 1 },
    sections: [
      {
        type: "summary",
        title: "Professional Summary",
        text: "Backend developer with two years of experience building REST APIs in ASP.NET Core and SQL Server. I have shipped payment and authentication systems, and I care about code review and query performance. Looking for a backend role on a team that writes code carefully."
      },
      {
        type: "experience",
        items: [
          {
            role: "Backend Developer",
            org: "Smart Soft",
            location: "Cairo, Egypt",
            start: "2025",
            end: "",
            current: true,
            bullets: [
              "Built 14 endpoints for an internal payments system serving 3,000 monthly users.",
              "Cut the sales report query from 4.2s to 0.6s by rewriting indexes and removing N+1 calls.",
              "Reviewed 60+ pull requests and wrote the team's code review checklist."
            ]
          },
          {
            role: "Backend Intern",
            org: "Next Academy",
            location: "Remote",
            start: "2024",
            end: "2025",
            current: false,
            bullets: [
              "Built a course management API with ASP.NET Core and EF Core.",
              "Wrote 120 unit tests covering registration and payment paths."
            ]
          }
        ]
      },
      {
        type: "education",
        items: [
          {
            degree: "B.Sc. Computer Science",
            org: "El Shorouk Academy",
            location: "Cairo, Egypt",
            start: "2021",
            end: "2025",
            bullets: ["Graduation project: clinic booking system on .NET 8 and SQL Server."]
          }
        ]
      },
      {
        type: "projects",
        items: [
          {
            name: "Task Tracker API",
            org: "ASP.NET Core, PostgreSQL, Docker",
            link: "github.com/omarkhaled/task-tracker",
            bullets: [
              "Designed a multi-tenant task API with JWT auth and role-based access.",
              "Added CI that runs 80 tests and a container build on every push."
            ]
          }
        ]
      },
      {
        type: "skills",
        items: [
          { label: "Languages", items: "C#, SQL, JavaScript" },
          { label: "Frameworks", items: "ASP.NET Core, Entity Framework Core, REST APIs" },
          { label: "Databases", items: "SQL Server, PostgreSQL, Redis" },
          { label: "Tooling", items: "Git, Docker, GitHub Actions, Swagger" }
        ]
      },
      {
        type: "languages",
        items: [
          { name: "Arabic", level: "Native" },
          { name: "English", level: "B2" }
        ]
      }
    ]
  }, "en");
}
