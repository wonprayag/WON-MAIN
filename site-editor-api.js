/**
 * Authenticated site-wide image & text scanner/editor for Won Originals.
 * Categorizes every image and text node cleanly by its real page section.
 */
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;

function listPages() {
  const out = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === "assets" || entry.name.startsWith("_") || entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && /\.html?$/i.test(entry.name)) {
        out.push(path.relative(ROOT, full).replace(/\\/g, "/"));
      }
    }
  }
  walk(ROOT);
  return out.sort();
}

function resolveSafePage(relPage) {
  const clean = path.normalize(String(relPage || "")).replace(/^(\.\.[\/\\])+/, "").replace(/\\/g, "/");
  if (!clean || !/\.html?$/i.test(clean) || path.basename(clean).startsWith("_")) {
    throw Object.assign(new Error("Invalid page path"), { status: 400 });
  }
  const full = path.join(ROOT, clean);
  if (!full.startsWith(ROOT) || !fs.existsSync(full)) {
    throw Object.assign(new Error("Page not found"), { status: 404 });
  }
  return { rel: clean, full };
}

function toWebUrl(src, pageRel) {
  const raw = String(src || "").trim();
  if (!raw || raw.startsWith("data:") || /^https?:\/\//i.test(raw) || raw.startsWith("/")) return raw;
  const pageDir = path.posix.dirname(pageRel.replace(/\\/g, "/"));
  return path.posix.normalize("/" + (pageDir === "." ? "" : pageDir + "/") + raw);
}

function getAttr(tag, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const m = tag.match(re);
  if (!m) return "";
  return m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3] || "";
}

function setAttr(tag, name, value) {
  const esc = String(value).replace(/"/g, "&quot;");
  const re = new RegExp(`(\\b${name}\\s*=\\s*)(?:"[^"]*"|'[^']*'|[^\\s>]+)`, "i");
  if (re.test(tag)) {
    return tag.replace(re, `$1"${esc}"`);
  }
  return tag.replace(/\s*(\/?)>$/, ` ${name}="${esc}"$1>`);
}

function removeAttr(tag, name) {
  const re = new RegExp(`\\s+\\b${name}\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+)`, "gi");
  return tag.replace(re, "");
}

function mapSectionLabel(tagName, id, cls) {
  const t = (tagName || "").toLowerCase();
  const i = (id || "").toLowerCase();
  const c = (cls || "").toLowerCase();

  if (t === "header" || /\bnav\b/.test(c)) return "Navbar";
  if (t === "footer" || /\bpied\b/.test(c)) return "Footer";
  if (i.includes("hero") || c.includes("hero") || c.includes("vl-haut")) return "Hero";
  if (i.includes("metier") || i.includes("service") || i.includes("expertis")) return "Services";
  if (i.includes("realisation") || i.includes("projet") || c.includes("piste")) return "Work";
  if (i.includes("territoire") || c.includes("terr")) return "Global / Approach";
  if (i.includes("client") || c.includes("logos")) return "Clients";
  if (i.includes("equipe") || c.includes("equipe") || i.includes("team")) return "Team";
  if (i.includes("faq") || i.includes("question")) return "FAQ";
  if (i.includes("contact") || c.includes("cta")) return "Contact / CTA";
  return "General Content";
}

function categorizeImage(url, alt, sectionLabel, pageRel, kind) {
  const lower = (url + " " + (alt || "")).toLowerCase();
  if (kind === "poster" || lower.includes("showreel") || sectionLabel === "Hero") return "Hero & Video";
  if (lower.includes("logo") || lower.includes("emblem") || lower.includes("site-logo") || lower.includes("bitwip-ia") || lower.includes("won-conseil")) return "Branding & Logos";
  if (lower.includes("cover-") || sectionLabel === "Work") return "Projects";
  if (lower.includes("equipe") || lower.includes("team") || lower.includes("guyane") || lower.includes("cayenne") || pageRel.includes("/about/") || sectionLabel === "Team") return "Team & Culture";
  if (sectionLabel === "Clients") return "Clients & Partners";
  if (sectionLabel === "Services" || pageRel.includes("/services/") || pageRel.includes("/web-digital/") || pageRel.includes("/brand-creative/") || pageRel.includes("/campaigns-media/") || pageRel.includes("/strategy-consulting/")) return "Services";
  if (pageRel.includes("/news/")) return "News & Articles";
  return "Other";
}

/** Build ordered list of section spans inside an HTML document. */
function buildSectionMap(html) {
  const spans = [];
  const re = /<(header|footer|section)\b([^>]*)>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const attrs = m[2] || "";
    const id = getAttr(m[0], "id");
    const cls = getAttr(m[0], "class");
    const label = mapSectionLabel(m[1], id, cls);
    spans.push({ pos: m.index, label });
  }
  return spans;
}

