/**
 * Syncs the About page team grid (.ag-equipe) with GET /api/team.
 * Preserves the exact native <li class="ag-membre"> markup & animations.
 * Falls back to static HTML when no team members are stored yet.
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

  function resolvePhoto(url) {
    var val = String(url || "").trim();
    if (!val) return "";
    if (/^https?:\/\//i.test(val) || val.startsWith("data:") || val.startsWith("/")) return val;
    return "/" + val.replace(/^\.?\//, "");
  }

  function renderMember(m) {
    var name = esc(m.name || "");
    var role = esc(m.role || "");
    var photo = esc(resolvePhoto(m.photoUrl));
    var initial = esc((m.name || "?").charAt(0).toUpperCase());

    var mediaHtml = photo
      ? '<img src="' + photo + '" alt="Portrait of ' + name + '" width="800" height="937" loading="lazy" decoding="async" class="se-pose" data-curseur="Hi ' + name + '">'
      : '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#EBF0F5;color:#0B0D12;font-size:3rem;font-weight:700;">' + initial + '</div>';

    return (
      '<li class="ag-membre is-in" data-reveal="" data-salut="Hi ' + name + '">' +
        '<div class="ag-membre__photo">' + mediaHtml + '</div>' +
        '<h3 class="ag-membre__n">' + name + '</h3>' +
        (role ? '<p class="ag-membre__f">' + role + '</p>' : "") +
      '</li>'
    );
  }

  async function syncTeam() {
    var listEl = document.querySelector("#equipe .ag-equipe");
    if (!listEl) return;
    try {
      var res = await fetch("/api/team", { cache: "no-store" });
      if (!res.ok) return;
      var data = await res.json();
      if (!data || !data.ok || !Array.isArray(data.team)) return;
      listEl.innerHTML = data.team.map(renderMember).join("\n");
      function recalc() {
        window.dispatchEvent(new Event("resize"));
        window.dispatchEvent(new Event("scroll"));
      }
      requestAnimationFrame(function () {
        recalc();
        setTimeout(recalc, 150);
        setTimeout(recalc, 500);
      });
      listEl.querySelectorAll("img").forEach(function (img) {
        if (!img.complete) {
          img.addEventListener("load", recalc, { once: true });
          img.addEventListener("error", recalc, { once: true });
        }
      });
    } catch (_) {
      // Leave existing HTML intact on error
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", syncTeam);
  } else {
    syncTeam();
  }
})();
