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
      box.appendChild(el("p", "level", "Division"));
      box.appendChild(tabRow(m.divisions.map(function (x) { return { id: x.name, label: x.name }; }), st.div, "Categories", function (id) { st.div = id; st.heat = ""; draw(); }));
      box.appendChild(el("p", "level", "Heat"));
      box.appendChild(tabRow(d.heats.map(function (x) { return { id: x.heat, label: x.heat }; }), st.heat, "Heats", function (id) { st.heat = id; draw(); }, "heats"));
      var title = el("h3", "heat-title", d.name + " · " + h.heat), b = badge(h); if (b) title.appendChild(b);
      box.appendChild(title);
      box.appendChild(heatList(h, open));
      if (h.status !== "placings") box.appendChild(el("p", "legend", "Best two waves (highlighted) are added for the heat score."));
      host.appendChild(box);
    }
    F.listenMeets({ hideTest: true }, function (list, err) {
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
        .sort(function (a, b) { return (a.di - b.di) || (a.hi - b.hi); }).map(function (v) { return T.publicHeat(v, !!m.published); }).filter(Boolean);
    }
    function nowNext(m) { // which heat is on, and which one is next
      if (!heatsMap || m.status === "closed") return null;
      var vs = Object.keys(heatsMap).map(function (id) { return T.heatView(id, heatsMap[id], m.min || T.MIN_JUDGES, 0); })
        .sort(function (a, b) { return (a.di - b.di) || (a.hi - b.hi); }).filter(function (v) { return v.surfers.length; });
      var li = -1, i, nx = null; vs.forEach(function (v, k) { if (v.status === "live") li = k; });
      for (i = li + 1; i < vs.length; i++) if (!vs[i].status) { nx = vs[i]; break; }
      var live = li >= 0 ? vs[li] : null, inDiv = live ? vs.filter(function (v) { return v.division === live.division; }) : [];
      return { live: live, pos: live ? inDiv.indexOf(live) + 1 : 0, of: inDiv.length, next: nx };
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
      if (!m) { // only open meets live here; finished meets are in Past results
        var np = el("section", "panel"); np.appendChild(el("p", "hint", "No meet is on right now. Scores appear here as soon as the judges start. Finished meets are in "));
        var pl = el("a", null, "Past results"); pl.href = "results.html"; np.firstChild.appendChild(pl); np.firstChild.appendChild(document.createTextNode(".")); host.appendChild(np); stamp(); return;
      }
      if ($("liveTitle")) $("liveTitle").textContent = [m.title, shortDate(m.date), m.beach].filter(Boolean).join(" · ");
      var heats = heatsOf(m);
      if (meets.length > 1) {
        var p = el("div", "panel dates");
        p.appendChild(tabRow(meets.map(function (x) { return { id: x.date, label: shortDate(x.date) }; }), m.date, "Meet dates", function (id) { pick = id; draw(); }));
        host.appendChild(p);
      }
      if (!heats.length) { stamp(); return host.appendChild(el("p", "hint idle", "No heats yet. Scores appear here as soon as the judges start.")); }
      var live = heats.filter(function (h) { return h.status === "live"; }), rest = heats.filter(function (h) { return h.status !== "live" && h.status !== "upcoming"; }), coming = heats.filter(function (h) { return h.status === "upcoming"; });
      var nn = nowNext(m);
      if (nn && (nn.live || nn.next)) {
        var strip = el("div", "panel nownext");
        if (nn.live) strip.appendChild(el("p", null, "Now: " + nn.live.division + " · " + nn.live.heat + (nn.of > 1 ? " (heat " + nn.pos + " of " + nn.of + " in " + nn.live.division + ")" : "")));
        if (nn.next) strip.appendChild(el("p", null, (nn.live ? "Next up: " : "Starting soon: ") + nn.next.division + " · " + nn.next.heat));
        host.appendChild(strip);
      }
      if (live.length) host.appendChild(el("h2", "section-title", "In the water now"));
      live.forEach(function (h) { host.appendChild(card(h)); });
      if (!live.length) host.appendChild(el("p", "hint idle", "No heat is live right now. Showing the latest results."));
      if (rest.length) { host.appendChild(el("h2", "section-title", "Finished heats")); rest.forEach(function (h) { host.appendChild(card(h)); }); }
      if (coming.length) { // published by Judge 1: who is in each heat, before it starts
        host.appendChild(el("h2", "section-title", "Coming up"));
        coming.forEach(function (h) {
          var c = el("section", "panel heatcard is-coming"), t = el("h3", "heat-title", h.division + " · " + h.heat); c.appendChild(t);
          var ul = el("ul", "coming-list"); h.surfers.forEach(function (x) { ul.appendChild(el("li", null, x.name)); }); c.appendChild(ul); host.appendChild(c);
        });
      }
      stamp();
    }
    function card(h) {
      var c = el("section", "panel heatcard" + (h.status === "live" ? " is-live" : "")), t = el("h3", "heat-title", h.division + " · " + h.heat), b = badge(h);
      if (b) t.appendChild(b);
      c.appendChild(t); c.appendChild(heatList(h, open)); return c;
    }
    F.listenMeets({ onlyOpen: true, limit: 8, hideTest: true }, function (list, err) { errored = !!err; if (list) meets = list.filter(function (x) { return x.status !== "closed"; }); draw(); });
  })();

  /* ---------- Score entry ---------- */
  if ($("judgeApp")) (function () {
    var host = $("judgeApp");
    if (!T.configured) return showMessage(host, "The scoring system is not connected yet.");
    var me = null, seat = 0, role = "judge", meets = [], pick = { meet: "", div: "", heat: "" }, heats = null, stopHeats = null, curMeet = "";
    var pending = 0, busy = false, editing = null, focusId = "", note = "", noteBad = false, form = null, confirmClose = false, confirmDel = false, confirmWave = "", colorPick = "", pendingSince = 0, presMap = {}, stopPres = null, beatTimer = 0, presTimer = 0;
    var seatPicked = false, pad = "", undo = null, pickerOpen = false, lastLive = "", undoTimer = 0;
    function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
    try { var sm = /[?&]seat=([0-5])\b/.exec(location.search); if (sm) { seat = parseInt(sm[1], 10); seatPicked = true; } } catch (e) {}
    if (!seatPicked) { var ls = store("tbc:seat"); if (/^[0-5]$/.test(ls || "")) { seat = parseInt(ls, 10); seatPicked = true; } }
    var SAVE_ERR = "Not saved. Check your connection and try again.";
    var TIP_HEAD = ["Pick the division and the heat.", "Check the names. Tap a name to fix it, or add a surfer.", "Tap Heat is Live when the heat starts.", "Judges type their scores on the number pad. For judges on paper, open Heat settings, tick them, and the scribe types their scores.", "Tap Heat is over when the heat ends. The best riders move up by themselves."];
    var TIP_JUDGE = ["The heat opens by itself when the head judge makes it live.", "Tap a surfer, type the score on the number pad, then tap Send.", "Made a mistake? Tap Undo right after, or tap the wave to fix it."];
    var adding = null, addErr = "", advMsg = "", solo = false; // solo: one device is the whole panel (for testing); its scores count as the official ones straight away
    function seatName() { return solo ? "Solo (testing)" : seat === 0 ? "Head judge" : seat === 5 ? "Scribe" : "Judge " + seat; }
    function isHead() { return seat === 0 && !!me; } // runs the heats; does not score
    function isScribe() { return seat === 5 && !!me; } // types in the scores of judges on paper
    function canScore() { return (seat >= 1 && seat <= 4) || solo; } // a judge with a phone (Solo test mode scores too)
    function sseat() { return solo ? 1 : seat; }
    function hideNow() { var mh = meetById(pick.meet); return !!(mh && mh.hideNames) && !isHead() && !solo; } // the head judge can hide surfer names from the judges
    function colName(c) { var ci = c && T.colorInfo(c); return ci ? ci.name.toUpperCase() : "?"; }
    function dispName(s) { return hideNow() ? colName(s.color) : s.name; }
    function setTitle() { try { document.title = (me ? "Judge " + seat : "Judges") + " · Tofino Boardriders Club"; } catch (e) {} }
    function statusLabel(s) { return s === "live" ? "Heat is Live" : s === "complete" || s === "closed" ? "Heat is over" : "Waiting"; }
    function stamp() { return "Saved " + new Date().toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", second: "2-digit" }) + (advMsg ? " · " + advMsg : ""); }
    function r2(n) { return Math.round(n * 100) / 100; }
    function msg(e) {
      var c = e && e.code;
      if (c === "permission-denied") return "This phone is not logged in as a judge any more, or that heat is locked. Log out and log in again.";
      if (typeof navigator !== "undefined" && navigator.onLine === false) return "No connection. It will save when the phone is back online.";
      return SAVE_ERR;
    }
    function updateConn() { // the little dot at the top: are scores reaching the server?
      var c = $("jConn"); if (!c) return;
      var off = typeof navigator !== "undefined" && navigator.onLine === false;
      var stuck = pending > 0 && (off || (pendingSince && Date.now() - pendingSince > 6000));
      var state = stuck ? "bad" : off ? "off" : noteBad ? "bad" : pending ? "wait" : "ok";
      c.className = "jconn " + state;
      c.textContent = stuck ? "Not saved yet (" + pending + "). Keep this page open" : state === "off" ? "No connection" : state === "bad" ? "Problem saving" : state === "wait" ? "Saving…" : "Connected";
    }
    window.addEventListener("beforeunload", function (e) { if (pending > 0) { e.preventDefault(); e.returnValue = ""; } });
    /* -- which judges are here (the head judge sees this) -- */
    function judgesHere() { var now = Date.now(), here = {}; for (var q = 1; q <= 4; q++) here[q] = q === seat || !!(presMap[q] && now - presMap[q] < 150000); return here; }
    function updatePres() {
      var el0 = $("jPres"); if (!el0) return;
      var here = judgesHere(), miss = [1, 2, 3, 4].filter(function (q) { return !here[q]; }), on = [1, 2, 3, 4].filter(function (q) { return here[q] && q !== seat; });
      var lst = function (a) { return "judge" + (a.length > 1 ? "s " : " ") + a.join(", "); };
      if (isHead()) { var heatP = heats && heats[pick.heat] && heats[pick.heat].paper || []; miss = miss.filter(function (q) { return heatP.indexOf(q) < 0; }); on = [1, 2, 3, 4].filter(function (q) { return here[q]; });
        el0.textContent = miss.length ? "Connected: " + (on.length ? lst(on) : "no judges yet") + ". Not connected: " + lst(miss) + "." : "All judges connected";
      } else
      el0.textContent = miss.length ? "Connected: you (judge " + seat + ")" + (on.length ? ", " + lst(on) : "") + ". Not connected: " + lst(miss) + "." : "All 4 judges connected";
      el0.className = "jpres" + (miss.length ? " warn" : " ok");
    }
    function startPresence() {
      stopPresence();
      if (solo) return;
      var beat = function () { if (typeof document === "undefined" || !document.hidden) F.heartbeat(seat).catch(function () {}); };
      if (seat >= 1) { beat(); beatTimer = setInterval(beat, 45000); }
      stopPres = F.listenPresence(function (o) { if (o) { presMap = {}; Object.keys(o).forEach(function (k) { presMap[k] = o[k]; }); updatePres(); } }); presTimer = setInterval(updatePres, 20000);
    }
    function stopPresence() { clearInterval(beatTimer); clearInterval(presTimer); if (stopPres) stopPres(); stopPres = null; presMap = {}; }
    window.addEventListener("online", updateConn); window.addEventListener("offline", updateConn);

    /* -- login -- */
    function showLogin(m) {
      host.textContent = "";
      var p = el("section", "panel"), f = el("form", "stack"); f.noValidate = true;
      p.appendChild(el("h2", null, "Judges"));
      p.appendChild(el("p", "sub", "Choose who you are, then enter the code from the organizer. "));
      p.appendChild(el("p", "level", "Log in as"));
      p.appendChild(tabRow([{ id: "0", label: "Head judge" }, { id: "1", label: "Judge 1" }, { id: "2", label: "Judge 2" }, { id: "3", label: "Judge 3" }, { id: "4", label: "Judge 4" }, { id: "5", label: "Scribe", sub: "paper scores" }].concat(/[?&]solo=1\b/.test(location.search) ? [{ id: "solo", label: "Solo", sub: "testing" }] : []),
        seatPicked ? (solo ? "solo" : String(seat)) : "", "Log in as", function (id) {
          var typed = ($("j-code") || {}).value || ""; solo = id === "solo"; seat = solo ? 0 : parseInt(id, 10); seatPicked = true; showLogin(""); $("j-code").value = typed; $("j-code").focus();
        }));
      var fld = el("div", "field"), lb = el("label", null, "Judges' code"); lb.setAttribute("for", "j-code");
      var inp = el("input"); inp.type = "password"; inp.id = "j-code"; inp.autocomplete = "off"; inp.setAttribute("autocapitalize", "off");
      fld.appendChild(lb); fld.appendChild(inp);
      var err = el("p", "err", m || ""); err.setAttribute("role", "alert");
      var btn = el("button", null, "Log in"); btn.type = "submit";
      f.appendChild(fld); f.appendChild(err); f.appendChild(btn); p.appendChild(f); host.appendChild(p);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!seatPicked) { err.textContent = "Tap Head judge, Judge 1 to 4 or Scribe first."; return; }
        if (!inp.value) { err.textContent = "Enter the code."; return; }
        btn.disabled = true; btn.textContent = "Checking…";
        F.login(inp.value, seat, false).then(function (m2) {
          if (!m2) { err.textContent = "That code is not right."; btn.disabled = false; btn.textContent = "Log in"; return; }
          store("tbc:seat", solo ? "" : String(seat)); enter(m2);
        });
      });
      inp.focus();
    }
    function enter(m) {
      me = m; seat = m.seat; role = m.role; solo = solo && seat === 0; try { sessionStorage.setItem("tbc:solo", solo ? "1" : ""); } catch (e) {} setTitle();
      try { history.replaceState(null, "", "?seat=" + seat); } catch (e) {}
      F.listenMeets({}, function (list) { if (list) meets = list; refresh(); });
      refresh(); startPresence();
    }
    function logout() {
      stopPresence(); F.logout().then(function () { me = null; solo = false; seatPicked = false; seat = 0; if (stopHeats) stopHeats(); stopHeats = null; curMeet = ""; heats = null; setTitle(); try { history.replaceState(null, "", location.pathname); } catch (e) {} showLogin(""); });
    }

    /* -- what is on screen: always built from the latest data -- */
    function openMeets() { return meets.filter(function (m) { return m.status !== "closed"; }); }
    function views() { // the heats of the picked meet, as judges see them
      var m = meetById(pick.meet); if (!m || !heats) return [];
      return Object.keys(heats).map(function (id) { return T.heatView(id, heats[id], m.min || T.MIN_JUDGES, canScore() ? sseat() : 9); })
        .sort(function (a, b) { return (a.di - b.di) || (a.hi - b.hi); });
    }
    function meetById(id) { for (var i = 0; i < meets.length; i++) if (meets[i].id === id) return meets[i]; return null; }
    function judgeView(v) { // a judge sees their own scores in the chips; the totals still come from the official waves
      v.surfers.forEach(function (s) { s.official = s.waves.length; if (canScore()) s.waves = s.mine || []; });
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
      stopHeats = F.listenHeats(mine, function (map, hasPending, err) { if (mine !== curMeet) return; if (map) { heats = map; autoFollow(); autoAdvance(); autoColors(); } if (err) { note = "Connection problem. Scores show again once it is back."; noteBad = true; } refresh(); });
    }
    function autoFollow() { // judges 2 to 4 land on the live heat by themselves, once each time a heat goes live
      if (isHead() || !heats || !pick.meet) return;
      var live = views().filter(function (v) { return v.status === "live"; });
      if (!live.length) { lastLive = ""; return; }
      var l = live[0]; if (l.id === lastLive) return;
      if (editing) { note = l.division + " · " + l.heat + " is live. Tap Change heat when you are ready."; noteBad = false; return; }
      lastLive = l.id; if (pick.heat !== l.id) { pick.div = l.division; pick.heat = l.id; pad = ""; confirmClose = false; note = "Now scoring " + l.division + " · " + l.heat + "."; noteBad = false; }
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
      var conn = el("span", "jconn ok", "Connected"); conn.id = "jConn";
      if (isHead()) acts.appendChild(nb); acts.appendChild(out); bar.appendChild(who); bar.appendChild(acts); host.appendChild(bar);
      var cl = el("div", "jconnrow"); if (me && !isScribe() && !solo) { var pr = el("span", "jpres", ""); pr.id = "jPres"; cl.appendChild(pr); } cl.appendChild(conn); host.appendChild(cl); updateConn(); updatePres();
      if (solo) host.appendChild(el("div", "jtest", "TEST MODE (Solo). This is not a real meet. Delete test meets in Admin when you are done."));
      if (form) return drawForm();
      var tipKey = isHead() ? "tbc:tiph" : "tbc:tipj";
      if (store(tipKey) !== "1") {
        var tp = el("section", "panel jtip"), steps = isHead() ? TIP_HEAD : TIP_JUDGE, ol = el("ol");
        tp.appendChild(el("h3", "heat-title", isHead() ? "How to run a heat" : "How to score"));
        steps.forEach(function (x) { ol.appendChild(el("li", null, x)); }); tp.appendChild(ol);
        var gt = el("button", "", "Got it"); gt.type = "button"; gt.addEventListener("click", function () { store(tipKey, "1"); draw(); }); tp.appendChild(gt); host.appendChild(tp);
      }
      setTitle();
      var open = openMeets();
      if (!open.length) {
        var none = el("section", "panel"); none.appendChild(el("p", "hint", meets.length ? (isHead() ? "No open meets. Tap New meet to create one." : "No open meets yet. The head judge creates the meet.") : "Loading…"));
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
      var ms = el("details", "jmenu"); ms.appendChild(el("summary", null, "Meet settings"));
      if (isHead()) { var hnOn = !!m.hideNames, hb = el("button", "ghost small", "Judges see surfer names: " + (hnOn ? "Colours only" : "Names and colours")); hb.type = "button"; hb.addEventListener("click", function () { track(F.setHideNames(pick.meet, !hnOn)); }); ms.appendChild(hb); }
      if (isHead()) { var shOn = !!m.shareScores, sb = el("button", "ghost small", "Judges see each other's scores: " + (shOn ? "On" : "Off")); sb.type = "button"; sb.addEventListener("click", function () { track(F.setShare(pick.meet, !shOn)); }); ms.appendChild(sb); }
      if (isHead()) { var pbOn = !!m.published, pb = el("button", "ghost small", "Heats shown on the Live page: " + (pbOn ? "On" : "Off")); pb.type = "button"; pb.addEventListener("click", function () { track(F.setPublished(pick.meet, !pbOn)); }); ms.appendChild(pb); }
      if (isHead()) { var eb = el("button", "ghost small", "Edit meet details"); eb.type = "button"; eb.addEventListener("click", function () { form = { mode: "edit" }; draw(); }); ms.appendChild(eb); }
      if (isHead()) box.appendChild(ms);
      var picking = isHead() || pickerOpen;
      if (!picking) { // judges 2 to 4 see just the heat they are scoring
        var cur = el("div", "jnow"); cur.appendChild(el("span", null, d.name + " · " + h.heat));
        var cb = el("button", "ghost small", "Change heat"); cb.type = "button"; cb.addEventListener("click", function () { pickerOpen = true; draw(); }); cur.appendChild(cb); box.appendChild(cur);
        host.appendChild(box); var ar = el("div", null); ar.id = "jHeat"; host.appendChild(ar); renderHeat(); return;
      }
      if (!isHead()) { var dn = el("button", "ghost small", "Done choosing"); dn.type = "button"; dn.addEventListener("click", function () { pickerOpen = false; draw(); }); box.appendChild(dn); }
      box.appendChild(el("p", "level", "Division"));
      box.appendChild(tabRow(divs.map(function (x) { return { id: x.name, label: x.name }; }), pick.div, "Categories", function (id) { pick.div = id; pick.heat = ""; editing = null; adding = null; draw(); }));
      if (isHead()) box.appendChild(addBar("division", "Add division", divs, d));
      box.appendChild(el("p", "level", "Heat"));
      box.appendChild(tabRow(d.heats.map(function (x) { return { id: x.id, label: x.heat, sub: [x.surfers.length + " surfers", statusLabel(x.status)].filter(Boolean).join(" · ") }; }), pick.heat, "Heats", function (id) { pick.heat = id; editing = null; adding = null; confirmClose = false; confirmDel = false; if (!isHead()) pickerOpen = false; draw(); }, "heats"));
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
          var r16 = /^round of 16 heat (\d+)$/.exec(low); if (r16) std = Number(r16[1]) - 100; // Round of 16 heats come before the quarter-finals
          track(F.addHeat(pick.meet, d.name, d.di, v, std !== -1 ? std : d.heats.reduce(function (a, x) { return Math.max(a, x.hi); }, 0) + 1));
        }
        return true;
      }
      var missing = kind === "heat" ? T.HEATS.filter(function (h) { return !d.heats.some(function (x) { return x.heat.toLowerCase() === h.toLowerCase(); }); }) : [];
      if (adding !== kind) { // the missing standard heats are always one tap away
        var row = el("div", "jrow");
        missing.forEach(function (h) { var hb = el("button", "ghost small", "+ " + h); hb.type = "button"; hb.addEventListener("click", function () { save(h); draw(); }); row.appendChild(hb); });
        var b = el("button", "ghost small", kind === "heat" ? "+ Round of 16 heat" : label); b.type = "button"; b.addEventListener("click", function () { adding = kind; addErr = ""; draw(); }); row.appendChild(b);
        wrap.appendChild(row); return wrap;
      }
      if (kind === "heat") { // other heats: only Round of 16 Heat 1 to 16, picked from a list
        var rf = el("div", "jrow"), sel = el("select", "jselect"); sel.setAttribute("aria-label", "Round of 16 heat");
        var left = []; for (var q = 1; q <= 16; q++) { var nm = "Round of 16 Heat " + q; if (!d.heats.some(function (x) { return x.heat.toLowerCase() === nm.toLowerCase(); })) left.push(nm); }
        left.forEach(function (nm) { var o = el("option", null, nm); o.value = nm; sel.appendChild(o); });
        var ad = el("button", null, "Add"), cx = el("button", "ghost", "Cancel"); ad.type = "button"; cx.type = "button";
        if (!left.length) { rf.appendChild(el("small", null, "All 16 Round of 16 heats are already here.")); ad.disabled = true; } else rf.appendChild(sel);
        ad.addEventListener("click", function () { if (save(sel.value)) adding = null; draw(); });
        cx.addEventListener("click", function () { adding = null; draw(); });
        rf.appendChild(ad); rf.appendChild(cx); wrap.appendChild(rf);
        if (addErr) wrap.appendChild(el("p", "err", addErr));
        return wrap;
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
      pending++; note = "Saving…"; noteBad = false; confirmWave = ""; if (!pendingSince) pendingSince = Date.now(); setTimeout(updateConn, 6200);
      p.then(function () { pending--; if (!pending) { pendingSince = 0; note = stamp(); noteBad = false; if ($("jHeat")) renderHeat(); } updateConn(); })
        .catch(function (e) { pending--; if (!pending) pendingSince = 0; note = "A change did not save. " + msg(e); noteBad = true; if ($("jHeat")) renderHeat(); updateConn(); });
      return p;
    }
    function ids() { return { m: pick.meet, h: pick.heat }; }
    function saveWaves(s, arr, focus) {
      editing = null; focusId = focus || "";
      track(F.setScores(pick.meet, pick.heat, sseat(), s.id, arr));
      if (solo) track(F.setOverride(pick.meet, pick.heat, s.id, arr.slice())); // solo: this one score is the official one
    }
    var fixKeys = {};
    function autoColors() { // once a heat is live the jersey colours are saved, so they stay put if someone is removed or added
      if (!isHead() || !heats || !pick.meet) return;
      Object.keys(heats).forEach(function (id) {
        var h = heats[id]; if (h.status !== "live") return;
        var cm = T.heatColors(h), need = Object.keys(cm).some(function (sid) { return cm[sid] && (h.s[sid] || {}).c !== cm[sid]; });
        if (!need) return;
        var key = "c|" + id + "|" + JSON.stringify(cm); if (fixKeys[key]) return; fixKeys[key] = 1;
        F.setColors(pick.meet, id, cm).catch(function () {});
      });
    }
    function autoAdvance() { // a finished heat's scores changed: swap who moved up into rounds that have not started (Judge 1's phone does this)
      if (!isHead() || !heats || !pick.meet) return;
      var mt = meetById(pick.meet); if (mt && mt.status === "closed") return;
      Object.keys(heats).forEach(function (id) {
        var h = heats[id]; if (h.status !== "complete" && h.status !== "closed") return;
        var fx = T.advanceFix(heats, (mt && mt.min) || T.MIN_JUDGES, h.division || "", id);
        if (!fx || (!fx.remove.length && !fx.add.length)) return;
        var key = id + "|" + fx.remove.map(function (x) { return x.heatId + x.sid; }).join(",") + "|" + fx.add.map(function (x) { return x.heatId + x.name; }).join(",");
        if (fixKeys[key]) return; fixKeys[key] = 1;
        advMsg = "Next round updated" + (fx.add.length ? ": " + fx.add.map(function (x) { return x.name + " added to " + x.heatName; }).join(", ") : "") + (fx.remove.length ? (fx.add.length ? ", " : ": ") + fx.remove.map(function (x) { return x.name + " removed from " + x.heatName; }).join(", ") : "") + ".";
        track(F.fixAdvance(pick.meet, fx.remove, fx.add));
      });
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
      if (x === "live" && isHead() && !solo) { var pap = (heats && heats[h] && heats[h].paper) || [], gone = [1, 2, 3, 4].filter(function (q) { return pap.indexOf(q) < 0 && !judgesHere()[q]; }); if (gone.length) advMsg = "Heads up: judge" + (gone.length > 1 ? "s " : " ") + gone.join(", ") + (gone.length > 1 ? " are" : " is") + " not connected."; }
      var was = heats && heats[h] ? heats[h].status : "", back = (was === "complete" || was === "closed") && x !== "complete" && x !== "closed";
      var rp = back ? T.retractPlan(heats, heats[h].division || "", h) : null;
      track(F.setStatus(m, h, x).then(function () { return F.setLive(m, anyLive(h, x)); }).then(function () {
        if (rp && (rp.remove.length || rp.blocked.length)) {
          advMsg = (rp.remove.length ? "Took " + rp.remove.map(function (y) { return y.name; }).join(", ") + " out of " + rp.remove.map(function (y) { return y.heatName; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(", ") + "." : "") + (rp.blocked.length ? " " + rp.blocked.join(", ") + " has already started, so nobody was removed there." : "");
          if (rp.remove.length) return F.fixAdvance(m, rp.remove, []);
        }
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
      var c = el("div", "jcard" + (s.rank === 1 ? " lead" : "")), top = el("div", "jtop"), ci0 = s.color && T.colorInfo(s.color); if (ci0) { c.style.borderLeftColor = ci0.hex; c.setAttribute("data-colour", ci0.id); }
      var rk = el("span", "rk", s.rank ? String(s.rank) : "–"), who = el("div", "who");
      var ro = false, canName = !ro && isHead(), editName = canName && editing && editing.kind === "name" && editing.id === s.id;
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
        var nm = !canName ? el("span", "nm-btn", dispName(s)) : el("button", "nm-btn", s.name); nm.type = "button"; nm.disabled = busy; nm.title = "Tap to rename or remove";
        if (canName) nm.addEventListener("click", function () { editing = { kind: "name", id: s.id }; focusId = "jn-" + s.id; renderHeat(); });
        who.appendChild(nm);
        if (heat.status === "live" && s.rank === 1 && s.lead != null && heat.surfers.length > 1) who.appendChild(el("small", "note-lead", "Leads by " + score(s.lead)));
        if (heat.status === "live" && s.needed != null) who.appendChild(el("small", "note-need", "Needs " + score(s.needed)));
      }
      top.appendChild(rk);
      if (s.color) { // jersey colour: Judge 1 can change it (a swap if someone else has it)
        var ci = T.colorInfo(s.color), cc = el(isHead() && !ro ? "button" : "span", "cchip"); cc.type = "button"; cc.disabled = busy;
        var sw = el("i", "cdot"); sw.style.background = ci.hex; cc.appendChild(sw); cc.appendChild(el("span", null, ci.name));
        cc.title = isHead() ? "Tap to change this surfer's jersey colour" : ci.name + " jersey";
        if (isHead() && !ro) cc.addEventListener("click", function () { colorPick = colorPick === s.id ? "" : s.id; renderHeat(); });
        top.appendChild(cc);
      }
      top.appendChild(who);
      top.appendChild(el("strong", "tot", s.official ? score(s.total) : "—"));
      c.appendChild(top);
      if (isHead() && colorPick === s.id && s.color) {
        var pk = el("div", "cpick"); pk.setAttribute("role", "group"); pk.setAttribute("aria-label", "Jersey colour for " + s.name);
        T.COLORS.forEach(function (x) {
          var holder = heat.surfers.filter(function (o) { return o.color === x[0] && o.id !== s.id; })[0];
          var cb = el("button", "cswatch" + (x[0] === s.color ? " on" : "")); cb.type = "button"; cb.style.background = x[2];
          cb.setAttribute("aria-label", x[1] + (holder ? ", swaps with " + holder.name : "")); cb.title = x[1] + (holder ? " (swaps with " + holder.name + ")" : "");
          cb.appendChild(el("span", "cwl", x[1]));
          cb.addEventListener("click", function () {
            colorPick = ""; if (x[0] === s.color) return renderHeat();
            var cm = T.recolor(heats[pick.heat], s.id, x[0]);
            advMsg = s.name + " is " + x[1] + (holder ? ", " + holder.name + " is " + (T.colorInfo(cm[holder.id]) || {}).name : "") + ".";
            track(F.setColors(pick.meet, pick.heat, cm));
          });
          pk.appendChild(cb);
        });
        c.appendChild(pk);
      }

      var best = bestIdx(s.waves), chips = el("div", "jchips");
      var nShow = Math.max(s.waves.length, me ? (s.pres || []).length : 0);
      for (var wi0 = 0; wi0 < nShow; wi0++) (function (i) {
        var mineHere = i < s.waves.length, w = s.waves[i], seen = me && s.pres ? s.pres[i] || [] : null;
        var editW = mineHere && editing && editing.kind === "wave" && editing.id === s.id && editing.i === i;
        var ch = el(ro || !mineHere ? "span" : "button", "jchip" + (mineHere && best.indexOf(i) >= 0 ? " best" : "") + (editW ? " editing" : "") + (mineHere ? "" : " waiting")); ch.type = "button"; ch.disabled = busy;
        ch.appendChild(el("small", null, "W" + (i + 1)));
        ch.appendChild(document.createTextNode(mineHere ? score(w) : "–"));
        if (me) {
          var tip = seen && seen.length ? "Scored by judge" + (seen.length > 1 ? "s " : " ") + seen.join(", ") : "No judge has scored this wave yet";
          var dots = el("span", "jdots"); dots.title = tip; dots.setAttribute("aria-label", tip);
          for (var q = 1; q <= 4; q++) dots.appendChild(el("i", seen && seen.indexOf(q) >= 0 ? "on" + (q === seat ? " me" : "") : ""));
          ch.appendChild(dots);
          var got = solo ? 4 : (s.n && s.n[i] ? s.n[i] : (mineHere ? 1 : 0)); // a solo test pretends all 4 judges scored
          ch.appendChild(el("small", "cn", s.avg && s.avg[i] != null ? (!solo && s.fin && s.fin[i] === "set" ? "final set by the head judge: " + score(s.avg[i]) : "avg " + score(s.avg[i]) + " · " + got + " of 4") : (mineHere ? got + " of 4 in" : (seen ? seen.length : 0) + " of 4 in." + (isHead() ? "" : " Waiting on you"))));
          var mm = meetById(pick.meet);
          if (canScore() && mm && mm.shareScores && mineHere && s.all && s.all[i]) { var oth = []; for (var oq = 1; oq <= 4; oq++) if (oq !== seat && s.all[i][oq - 1] != null) oth.push("J" + oq + " " + score(s.all[i][oq - 1])); ch.appendChild(el("small", "cn jothers", oth.length ? oth.join(" · ") : "No other scores yet")); }
        }
        if (!ro && mineHere) ch.addEventListener("click", function () { editing = { kind: "wave", id: s.id, i: i }; pad = String(s.waves[i]); renderHeat(); });
        chips.appendChild(ch);
      })(wi0);
      c.appendChild(chips);
      if (isHead() && !solo && heats && heats[pick.heat]) { // a wave that is stuck because a judge has not scored: Judge 1 can count the scores that are in
        var raw = heats[pick.heat];
        for (var cw = 0; cw < nShow; cw++) (function (i) {
          var who = s.pres && s.pres[i] || [];
          if ((s.avg && s.avg[i] != null) || !who.length) return;
          var miss = [1, 2, 3, 4].filter(function (q) { return who.indexOf(q) < 0; }), key = s.id + ":" + i, on = confirmWave === key;
          var row = el("div", "jclose");
          row.appendChild(el("small", on ? "jclosewarn" : "", on ? "Judge" + (miss.length > 1 ? "s " : " ") + miss.join(", ") + (miss.length > 1 ? " have" : " has") + " not scored wave " + (i + 1) + ". The average of the " + who.length + " score" + (who.length > 1 ? "s" : "") + " in will be used." : "Wave " + (i + 1) + ": waiting on judge" + (miss.length > 1 ? "s " : " ") + miss.join(", ")));
          row.appendChild(btn(on ? "Tap again to count it" : "Count the " + who.length + " score" + (who.length > 1 ? "s" : "") + " in", "ghost small", function () {
            if (!on) { confirmWave = key; return renderHeat(); }
            var vals = [], q; for (q = 1; q <= 4; q++) { var v = parseFloat(((raw["j" + q] || {})[s.id] || [])[i]); if (isFinite(v)) vals.push(v); }
            if (!vals.length) { confirmWave = ""; return renderHeat(); }
            confirmWave = ""; setAllJudges(s, i, -2);
          }));
          c.appendChild(row);
        })(cw);
      }
      if (ro) return c;

      var ed = editing && (editing.kind === "wave" || editing.kind === "add") && editing.id === s.id ? editing : null;
      if (!canScore() && !ed) return c; // the head judge does not score: they set a final score by tapping a wave
      if (!ed) { // one big button; the number pad opens under it
        var full = s.waves.length >= 15, ab = btn(full ? "Maximum 15 waves" : "+ Score wave " + (s.waves.length + 1), "padopen", function () { editing = { kind: "add", id: s.id }; pad = ""; renderHeat(); });
        ab.disabled = busy || full; c.appendChild(ab); return c;
      }
      c.appendChild(padBlock(heat, s, ed));
      return c;
    }
    function pressKey(k) { // the number pad: only a score from 0 to 10 with at most two decimals can be typed
      if (k === "back") { pad = pad.slice(0, -1); return; }
      var next = pad === "0" && k !== "." ? k : (k === "." && !pad ? "0." : pad + k);
      if (k === "." && pad.indexOf(".") >= 0) return;
      if (!/^\d{0,2}(\.\d{0,2})?$/.test(next) || parseFloat(next) > 10) return;
      pad = next;
    }
    function padBlock(heat, s, ed) {
      var wrap = el("div", "pad"), isEdit = ed.kind === "wave", wn = isEdit ? ed.i : s.waves.length;
      var show = el("div", "padshow"), val = el("strong", "padval");
      show.appendChild(el("span", "padtitle", dispName(s) + (hideNow() ? "" : (s.color ? " (" + colName(s.color) + ")" : "")) + " · Wave " + (wn + 1))); show.appendChild(val); wrap.appendChild(show);
      var send = btn("", "padsend", function () {
        var n = parseScore(pad); if (n === null) return;
        if (!canScore()) return;
        var arr = s.waves.slice(); if (isEdit) arr[ed.i] = n; else arr.push(n);
        setUndo(s, "Sent " + score(n) + " for " + dispName(s) + " (wave " + (wn + 1) + ").");
        saveWaves(s, arr, "");
      });
      function sync() { var n = parseScore(pad); val.textContent = pad || "–"; send.textContent = n === null ? "Type a score" : "Send " + score(n) + " for " + (hideNow() ? colName(s.color) : (s.color ? colName(s.color) + " · " : "") + s.name); send.disabled = busy || n === null; }
      var grid = el("div", "padkeys");
      ["7", "8", "9", "4", "5", "6", "1", "2", "3", ".", "0", "back"].forEach(function (k) {
        var kb = el("button", "padkey" + (k === "back" ? " back" : ""), k === "back" ? "⌫" : k); kb.type = "button"; kb.disabled = busy;
        kb.setAttribute("aria-label", k === "back" ? "Delete last digit" : k); kb.addEventListener("click", function () { pressKey(k); sync(); }); grid.appendChild(kb);
      });
      wrap.appendChild(grid); if (canScore()) wrap.appendChild(send);
      var row = el("div", "jrow");
      row.appendChild(btn("Cancel", "ghost", function () { editing = null; pad = ""; renderHeat(); }));
      if (isEdit) {
        if (canScore()) row.appendChild(btn("Delete wave", "ghost danger", function () { var arr = s.waves.slice(); arr.splice(ed.i, 1); setUndo(s, "Deleted wave " + (ed.i + 1) + " for " + dispName(s) + "."); saveWaves(s, arr, ""); }));
        if (isHead() && !solo && s.fin && s.fin[ed.i] === "set") row.appendChild(btn("Use the judges' average again", "ghost small", function () { setAllJudges(s, ed.i, null); }));
        if (isHead()) row.appendChild(btn("Set this as the final score", "padsend", function () { var n = parseScore(pad); if (n === null) { note = "Type a score first."; noteBad = true; return renderHeat(); } setAllJudges(s, ed.i, n); }));
      }
      wrap.appendChild(row); sync(); return wrap;
    }
    function setUndo(s, text) { // for ten seconds after a change, one tap puts it back
      undo = { sid: s.id, name: s.name, color: s.color, prev: s.waves.slice(), heat: pick.heat, text: text, until: Date.now() + 10000 };
      clearTimeout(undoTimer); undoTimer = setTimeout(function () { if (undo && Date.now() >= undo.until - 50) { undo = null; if (!editing && $("jHeat")) renderHeat(); } }, 10100);
    }

    var manSel = {};
    function upPanel(heat) { // Judge 1: how many move up, and the by-hand option for heats judged on paper
      var raw = heats[pick.heat] || {}, up = Math.max(1, Math.min(6, Math.floor(+raw.up) || 2)), man = !!raw.man;
      var box = el("div", "jup"), row = el("div", "jup-row"); row.appendChild(el("strong", null, "How many move up from this heat?"));
      var seg = el("div", "seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "How many riders move up");
      [1, 2, 3, 4].forEach(function (n) {
        var b = el("button", "segbtn" + (up === n ? " on" : ""), String(n)); b.type = "button"; b.disabled = busy || man; b.setAttribute("aria-pressed", String(up === n));
        b.addEventListener("click", function () { if (n !== up) { advMsg = ""; track(F.setUp(pick.meet, pick.heat, n)); } });
        seg.appendChild(b);
      });
      row.appendChild(seg); box.appendChild(row);
      box.appendChild(el("p", "hint", man ? "You moved this heat's riders by hand, so scores no longer move anyone." : (heat.status === "complete" || heat.status === "closed" ? "The top " + up + " by score move up. Change the number if you need to and the next round updates." : "The top " + up + " by score move up when you tap Heat is over.")));
      var d = el("details", "jhelp"); if (man || manSel.open === pick.heat) d.open = true;
      d.addEventListener("toggle", function () { manSel.open = d.open ? pick.heat : ""; });
      d.appendChild(el("summary", null, "Pick who moves up by hand (heat judged on paper)"));
      var key = pick.heat, sel = manSel[key];
      if (!sel) { sel = manSel[key] = {}; heat.surfers.filter(function (x) { return x.scored; }).slice(0, up).forEach(function (x) { sel[x.id] = 1; }); }
      heat.surfers.forEach(function (x) {
        var lab = el("label", "jup-pick"), cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = !!sel[x.id];
        cb.addEventListener("change", function () { if (cb.checked) sel[x.id] = 1; else delete sel[x.id]; });
        lab.appendChild(cb); lab.appendChild(document.createTextNode(" " + x.name)); d.appendChild(lab);
      });
      var go = btn("Move ticked riders up", "padsend", function () {
        var names = heat.surfers.filter(function (x) { return sel[x.id]; }).map(function (x) { return x.name; });
        if (!names.length) { note = "Tick at least one rider."; noteBad = true; return renderHeat(); }
        var pl = T.manualPlan(heats, heat.division || "", pick.heat, names);
        if (!pl) { note = "There is no next round for this heat."; noteBad = true; return renderHeat(); }
        advMsg = "";
        track((man ? Promise.resolve() : F.setMan(pick.meet, pick.heat, true)).then(function () { return pl.writes.length ? F.advance(pick.meet, pl.writes) : null; }).then(function () {
          advMsg = (pl.writes.length ? "Moved " + pl.writes.map(function (w) { return w.name; }).join(", ") + " up to " + pl.to.join(", ") + "." : "Nobody new to move.") +
            (pl.already.length ? " " + pl.already.join(", ") + (pl.already.length > 1 ? " were" : " was") + " already in the next round." : "") +
            (pl.skipped.length ? " " + pl.skipped.join(", ") + " has already started, so nobody was added there." : "");
        }));
      });
      d.appendChild(go);
      if (man) d.appendChild(btn("Go back to automatic (by score)", "ghost small", function () { advMsg = ""; track(F.setMan(pick.meet, pick.heat, false)); }));
      box.appendChild(d); return box;
    }

    // ---- head judge: heat settings (scores needed per wave, which judges are on paper) ----
    var heatSetOpen = "", scribeFor = "", scribeOn = false, scribeVals = {}, scribeNote = "", scribeBad = false;
    function headPanel(heat) {
      var raw = heats[pick.heat] || {}, paper = (raw.paper || []).filter(function (q) { return q >= 1 && q <= 4; }), box = el("div", "jup jset");
      var row = el("div", "jup-row"); row.appendChild(el("strong", null, "Scores needed for a wave to count"));
      var seg = el("div", "seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Scores needed per wave");
      [1, 2, 3, 4].forEach(function (n) {
        var b = el("button", "segbtn" + (heat.min === n ? " on" : ""), String(n)); b.type = "button"; b.disabled = busy; b.setAttribute("aria-pressed", String(heat.min === n));
        b.addEventListener("click", function () { if (n !== heat.min) { advMsg = ""; track(F.setMin(pick.meet, pick.heat, n)); } });
        seg.appendChild(b);
      });
      row.appendChild(seg); box.appendChild(row);
      box.appendChild(el("p", "hint", "A wave is averaged once this many judges have scored it. Use 3 when a heat only has 3 judges."));
      var here = judgesHere(), around = [1, 2, 3, 4].filter(function (q) { return paper.indexOf(q) >= 0 || here[q]; }).length;
      if (heat.status === "live" && heat.min > around) box.appendChild(el("p", "hint bad", "Only " + around + " judge" + (around === 1 ? " is" : "s are") + " connected or on paper, so waves need " + heat.min + " scores and will not count by themselves. Lower the number, or use Count the scores in."));
      var r2w = el("div", "jup-row"); r2w.appendChild(el("strong", null, "Judges on paper (the scribe types their scores)"));
      var pseg = el("div", "seg"); pseg.setAttribute("role", "group"); pseg.setAttribute("aria-label", "Judges on paper");
      [1, 2, 3, 4].forEach(function (q) {
        var on = paper.indexOf(q) >= 0, b = el("button", "segbtn" + (on ? " on" : ""), "J" + q); b.type = "button"; b.disabled = busy; b.setAttribute("aria-pressed", String(on));
        b.addEventListener("click", function () { var next = on ? paper.filter(function (x) { return x !== q; }) : paper.concat([q]).sort(); advMsg = ""; track(F.setPaper(pick.meet, pick.heat, next)); });
        pseg.appendChild(b);
      });
      r2w.appendChild(pseg); box.appendChild(r2w);
      if (paper.length) {
        box.appendChild(el("p", "hint", "Judge" + (paper.length > 1 ? "s " : " ") + paper.join(", ") + " on paper. The scribe logs in as Scribe, or you can type the scores here."));
        box.appendChild(btn(scribeOn ? "Back to the heat" : "Type in paper scores here", "ghost small", function () { scribeOn = !scribeOn; renderHeat(); }));
      } else scribeOn = false;
      return box;
    }
    // ---- scribe: types each paper judge's score for one wave, rider by rider ----
    function byColour(list) {
      var CORD = ["red", "white", "green", "blue", "black", "yellow"], co = function (sv) { var q = CORD.indexOf(sv.color); return q < 0 ? CORD.length : q; };
      return list.map(function (sv, i) { return { sv: sv, i: i }; }).sort(function (a, b) { return (co(a.sv) - co(b.sv)) || (a.i - b.i); }).map(function (x) { return x.sv; });
    }
    var scribeWaves = {};
    function scribePanel(heat) {
      if (scribeFor !== pick.heat) { scribeFor = pick.heat; scribeNote = ""; scribeBad = false; }
      var raw = heats[pick.heat] || {}, paper = (raw.paper || []).filter(function (q) { return q >= 1 && q <= 4; }).sort(), box = el("div", "jscribe");
      box.appendChild(el("h4", null, "Paper scores"));
      if (!paper.length) { box.appendChild(el("p", "hint", "No paper judges are marked for this heat yet. The head judge ticks them under Heat settings.")); return box; }
      box.appendChild(el("p", "hint", "Each rider has their own wave number. Type the paper judges' scores for that wave, then tap that rider's Save. Clear a box and Save to remove the last score."));
      var got = function (sid, q) { return ((raw["j" + q] || {})[sid] || []); };
      var sv = el("p", "jnote" + (scribeBad ? " bad" : ""), scribeNote); sv.setAttribute("role", "status"); box.appendChild(sv);
      byColour(heat.surfers).forEach(function (x) {
        var card = el("div", "jcard scribe-card"), ci = x.color && T.colorInfo(x.color); if (ci) { card.style.borderLeftColor = ci.hex; card.setAttribute("data-colour", ci.id); }
        var wk = pick.heat + "|" + x.id, w = scribeWaves[wk];
        if (w == null) { w = 99; paper.forEach(function (q) { w = Math.min(w, got(x.id, q).length); }); }
        w = Math.max(0, Math.min(14, w));
        var head = el("div", "scribe-who"); head.appendChild(el("strong", "scribe-col", colName(x.color)));
        if (!hideNow()) head.appendChild(el("span", "scribe-name", x.name)); card.appendChild(head);
        var nav = el("div", "jrow scribe-nav");
        nav.appendChild(btn("−", "ghost", function () { if (w > 0) { scribeWaves[wk] = w - 1; renderHeat(); } }));
        nav.appendChild(el("strong", "scribe-wave", "Wave " + (w + 1)));
        nav.appendChild(btn("+", "ghost", function () { if (w < 14) { scribeWaves[wk] = w + 1; renderHeat(); } }));
        card.appendChild(nav);
        paper.forEach(function (q) {
          var key = pick.heat + "|" + w + "|" + x.id + "|" + q, have = got(x.id, q)[w], row = el("label", "scribe-row");
          row.appendChild(el("span", null, "Judge " + q));
          var inp = el("input", "jinput scribe-in"); inp.type = "text"; inp.setAttribute("inputmode", "decimal"); inp.autocomplete = "off"; inp.disabled = busy;
          inp.setAttribute("aria-label", "Judge " + q + " score for " + (hideNow() ? colName(x.color) : colName(x.color) + " " + x.name) + ", wave " + (w + 1));
          inp.id = "sc-" + x.id + "-" + q; inp.value = scribeVals[key] != null ? scribeVals[key] : (typeof have === "number" ? String(have) : "");
          inp.addEventListener("input", function () { scribeVals[key] = inp.value; });
          row.appendChild(inp); card.appendChild(row);
        });
        card.appendChild(btn("Save " + colName(x.color) + " wave " + (w + 1), "padsend", function () {
          var upd = {}, bad = "", done = [], removed = 0;
          paper.forEach(function (q) {
            var key = pick.heat + "|" + w + "|" + x.id + "|" + q, t = scribeVals[key], arr = got(x.id, q).slice();
            if (t == null) return; // untouched box: leave as it is
            if (String(t).trim() === "") { // an emptied box removes that judge's score, only if it is their last one
              if (typeof arr[w] !== "number") return;
              if (w !== arr.length - 1) { bad = bad || "Judge " + q + " has later waves for " + colName(x.color) + ", so wave " + (w + 1) + " cannot be removed. Change its score instead."; return; }
              arr.length = w; upd[q + "." + x.id] = arr; removed++; return;
            }
            var n = parseScore(t); if (n === null) { bad = bad || "“" + t + "” is not a score from 0 to 10 (judge " + q + ")."; return; }
            if (w > arr.length) { bad = bad || "Judge " + q + " has no wave " + w + " for " + colName(x.color) + " yet. Go back one wave first."; return; }
            if (arr[w] === n) return; arr[w] = n; upd[q + "." + x.id] = arr; done.push("J" + q + " " + score(n));
          });
          if (bad) { scribeNote = bad; scribeBad = true; return renderHeat(); }
          if (!done.length && !removed) { scribeNote = "Nothing new to save for " + colName(x.color) + " wave " + (w + 1) + "."; scribeBad = false; return renderHeat(); }
          scribeNote = "Saved " + colName(x.color) + " wave " + (w + 1) + (done.length ? ": " + done.join(", ") : "") + (removed ? (done.length ? ". " : ": ") + removed + " score" + (removed > 1 ? "s" : "") + " removed" : "") + ".";
          scribeBad = false;
          Object.keys(scribeVals).forEach(function (k) { if (k.indexOf(pick.heat + "|" + w + "|" + x.id + "|") === 0) delete scribeVals[k]; });
          scribeWaves[wk] = removed && !done.length ? w : Math.min(14, w + 1); track(F.setPaperScores(pick.meet, pick.heat, upd));
        }));
        box.appendChild(card);
      });
      return box;
    }
    function renderHeat() {
      var area = $("jHeat"); if (!area) return;
      var heat = currentHeat(); if (!heat) return;
      var typed = {}, act = document.activeElement && document.activeElement.id;
      [].forEach.call(area.querySelectorAll("input"), function (i) { if (i.id && i.value) typed[i.id] = i.value; });
      if (act && !focusId && area.contains(document.activeElement) && /^jn-|^jAddName$|^sc-/.test(act)) focusId = act;
      area.textContent = "";
      var box = el("section", "panel jheat"), t = el("h3", "heat-title", heat.division + " · " + heat.heat);
      box.appendChild(t);
      var closed = false, kind = heat.status === "live" ? "live" : (heat.status === "complete" || heat.status === "closed") ? "over" : "wait";
      var banText = kind === "live" ? "HEAT IS LIVE" : kind === "over" ? "HEAT IS OVER" : (isHead() ? "WAITING. Tap Heat is Live when the heat starts." : "WAITING for the head judge to start the heat");
      var ban = el("div", "jbanner " + kind, banText); ban.setAttribute("role", "status"); box.appendChild(ban);
      if (isHead() && kind === "over" && heats) { // scores of a finished heat were changed: offer to fix who moved up
        var mt2 = meetById(pick.meet), fx = T.advanceFix(heats, (mt2 && mt2.min) || T.MIN_JUDGES, heat.division || "", pick.heat);
        if (fx && fx.blocked.length) { // the next heat already started, so it was left alone
          var fb = el("div", "jfix"); fb.setAttribute("role", "status");
          fb.appendChild(el("strong", null, "This changes who moves up. ")); fb.appendChild(document.createTextNode("The top " + fx.top.length + " are now " + fx.top.join(" and ") + ", but " + fx.blocked.join(", ") + " has already started, so it was not changed. Fix it in Admin if needed."));
          box.appendChild(fb);
        }
      }
      if (canScore() || isHead()) { var hp = el("details", "jhelp"); hp.appendChild(el("summary", null, "How scoring works")); hp.appendChild(el("p", null, "Type your own score for each wave. The best 2 waves count. A wave counts once all " + heat.min + " judges have scored it (the average of their scores). You only see your own scores until then.")); box.appendChild(hp); }
      else box.appendChild(el("p", "hint", "You are scoring on your own: the scores you type are the official wave scores."));
      if (isHead() && !closed) {
        var seg = el("div", "seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Heat status");
        [["", "Waiting", ""], ["live", "Heat is Live", "live"], ["complete", "Heat is over", "complete"]].forEach(function (x) {
          var sb = el("button", "segbtn" + (heat.status === x[2] ? " on" : ""), x[1]); sb.type = "button"; sb.disabled = busy;
          sb.setAttribute("aria-pressed", String(heat.status === x[2]));
          sb.addEventListener("click", function () { if (heat.status !== x[2]) saveStatus(x[0]); });
          seg.appendChild(sb);
        });
        box.appendChild(seg);
      }
      if (isHead() && !closed && heats && heats[pick.heat]) {
        var rawH = heats[pick.heat], pp = (rawH.paper || []).filter(function (q) { return q >= 1 && q <= 4; }), hsm = el("details", "jmenu jheatset"), isRound = /round|quarter|semi/i.test(heat.heat);
        hsm.open = heatSetOpen === pick.heat; hsm.addEventListener("toggle", function () { heatSetOpen = hsm.open ? pick.heat : ""; });
        hsm.appendChild(el("summary", null, "Heat settings · " + heat.min + " scores needed" + (pp.length ? " · paper: J" + pp.join(", J") : "") + (isRound ? " · top " + (Math.max(1, Math.min(6, Math.floor(+rawH.up) || 2))) + " move up" : "")));
        hsm.appendChild(headPanel(heat)); if (isRound) hsm.appendChild(upPanel(heat)); box.appendChild(hsm);
      }
      var tm = meetById(pick.meet);
      if (solo && tm && tm.test && !closed && heat.surfers.length) { // testing only: random scores for the whole heat
        box.appendChild(btn("Auto-score this heat (test)", "ghost small", function () {
          var map = {}; heat.surfers.forEach(function (sv) { map[sv.id] = [1, 2, 3].map(function () { return Math.round((2 + Math.random() * 7.5) * 10) / 10; }); });
          editing = null; track(F.autoScore(pick.meet, pick.heat, map));
        }));
      }
      if (isHead() && (heat.status === "complete" || heat.status === "closed")) { // one tap to the next heat that has riders and has not started
        // the whole meet runs a round at a time: all quarter-finals (every division), then all semi-finals, then all finals
        var rk = function (n) { n = String(n || "").toLowerCase(); return /round (1|of)/.test(n) ? 0 : /quarter/.test(n) ? 1 : /semi/.test(n) ? 2 : /final/.test(n) ? 3 : 9; };
        var vs = views().sort(function (a, b) { return (rk(a.heat) - rk(b.heat)) || (a.di - b.di) || (a.hi - b.hi); }), idx = -1, nx = null, q;
        for (q = 0; q < vs.length; q++) if (vs[q].id === heat.id) idx = q;
        for (q = idx + 1; q < vs.length; q++) if (vs[q].surfers.length && !vs[q].status) { nx = vs[q]; break; }
        if (nx) { var nb2 = btn("Next up: " + nx.division + " · " + nx.heat + "  →", "padsend", function () { pick.div = nx.division; pick.heat = nx.id; editing = null; pad = ""; confirmClose = false; draw(); }); box.appendChild(nb2); }
      }
      if (undo && undo.heat === pick.heat && Date.now() < undo.until) {
        var ub = el("div", "jundo"); ub.appendChild(el("span", null, hideNow() && undo.name ? undo.text.split(undo.name).join(colName(undo.color)) : undo.text));
        ub.appendChild(btn("Undo", "ghost small", function () { var u = undo; undo = null; saveWaves({ id: u.sid }, u.prev, ""); }));
        box.appendChild(ub);
      }
      var st = el("p", "jnote" + (noteBad ? " bad" : ""), note); st.setAttribute("role", "status"); box.appendChild(st);
      if (!heat.surfers.length) box.appendChild(el("p", "hint", isHead() ? "No surfers in this heat yet. Add the first one below." : "No surfers in this heat yet. The head judge adds the surfers."));
      // fixed order on the judges' screen (it no longer jumps around as scores come in): red, white, green, blue, black, yellow, then any other colour
      var CORD = ["red", "white", "green", "blue", "black", "yellow"], corder = function (sv) { var q = CORD.indexOf(sv.color); return q < 0 ? CORD.length : q; };
      if ((isScribe() || (isHead() && scribeOn)) && heats && heats[pick.heat]) box.appendChild(scribePanel(heat));
      else heat.surfers.map(function (sv, i) { return { sv: sv, i: i }; }).sort(function (a, b) { return (corder(a.sv) - corder(b.sv)) || (a.i - b.i); })
        .forEach(function (x) { box.appendChild(surferCard(heat, x.sv)); });
      if (!closed && isHead()) {
        var addRow = el("div", "jrow jadd"), ai = inputBox("jAddName", "", "Add a surfer (name)"), addGo = function () { addSurfer(ai.value); };
        onEnter(ai, addGo); addRow.appendChild(ai); addRow.appendChild(btn("Add surfer", "", addGo)); box.appendChild(addRow);
      }
      if (isHead()) {
        var more = el("div", "jrow");
        if (!heat.surfers.length && !heat.status) // only an empty heat nobody has started can be deleted here
          more.appendChild(btn(confirmDel ? "Tap again to delete heat" : "Delete empty heat", "ghost small danger", function () {
            if (!confirmDel) { confirmDel = true; return renderHeat(); }
            confirmDel = false; var gone = pick.heat; pick.heat = ""; track(F.deleteHeat(pick.meet, gone)); draw();
          }));
        box.appendChild(more);
      }
      area.appendChild(box);
      Object.keys(typed).forEach(function (id) { var x = $(id); if (x && !x.value) x.value = typed[id]; });
      if (focusId) { var f = $(focusId); focusId = ""; if (f) { f.focus(); if (f.select && f.value && !typed[f.id]) f.select(); else if (typed[f.id]) { try { f.setSelectionRange(f.value.length, f.value.length); } catch (e) {} } } }
    }

    // already logged in on this device? (the database remembers the device, not the code)
    showLoading(host, "Loading…");
    F.me().then(function (m) { if (m && ((m.role === "judge" && m.seat >= 1 && m.seat <= 4) || (m.role === "head" && m.seat === 0) || (m.role === "scribe" && m.seat === 5))) { try { solo = m.seat === 0 && sessionStorage.getItem("tbc:solo") === "1"; } catch (e) {} seatPicked = true; enter(m); } else showLogin(""); });
  })();
})();