function sectionAt(spans, pos) {
  let label = "General Content";
  for (const s of spans) {
    if (s.pos <= pos) label = s.label;
    else break;
  }
  return label;
}

function scanImages(pageFilter) {
  const pages = pageFilter && pageFilter !== "all" ? [resolveSafePage(pageFilter).rel] : listPages();
  const items = [];
  const seen = new Map();

  for (const rel of pages) {
    const html = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const spans = buildSectionMap(html);

    const imgRe = /<img\b[^>]*>/gi;
    let m;
    while ((m = imgRe.exec(html)) !== null) {
      const tag = m[0];
      const rawSrc = getAttr(tag, "src") || getAttr(tag, "data-src");
      if (!rawSrc || rawSrc.startsWith("data:")) continue;
      const webUrl = toWebUrl(rawSrc, rel);
      const alt = getAttr(tag, "alt");
      const sec = sectionAt(spans, m.index);
      const category = categorizeImage(webUrl, alt, sec, rel, "img");
      const key = "img|" + webUrl;
      if (seen.has(key)) {
        const existing = seen.get(key);
        if (!existing.pages.includes(rel)) existing.pages.push(rel);
        existing.count++;
      } else {
        const item = { kind: "img", category, section: sec, rawSrc, url: webUrl, alt, pages: [rel], count: 1 };
        seen.set(key, item);
        items.push(item);
      }
    }

    const vidRe = /<video\b[^>]*>/gi;
    while ((m = vidRe.exec(html)) !== null) {
      const tag = m[0];
      const rawPoster = getAttr(tag, "poster");
      if (rawPoster && !rawPoster.startsWith("data:")) {
        const webUrl = toWebUrl(rawPoster, rel);
        const key = "poster|" + webUrl;
        if (!seen.has(key)) {
          const item = { kind: "poster", category: "Hero & Video", section: "Hero", rawSrc: rawPoster, url: webUrl, alt: "Video poster", pages: [rel], count: 1 };
          seen.set(key, item);
          items.push(item);
        }
      }
    }
  }

  const categories = [...new Set(items.map((i) => i.category))];
  return { pages: listPages(), categories, items };
}

