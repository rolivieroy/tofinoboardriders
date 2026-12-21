/* Tofino Boardriders Club: shared script for every page. Edit the CONFIG block below. */
(function () {
  "use strict";

  /* ---------- the few things to edit ---------- */
  var CONFIG = {
    divisions: ["U14 Girls", "U14 Boys", "U18 Girls", "U18 Boys", "Open Women", "Open Men", "Masters Women", "Masters Men"],
    // The default meet details; the Admin > Sign-up page tab overrides them.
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
    if ($("wvMeet")) $("wvMeet").textContent = siteReady ? meetLabel() : "Loading…";
    if (!$("evTitle")) return;
    var done = $("signupDone") && !$("signupDone").hidden;
    if ($("signupOpen")) { $("signupOpen").hidden = !siteReady || !meet.signupOpen || done; $("signupClosed").hidden = !siteReady || !!meet.signupOpen || done; }
    if (!siteReady) return;
    $("evTitle").textContent = meet.title || "Club meet";
    $("evDate").textContent = meet.date ? fmtDate(meet.date) : "Date to be announced";
    $("evBeach").textContent = meet.beach || "Beach to be announced";
    $("evTime").textContent = meet.date ? (meet.time || "9:00 am") : "Time to be announced";
    if ($("closedText")) $("closedText").textContent = meet.date ? "Sign-up is on the beach at the start time above. Check Instagram for updates." : "Date to be announced. Check Instagram for updates.";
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
  // The last answer is kept for this browser tab, so a page can show something the moment it opens while the fresh data loads.
  function memGet(k) { try { return JSON.parse(sessionStorage.getItem("tbc:" + k) || "null"); } catch (e) { return null; } }
  function memSet(k, v) { try { sessionStorage.setItem("tbc:" + k, JSON.stringify(v)); } catch (e) {} }
  // The Live tab in the menu only shows while a heat is live (the Live page itself still opens if someone goes straight to it).
  (function liveTab() {
    var links = [].slice.call(document.querySelectorAll('nav a[href="live.html"]'));
    if (!links.length) return;
    function show(on) { links.forEach(function (a) { if (!a.getAttribute("aria-current")) a.hidden = !on; a.classList.toggle("islive", !!on); }); if ($("homeLive")) $("homeLive").hidden = !on; }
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
      var ci = s.color && window.TBC && TBC.colorInfo ? TBC.colorInfo(s.color) : null;
      if (ci) { var sw = el("i", "cdot"); sw.style.background = ci.hex; sw.title = ci.name + " jersey"; btn.appendChild(sw); }
      var who = el("span", "who"); who.appendChild(el("span", "nm", s.name));
      if (ci) who.appendChild(el("small", "cname", ci.name));
      if (live && s.pend) who.appendChild(el("small", "note-pend", "Wave " + s.pend.w + ": " + s.pend.n + " of 4 judges in")); // not the score, only that judges are scoring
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
    if (!$("evTitle") && !$("wvMeet")) return;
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
      if (!fbReady()) return fail(NOT_CONNECTED);

      var payload = { meet: meetLabel(), name: val("f-name"), division: val("f-division"), email: val("f-email"), phone: val("f-phone"), notes: val("f-notes") };
      var btn = $("signupBtn"); btn.disabled = true; btn.textContent = "Signing up…";
      try {
        if (!val("f-website")) { // hidden field: only bots fill it in
          var sid = await TBC.signupId(payload.meet, payload.name, payload.email);
          try { await TBC.fb.signup(sid, Object.assign({ created: Date.now() }, payload)); }
          catch (x) { if (x && x.code === "permission-denied") { $("signupError").textContent = "That rider is already signed up for this meet with that email. To change something, cancel below and sign up again."; return; } throw x; }
        }
        var ul = $("doneList"); ul.textContent = "";
        [["Rider", payload.name], ["Division", payload.division], ["Meet", payload.meet], ["When", [($("evDate") || {}).textContent, ($("evTime") || {}).textContent].filter(Boolean).join(" · ")], ["Where", ($("evBeach") || {}).textContent]].filter(function (r) { return r[1]; }).forEach(function (r) {
          var li = el("li"); li.appendChild(el("strong", null, r[0] + ": ")); li.appendChild(document.createTextNode(r[1])); ul.appendChild(li);
        });
        if ($("wvLink")) $("wvLink").href = "waiver.html?n=" + encodeURIComponent(payload.name);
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

  /* ---------- waiver page ---------- */
  // The wording is the club's paper waiver. If the wording ever changes, change "ver" too: every signed waiver keeps the version it was signed under.
  var WAIVER = {
    ver: "2026-12",
    sections: [
      { h: "Tofino Boardriders: beach sporting event, participant waiver and release", p: [] },
      { h: "Assumption of risk and release", p: [
        "I acknowledge that participation in the Tofino Boardriders beach sporting event involves inherent risks, including but not limited to falls, collisions, contact with other participants, slips and trips, uneven surfaces, ocean and water hazards, waves, currents, weather conditions, equipment-related injuries, and other risks associated with beach and sporting activities.",
        "By signing this waiver, I confirm that I understand and voluntarily accept these risks and agree to participate at my own risk.",
        "To the extent permitted by law, I release and hold harmless Tofino Boardriders, its organizers, volunteers, officials, sponsors, property owners, and their respective directors, officers, employees, and agents from claims, demands, or liability arising from my participation in the event, including injury, loss, or damage, except where such liability cannot legally be excluded.",
        "I agree to follow all event rules and reasonable instructions provided by the event organizers and officials. I understand that I am responsible for determining whether I am physically capable of participating safely."] },
      { h: "Participant age", p: ["I am 19 years of age or older.", "OR: I am under 19 years of age. My parent or legal guardian has reviewed this waiver and provides permission for me to participate."] },
      { h: "Parent or legal guardian: required for participants under 19", p: [
        "I am the parent or legal guardian of the participant named above. I have read and understood this waiver and give permission for the participant to take part in the Tofino Boardriders event. I acknowledge the risks described above and agree to the terms of this waiver on behalf of myself and, to the extent permitted by law, the participant."] }
    ]
  };
  if ($("waiverForm")) {
    var WB = $("wvBody");
    WAIVER.sections.forEach(function (sec) { WB.appendChild(el("h3", "wv-h", sec.h)); sec.p.forEach(function (t) { WB.appendChild(el("p", null, t)); }); });
    var isMinor = function () { return $("w-minor").checked; };
    function syncWho() { $("wAdultBox").hidden = isMinor(); $("wMinorBox").hidden = !isMinor(); $("wReadText").textContent = isMinor() ? "I am the parent or legal guardian. I have read and understood this waiver and I agree to it for myself and for the rider(s) named above." : "I have read and understood this waiver and I agree to it."; }
    $("w-adult").addEventListener("change", syncWho); $("w-minor").addEventListener("change", syncWho);
    var kids = $("wKids");
    function addKid(v) {
      if (kids.children.length >= 5) return;
      var w = el("div", "field"), l = el("label", null, "Rider under 19 " + (kids.children.length + 1) + ": full name"), i = el("input"); i.type = "text"; i.className = "wkid"; i.autocomplete = "off"; if (v) i.value = v;
      l.htmlFor = i.id = "w-kid" + (kids.children.length + 1); w.appendChild(l); w.appendChild(i); kids.appendChild(w);
      $("wAddKid").hidden = kids.children.length >= 5;
    }
    addKid(); $("wAddKid").addEventListener("click", function () { addKid(); kids.lastChild.querySelector("input").focus(); });
    var qn = (new URLSearchParams(location.search).get("n") || "").slice(0, 60);
    if (qn) { $("w-name").value = qn; kids.firstChild.querySelector("input").value = qn; }

    var pad = $("sigPad"), pctx = pad.getContext("2d"), padDown = false, padLast = null, padPts = 0;
    function padClear() { pctx.fillStyle = "#fff"; pctx.fillRect(0, 0, pad.width, pad.height); pctx.strokeStyle = "#0D2230"; pctx.lineWidth = 4; pctx.lineCap = "round"; pctx.lineJoin = "round"; padPts = 0; }
    function padPos(e) { var r = pad.getBoundingClientRect(); return { x: (e.clientX - r.left) * pad.width / r.width, y: (e.clientY - r.top) * pad.height / r.height }; }
    padClear();
    pad.addEventListener("pointerdown", function (e) { e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch (x) {} padDown = true; padLast = padPos(e); pctx.beginPath(); pctx.moveTo(padLast.x, padLast.y); pctx.lineTo(padLast.x + 0.1, padLast.y + 0.1); pctx.stroke(); padPts++; });
    pad.addEventListener("pointermove", function (e) { if (!padDown) return; e.preventDefault(); var p = padPos(e); pctx.beginPath(); pctx.moveTo(padLast.x, padLast.y); pctx.lineTo(p.x, p.y); pctx.stroke(); padLast = p; padPts++; });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { pad.addEventListener(n, function () { padDown = false; }); });
    $("sigClear").addEventListener("click", padClear);
    function contactOk(v) { return EMAIL.test(v) || digits(v) >= 7; }

    $("waiverForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      var err = $("waiverError"); err.textContent = "";
      var fail2 = function (m, id) { err.textContent = m; if (id) $(id).focus(); return false; };
      var rows = [], signer, rel, contact;
      if (isMinor()) {
        signer = val("w-parent"); rel = val("w-rel"); contact = val("w-contact2");
        if (signer.length < 2) return fail2("Enter your full name (the parent or legal guardian).", "w-parent");
        if (rel.length < 2) return fail2("Enter your relationship to the rider, like mother, father or guardian.", "w-rel");
        if (!contactOk(contact)) return fail2("Enter a phone number or email address we can reach you on.", "w-contact2");
        Array.prototype.forEach.call(kids.querySelectorAll("input"), function (i) { var v = i.value.replace(/\s+/g, " ").trim(); if (v) rows.push(v); });
        if (!rows.length || rows.some(function (v) { return v.length < 2; })) return fail2("Enter the full name of each rider under 19.", "w-kid1");
      } else {
        signer = val("w-name").replace(/\s+/g, " "); rel = "Self"; contact = val("w-contact");
        if (signer.length < 2) return fail2("Enter the rider's full name.", "w-name");
        if (!contactOk(contact)) return fail2("Enter a phone number or email address we can reach you on.", "w-contact");
        rows.push(signer);
      }
      if (!$("w-read").checked) return fail2("Tick the box to say you have read and agree to the waiver.", "w-read");
      if (padPts < 6) return fail2("Draw your signature in the box.", null);
      if (!siteReady) return fail2("Still loading the meet details. Wait a moment and try again.");
      if (!fbReady()) return fail2(NOT_CONNECTED);
      var sig = pad.toDataURL("image/png");
      if (sig.length > 55000) return fail2("That signature is too detailed. Clear it and sign again more simply.");
      var now = Date.now(), minor = isMinor(), label = meetLabel();
      var docs = rows.map(function (r, n) { return { meet: label, rider: r.slice(0, 60), minor: minor, signer: signer.slice(0, 60), relation: rel.slice(0, 40), contact: contact.slice(0, 100), sig: sig, ver: WAIVER.ver, created: now + n }; });
      var btn = $("waiverBtn"); btn.disabled = true; btn.textContent = "Signing…";
      try {
        if (!val("w-website")) await TBC.fb.addWaivers(docs); // hidden field: only bots fill it in
        var ul = $("waiverList"); ul.textContent = "";
        [["Meet", label], [minor ? "Riders" : "Rider", rows.join(", ")], [minor ? "Signed by" : "Signed", signer]].forEach(function (r) { var li = el("li"); li.appendChild(el("strong", null, r[0] + ": ")); li.appendChild(document.createTextNode(r[1])); ul.appendChild(li); });
        $("waiverForm").hidden = true; $("waiverDone").hidden = false; $("waiverDone").focus();
      } catch (x) { err.textContent = NET_ERR; }
      finally { btn.disabled = false; btn.textContent = "Sign waiver"; }
    });
    $("waiverAgain").addEventListener("click", function () {
      ["w-name", "w-contact", "w-parent", "w-rel", "w-contact2"].forEach(function (id) { $(id).value = ""; });
      kids.textContent = ""; addKid(); $("w-read").checked = false; padClear(); $("waiverError").textContent = "";
      $("waiverDone").hidden = true; $("waiverForm").hidden = false; syncWho(); window.scrollTo(0, 0);
    });
    syncWho();
  }
  // Instagram and other in-app browsers can stop the site from loading: ask people to open it in their normal browser.
  (function () {
    var ua = navigator.userAgent || "";
    if (!/Instagram|FBAN|FBAV|FB_IAB|TikTok|Snapchat|MicroMessenger|Line\//i.test(ua)) return;
    try { if (sessionStorage.getItem("tbc:ibx")) return; } catch (e) {}
    function build() {
      var bar = document.createElement("div"); bar.className = "inapp"; bar.setAttribute("role", "region"); bar.setAttribute("aria-label", "Open in your browser");
      var t = document.createElement("p"); t.innerHTML = "<strong>For the best experience, open this page in your browser.</strong> ";
      var android = /Android/i.test(ua), how = document.createElement("span");
      how.textContent = android ? "Tap the menu (⋮ or ⋯), then Open in Chrome / Open in browser." : "Tap the menu (⋯) or the compass icon, then Open in Safari / Open in browser.";
      t.appendChild(how); bar.appendChild(t);
      var row = document.createElement("div"); row.className = "inapp-row";
      if (android) { var a = document.createElement("a"); a.className = "btn small"; a.textContent = "Open in Chrome";
        a.href = "intent://" + location.host + location.pathname + location.search + "#Intent;scheme=https;package=com.android.chrome;end"; row.appendChild(a); }
      var c = document.createElement("button"); c.type = "button"; c.className = "ghost small"; c.textContent = "Copy link";
      c.addEventListener("click", function () { var u = location.href; (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { c.textContent = "Copied. Paste it in your browser"; }, function () { c.textContent = "Press and hold the address to copy"; }); });
      row.appendChild(c);
      var x = document.createElement("button"); x.type = "button"; x.className = "ghost small"; x.textContent = "Dismiss";
      x.addEventListener("click", function () { bar.remove(); try { sessionStorage.setItem("tbc:ibx", "1"); } catch (e) {} }); row.appendChild(x);
      bar.appendChild(row); document.body.insertBefore(bar, document.body.firstChild);
    }
    if (document.body) build(); else document.addEventListener("DOMContentLoaded", build);
  })();
  window.TBC_UI = { el: el, $: $, tabRow: tabRow, heatList: heatList, badge: badge, loadingBox: loadingBox, showLoading: showLoading, showMessage: showMessage,
    fmtDate: fmtDate, shortDate: shortDate, score: score, WAIVER: WAIVER, memGet: memGet, memSet: memSet, CONFIG: CONFIG };
})();
