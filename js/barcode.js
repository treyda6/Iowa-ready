/* Barcode scanning for the pantry. Free and on-device:
   - The camera is read with the browser's built-in BarcodeDetector where it exists (Chrome on Android, for example).
   - Elsewhere (iPhone, Firefox) it falls back to ZXing (Apache-2.0), saved with the app in scan-lib/ so it works offline.
   - Product names come from codes this device has seen before, then from Open Food Facts (free, open data) when online.
   Only the barcode number is ever sent to Open Food Facts, never anything about the household. */
(function () {
  "use strict";
  var S = window.IRStore;
  var ROOT = document.body.dataset.root || "./";
  var ZXING_URL = ROOT + "scan-lib/zxing.min.js";
  var FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"];
  var CACHE_KEY = "barcodes"; // { "<code>": { name, unit } } learned on this device; part of the encrypted backup
  var OFF = "https://world.openfoodfacts.org/api/v2/product/";

  // ---------------------------------------------------------------- detectors
  var nativeP = null;
  function nativeDetector() {
    if (nativeP) return nativeP;
    nativeP = !("BarcodeDetector" in window) ? Promise.resolve(null) :
      Promise.resolve(window.BarcodeDetector.getSupportedFormats ? window.BarcodeDetector.getSupportedFormats() : FORMATS)
        .then(function (have) {
          var use = FORMATS.filter(function (f) { return have.indexOf(f) >= 0; });
          return use.indexOf("ean_13") >= 0 ? new window.BarcodeDetector({ formats: use }) : null;
        }).catch(function () { return null; });
    return nativeP;
  }
  var zxingP = null;
  function loadZXing() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    if (zxingP) return zxingP;
    zxingP = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = ZXING_URL;
      s.onload = function () { window.ZXing ? resolve(window.ZXing) : reject(new Error("zxing")); };
      s.onerror = function () { zxingP = null; reject(new Error("zxing")); };
      document.head.appendChild(s);
    });
    return zxingP;
  }
  function zxingDecoder(Z) {
    var reader = new Z.MultiFormatReader(), hints = new Map();
    hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8,
      Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E, Z.BarcodeFormat.CODE_128]);
    hints.set(Z.DecodeHintType.TRY_HARDER, true);
    reader.setHints(hints);
    return function (canvas) {
      try {
        var bmp = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas)));
        return reader.decodeWithState(bmp).getText();
      } catch (e) { return null; } // nothing found in this frame
    };
  }
  /* On devices without a built-in detector, save the fallback while online so scanning works offline later. */
  function warm() {
    nativeDetector().then(function (d) {
      if (!d && navigator.onLine && !window.ZXing) fetch(ZXING_URL).catch(function () {});
    });
  }

  // ---------------------------------------------------------------- lookup
  function normalize(code) {
    code = String(code || "").replace(/\s+/g, "");
    if (/^\d{12}$/.test(code)) code = "0" + code; // UPC-A is EAN-13 with a leading zero; store one form
    return code;
  }
  function learned() { return S.get(CACHE_KEY).then(function (v) { return v || {}; }); }
  function remember(code, name, unit) {
    code = normalize(code);
    if (!code || !name) return Promise.resolve();
    return learned().then(function (m) { m[code] = { name: name, unit: unit || "" }; return S.set(CACHE_KEY, m); });
  }
  function guessUnit(p) {
    var t = ((p.quantity || "") + " " + (p.packaging || "") + " " + (p.categories || "")).toLowerCase();
    if (/\bcan(s|ned)?\b|\btin\b/.test(t)) return "cans";
    if (/\bjar\b/.test(t)) return "jars";
    if (/\bbox\b|cereal/.test(t)) return "boxes";
    if (/\bbag\b|rice|beans|flour|sugar/.test(t)) return "bags";
    return "";
  }
  function fromOpenFoodFacts(code) {
    if (!navigator.onLine || !window.fetch) return Promise.resolve(null);
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 7000);
    return fetch(OFF + encodeURIComponent(code) + ".json?fields=product_name,brands,quantity,packaging,categories",
      ctl ? { signal: ctl.signal } : {})
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        clearTimeout(timer);
        var p = d && d.status === 1 && d.product;
        if (!p || !p.product_name) return null;
        var brand = (p.brands || "").split(",")[0].trim();
        var name = p.product_name.trim();
        if (brand && name.toLowerCase().indexOf(brand.toLowerCase()) < 0) name = brand + " " + name;
        if (p.quantity) name += ", " + p.quantity.trim();
        return { name: name, unit: guessUnit(p), source: "Open Food Facts" };
      })
      .catch(function () { clearTimeout(timer); return null; });
  }
  /* Resolves to { name, unit, source } or null. Saved names win, so a name the person fixed sticks. */
  function lookup(code) {
    code = normalize(code);
    return learned().then(function (m) {
      if (m[code]) return { name: m[code].name, unit: m[code].unit, source: "this device" };
      return fromOpenFoodFacts(code).then(function (hit) {
        if (hit) remember(code, hit.name, hit.unit);
        return hit;
      });
    });
  }

  // ---------------------------------------------------------------- scanner dialog
  var dlg, video, status, manual, stream = null, timer = null, done = null;
  function build() {
    dlg = document.createElement("dialog");
    dlg.className = "scan-dlg";
    dlg.setAttribute("aria-label", "Scan a barcode");
    dlg.innerHTML =
      '<div class="scan-view"><video playsinline muted></video><span class="scan-aim" aria-hidden="true"></span></div>' +
      '<p class="mono small scan-status" role="status"></p>' +
      '<form class="add-row scan-manual" method="dialog" autocomplete="off">' +
      '<label class="sr" for="scan-code">Barcode number</label>' +
      '<input id="scan-code" name="code" inputmode="numeric" pattern="[0-9 ]{6,14}" placeholder="Or type the number under the bars">' +
      '<button type="submit" class="btn">Use number</button>' +
      '<button type="button" class="btn" data-act="cancel">Cancel</button></form>';
    document.body.appendChild(dlg);
    video = dlg.querySelector("video");
    status = dlg.querySelector(".scan-status");
    manual = dlg.querySelector(".scan-manual");
    manual.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = normalize(manual.elements.code.value);
      if (!/^\d{6,14}$/.test(v)) { status.textContent = "TYPE THE 8 TO 13 DIGITS UNDER THE BARS."; return; }
      finish(v);
    });
    dlg.querySelector('[data-act="cancel"]').addEventListener("click", function () { finish(null); });
    dlg.addEventListener("cancel", function (e) { e.preventDefault(); finish(null); }); // Escape key
  }
  function stop() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    if (video) video.srcObject = null;
  }
  function finish(code) {
    stop();
    if (dlg.open) dlg.close();
    var cb = done; done = null;
    if (cb) cb(code);
  }
  function loop(decode) {
    var canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
    var last = "", hits = 0;
    function tick() {
      timer = null;
      if (!stream) return;
      var w = video.videoWidth, h = video.videoHeight;
      if (!w) { timer = setTimeout(tick, 150); return; }
      var scale = Math.min(1, 960 / w);
      canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      Promise.resolve(decode(canvas)).then(function (code) {
        if (!stream) return;
        code = code && normalize(code);
        // Two matching reads in a row before accepting, to rule out a misread.
        if (code && code === last) hits++; else { last = code; hits = code ? 1 : 0; }
        if (hits >= 2) {
          if (navigator.vibrate) navigator.vibrate(60);
          finish(code);
          return;
        }
        timer = setTimeout(tick, 120);
      }, function () { if (stream) timer = setTimeout(tick, 250); });
    }
    tick();
  }
  function noCamera(msg) {
    dlg.querySelector(".scan-view").hidden = true;
    status.textContent = msg;
    manual.elements.code.focus();
  }
  /* Opens the scanner. Calls back with a normalized code, or null if cancelled. */
  function scan(cb) {
    if (!dlg) build();
    done = cb;
    manual.reset();
    dlg.querySelector(".scan-view").hidden = false;
    status.textContent = "STARTING CAMERA…";
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return noCamera("THIS BROWSER CANNOT USE THE CAMERA HERE. TYPE THE NUMBER INSTEAD.");
    }
    var cam = navigator.mediaDevices.getUserMedia({ audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    var det = nativeDetector().then(function (d) {
      if (d) return function (canvas) { return d.detect(canvas).then(function (r) { return r.length ? r[0].rawValue : null; }); };
      return loadZXing().then(zxingDecoder);
    });
    cam.then(function (s) {
      if (!done) { s.getTracks().forEach(function (t) { t.stop(); }); return; } // cancelled while asking
      stream = s;
      video.srcObject = s;
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
      status.textContent = "POINT AT THE BARCODE. HOLD STEADY.";
      return det.then(function (decode) { if (stream) loop(decode); }, function () {
        stop();
        noCamera("THE SCANNER DID NOT LOAD. GO ONLINE ONCE TO SAVE IT, OR TYPE THE NUMBER.");
      });
    }, function (err) {
      if (!done) return;
      noCamera(err && err.name === "NotAllowedError" ?
        "CAMERA ACCESS IS OFF FOR THIS SITE. ALLOW IT IN SETTINGS, OR TYPE THE NUMBER." :
        "NO CAMERA FOUND. TYPE THE NUMBER INSTEAD.");
    });
  }

  window.IRBarcode = { scan: scan, lookup: lookup, remember: remember, normalize: normalize, warm: warm };
})();
