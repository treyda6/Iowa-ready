/* Handcrank app shell: theme, online status, service worker, glossary popovers, checklists, print. */
(function () {
  "use strict";
  var root = document.body.dataset.root || "./";
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };

  // Theme toggle (dark default). Preference only, never personal data.
  var toggle = document.getElementById("theme-toggle");
  function label() {
    if (!toggle) return;
    var light = document.documentElement.dataset.theme === "light";
    toggle.setAttribute("aria-label", light ? "Switch to dark mode" : "Switch to light mode");
  }
  if (toggle) toggle.addEventListener("click", function () {
    var next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    store.set("ir-theme", next);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = next === "light" ? "#f7f4ef" : "#131211";
    label();
  });
  label();

  // Online / offline readout
  var net = document.getElementById("net");
  function showNet() {
    if (!net) return;
    var on = navigator.onLine;
    net.textContent = on ? "ONLINE" : "OFFLINE";
    net.classList.toggle("off", !on);
  }
  window.addEventListener("online", showNet);
  window.addEventListener("offline", showNet);
  showNet();

  // Service worker with "update ready" banner
  if ("serviceWorker" in navigator) {
    // Only offer a reload when an older version was already running this page.
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register(root + "sw.js").then(function (reg) {
      function offer(worker) {
        var toast = document.getElementById("update-toast");
        if (!toast || !hadController) return;
        toast.hidden = false;
        document.getElementById("update-reload").onclick = function () { worker.postMessage("skip-waiting"); };
      }
      if (reg.waiting) offer(reg.waiting);
      reg.addEventListener("updatefound", function () {
        var w = reg.installing;
        if (w) w.addEventListener("statechange", function () { if (w.state === "installed") offer(w); });
      });
    }).catch(function () {});
    var reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
  }

  // Home readout: offline pack status
  var pack = document.getElementById("pack-status");
  if (pack) {
    var last = store.get("ir-offline-saved");
    pack.textContent = last ? "SAVED " + last.slice(0, 10) : "NOT SAVED";
    pack.className = "mono " + (last ? "green" : "amber");
  }

  // Home readout: last live-status level (saved on this device by the Status page)
  var lvl = document.getElementById("level-status");
  if (lvl) {
    try {
      var snap = JSON.parse(store.get("ir-status") || "null");
      var home = (function () { try { return localStorage.getItem("ir-region") || "ia"; } catch (e) { return "ia"; } })();
      if (snap && snap.level && (snap.state || "ia") === home) {
        var names = { 1: "SEVERE", 2: "HIGH", 3: "ELEVATED", 4: "ADVISORY", 5: "NORMAL" };
        lvl.textContent = snap.level + " " + names[snap.level];
        lvl.className = "mono " + (snap.level <= 2 ? "red" : snap.level <= 4 ? "amber" : "green");
      }
    } catch (e) {}
  }

  // Home readout: items expiring soon (personal data, read locally only)
  var expEl = document.getElementById("exp-status");
  if (expEl) window.addEventListener("load", function () {
    if (!window.IRStore) return;
    window.IRStore.expiring(30).then(function (list) {
      var past = list.filter(function (x) { return x.expired; }).length;
      expEl.textContent = list.length ? list.length + (past ? " (" + past + " PAST)" : "") : "NONE";
      expEl.className = "mono " + (past ? "red" : list.length ? "amber" : "green");
    });
  });

  // Glossary: definitions on tap
  var pop = document.getElementById("term-pop");
  var glossary = null;
  function loadGlossary() {
    if (glossary) return Promise.resolve(glossary);
    var inline = document.getElementById("page-terms");
    if (inline) { try { glossary = JSON.parse(inline.textContent); } catch (e) {} }
    if (glossary && Object.keys(glossary).length) return Promise.resolve(glossary);
    return fetch(root + "glossary.json").then(function (r) { return r.json(); }).then(function (g) { glossary = g; return g; });
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("button.term");
    if (!t) return;
    var term = t.dataset.term;
    loadGlossary().then(function (g) {
      document.getElementById("term-pop-title").textContent = term;
      document.getElementById("term-pop-body").textContent = g[term] || "No definition found.";
      pop.hidden = false;
      document.getElementById("term-pop-close").focus();
    });
  });
  if (pop) {
    document.getElementById("term-pop-close").addEventListener("click", function () { pop.hidden = true; });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") pop.hidden = true; });
  }

  // Checklists: ticks are saved on this device only
  document.querySelectorAll("article.topic[data-slug]").forEach(function (art) {
    var key = "ir-check:" + art.dataset.slug;
    var saved = {};
    try { saved = JSON.parse(store.get(key) || "{}"); } catch (e) {}
    art.querySelectorAll("input[data-check]").forEach(function (box) {
      box.checked = !!saved[box.dataset.check];
      box.addEventListener("change", function () {
        saved[box.dataset.check] = box.checked;
        store.set(key, JSON.stringify(saved));
      });
    });
  });

  // Print buttons
  document.querySelectorAll("[data-print]").forEach(function (b) {
    b.addEventListener("click", function () { window.print(); });
  });
})();
