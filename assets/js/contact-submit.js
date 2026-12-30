/**
 * Intercepts contact form submit and lets the user choose between:
 *  1) Send using Email (mailto:hello@wonoriginals.com)
 *  2) Send via WhatsApp (https://wa.me/917206436708)
 *
 * Pre-fills a clean, professional message with every field filled by the user.
 * After clicking either option: shows a "Redirect successful" confirmation and clears the form.
 */
(function () {
  var TARGET_EMAIL = "hello@wonoriginals.com";
  var TARGET_WHATSAPP = "917206436708";

  function collectFormData(form) {
    var get = function (sel) {
      var el = form.querySelector(sel);
      return el ? String(el.value || "").trim() : "";
    };

    var first = get("#fm-prenom") || get('input[name="prenom"]');
    var last = get("#fm-nom") || get('input[name="nom"]');
    var fullName = [first, last].filter(Boolean).join(" ") || "Client";
    var email = get("#fm-email") || get('input[name="email"]');

    var indSel = form.querySelector("#fm-ind");
    var code = "+91";
    var country = "India";
    if (indSel) {
      var opt = indSel.options[indSel.selectedIndex];
      if (opt) {
        var txt = (opt.textContent || "").trim();
        var m = txt.match(/\+\d+/);
        code = m ? m[0] : (indSel.value || "+91");
        country = txt.replace(/\s*\(\+\d+\)\s*$/, "").trim();
      }
    }

    var phone = get("#fm-tel") || get('input[name="telephone"]');
    var org = get("#fm-structure") || get('input[name="structure"]') || get('input[name="organisation"]');
    var msg = get("#fm-message") || get('textarea[name="message"]');
    var updatesCb = form.querySelector('input[name="actualites"]');
    var updatesOptIn = updatesCb && updatesCb.checked ? "Yes" : "No";

    var needs = Array.prototype.map
      .call(form.querySelectorAll('input[name="besoins"]:checked'), function (cb) {
        var lbl = cb.closest("label");
        return lbl ? lbl.textContent.replace(/\s+/g, " ").trim() : cb.value;
      })
      .filter(Boolean);

    var currSel = form.querySelector("#won-currency");
    var curr = currSel ? currSel.value : "INR";
    var budgetEl = form.querySelector('input[name="budget"]:checked');
    var budget = "Not specified";
    if (budgetEl) {
      if (budgetEl.value === "custom") {
        var customVal = get("#won-custom-budget");
        budget = customVal ? customVal + " (" + curr + ")" : "Custom (" + curr + ")";
      } else if (budgetEl.value === "not-sure") {
        budget = "Not sure yet";
      } else {
        budget = budgetEl.getAttribute("aria-label") || budgetEl.value;
      }
    }

    var lines = [
      "Hello Won Originals Team,",
      "",
      "I would like to discuss a new project. Here are my details:",
      "",
      "CLIENT DETAILS",
      "Name: " + fullName,
      email ? "Email: " + email : "",
      phone ? "Phone: " + code + " " + phone + (country ? " (" + country + ")" : "") : "",
      org ? "Organization: " + org : "",
      "",
      "PROJECT DETAILS",
      "Services: " + (needs.length ? needs.join(", ") : "To be discussed"),
      "Budget: " + budget,
      "Currency: " + curr,
      "Newsletter Updates: " + updatesOptIn,
      "",
      "PROJECT BRIEF",
      msg || "No additional details provided.",
      "",
      "Best regards,",
      fullName,
    ].filter(function (l, i, arr) {
      return !(l === "" && arr[i - 1] === "");
    });

    var waLines = [
      "*New Project Inquiry — Won Originals*",
      "",
      "*Client Details*",
      "• Name: " + fullName,
      email ? "• Email: " + email : "",
      phone ? "• Phone: " + code + " " + phone + (country ? " (" + country + ")" : "") : "",
      org ? "• Organization: " + org : "",
      "",
      "*Project Details*",
      "• Services: " + (needs.length ? needs.join(", ") : "To be discussed"),
      "• Budget: " + budget + " (" + curr + ")",
      "• Newsletter Updates: " + updatesOptIn,
      "",
      "*Project Brief*",
      msg || "No additional details provided.",
    ].filter(Boolean);

    return {
      subject: "Project Inquiry — " + fullName + (org ? " (" + org + ")" : ""),
      emailBody: lines.join("\n"),
      whatsappBody: waLines.join("\n"),
    };
  }

  function resetAllFields(form) {
    form.reset();

    // Hide & clear custom budget field
    var customWrap = document.getElementById("won-custom-budget-wrap");
    var customInput = document.getElementById("won-custom-budget");
    if (customInput) {
      customInput.value = "";
      customInput.required = false;
    }
    if (customWrap) customWrap.style.display = "none";

    // Reset currency dropdown back to INR
    var currSel = document.getElementById("won-currency");
    if (currSel) {
      currSel.value = "INR";
      currSel.dispatchEvent(new Event("change", { bubbles: true }));
    }

    // Reset custom currency button label
    var currBtn = currSel && currSel.parentNode ? currSel.parentNode.querySelector(".wpk__btn span") : null;
    if (currBtn) currBtn.textContent = "INR (₹)";

    // Reset phone country code to India (+91)
    var indSel = document.getElementById("fm-ind");
    if (indSel) {
      var indiaOpt = Array.prototype.find.call(indSel.options, function (o) {
        return /\+91\b/.test(o.textContent || "") || o.value === "+91" || /^in$/i.test(o.value);
      });
      if (indiaOpt) {
        indSel.value = indiaOpt.value;
        indSel.dispatchEvent(new Event("change", { bubbles: true }));
      }
      var telWrap = document.querySelector(".fm__tel");
      var phoneBtn = telWrap ? telWrap.querySelector(".wpk__btn span") : null;
      if (phoneBtn) phoneBtn.textContent = "+91";
    }
  }

  function ensureChoiceModal() {
    var existing = document.getElementById("won-send-choice");
    if (existing) return existing;

    var st = document.createElement("style");
    st.textContent =
      "#won-send-choice{position:fixed;inset:0;z-index:220;display:none;align-items:center;justify-content:center;padding:20px;background:rgba(11,13,18,0.68);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);}" +
      "#won-send-choice.is-open{display:flex;}" +
      ".wsc-card{width:100%;max-width:460px;background:#FFFFFF;color:#0B0D12;border-radius:24px;padding:28px;border:1px solid #DCE2EB;box-shadow:0 32px 72px -18px rgba(0,0,0,0.4);}" +
      ".wsc-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;}" +
      ".wsc-title{margin:0;font-family:var(--f-sans);font-size:1.45rem;font-weight:600;letter-spacing:-0.02em;color:#0B0D12;}" +
      ".wsc-close{width:36px;height:36px;border-radius:999px;border:1px solid #DCE2EB;background:#F5F7FA;color:#0B0D12;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;}" +
      ".wsc-close:hover{background:#0B0D12;color:#FFFFFF;border-color:#0B0D12;}" +
      ".wsc-sub{margin:0 0 22px;color:#5B6472;font-size:0.98rem;line-height:1.45;}" +
      ".wsc-actions{display:grid;gap:12px;}" +
      ".wsc-btn{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:15px 20px;border-radius:999px;font-family:var(--f-label);font-size:0.82rem;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;text-decoration:none;cursor:pointer;border:1px solid #DCE2EB;transition:transform 0.14s ease,background 0.16s ease,border-color 0.16s ease;}" +
      ".wsc-btn:active{transform:translateY(1px);}" +
      ".wsc-btn--mail{background:#0B0D12;color:#FFFFFF;border-color:#0B0D12;}" +
      ".wsc-btn--mail:hover{background:#1E2430;}" +
      ".wsc-btn--wa{background:#00B8FF;color:#0B0D12;border-color:#00B8FF;}" +
      ".wsc-btn--wa:hover{background:#009DE0;border-color:#009DE0;}" +
      ".wsc-success{display:none;text-align:center;padding:8px 0;}" +
      ".wsc-card.is-done .wsc-choose{display:none;}" +
      ".wsc-card.is-done .wsc-success{display:block;}" +
      ".wsc-check{width:56px;height:56px;margin:0 auto 16px;border-radius:999px;background:rgba(0,184,255,0.14);color:#00B8FF;display:flex;align-items:center;justify-content:center;}" +
      ".wsc-done-btn{margin-top:20px;width:100%;justify-content:center;}";
    document.head.appendChild(st);

    var m = document.createElement("div");
    m.id = "won-send-choice";
    m.setAttribute("role", "dialog");
    m.setAttribute("aria-modal", "true");
    m.innerHTML =
      '<div class="wsc-card" id="wsc-card">' +
        '<div class="wsc-choose">' +
          '<div class="wsc-head">' +
            '<h3 class="wsc-title">How would you like to send?</h3>' +
            '<button type="button" class="wsc-close" id="wsc-close" aria-label="Close">' +
              '<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
            '</button>' +
          '</div>' +
          '<p class="wsc-sub">Choose your preferred option — all your details will be neatly formatted and pre-filled.</p>' +
          '<div class="wsc-actions">' +
            '<a id="wsc-mail" class="wsc-btn wsc-btn--mail" href="#">' +
              '<span>Send using Email</span>' +
              '<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M1 8h13M9 3l5 5-5 5" stroke="currentColor" stroke-width="1.8"/></svg>' +
            '</a>' +
            '<a id="wsc-wa" class="wsc-btn wsc-btn--wa" href="#" target="_blank" rel="noopener">' +
              '<span>Send via WhatsApp</span>' +
              '<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M1 8h13M9 3l5 5-5 5" stroke="currentColor" stroke-width="1.8"/></svg>' +
            '</a>' +
          '</div>' +
        '</div>' +
        '<div class="wsc-success">' +
          '<div class="wsc-check">' +
            '<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
          '</div>' +
          '<h3 class="wsc-title">Redirect successful</h3>' +
          '<p class="wsc-sub" id="wsc-success-msg" style="margin-top:8px;margin-bottom:0;">Your message has been prepared and all form details have been cleared.</p>' +
          '<button type="button" class="wsc-btn wsc-btn--mail wsc-done-btn" id="wsc-done">Done</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(m);

    function close() {
      m.classList.remove("is-open");
      m.querySelector("#wsc-card").classList.remove("is-done");
    }

    m.addEventListener("click", function (e) { if (e.target === m) close(); });
    m.querySelector("#wsc-close").addEventListener("click", close);
    m.querySelector("#wsc-done").addEventListener("click", close);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });

    return m;
  }

  function init() {
    var form = document.querySelector("form.fm");
    if (!form || form.dataset.wonSendChoice) return;
    form.dataset.wonSendChoice = "1";

    var autoCloseTimer = null;

    function handleSent(channelLabel) {
      var modal = ensureChoiceModal();
      var card = modal.querySelector("#wsc-card");
      modal.querySelector("#wsc-success-msg").textContent =
        "Redirected to " + channelLabel + ". Your details are ready to send and the form has been cleared.";
      card.classList.add("is-done");
      resetAllFields(form);
      clearTimeout(autoCloseTimer);
      autoCloseTimer = setTimeout(function () {
        modal.classList.remove("is-open");
        card.classList.remove("is-done");
      }, 3200);
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      e.stopImmediatePropagation();

      if (typeof form.reportValidity === "function" && !form.reportValidity()) {
        return;
      }

      var data = collectFormData(form);
      var modal = ensureChoiceModal();
      var card = modal.querySelector("#wsc-card");
      card.classList.remove("is-done");

      var mailBtn = modal.querySelector("#wsc-mail");
      var waBtn = modal.querySelector("#wsc-wa");

      mailBtn.href =
        "mailto:" + TARGET_EMAIL +
        "?subject=" + encodeURIComponent(data.subject) +
        "&body=" + encodeURIComponent(data.emailBody);
      waBtn.href =
        "https://wa.me/" + TARGET_WHATSAPP +
        "?text=" + encodeURIComponent(data.whatsappBody);

      mailBtn.onclick = function () { setTimeout(function () { handleSent("Email"); }, 50); };
      waBtn.onclick = function () { setTimeout(function () { handleSent("WhatsApp"); }, 50); };

      modal.classList.add("is-open");
    }, true);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
