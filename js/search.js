/* Offline full-text search with MiniSearch over search-index.json. */
(function () {
  "use strict";
  var root = document.body.dataset.root || "./";
  var input = document.getElementById("q");
  var areaSel = document.getElementById("area-filter");
  var status = document.getElementById("search-status");
  var list = document.getElementById("results");
  var ms = null;

  var params = new URLSearchParams(location.search);
  if (params.get("q")) input.value = params.get("q");
  if (params.get("area")) areaSel.value = params.get("area");

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function highlight(text, terms) {
    var out = esc(text);
    terms.forEach(function (t) {
      if (t.length < 2) return;
      out = out.replace(new RegExp("(" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "ig"), "<mark>$1</mark>");
    });
    return out;
  }

  function run() {
    if (!ms) return;
    var q = input.value.trim();
    var area = areaSel.value;
    var url = new URL(location.href);
    q ? url.searchParams.set("q", q) : url.searchParams.delete("q");
    area ? url.searchParams.set("area", area) : url.searchParams.delete("area");
    history.replaceState(null, "", url);
    var ml = document.getElementById("manuals-link");
    if (ml) ml.href = root + "manuals/" + (q ? "?q=" + encodeURIComponent(q) : "");
    if (!q) { list.innerHTML = ""; status.textContent = "TYPE TO SEARCH " + ms.documentCount + " ENTRIES"; return; }
    var hits = ms.search(q, { filter: area ? function (r) { return r.area === area; } : undefined });
    status.textContent = hits.length + " RESULT" + (hits.length === 1 ? "" : "S");
    list.innerHTML = hits.slice(0, 50).map(function (h) {
      var badge = h.type === "term" ? '<span class="tag tag-amber">TERM</span>' :
        h.type === "course" ? '<span class="tag tag-amber">COURSE</span>' :
        (h.state !== "general" ? '<span class="tag">' + esc(h.state.toUpperCase()) + "</span>" : "");
      return '<li><a href="' + root + esc(h.url) + '"><strong>' + highlight(h.title, h.terms) + "</strong> " + badge +
        '<span class="dim block mono small">' + esc(h.areaName.toUpperCase()) + "</span>" +
        '<span class="block">' + highlight(h.summary, h.terms) + "</span></a></li>";
    }).join("") || '<li class="dim">Nothing found. Try a shorter word.</li>';
  }

  fetch(root + "search-index.json").then(function (r) { return r.json(); }).then(function (data) {
    ms = new MiniSearch({
      fields: ["title", "tags", "summary", "headings", "text"],
      storeFields: ["title", "url", "area", "areaName", "state", "summary", "type"],
      searchOptions: { boost: { title: 3, tags: 2, summary: 2, headings: 1.5 }, prefix: true, fuzzy: 0.2, combineWith: "AND" }
    });
    ms.addAll(data.docs);
    run();
  }).catch(function () {
    status.textContent = "SEARCH INDEX NOT AVAILABLE. OPEN ONCE WHILE ONLINE.";
  });

  var timer;
  input.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(run, 120); });
  areaSel.addEventListener("change", run);
  document.getElementById("search-form").addEventListener("submit", function (e) { e.preventDefault(); run(); });
})();
