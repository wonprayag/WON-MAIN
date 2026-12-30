/**
 * Live News sync for Won Originals.
 * Renders articles strictly from GET /api/news using exact native site markup.
 * Every article links directly to its own page: /en/news/<slug> (or external link if set).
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

  function resolveImg(url) {
    var val = String(url || "").trim();
    if (!val) return "";
    if (/^https?:\/\//i.test(val) || val.startsWith("data:") || val.startsWith("/")) return val;
    return "/" + val.replace(/^\.?\//, "");
  }

  function isExternal(url) {
    return /^https?:\/\//i.test(String(url || "").trim());
  }

  function slugify(str) {
    return String(str || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "article";
  }

  function articleHref(a) {
    if (isExternal(a.link)) return { href: esc(a.link), target: ' target="_blank" rel="noopener"' };
    var slug = a.slug || slugify(a.title);
    return { href: "/en/news/" + esc(slug), target: "" };
  }

  function renderArticleCard(a) {
    var img = esc(resolveImg(a.imageUrl));
    var title = esc(a.title || "");
    var cat = esc(a.category || "Article");
    var date = esc(a.date || "");
    var readTime = esc(a.readTime || "");
    var summary = esc(a.summary || "");
    var dest = articleHref(a);

    return (
      '<article class="actu is-in" data-cat="' + esc(cat.toLowerCase()) + '">' +
        '<div class="actu__media">' +
          (img
            ? '<img src="' + img + '" alt="' + title + '" width="1200" height="1200" loading="lazy" decoding="async" />'
            : "") +
          '<span class="actu__go" aria-hidden="true">' +
            '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
              '<path d="M1 8h13M9 3l5 5-5 5" stroke="currentColor" stroke-width="1.6"></path>' +
            '</svg>' +
          '</span>' +
        '</div>' +
        ((readTime || date)
          ? '<p class="actu__meta">' +
              '<span class="actu__cat">' + cat + '</span>' +
              (readTime ? '<span>' + readTime + '</span>' : "") +
              (date ? '<time>' + date + '</time>' : "") +
            '</p>'
          : '<p class="actu__meta"><span class="actu__cat">' + cat + '</span></p>') +
        '<h3 class="actu__t">' +
          '<a href="' + dest.href + '"' + dest.target + ' data-verbe="Read more">' + title + '</a>' +
        '</h3>' +
        (summary ? '<p class="actu__ex">' + summary + '</p>' : "") +
      '</article>'
    );
  }

  async function syncNews() {
    var grid = document.getElementById("won-news-grid");
    var homeRail = document.getElementById("jca-rail");
    if (!grid && !homeRail) return;

    var items = [];
    try {
      var res = await fetch("/api/news", { cache: "no-store" });
      if (!res.ok) return;
      var data = await res.json();
      if (data && data.ok && Array.isArray(data.news)) items = data.news;
    } catch (_) {
      if (grid) grid.innerHTML = '<p style="color:#5B6472;grid-column:1/-1;padding:40px 0;">Unable to load articles right now.</p>';
      return;
    }

    if (homeRail) {
      homeRail.innerHTML = items.length ? items.map(renderArticleCard).join("\n") : "";
      window.dispatchEvent(new Event("resize"));
    }

    if (!grid) return;

    var activeCat = "all";
    var filterWrap = document.getElementById("won-news-filters");

    function draw() {
      var filtered = items.filter(function (a) {
        return activeCat === "all" || (a.category || "Article") === activeCat;
      });
      if (!filtered.length) {
        grid.innerHTML = '<p style="color:#5B6472;grid-column:1/-1;padding:48px 0;text-align:center;">No articles published yet.</p>';
        return;
      }
      grid.innerHTML = filtered.map(renderArticleCard).join("\n");
    }

    if (filterWrap) {
      var cats = [];
      items.forEach(function (a) {
        var c = a.category || "Article";
        if (cats.indexOf(c) === -1) cats.push(c);
      });
      var btns = ['<button class="chip" type="button" data-cat="all" aria-pressed="true">All</button>']
        .concat(cats.map(function (c) {
          return '<button class="chip" type="button" data-cat="' + esc(c) + '" aria-pressed="false">' + esc(c) + '</button>';
        }));
      filterWrap.innerHTML = btns.join("");
      filterWrap.addEventListener("click", function (e) {
        var btn = e.target.closest("button[data-cat]");
        if (!btn) return;
        activeCat = btn.getAttribute("data-cat") || "all";
        filterWrap.querySelectorAll("button[data-cat]").forEach(function (b) {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        draw();
      });
    }

    draw();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", syncNews);
  } else {
    syncNews();
  }
})();
