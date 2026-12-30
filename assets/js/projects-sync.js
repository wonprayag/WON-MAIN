/**
 * Live projects sync for Won Originals.
 * Renders projects strictly from GET /api/projects on:
 *   1) Homepage (#realisations .piste__cartes)
 *   2) Work page (#won-work-grid) with service filter chips + click-to-preview modal
 */
(function () {
  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function resolvePoster(url) {
    var val = String(url || "").trim();
    if (!val) return "";
    if (/^https?:\/\//i.test(val) || val.startsWith("data:") || val.startsWith("/")) return val;
    return "/" + val.replace(/^\.?\//, "");
  }

  function isRealExternalLink(url) {
    var u = String(url || "").trim();
    return /^https?:\/\//i.test(u);
  }

  function isSamePagePlaceholder(url) {
    var u = String(url || "").trim();
    return !u || u === "#" || u === "/en/work" || u === "/en/work/";
  }

  function renderHomeCard(p) {
    var metier = esc(p.metier || "web");
    var category = esc(p.category || "Web & Software");
    var location = esc(p.location || "Global");
    var badge = esc(p.badge || "Project");
    var title = esc(p.title || "Untitled Project");
    var desc = esc(p.description || "");
    var link = esc(isRealExternalLink(p.link) ? p.link : "/en/work/");
    var target = isRealExternalLink(p.link) ? ' target="_blank" rel="noopener"' : "";
    var poster = esc(resolvePoster(p.posterUrl));

    return (
      '<article class="qr" data-metier="' + metier + '">' +
        '<p class="qr__client">' +
          '<span class="label">' + category + '</span>' +
          (location ? '<span class="tag">' + location + '</span>' : "") +
          '<span class="tag tag--metier">' +
            '<span class="forme forme--etoile-huit forme--citron" aria-hidden="true"></span>' +
            badge +
          '</span>' +
        '</p>' +
        '<div class="qr__media">' +
          (poster
            ? '<img src="' + poster + '" alt="' + title + '" width="1200" height="1200" loading="lazy" decoding="async" />'
            : "") +
        '</div>' +
        '<div class="qr__corps">' +
          '<h3 class="qr__q">' +
            '<a class="qr__lien" href="' + link + '"' + target + ' data-verbe="View work">' + title + '</a>' +
          '</h3>' +
          '<div class="qr__r">' +
            '<p class="qr__rl label">Project</p>' +
            '<p class="qr__rt">' + desc + '</p>' +
          '</div>' +
          '<span class="qr__go lnk" aria-hidden="true">' +
            'View work<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
              '<path d="M1 8h13M9 3l5 5-5 5" stroke="currentColor" stroke-width="1.6"></path>' +
            '</svg>' +
          '</span>' +
        '</div>' +
      '</article>'
    );
  }

  function renderWorkCard(p, idx) {
    var metier = esc(p.metier || "web");
    var category = esc(p.category || "Web & Software");
    var location = esc(p.location || "Global");
    var badge = esc(p.badge || "Project");
    var title = esc(p.title || "Untitled Project");
    var desc = esc(p.description || "");
    var rawLink = String(p.link || "").trim();
    var hasExternal = isRealExternalLink(rawLink);
    var href = hasExternal ? esc(rawLink) : "#project-" + idx;
    var extra = hasExternal
      ? ' target="_blank" rel="noopener"'
      : ' data-won-preview="' + idx + '"';
    var poster = esc(resolvePoster(p.posterUrl));

    return (
      '<article class="qr" data-metier="' + metier + '" style="width:100%;max-width:none;">' +
        '<p class="qr__client">' +
          '<span class="label">' + category + '</span>' +
          (location ? '<span class="tag">' + location + '</span>' : "") +
          '<span class="tag tag--metier">' +
            '<span class="forme forme--etoile-huit forme--citron" aria-hidden="true"></span>' +
            badge +
          '</span>' +
        '</p>' +
        '<a class="qr__media" href="' + href + '"' + extra + ' style="display:block;">' +
          (poster
            ? '<img src="' + poster + '" alt="' + title + '" width="1200" height="1200" loading="lazy" decoding="async" />'
            : "") +
        '</a>' +
        '<div class="qr__corps">' +
          '<h3 class="qr__q">' +
            '<a class="qr__lien" href="' + href + '"' + extra + ' data-verbe="View work">' + title + '</a>' +
          '</h3>' +
          '<div class="qr__r">' +
            '<p class="qr__rl label">Project</p>' +
            '<p class="qr__rt">' + desc + '</p>' +
          '</div>' +
          '<a class="qr__go lnk" href="' + href + '"' + extra + '>' +
            (hasExternal ? 'Visit site' : 'View work') +
            '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
              '<path d="M1 8h13M9 3l5 5-5 5" stroke="currentColor" stroke-width="1.6"></path>' +
            '</svg>' +
          '</a>' +
        '</div>' +
      '</article>'
    );
  }

  function ensureModal() {
    var existing = document.getElementById("won-project-modal");
    if (existing) return existing;

    var style = document.createElement("style");
    style.textContent =
      "#won-project-modal{position:fixed;inset:0;z-index:200;display:none;align-items:center;justify-content:center;padding:clamp(16px,4vw,48px);background:rgba(11,13,18,0.82);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);}" +
      "#won-project-modal.is-open{display:flex;}" +
      ".wpm-sheet{position:relative;width:100%;max-width:1040px;max-height:92vh;overflow-y:auto;background:var(--papier,#F5F7FA);color:var(--encre,#0B0D12);border-radius:var(--r,24px);box-shadow:0 40px 100px -20px rgba(0,0,0,0.6);padding:clamp(24px,4vw,48px);}" +
      ".wpm-top{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:22px;border-bottom:1px solid #DCE2EB;margin-bottom:clamp(24px,3.5vw,40px);}" +
      ".wpm-top__k{display:flex;align-items:center;gap:10px;font-family:var(--f-label);font-size:0.75rem;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#0B0D12;margin:0;}" +
      ".wpm-top__n{display:inline-flex;align-items:center;justify-content:center;padding:3px 9px;border-radius:999px;background:#0B0D12;color:#FFFFFF;font-size:0.68rem;}" +
      ".wpm-x{width:42px;height:42px;border-radius:999px;border:1px solid #DCE2EB;background:#FFFFFF;color:#0B0D12;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background 0.18s ease,border-color 0.18s ease,transform 0.18s ease;flex-shrink:0;}" +
      ".wpm-x:hover{background:#0B0D12;border-color:#0B0D12;color:#FFFFFF;}" +
      ".wpm-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:clamp(24px,4vw,52px);align-items:center;}" +
      "@media(max-width:780px){.wpm-grid{grid-template-columns:1fr;}}" +
      ".wpm-media{aspect-ratio:1/1;border-radius:20px;overflow:hidden;background:#0B0D12;border:1px solid #DCE2EB;}" +
      ".wpm-media img{width:100%;height:100%;object-fit:cover;display:block;}" +
      ".wpm-content{display:flex;flex-direction:column;gap:20px;}" +
      ".wpm-title{margin:0;font-family:var(--f-sans);font-size:clamp(2rem,3.4vw,3.1rem);font-weight:500;letter-spacing:-0.03em;line-height:1.05;color:#0B0D12;}" +
      ".wpm-desc{margin:0;font-family:var(--f-sans);font-size:clamp(1.05rem,1.25vw,1.2rem);line-height:1.55;color:#5B6472;}" +
      ".wpm-details{border-top:1px solid #DCE2EB;margin-top:6px;}" +
      ".wpm-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 0;border-bottom:1px solid #DCE2EB;font-size:0.9375rem;}" +
      ".wpm-row__k{font-family:var(--f-label);font-size:0.7rem;letter-spacing:0.08em;text-transform:uppercase;color:#5B6472;}" +
      ".wpm-row__v{font-weight:600;color:#0B0D12;text-align:right;}" +
      ".wpm-actions{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding-top:8px;}";
    document.head.appendChild(style);

    var modal = document.createElement("div");
    modal.id = "won-project-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.innerHTML =
      '<div class="wpm-sheet">' +
        '<div class="wpm-top">' +
          '<p class="wpm-top__k"><span class="wpm-top__n">Case</span><span id="wpm-cat">Project</span></p>' +
          '<button type="button" class="wpm-x" id="wpm-close" aria-label="Close">' +
            '<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
          '</button>' +
        '</div>' +
        '<div class="wpm-grid">' +
          '<div class="wpm-media"><img id="wpm-img" src="" alt="" /></div>' +
          '<div class="wpm-content">' +
            '<h2 class="wpm-title" id="wpm-title"></h2>' +
            '<p class="wpm-desc" id="wpm-desc"></p>' +
            '<div class="wpm-details" id="wpm-details"></div>' +
            '<div class="wpm-actions">' +
              '<a id="wpm-visit" class="btn btn--papaye btn--sm" href="#" target="_blank" rel="noopener" style="display:none;">' +
                'Visit live site<span class="btn__arrow" aria-hidden="true">' +
                  '<svg viewBox="0 0 16 16" fill="none"><path d="M1 8h13M9 3l5 5-5 5" stroke="currentColor" stroke-width="1.6"></path></svg>' +
                '</span>' +
              '</a>' +
              '<button type="button" class="lnk" id="wpm-back" style="background:none;border:0;cursor:pointer;color:#0B0D12;padding:0;">' +
                'Back to projects<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1 8h13M9 3l5 5-5 5" stroke="currentColor" stroke-width="1.6"></path></svg>' +
              '</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(modal);

    function close() { modal.classList.remove("is-open"); }
    modal.addEventListener("click", function (e) { if (e.target === modal) close(); });
    modal.querySelector("#wpm-close").addEventListener("click", close);
    modal.querySelector("#wpm-back").addEventListener("click", close);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
    return modal;
  }

  function openPreview(p) {
    var modal = ensureModal();
    var img = modal.querySelector("#wpm-img");
    var poster = resolvePoster(p.posterUrl);
    img.src = poster || "";
    img.alt = p.title || "";
    img.style.display = poster ? "block" : "none";

    modal.querySelector("#wpm-cat").textContent = p.category || "Web & Software";
    modal.querySelector("#wpm-title").textContent = p.title || "Untitled Project";
    modal.querySelector("#wpm-desc").textContent = p.description || "";

    var rows = [];
    if (p.category) rows.push(["Category", p.category]);
    if (p.location) rows.push(["Location", p.location]);
    if (p.badge) rows.push(["Focus", p.badge]);
    modal.querySelector("#wpm-details").innerHTML = rows
      .map(function (r) {
        return '<div class="wpm-row"><span class="wpm-row__k">' + esc(r[0]) + '</span><span class="wpm-row__v">' + esc(r[1]) + '</span></div>';
      })
      .join("");

    var visit = modal.querySelector("#wpm-visit");
    if (!isSamePagePlaceholder(p.link) && isRealExternalLink(p.link)) {
      visit.href = p.link;
      visit.style.display = "inline-flex";
    } else {
      visit.style.display = "none";
    }
    modal.classList.add("is-open");
  }

  async function syncAll() {
    var homeContainer = document.querySelector("#realisations .piste__cartes");
    var workContainer = document.getElementById("won-work-grid");
    if (!homeContainer && !workContainer) return;

    var projects = [];
    try {
      var res = await fetch("/api/projects", { cache: "no-store" });
      if (!res.ok) return;
      var data = await res.json();
      if (data && data.ok && Array.isArray(data.projects)) {
        projects = data.projects;
      }
    } catch (_) {
      if (workContainer) {
        workContainer.innerHTML = '<p style="color:#A0A8B8;grid-column:1/-1;padding:48px 0;">Unable to load projects right now.</p>';
      }
      return;
    }

    if (homeContainer) {
      var featured = projects.filter(function (p) { return p.featured !== false; });
      homeContainer.innerHTML = featured.length ? featured.map(renderHomeCard).join("\n") : "";

      function recalcPiste() {
        window.dispatchEvent(new Event("resize"));
        window.dispatchEvent(new Event("scroll"));
      }
      requestAnimationFrame(function () {
        recalcPiste();
        setTimeout(recalcPiste, 120);
        setTimeout(recalcPiste, 450);
      });
      homeContainer.querySelectorAll("img").forEach(function (img) {
        if (!img.complete) {
          img.addEventListener("load", recalcPiste, { once: true });
          img.addEventListener("error", recalcPiste, { once: true });
        }
      });
    }

    if (workContainer) {
      var INDUSTRY_RULES = {
        saas: { label: "Startups & SaaS", re: /auth|saas|developer|tool|software|api|platform|security|anti-cheat|sysshark|genzauth/i },
        gaming: { label: "Gaming & Esports", re: /gaming|game|esport|player|cheat|tribex|playerskrowd|sysshark/i },
        edtech: { label: "Education & EdTech", re: /education|edtech|student|portal|institute|university|college|piet/i },
        creators: { label: "Creators & Brands", re: /brand|creator|esport|website|edit|media|video|pr|tribex/i }
      };

      var params = new URLSearchParams(window.location.search);
      var activeFilter = params.get("filter") || "all";
      var activeIndustry = (params.get("industry") || "").toLowerCase();
      if (!INDUSTRY_RULES[activeIndustry]) activeIndustry = "";

      var filterWrap = document.getElementById("won-work-filters");
      function syncChips() {
        if (!filterWrap) return;
        filterWrap.querySelectorAll("button[data-filter]").forEach(function (b) {
          var isOn = !activeIndustry && (b.getAttribute("data-filter") || "all") === activeFilter;
          b.setAttribute("aria-pressed", isOn ? "true" : "false");
          b.classList.toggle("is-active", isOn);
        });
      }

      function drawWork() {
        var list = projects
          .map(function (p, i) { return { p: p, i: i }; })
          .filter(function (item) {
            if (activeIndustry && INDUSTRY_RULES[activeIndustry]) {
              var hay = [item.p.title, item.p.category, item.p.badge, item.p.description, item.p.location].join(" ");
              return INDUSTRY_RULES[activeIndustry].re.test(hay);
            }
            return activeFilter === "all" || (item.p.metier || "web") === activeFilter;
          });
        var badgeEl = document.getElementById("won-industry-pill");
        if (activeIndustry && INDUSTRY_RULES[activeIndustry]) {
          if (!badgeEl && filterWrap && filterWrap.parentElement) {
            badgeEl = document.createElement("div");
            badgeEl.id = "won-industry-pill";
            badgeEl.style.cssText = "margin-top:14px;display:flex;align-items:center;gap:10px;font-size:13px;color:var(--txt-2);";
            filterWrap.parentElement.parentElement.appendChild(badgeEl);
          }
          if (badgeEl) {
            badgeEl.style.display = "flex";
            badgeEl.innerHTML = '<span>Showing: <strong style="color:#fff;">' + esc(INDUSTRY_RULES[activeIndustry].label) + '</strong></span>' +
              '<button type="button" class="chip" id="won-clear-industry" style="height:30px;padding:0 12px;font-size:12px;">Clear &times;</button>';
            badgeEl.querySelector("#won-clear-industry").onclick = function () {
              activeIndustry = "";
              activeFilter = "all";
              history.replaceState(null, "", window.location.pathname);
              syncChips();
              drawWork();
            };
          }
        } else if (badgeEl) {
          badgeEl.style.display = "none";
        }
        if (!list.length) {
          workContainer.innerHTML = '<p style="color:#A0A8B8;grid-column:1/-1;padding:48px 0;">No projects found for this filter yet.</p>';
          return;
        }
        workContainer.innerHTML = list.map(function (item) { return renderWorkCard(item.p, item.i); }).join("\n");
      }
      syncChips();
      drawWork();

      workContainer.addEventListener("click", function (e) {
        var trigger = e.target.closest("[data-won-preview]");
        if (!trigger) return;
        e.preventDefault();
        var idx = parseInt(trigger.getAttribute("data-won-preview"), 10);
        if (!isNaN(idx) && projects[idx]) openPreview(projects[idx]);
      });

      if (filterWrap) {
        filterWrap.addEventListener("click", function (e) {
          var btn = e.target.closest("button[data-filter]");
          if (!btn) return;
          activeIndustry = "";
          activeFilter = btn.getAttribute("data-filter") || "all";
          var nextUrl = activeFilter === "all" ? window.location.pathname : window.location.pathname + "?filter=" + encodeURIComponent(activeFilter);
          history.replaceState(null, "", nextUrl);
          syncChips();
          drawWork();
        });
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", syncAll);
  } else {
    syncAll();
  }
})();
