#!/usr/bin/env node
/**
 * Production-ready local static server for your extracted website.
 * Zero external dependencies — supports Three.js, WebGL, WASM, GLTF/GLB,
 * HDR/EXR/KTX2 textures, ES modules, audio/video range seeking, and SPA routing.
 *
 * Usage:
 *   node server.js          (opens http://localhost:3000)
 *   node server.js 8080     (custom port)
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { exec } = require("child_process");
const projectsStore = require("./store");
const siteEditor = require("./site-editor-api");

const ROOT = __dirname;
const DEFAULT_PAGE = "en/index.html";
const args = process.argv.slice(2);
const OPEN_EDITOR = args.includes("--edit");
const OPEN_ADMIN = args.includes("--admin");
const portArg = args.find((a) => /^\d+$/.test(a));
const PORT = parseInt(portArg || process.env.PORT || "3000", 10);

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

function parseCookies(req) {
  const raw = String(req.headers.cookie || "");
  const out = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

function getSessionToken(req) {
  const cookies = parseCookies(req);
  if (cookies.won_admin_session) return cookies.won_admin_session;
  const auth = String(req.headers.authorization || "");
  if (auth.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return "";
}

function getAuthenticatedAdmin(req) {
  const token = getSessionToken(req);
  return projectsStore.verifySession(token);
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > maxBytes) {
        req.destroy();
        reject(Object.assign(new Error("Payload too large"), { status: 413 }));
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(Object.assign(new Error("Invalid JSON body"), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".htm":  "text/html; charset=utf-8",
  ".css":  "text/css; charset=utf-8",
  ".js":   "application/javascript; charset=utf-8",
  ".mjs":  "application/javascript; charset=utf-8",
  ".cjs":  "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".geojson": "application/geo+json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".map":  "application/json; charset=utf-8",
  ".xml":  "application/xml; charset=utf-8",
  ".svg":  "image/svg+xml",
  ".png":  "image/png",
  ".jpg":  "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif":  "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico":  "image/x-icon",
  ".bmp":  "image/bmp",
  ".tga":  "image/x-tga",
  ".tif":  "image/tiff",
  ".tiff": "image/tiff",
  ".woff": "font/woff",
  ".woff2":"font/woff2",
  ".ttf":  "font/ttf",
  ".eot":  "application/vnd.ms-fontobject",
  ".otf":  "font/otf",
  // 3D / WebGL / WebGPU / Shaders / WASM
  ".wasm": "application/wasm",
  ".glb":  "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".bin":  "application/octet-stream",
  ".obj":  "text/plain; charset=utf-8",
  ".mtl":  "text/plain; charset=utf-8",
  ".fbx":  "application/octet-stream",
  ".stl":  "model/stl",
  ".usdz": "model/vnd.usdz+zip",
  ".dae":  "model/vnd.collada+xml",
  ".ply":  "application/octet-stream",
  ".drc":  "application/octet-stream",
  ".hdr":  "application/octet-stream",
  ".exr":  "image/aces",
  ".ktx":  "image/ktx",
  ".ktx2": "image/ktx2",
  ".dds":  "image/vnd.ms-dds",
  ".basis":"application/octet-stream",
  ".glsl": "text/plain; charset=utf-8",
  ".vert": "text/plain; charset=utf-8",
  ".frag": "text/plain; charset=utf-8",
  ".wgsl": "text/plain; charset=utf-8",
  // Video / Audio
  ".mp4":  "video/mp4",
  ".webm": "video/webm",
  ".ogg":  "video/ogg",
  ".mov":  "video/quicktime",
  ".mp3":  "audio/mpeg",
  ".wav":  "audio/wav",
  ".flac": "audio/flac",
  ".aac":  "audio/aac",
  ".m4a":  "audio/mp4",
  ".opus": "audio/opus",
  ".vtt":  "text/vtt; charset=utf-8",
  ".pdf":  "application/pdf",
  ".txt":  "text/plain; charset=utf-8",
  ".csv":  "text/csv; charset=utf-8",
  ".zip":  "application/zip",
};

const COMPRESSIBLE_EXT = new Set([
  ".html", ".htm", ".css", ".js", ".mjs", ".cjs", ".json", ".geojson",
  ".webmanifest", ".svg", ".xml", ".txt", ".vtt", ".csv"
]);

function makeEtag(stat) {
  return `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
}

function getCacheControl(filePath, ext) {
  const norm = filePath.replace(/\\/g, "/");
  if (ext === ".html" || ext === ".htm") return "no-cache";
  if (norm.includes("/assets/fonts/")) return "public, max-age=2592000, immutable";
  if (norm.includes("/assets/images/") || norm.includes("/assets/media/")) {
    return "public, max-age=604800, stale-while-revalidate=86400";
  }
  if (norm.includes("/assets/css/") || norm.includes("/assets/js/")) {
    return "public, max-age=3600, stale-while-revalidate=86400";
  }
  return "public, max-age=3600";
}

function pickEncoding(req) {
  const ae = String(req.headers["accept-encoding"] || "");
  if (/\bbr\b/.test(ae)) return "br";
  if (/\bgzip\b/.test(ae)) return "gzip";
  return "";
}

function sendCompressedText(req, res, status, contentType, body, cacheControl = "no-cache", etag = "") {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body, "utf-8");
  const headers = {
    "Content-Type": contentType,
    "Cache-Control": cacheControl,
    "Vary": "Accept-Encoding",
  };
  if (etag) {
    headers["ETag"] = etag;
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, headers);
      return res.end();
    }
  }
  const enc = buf.length >= 1024 ? pickEncoding(req) : "";
  if (enc === "br") {
    headers["Content-Encoding"] = "br";
    return zlib.brotliCompress(buf, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
    }, (err, out) => {
      if (err) {
        delete headers["Content-Encoding"];
        headers["Content-Length"] = buf.length;
        res.writeHead(status, headers);
        return res.end(buf);
      }
      headers["Content-Length"] = out.length;
      res.writeHead(status, headers);
      res.end(out);
    });
  }
  if (enc === "gzip") {
    headers["Content-Encoding"] = "gzip";
    return zlib.gzip(buf, { level: 6 }, (err, out) => {
      if (err) {
        delete headers["Content-Encoding"];
        headers["Content-Length"] = buf.length;
        res.writeHead(status, headers);
        return res.end(buf);
      }
      headers["Content-Length"] = out.length;
      res.writeHead(status, headers);
      res.end(out);
    });
  }
  headers["Content-Length"] = buf.length;
  res.writeHead(status, headers);
  res.end(buf);
}

function serveFile(filePath, req, res) {
  let targetPath = filePath;
  let ext = path.extname(targetPath).toLowerCase();
  const acceptsWebp = String(req.headers.accept || "").includes("image/webp");
  let varyAccept = false;

  // Automatically serve optimized .webp sibling when browser supports WebP
  if (acceptsWebp && (ext === ".png" || ext === ".jpg" || ext === ".jpeg")) {
    varyAccept = true;
    const webpPath = targetPath.slice(0, -ext.length) + ".webp";
    try {
      if (fs.existsSync(webpPath)) {
        const origStat = fs.statSync(targetPath);
        const webpStat = fs.statSync(webpPath);
        if (webpStat.isFile() && webpStat.size > 0 && webpStat.size < origStat.size) {
          targetPath = webpPath;
          ext = ".webp";
        }
      }
    } catch (_) {}
  }

  const mime = MIME[ext] || "application/octet-stream";
  const stat = fs.statSync(targetPath);
  const etag = makeEtag(stat);
  const cacheControl = getCacheControl(targetPath, ext);
  const headers = {
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": cacheControl,
    "ETag": etag,
    "Access-Control-Allow-Origin": "*",
  };
  if (varyAccept) headers["Vary"] = "Accept";

  if (!req.headers.range && req.headers["if-none-match"] === etag) {
    res.writeHead(304, headers);
    return res.end();
  }

  const range = req.headers.range;
  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    if (match) {
      const start = parseInt(match[1], 10);
      const end = match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
      if (start >= stat.size) {
        res.writeHead(416, { "Content-Range": "bytes */" + stat.size });
        return res.end();
      }
      res.writeHead(206, {
        ...headers,
        "Content-Range": "bytes " + start + "-" + end + "/" + stat.size,
        "Content-Length": end - start + 1,
      });
      return fs.createReadStream(targetPath, { start, end }).pipe(res);
    }
  }

  // Compress text assets (CSS, JS, SVG, HTML, JSON) with Brotli/Gzip
  if (COMPRESSIBLE_EXT.has(ext) && stat.size >= 1024 && stat.size <= 5 * 1024 * 1024) {
    const enc = pickEncoding(req);
    if (enc) {
      headers["Vary"] = headers["Vary"] ? headers["Vary"] + ", Accept-Encoding" : "Accept-Encoding";
      headers["Content-Encoding"] = enc;
      res.writeHead(200, headers);
      const stream = fs.createReadStream(targetPath);
      const compressor = enc === "br"
        ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
        : zlib.createGzip({ level: 6 });
      return stream.pipe(compressor).pipe(res);
    }
  }

  res.writeHead(200, { ...headers, "Content-Length": stat.size });
  fs.createReadStream(targetPath).pipe(res);
}