function replaceImage({ oldUrl, newUrl, newAlt, page, applyEverywhere }) {
  const cleanOld = String(oldUrl || "").trim();
  const cleanNew = String(newUrl || "").trim();
  if (!cleanOld || !cleanNew) {
    throw Object.assign(new Error("Both oldUrl and newUrl are required"), { status: 400 });
  }
  const targets = applyEverywhere ? listPages() : [resolveSafePage(page).rel];

  let updatedFiles = 0;
  let updatedTags = 0;

  for (const rel of targets) {
    const full = path.join(ROOT, rel);
    const html = fs.readFileSync(full, "utf8");
    let changed = false;

    let next = html.replace(/<img\b[^>]*>/gi, (tag) => {
      const src = getAttr(tag, "src");
      const dataSrc = getAttr(tag, "data-src");
      const matchesSrc = src && (src === cleanOld || toWebUrl(src, rel) === cleanOld);
      const matchesData = dataSrc && (dataSrc === cleanOld || toWebUrl(dataSrc, rel) === cleanOld);
      if (!matchesSrc && !matchesData) return tag;

      let out = setAttr(tag, "src", cleanNew);
      out = removeAttr(out, "srcset");
      out = removeAttr(out, "data-src");
      out = removeAttr(out, "data-srcset");
      out = removeAttr(out, "data-lazy-srcset");
      if (typeof newAlt === "string" && newAlt.trim() !== "") {
        out = setAttr(out, "alt", newAlt.trim());
      }
      changed = true;
      updatedTags++;
      return out;
    });

    next = next.replace(/<video\b[^>]*>/gi, (tag) => {
      const poster = getAttr(tag, "poster");
      if (!poster || (poster !== cleanOld && toWebUrl(poster, rel) !== cleanOld)) return tag;
      changed = true;
      updatedTags++;
      return setAttr(tag, "poster", cleanNew);
    });

    if (changed) {
      fs.writeFileSync(full, next, "utf8");
      updatedFiles++;
    }
  }

  return { ok: true, updatedFiles, updatedTags };
}

function decodeEntities(str) {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&rsquo;/g, "’")
    .replace(/&lsquo;/g, "‘")
    .replace(/&rdquo;/g, "”")
    .replace(/&ldquo;/g, "“")
    .replace(/&nbsp;/g, " ")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–");
}

function escapeHtmlText(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function scanTexts(relPage) {
  const { rel, full } = resolveSafePage(relPage || "en/index.html");
  const html = fs.readFileSync(full, "utf8");
  const spans = buildSectionMap(html);
  const items = [];

  const re = /<(h1|h2|h3|h4|p|a|button|summary|li|figcaption)\b([^>]*)>([^<]+)<\/\1>/gi;
  let m;
  let index = 0;
  while ((m = re.exec(html)) !== null) {
    const tag = m[1].toLowerCase();
    const rawText = m[3];
    const text = decodeEntities(rawText).replace(/\s+/g, " ").trim();
    if (!text || text.length < 2) continue;
    if (/^[\d\s+.,%/:·—-]+$/.test(text)) continue;
    const section = sectionAt(spans, m.index);
    items.push({ index: index++, tag, section, text });
  }

  const sections = [...new Set(items.map((i) => i.section))];
  return { page: rel, pages: listPages(), sections, items };
}

function updateText({ page, oldText, newText, occurrence }) {
  const { rel, full } = resolveSafePage(page);
  if (typeof oldText !== "string" || !oldText.trim()) {
    throw Object.assign(new Error("oldText is required"), { status: 400 });
  }
  if (typeof newText !== "string") {
    throw Object.assign(new Error("newText is required"), { status: 400 });
  }

  const html = fs.readFileSync(full, "utf8");
  const targetNorm = decodeEntities(oldText).replace(/\s+/g, " ").trim();
  const re = /(<(h1|h2|h3|h4|p|a|button|summary|li|figcaption)\b[^>]*>)([^<]+)(<\/\2>)/gi;

  let seen = 0;
  let replaced = false;
  const targetOcc = Number.isFinite(Number(occurrence)) ? Number(occurrence) : -1;

  const next = html.replace(re, (match, open, tag, content, close) => {
    const norm = decodeEntities(content).replace(/\s+/g, " ").trim();
    if (norm !== targetNorm) return match;
    const isTarget = targetOcc === -1 ? !replaced : seen === targetOcc;
    seen++;
    if (!isTarget) return match;
    replaced = true;
    return open + escapeHtmlText(newText) + close;
  });

  if (!replaced) {
    throw Object.assign(new Error("Could not locate that text in " + rel), { status: 404 });
  }

  fs.writeFileSync(full, next, "utf8");
  return { ok: true, page: rel };
}

module.exports = {
  listPages,
  scanImages,
  replaceImage,
  scanTexts,
  updateText,
};
