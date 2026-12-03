/* Tofino Boardriders Club: Results, Live and Score entry pages, on Firebase. Needs site.js (UI helpers) and fb.js (database). */
(function () {
  "use strict";
  var U = window.TBC_UI, T = window.TBC;
  if (!U || !T) return;
  var $ = U.$, el = U.el, tabRow = U.tabRow, score = U.score, fmtDate = U.fmtDate, shortDate = U.shortDate;
  var showMessage = U.showMessage, showLoading = U.showLoading, loadingBox = U.loadingBox, heatList = U.heatList, badge = U.badge;
  var F = T.fb;

  function byDate(a, b) { return a.dateISO < b.dateISO ? 1 : a.dateISO > b.dateISO ? -1 : 0; }

  /* ---------- Results: meet > division > heat ---------- */
  if ($("resultsList")) (function () {
    var host = $("resultsList"), st = { meet: "", div: "", heat: "" }, open = {};
    var fbMeets = null, meets = [], stops = {};
    if (!T.configured) return showMessage(host, "Results are not connected yet.");
    showLoading(host, "Loading results…");

    function merge() {
      var have = {}, out = [];
      (fbMeets || []).forEach(function (m) { have[m.date] = true; out.push(m._v = Object.assign(m._v || {}, { key: m.id, id: m.id, dateISO: m.date, title: m.title || "Club meet", beach: m.beach || "", status: m.status })); });
      out.sort(byDate); meets = out;
      meets.forEach(function (m) { if (m.status !== "closed") load(m); }); // an open meet only shows once it has scores, so we need to look
    }
    function shown() { return meets.filter(function (m) { return m.status === "closed" || (m.divisions && m.divisions.length); }); }
    // Opening a meet loads it: a closed meet is one saved document, an open one is followed live.
    function load(m) {
      if (m.divisions || m.loading || m.failed) return;
      m.loading = true;
      if (m.status === "closed") {
        F.getSnap(m.id).then(function (s) { if (!s) throw new Error("none"); m.divisions = s.divisions; m.loading = false; redraw(m); })
          .catch(function () { m.loading = false; m.failed = true; redraw(m); });
      } else {
        var meetDoc = (fbMeets || []).filter(function (x) { return x.id === m.id; })[0] || {};
        stops[m.id] = F.listenHeats(m.id, function (heats, pend, err) {
          if (err) { m.loading = false; m.failed = true; return redraw(m); }
          m.divisions = T.publicMeet(Object.assign({ id: m.id }, meetDoc), heats).divisions; m.loading = false; m.live = true; redraw(m);
        });
      }
    }
    function redraw() { draw(); }
    function draw() {
      host.textContent = "";
      var list = shown();
      if (!list.length) return showMessage(host, meets.some(function (x) { return !x.divisions && !x.failed; }) ? "Loading results…" : "No results posted yet.");
      var m = null, i;
      for (i = 0; i < list.length; i++) if (list[i].dateISO === st.meet) m = list[i];
      if (!m) { m = list[0]; st.meet = m.dateISO; st.div = ""; st.heat = ""; }
      var box = el("section", "panel");
      box.appendChild(el("p", "level", "Meet"));
      box.appendChild(tabRow(list.map(function (x) { return { id: x.dateISO, label: x.title, sub: shortDate(x.dateISO) }; }), st.meet, "Meets",
        function (id) { st.meet = id; st.div = ""; st.heat = ""; draw(); }));
      box.appendChild(el("p", "when", [fmtDate(m.dateISO), m.beach].filter(Boolean).join(" · ")));
      if (!m.divisions) {
        load(m);
        if (m.failed) {
          box.appendChild(el("p", "err", "We could not load this meet."));
          var rb = el("button", "ghost small", "Try again"); rb.type = "button"; rb.addEventListener("click", function () { m.failed = false; draw(); }); box.appendChild(rb);
        } else box.appendChild(loadingBox("Loading results…"));
        return host.appendChild(box);
      }
      var d = null;
      for (i = 0; i < m.divisions.length; i++) if (m.divisions[i].name === st.div) d = m.divisions[i];
      if (!d) { d = m.divisions[0]; st.div = d ? d.name : ""; st.heat = ""; }
      if (!d) { box.appendChild(el("p", "hint", "No scores in this meet yet.")); return host.appendChild(box); }
      var h = null;
      for (i = 0; i < d.heats.length; i++) if (d.heats[i].heat === st.heat) h = d.heats[i];
      if (!h) { h = d.heats[0]; st.heat = h.heat; }
      box.appendChild(el("p", "level", "Category"));
      box.appendChild(tabRow(m.divisions.map(function (x) { return { id: x.name, label: x.name }; }), st.div, "Categories", function (id) { st.div = id; st.heat = ""; draw(); }));
      box.appendChild(el("p", "level", "Heat"));
      box.appendChild(tabRow(d.heats.map(function (x) { return { id: x.heat, label: x.heat }; }), st.heat, "Heats", function (id) { st.heat = id; draw(); }, "heats"));
      var title = el("h3", "heat-title", d.name + " · " + h.heat), b = badge(h); if (b) title.appendChild(b);
      box.appendChild(title);
      box.appendChild(heatList(h, open));
      if (h.status !== "placings") box.appendChild(el("p", "legend", "Best two waves (highlighted) are added for the heat score."));
      host.appendChild(box);
    }
    F.listenMeets({}, function (list, err) {
      if (err && !fbMeets) { fbMeets = []; }
      else if (list) fbMeets = list;
      merge(); draw();
    });
  })();

  /* ---------- Live ---------- */
  if ($("liveList")) (function () {
    var host = $("liveList"), pick = "", meets = [], open = {}, stopHeats = null, snapFor = "", heatsMap = null, curId = "", errored = false;
    if (!T.configured) return showMessage(host, "Live scores are not connected yet.");
    showLoading(host, "Loading scores…");
    function chooseMeet() {
      var today = new Date(), ymd = today.getFullYear() + "-" + ("0" + (today.getMonth() + 1)).slice(-2) + "-" + ("0" + today.getDate()).slice(-2);
      var m = null, i;
      if (pick) for (i = 0; i < meets.length; i++) if (meets[i].date === pick) m = meets[i];
      if (!m) for (i = 0; i < meets.length; i++) if (meets[i].live) { m = meets[i]; break; }
      if (!m) for (i = 0; i < meets.length; i++) if (meets[i].date <= ymd) { m = meets[i]; break; }
      return m || meets[meets.length - 1] || null;
    }
    function heatsOf(m) {
      if (!m) return [];
      if (m.status === "closed") return flat(m._snap);
      if (!heatsMap) return [];
      return Object.keys(heatsMap).map(function (id) { return T.heatView(id, heatsMap[id], m.min || T.MIN_JUDGES, 0); })
        .sort(function (a, b) { return (a.di - b.di) || (a.hi - b.hi); }).map(T.publicHeat).filter(Boolean);
    }
    function flat(snap) { var out = []; (snap || []).forEach(function (d) { d.heats.forEach(function (h) { out.push(h); }); }); return out; }
    function stamp() { if ($("liveStamp")) $("liveStamp").textContent = errored ? "Connection lost. Retrying…" : "Updated " + new Date().toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", second: "2-digit" }); }
    function follow(m) { // listen to this meet's heats (or load its saved copy)
      if (!m || curId === m.id) return;
      curId = m.id; heatsMap = null; if (stopHeats) stopHeats(); stopHeats = null;
      if (m.status === "closed") { F.getSnap(m.id).then(function (s) { if (curId === m.id) { m._snap = s ? s.divisions : []; draw(); } }).catch(function () { m._snap = []; draw(); }); }
      else stopHeats = F.listenHeats(m.id, function (map, p, err) { errored = !!err; if (map) heatsMap = map; draw(); });
    }
    function draw() {
      var m = chooseMeet();
      if (m) { pick = m.date; follow(m); }
      host.textContent = "";
      if (!m) return showMessage(host, "No heats yet. Scores appear here as soon as the judges start.");
      if ($("liveTitle")) $("liveTitle").textContent = [m.title, shortDate(m.date), m.beach].filter(Boolean).join(" · ");
      var heats = heatsOf(m);
      if (meets.length > 1) {
        var p = el("div", "panel dates");
        p.appendChild(tabRow(meets.map(function (x) { return { id: x.date, label: shortDate(x.date) }; }), m.date, "Meet dates", function (id) { pick = id; draw(); }));
        host.appendChild(p);
      }
      if (!heats.length) { stamp(); return host.appendChild(el("p", "hint idle", "No heats yet. Scores appear here as soon as the judges start.")); }
      var live = heats.filter(function (h) { return h.status === "live"; }), rest = heats.filter(function (h) { return h.status !== "live"; });
      if (live.length) host.appendChild(el("h2", "section-title", "In the water now"));
      live.forEach(function (h) { host.appendChild(card(h)); });
      if (!live.length) host.appendChild(el("p", "hint idle", "No heat is live right now. Showing the latest results."));
      if (rest.length) { host.appendChild(el("h2", "section-title", "Finished heats")); rest.forEach(function (h) { host.appendChild(card(h)); }); }
      stamp();
    }
    function card(h) {
      var c = el("section", "panel heatcard" + (h.status === "live" ? " is-live" : "")), t = el("h3", "heat-title", h.division + " · " + h.heat), b = badge(h);
      if (b) t.appendChild(b);
      c.appendChild(t); c.appendChild(heatList(h, open)); return c;
    }
    F.listenMeets({ limit: 8 }, function (list, err) { errored = !!err; if (list) meets = list; draw(); });
  })();

  /* ---------- Score entry ---------- */
  if ($("judgeApp")) (function () {
    var host = $("judgeApp");
    if (!T.configured) return showMessage(host, "The scoring system is not connected yet.");
    var me = null, seat = 0, role = "judge", meets = [], pick = { meet: "", div: "", heat: "" }, heats = null, stopHeats = null, curMeet = "";
    var pending = 0, busy = false, editing = null, focusId = "", note = "", noteBad = false, form = null, confirmClose = false, confirmDel = false;
    var seatPicked = false;
    try { var sm = /[?&]seat=([1-4])\b/.exec(location.search); if (sm) { seat = parseInt(sm[1], 10); seatPicked = true; } } catch (e) {}
    var SAVE_ERR = "Not saved. Check your connection and try again.";
    var adding = null, addErr = "", advMsg = "", solo = false; // solo: one device is the whole panel (for testing); its scores count as the official ones straight away
    function seatName() { return solo ? "Solo (testing)" : "Judge " + seat + (seat === 1 ? " (head judge)" : ""); }
    function isHead() { return seat === 1; }
    function setTitle() { try { document.title = (me ? "Judge " + seat : "Judges") + " · Tofino Boardriders Club"; } catch (e) {} }
    function statusLabel(s) { return s === "live" ? "Live" : s === "complete" ? "Finished" : s === "closed" ? "Closed" : ""; }
    function stamp() { return "Saved " + new Date().toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", second: "2-digit" }) + (advMsg ? " · " + advMsg : ""); }
    function r2(n) { return Math.round(n * 100) / 100; }
    function msg(e) { var c = e && e.code; return c === "permission-denied" ? "You do not have permission for that." : SAVE_ERR; }

    /* -- login -- */
    function showLogin(m) {
      host.textContent = "";
      var p = el("section", "panel"), f = el("form", "stack"); f.noValidate = true;
      p.appendChild(el("h2", null, "Judges"));
      p.appendChild(el("p", "sub", "Choose who you are, then enter the code from the organizer. Solo is for testing on your own: your scores count straight away."));
      p.appendChild(el("p", "level", "Log in as"));
      p.appendChild(tabRow([{ id: "1", label: "Judge 1", sub: "head judge" }, { id: "2", label: "Judge 2" }, { id: "3", label: "Judge 3" }, { id: "4", label: "Judge 4" }, { id: "solo", label: "Solo", sub: "testing" }],
        seatPicked ? (solo ? "solo" : String(seat)) : "", "Log in as", function (id) {
          var typed = ($("j-code") || {}).value || ""; solo = id === "solo"; seat = solo ? 1 : parseInt(id, 10); seatPicked = true; showLogin(""); $("j-code").value = typed; $("j-code").focus();
        }));
      var fld = el("div", "field"), lb = el("label", null, "Judges' code"); lb.setAttribute("for", "j-code");
      var inp = el("input"); inp.type = "password"; inp.id = "j-code"; inp.autocomplete = "off"; inp.setAttribute("autocapitalize", "off");
      fld.appendChild(lb); fld.appendChild(inp);
      var err = el("p", "err", m || ""); err.setAttribute("role", "alert");
      var btn = el("button", null, "Log in"); btn.type = "submit";
      f.appendChild(fld); f.appendChild(err); f.appendChild(btn); p.appendChild(f); host.appendChild(p);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!seatPicked) { err.textContent = "Tap Judge 1, 2, 3, 4 or Solo first."; return; }
        if (!inp.value) { err.textContent = "Enter the code."; return; }
        btn.disabled = true; btn.textContent = "Checking…";
        F.login(inp.value, seat, false).then(function (m2) {
          if (!m2) { err.textContent = "That code is not right."; btn.disabled = false; btn.textContent = "Log in"; return; }
          enter(m2);
        });
      });
      inp.focus();
    }
    function enter(m) {
      me = m; seat = m.seat; role = m.role; solo = solo && seat === 1; try { sessionStorage.setItem("tbc:solo", solo ? "1" : ""); } catch (e) {} setTitle();
      try { history.replaceState(null, "", "?seat=" + seat); } catch (e) {}
      F.listenMeets({}, function (list) { if (list) meets = list; refresh(); });
      refresh();
    }
    function logout() {
      F.logout().then(function () { me = null; solo = false; seatPicked = false; seat = 0; if (stopHeats) stopHeats(); stopHeats = null; curMeet = ""; heats = null; setTitle(); try { history.replaceState(null, "", location.pathname); } catch (e) {} showLogin(""); });
    }

    /* -- what is on screen: always built from the latest data -- */
    function openMeets() { return meets.filter(function (m) { return m.status !== "closed"; }); }
    function views() { // the heats of the picked meet, as judges see them
      var m = meetById(pick.meet); if (!m || !heats) return [];
      return Object.keys(heats).map(function (id) { return T.heatView(id, heats[id], m.min || T.MIN_JUDGES, seat); })
        .sort(function (a, b) { return (a.di - b.di) || (a.hi - b.hi); });
    }
    function meetById(id) { for (var i = 0; i < meets.length; i++) if (meets[i].id === id) return meets[i]; return null; }
    function judgeView(v) { // a judge sees their own scores in the chips; the totals still come from the official waves
      v.surfers.forEach(function (s) { s.official = s.waves.length; if (seat >= 1) s.waves = s.mine || []; });
      return v;
    }
    function currentHeat() { var vs = views(); for (var i = 0; i < vs.length; i++) if (vs[i].id === pick.heat) return judgeView(vs[i]); return null; }
    function divisionsOf(vs) {
      var out = [], idx = {};
      vs.forEach(function (v) { var d = idx[v.division]; if (!d) { d = idx[v.division] = { name: v.division, di: v.di, heats: [] }; out.push(d); } d.heats.push(v); });
      return out;
    }
    function follow() { // listen to the picked meet's heats
      if (curMeet === pick.meet) return;
      curMeet = pick.meet; heats = null; if (stopHeats) stopHeats(); stopHeats = null;
      if (!pick.meet) return;
      var mine = pick.meet;
      stopHeats = F.listenHeats(mine, function (map, hasPending, err) { if (mine !== curMeet) return; if (map) heats = map; if (err) { note = "Connection problem. Scores show again once it is back."; noteBad = true; } refresh(); });
    }
    function refresh() { // new data arrived: redraw, but never wipe something being typed
      if (!me) return;
      if (form) return;
      var a = document.activeElement && document.activeElement.id;
      if (a && /^(jTool|jDelete)$/.test(a)) { renderHeat(); return; }
      draw();
    }

    function draw() {
      host.textContent = "";
      var bar = el("div", "jbar"), who = el("span", "jwho" + (seat ? " seat" + seat : ""), seatName()), acts = el("span", "jacts");
      var nb = el("button", "ghost small", "New meet"); nb.type = "button"; nb.addEventListener("click", function () { form = { mode: "new" }; draw(); });
      var out = el("button", "ghost small", "Log out"); out.type = "button"; out.addEventListener("click", logout);
      if (isHead()) acts.appendChild(nb); acts.appendChild(out); bar.appendChild(who); bar.appendChild(acts); host.appendChild(bar);
      if (form) return drawForm();
      setTitle();
      var open = openMeets();
      if (!open.length) {
        var none = el("section", "panel"); none.appendChild(el("p", "hint", meets.length ? (isHead() ? "No open meets. Tap New meet to create one." : "No open meets yet. Judge 1 creates the meet.") : "Loading…"));
        host.appendChild(none);
        return;
      }
      var m = meetById(pick.meet);
      if (!m || m.status === "closed") { m = open[0]; pick.meet = m.id; pick.div = ""; pick.heat = ""; }
      follow();
      var vs = views();
      if (!heats) { var l = el("section", "panel"); l.appendChild(loadingBox("Loading meet…")); host.appendChild(l); return; }
      var divs = divisionsOf(vs), i;
      var d = null; for (i = 0; i < divs.length; i++) if (divs[i].name === pick.div) d = divs[i];
      if (!d) { d = divs[0]; pick.div = d ? d.name : ""; pick.heat = ""; }
      if (!d) { var e0 = el("section", "panel"); e0.appendChild(el("p", "hint", "This meet has no heats.")); host.appendChild(e0); return; }
      var h = null; for (i = 0; i < d.heats.length; i++) if (d.heats[i].id === pick.heat) h = d.heats[i];
      if (!h) { h = d.heats[0]; pick.heat = h.id; }

      var box = el("section", "panel");
      if (open.length > 1) {
        box.appendChild(el("p", "level", "Meet"));
        box.appendChild(tabRow(open.map(function (x) { return { id: x.id, label: x.title, sub: shortDate(x.date) }; }), pick.meet, "Meets", function (id) { pick.meet = id; pick.div = ""; pick.heat = ""; editing = null; draw(); }));
        box.appendChild(el("p", "when", [fmtDate(m.date), m.beach].filter(Boolean).join(" · ")));
      } else box.appendChild(el("p", "when", [m.title, fmtDate(m.date), m.beach].filter(Boolean).join(" · ")));
      if (isHead()) { var eb = el("button", "ghost small", "Edit meet details"); eb.type = "button"; eb.addEventListener("click", function () { form = { mode: "edit" }; draw(); }); box.appendChild(eb); }
      box.appendChild(el("p", "level", "Category"));
      box.appendChild(tabRow(divs.map(function (x) { return { id: x.name, label: x.name }; }), pick.div, "Categories", function (id) { pick.div = id; pick.heat = ""; editing = null; adding = null; draw(); }));
      if (isHead()) box.appendChild(addBar("division", "Add division", divs, d));
      box.appendChild(el("p", "level", "Heat"));
      box.appendChild(tabRow(d.heats.map(function (x) { return { id: x.id, label: x.heat, sub: [x.surfers.length + " surfers", statusLabel(x.status)].filter(Boolean).join(" · ") }; }), pick.heat, "Heats", function (id) { pick.heat = id; editing = null; adding = null; confirmClose = false; confirmDel = false; draw(); }, "heats"));
      if (isHead()) box.appendChild(addBar("heat", "Add heat", divs, d));
      host.appendChild(box);
      var area = el("div", null); area.id = "jHeat"; host.appendChild(area);
      renderHeat();
    }

    // Judge 1 (and Solo) can add a division or a heat on the day, in case the organizer did not create it.
    function addBar(kind, label, divs, d) {
      var wrap = el("div", "jadd2");
      function save(v) { // adds a division or a heat; returns false (with a message) when the name is not allowed
        var low = v.toLowerCase();
        if (v.length < 2) { addErr = "Enter a name."; return false; }
        if (kind === "division") {
          if (divs.some(function (x) { return x.name.toLowerCase() === low; })) { addErr = "There is already a division with that name."; return false; }
          var di = divs.reduce(function (a, x) { return Math.max(a, x.di); }, 0) + 1; pick.div = v; pick.heat = "";
          track(F.addDivision(pick.meet, v, di));
        } else {
          if (d.heats.some(function (x) { return x.heat.toLowerCase() === low; })) { addErr = "This division already has a heat with that name."; return false; }
          var std = -1; T.HEATS.forEach(function (h, k) { if (h.toLowerCase() === low) std = k; });
          track(F.addHeat(pick.meet, d.name, d.di, v, std >= 0 ? std : d.heats.reduce(function (a, x) { return Math.max(a, x.hi); }, 0) + 1));
        }
        return true;
      }
      var missing = kind === "heat" ? T.HEATS.filter(function (h) { return !d.heats.some(function (x) { return x.heat.toLowerCase() === h.toLowerCase(); }); }) : [];
      if (adding !== kind) { // the missing standard heats are always one tap away
        var row = el("div", "jrow");
        missing.forEach(function (h) { var hb = el("button", "ghost small", "+ " + h); hb.type = "button"; hb.addEventListener("click", function () { save(h); draw(); }); row.appendChild(hb); });
        var b = el("button", "ghost small", kind === "heat" ? "+ Other heat" : label); b.type = "button"; b.addEventListener("click", function () { adding = kind; addErr = ""; draw(); }); row.appendChild(b);
        wrap.appendChild(row); return wrap;
      }
      var f = el("form", "jrow"); f.noValidate = true;
      var i = el("input", "jinput"); i.type = "text"; i.autocomplete = "off"; i.setAttribute("aria-label", label); i.placeholder = kind === "heat" ? "Or type another heat name" : "Division name";
      var go = el("button", null, "Add"), cn = el("button", "ghost", "Cancel"); go.type = "submit"; cn.type = "button";
      cn.addEventListener("click", function () { adding = null; draw(); });
      f.appendChild(i); f.appendChild(go); f.appendChild(cn); wrap.appendChild(f);
      if (addErr) wrap.appendChild(el("p", "err", addErr));
      f.addEventListener("submit", function (e) {
        e.preventDefault(); if (save(i.value.replace(/\s+/g, " ").trim().slice(0, 40))) adding = null; draw();
      });
      setTimeout(function () { i.focus(); }, 0);
      return wrap;
    }
    function drawForm() {
      var edit = form.mode === "edit", m = edit ? meetById(pick.meet) : null;
      var p = el("section", "panel"), f = el("form", "stack"); f.noValidate = true;
      p.appendChild(el("h2", null, edit ? "Edit meet details" : "New meet"));
      p.appendChild(el("p", "sub", edit ? "Changing these updates the whole meet." : "This creates a meet with every division and heat ready to fill in."));
      function field(id, label, type, value, ph) {
        var w = el("div", "field"), lb = el("label", null, label); lb.setAttribute("for", id);
        var i = el("input"); i.type = type; i.id = id; i.value = value || ""; i.autocomplete = "off"; if (ph) i.placeholder = ph;
        w.appendChild(lb); w.appendChild(i); f.appendChild(w); return i;
      }
      var fn = field("m-name", "Meet name", "text", m ? m.title : "", "For example: December meet");
      var fd = field("m-date", "Date", "date", m ? m.date : "");
      var fb = field("m-beach", "Beach", "text", m ? m.beach : "", "For example: Cox");
      var err = el("p", "err", ""); err.setAttribute("role", "alert"); f.appendChild(err);
      var row = el("div", "row"), ok = el("button", null, edit ? "Save changes" : "Create meet"); ok.type = "submit";
      var cn = el("button", "ghost", "Cancel"); cn.type = "button"; cn.addEventListener("click", function () { form = null; draw(); });
      row.appendChild(ok); row.appendChild(cn); f.appendChild(row); p.appendChild(f); host.appendChild(p);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var title = fn.value.replace(/\s+/g, " ").trim().slice(0, 40);
        if (title.length < 2) { err.textContent = "Enter the meet name."; fn.focus(); return; }
        if (!T.dateOk(fd.value)) { err.textContent = "Pick the meet date."; fd.focus(); return; }
        ok.disabled = true; cn.disabled = true; ok.textContent = "Saving…";
        var info = { title: title, date: fd.value, beach: fb.value.replace(/\s+/g, " ").trim().slice(0, 60) };
        (edit ? F.updateMeet(pick.meet, info).then(function () { return pick.meet; }) : F.createMeet(info)).then(function (id) {
          pick.meet = id; pick.div = ""; pick.heat = ""; form = null; draw();
        }).catch(function (e2) { err.textContent = msg(e2); ok.disabled = false; cn.disabled = false; ok.textContent = edit ? "Save changes" : "Create meet"; });
      });
      fn.focus();
    }

    /* -- saving: shows at once (the database applies it locally), the note says when it reached the server -- */
    function track(p) {
      pending++; note = "Saving…"; noteBad = false;
      p.then(function () { pending--; if (!pending) { note = stamp(); noteBad = false; if ($("jHeat")) renderHeat(); } })
        .catch(function (e) { pending--; note = "A change did not save. " + msg(e); noteBad = true; if ($("jHeat")) renderHeat(); });
      return p;
    }
    function ids() { return { m: pick.meet, h: pick.heat }; }
    function saveWaves(s, arr, focus) {
      editing = null; focusId = focus || "";
      track(F.setScores(pick.meet, pick.heat, seat, s.id, arr));
      if (solo) track(F.setOverride(pick.meet, pick.heat, s.id, arr.slice())); // solo: this one score is the official one
    }
    function setAllJudges(s, i, n) {
      var cur = ((heats[pick.heat].ov || {})[s.id] || []).slice(); while (cur.length < 15) cur.push(null);
      cur[i] = n; editing = null; track(F.setOverride(pick.meet, pick.heat, s.id, cur));
    }
    function anyLive(exceptId, newStatus) {
      return views().some(function (v) { return (v.id === exceptId ? newStatus : v.status) === "live"; });
    }
    function saveStatus(x) {
      var h = pick.heat, m = pick.meet;
      advMsg = "";
      track(F.setStatus(m, h, x).then(function () { return F.setLive(m, anyLive(h, x)); }).then(function () {
        var mt = meetById(m), plan = heats && heats[h] ? T.advancePlan(heats, (mt && mt.min) || T.MIN_JUDGES, heats[h].division || "", h, x) : null;
        if (!plan) return;
        return (plan.writes.length ? F.advance(m, plan.writes) : Promise.resolve()).then(function () {
          advMsg = (plan.writes.length ? "Moved " + plan.writes.length + " riders up to " + plan.to.join(", ") + "." : "") + (plan.skipped.length ? " " + plan.skipped.join(", ") + " has already started, so nobody was added." : "");
        });
      }));
    }
    function addSurfer(raw) {
      var h = currentHeat(), name = raw.replace(/\s+/g, " ").trim().slice(0, 40);
      focusId = "jAddName";
      if (name.length < 2) { note = "Enter the surfer's name."; noteBad = true; return renderHeat(); }
      for (var i = 0; i < h.surfers.length; i++) if (h.surfers[i].name.toLowerCase() === name.toLowerCase()) { note = "That name is already in this heat."; noteBad = true; return renderHeat(); }
      track(F.addSurfer(pick.meet, pick.heat, T.newId(), name, Date.now()));
    }
    function saveName(s, raw) {
      var h = currentHeat(), name = raw.replace(/\s+/g, " ").trim().slice(0, 40);
      if (name.length < 2) { note = "Enter the surfer's name."; noteBad = true; focusId = "jn-" + s.id; return renderHeat(); }
      for (var i = 0; i < h.surfers.length; i++) if (h.surfers[i] !== s && h.surfers[i].name.toLowerCase() === name.toLowerCase()) { note = "That name is already in this heat."; noteBad = true; focusId = "jn-" + s.id; return renderHeat(); }
      editing = null; track(F.renameSurfer(pick.meet, pick.heat, s.id, name));
    }
    function removeSurfer(s) { editing = null; track(F.removeSurfer(pick.meet, pick.heat, s.id)); }

    /* -- the heat -- */
    function parseScore(t) { var n = parseFloat(String(t).replace(",", ".")); return (!isFinite(n) || n < 0 || n > 10) ? null : Math.round(n * 100) / 100; }
    function bestIdx(w) { return w.map(function (x, i) { return i; }).sort(function (a, b) { return (w[b] - w[a]) || (a - b); }).slice(0, 2); }
    function btn(label, cls, onClick) { var b = el("button", cls || "", label); b.type = "button"; b.disabled = busy; b.addEventListener("click", onClick); return b; }
    function inputBox(id, value, ph, decimal) {
      var i = el("input", "jinput"); i.type = "text"; i.id = id; i.value = value || ""; i.placeholder = ph || ""; i.autocomplete = "off";
      if (decimal) i.setAttribute("inputmode", "decimal"); i.disabled = busy; return i;
    }
    function onEnter(input, fn) { input.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); fn(); } }); }

    function surferCard(heat, s) {
      var c = el("div", "jcard" + (s.rank === 1 ? " lead" : "")), top = el("div", "jtop");
      var rk = el("span", "rk", s.rank ? String(s.rank) : "–"), who = el("div", "who");
      var ro = heat.status === "closed", canName = !ro && isHead(), editName = canName && editing && editing.kind === "name" && editing.id === s.id;
      if (editName) {
        var ni = inputBox("jn-" + s.id, s.name, "Surfer name"); who.appendChild(ni);
        var go = function () { saveName(s, ni.value); };
        onEnter(ni, go);
        var r = el("div", "jrow");
        r.appendChild(btn("Save name", "", go));
        r.appendChild(btn(editing.confirm ? "Tap again to remove" : "Remove surfer", "ghost danger", function () { if (!editing.confirm) { editing.confirm = true; renderHeat(); } else removeSurfer(s); }));
        r.appendChild(btn("Cancel", "ghost", function () { editing = null; renderHeat(); }));
        who.appendChild(r);
      } else {
        var nm = !canName ? el("span", "nm-btn", s.name) : el("button", "nm-btn", s.name); nm.type = "button"; nm.disabled = busy; nm.title = "Tap to rename or remove";
        if (canName) nm.addEventListener("click", function () { editing = { kind: "name", id: s.id }; focusId = "jn-" + s.id; renderHeat(); });
        who.appendChild(nm);
        if (heat.status === "live" && s.rank === 1 && s.lead != null && heat.surfers.length > 1) who.appendChild(el("small", "note-lead", "Leads by " + score(s.lead)));
        if (heat.status === "live" && s.needed != null) who.appendChild(el("small", "note-need", "Needs " + score(s.needed)));
      }
      top.appendChild(rk); top.appendChild(who);
      top.appendChild(el("strong", "tot", s.official ? score(s.total) : "—"));
      c.appendChild(top);

      var best = bestIdx(s.waves), chips = el("div", "jchips");
      var nShow = Math.max(s.waves.length, seat ? (s.pres || []).length : 0);
      for (var wi0 = 0; wi0 < nShow; wi0++) (function (i) {
        var mineHere = i < s.waves.length, w = s.waves[i], seen = seat && s.pres ? s.pres[i] || [] : null;
        var editW = mineHere && editing && editing.kind === "wave" && editing.id === s.id && editing.i === i;
        var ch = el(ro || !mineHere ? "span" : "button", "jchip" + (mineHere && best.indexOf(i) >= 0 ? " best" : "") + (editW ? " editing" : "") + (mineHere ? "" : " waiting")); ch.type = "button"; ch.disabled = busy;
        ch.appendChild(el("small", null, "W" + (i + 1)));
        ch.appendChild(document.createTextNode(mineHere ? score(w) : "–"));
        if (seat) {
          var tip = seen && seen.length ? "Scored by judge" + (seen.length > 1 ? "s " : " ") + seen.join(", ") : "No judge has scored this wave yet";
          var dots = el("span", "jdots"); dots.title = tip; dots.setAttribute("aria-label", tip);
          for (var q = 1; q <= 4; q++) dots.appendChild(el("i", seen && seen.indexOf(q) >= 0 ? "on" + (q === seat ? " me" : "") : ""));
          ch.appendChild(dots);
          ch.appendChild(el("small", "cn", s.avg && s.avg[i] != null ? "avg " + score(s.avg[i]) : (mineHere ? ((s.n && s.n[i] ? s.n[i] : 1) + " of " + heat.min + " in") : (seen ? seen.length : 0) + " of " + heat.min + " in. Waiting on you")));
        }
        if (!ro && mineHere) ch.addEventListener("click", function () { editing = { kind: "wave", id: s.id, i: i }; focusId = "je-" + s.id; renderHeat(); });
        chips.appendChild(ch);
      })(wi0);
      c.appendChild(chips);
      if (ro) return c;

      var ed = editing && editing.kind === "wave" && editing.id === s.id ? editing : null, line = el("div", "jrow");
      if (ed) {
        var wi = inputBox("je-" + s.id, String(s.waves[ed.i] != null ? s.waves[ed.i] : ""), "Score", true);
        var save = function () {
          var n = parseScore(wi.value); if (n === null) { note = "Enter a score from 0 to 10."; noteBad = true; return renderHeat(); }
          var arr = s.waves.slice(); arr[ed.i] = n; saveWaves(s, arr, "jw-" + s.id);
        };
        onEnter(wi, save);
        line.appendChild(el("span", "jlabel", "Wave " + (ed.i + 1)));
        line.appendChild(wi); line.appendChild(btn("Save", "", save));
        line.appendChild(btn("Delete wave", "ghost danger", function () { var arr = s.waves.slice(); arr.splice(ed.i, 1); saveWaves(s, arr, "jw-" + s.id); }));
        if (seat === 1) line.appendChild(btn("Set for all judges", "ghost small", function () {
          var n = parseScore(wi.value); if (n === null) { note = "Enter a score from 0 to 10."; noteBad = true; return renderHeat(); }
          setAllJudges(s, ed.i, n);
        }));
        line.appendChild(btn("Cancel", "ghost", function () { editing = null; renderHeat(); }));
      } else {
        var wn = inputBox("jw-" + s.id, "", s.waves.length >= 15 ? "Max 15 waves" : "Wave " + (s.waves.length + 1) + " score", true);
        if (s.waves.length >= 15) wn.disabled = true;
        var add = function () {
          var n = parseScore(wn.value); if (n === null) { note = "Enter a score from 0 to 10."; noteBad = true; focusId = "jw-" + s.id; return renderHeat(); }
          saveWaves(s, s.waves.concat([n]), "jw-" + s.id);
        };
        onEnter(wn, add);
        line.appendChild(wn); line.appendChild(btn("Add wave", "", add));
        if (s.waves.length >= 15) line.lastChild.disabled = true;
      }
      c.appendChild(line);
      return c;
    }

    function renderHeat() {
      var area = $("jHeat"); if (!area) return;
      var heat = currentHeat(); if (!heat) return;
      var typed = {}, act = document.activeElement && document.activeElement.id;
      [].forEach.call(area.querySelectorAll("input"), function (i) { if (i.id && i.value) typed[i.id] = i.value; });
      if (act && !focusId && area.contains(document.activeElement) && /^j(w|e|n)-|^jAddName$/.test(act)) focusId = act;
      area.textContent = "";
      var box = el("section", "panel jheat"), t = el("h3", "heat-title", heat.division + " · " + heat.heat);
      var b = badge({ status: heat.status }) || (heat.status === "closed" ? el("span", "badge closed", "Closed") : null); if (b) t.appendChild(b);
      box.appendChild(t);
      var closed = heat.status === "closed";
      if (seat) box.appendChild(el("p", "hint", "You are " + seatName() + ". Type your own score for each wave. A wave counts once " + heat.min + " judges have scored it, as the average of everyone who has. You only see your own scores."));
      else box.appendChild(el("p", "hint", "You are scoring on your own: the scores you type are the official wave scores."));
      if (!isHead()) box.appendChild(el("p", "jstate", "Heat status: " + (statusLabel(heat.status) || "Not started") + ". Judge 1 starts and finishes the heat."));
      else if (!closed) {
        var seg = el("div", "seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Heat status");
        [["", "Not started", ""], ["live", "Live", "live"], ["complete", "Finished", "complete"]].forEach(function (x) {
          var sb = el("button", "segbtn" + (heat.status === x[2] ? " on" : ""), x[1]); sb.type = "button"; sb.disabled = busy;
          sb.setAttribute("aria-pressed", String(heat.status === x[2]));
          sb.addEventListener("click", function () { if (heat.status !== x[2]) saveStatus(x[0]); });
          seg.appendChild(sb);
        });
        box.appendChild(seg);
        box.appendChild(el("p", "hint", "Set the heat to Live when it starts. It then shows on the Live page, and every score you add appears there within a second or two."));
      } else box.appendChild(el("p", "hint", "This heat is closed. Scores and names are locked until it is reopened."));
      var st = el("p", "jnote" + (noteBad ? " bad" : ""), note); st.setAttribute("role", "status"); box.appendChild(st);
      if (!heat.surfers.length) box.appendChild(el("p", "hint", isHead() ? "No surfers in this heat yet. Add the first one below." : "No surfers in this heat yet. Judge 1 adds the surfers."));
      heat.surfers.forEach(function (s) { box.appendChild(surferCard(heat, s)); });
      if (!closed && isHead()) {
        var addRow = el("div", "jrow jadd"), ai = inputBox("jAddName", "", "Add a surfer (name)"), addGo = function () { addSurfer(ai.value); };
        onEnter(ai, addGo); addRow.appendChild(ai); addRow.appendChild(btn("Add surfer", "", addGo)); box.appendChild(addRow);
      }
      if (isHead()) {
        var more = el("div", "jrow");
        more.appendChild(closed ? btn("Reopen heat", "", function () { saveStatus("complete"); })
          : btn(confirmClose ? "Tap again to close heat" : "Close heat", "ghost small", function () { if (!confirmClose) { confirmClose = true; renderHeat(); } else { confirmClose = false; saveStatus("closed"); } }));
        if (!heat.surfers.length && !heat.status) // only an empty heat nobody has started can be deleted here
          more.appendChild(btn(confirmDel ? "Tap again to delete heat" : "Delete empty heat", "ghost small danger", function () {
            if (!confirmDel) { confirmDel = true; return renderHeat(); }
            confirmDel = false; var gone = pick.heat; pick.heat = ""; track(F.deleteHeat(pick.meet, gone)); draw();
          }));
        box.appendChild(more);
      }
      area.appendChild(box);
      Object.keys(typed).forEach(function (id) { var x = $(id); if (x && !x.value) x.value = typed[id]; });
      if (focusId) { var f = $(focusId); focusId = ""; if (f) { f.focus(); if (f.select && f.value && !typed[f.id]) f.select(); } }
    }

    // already logged in on this device? (the database remembers the device, not the code)
    showLoading(host, "Loading…");
    F.me().then(function (m) { if (m && m.role === "judge" && m.seat >= 1) { try { solo = m.seat === 1 && sessionStorage.getItem("tbc:solo") === "1"; } catch (e) {} seatPicked = true; enter(m); } else showLogin(""); });
  })();
})();