function listHtmlPages(dir, baseDir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "assets" || entry.name.startsWith("_")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listHtmlPages(full, baseDir));
    else if (entry.isFile() && /\.html?$/i.test(entry.name)) {
      out.push(path.relative(baseDir, full).replace(/\\/g, "/"));
    }
  }
  return out.sort();
}

function escHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatInlineMd(text) {
  let s = escHtml(text);
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  s = s.replace(/`([^`]+)`/g, '<code style="background:#EBF0F5;color:#0B0D12;padding:2px 7px;border-radius:6px;font-size:0.92em;">$1</code>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]+)\)/g, '<a href="$2" style="color:#0B0D12;text-decoration:underline;text-decoration-color:#00B8FF;text-underline-offset:0.2em;text-decoration-thickness:2px;">$1</a>');
  return s;
}

function renderArticleBody(raw) {
  const lines = String(raw || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) { out.push("</ul>"); inUl = false; }
    if (inOl) { out.push("</ol>"); inOl = false; }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      closeLists();
      continue;
    }
    if (/^---+$/.test(line)) {
      closeLists();
      out.push('<hr style="border:0;border-top:1px solid #DCE2EB;margin:2.5em 0;" />');
      continue;
    }
    if (line.startsWith("### ")) {
      closeLists();
      out.push(`<h3 style="margin:2em 0 0.65em;font-family:var(--f-sans);font-size:clamp(1.35rem,2vw,1.7rem);font-weight:600;letter-spacing:-0.02em;line-height:1.2;color:#0B0D12;">${formatInlineMd(line.slice(4))}</h3>`);
      continue;
    }
    if (line.startsWith("## ")) {
      closeLists();
      out.push(`<h2 style="margin:2.2em 0 0.7em;font-family:var(--f-sans);font-size:clamp(1.75rem,2.8vw,2.35rem);font-weight:600;letter-spacing:-0.025em;line-height:1.12;color:#0B0D12;">${formatInlineMd(line.slice(3))}</h2>`);
      continue;
    }
    if (line.startsWith("# ")) {
      closeLists();
      out.push(`<h2 style="margin:2.2em 0 0.7em;font-family:var(--f-sans);font-size:clamp(1.9rem,3.2vw,2.65rem);font-weight:700;letter-spacing:-0.03em;line-height:1.08;color:#0B0D12;">${formatInlineMd(line.slice(2))}</h2>`);
      continue;
    }
    if (line.startsWith("> ")) {
      closeLists();
      out.push(`<blockquote style="margin:1.8em 0;padding:18px 24px;border-left:3px solid #00B8FF;background:#EBF0F5;border-radius:0 14px 14px 0;font-size:clamp(1.1rem,1.4vw,1.3rem);line-height:1.5;color:#0B0D12;font-weight:500;">${formatInlineMd(line.slice(2))}</blockquote>`);
      continue;
    }
    const ulMatch = line.match(/^[-*]\s+(.+)/);
    if (ulMatch) {
      if (inOl) { out.push("</ol>"); inOl = false; }
      if (!inUl) { out.push('<ul style="margin:0.8em 0 1.4em;padding-left:1.4em;display:grid;gap:10px;color:#27303F;font-size:clamp(1.0625rem,1.2vw,1.1875rem);line-height:1.65;">'); inUl = true; }
      out.push(`<li>${formatInlineMd(ulMatch[1])}</li>`);
      continue;
    }
    const olMatch = line.match(/^\d+\.\s+(.+)/);
    if (olMatch) {
      if (inUl) { out.push("</ul>"); inUl = false; }
      if (!inOl) { out.push('<ol style="margin:0.8em 0 1.4em;padding-left:1.4em;display:grid;gap:10px;color:#27303F;font-size:clamp(1.0625rem,1.2vw,1.1875rem);line-height:1.65;">'); inOl = true; }
      out.push(`<li>${formatInlineMd(olMatch[1])}</li>`);
      continue;
    }
    closeLists();
    out.push(`<p style="margin:0 0 1.25em;font-size:clamp(1.0625rem,1.2vw,1.1875rem);line-height:1.75;color:#27303F;">${formatInlineMd(line)}</p>`);
  }
  closeLists();
  return out.join("\n");
}

function renderArticlePage(article, allArticles = []) {
  const newsTpl = fs.readFileSync(path.join(ROOT, "en", "news", "index.html"), "utf8");
  const mainStart = newsTpl.indexOf("<main");
  const mainEnd = newsTpl.indexOf("</main>") + "</main>".length;

  let headAndNav = newsTpl.slice(0, mainStart)
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escHtml(article.title)} — Won Originals</title>`)
    .replace(/\.\.\/\.\.\//g, "/");
  let footerAndEnd = newsTpl.slice(mainEnd)
    .replace(/\.\.\/\.\.\//g, "/")
    .replace(/<script[^>]*news-sync\.js[^>]*><\/script>/gi, "");

  const imgSrc = String(article.imageUrl || "").trim();
  const bodyHtml = renderArticleBody(article.content || article.summary || "");

  const related = allArticles
    .filter((a) => a.slug !== article.slug)
    .slice(0, 3);

  const relatedHtml = related.length
    ? `<section class="sec" style="padding-bottom:0;border-top:1px solid var(--line-2, #DCE2EB);margin-top:clamp(56px,6vw,96px);padding-top:clamp(40px,5vw,64px);">
        <div class="head" style="display:flex;align-items:baseline;justify-content:space-between;gap:16px;flex-wrap:wrap;">
          <h2 class="head__t" style="font-size:var(--t-h2);">More <span class="baila">articles</span><span class="baila baila--ponct" style="color:var(--papaye);">?</span></h2>
          <a class="lnk" href="/en/news/">View all news<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1 8h13M9 3l5 5-5 5" stroke="currentColor" stroke-width="1.6"></path></svg></a>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:var(--g,24px);margin-top:clamp(24px,3vw,40px);">
          ${related.map((r) => `
            <article class="actu is-in">
              <div class="actu__media">
                ${r.imageUrl ? `<img src="${escHtml(r.imageUrl)}" alt="${escHtml(r.title)}" width="1200" height="1200" loading="lazy" decoding="async" />` : ""}
                <span class="actu__go" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none"><path d="M1 8h13M9 3l5 5-5 5" stroke="currentColor" stroke-width="1.6"></path></svg></span>
              </div>
              <p class="actu__meta">
                <span class="actu__cat">${escHtml(r.category || "Article")}</span>
                ${r.readTime ? `<span>${escHtml(r.readTime)}</span>` : ""}
                ${r.date ? `<time>${escHtml(r.date)}</time>` : ""}
              </p>
              <h3 class="actu__t"><a href="/en/news/${escHtml(r.slug)}">${escHtml(r.title)}</a></h3>
            </article>
          `).join("")}
        </div>
      </section>`
    : "";

  const mainHtml = `<main id="contenu" class="vx--allegee va vl">
      <section class="vl-haut" aria-labelledby="t-article">
        <div class="wrap vl-haut__cadre">
          <div class="vl-haut__txt">
            <p class="head__k label">
              <a href="/en/news/">News</a> · ${escHtml(article.category || "Article")}${article.date ? " · " + escHtml(article.date) : ""}${article.readTime ? " · " + escHtml(article.readTime) : ""}
            </p>
            <h1 class="vl-haut__t" style="--approche: 0.005em; white-space: normal; overflow-wrap: break-word; font-size: clamp(2.25rem, 4.6vw, 4.25rem); line-height: 1.05; max-width: 20ch;" id="t-article">
              ${escHtml(article.title)}
            </h1>
            ${article.summary ? `<p class="vl-haut__p">${escHtml(article.summary)}</p>` : ""}
          </div>
        </div>
      </section>

      <section class="sec papier va-feuille" aria-label="Article" data-jonction="feuille">
        <div class="wrap">
          ${imgSrc ? `<div style="border-radius:var(--r);overflow:hidden;margin-bottom:clamp(32px,4vw,56px);background:var(--noir);"><img src="${escHtml(imgSrc)}" alt="${escHtml(article.title)}" style="width:100%;max-height:70vh;object-fit:cover;display:block;" /></div>` : ""}
          <article class="prose" style="width:100%;max-width:none;">
            ${bodyHtml}
            <div style="margin-top:clamp(36px,5vw,56px);padding-top:24px;border-top:1px solid var(--line-2, #DCE2EB);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:16px;">
              <a class="lnk" href="/en/news/">
                Back to all news<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1 8h13M9 3l5 5-5 5" stroke="currentColor" stroke-width="1.6"></path></svg>
              </a>
              ${/^https?:\/\//i.test(article.link || "") ? `<a class="btn btn--papaye btn--sm" href="${escHtml(article.link)}" target="_blank" rel="noopener">External link<span class="btn__arrow" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none"><path d="M1 8h13M9 3l5 5-5 5" stroke="currentColor" stroke-width="1.6"></path></svg></span></a>` : ""}
            </div>
          </article>
          ${relatedHtml}
        </div>
      </section>
    </main>`;

  return headAndNav + mainHtml + footerAndEnd;
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || "/").split("?")[0].split("#")[0];

  // CORS preflight for Admin / API routes
  if (req.method === "OPTIONS" && urlPath.startsWith("/api/")) {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    return res.end();
  }

  // MongoDB Projects Admin API
  if (urlPath.startsWith("/api/")) {
    try {
      // Public health & projects list (homepage sync reads GET /api/projects)
      if (req.method === "GET" && urlPath === "/api/health") {
        const health = await projectsStore.getHealth();
        return sendJson(res, 200, {
          ok: true,
          connected: Boolean(health.dbConnected),
          projectCount: health.projectCount || 0,
        });
      }
      if (req.method === "GET" && urlPath === "/api/projects") {
        const projects = await projectsStore.listProjects();
        return sendJson(res, 200, { ok: true, projects });
      }
      if (req.method === "GET" && urlPath === "/api/team") {
        const team = await projectsStore.listTeam();
        return sendJson(res, 200, { ok: true, team });
      }
      if (req.method === "GET" && urlPath === "/api/news") {
        const news = await projectsStore.listNews();
        return sendJson(res, 200, { ok: true, news });
      }
      if (req.method === "POST" && (urlPath === "/api/pulse" || urlPath === "/api/analytics/event")) {
        const body = await readJsonBody(req);
        const result = await projectsStore.recordAnalyticsEvent(body || {});
        return sendJson(res, 200, result);
      }

      // Auth routes
      if (req.method === "GET" && urlPath === "/api/auth/me") {
        const sess = getAuthenticatedAdmin(req);
        if (!sess) return sendJson(res, 200, { ok: true, authenticated: false, user: null });
        return sendJson(res, 200, { ok: true, authenticated: true, user: { email: sess.email } });
      }
      if (req.method === "POST" && urlPath === "/api/auth/login") {
        const body = await readJsonBody(req);
        const result = await projectsStore.loginAdmin(body.email, body.password);
        const isHttps = String(req.headers["x-forwarded-proto"] || "").includes("https");
        const cookie = `won_admin_session=${encodeURIComponent(result.token)}; HttpOnly; SameSite=Lax; Path=/;${isHttps ? " Secure;" : ""} Max-Age=${7 * 24 * 60 * 60}`;
        return sendJson(
          res,
          200,
          { ok: true, user: { email: result.email } },
          { "Set-Cookie": cookie }
        );
      }
      if (req.method === "POST" && urlPath === "/api/auth/logout") {
        projectsStore.logoutSession(getSessionToken(req));
        const cookie = "won_admin_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0";
        return sendJson(res, 200, { ok: true }, { "Set-Cookie": cookie });
      }

      // Allow reconnect even before login if storage is offline
      if (req.method === "POST" && urlPath === "/api/reconnect") {
        await projectsStore.reconnect();
        const health = await projectsStore.getHealth();
        return sendJson(res, 200, {
          ok: true,
          connected: Boolean(health.dbConnected),
          projectCount: health.projectCount || 0,
        });
      }

      // Everything below requires an authenticated admin session
      const session = getAuthenticatedAdmin(req);
      if (!session) {
        return sendJson(res, 401, { ok: false, error: "Authentication required. Please sign in." });
      }

      if (req.method === "POST" && urlPath === "/api/auth/change-password") {
        const body = await readJsonBody(req);
        await projectsStore.changeAdminPassword(session.email, body.currentPassword, body.newPassword);
        return sendJson(res, 200, { ok: true });
      }
      if (req.method === "POST" && urlPath === "/api/projects") {
        const body = await readJsonBody(req);
        const project = await projectsStore.createProject(body);
        return sendJson(res, 201, { ok: true, project });
      }
      if (req.method === "POST" && urlPath === "/api/projects/reorder") {
        const body = await readJsonBody(req);
        const projects = await projectsStore.reorderProjects(body.orderedIds || []);
        return sendJson(res, 200, { ok: true, projects });
      }
      if (req.method === "POST" && urlPath === "/api/projects/seed") {
        const body = await readJsonBody(req);
        const result = await projectsStore.seedDefaults(Boolean(body.force));
        return sendJson(res, 200, { ok: true, ...result });
      }
      if (req.method === "POST" && urlPath === "/api/upload-poster") {
        const body = await readJsonBody(req, 16 * 1024 * 1024);
        const saved = projectsStore.saveUploadedPoster(body.filename, body.dataUrl);
        return sendJson(res, 200, saved);
      }

      // Site-wide image & text editor routes (authenticated)
      if (req.method === "GET" && urlPath === "/api/site/pages") {
        return sendJson(res, 200, { ok: true, pages: siteEditor.listPages() });
      }
      if (req.method === "GET" && urlPath === "/api/site/images") {
        const q = new URL(req.url, "http://localhost").searchParams.get("page") || "all";
        return sendJson(res, 200, { ok: true, ...siteEditor.scanImages(q) });
      }
      if (req.method === "POST" && urlPath === "/api/site/replace-image") {
        const body = await readJsonBody(req);
        return sendJson(res, 200, siteEditor.replaceImage(body));
      }
      if (req.method === "GET" && urlPath === "/api/site/texts") {
        const q = new URL(req.url, "http://localhost").searchParams.get("page") || "en/index.html";
        return sendJson(res, 200, { ok: true, ...siteEditor.scanTexts(q) });
      }
      if (req.method === "POST" && urlPath === "/api/site/update-text") {
        const body = await readJsonBody(req);
        return sendJson(res, 200, siteEditor.updateText(body));
      }

      // Admin Analytics Summary (authenticated)
      if (req.method === "GET" && urlPath === "/api/admin/analytics") {
        const sess = getAuthenticatedAdmin(req);
        if (!sess) return sendJson(res, 401, { ok: false, error: "Unauthorized" });
        const summary = await projectsStore.getAnalyticsSummary(30);
        return sendJson(res, 200, { ok: true, ...summary });
      }

      // Team Members CRUD (authenticated)
      if (req.method === "POST" && urlPath === "/api/team") {
        const body = await readJsonBody(req);
        const member = await projectsStore.createTeamMember(body);
        return sendJson(res, 201, { ok: true, member });
      }
      if (req.method === "POST" && urlPath === "/api/team/reorder") {
        const body = await readJsonBody(req);
        const team = await projectsStore.reorderTeam(body.orderedIds || []);
        return sendJson(res, 200, { ok: true, team });
      }
      const teamIdMatch = urlPath.match(/^\/api\/team\/([^/]+)$/);
      if (teamIdMatch) {
        const id = decodeURIComponent(teamIdMatch[1]);
        if (req.method === "PUT") {
          const body = await readJsonBody(req);
          const member = await projectsStore.updateTeamMember(id, body);
          return sendJson(res, 200, { ok: true, member });
        }
        if (req.method === "DELETE") {
          const result = await projectsStore.deleteTeamMember(id);
          return sendJson(res, 200, { ok: true, ...result });
        }
      }

      // News Articles CRUD (authenticated)
      if (req.method === "POST" && urlPath === "/api/news") {
        const body = await readJsonBody(req);
        const article = await projectsStore.createNews(body);
        return sendJson(res, 201, { ok: true, article });
      }
      const newsIdMatch = urlPath.match(/^\/api\/news\/([^/]+)$/);
      if (newsIdMatch) {
        const id = decodeURIComponent(newsIdMatch[1]);
        if (req.method === "PUT") {
          const body = await readJsonBody(req);
          const article = await projectsStore.updateNews(id, body);
          return sendJson(res, 200, { ok: true, article });
        }
        if (req.method === "DELETE") {
          const result = await projectsStore.deleteNews(id);
          return sendJson(res, 200, { ok: true, ...result });
        }
      }
      const idMatch = urlPath.match(/^\/api\/projects\/([^/]+)$/);
      if (idMatch) {
        const id = decodeURIComponent(idMatch[1]);
        if (req.method === "PUT") {
          const body = await readJsonBody(req);
          const project = await projectsStore.updateProject(id, body);
          return sendJson(res, 200, { ok: true, project });
        }
        if (req.method === "DELETE") {
          const result = await projectsStore.deleteProject(id);
          return sendJson(res, 200, { ok: true, ...result });
        }
      }
      return sendJson(res, 404, { ok: false, error: "API route not found" });
    } catch (err) {
      return sendJson(res, err.status || 500, {
        ok: false,
        error: err && err.message ? err.message : "Internal server error",
      });
    }
  }

  // Dynamic SEO-friendly article pages: /en/news/<slug>
  const newsSlugMatch = urlPath.match(/^\/en\/news\/([^/]+?)\/?$/i);
  if (req.method === "GET" && newsSlugMatch && newsSlugMatch[1].toLowerCase() !== "index.html") {
    try {
      const slug = decodeURIComponent(newsSlugMatch[1]);
      const article = await projectsStore.getNewsBySlug(slug);
      if (article) {
        const allArticles = await projectsStore.listNews().catch(() => []);
        const html = renderArticlePage(article, allArticles);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
        return res.end(html);
      }
    } catch (err) {
      // fall through to normal 404 handling
    }
  }

  // Built-in Visual Editor API: list editable HTML pages
  if (req.method === "GET" && urlPath === "/__editor/pages") {
    try {
      const pages = listHtmlPages(ROOT, ROOT);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      return res.end(JSON.stringify({ pages }));
    } catch (e) {
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: e.message }));
    }
  }

  // Built-in Visual Editor API: save edited HTML directly back to disk
  if (req.method === "POST" && urlPath === "/__editor/save") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; if (body.length > 25 * 1024 * 1024) req.destroy(); });
    req.on("end", () => {
      try {
        const payload = JSON.parse(body || "{}");
        const relFile = path.normalize(String(payload.file || "")).replace(/^(\.\.[\/\\])+/, "");
        const html = String(payload.html || "");
        if (!relFile || !/\.html?$/i.test(relFile) || path.basename(relFile).startsWith("_")) {
          res.writeHead(400, { "Content-Type": "text/plain" });
          return res.end("Invalid target HTML file");
        }
        const target = path.join(ROOT, relFile);
        if (!target.startsWith(ROOT)) {
          res.writeHead(403, { "Content-Type": "text/plain" });
          return res.end("Forbidden");
        }
        fs.writeFileSync(target, html, "utf-8");
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ ok: true, file: relFile }));
      } catch (e) {
        res.writeHead(500, { "Content-Type": "text/plain" });
        return res.end("Save failed: " + e.message);
      }
    });
    return;
  }

  let decoded = "/";
  try { decoded = decodeURIComponent(urlPath); } catch { decoded = urlPath; }

  // Helper: serve an HTML file with asset/internal paths normalized for clean URLs
  function serveCleanHtml(htmlFilePath, status = 200) {
    let html = fs.readFileSync(htmlFilePath, "utf-8");
    // Normalize relative asset paths to root-absolute /assets/ so they work at /, /about, /services, etc.
    html = html.replace(/(src|href|poster|data-src)="(\.\.\/)+assets\//g, '$1="/assets/');
    html = html.replace(/url\(["']?(\.\.\/)+assets\//g, 'url("/assets/');
    html = html.replace(/srcset="([^"]*)"/g, (_, val) => {
      return 'srcset="' + val.replace(/(\.\.\/)+assets\//g, "/assets/") + '"';
    });
    // Rewrite internal .html & /en/ links cleanly
    html = html.replace(/href="\/en\/?"/g, 'href="/"');
    html = html.replace(/href="\/en\/([^"#?]+?)\/?(?:index\.html)?(#[^"?]*)?(\?[^"]*)?"/g, 'href="/$1$3$2"');
    html = html.replace(/href="(?:\.\.\/)+([a-z0-9-]+)\/index\.html(#[^"?]*)?(\?[^"]*)?"/g, 'href="/$1$3$2"');
    html = html.replace(/href="\/_admin\.html"/g, 'href="/admin"');
    html = html.replace(/href="\/_editor\.html"/g, 'href="/editor"');

    const st = fs.statSync(htmlFilePath);
    const etag = makeEtag(st);
    return sendCompressedText(req, res, status, "text/html; charset=utf-8", html, "no-cache", etag);
  }

  // Hide .html on admin & editor (301 redirect old URLs)
  if (decoded === "/_admin.html") {
    res.writeHead(301, { Location: "/admin" });
    return res.end();
  }
  if (decoded === "/_editor.html") {
    res.writeHead(301, { Location: "/editor" });
    return res.end();
  }
  if (decoded === "/admin" || decoded === "/admin/") {
    return serveFile(path.join(ROOT, "admin.html"), req, res);
  }
  if (decoded === "/editor" || decoded === "/editor/") {
    return serveFile(path.join(ROOT, "editor.html"), req, res);
  }

  // Redirect legacy /en/ URLs to clean root URLs (preserve query string!)
  if (decoded === "/en" || decoded === "/en/" || decoded === "/en/index.html") {
    const qs = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
    res.writeHead(301, { Location: "/" + qs });
    return res.end();
  }
  if (decoded.startsWith("/en/")) {
    const qs = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
    let clean = decoded.slice(3).replace(/\/index\.html$/i, "").replace(/\/+$/, "");
    if (!clean) clean = "/";
    res.writeHead(301, { Location: clean + qs });
    return res.end();
  }

  // Clean root homepage "/" -> serves en/index.html directly with NO /en/ redirect!
  if (decoded === "/" || decoded === "") {
    const homeIdx = path.join(ROOT, "en", "index.html");
    if (fs.existsSync(homeIdx)) return serveCleanHtml(homeIdx);
  }

  // Clean /news/<slug> dynamic SSR articles
  const cleanNewsMatch = decoded.match(/^\/news\/([^/]+)\/?$/);
  if (cleanNewsMatch && cleanNewsMatch[1] !== "index.html") {
    const slug = cleanNewsMatch[1];
    try {
      const article = await projectsStore.getNewsBySlug(slug);
      if (article) {
        const all = await projectsStore.listNews();
        const related = all.filter((a) => a.slug !== article.slug).slice(0, 3);
        const pageHtml = renderArticlePage(article, related);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
        return res.end(pageHtml);
      }
    } catch (_) {}
  }

  // Clean subpage URLs: /about, /services, /work, /news, /contact, /legal, /privacy, /terms, etc.
  const cleanSubMatch = decoded.match(/^\/([a-z0-9-]+)(?:\/index\.html|\/)?$/i);
  if (cleanSubMatch) {
    const subIdx = path.join(ROOT, "en", cleanSubMatch[1], "index.html");
    if (fs.existsSync(subIdx)) {
      if (decoded.endsWith("/index.html")) {
        const qs = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
        res.writeHead(301, { Location: "/" + cleanSubMatch[1] + qs });
        return res.end();
      }
      return serveCleanHtml(subIdx);
    }
  }

  const safePath = path.normalize(decoded).replace(/^(\.\.[\/\\])+/, "");
  const filePath = path.join(ROOT, safePath);
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    return res.end("403 Forbidden");
  }

  try {
    const exists = fs.existsSync(filePath);
    const stat = exists ? fs.statSync(filePath) : null;
    if (stat && stat.isDirectory()) {
      const idx = path.join(filePath, "index.html");
      if (fs.existsSync(idx)) return serveCleanHtml(idx);
    }
    if (stat && stat.isFile()) return serveFile(filePath, req, res);

    // Case-insensitive fallback for /assets/* on Linux hosts (e.g. Render)
    if (safePath.startsWith(path.sep + "assets" + path.sep) || safePath.startsWith("assets" + path.sep)) {
      const dir = path.dirname(filePath);
      const baseLower = path.basename(filePath).toLowerCase();
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        const match = fs.readdirSync(dir).find((f) => f.toLowerCase() === baseLower);
        if (match) {
          const matchedPath = path.join(dir, match);
          if (fs.statSync(matchedPath).isFile()) return serveFile(matchedPath, req, res);
        }
      }
    }

    // Only apply SPA fallback for extensionless HTML navigation requests.
    // Missing .js/.css/.glb/.wasm/.png assets MUST return 404 (not index.html!)
    const ext = path.extname(safePath);
    const acceptsHtml = String(req.headers.accept || "").includes("text/html");
    if (!ext && acceptsHtml) {
      let dir = filePath;
      while (dir !== ROOT && dir !== path.dirname(dir)) {
        dir = path.dirname(dir);
        const idx = path.join(dir, "index.html");
        if (fs.existsSync(idx)) return serveFile(idx, req, res);
      }
      const rootIdx = path.join(ROOT, "index.html");
      if (fs.existsSync(rootIdx)) return serveFile(rootIdx, req, res);
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("404 Not Found: " + decoded);
  } catch (e) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("500 Internal Error: " + e.message);
  }
});

const HOST = process.env.HOST || "0.0.0.0";
server.listen(PORT, HOST, () => {
  const base = "http://localhost:" + PORT;
  const url = OPEN_ADMIN ? base + "/admin" : OPEN_EDITOR ? base + "/editor" : base + "/";
  console.log("\n  ✓ Won Originals live at   " + base + "/");
  console.log("  ⚙ Admin panel at          " + base + "/admin");
  console.log("  ✎ Visual editor at        " + base + "/editor\n");
  const open = process.platform === "darwin" ? "open"
             : process.platform === "win32"  ? "start"
             : "xdg-open";
  exec(open + " " + url, () => {});
});

server.on("error", (e) => {
  if (e.code === "EADDRINUSE") {
    console.error("  ✗ Port " + PORT + " is already in use. Try: node server.js " + (PORT + 1));
  } else {
    console.error("  ✗ Server error:", e.message);
  }
  process.exit(1);
});
