/* My vehicles: decode a VIN and look up recalls with NHTSA's free public APIs, and
   keep per-vehicle specs and notes on this device (IRStore key "vehicles", which is
   included in the encrypted backup). Lookups go straight from the browser to NHTSA. */
(function () {
  "use strict";
  var S = window.IRStore;
  var $ = function (id) { return document.getElementById(id); };
  var ROOT = document.body.dataset.root || "./";
  var VPIC = "https://vpic.nhtsa.dot.gov/api/vehicles/";
  var RECALLS = "https://api.nhtsa.gov/recalls/recallsByVehicle";
  var data = { items: [] };

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function fmtDate(iso) { return iso ? new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : ""; }
  function title(v) { return [v.year, v.make, v.model, v.trim].filter(Boolean).join(" ") || "Vehicle"; }
  function save() { data.updated = new Date().toISOString(); return S.set("vehicles", data); }
  function find(id) { return data.items.filter(function (v) { return v.id === id; })[0]; }

  // Notes the owner fills in. Grouped for the screen and the printed glove-box card.
  var NOTES = [
    ["Fluids", [["oil", "Engine oil (type and capacity)", "e.g. 5W-30 synthetic, 6 qt with filter"], ["coolant", "Coolant (type)", "e.g. Motorcraft orange, 50/50"],
      ["trans", "Transmission fluid", "e.g. Mercon ULV"], ["brake", "Brake fluid", "e.g. DOT 3"], ["ps", "Power steering fluid", "or 'electric, none'"]]],
    ["Tires, battery and wipers", [["tire", "Tire size", "e.g. 275/65R18"], ["psi", "Tire pressure (front / rear)", "from the door-jamb sticker"],
      ["lug", "Lug nut size and torque", "e.g. 21 mm, 150 ft-lb"], ["battery", "Battery group size", "e.g. Group 65"], ["wipers", "Wiper blade sizes", "e.g. 22 in / 22 in"]]],
    ["Part numbers", [["oilfilter", "Oil filter", ""], ["airfilter", "Air filter", ""], ["fuelfilter", "Fuel filter", "or 'in tank'"],
      ["belt", "Serpentine belt", "and whether it drives the water pump"], ["plugs", "Spark plugs or glow plugs", ""], ["bulbs", "Headlight and brake bulbs", ""]]],
    ["Fuel", [["fuel", "Fuel type and octane", "e.g. regular 87, E15 OK"], ["mpg", "Real highway mpg", "from your own fill-ups"], ["tank", "Tank size (gallons)", ""]]],
    ["Field notes", [["fuses", "Fuse boxes and key fuses", "e.g. fuel pump relay R12, under-hood box"], ["jack", "Jack points, spare tire and lug key", ""],
      ["weak", "Known weak spots", "e.g. water pump at 90k, window regulators"], ["spares", "Spare parts carried", ""], ["log", "Service log", "date, miles, what was done"]]]
  ];
  var LONG = { weak: 1, spares: 1, log: 1, fuses: 1 };

  // ---------------------------------------------------------------- NHTSA lookups
  function decodeVin(vin) {
    return fetch(VPIC + "DecodeVinValues/" + encodeURIComponent(vin) + "?format=json")
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) {
        var x = (d.Results || [])[0] || {};
        if (!x.Make) throw new Error((x.ErrorText || "VIN not recognized").split(";")[0]);
        var eng = [x.DisplacementL ? (Math.round(parseFloat(x.DisplacementL) * 10) / 10) + " L" : "", x.EngineCylinders ? x.EngineCylinders + "-cyl" : "",
          x.EngineConfiguration && x.EngineConfiguration !== "Not Applicable" ? x.EngineConfiguration : "", x.EngineHP ? Math.round(x.EngineHP) + " hp" : ""].filter(Boolean).join(" ");
        return {
          year: x.ModelYear, make: titleCase(x.Make), model: x.Model, trim: x.Trim || x.Series || "",
          specs: {
            Engine: eng, "Engine model": x.EngineModel, Fuel: [x.FuelTypePrimary, x.FuelTypeSecondary].filter(Boolean).join(" / "),
            Drive: x.DriveType, Transmission: [x.TransmissionStyle, x.TransmissionSpeeds ? x.TransmissionSpeeds + "-speed" : ""].filter(Boolean).join(" "),
            Body: x.BodyClass, Type: x.VehicleType, GVWR: x.GVWR, Built: [x.PlantCity, x.PlantState, x.PlantCountry].filter(Boolean).map(titleCase).join(", ")
          },
          decodeNote: x.ErrorCode && String(x.ErrorCode).split(",")[0] !== "0" ? (x.ErrorText || "").split(";")[0] : ""
        };
      });
  }
  function titleCase(s) { return String(s || "").toLowerCase().replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }); }

  function fetchRecalls(v) {
    var u = RECALLS + "?make=" + encodeURIComponent(v.make) + "&model=" + encodeURIComponent(v.model) + "&modelYear=" + encodeURIComponent(v.year);
    return fetch(u).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(function (d) {
      return (d.results || []).map(function (x) {
        return { id: x.NHTSACampaignNumber, date: recallDate(x.ReportReceivedDate), component: x.Component, summary: x.Summary,
          consequence: x.Consequence, remedy: x.Remedy, parkIt: !!x.parkIt, parkOutside: !!x.parkOutSide };
      }).sort(function (a, b) { return String(b.date) < String(a.date) ? -1 : 1; });
    });
  }
  function recallDate(s) {
    // NHTSA sends dd/mm/yyyy here
    var m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s || "");
    return m ? m[3] + "-" + m[2] + "-" + m[1] : (s || "");
  }

  function checkRecalls(v) {
    if (!v.year || !v.make || !v.model) { v.recallErr = "Year, make and model are needed to check recalls."; return Promise.resolve(); }
    v.recallErr = "";
    return fetchRecalls(v).then(function (list) {
      v.recalls = list; v.recallsChecked = new Date().toISOString();
    }).catch(function () {
      v.recallErr = navigator.onLine ? "Couldn't reach NHTSA just now. Try again later, or use the NHTSA link." : "You're offline. Showing the recalls saved last time.";
    }).then(save);
  }

  // ---------------------------------------------------------------- render
  function recallHtml(v) {
    var head = '<h3 class="small mono">RECALLS FOR THIS MODEL' + (v.recallsChecked ? ' <span class="dim">· CHECKED ' + esc(fmtDate(v.recallsChecked).toUpperCase()) + "</span>" : "") + "</h3>";
    var body;
    if (!v.recallsChecked) body = '<p class="small dim">Not checked yet.</p>';
    else if (!v.recalls || !v.recalls.length) body = '<p class="small green">No recalls on record for this year, make and model.</p>';
    else body = '<ul class="veh-recalls">' + v.recalls.map(function (r) {
      return "<li><details><summary><strong>" + esc(r.component || "Recall") + "</strong>" +
        ((r.parkIt || r.parkOutside) ? ' <span class="red mono small">' + (r.parkIt ? "DO NOT DRIVE" : "PARK OUTSIDE") + "</span>" : "") +
        '<span class="dim small block">' + esc(r.id) + " · " + esc(r.date) + "</span></summary>" +
        '<p class="small">' + esc(r.summary) + "</p>" + (r.consequence ? '<p class="small"><strong>Risk:</strong> ' + esc(r.consequence) + "</p>" : "") +
        (r.remedy ? '<p class="small"><strong>Fix:</strong> ' + esc(r.remedy) + "</p>" : "") + "</details></li>";
    }).join("") + "</ul>";
    return head + (v.recallErr ? '<p class="small amber">' + esc(v.recallErr) + "</p>" : "") + body +
      (v.vin ? '<p class="small"><a href="https://www.nhtsa.gov/recalls?vin=' + encodeURIComponent(v.vin) + '" rel="noopener">Check whether this VIN still has an unrepaired recall (NHTSA, online)</a></p>' : "");
  }

  function vehicleHtml(v) {
    var specs = Object.keys(v.specs || {}).filter(function (k) { return v.specs[k]; });
    var manQ = encodeURIComponent([v.year, v.make, v.model, "owner's manual"].filter(Boolean).join(" "));
    return '<details class="panel veh" data-id="' + v.id + '"' + (v.open ? " open" : "") + ">" +
      '<summary><strong>' + esc(v.nick || title(v)) + "</strong>" + (v.nick ? '<span class="dim small block">' + esc(title(v)) + "</span>" : "") +
      (v.vin ? '<span class="mono small dim block">VIN ' + esc(v.vin) + "</span>" : "") +
      ((v.recalls || []).length ? '<span class="mono small amber block">' + v.recalls.length + " RECALL" + (v.recalls.length === 1 ? "" : "S") + " ON RECORD</span>" : "") + "</summary>" +
      (v.decodeNote ? '<p class="small amber">NHTSA note on this VIN: ' + esc(v.decodeNote) + "</p>" : "") +
      (specs.length ? '<dl class="stats mono veh-specs">' + specs.map(function (k) { return "<div><dt>" + esc(k.toUpperCase()) + "</dt><dd>" + esc(v.specs[k]) + "</dd></div>"; }).join("") + "</dl>" : "") +
      '<p class="veh-actions">' +
      '<button type="button" class="btn" data-act="recalls"><svg class="ico" aria-hidden="true"><use href="' + ROOT + 'icons/sprite.svg#i-refresh"/></svg>Check recalls</button> ' +
      '<a class="btn" href="' + ROOT + "manuals/?q=" + manQ + '"><svg class="ico" aria-hidden="true"><use href="' + ROOT + 'icons/sprite.svg#i-manual"/></svg>Find owner\'s manual</a> ' +
      '<button type="button" class="btn" data-act="fuel">Use in Fuel calculator</button> ' +
      '<button type="button" class="btn" data-act="print"><svg class="ico" aria-hidden="true"><use href="' + ROOT + 'icons/sprite.svg#i-print"/></svg>Print glove-box card</button></p>' +
      '<div class="veh-recall-box">' + recallHtml(v) + "</div>" +
      '<div class="tool veh-notes"><fieldset class="panel"><legend>VEHICLE</legend>' +
      [["nick", "Nickname"], ["year", "Year"], ["make", "Make"], ["model", "Model"], ["trim", "Trim"]].map(function (f) {
        return "<label>" + f[1] + ' <input data-v="' + f[0] + '" value="' + esc(v[f[0]] || "") + '"></label>';
      }).join("") + "</fieldset>" + NOTES.map(function (g) {
        return '<fieldset class="panel"><legend>' + esc(g[0].toUpperCase()) + "</legend>" + g[1].map(function (f) {
          var val = esc((v.notes || {})[f[0]] || "");
          return "<label>" + esc(f[1]) + (LONG[f[0]] ? ' <textarea rows="3" data-f="' + f[0] + '" placeholder="' + esc(f[2]) + '">' + val + "</textarea>"
            : ' <input data-f="' + f[0] + '" value="' + val + '" placeholder="' + esc(f[2]) + '">') + "</label>";
        }).join("") + "</fieldset>";
      }).join("") + "</div>" +
      '<p class="mono small dim" data-saved role="status" aria-live="polite"></p>' +
      '<p><button type="button" class="btn small" data-act="del">Remove this vehicle</button></p></details>';
  }

  function render() {
    $("veh-list").innerHTML = data.items.length ? data.items.map(vehicleHtml).join("") : '<p class="dim">No vehicles yet. Add one above.</p>';
  }

  // ---------------------------------------------------------------- add
  $("veh-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, msg = $("veh-msg");
    var vin = f.vin.value.replace(/\s+/g, "").toUpperCase();
    var v = { id: uid(), vin: vin, nick: f.nick.value.trim(), year: f.year.value.trim(), make: f.make.value.trim(), model: f.model.value.trim(),
      trim: "", specs: {}, notes: {}, open: true, added: new Date().toISOString() };
    if (vin && !/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) {
      msg.textContent = "A VIN is 17 letters and numbers, and never uses I, O or Q. Check it and try again.";
      return;
    }
    if (!vin && !(v.year && v.make && v.model)) { msg.textContent = "Enter a VIN, or a year, make and model."; return; }
    var btn = f.querySelector("button[type=submit]");
    btn.disabled = true;
    var step = vin ? (msg.textContent = "Decoding VIN with NHTSA…", decodeVin(vin).then(function (d) {
      Object.keys(d).forEach(function (k) { if (d[k] || !v[k]) v[k] = d[k]; });
    }).catch(function (err) {
      msg.textContent = (navigator.onLine ? "Couldn't decode that VIN (" + err.message + "). " : "You're offline, so the VIN couldn't be decoded. ") +
        (v.year && v.make && v.model ? "Saved with the year, make and model you entered." : "Saved with the VIN only; add the year, make and model in the notes later, or remove it and try again online.");
    })) : Promise.resolve();
    step.then(function () {
      data.items.forEach(function (x) { x.open = false; });
      data.items.unshift(v);
      return save();
    }).then(function () {
      render();
      if (!/Couldn't|offline/.test(msg.textContent)) msg.textContent = "Added " + title(v) + ". Checking recalls…";
      f.reset();
      return checkRecalls(v).then(function () {
        render();
        if (/Checking recalls/.test(msg.textContent)) msg.textContent = "Added " + title(v) + ".";
      });
    }).then(function () { btn.disabled = false; }, function () { btn.disabled = false; });
  });

  // ---------------------------------------------------------------- per-vehicle actions
  var list = $("veh-list"), timers = {};
  list.addEventListener("input", function (e) {
    var inp = e.target, card = inp.closest(".veh");
    if (!(inp.dataset.f || inp.dataset.v) || !card) return;
    var v = find(card.dataset.id);
    v.notes = v.notes || {};
    if (inp.dataset.v) v[inp.dataset.v] = inp.value.trim();
    else v.notes[inp.dataset.f] = inp.value;
    clearTimeout(timers[v.id]);
    timers[v.id] = setTimeout(function () {
      save().then(function () { card.querySelector("[data-saved]").textContent = "SAVED ON THIS DEVICE " + new Date().toLocaleTimeString(); });
    }, 400);
  });
  list.addEventListener("toggle", function (e) {
    var card = e.target.closest && e.target.closest(".veh");
    if (!card || e.target !== card) return;
    var v = find(card.dataset.id);
    if (v && v.open !== card.open) { v.open = card.open; save(); }
  }, true);
  list.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-act]");
    if (!btn) return;
    var card = btn.closest(".veh"), v = find(card.dataset.id);
    var act = btn.dataset.act;
    if (act === "del") {
      if (!confirm("Remove " + (v.nick || title(v)) + " and all its notes from this device?")) return;
      data.items = data.items.filter(function (x) { return x.id !== v.id; });
      save().then(render);
    } else if (act === "recalls") {
      btn.disabled = true;
      checkRecalls(v).then(function () { card.querySelector(".veh-recall-box").innerHTML = recallHtml(v); btn.disabled = false; });
    } else if (act === "fuel") {
      var mpg = parseFloat((v.notes || {}).mpg), tank = parseFloat((v.notes || {}).tank);
      if (!mpg || !tank) { alert("Fill in Real highway mpg and Tank size in this vehicle's Fuel notes first."); return; }
      S.get("fuel").then(function (f) {
        f = f || {}; f.mpg = String(mpg); f.tank = String(tank);
        return S.set("fuel", f);
      }).then(function () { location.href = ROOT + "tools/#fuel"; });
    } else if (act === "print") {
      printCard(v);
    }
  });

  function printCard(v) {
    var specs = Object.keys(v.specs || {}).filter(function (k) { return v.specs[k]; });
    var rows = specs.map(function (k) { return "<tr><th>" + esc(k) + "</th><td>" + esc(v.specs[k]) + "</td></tr>"; }).join("");
    NOTES.forEach(function (g) {
      g[1].forEach(function (f) {
        var val = (v.notes || {})[f[0]];
        if (val) rows += "<tr><th>" + esc(f[1]) + "</th><td>" + esc(val).replace(/\n/g, "<br>") + "</td></tr>";
      });
    });
    var rec = (v.recalls || []).map(function (r) { return "<li>" + esc(r.id) + ": " + esc(r.component) + "</li>"; }).join("");
    $("veh-print-area").innerHTML = "<h1>" + esc(v.nick || title(v)) + "</h1><p>" + esc(title(v)) + (v.vin ? " · VIN " + esc(v.vin) : "") + "</p>" +
      "<table>" + rows + "</table>" + (rec ? "<h2>Recalls on record (as of " + esc(fmtDate(v.recallsChecked)) + ")</h2><ul>" + rec + "</ul>" : "");
    document.body.classList.add("printing-vehicle");
    window.print();
    setTimeout(function () { document.body.classList.remove("printing-vehicle"); }, 500);
  }

  S.get("vehicles").then(function (v) { if (v && v.items) data = v; render(); });
})();
