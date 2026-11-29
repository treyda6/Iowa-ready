/* Training course: quizzes, scenario problems, drills and progress.
   Progress and your written answers are saved only on this device (IRStore key "course"),
   so they are included in the encrypted backup on the Tools page. Nothing is sent anywhere. */
(function () {
  "use strict";
  var S = window.IRStore;
  var KEY = "course";
  var state = { v: 1, ch: {} };
  var saveTimer = null;

  function load() { return S.get(KEY).then(function (d) { if (d && d.ch) state = d; }).catch(function () {}); }
  // Typing is saved after a short pause; everything else is saved at once.
  function flush() { clearTimeout(saveTimer); saveTimer = null; return S.set(KEY, state); }
  function save(later) {
    clearTimeout(saveTimer);
    if (later) saveTimer = setTimeout(flush, 400); else flush();
  }
  window.addEventListener("pagehide", function () { if (saveTimer) flush(); });
  function rec(slug) { return state.ch[slug] || (state.ch[slug] = { quiz: null, scen: {}, drills: {} }); }

  function scenDone(r, n) {
    var done = 0;
    for (var i = 0; i < n; i++) if (r.scen && r.scen[i] && r.scen[i].revealed) done++;
    return done;
  }
  function isComplete(r, pass, scenCount) {
    return !!r && r.quiz != null && r.quiz >= pass && scenDone(r, scenCount) >= scenCount;
  }

  // ------------------------------------------------------------ course index page
  function initIndex() {
    var links = document.querySelectorAll("a[data-chapter]");
    if (!links.length && !document.getElementById("c-pct")) return;
    var pass = 80, total = links.length, complete = 0, next = null;
    var levelStats = {};
    links.forEach(function (a) {
      var slug = a.dataset.chapter, lv = a.dataset.level, n = +a.dataset.scenCount;
      var r = state.ch[slug];
      var ls = levelStats[lv] || (levelStats[lv] = { total: 0, done: 0 });
      ls.total++;
      var mark = a.querySelector(".ch-state"), sc = a.querySelector(".ch-score");
      if (isComplete(r, pass, n)) {
        complete++; ls.done++;
        mark.textContent = "✓"; mark.className = "ch-state mono green";
        a.parentNode.classList.add("ch-done");
      } else if (r && (r.quiz != null || scenDone(r, n))) {
        mark.textContent = "◐"; mark.className = "ch-state mono amber";
        if (!next) next = a;
      } else if (!next) { next = a; }
      if (r && r.quiz != null) sc.textContent = " · QUIZ " + r.quiz + "% · " + scenDone(r, n) + "/" + n + " SCENARIOS";
    });
    var pct = total ? Math.round(complete / total * 100) : 0;
    document.getElementById("c-pct").textContent = pct;
    document.getElementById("c-bar").style.width = pct + "%";
    document.getElementById("c-count").textContent = complete + " OF " + total + " CHAPTERS COMPLETE";
    var rank = "UNRANKED";
    var sections = document.querySelectorAll(".course-level");
    for (var i = 0; i < sections.length; i++) {
      var lv = sections[i].dataset.level, ls = levelStats[lv];
      var cnt = sections[i].querySelector("[data-level-count]");
      if (ls && cnt) cnt.textContent = "· " + ls.done + "/" + ls.total + " DONE";
      if (!ls || ls.done < ls.total) break;
      rank = sections[i].dataset.rank;
    }
    document.getElementById("c-rank").textContent = rank;
    var nx = document.getElementById("c-next");
    if (next) {
      nx.hidden = false;
      nx.innerHTML = 'Next up: <a href="' + next.getAttribute("href") + '">' + next.querySelector("strong").textContent + "</a>";
    }
  }

  // ------------------------------------------------------------ chapter page
  function initChapter() {
    var art = document.getElementById("chapter");
    if (!art) return;
    var slug = art.dataset.chapter, pass = +art.dataset.pass, scenCount = +art.dataset.scenCount;
    var r = rec(slug);
    var statusEl = document.getElementById("ch-status");

    function status() {
      var parts = [];
      parts.push(r.quiz == null ? "QUIZ NOT TAKEN" : "BEST QUIZ " + r.quiz + "%" + (r.quiz >= pass ? " ✓" : ""));
      parts.push(scenDone(r, scenCount) + "/" + scenCount + " SCENARIOS GRADED");
      if (isComplete(r, pass, scenCount)) {
        if (!r.done) { r.done = new Date().toISOString(); save(); }
        statusEl.className = "mono small green";
        statusEl.textContent = "✓ CHAPTER COMPLETE · " + parts.join(" · ");
      } else {
        statusEl.className = "mono small amber";
        statusEl.textContent = parts.join(" · ");
      }
    }

    // Quiz
    var form = document.getElementById("quiz-form");
    var result = document.getElementById("quiz-result");
    var resetBtn = document.getElementById("quiz-reset");
    var qs = form.querySelectorAll("fieldset.q");
    function grade(showAll) {
      var right = 0, unanswered = 0;
      qs.forEach(function (fs) {
        var picked = fs.querySelector("input:checked");
        var ans = fs.dataset.answer;
        if (!picked) unanswered++;
        var ok = picked && picked.value === ans;
        if (ok) right++;
        if (showAll) {
          fs.classList.toggle("right", !!ok);
          fs.classList.toggle("wrong", !ok);
          fs.querySelectorAll("label.choice").forEach(function (l) {
            var inp = l.querySelector("input");
            l.classList.toggle("is-answer", inp.value === ans);
            l.classList.toggle("is-picked-wrong", inp.checked && inp.value !== ans);
            inp.disabled = true;
          });
          fs.querySelector(".why").hidden = false;
        }
      });
      return { right: right, unanswered: unanswered };
    }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var pre = grade(false);
      if (pre.unanswered) {
        result.className = "mono quiz-result amber";
        result.textContent = "ANSWER ALL QUESTIONS FIRST (" + pre.unanswered + " LEFT)";
        return;
      }
      var g = grade(true);
      var pct = Math.round(g.right / qs.length * 100);
      r.quiz = r.quiz == null ? pct : Math.max(r.quiz, pct);
      r.lastQuiz = pct;
      save();
      result.className = "mono quiz-result " + (pct >= pass ? "green" : "red");
      result.textContent = g.right + " OF " + qs.length + " CORRECT · " + pct + "% · " +
        (pct >= pass ? "PASSED" : "NOT YET: READ THE EXPLANATIONS AND TRY AGAIN");
      form.querySelector("button[type=submit]").hidden = true;
      resetBtn.hidden = false;
      status();
    });
    resetBtn.addEventListener("click", function () {
      qs.forEach(function (fs) {
        fs.classList.remove("right", "wrong");
        fs.querySelector(".why").hidden = true;
        fs.querySelectorAll("label.choice").forEach(function (l) {
          l.classList.remove("is-answer", "is-picked-wrong");
          var inp = l.querySelector("input"); inp.disabled = false; inp.checked = false;
        });
      });
      result.textContent = "";
      resetBtn.hidden = true;
      form.querySelector("button[type=submit]").hidden = false;
      qs[0].scrollIntoView({ block: "start" });
    });

    // Scenarios
    document.querySelectorAll(".scenario").forEach(function (box) {
      var i = box.dataset.s, n = +box.dataset.points;
      var sr = r.scen[i] || (r.scen[i] = { text: "", revealed: false, pts: {} });
      var ta = box.querySelector("textarea"), model = box.querySelector(".model");
      var scoreEl = box.querySelector("[data-scen-score]");
      var revealBtn = box.querySelector("[data-reveal]");
      ta.value = sr.text || "";
      function score() {
        var got = 0;
        for (var k = 0; k < n; k++) if (sr.pts[k]) got++;
        scoreEl.textContent = "YOUR SCORE: " + got + " / " + n + (got === n ? " · FULL MARKS" : got >= n * 0.7 ? " · SOLID" : " · REVIEW THE MODEL ANSWER AND TRY AGAIN LATER");
        scoreEl.className = "mono small " + (got === n ? "green" : got >= n * 0.7 ? "amber" : "red");
      }
      function reveal() {
        model.hidden = false;
        revealBtn.textContent = "Model answer shown";
        revealBtn.disabled = true;
        score();
      }
      if (sr.revealed) reveal();
      ta.addEventListener("input", function () { sr.text = ta.value; save(true); });
      revealBtn.addEventListener("click", function () {
        if (!ta.value.trim() && !confirm("You have not written an answer yet. You learn far more by trying first. Reveal anyway?")) return;
        sr.revealed = true; save(); reveal(); status();
      });
      box.querySelectorAll("input[data-point]").forEach(function (cb) {
        cb.checked = !!sr.pts[cb.dataset.point];
        cb.addEventListener("change", function () { sr.pts[cb.dataset.point] = cb.checked; save(); score(); });
      });
      box.querySelector("[data-copy]").addEventListener("click", function (e) {
        var data = JSON.parse(box.querySelector(".scen-data").textContent);
        var text = "I'm working through a survival and preparedness training course set in Iowa. " +
          "Grade my answer to this scenario like a strict but encouraging instructor. Point out anything unsafe, " +
          "missing steps, and anything in the wrong order, say what I did well, then score me out of " + data.points.length +
          " using the grading points below.\n\nSCENARIO: " + data.title + "\n" + data.setup + "\n\nTASK: " + data.ask +
          "\n\nMY ANSWER:\n" + (ta.value.trim() || "(not written yet)") + "\n\nGRADING POINTS:\n- " + data.points.join("\n- ");
        copy(text, e.target);
      });
    });

    // Drills
    r.drills = r.drills || {};
    document.querySelectorAll("input[data-drill]").forEach(function (cb) {
      cb.checked = !!r.drills[cb.dataset.drill];
      cb.addEventListener("change", function () { r.drills[cb.dataset.drill] = cb.checked; save(); });
    });

    status();
  }

  function copy(text, btn) {
    var done = function () { var old = btn.textContent; btn.textContent = "Copied ✓"; setTimeout(function () { btn.textContent = old; }, 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallback(text); done(); });
    } else { fallback(text); done(); }
  }
  function fallback(text) {
    var t = document.createElement("textarea");
    t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(t);
  }

  load().then(function () { initIndex(); initChapter(); });
})();
