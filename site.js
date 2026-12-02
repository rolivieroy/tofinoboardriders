/* Tofino Boardriders Club: shared script for every page. Edit the CONFIG block below. */
(function () {
  "use strict";

  /* ---------- the few things to edit ---------- */
  var CONFIG = {
    // The Web app URL from Google Apps Script (see Code.gs for the steps).
    endpoint: "https://script.google.com/macros/s/AKfycbzAkq5uPup8Z5TqHWFrdz2KxmgqjgiqG7H-D3yvrS87X45WgkcLJEKRJbgx2DNTbzud/exec",
    divisions: ["U12 Girls", "U12 Boys", "U14 Girls", "U14 Boys", "U18 Girls", "U18 Boys", "Women 20-30", "Men 20-30", "Women 30+", "Men 30+", "Open Women", "Open Men", "Masters Women", "Masters Men"],
    // Shown until the Google Sheet answers, and if it can't be reached. After setup, the sheet is the source of truth.
    meet: { title: "December meet", date: "", time: "9:00 am", beach: "Beach to be announced", note: "The beach is posted on Instagram at first light on meet day.", signupOpen: true },
    // Firebase (free) holds the scores. Paste the values from Firebase console > Project settings > Your apps > Web app.
    firebase: { apiKey: "AIzaSyCDva7-VDrz1-ITxM9y7vI4dedT3zQLjhY", authDomain: "tofino-boardriders.firebaseapp.com", projectId: "tofino-boardriders", appId: "1:337432465524:web:212682c2e3893dfe730121" }
  };
  window.TBC_FIREBASE = CONFIG.firebase;

  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function val(id) { return $(id).value.trim(); }
  function digits(s) { return s.replace(/\D/g, "").length; }
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  function fmtDate(iso) {
    if (!iso) return "";
    var d = new Date(iso + "T12:00:00");
    return isNaN(d) ? iso : d.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  }
  function shortDate(iso) {
    var d = new Date(iso + "T12:00:00");
    return isNaN(d) ? iso : d.toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });
  }
  function endpointReady() { return /^https:\/\/script\.google\.com\//.test(CONFIG.endpoint); }
  function score(n) { return typeof n === "number" && isFinite(n) ? n.toFixed(2) : "—"; }

  var meet = Object.assign({}, CONFIG.meet);
  function meetLabel() { return (meet.title || "Club meet") + (meet.date ? " · " + fmtDate(meet.date) : ""); }

  /* ---------- next meet (home and sign-up pages) ---------- */
  // The built-in details are never shown first: the page waits for the saved ones (kept from the last visit, so it is instant) so nothing flashes.
  var siteReady = false;
  function applySite(m) {
    if (!m) return;
    ["title", "time", "beach"].forEach(function (k) { if (typeof m[k] === "string" && m[k]) meet[k] = m[k]; });
    ["date", "note"].forEach(function (k) { if (typeof m[k] === "string") meet[k] = m[k]; });
    if (typeof m.signupOpen === "boolean") meet.signupOpen = m.signupOpen;
  }
  function renderMeet() {
    if (!$("evTitle")) return;
    var done = $("signupDone") && !$("signupDone").hidden;
    if ($("signupOpen")) { $("signupOpen").hidden = !siteReady || !meet.signupOpen || done; $("signupClosed").hidden = !siteReady || !!meet.signupOpen || done; }
    if (!siteReady) return;
    $("evTitle").textContent = meet.title || "Club meet";
    $("evDate").textContent = meet.date ? fmtDate(meet.date) : "Date to be announced";
    $("evBeach").textContent = meet.beach || "Beach to be announced";
    $("evTime").textContent = meet.time || "9:00 am";
    $("evNote").textContent = meet.note || "";
    $("evNote").hidden = !meet.note;
    if ($("homeSignup")) $("homeSignup").hidden = !meet.signupOpen;
    ["evTitle", "evFacts", "evNote"].forEach(function (id) { if ($(id)) $(id).classList.remove("pending"); });
  }
  function lsGet(k) { try { return JSON.parse(localStorage.getItem("tbc:" + k) || "null"); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem("tbc:" + k, JSON.stringify(v)); } catch (e) {} }
  // Pages without the meet block need none of this.
  if ($("evTitle")) { var cached = lsGet("site"); if (cached) { applySite(cached); siteReady = true; } }

  /* ---------- helpers shared by Live and Results ---------- */
  function getJSON(query) {
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 12000);
    return fetch(CONFIG.endpoint + (query ? "?" + query : ""), { signal: ctl.signal })
      .then(function (r) { return r.json(); })
      .then(function (d) { clearTimeout(t); if (!d || !d.ok) throw new Error((d && d.error) || "bad"); return d; })
      .catch(function (e) { clearTimeout(t); throw e; });
  }
  // The last answer is kept for this browser tab, so a page can show something the moment it opens while the fresh data loads.
  function memGet(k) { try { return JSON.parse(sessionStorage.getItem("tbc:" + k) || "null"); } catch (e) { return null; } }
  function memSet(k, v) { try { sessionStorage.setItem("tbc:" + k, JSON.stringify(v)); } catch (e) {} }
  // The Live tab in the menu only shows while a heat is live (the Live page itself still opens if someone goes straight to it).
  (function liveTab() {
    var links = [].slice.call(document.querySelectorAll('nav a[href="live.html"]')).filter(function (a) { return !a.getAttribute("aria-current"); });
    if (!links.length) return;
    function show(on) { links.forEach(function (a) { a.hidden = !on; }); if ($("homeLive")) $("homeLive").hidden = !on; }
    show(!!memGet("islive"));
    function check() {
      if (document.hidden || !window.TBC || !TBC.configured) return;
      TBC.anyLive().then(function (on) { memSet("islive", !!on); show(!!on); }).catch(function () {});
    }
    window.addEventListener("load", check); setInterval(check, 30000);
    document.addEventListener("visibilitychange", check);
  })();
  function loadingBox(text) {
    var d = el("div", "loading"); d.setAttribute("role", "status");
    var sp = el("span", "spin"); sp.setAttribute("aria-hidden", "true");
    d.appendChild(sp); d.appendChild(document.createTextNode(text)); return d;
  }
  function showLoading(host, text) { host.textContent = ""; var p = el("section", "panel"); p.appendChild(loadingBox(text)); host.appendChild(p); }
  function showMessage(host, text) { host.textContent = ""; var p = el("section", "panel"); p.appendChild(el("p", "hint", text)); host.appendChild(p); }
  // A row of tabs. items: [{id, label, sub}]. Calls onPick(id).
  function tabRow(items, current, label, onPick, cls) {
    var row = el("div", "pills " + (cls || "")); row.setAttribute("role", "group"); row.setAttribute("aria-label", label);
    items.forEach(function (it) {
      var b = el("button", "pill" + (it.id === current ? " on" : ""));
      b.type = "button"; b.setAttribute("aria-pressed", String(it.id === current));
      b.appendChild(el("span", null, it.label));
      if (it.sub) b.appendChild(el("small", null, it.sub));
      b.addEventListener("click", function () { onPick(it.id); });
      row.appendChild(b);
    });
    return row;
  }

  // One heat as a ranked list. Tap a surfer to see every wave; the two counting waves are highlighted.
  function heatList(heat, openNames) {
    var live = heat.status === "live", placings = heat.status === "placings", ol = el("ol", "surfers");
    heat.surfers.forEach(function (s) {
      var li = el("li", "surfer" + (s.rank === 1 ? " lead" : "")), btn = el("button", "surfer-btn");
      btn.type = "button";
      var open = !!openNames[s.name];
      btn.setAttribute("aria-expanded", String(open));
      btn.appendChild(el("span", "rk", s.rank ? String(s.rank) : "–"));
      var who = el("span", "who"); who.appendChild(el("span", "nm", s.name));
      if (live && s.rank === 1 && s.lead != null && heat.surfers.length > 1) who.appendChild(el("small", "note-lead", "Leads by " + score(s.lead)));
      if (live && s.needed != null) who.appendChild(el("small", "note-need", "Needs " + score(s.needed)));
      btn.appendChild(who);
      if (placings) btn.classList.add("no-expand"); else btn.appendChild(el("strong", "tot", s.waves.length || s.total ? score(s.total) : "—"));
      var panel = el("div", "waves"); panel.hidden = !open || placings;
      if (placings) { /* finishing order only: nothing to expand */ }
      else if (!s.waves.length) panel.appendChild(el("span", "wave-empty", "No wave scores yet."));
      else s.waves.forEach(function (w, i) {
        var chip = el("span", "wave" + (s.best.indexOf(i) >= 0 ? " best" : ""));
        chip.appendChild(el("small", null, "W" + (i + 1))); chip.appendChild(document.createTextNode(score(w)));
        if (s.j && s.j[i]) { var jl = el("small", "wj", s.j[i].map(function (x) { return x == null ? "–" : score(x); }).join(" · ")); jl.title = "Each judge's score"; chip.appendChild(jl); }
        panel.appendChild(chip);
      });
      btn.addEventListener("click", function () {
        if (placings) return;
        var now = btn.getAttribute("aria-expanded") !== "true";
        btn.setAttribute("aria-expanded", String(now)); panel.hidden = !now;
        if (now) openNames[s.name] = true; else delete openNames[s.name];
      });
      li.appendChild(btn); li.appendChild(panel); ol.appendChild(li);
    });
    return ol;
  }
  function badge(heat) {
    if (heat.status === "live") return el("span", "badge live", "Live");
    return null;
  }

  /* ---------- talk to Firebase ---------- */
  var NET_ERR = "We could not reach the sign-up system. Check your connection and try again, or message the club on Instagram.";
  var NOT_CONNECTED = "This is not connected yet. Please message the club on Instagram.";
  function fbReady() { return !!(window.TBC && TBC.configured); }

  function afterLoad(fn) { if (document.readyState === "complete") fn(); else window.addEventListener("load", fn); }
  function showMeet() { siteReady = true; renderMeet(); }
  afterLoad(function loadMeet() { // after fb.js has loaded
    if (!$("evTitle")) return;
    if (!fbReady()) return showMeet();
    var timer = setTimeout(showMeet, 4000); // never leave the page blank if the connection is slow
    TBC.fb.getSite().then(function (m) { clearTimeout(timer); if (m) { applySite(m); lsSet("site", m); } }).catch(function () {}).then(showMeet);
  });
  if ($("f-division")) {
    var sel = $("f-division");
    CONFIG.divisions.forEach(function (d) { var o = el("option", null, d); o.value = d; sel.appendChild(o); });
  }
  if ($("divChips")) CONFIG.divisions.forEach(function (d) { $("divChips").appendChild(el("li", null, d)); });
  renderMeet();

  /* ---------- sign-up page ---------- */
  if ($("signupForm")) {
    var fail = function (msg, id) { $("signupError").textContent = msg; if (id) $(id).focus(); return false; };

    $("signupForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      $("signupError").textContent = "";
      if (val("f-name").length < 2) return fail("Enter the rider's full name.", "f-name");
      if (!val("f-division")) return fail("Choose a division.", "f-division");
      if (!EMAIL.test(val("f-email"))) return fail("Enter an email address that works, like name@example.com.", "f-email");
      if (val("f-phone") && digits(val("f-phone")) < 7) return fail("That phone number looks too short. Leave it blank or enter the full number.", "f-phone");
      if (!$("f-board").checked) return fail("Confirm that you ride a shortboard and can catch green waves and compete safely.", "f-board");
      if (val("f-ecname").length < 2) return fail("Enter an emergency contact name.", "f-ecname");
      if (digits(val("f-ecphone")) < 7) return fail("Enter an emergency contact phone number.", "f-ecphone");
      if (!fbReady()) return fail(NOT_CONNECTED);

      var payload = { meet: meetLabel(), name: val("f-name"), division: val("f-division"), email: val("f-email"), phone: val("f-phone"),
        ecName: val("f-ecname"), ecPhone: val("f-ecphone"), notes: val("f-notes") };
      var btn = $("signupBtn"); btn.disabled = true; btn.textContent = "Signing up…";
      try {
        if (!val("f-website")) { // hidden field: only bots fill it in
          var sid = await TBC.signupId(payload.meet, payload.name, payload.email);
          try { await TBC.fb.signup(sid, Object.assign({ created: Date.now() }, payload)); }
          catch (x) { if (x && x.code === "permission-denied") { $("signupError").textContent = "That rider is already signed up for this meet with that email. To change something, cancel below and sign up again."; return; } throw x; }
        }
        var ul = $("doneList"); ul.textContent = "";
        [["Meet", payload.meet], ["Rider", payload.name], ["Division", payload.division]].forEach(function (r) {
          var li = el("li"); li.appendChild(el("strong", null, r[0] + ": ")); li.appendChild(document.createTextNode(r[1])); ul.appendChild(li);
        });
        $("signupOpen").hidden = true; $("signupClosed").hidden = true; $("signupDone").hidden = false; $("signupDone").focus();
      } catch (x) { $("signupError").textContent = NET_ERR; }
      finally { btn.disabled = false; btn.textContent = "Sign up"; }
    });

    $("againBtn").addEventListener("click", function () {
      ["f-name", "f-division", "f-notes"].forEach(function (id) { $(id).value = ""; });
      $("f-board").checked = false;
      $("signupDone").hidden = true; renderMeet(); $("f-name").focus();
    });

    $("cancelForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      var err = $("cancelError"); err.textContent = ""; $("cancelDone").hidden = true;
      var name = val("c-name"), email = val("c-email");
      if (name.length < 2) { err.textContent = "Enter the rider's name exactly as you signed up."; $("c-name").focus(); return; }
      if (!EMAIL.test(email)) { err.textContent = "Enter the email address you signed up with."; $("c-email").focus(); return; }
      if (!fbReady()) { err.textContent = NOT_CONNECTED; return; }
      var btn = $("cancelBtn"); btn.disabled = true;
      try {
        await TBC.fb.cancelSignup(await TBC.signupId(meetLabel(), name, email));
        $("cancelDone").hidden = false;
        $("cancelDone").textContent = "Done. If " + name + " was signed up for " + meetLabel() + " with that email, the sign-up is cancelled.";
        $("c-name").value = ""; $("c-email").value = "";
      } catch (x) { err.textContent = NET_ERR; }
      finally { btn.disabled = false; }
    });
  }

  /* ---------- newsletter page ---------- */
  if ($("newsForm")) {
    $("newsForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      var err = $("newsError"); err.textContent = "";
      var email = val("n-email");
      if (!EMAIL.test(email)) { err.textContent = "Enter an email address that works, like name@example.com."; $("n-email").focus(); return; }
      if (!$("n-consent").checked) { err.textContent = "Tick the box to agree to get emails from the club."; $("n-consent").focus(); return; }
      if (!fbReady()) { err.textContent = NOT_CONNECTED; return; }
      var btn = $("newsBtn"); btn.disabled = true; btn.textContent = "Subscribing…";
      try {
        if (!val("n-website")) { // hidden field: only bots fill it in
          try { await TBC.fb.subscribe(await TBC.subId(email), { name: val("n-name").slice(0, 60), email: email, consent: true, consentText: $("consentText").textContent.trim().slice(0, 300), created: Date.now() }); }
          catch (x) { if (!(x && x.code === "permission-denied")) throw x; /* already subscribed */ }
        }
        $("newsForm").hidden = true; $("newsDone").hidden = false; $("newsDone").textContent = "You are subscribed. We will email " + email + " with club news.";
      } catch (x) { err.textContent = NET_ERR; }
      finally { btn.disabled = false; btn.textContent = "Subscribe"; }
    });

    $("unsubForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      var err = $("unsubError"); err.textContent = ""; $("unsubDone").hidden = true;
      var email = val("u-email");
      if (!EMAIL.test(email)) { err.textContent = "Enter the email address you subscribed with."; $("u-email").focus(); return; }
      if (!fbReady()) { err.textContent = NOT_CONNECTED; return; }
      var btn = $("unsubBtn"); btn.disabled = true;
      try {
        await TBC.fb.unsubscribe(await TBC.subId(email));
        $("unsubDone").hidden = false; $("unsubDone").textContent = "Done. " + email + " will not get any more club emails.";
      } catch (x) { err.textContent = NET_ERR; }
      finally { btn.disabled = false; }
    });
  }
  window.TBC_UI = { el: el, $: $, tabRow: tabRow, heatList: heatList, badge: badge, loadingBox: loadingBox, showLoading: showLoading, showMessage: showMessage,
    fmtDate: fmtDate, shortDate: shortDate, score: score, memGet: memGet, memSet: memSet, getJSON: getJSON, CONFIG: CONFIG, endpointReady: endpointReady };
})();
