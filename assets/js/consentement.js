(function () {
  "use strict";

  var KEY = "won_consent";
  var defaults = { necessary: true, analytics: false, marketing: false };

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return Object.assign({}, defaults, JSON.parse(raw), { necessary: true });
    } catch (_) {}
    return Object.assign({}, defaults);
  }

  function getSessionId() {
    try {
      var sid = sessionStorage.getItem("won_sid");
      if (!sid) {
        sid = Math.random().toString(36).slice(2) + Date.now().toString(36);
        sessionStorage.setItem("won_sid", sid);
      }
      return sid;
    } catch (_) {
      return "";
    }
  }

  function sendEvent(type, extra, prefs) {
    var p = prefs || load();
    var payload = Object.assign(
      {
        type: type,
        path: location.pathname,
        device: window.innerWidth <= 768 ? "mobile" : "desktop",
        sessionId: getSessionId(),
        consent: { necessary: true, analytics: !!p.analytics, marketing: !!p.marketing },
      },
      extra || {}
    );
    if (p.marketing) {
      var sp = new URLSearchParams(location.search);
      payload.referrer = document.referrer ? document.referrer.replace(/^https?:\/\//, "").split("/")[0] : "";
      payload.utmSource = sp.get("utm_source") || "";
      payload.utmMedium = sp.get("utm_medium") || "";
      payload.utmCampaign = sp.get("utm_campaign") || "";
    }
    try {
      var blob = JSON.stringify(payload);
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/pulse", new Blob([blob], { type: "application/json" }));
      } else {
        fetch("/api/pulse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: blob,
          keepalive: true,
        }).catch(function () {});
      }
    } catch (_) {}
  }

  function save(prefs) {
    var val = {
      necessary: true,
      analytics: !!prefs.analytics,
      marketing: !!prefs.marketing,
      updatedAt: Date.now(),
    };
    try {
      localStorage.setItem(KEY, JSON.stringify(val));
      document.cookie =
        KEY +
        "=" +
        encodeURIComponent(JSON.stringify(val)) +
        "; max-age=" +
        60 * 60 * 24 * 182 +
        "; path=/; SameSite=Lax";
    } catch (_) {}

    if (typeof window.gtag === "function") {
      window.gtag("consent", "update", {
        analytics_storage: val.analytics ? "granted" : "denied",
        ad_storage: val.marketing ? "granted" : "denied",
        ad_user_data: val.marketing ? "granted" : "denied",
        ad_personalization: val.marketing ? "granted" : "denied",
      });
    }
    sendEvent("consent", {}, val);
    if (val.analytics) sendEvent("pageview", {}, val);
  }

  function ensureModal() {
    var existing = document.getElementById("won-cookie-modal");
    if (existing) return existing;

    var style = document.createElement("style");
    style.textContent = [
      "#won-cookie-modal{position:fixed;inset:0;z-index:300;display:none;align-items:center;justify-content:center;padding:18px;background:rgba(11,13,18,.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color-scheme:light;}",
      "#won-cookie-modal.is-open{display:flex;}",
      ".wcm-card{width:100%;max-width:520px;background:#F5F7FA;color:#0B0D12;border-radius:20px;border:1px solid #DCE2EB;box-shadow:0 32px 80px -20px rgba(0,0,0,.55);padding:26px 26px 22px;font-family:'Cabinet Grotesk',system-ui,sans-serif;}",
      ".wcm-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;}",
      ".wcm-title{margin:0;font-size:22px;font-weight:700;letter-spacing:-.02em;color:#0B0D12;}",
      ".wcm-x{width:36px;height:36px;border-radius:999px;border:1px solid #DCE2EB;background:#fff;color:#0B0D12;cursor:pointer;display:grid;place-items:center;font-size:18px;line-height:1;}",
      ".wcm-x:hover{background:#0B0D12;color:#fff;border-color:#0B0D12;}",
      ".wcm-desc{margin:0 0 18px;font-size:14.5px;line-height:1.55;color:#5B6472;}",
      ".wcm-desc a{color:#0077b6;text-decoration:underline;}",
      ".wcm-list{display:flex;flex-direction:column;gap:10px;margin-bottom:20px;}",
      ".wcm-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 14px;border-radius:14px;background:#fff;border:1px solid rgba(11,13,18,.08);cursor:pointer;}",
      ".wcm-row strong{display:block;font-size:14.5px;color:#0B0D12;}",
      ".wcm-row span{display:block;font-size:12.5px;color:#5B6472;margin-top:2px;}",
      ".wcm-row input{appearance:none;-webkit-appearance:none;position:relative;width:42px;height:24px;border-radius:999px;background:#E2E8F0;border:1px solid rgba(11,13,18,.1);cursor:pointer;flex:none;transition:background .18s ease,border-color .18s ease;margin:0;}",
      ".wcm-row input::after{content:'';position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.22);transition:transform .18s ease;}",
      ".wcm-row input:checked{background:#00B8FF;border-color:#00B8FF;}",
      ".wcm-row input:checked::after{transform:translateX(18px);}",
      ".wcm-row input:disabled{background:#0B0D12;border-color:#0B0D12;cursor:default;opacity:.45;}",
      ".wcm-actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;}",
      ".wcm-btn{height:40px;padding:0 16px;border-radius:999px;font:600 13.5px/1 'Cabinet Grotesk',system-ui,sans-serif;cursor:pointer;border:1px solid rgba(11,13,18,.18);background:#fff;color:#0B0D12;transition:.16s ease;}",
      ".wcm-btn:hover{border-color:#0B0D12;}",
      ".wcm-btn--primary{background:#0B0D12;color:#fff;border-color:#0B0D12;}",
      ".wcm-btn--primary:hover{background:#00B8FF;color:#0B0D12;border-color:#00B8FF;}",
    ].join("");
    document.head.appendChild(style);

    var modal = document.createElement("div");
    modal.id = "won-cookie-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "wcm-title");
    modal.innerHTML =
      '<div class="wcm-card">' +
      '  <div class="wcm-head">' +
      '    <h2 class="wcm-title" id="wcm-title">Cookie settings</h2>' +
      '    <button type="button" class="wcm-x" id="wcm-close" aria-label="Close">&times;</button>' +
      "  </div>" +
      '  <p class="wcm-desc">Choose which cookies you allow. Your preferences are saved on this device. Read our <a href="/en/privacy/">Privacy policy</a>.</p>' +
      '  <div class="wcm-list">' +
      '    <label class="wcm-row"><div><strong>Necessary</strong><span>Required for site preferences and navigation. Always on.</span></div><input type="checkbox" checked disabled /></label>' +
      '    <label class="wcm-row"><div><strong>Analytics</strong><span>Helps us understand which pages are most useful.</span></div><input type="checkbox" id="wcm-analytics" /></label>' +
      '    <label class="wcm-row"><div><strong>Marketing</strong><span>Optional campaign and referral measurement.</span></div><input type="checkbox" id="wcm-marketing" /></label>' +
      "  </div>" +
      '  <div class="wcm-actions">' +
      '    <button type="button" class="wcm-btn" id="wcm-reject">Reject optional</button>' +
      '    <button type="button" class="wcm-btn" id="wcm-save">Save choices</button>' +
      '    <button type="button" class="wcm-btn wcm-btn--primary" id="wcm-accept">Accept all</button>' +
      "  </div>" +
      "</div>";
    document.body.appendChild(modal);

    function close() {
      modal.classList.remove("is-open");
    }

    modal.addEventListener("click", function (e) {
      if (e.target === modal) close();
    });
    modal.querySelector("#wcm-close").addEventListener("click", close);
    modal.querySelector("#wcm-reject").addEventListener("click", function () {
      save({ necessary: true, analytics: false, marketing: false });
      close();
    });
    modal.querySelector("#wcm-accept").addEventListener("click", function () {
      save({ necessary: true, analytics: true, marketing: true });
      close();
    });
    modal.querySelector("#wcm-save").addEventListener("click", function () {
      save({
        necessary: true,
        analytics: modal.querySelector("#wcm-analytics").checked,
        marketing: modal.querySelector("#wcm-marketing").checked,
      });
      close();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") close();
    });
    return modal;
  }

  function openModal() {
    var modal = ensureModal();
    var prefs = load();
    modal.querySelector("#wcm-analytics").checked = !!prefs.analytics;
    modal.querySelector("#wcm-marketing").checked = !!prefs.marketing;
    modal.classList.add("is-open");
  }

  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest("[data-cookies]");
    if (btn) {
      e.preventDefault();
      openModal();
      return;
    }
    var prefs = load();
    if (!prefs.analytics) return;
    var cta = e.target.closest && e.target.closest("[data-cta], a[href^='mailto:'], a[href*='wa.me']");
    if (cta) {
      var lbl = cta.getAttribute("data-cta") || (cta.textContent || "").trim().slice(0, 60) || "CTA";
      sendEvent("cta", { label: lbl }, prefs);
    }
  });

  // Track initial pageview when analytics consent is granted
  (function () {
    var prefs = load();
    if (prefs.analytics) sendEvent("pageview", {}, prefs);
  })();

  window.WonCookieSettings = { open: openModal, load: load, save: save };
})();
