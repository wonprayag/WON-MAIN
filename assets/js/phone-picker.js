/**
 * Replaces the native #fm-ind country-code <select> + .fm__ind overlay inside .fm__tel
 * with ONE clean, searchable dropdown matching the Won Originals .fm UI.
 * Keeps .fm__tel on a single crisp 2-column row: [ +91 ▾ ] [ phone number input ].
 */
(function () {
  var initialized = false;

  function initPhonePicker() {
    if (initialized) return;
    var telWrap = document.querySelector(".fm__tel");
    var sel = document.getElementById("fm-ind");
    if (!telWrap || !sel) return;
    // Wait until formulaire.js finishes populating country options
    if (sel.options.length < 5) return;
    initialized = true;

    // Default to India (+91)
    var indiaOpt = Array.prototype.find.call(sel.options, function (o) {
      return /\+91\b/.test(o.textContent || "") || o.value === "+91" || /^in$/i.test(o.value);
    });
    if (indiaOpt) {
      sel.value = indiaOpt.value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }

    var options = Array.prototype.map.call(sel.options, function (o) {
      var raw = (o.textContent || "").trim();
      var codeMatch = raw.match(/\+\d+/);
      return {
        value: o.value,
        label: raw,
        code: codeMatch ? codeMatch[0] : (o.value || raw),
      };
    });

    // Inject clean layout CSS: hide duplicate .fm__ind overlay, single crisp row
    var style = document.createElement("style");
    style.textContent =
      ".fm__tel{display:grid !important;grid-template-columns:108px minmax(0,1fr) !important;gap:10px !important;align-items:stretch !important;}" +
      ".fm__tel .fm__ind{display:none !important;}" +
      ".fm__tel #fm-ind{display:none !important;}" +
      ".fm__tel #fm-tel{grid-column:2 !important;width:100% !important;min-width:0 !important;}" +
      ".wpk{position:relative;grid-column:1;width:100%;min-width:0;}" +
      ".wpk__btn{width:100%;height:100%;min-height:52px;padding:12px 14px;display:inline-flex;align-items:center;justify-content:space-between;gap:6px;border:0;border-bottom:1px solid rgba(18,18,18,0.55);border-radius:10px 10px 0 0;background:var(--puits,#F5F7FA);color:#0B0D12;font:inherit;font-size:1rem;font-weight:600;cursor:pointer;transition:background 0.2s,border-color 0.2s;}" +
      ".wpk__btn:hover{background:#EBF0F5;border-bottom-color:#0B0D12;}" +
      ".wpk__btn:focus-visible{outline:2px solid #00B8FF;outline-offset:2px;}" +
      ".wpk__chev{flex:none;opacity:0.65;transition:transform 0.2s ease;}" +
      ".wpk.is-open .wpk__chev{transform:rotate(180deg);}" +
      ".wpk__pop{position:absolute;left:0;top:calc(100% + 8px);z-index:160;width:min(320px,calc(100vw - 40px));background:#FFFFFF;border:1px solid #DCE2EB;border-radius:16px;box-shadow:0 24px 54px -18px rgba(11,13,18,0.28);overflow:hidden;display:none;flex-direction:column;}" +
      ".wpk.is-open .wpk__pop{display:flex;}" +
      ".wpk__search-wrap{padding:10px;border-bottom:1px solid #EBF0F5;background:#FAFBFD;}" +
      ".wpk__search{width:100%;padding:9px 12px;border:1px solid #DCE2EB;border-radius:10px;background:#FFFFFF;color:#0B0D12;font:inherit;font-size:0.9375rem;outline:none;}" +
      ".wpk__search:focus{border-color:#00B8FF;box-shadow:0 0 0 3px rgba(0,184,255,0.14);}" +
      ".wpk__list{max-height:260px;overflow-y:auto;padding:6px;margin:0;list-style:none;}" +
      ".wpk__item{padding:10px 12px;border-radius:10px;cursor:pointer;font-size:0.9375rem;color:#0B0D12;display:flex;align-items:center;justify-content:space-between;gap:10px;transition:background 0.14s ease;}" +
      ".wpk__item:hover{background:#F5F7FA;}" +
      ".wpk__item.is-selected{background:#0B0D12;color:#FFFFFF;font-weight:600;}" +
      ".wpk__code{font-variant-numeric:tabular-nums;opacity:0.72;font-size:0.85rem;flex:none;}" +
      ".wpk__item.is-selected .wpk__code{color:#00B8FF;opacity:1;}" +
      ".wpk__empty{padding:18px 12px;text-align:center;color:#5B6472;font-size:0.9rem;}";
    document.head.appendChild(style);

    var wrap = document.createElement("div");
    wrap.className = "wpk";

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wpk__btn";
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-expanded", "false");

    var pop = document.createElement("div");
    pop.className = "wpk__pop";
    pop.innerHTML =
      '<div class="wpk__search-wrap">' +
        '<input type="search" class="wpk__search" placeholder="Search country or +code…" autocomplete="off" />' +
      '</div>' +
      '<ul class="wpk__list" role="listbox"></ul>';

    var searchInput = pop.querySelector(".wpk__search");
    var listEl = pop.querySelector(".wpk__list");

    wrap.appendChild(btn);
    wrap.appendChild(pop);
    telWrap.insertBefore(wrap, telWrap.firstChild);

    function currentOpt() {
      return options.find(function (o) { return o.value === sel.value; }) || options[0];
    }

    function updateButton() {
      var cur = currentOpt();
      btn.innerHTML =
        '<span>' + (cur ? cur.code : "+91") + '</span>' +
        '<svg class="wpk__chev" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
          '<path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
        '</svg>';
    }

    function renderList(filter) {
      var q = String(filter || "").trim().toLowerCase();
      var matches = options.filter(function (o) {
        if (!q) return true;
        return o.label.toLowerCase().indexOf(q) !== -1 || o.code.toLowerCase().indexOf(q) !== -1;
      });
      if (!matches.length) {
        listEl.innerHTML = '<li class="wpk__empty">No country found</li>';
        return;
      }
      listEl.innerHTML = "";
      matches.forEach(function (o) {
        var li = document.createElement("li");
        li.className = "wpk__item" + (o.value === sel.value ? " is-selected" : "");
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", o.value === sel.value ? "true" : "false");
        var nameSpan = document.createElement("span");
        nameSpan.textContent = o.label.replace(/\s*\(\+\d+\)\s*$/, "");
        var codeSpan = document.createElement("span");
        codeSpan.className = "wpk__code";
        codeSpan.textContent = o.code;
        li.appendChild(nameSpan);
        li.appendChild(codeSpan);
        li.addEventListener("click", function () {
          sel.value = o.value;
          sel.dispatchEvent(new Event("change", { bubbles: true }));
          updateButton();
          close();
        });
        listEl.appendChild(li);
      });
    }

    function open() {
      wrap.classList.add("is-open");
      btn.setAttribute("aria-expanded", "true");
      searchInput.value = "";
      renderList("");
      setTimeout(function () { searchInput.focus(); }, 20);
      var active = listEl.querySelector(".is-selected");
      if (active) active.scrollIntoView({ block: "center" });
    }

    function close() {
      wrap.classList.remove("is-open");
      btn.setAttribute("aria-expanded", "false");
    }

    btn.addEventListener("click", function () {
      if (wrap.classList.contains("is-open")) close();
      else open();
    });
    searchInput.addEventListener("input", function () { renderList(searchInput.value); });
    document.addEventListener("click", function (e) {
      if (!wrap.contains(e.target)) close();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") close();
    });

    updateButton();
  }

  function initCurrencyPicker() {
    var sel = document.getElementById("won-currency");
    if (!sel || sel.dataset.wonCurrPicker) return;
    sel.dataset.wonCurrPicker = "1";

    var options = Array.prototype.map.call(sel.options, function (o) {
      return { value: o.value, label: (o.textContent || "").trim() };
    });

    var wrap = document.createElement("div");
    wrap.className = "wpk";
    wrap.style.minWidth = "132px";
    wrap.style.width = "auto";

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wpk__btn";
    btn.style.minHeight = "40px";
    btn.style.padding = "7px 14px";
    btn.style.fontSize = "0.92rem";
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-expanded", "false");

    var pop = document.createElement("div");
    pop.className = "wpk__pop";
    pop.style.left = "auto";
    pop.style.right = "0";
    pop.style.width = "180px";
    pop.innerHTML = '<ul class="wpk__list" role="listbox"></ul>';
    var listEl = pop.querySelector(".wpk__list");

    sel.parentNode.insertBefore(wrap, sel);
    sel.style.display = "none";
    wrap.appendChild(sel);
    wrap.appendChild(btn);
    wrap.appendChild(pop);

    function currentOpt() {
      return options.find(function (o) { return o.value === sel.value; }) || options[0];
    }

    function updateButton() {
      var cur = currentOpt();
      btn.innerHTML =
        '<span>' + (cur ? cur.label : "INR (₹)") + '</span>' +
        '<svg class="wpk__chev" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
          '<path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
        '</svg>';
    }

    function renderList() {
      listEl.innerHTML = "";
      options.forEach(function (o) {
        var li = document.createElement("li");
        li.className = "wpk__item" + (o.value === sel.value ? " is-selected" : "");
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", o.value === sel.value ? "true" : "false");
        var code = o.value;
        var sym = o.label.replace(code, "").replace(/[()]/g, "").trim();
        li.innerHTML = '<span>' + code + '</span>' + (sym ? '<span class="wpk__code">' + sym + '</span>' : '');
        li.addEventListener("click", function () {
          sel.value = o.value;
          sel.dispatchEvent(new Event("change", { bubbles: true }));
          updateButton();
          close();
        });
        listEl.appendChild(li);
      });
    }

    function open() {
      renderList();
      wrap.classList.add("is-open");
      btn.setAttribute("aria-expanded", "true");
    }
    function close() {
      wrap.classList.remove("is-open");
      btn.setAttribute("aria-expanded", "false");
    }

    btn.addEventListener("click", function () {
      if (wrap.classList.contains("is-open")) close();
      else open();
    });
    document.addEventListener("click", function (e) { if (!wrap.contains(e.target)) close(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
    updateButton();
  }

  function boot() {
    initPhonePicker();
    initCurrencyPicker();
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      initPhonePicker();
      initCurrencyPicker();
      if (initialized || tries > 20) clearInterval(timer);
    }, 150);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
