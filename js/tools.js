/* Personal tools: readiness checklist, household profile, go-bag, pantry, family plan, fuel and range, encrypted backup.
   All data stays on this device (IndexedDB via IRStore). */
(function () {
  "use strict";
  var S = window.IRStore;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function today() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }
  function expClass(exp) {
    if (!exp) return "";
    var d = new Date(exp + "T00:00:00"), t = today();
    if (d < t) return "exp-past";
    if (d - t <= 30 * 86400000) return "exp-soon";
    return "";
  }
  function fmtDate(exp) {
    if (!exp) return "";
    return new Date(exp + "T00:00:00").toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  // ---------------------------------------------------------------- tabs
  var TABS = ["ready", "household", "gobag", "pantry", "plan", "fuel", "backup"];
  function showTab() {
    var t = (location.hash || "#ready").slice(1);
    if (TABS.indexOf(t) < 0) t = "ready";
    TABS.forEach(function (n) {
      $("tab-" + n).hidden = n !== t;
      var a = document.querySelector('[data-tab="' + n + '"]');
      a.setAttribute("aria-selected", n === t ? "true" : "false");
    });
  }
  window.addEventListener("hashchange", showTab);
  showTab();

  // ---------------------------------------------------------------- expiry strip
  function refreshExpiry() {
    S.expiring(30).then(function (list) {
      var el = $("exp-strip");
      if (!list.length) { el.hidden = true; return; }
      var past = list.filter(function (x) { return x.expired; }).length;
      el.hidden = false;
      el.innerHTML = '<strong class="mono ' + (past ? "red" : "amber") + '">' +
        (past ? past + " EXPIRED" + (list.length > past ? " · " : "") : "") +
        (list.length > past ? (list.length - past) + " EXPIRING WITHIN 30 DAYS" : "") + "</strong><ul class=\"small\">" +
        list.slice(0, 6).map(function (x) {
          return "<li>" + esc(x.name) + ' <span class="dim">(' + x.where + ", " + fmtDate(x.exp) + ")</span></li>";
        }).join("") + (list.length > 6 ? "<li class=\"dim\">and " + (list.length - 6) + " more</li>" : "") + "</ul>";
    });
  }

  // ---------------------------------------------------------------- readiness checklist
  var ready = { checked: {} };
  var boxes = document.querySelectorAll("input[data-ready]");
  function score() {
    var n = 0, done = 0;
    boxes.forEach(function (b) {
      if (b.closest("li").hidden) return;   // items for things this household does not have
      n++;
      if (b.checked) done++;
    });
    var pct = n ? Math.round(done / n * 100) : 0;
    $("score-pct").textContent = pct;
    $("score-bar").style.width = pct + "%";
    $("score-count").textContent = done + " OF " + n + " DONE";
    var label = pct >= 90 ? ["READY", "green"] : pct >= 65 ? ["WELL PREPARED", "green"] : pct >= 35 ? ["GETTING THERE", "amber"] : pct > 0 ? ["JUST STARTED", "amber"] : ["NOT STARTED", "red"];
    $("score-label").textContent = label[0];
    $("score-label").className = "mono score-label " + label[1];
  }
  S.get("readiness").then(function (v) {
    ready = v || { checked: {} };
    boxes.forEach(function (b) {
      b.checked = !!ready.checked[b.dataset.ready];
      b.addEventListener("change", function () {
        ready.checked[b.dataset.ready] = b.checked;
        ready.updated = new Date().toISOString();
        S.set("readiness", ready);
        score();
      });
    });
    hhReady.then(applyHousehold, applyHousehold);
  });

  // ---------------------------------------------------------------- household profile
  var H = window.IRHousehold, hh = {}, hhForm = $("hh-form");
  var HH_ICON = { hens: "ag", garden: "food", rain: "water", gas: "food", electric: "food", city: "community",
    rural: "navigation", well: "water", generator: "power", solar: "power" };
  /* Show checklist items that fit this household, hide the rest, and re-score. */
  function applyHousehold() {
    var t = H.tags(hh);
    document.querySelectorAll("li[data-when]").forEach(function (li) { li.hidden = !t[li.dataset.when]; });
    document.querySelectorAll("[data-ready-group]").forEach(function (g) {
      g.hidden = !g.querySelector("li:not([hidden])");
    });
    $("hh-hint").hidden = H.isSet(hh);
    score();
  }
  function renderHousehold() {
    var st = H.stats(hh), rows = [];
    if (st.feedPerDay) {
      rows.push(["FEED PER DAY", st.feedPerDay + " LB"]);
      rows.push(["FEED PER MONTH", Math.round(st.feedPerDay * 30) + " LB"]);
      if (st.feedDays != null) rows.push(["FEED LASTS", st.feedDays + " DAY" + (st.feedDays === 1 ? "" : "S"), st.feedDays >= 30 ? "green" : st.feedDays >= 14 ? "amber" : "red"]);
      rows.push(["FLOCK WATER", (Math.round(st.waterPerDay * 10) / 10) + " GAL/DAY"]);
      rows.push(["EGGS IN SEASON", "~" + st.eggsPerWeek + "/WEEK"]);
    }
    if (st.rainGal) rows.push(["RAIN STORAGE", st.rainGal + " GAL"]);
    if (st.perInch) rows.push(["PER INCH OF RAIN", st.perInch + " GAL"]);
    $("hh-stats").innerHTML = rows.map(function (r) {
      return "<div><dt>" + r[0] + '</dt><dd class="' + (r[2] || "") + '">' + r[1] + "</dd></div>";
    }).join("");
    var g = H.guides(hh), root = document.body.dataset.root || "./";
    $("hh-guides").innerHTML = g.length ? '<h2 class="section-title">Guides for your household</h2><ul class="grid">' + g.map(function (x) {
      return '<li><a class="card" href="' + root + esc(x.url) + '"><span class="card-icon" aria-hidden="true"><svg class="ico"><use href="' + root + "icons/sprite.svg#i-" + (HH_ICON[x.when] || "home") + '"/></svg></span>' +
        '<span class="card-title">' + esc(x.title) + '<span class="dim block small">' + esc(x.summary) + "</span></span>" +
        '<svg class="ico chev" aria-hidden="true"><use href="' + root + 'icons/sprite.svg#i-chev"/></svg></a></li>';
    }).join("") + "</ul>" : "";
  }
  function saveHousehold() {
    Array.prototype.forEach.call(hhForm.elements, function (el) {
      if (!el.name) return;
      hh[el.name] = el.type === "checkbox" ? el.checked : el.value;
    });
    renderHousehold();
    applyHousehold();
    if (pantry) pantry.reload();
    H.set(hh).then(function () { $("hh-saved").textContent = "SAVED ON THIS DEVICE " + new Date().toLocaleTimeString(); });
  }
  hhForm.addEventListener("change", saveHousehold);
  hhForm.addEventListener("input", function (e) { if (e.target.type === "number") saveHousehold(); });
  hhForm.addEventListener("submit", function (e) { e.preventDefault(); });
  var hhReady = H.get().then(function (v) {
    hh = v || {};
    Array.prototype.forEach.call(hhForm.elements, function (el) {
      if (!el.name || hh[el.name] == null) return;
      if (el.type === "checkbox") el.checked = !!hh[el.name]; else el.value = hh[el.name];
    });
    renderHousehold();
  });

  // ---------------------------------------------------------------- inventory lists (go-bag and pantry)
  var STARTER = [
    "Water, 1 gallon per person per day for 3 days", "Food that needs no cooking, 3 days", "NOAA weather radio with batteries",
    "Flashlight or headlamp", "Extra batteries", "First-aid kit", "Whistle", "Dust masks", "Prescription medicines (7 days)",
    "Glasses or contacts", "Copies of IDs and insurance cards", "Cash in small bills", "Phone charger and power bank",
    "Change of clothes and sturdy shoes", "Hat, gloves and hand warmers (winter)", "Rain poncho", "Emergency blanket",
    "Multi-tool or wrench to turn off utilities", "Manual can opener", "Wet wipes, garbage bags and twist ties",
    "Hand sanitizer and soap", "Paper map of Iowa and a compass", "Notepad and pencil", "Family plan printout",
    "Matches in a waterproof container", "Pet food, leash and water bowl"
  ];

  function inventory(key, cfg) {
    var data = { items: [] };
    function save() { return S.set(key, data).then(refreshExpiry); }
    function render() {
      var items = data.items.slice();
      if (cfg.sortByExp) items.sort(function (a, b) { return (a.exp || "9999") < (b.exp || "9999") ? -1 : 1; });
      $(cfg.list).innerHTML = items.length ? items.map(function (it) {
        var cls = expClass(it.exp);
        return '<li class="' + cls + '" data-id="' + it.id + '">' +
          (cfg.packable ? '<label class="inv-check"><input type="checkbox" data-act="pack"' + (it.packed ? " checked" : "") + '><span class="sr">Packed</span></label>' : "") +
          '<span class="inv-main"><strong>' + esc(it.name) + "</strong>" +
          '<span class="inv-meta mono small">' +
          (it.qty ? esc(it.qty) + (it.unit ? " " + esc(it.unit) : "") : "") +
          (it.who ? " · " + esc(it.who) : "") +
          (it.exp ? ' · <span class="exp">' + (cls === "exp-past" ? "EXPIRED " : "USE BY ") + fmtDate(it.exp) + "</span>" : "") +
          "</span></span>" +
          '<button type="button" class="icon-btn" data-act="edit" aria-label="Edit ' + esc(it.name) + '">Edit</button>' +
          '<button type="button" class="icon-btn" data-act="del" aria-label="Delete ' + esc(it.name) + '"><svg class="ico" aria-hidden="true"><use href="' + (document.body.dataset.root || "./") + 'icons/sprite.svg#i-close"/></svg></button></li>';
      }).join("") : '<li class="dim">Nothing here yet.</li>';
      if (cfg.after) cfg.after(data);
    }
    $(cfg.list).addEventListener("click", function (e) {
      var btn = e.target.closest("[data-act]");
      if (!btn) return;
      var li = btn.closest("li[data-id]"), id = li && li.dataset.id;
      var it = data.items.filter(function (x) { return x.id === id; })[0];
      if (!it) return;
      if (btn.dataset.act === "del") {
        if (!confirm("Delete \"" + it.name + "\"?")) return;
        data.items = data.items.filter(function (x) { return x.id !== id; });
        save().then(render);
      } else if (btn.dataset.act === "edit") {
        var name = prompt("Item", it.name); if (name === null) return;
        var qty = prompt("Quantity", it.qty || ""); if (qty === null) return;
        var exp = prompt("Expiry or use-by date (YYYY-MM-DD, blank for none)", it.exp || ""); if (exp === null) return;
        if (exp && !/^\d{4}-\d{2}-\d{2}$/.test(exp)) { alert("Use the format YYYY-MM-DD, for example 2027-06-30."); return; }
        it.name = name.trim() || it.name; it.qty = qty.trim(); it.exp = exp.trim();
        save().then(render);
      }
    });
    $(cfg.list).addEventListener("change", function (e) {
      if (e.target.dataset.act !== "pack") return;
      var id = e.target.closest("li[data-id]").dataset.id;
      data.items.forEach(function (x) { if (x.id === id) x.packed = e.target.checked; });
      save().then(render);
    });
    $(cfg.form).addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target, it = { id: uid() };
      Array.prototype.forEach.call(f.elements, function (el) { if (el.name) it[el.name] = el.value.trim(); });
      if (!it.name) return;
      if (!it.code) delete it.code;
      data.items.push(it);
      if (cfg.onAdd) cfg.onAdd(it);
      f.reset();
      f.querySelectorAll("input[type=hidden]").forEach(function (el) { el.value = ""; });
      f.querySelector("input:not([type=hidden])").focus();
      save().then(render);
    });
    S.get(key).then(function (v) { if (v) data = v; if (!data.items) data.items = []; render(); });
    return {
      addMany: function (names) {
        var have = {};
        data.items.forEach(function (x) { have[x.name.toLowerCase()] = 1; });
        names.forEach(function (n) { if (!have[n.toLowerCase()]) data.items.push({ id: uid(), name: n, qty: "", who: "", exp: "", packed: false }); });
        save().then(render);
      },
      data: function () { return data; },
      reload: function () { S.get(key).then(function (v) { data = v || { items: [] }; render(); }); }
    };
  }

  var gobag = inventory("gobag", {
    list: "gobag-list", form: "gobag-form", packable: true,
    after: function (d) {
      var packed = d.items.filter(function (x) { return x.packed; }).length;
      $("gobag-count").textContent = d.items.length ? packed + " OF " + d.items.length + " PACKED" : "";
    }
  });
  $("gobag-starter").addEventListener("click", function () { gobag.addMany(STARTER); });

  var pantry = inventory("pantry", {
    list: "pantry-list", form: "pantry-form", sortByExp: true,
    onAdd: function (it) {
      // Learn the name the person settled on, so the next scan of this code fills it in, even offline.
      if (it.code && window.IRBarcode) IRBarcode.remember(it.code, it.name, it.unit);
      scanMsg("");
    },
    after: function (d) {
      var people = d.people || 1;
      $("people").value = people;
      var gal = d.items.filter(function (x) { return x.unit === "gal"; }).reduce(function (s, x) { return s + (parseFloat(x.qty) || 0); }, 0);
      var need = people * 14;
      var days = Math.floor(gal / people);
      $("pantry-stats").innerHTML =
        '<div><dt>WATER STORED</dt><dd class="' + (gal >= need ? "green" : "amber") + '">' + gal + " GAL</dd></div>" +
        "<div><dt>2-WEEK GOAL</dt><dd>" + need + " GAL</dd></div>" +
        '<div><dt>WATER LASTS</dt><dd class="' + (days >= 14 ? "green" : "amber") + '">' + days + " DAY" + (days === 1 ? "" : "S") + "</dd></div>" +
        "<div><dt>ITEMS</dt><dd>" + d.items.length + "</dd></div>" +
        (H.stats(hh).rainGal ? "<div><dt>RAIN, NOT FOR DRINKING UNTREATED</dt><dd>" + H.stats(hh).rainGal + " GAL</dd></div>" : "");
    }
  });
  hhReady.then(pantry.reload);
  $("people").addEventListener("change", function () {
    var d = pantry.data();
    d.people = Math.max(1, Math.min(30, parseInt($("people").value, 10) || 1));
    S.set("pantry", d).then(pantry.reload);
  });

  // ---------------------------------------------------------------- barcode scanning (pantry)
  function scanMsg(t, cls) {
    var el = $("pantry-scan-msg");
    el.hidden = !t;
    el.textContent = t;
    el.className = "mono small " + (cls || "");
  }
  function addOneMore(it) {
    var n = parseFloat(it.qty);
    var next = isFinite(n) ? String(Math.round((n + 1) * 100) / 100) : "2";
    if (!confirm("You already have " + it.name + (it.qty ? " (" + it.qty + (it.unit ? " " + it.unit : "") + ")" : "") +
      ". Add one more?\n\nChoose Cancel to add it as a separate item with its own use-by date.")) return false;
    it.qty = next;
    S.set("pantry", pantry.data()).then(function () { pantry.reload(); refreshExpiry(); });
    scanMsg("ADDED ONE MORE: " + it.name.toUpperCase() + ", NOW " + next + (it.unit ? " " + it.unit.toUpperCase() : ""), "green");
    return true;
  }
  function onScan(code) {
    if (!code) return;
    var B = window.IRBarcode, f = $("pantry-form");
    var same = pantry.data().items.filter(function (x) { return x.code && B.normalize(x.code) === code; })[0];
    if (same && addOneMore(same)) return;
    f.elements.code.value = code;
    scanMsg("LOOKING UP " + code + "…");
    B.lookup(code).then(function (hit) {
      if (f.elements.code.value !== code) return; // another scan or an add happened meanwhile
      if (hit) {
        f.elements.name.value = hit.name;
        if (hit.unit) f.elements.unit.value = hit.unit;
        scanMsg("FOUND (" + hit.source.toUpperCase() + "). CHECK THE NAME, ADD QUANTITY AND USE-BY, THEN ADD.", "green");
      } else {
        if (same) f.elements.name.value = same.name;
        scanMsg((navigator.onLine ? "NOT IN THE FREE PRODUCT DATABASE. " : "OFFLINE, SO NO NAME LOOKUP. ") +
          "TYPE A NAME AND HANDCRANK WILL REMEMBER IT FOR THIS BARCODE.", "amber");
      }
      (hit || same ? f.elements.qty : f.elements.name).focus();
    });
  }
  if (window.IRBarcode) {
    $("pantry-scan").addEventListener("click", function () { IRBarcode.scan(onScan); });
    var warmScan = function () { if (location.hash === "#pantry") IRBarcode.warm(); };
    window.addEventListener("hashchange", warmScan);
    warmScan();
  } else {
    $("pantry-scan").hidden = true;
  }

  // ---------------------------------------------------------------- fuel and range
  var fuelForm = $("fuel-form"), fuel = {};
  function num(v, d) { var n = parseFloat(v); return isFinite(n) && n >= 0 ? n : d; }
  function f1(n) { return (Math.round(n * 10) / 10).toLocaleString(); }
  function f0(n) { return Math.round(n).toLocaleString(); }
  function renderFuel() {
    var mpg = num(fuel.mpg, 0) * num(fuel.cond, 1), tank = num(fuel.tank, 0);
    var inTank = tank * num(fuel.level, 0.5), cans = num(fuel.cans, 0), gal = inTank + cans;
    var trip = num(fuel.trip, 0), reserve = num(fuel.reserve, 50);
    var idleGal = num(fuel.idleMin, 10) / 60 * num(fuel.idleGph, 0.3) * 24;
    if (!mpg || !tank) {
      $("fuel-stats").innerHTML = "";
      $("fuel-verdict").textContent = "Enter your miles per gallon and tank size to see your range.";
      return;
    }
    var range = gal * mpg, need = trip ? (trip + reserve) / mpg : 0;
    $("fuel-stats").innerHTML =
      "<div><dt>FUEL ON HAND</dt><dd>" + f1(gal) + " GAL</dd></div>" +
      "<div><dt>RANGE, TANK ONLY</dt><dd>" + f0(inTank * mpg) + " MI</dd></div>" +
      '<div><dt>RANGE WITH CANS</dt><dd class="green">' + f0(range) + " MI</dd></div>" +
      "<div><dt>HEAT IN CAR</dt><dd>" + (idleGal ? f1(gal / idleGal) + " DAYS" : "n/a") + "</dd></div>" +
      (trip ? "<div><dt>TRIP NEEDS</dt><dd>" + f1(need) + " GAL</dd></div>" +
        '<div><dt>' + (gal >= need ? "LEFT OVER" : "SHORT BY") + '</dt><dd class="' + (gal >= need ? "green" : "red") + '">' + f1(Math.abs(gal - need)) + " GAL</dd></div>" : "");
    var v = "";
    if (trip) {
      if (gal >= need) v = "You can make the " + f0(trip) + "-mile trip and arrive with about " + f0(range - trip) + " miles of range left.";
      else if (range >= trip) v = "You can reach the destination, but with less than your " + f0(reserve) + "-mile reserve. Fuel gauges get unreliable near empty, so plan a stop or bring more fuel.";
      else v = "Not enough fuel. You would run dry about " + f0(trip - range) + " miles short. You need " + f1(need - gal) + " more gallons, or a closer destination.";
    }
    v += (v ? " " : "") + "Running the engine " + f0(num(fuel.idleMin, 10)) + " minutes an hour for heat uses about " + f1(idleGal) + " gallons a day.";
    $("fuel-verdict").textContent = v;
  }
  function saveFuel() {
    Array.prototype.forEach.call(fuelForm.elements, function (el) { if (el.name) fuel[el.name] = el.value; });
    renderFuel();
    S.set("fuel", fuel);
  }
  fuelForm.addEventListener("input", saveFuel);
  fuelForm.addEventListener("change", saveFuel);
  fuelForm.addEventListener("submit", function (e) { e.preventDefault(); });
  S.get("fuel").then(function (v) {
    fuel = v || {};
    Array.prototype.forEach.call(fuelForm.elements, function (el) { if (el.name && fuel[el.name] != null) el.value = fuel[el.name]; });
    Array.prototype.forEach.call(fuelForm.elements, function (el) { if (el.name && fuel[el.name] == null) fuel[el.name] = el.value; });
    renderFuel();
  });

  // ---------------------------------------------------------------- family plan
  var DOCS = [
    ["ids", "Driver's licenses, passports, birth certificates"], ["insurance", "Insurance policies and cards (home, auto, health)"],
    ["medical", "Medical records, medicine lists, vaccination records"], ["property", "Deed or lease, vehicle titles"],
    ["bank", "Bank and credit card account numbers"], ["photos", "Photos of your home and belongings (for claims)"],
    ["pets", "Pet vaccination records and photos"], ["contacts", "Printed list of phone numbers"]
  ];
  var plan = { members: [], docs: {} };
  var form = $("plan-form");

  function memberRow(m) {
    return '<div class="member" data-id="' + m.id + '">' +
      '<label>Name <input data-f="name" value="' + esc(m.name) + '"></label>' +
      '<label>Phone <input data-f="phone" type="tel" value="' + esc(m.phone) + '"></label>' +
      '<label>Date of birth <input data-f="dob" type="date" value="' + esc(m.dob) + '"></label>' +
      '<label>Medical needs, medicines, allergies <textarea data-f="medical" rows="2">' + esc(m.medical) + "</textarea></label>" +
      '<button type="button" class="btn small" data-act="rm">Remove this person</button></div>';
  }
  function renderPlan() {
    $("members").innerHTML = plan.members.map(memberRow).join("") || '<p class="dim small">No one added yet.</p>';
    $("docs").innerHTML = DOCS.map(function (d) {
      var v = plan.docs[d[0]] || {};
      return '<div class="doc-row"><label><input type="checkbox" data-doc="' + d[0] + '"' + (v.have ? " checked" : "") + "> " + d[1] + "</label>" +
        '<input data-doc-where="' + d[0] + '" placeholder="Where is the copy?" value="' + esc(v.where) + '"></div>';
    }).join("");
    Array.prototype.forEach.call(form.elements, function (el) {
      if (el.name && plan[el.name] != null) el.value = plan[el.name];
    });
  }
  // Copy what is on screen into `plan` right away; write to storage shortly after.
  function syncPlan() {
    Array.prototype.forEach.call(form.elements, function (el) { if (el.name) plan[el.name] = el.value; });
    plan.members.forEach(function (m) {
      var row = form.querySelector('.member[data-id="' + m.id + '"]');
      if (!row) return;
      row.querySelectorAll("[data-f]").forEach(function (inp) { m[inp.dataset.f] = inp.value; });
    });
    DOCS.forEach(function (d) {
      var box = form.querySelector('[data-doc="' + d[0] + '"]'), where = form.querySelector('[data-doc-where="' + d[0] + '"]');
      if (box) plan.docs[d[0]] = { have: box.checked, where: where.value };
    });
  }
  var saveTimer;
  function savePlan() {
    syncPlan();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      plan.updated = new Date().toISOString();
      S.set("plan", plan).then(function () { $("plan-saved").textContent = "SAVED ON THIS DEVICE " + new Date().toLocaleTimeString(); });
    }, 400);
  }
  form.addEventListener("input", savePlan);
  form.addEventListener("change", savePlan);
  $("add-member").addEventListener("click", function () {
    savePlan();
    plan.members.push({ id: uid(), name: "", phone: "", dob: "", medical: "" });
    renderPlan();
    var rows = form.querySelectorAll(".member input[data-f=name]");
    if (rows.length) rows[rows.length - 1].focus();
  });
  $("members").addEventListener("click", function (e) {
    if (!e.target.matches("[data-act=rm]")) return;
    var id = e.target.closest(".member").dataset.id;
    if (!confirm("Remove this person from the plan?")) return;
    syncPlan();
    plan.members = plan.members.filter(function (m) { return m.id !== id; });
    renderPlan(); savePlan();
  });
  S.get("plan").then(function (v) { if (v) plan = v; plan.members = plan.members || []; plan.docs = plan.docs || {}; renderPlan(); });

  $("plan-print").addEventListener("click", function () {
    syncPlan();
    var p = plan, rows = function (pairs) {
      return pairs.filter(function (x) { return x[1]; }).map(function (x) { return "<tr><th>" + x[0] + "</th><td>" + esc(x[1]) + "</td></tr>"; }).join("");
    };
    $("plan-print-area").innerHTML = "<h1>Family emergency plan</h1><p>Printed " + new Date().toLocaleDateString() + ". Keep a copy in every go-bag and vehicle.</p>" +
      "<h2>Household</h2><table>" + (p.members.map(function (m) {
        return "<tr><th>" + esc(m.name) + "</th><td>" + esc(m.phone) + (m.dob ? " · born " + esc(m.dob) : "") + (m.medical ? "<br>" + esc(m.medical) : "") + "</td></tr>";
      }).join("") || "<tr><td>(none entered)</td></tr>") + "</table>" +
      "<h2>Out-of-area contact</h2><table>" + rows([["Name", p.contact_name], ["Phone", p.contact_phone]]) + "</table>" +
      "<h2>Meeting places</h2><table>" + rows([["Outside home", p.meet_home], ["Neighborhood", p.meet_near], ["Out of town", p.meet_far]]) + "</table>" +
      "<h2>Radio</h2><table>" + rows([["Primary", p.radio_primary], ["Backup", p.radio_backup], ["Check-ins", p.radio_times]]) + "</table>" +
      "<h2>Documents</h2><ul>" + DOCS.map(function (d) { var v = p.docs[d[0]] || {}; return "<li>" + (v.have ? "☑" : "☐") + " " + d[1] + (v.where ? " — " + esc(v.where) : "") + "</li>"; }).join("") + "</ul>" +
      (p.notes ? "<h2>Notes</h2><p>" + esc(p.notes).replace(/\n/g, "<br>") + "</p>" : "") +
      "<p><strong>In danger, call 911. For shelters and help, call 211.</strong></p>";
    document.body.classList.add("printing-plan");
    window.print();
    setTimeout(function () { document.body.classList.remove("printing-plan"); }, 500);
  });

  // ---------------------------------------------------------------- encrypted backup
  var enc = new TextEncoder(), dec = new TextDecoder();
  function b64(buf) { var s = "", b = new Uint8Array(buf); for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); }
  function unb64(s) { var bin = atob(s), b = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b; }
  var ITER = 310000;
  function deriveKey(pass, salt, iter) {
    return crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]).then(function (k) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt, iterations: iter, hash: "SHA-256" }, k,
        { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  function bkMsg(t, cls) { $("bk-msg").textContent = t; $("bk-msg").className = "mono " + (cls || ""); }
  function collect() {
    return S.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { return S.get(k).then(function (v) { return [k, v]; }); }));
    }).then(function (pairs) {
      var store = {}; pairs.forEach(function (p) { store[p[0]] = p[1]; });
      var checks = {};
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf("ir-check:") === 0) checks[k] = localStorage.getItem(k); });
      return { app: "iowa-ready", v: 1, exported: new Date().toISOString(), store: store, checks: checks };
    });
  }
  $("bk-export").addEventListener("click", function () {
    var p1 = $("bk-pass1").value, p2 = $("bk-pass2").value;
    if (!window.crypto || !crypto.subtle) return bkMsg("THIS BROWSER CANNOT ENCRYPT. OPEN THE APP OVER HTTPS.", "red");
    if (p1.length < 10) return bkMsg("USE A PASSPHRASE OF AT LEAST 10 CHARACTERS.", "amber");
    if (p1 !== p2) return bkMsg("THE TWO PASSPHRASES DO NOT MATCH.", "amber");
    bkMsg("ENCRYPTING…");
    var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    Promise.all([collect(), deriveKey(p1, salt, ITER)]).then(function (r) {
      return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, r[1], enc.encode(JSON.stringify(r[0])));
    }).then(function (ct) {
      var file = JSON.stringify({ format: "iowa-ready-backup", v: 1, kdf: "PBKDF2-SHA256", iter: ITER, cipher: "AES-256-GCM",
        salt: b64(salt), iv: b64(iv), data: b64(ct) });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([file], { type: "application/json" }));
      a.download = "handcrank-backup-" + new Date().toISOString().slice(0, 10) + ".irb";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      $("bk-pass1").value = $("bk-pass2").value = "";
      bkMsg("BACKUP SAVED. KEEP THE FILE AND PASSPHRASE IN DIFFERENT PLACES.", "green");
    }).catch(function () { bkMsg("BACKUP FAILED. TRY AGAIN.", "red"); });
  });
  $("bk-import").addEventListener("click", function () {
    var file = $("bk-file").files[0], pass = $("bk-pass3").value;
    if (!file) return bkMsg("CHOOSE A BACKUP FILE FIRST.", "amber");
    if (!pass) return bkMsg("ENTER THE PASSPHRASE.", "amber");
    bkMsg("DECRYPTING…");
    file.text().then(function (txt) {
      var f = JSON.parse(txt);
      if (f.format !== "iowa-ready-backup") throw new Error("format");
      return deriveKey(pass, unb64(f.salt), f.iter).then(function (key) {
        return crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(f.iv) }, key, unb64(f.data));
      });
    }).then(function (plain) {
      var data = JSON.parse(dec.decode(plain));
      if (!confirm("Replace the personal data on this device with the backup from " + new Date(data.exported).toLocaleString() + "?")) { bkMsg(""); return; }
      return S.clear().then(function () {
        return Promise.all(Object.keys(data.store).map(function (k) { return S.set(k, data.store[k]); }));
      }).then(function () {
        Object.keys(data.checks || {}).forEach(function (k) { if (k.indexOf("ir-check:") === 0) localStorage.setItem(k, data.checks[k]); });
        bkMsg("RESTORED. RELOADING…", "green");
        setTimeout(function () { location.hash = "#ready"; location.reload(); }, 800);
      });
    }).catch(function (e) {
      bkMsg(e && e.message === "format" ? "THAT IS NOT A HANDCRANK BACKUP FILE." : "WRONG PASSPHRASE OR DAMAGED FILE.", "red");
    });
  });
  $("bk-erase").addEventListener("click", function () {
    if (!confirm("Erase ALL personal data on this device? This cannot be undone.")) return;
    if (!confirm("Are you sure? Go-bag, pantry, family plan, household profile, checklist and saved manuals will all be deleted.")) return;
    try { indexedDB.deleteDatabase("iowa-ready-manuals"); } catch (e) {}
    S.clear().then(function () {
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf("ir-check:") === 0) localStorage.removeItem(k); });
      location.hash = "#ready"; location.reload();
    });
  });

  refreshExpiry();
})();
