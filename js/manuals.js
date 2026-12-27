/* Manuals: find a manual in free public libraries that allow browser downloads
   (Internet Archive, Wikimedia Commons), or import a file, and keep it on this
   device in IndexedDB. Searches go straight from the browser to those libraries;
   nothing is sent to Handcrank and nothing is written to the repository. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var DB = "iowa-ready-manuals", STORE = "manuals";
  var BIG = 60 * 1024 * 1024;
  var dbp = null, saved = [], viewUrl = null;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function mb(n) { return n ? (n / 1048576 < 0.1 ? "<0.1" : (n / 1048576).toFixed(1)) + " MB" : ""; }
  function reEsc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function words(q) { return q.toLowerCase().split(/\s+/).filter(function (w) { return w.length > 1; }); }

  // ---------------------------------------------------------------- storage
  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      if (!("indexedDB" in window)) return reject(new Error("no indexedDB"));
      var req = indexedDB.open(DB, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore(STORE, { keyPath: "id" }); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, mode), r = fn(t.objectStore(STORE));
        t.oncomplete = function () { resolve(r && "result" in r ? r.result : undefined); };
        t.onerror = function () { reject(t.error); };
        t.onabort = function () { reject(t.error || new Error("aborted")); };
      });
    });
  }
  var put = function (m) { return tx("readwrite", function (s) { s.put(m); }); };
  var del = function (id) { return tx("readwrite", function (s) { s.delete(id); }); };
  var all = function () { return tx("readonly", function (s) { return s.getAll(); }); };

  function persist() {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  }

  // ---------------------------------------------------------------- search
  function iaQuery(q) {
    var terms = q.replace(/[^\w\s.\-\/]/g, " ").split(/\s+/).filter(Boolean)
      .map(function (t) { return /[\-\/.]/.test(t) ? '"' + t + '"' : t; });
    return "(" + terms.join(" AND ") + ") AND mediatype:texts AND NOT access-restricted-item:true";
  }
  function searchIA(q) {
    var u = "https://archive.org/advancedsearch.php?q=" + encodeURIComponent(iaQuery(q)) +
      "&fl[]=identifier&fl[]=title&fl[]=date&fl[]=collection&rows=25&output=json";
    return fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
      return (d.response && d.response.docs || []).map(function (x) {
        var coll = [].concat(x.collection || []);
        return { source: "ia", id: x.identifier, title: [].concat(x.title || x.identifier)[0],
          meta: "Internet Archive" + (x.date ? " · " + String(x.date).slice(0, 4) : ""),
          manual: coll.indexOf("manuals") >= 0 || /manual|owner|instruction|operat|guide/i.test(x.title || ""),
          page: "https://archive.org/details/" + encodeURIComponent(x.identifier) };
      }).sort(function (a, b) { return (b.manual ? 1 : 0) - (a.manual ? 1 : 0); });
    });
  }
  function searchCommons(q) {
    var u = "https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search" +
      "&gsrnamespace=6&gsrlimit=15&gsrsearch=" + encodeURIComponent(q + " filemime:application/pdf") +
      "&prop=imageinfo&iiprop=url|size|mime";
    return fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
      var pages = d.query && d.query.pages ? Object.keys(d.query.pages).map(function (k) { return d.query.pages[k]; }) : [];
      return pages.sort(function (a, b) { return (a.index || 0) - (b.index || 0); }).map(function (p) {
        var ii = (p.imageinfo || [])[0] || {};
        return { source: "commons", title: p.title.replace(/^File:/, "").replace(/\.pdf$/i, ""),
          meta: "Wikimedia Commons" + (ii.size ? " · " + mb(ii.size) : ""), url: ii.url, size: ii.size,
          manual: /manual|owner|instruction|operat|guide/i.test(p.title), page: ii.descriptionurl || "" };
      }).filter(function (x) { return x.url; });
    });
  }

  var results = [];
  function renderResults() {
    $("man-results").innerHTML = results.map(function (r, i) {
      return '<li class="man-row"><div class="man-row-main"><strong>' + esc(r.title) + "</strong>" +
        (r.manual ? ' <span class="tag tag-accent">MANUAL</span>' : "") +
        '<span class="dim block mono small">' + esc(r.meta.toUpperCase()) + "</span>" +
        (r.page ? '<a class="small" href="' + esc(r.page) + '" target="_blank" rel="noopener">View at source</a>' : "") +
        '<span class="mono small block" id="man-msg-' + i + '"></span></div>' +
        '<button type="button" class="btn small" data-save="' + i + '"><svg class="ico" aria-hidden="true"><use href="' + iconHref("download") + '"/></svg>Save offline</button></li>';
    }).join("");
  }
  function iconHref(n) { return (document.body.dataset.root || "./") + "icons/sprite.svg#i-" + n; }

  function webLink(q) {
    var u = "https://duckduckgo.com/?q=" + encodeURIComponent(q + " owner's manual pdf");
    $("man-web").hidden = false;
    $("man-web").innerHTML = 'Not the right one? <a href="' + esc(u) + '" target="_blank" rel="noopener">Search the web for the &ldquo;' +
      esc(q) + '&rdquo; manual</a>, download the PDF, then import it below.';
  }

  $("man-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var q = $("man-q").value.trim();
    if (!q) return;
    webLink(q);
    if (!navigator.onLine) { $("man-status").textContent = "OFFLINE. CONNECT TO SEARCH FOR NEW MANUALS."; return; }
    $("man-status").textContent = "SEARCHING…";
    $("man-results").innerHTML = "";
    Promise.all([searchIA(q).catch(function () { return null; }), searchCommons(q).catch(function () { return null; })]).then(function (r) {
      results = (r[0] || []).concat(r[1] || []);
      results.sort(function (a, b) { return (b.manual ? 1 : 0) - (a.manual ? 1 : 0); });
      var failed = (r[0] ? 0 : 1) + (r[1] ? 0 : 1);
      $("man-status").textContent = results.length ? results.length + " RESULT" + (results.length === 1 ? "" : "S") +
        (failed ? " · ONE LIBRARY DID NOT ANSWER" : "") :
        (failed === 2 ? "THE LIBRARIES DID NOT ANSWER. TRY AGAIN, OR USE THE WEB SEARCH LINK." : "NO MANUALS FOUND. TRY JUST THE MODEL NUMBER, OR USE THE WEB SEARCH LINK.");
      renderResults();
    });
  });

  // ---------------------------------------------------------------- download
  function iaFileUrl(id, name) {
    return "https://archive.org/download/" + encodeURIComponent(id) + "/" + name.split("/").map(encodeURIComponent).join("/");
  }
  // With `want`, use that exact PDF (items such as MManuals hold thousands of files).
  function pickIA(id, want) {
    return fetch("https://archive.org/metadata/" + encodeURIComponent(id)).then(function (r) { return r.json(); }).then(function (d) {
      var files = (d.files || []).filter(function (f) { return f.private !== "true" && f.private !== true; });
      if (want) {
        var base = want.replace(/\.pdf$/i, "");
        return { pdf: files.filter(function (f) { return f.name === want; })[0],
          txt: files.filter(function (f) { return f.name === base + "_djvu.txt"; })[0] };
      }
      var pdfs = files.filter(function (f) { return /\.pdf$/i.test(f.name); });
      pdfs.sort(function (a, b) {
        var ao = a.source === "original" ? 1 : 0, bo = b.source === "original" ? 1 : 0;
        return bo - ao || (+b.size || 0) - (+a.size || 0);
      });
      var txt = files.filter(function (f) { return /_djvu\.txt$/i.test(f.name); })[0];
      return { pdf: pdfs[0], txt: txt };
    });
  }
  function getBlob(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.blob(); });
  }

  function save(r, msg, btn) {
    var record = { id: uid(), title: r.title, source: r.source === "ia" ? "Internet Archive" : "Wikimedia Commons",
      page: r.page, added: new Date().toISOString() };
    if (r.core) record.core = r.core;
    msg("CHECKING FILES…");
    var plan = r.source === "ia" ? pickIA(r.id, r.file).then(function (p) {
      if (!p.pdf && !p.txt) throw new Error("nofile");
      return { pdf: p.pdf && iaFileUrl(r.id, p.pdf.name), size: p.pdf ? +p.pdf.size : 0, txt: p.txt && iaFileUrl(r.id, p.txt.name) };
    }) : Promise.resolve({ pdf: r.url, size: r.size || 0 });

    return plan.then(function (p) {
      if (p.size > BIG && !confirm("This manual is " + mb(p.size) + ". Save it on this device anyway?")) throw new Error("cancel");
      msg("DOWNLOADING" + (p.size ? " " + mb(p.size) : "") + "…");
      var gets = [
        p.pdf ? getBlob(p.pdf).catch(function () { return null; }) : Promise.resolve(null),
        p.txt ? getBlob(p.txt).then(function (b) { return b.text(); }).catch(function () { return ""; }) : Promise.resolve("")
      ];
      return Promise.all(gets);
    }).then(function (g) {
      if (!g[0] && !g[1]) throw new Error("blocked");
      if (g[0]) { record.blob = g[0]; record.type = "application/pdf"; record.bytes = g[0].size; }
      else { record.type = "text/plain"; record.bytes = g[1].length; }
      record.text = (g[1] || "").slice(0, 3000000);
      return put(record);
    }).then(function () {
      persist();
      msg(record.blob ? "SAVED OFFLINE." : "SAVED THE TEXT VERSION (THE PDF COULD NOT BE DOWNLOADED).", "green");
      btn.disabled = true;
      return load();
    }).catch(function (e) {
      var m = e && e.message;
      if (m === "cancel") return msg("");
      msg(m === "nofile" ? "NO DOWNLOADABLE FILE IN THIS ITEM. OPEN IT AT THE SOURCE." :
        m === "blocked" || m === "Failed to fetch" ? "THE LIBRARY BLOCKED THE DOWNLOAD. OPEN IT AT THE SOURCE, SAVE THE PDF, THEN IMPORT IT BELOW." :
        e && e.name === "QuotaExceededError" ? "NOT ENOUGH SPACE ON THIS DEVICE. DELETE A MANUAL AND TRY AGAIN." :
        "DOWNLOAD FAILED. TRY AGAIN, OR OPEN IT AT THE SOURCE.", "red");
    });
  }

  $("man-results").addEventListener("click", function (e) {
    var b = e.target.closest("[data-save]");
    if (!b) return;
    var i = +b.dataset.save, el = $("man-msg-" + i);
    b.disabled = true;
    save(results[i], function (t, cls) { el.textContent = t; el.className = "mono small block " + (cls || ""); }, b)
      .then(function () { if (!el.classList.contains("green")) b.disabled = false; });
  });

  // ---------------------------------------------------------------- core library
  // Curated public domain manuals listed on the page (content/library.yml).
  function coreKey(b) { return b.dataset.ia + "/" + (b.dataset.file || ""); }
  function markCore() {
    var have = {};
    saved.forEach(function (m) { if (m.core) have[m.core] = true; });
    Array.prototype.forEach.call(document.querySelectorAll("[data-core]"), function (b) {
      if (b.dataset.busy) return;
      var on = !!have[coreKey(b)];
      b.disabled = on;
      b.lastChild.textContent = on ? "Saved" : "Save offline";
    });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-core]");
    if (!b) return;
    var el = b.parentNode.querySelector("[data-core-msg]");
    var msg = function (t, cls) { el.textContent = t; el.className = "mono small block " + (cls || ""); };
    if (!navigator.onLine) return msg("OFFLINE. CONNECT TO SAVE THIS MANUAL.", "red");
    b.disabled = true;
    b.dataset.busy = "1";
    save({ source: "ia", id: b.dataset.ia, file: b.dataset.file || "", title: b.dataset.title, core: coreKey(b),
      page: "https://archive.org/details/" + encodeURIComponent(b.dataset.ia) }, msg, b)
      .then(function () { delete b.dataset.busy; markCore(); });
  });

  // ---------------------------------------------------------------- import
  $("man-file").addEventListener("change", function () {
    var files = Array.prototype.slice.call(this.files || []), input = this;
    if (!files.length) return;
    $("man-import-msg").textContent = "IMPORTING…";
    Promise.all(files.map(function (f) {
      var isPdf = /pdf/i.test(f.type) || /\.pdf$/i.test(f.name);
      var rec = { id: uid(), title: f.name.replace(/\.(pdf|txt)$/i, "").replace(/[_]+/g, " "), source: "Imported file",
        added: new Date().toISOString(), bytes: f.size };
      if (isPdf) { rec.blob = f.slice(0, f.size, "application/pdf"); rec.type = "application/pdf"; rec.text = ""; return put(rec); }
      return f.text().then(function (t) { rec.type = "text/plain"; rec.text = t.slice(0, 3000000); return put(rec); });
    })).then(function () {
      persist();
      $("man-import-msg").textContent = files.length + " FILE" + (files.length === 1 ? "" : "S") + " SAVED OFFLINE.";
      $("man-import-msg").className = "mono small green";
      input.value = "";
      load();
    }).catch(function (e) {
      $("man-import-msg").textContent = e && e.name === "QuotaExceededError" ? "NOT ENOUGH SPACE ON THIS DEVICE." : "IMPORT FAILED.";
      $("man-import-msg").className = "mono small red";
    });
  });

  // ---------------------------------------------------------------- saved list
  function snippet(text, ws) {
    if (!text || !ws.length) return "";
    var low = text.toLowerCase(), at = low.indexOf(ws[0]);
    if (at < 0) return "";
    var s = text.slice(Math.max(0, at - 60), at + 120).replace(/\s+/g, " ");
    var out = esc(s);
    ws.forEach(function (w) { out = out.replace(new RegExp("(" + reEsc(esc(w)) + ")", "ig"), "<mark>$1</mark>"); });
    return "…" + out + "…";
  }
  function renderSaved() {
    var ws = words($("man-filter").value);
    var list = saved.filter(function (m) {
      var hay = (m.title + " " + (m.text || "")).toLowerCase();
      return ws.every(function (w) { return hay.indexOf(w) >= 0; });
    });
    var total = saved.reduce(function (n, m) { return n + (m.bytes || 0); }, 0);
    $("man-saved-status").textContent = saved.length ? (ws.length ? list.length + " OF " : "") + saved.length +
      " MANUAL" + (saved.length === 1 ? "" : "S") + " · " + mb(total) : "NONE YET. SEARCH ABOVE OR IMPORT A FILE.";
    $("man-saved").innerHTML = list.map(function (m) {
      var snip = snippet(m.text, ws);
      return '<li class="man-row"><div class="man-row-main"><a href="#" data-open="' + esc(m.id) + '"><strong>' + esc(m.title) + "</strong>" +
        '<span class="dim block mono small">' + esc((m.source + " · " + (m.type === "application/pdf" ? "PDF" : "TEXT") + " · " + mb(m.bytes)).toUpperCase()) + "</span>" +
        (snip ? '<span class="block small">' + snip + "</span>" : "") + "</a></div>" +
        '<button type="button" class="btn-ghost btn small" data-del="' + esc(m.id) + '" aria-label="Delete ' + esc(m.title) + '"><svg class="ico" aria-hidden="true"><use href="' + iconHref("close") + '"/></svg></button></li>';
    }).join("") || (saved.length ? '<li class="dim">No saved manual matches.</li>' : "");
  }
  function load() {
    return all().then(function (list) {
      saved = (list || []).sort(function (a, b) { return a.title.localeCompare(b.title); });
      renderSaved();
      markCore();
    }).catch(function () { $("man-saved-status").textContent = "THIS BROWSER CANNOT SAVE MANUALS (PRIVATE MODE?)."; });
  }
  $("man-filter").addEventListener("input", renderSaved);

  $("man-saved").addEventListener("click", function (e) {
    var o = e.target.closest("[data-open]"), d = e.target.closest("[data-del]");
    if (o) { e.preventDefault(); show(o.dataset.open); }
    if (d) {
      var m = saved.filter(function (x) { return x.id === d.dataset.del; })[0];
      if (m && confirm("Delete “" + m.title + "” from this device?")) {
        del(m.id).then(function () { if ($("man-viewer").dataset.id === m.id) closeViewer(); load(); });
      }
    }
  });

  // ---------------------------------------------------------------- viewer
  function closeViewer() {
    $("man-viewer").hidden = true;
    $("man-view-body").innerHTML = "";
    if (viewUrl) { URL.revokeObjectURL(viewUrl); viewUrl = null; }
  }
  function show(id) {
    var m = saved.filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    closeViewer();
    var v = $("man-viewer"), body = $("man-view-body"), ws = words($("man-filter").value);
    v.dataset.id = id;
    $("man-view-title").textContent = m.title;
    var file = m.blob || new Blob([m.text || ""], { type: "text/plain" });
    viewUrl = URL.createObjectURL(file);
    var name = m.title.replace(/[^\w\- ]+/g, "").trim() + (m.blob ? ".pdf" : ".txt");
    $("man-view-actions").innerHTML = '<a href="' + viewUrl + '" target="_blank" rel="noopener">Open full screen</a> · ' +
      '<a href="' + viewUrl + '" download="' + esc(name) + '">Save a copy</a>' +
      (m.text ? ' · <a href="#" id="man-print">Print text</a>' : "") +
      (m.page ? ' · <a href="' + esc(m.page) + '" target="_blank" rel="noopener">Source</a>' : "") +
      (m.blob ? '<span class="dim block">To print the PDF, open it full screen and use the share or print menu.</span>' : "");
    if (m.blob) {
      body.innerHTML = '<iframe class="man-frame" title="' + esc(m.title) + '" src="' + viewUrl + '"></iframe>' +
        (m.text ? '<details class="small"><summary>Searchable text</summary><pre class="man-text" id="man-text"></pre></details>' : "");
    } else {
      body.innerHTML = '<pre class="man-text" id="man-text"></pre>';
    }
    var pre = $("man-text");
    if (pre) {
      var html = esc(m.text);
      ws.forEach(function (w) { html = html.replace(new RegExp("(" + reEsc(esc(w)) + ")", "ig"), "<mark>$1</mark>"); });
      pre.innerHTML = html;
      if (ws.length && pre.querySelector("mark")) {
        if (pre.parentNode.tagName === "DETAILS") pre.parentNode.open = true;
        setTimeout(function () { pre.querySelector("mark").scrollIntoView({ block: "center" }); }, 50);
      }
    }
    var pr = $("man-print");
    if (pr) pr.addEventListener("click", function (e) {
      e.preventDefault();
      var w = window.open("", "_blank");
      if (!w) return;
      w.document.write("<!doctype html><title>" + esc(m.title) + "</title><pre style=\"white-space:pre-wrap;font:12px/1.4 monospace\">" + esc(m.text) + "</pre>");
      w.document.close(); w.focus(); w.print();
    });
    v.hidden = false;
    if (!ws.length || !pre) v.scrollIntoView({ block: "start" });
  }
  $("man-view-close").addEventListener("click", closeViewer);

  // Prefill from ?q= (for example from the main search page).
  var q0 = new URLSearchParams(location.search).get("q");
  if (q0) $("man-filter").value = q0;
  load();
})();
