/* Tofino Boardriders Club: Admin page (organizer only): sign-ups, newsletter, sign-up page details. */
(function () {
  "use strict";
  var U = window.TBC_UI, T = window.TBC;
  if (!U || !T || !U.$("adminApp")) return;
  var el = U.el, $ = U.$, tabRow = U.tabRow, F = T.fb, host = $("adminApp");
  if (!T.configured) return U.showMessage(host, "The database is not connected yet.");


  function csv(rows) {
    return rows.map(function (r) {
      return r.map(function (v) { v = String(v == null ? "" : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }).join(",");
    }).join("\r\n");
  }
  function download(name, text) {
    try {
      var a = el("a"); a.href = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv" })); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    } catch (e) {}
  }
  function stamp(ms) { try { return new Date(ms).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" }); } catch (e) { return ""; } }
  function btn(label, cls, fn) { var b = el("button", cls || "ghost small", label); b.type = "button"; b.addEventListener("click", fn); return b; }
  function msg(e) { return e && e.code === "permission-denied" ? "You do not have permission for that. Log in as the organizer." : "Something went wrong. Check your connection and try again."; }
  function copy(text, b) {
    var done = function () { var old = b.textContent; b.textContent = "Copied"; setTimeout(function () { b.textContent = old; }, 1400); };
    try { navigator.clipboard.writeText(text).then(done, function () {}); } catch (e) {}
  }

  /* ---------- login ---------- */
  function showLogin(m) {
    host.textContent = "";
    var p = el("section", "panel"), f = el("form", "stack"); f.noValidate = true;
    p.appendChild(el("h2", null, "Organizer login"));
    p.appendChild(el("p", "sub", "Enter the organizer code. The sign-up details are private to the organizer."));
    var fld = el("div", "field"), lb = el("label", null, "Organizer code"); lb.setAttribute("for", "a-code");
    var inp = el("input"); inp.type = "password"; inp.id = "a-code"; inp.autocomplete = "off";
    fld.appendChild(lb); fld.appendChild(inp);
    var err = el("p", "err", m || ""); err.setAttribute("role", "alert");
    var go = el("button", null, "Log in"); go.type = "submit";
    f.appendChild(fld); f.appendChild(err); f.appendChild(go); p.appendChild(f); host.appendChild(p);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!inp.value) { err.textContent = "Enter the code."; return; }
      go.disabled = true; go.textContent = "Checking…";
      F.login(inp.value, 0, true).then(function (me) {
        if (!me || me.role !== "organizer") { err.textContent = "That is not the organizer code."; go.disabled = false; go.textContent = "Log in"; return; }
        app();
      });
    });
    inp.focus();
  }

  /* ---------- the admin screen ---------- */
  function app() {
    host.textContent = "";
    var emptyOpen = {}, tab = "signups", stops = [], signups = null, subs = null, waivers = null, wvErr = false, wvMissing = false, wvOpen = "", pickMeet = "", confirm = "";
    var cpk = "", meetsList = null, manage = "", heatsMap = null, stopHeats = null, act = null, mnote = "", mbad = false, busy = false, newForm = false, editId = "", delId = "", closeWarn = "";
    var bar = el("div", "jbar"), who = el("span", "jwho", "Organizer"), out = btn("Log out", "ghost small", function () {
      stops.forEach(function (s) { s(); }); if (stopHeats) stopHeats(); F.logout().then(function () { showLogin(""); });
    });
    bar.appendChild(who); bar.appendChild(out); host.appendChild(bar);
    var guide = el("details", "panel adm-guide"), tabs = el("div"), hint = el("p", "hint adm-tabhint"), view = el("div", "stack");
    host.appendChild(guide); host.appendChild(tabs); host.appendChild(hint); host.appendChild(view);
    var TAB_HINTS = { signups: "1. Check the list below. 2. Tap Add rider for anyone who shows up at the beach. 3. Tap Create heats.", meets: "Meets: the heats and divisions of each meet. Do not move riders in a heat while it is live. Close a meet when it is over to publish its results.",
      waivers: "Waivers: who has signed. Tap Mark signed for anyone who signs the paper copy at the beach.", news: "Newsletter: everyone who asked for club emails.", site: "Sign-up page: the meet details shown on the Home page." };
    function drawGuide() { // a plain checklist for the day of a meet (text only, nothing to tap)
      guide.textContent = ""; guide.appendChild(el("summary", null, "Day-of checklist"));
      var ol = el("ol", "adm-steps");
      ["Sign-ups tab: check the list, add anyone who shows up at the beach, then tap Create heats.",
       "Meets tab: look over the heat board. Fix names or move riders before the meet starts (never in a heat that is live).",
       "The head judge and each judge open the Judges page (link at the bottom of the site) on their own phone and log in. The head judge first.",
       "During the meet the head judge taps Heat is Live, then Heat is over. The best riders move up by themselves.",
       "When everything is done, close the meet (Meets tab) to publish the results."
      ].forEach(function (t) { ol.appendChild(el("li", null, t)); });
      guide.appendChild(ol);
    }
    drawGuide();
    function drawTabs() {
      tabs.textContent = "";
      tabs.appendChild(tabRow([{ id: "signups", label: "Sign-ups", sub: signups ? String(count()) : "" }, { id: "meets", label: "Meets", sub: meetsList ? String(meetsList.filter(function (m) { return m.status !== "closed"; }).length) + " open" : "" }, { id: "waivers", label: "Waivers", sub: wvSub() }, { id: "news", label: "Newsletter", sub: subs ? String(subs.length) : "" }, { id: "site", label: "Sign-up page" }], tab, "Admin sections", function (id) { tab = id; confirm = ""; draw(); }));
    }
    function count() { return (signups || []).filter(function (s) { return s.meet === pickMeet; }).length; }
    function draw() { drawTabs(); hint.textContent = TAB_HINTS[tab] || ""; view.textContent = ""; ({ signups: drawSignups, meets: drawMeets, waivers: drawWaivers, news: drawNews, site: drawSite })[tab](); }

    /* sign-ups, grouped by division so the organizer can build the heats */
    function meets() {
      var m = {}; (signups || []).forEach(function (s) { var x = m[s.meet] || (m[s.meet] = { n: 0, last: 0 }); x.n++; x.last = Math.max(x.last, s.created || 0); });
      return Object.keys(m).sort(function (a, b) { return m[b].last - m[a].last; }).map(function (k) { return { name: k, n: m[k].n }; });
    }
    function wvMeets() { // meets that have sign-ups or waivers, so waivers stay visible even if a meet's sign-ups were cleared
      var out = meets(), have = {}; out.forEach(function (m) { have[m.name] = 1; });
      (waivers || []).slice().sort(function (x, y) { return (y.created || 0) - (x.created || 0); }).forEach(function (w) { if (!have[w.meet]) { have[w.meet] = 1; out.push({ name: w.meet, n: 0 }); } });
      return out;
    }
    /* drag and drop helpers (phones use the Move menu instead) */
    function dragSource(node, payload) {
      node.draggable = true;
      node.addEventListener("dragstart", function (e) { e.dataTransfer.setData("text/plain", payload); e.dataTransfer.effectAllowed = "move"; node.classList.add("dragging"); });
      node.addEventListener("dragend", function () { node.classList.remove("dragging"); });
    }
    function dropTarget(node, onDrop) {
      node.addEventListener("dragover", function (e) { e.preventDefault(); node.classList.add("dropping"); });
      node.addEventListener("dragleave", function (e) { if (!node.contains(e.relatedTarget)) node.classList.remove("dropping"); });
      node.addEventListener("drop", function (e) { e.preventDefault(); node.classList.remove("dropping"); onDrop(e.dataTransfer.getData("text/plain")); });
    }
    var heatSize = 6; try { heatSize = Math.min(8, Math.max(3, parseInt(localStorage.getItem("tbc:heatsize"), 10) || 6)); } catch (e) {}
    function setHeatSize(n) { heatSize = n; try { localStorage.setItem("tbc:heatsize", String(n)); } catch (e) {} }
    var planFmt = {}, planOpen = false, planTarget = "", planSeed = Math.floor(Math.random() * 1e9) + 1, planHeats = null, walkinOpen = false, snote = "", sbad = false;
    function allDivisions(list) {
      var names = T.DIVISIONS.slice(); (list || []).forEach(function (s) { if (s.division && names.indexOf(s.division) < 0) names.push(s.division); }); return names;
    }
    function nname(x) { return String(x || "").replace(/\s+/g, " ").trim().toLowerCase(); }
    function meetLabelNow() {
      if (pickMeet) return Promise.resolve(pickMeet);
      return F.getSite().then(function (m) { m = m || {}; return (m.title || "Club meet") + (m.date ? " · " + U.fmtDate(m.date) : ""); });
    }
    function snoteSet(text, badFlag) { snote = text; sbad = !!badFlag; draw(); }

    /* testing tool: only when the Admin address ends in ?test=1 */
    var TEST_ON = /[?&]test=1\b/.test(location.search), testSize = 12;
    var T_FIRST = "Kai Mia Leo Zoe Finn Ava Noah Ivy Jude Nora Owen Luna Eli Maya Theo Ruby Max Cleo Ben Aria Sam Esme Jack Tess Ryan Nell Cole Skye Dean Wren Luke Isla Reid Hana Gus Lola Seth Faye Hugo Alma Dane Remi Cruz Neve Jett Bree Knox Tori Ford Dara Rhys Lena Pax Kira Zane Orla Beau Sage Ty Lux".split(" ");
    var T_LAST = "Rivers Stone Hale Cross Marsh Reed Brook Voss Lane Ford Wells Park Frost Shaw Cole Quinn Bell Ross Wade Pike Dunn Hart Moss Blake Grant Ellis Finch Neal Page Cruz Webb Lowe Rowe Tate Burns Cook Hayes Nash Pratt Snow Vale".split(" ");
    function testNames(n) {
      var all = []; T_FIRST.forEach(function (f) { T_LAST.forEach(function (l) { all.push(f + " " + l); }); });
      return shuffled(all, Math.floor(Math.random() * 1e9) + 1).slice(0, n);
    }
    function testPanel() {
      var c = el("section", "panel adm-test"); c.appendChild(el("h3", "heat-title", "Test meet (testing only)"));
      c.appendChild(el("p", "sub", "Makes a meet called TEST with made-up riders in every division and builds the heats. It is hidden from the public Live and Results pages. On the Judge page, log in as Solo (add ?solo=1 and use the head judge code) to run it; the Auto-score button fills in random scores."));
      var w = el("div", "field"), l = el("label", null, "Riders per division"), sel = el("select");
      [[6, "Small: 6 per division (48 riders)"], [12, "Realistic: 12 per division (96 riders)"], [24, "Full quarter-finals: 24 per division (192 riders)"]].forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; if (+o[0] === testSize) op.selected = true; sel.appendChild(op); });
      sel.addEventListener("change", function () { testSize = parseInt(sel.value, 10); }); w.appendChild(l); w.appendChild(sel); c.appendChild(w);
      var row = el("div", "jrow");
      var go = btn("Create test meet", "", function () {
        var d = new Date(), pad2 = function (x) { return (x < 10 ? "0" : "") + x; }, iso = d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
        var title = "TEST meet " + pad2(d.getHours()) + pad2(d.getMinutes()), rows = [], now = Date.now();
        T.DIVISIONS.forEach(function (dn) { testNames(testSize).forEach(function (nm, i) { rows.push({ meet: title, name: nm, division: dn, email: "test@example.com", phone: "", notes: "Test rider", created: now + rows.length, test: true }); }); });
        busy = true; snoteSet("Creating the test meet…", false);
        var mid = "";
        F.createEmptyMeet({ title: title, date: iso, beach: "Test", test: true }).then(function (id) { mid = id; return F.addTestSignups(rows); }).then(function () {
          var plan = buildPlan(rows, heatSize, planSeed, null, {}); return F.createHeats(mid, plan, []);
        }).then(function () { busy = false; tab = "meets"; manage = ""; mnote = "Test meet built with " + rows.length + " made-up riders."; mbad = false; setManage(mid); })
          .catch(function (e) { busy = false; snoteSet((e && e.text) || msg(e), true); });
      }); go.disabled = busy; row.appendChild(go); c.appendChild(row);
      (meetsList || []).filter(function (m) { return m.test; }).forEach(function (m) {
        var r = el("div", "jrow"); r.appendChild(el("span", "hint", m.title));
        r.appendChild(tap("Delete " + m.title, "deltest" + m.id, function () {
          busy = true; snoteSet("Deleting " + m.title + "…", false);
          once(m.id).then(function (map) { return F.deleteMeet(m.id, Object.keys(map || {})); })
            .then(function () { return F.deleteSignups((signups || []).filter(function (x) { return x.meet === m.title; }).map(function (x) { return x.id; })); })
            .then(function () { busy = false; if (manage === m.id) setManage(m.id); snoteSet("Deleted " + m.title + " and its riders.", false); })
            .catch(function (e) { busy = false; snoteSet((e && e.text) || msg(e), true); });
        }));
        c.appendChild(r);
      });
      return c;
    }

    function drawSignups() {
      if (!signups) return view.appendChild(U.loadingBox("Loading sign-ups…"));
      if (TEST_ON) view.appendChild(testPanel());
      var ms = meets();
      if (ms.length && !ms.some(function (m) { return m.name === pickMeet; })) pickMeet = ms[0].name;
      var list = signups.filter(function (s) { return s.meet === pickMeet; });
      var head = el("section", "panel");
      if (ms.length > 1) { head.appendChild(el("p", "level", "Meet")); head.appendChild(tabRow(ms.map(function (m) { return { id: m.name, label: m.name, sub: m.n + " signed up" }; }), pickMeet, "Meets", function (id) { pickMeet = id; confirm = ""; planHeats = null; draw(); })); }
      var top = el("div", "adm-head"), tl = el("div");
      top.appendChild(el("div", "adm-total", String(list.length)));
      tl.appendChild(el("strong", null, list.length === 1 ? "rider signed up" : "riders signed up")); tl.appendChild(el("small", null, pickMeet || "No sign-ups yet")); top.appendChild(tl);
      var tools = el("div", "jrow");
      tools.appendChild(small("Add rider", "ghost small", function () { walkinOpen = !walkinOpen; planOpen = false; draw(); }));
      tools.appendChild(small("Create heats", "", function () { planOpen = !planOpen; walkinOpen = false; planHeats = null; draw(); }));
      var menu = el("details", "adm-menu"); menu.appendChild(el("summary", null, "More"));
      menu.appendChild(btn("Download CSV", "ghost small", function () {
        var rows = [["Received", "Meet", "Division", "Name", "Email", "Phone", "Notes"]];
        sorted(list).forEach(function (s) { rows.push([stamp(s.created), s.meet, s.division, s.name, s.email, s.phone, s.notes]); });
        download("signups.csv", csv(rows));
      }));
      var all = btn("Copy all names", "ghost small", function () { copy(groups(list).map(function (g) { return g.name + "\n" + g.riders.map(function (r) { return r.name; }).join("\n"); }).join("\n\n"), all); });
      menu.appendChild(all);
      if (list.length) menu.appendChild(tap("Delete all " + list.length + " sign-ups", "delall", function () {
        var ids = list.map(function (s) { return s.id; });
        Promise.all(ids.map(function (id) { return F.deleteListItem("signups", id); })).then(function () { snoteSet("Deleted " + ids.length + " sign-ups.", false); }).catch(function (e) { snoteSet(msg(e), true); });
      }));
      menu.open = confirm === "delall"; tools.appendChild(menu); top.appendChild(tools); head.appendChild(top);
      if (snote) { var sn = el("p", "jnote" + (sbad ? " bad" : ""), snote); sn.setAttribute("role", "status"); head.appendChild(sn); }
      if (!list.length) head.appendChild(el("p", "hint", "No riders yet. Sign-ups from the Home page appear here by themselves."));
      view.appendChild(head);
      if (walkinOpen) view.appendChild(walkinForm());
      if (planOpen) view.appendChild(planPanel(list));
      if (!list.length) return;

      var by = {}, twice = {};
      list.forEach(function (s) { var k = s.division || "No division", n = nname(s.name); (by[k] = by[k] || []).push(s); (twice[n] = twice[n] || []).push(s.division); });
      var order = allDivisions(list); if (by["No division"]) order.push("No division");
      var roster = el("section", "panel adm-roster");
      roster.appendChild(el("p", "hint", "Drag a name onto another division to move it, or open Details and use Move to."));
      order.forEach(function (dn) {
        var riders = (by[dn] || []).slice().sort(function (x, y) { return (x.name || "").localeCompare(y.name || ""); });
        var c = el("div", "adm-div" + (riders.length ? "" : " empty")), t = el("div", "adm-divhead");
        t.appendChild(el("h3", "heat-title", dn)); t.appendChild(el("span", "adm-n", riders.length ? riders.length + (riders.length === 1 ? " rider" : " riders") : "none yet"));
        c.appendChild(t);
        if (riders.length) {
          var ol = el("ol", "adm-riders");
          riders.forEach(function (s) { ol.appendChild(riderRow(s, twice, order)); });
          c.appendChild(ol);
        }
        dropTarget(c, function (payload) { if (payload.indexOf("signup:") === 0) moveSignup(payload.slice(7), dn === "No division" ? "" : dn); });
        roster.appendChild(c);
      });
      view.appendChild(roster);
    }
    function riderRow(s, twice, divNames) {
      var li = el("li", "adm-rli"), line = el("div", "adm-rider"), same = twice[nname(s.name)] || [];
      line.appendChild(el("span", "adm-name", s.name));
      if (same.length > 1) line.appendChild(el("span", "adm-flag", "Signed up " + same.length + " times: " + same.join(", ")));
      if (s.walkin) line.appendChild(el("span", "adm-tag", "added by hand"));
      var more = el("details", "adm-more"), dl = el("dl", "adm-dl"), id = s.id; more.open = confirm === id;
      more.appendChild(el("summary", null, "Details"));
      [["Email", s.email], ["Phone", s.phone], ["Notes", s.notes], ["Signed up", stamp(s.created)]].forEach(function (r) { dl.appendChild(el("dt", null, r[0])); dl.appendChild(el("dd", null, r[1] || "none")); });
      more.appendChild(dl);
      var mv = el("select", "adm-move"), o0 = el("option", null, "Move to…"); mv.setAttribute("aria-label", "Move " + s.name + " to another division"); o0.value = ""; mv.appendChild(o0);
      divNames.forEach(function (d) { if (d !== s.division && d !== "No division") { var o = el("option", null, d); o.value = d; mv.appendChild(o); } });
      mv.addEventListener("change", function () { if (mv.value) moveSignup(id, mv.value); });
      more.appendChild(mv);
      more.appendChild(btn(confirm === id ? "Tap again to remove" : "Remove", "ghost small danger", function () {
        if (confirm !== id) { confirm = id; return draw(); }
        confirm = ""; F.deleteListItem("signups", id).catch(function () {});
      }));
      line.appendChild(more); li.appendChild(line); dragSource(li, "signup:" + id);
      return li;
    }
    function moveSignup(id, division) {
      var s = (signups || []).filter(function (x) { return x.id === id; })[0]; if (!s || s.division === division) return;
      F.updateSignup(id, { division: division }).then(function () { snoteSet("Moved " + s.name + " to " + division + ".", false); }).catch(function (e) { snoteSet(msg(e), true); });
    }
    function walkinForm() {
      var c = el("section", "panel"), f = el("form", "stack"); f.noValidate = true;
      c.appendChild(el("h3", "heat-title", "Add a rider")); c.appendChild(el("p", "sub", "For people who show up at the beach. They join the same list as the website sign-ups, and Create heats uses the whole list."));
      var w1 = el("div", "field"), l1 = el("label", null, "Rider name"), i1 = el("input"); i1.type = "text"; i1.autocomplete = "off"; w1.appendChild(l1); w1.appendChild(i1);
      var w2 = el("div", "field"), l2 = el("label", null, "Division"), sel = el("select"); allDivisions(signups).forEach(function (d) { var o = el("option", null, d); o.value = d; sel.appendChild(o); }); w2.appendChild(l2); w2.appendChild(sel);
      var row = el("div", "row"), ok = el("button", null, "Add rider"); ok.type = "submit"; row.appendChild(ok); row.appendChild(btn("Close", "ghost", function () { walkinOpen = false; draw(); }));
      f.appendChild(w1); f.appendChild(w2); f.appendChild(row); c.appendChild(f);
      f.addEventListener("submit", function (e) {
        e.preventDefault(); var nm = i1.value.replace(/\s+/g, " ").trim().slice(0, 60);
        if (nm.length < 2) return snoteSet("Enter the rider's name.", true);
        var dup = (signups || []).some(function (s) { return s.meet === pickMeet && s.division === sel.value && nname(s.name) === nname(nm); });
        if (dup) return snoteSet(nm + " is already in " + sel.value + ".", true);
        meetLabelNow().then(function (label) { return F.addWalkin({ meet: label, name: nm, division: sel.value, email: "", phone: "", notes: "Added by organizer", created: Date.now(), walkin: true }).then(function () { pickMeet = label; snoteSet("Added " + nm + " to " + sel.value + ".", false); }); })
          .catch(function (x) { snoteSet(msg(x), true); });
      });
      setTimeout(function () { i1.focus(); }, 0); return c;
    }

    /* creating heats from the sign-up list */
    function shuffled(arr, seed) {
      if (!seed) return arr.slice(); var a = arr.slice(), x = seed;
      function rnd() { x |= 0; x = x + 0x6D2B79F5 | 0; var t = Math.imul(x ^ x >>> 15, 1 | x); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
      for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t2 = a[i]; a[i] = a[j]; a[j] = t2; }
      return a;
    }
    var FORMATS = [["auto", "Automatic"], ["finals", "Start in Finals"], ["semis", "Start in Semi-finals"], ["quarters", "Start in Quarter-finals"]];
    // Every division always gets all the rounds (quarter-finals, semi-finals, Finals), so late beach sign-ups can be placed anywhere.
    // The format only decides where the riders START; Automatic picks the first round the numbers need.
    function roundNames(n, size, fmt) {
      var k = Math.max(1, Math.ceil(n / size)), names = [], i;
      if (fmt === "finals") k = 1; else if (fmt === "semis") k = 2; else if (fmt === "quarters") k = Math.min(4, Math.max(3, n));
      if (k > 4) for (i = 1; i <= k; i++) names.push("Round 1 Heat " + i);
      for (i = 1; i <= 4; i++) names.push("Quarter-Final Heat " + i);
      names.push("Semi-Final Heat 1", "Semi-Final Heat 2", "Finals");
      var start = k === 1 ? names.length - 1 : k === 2 ? names.length - 3 : k > 4 ? 0 : names.length - 7;
      return { first: k, start: start, names: names };
    }
    // `existing` (the target meet's heats) lets a re-run keep riders who were added straight into heats and are not on the sign-up list.
    function buildPlan(list, size, seed, existing, fmts) {
      return allDivisions(list).filter(function (d) { return d !== "No division"; }).map(function (dn, idx) {
        var riders = list.filter(function (s) { return s.division === dn; }).sort(function (x, y) { return (x.created || 0) - (y.created || 0); }).map(function (s) { return s.name; });
        var extra = [], sk = skipInfo(existing, dn), have = {};
        riders.forEach(function (r) { have[nname(r)] = 1; });
        if (!sk.busy) sk.riders.forEach(function (nm) { if (!have[nname(nm)]) { have[nname(nm)] = 1; extra.push(nm); } });
        riders = shuffled(riders.concat(extra), seed);
        var rn = roundNames(riders.length, size, (fmts || {})[dn]), heats = rn.names.map(function (nm, hi) { return { name: nm, hi: hi, riders: [] }; });
        riders.forEach(function (r, i) { heats[rn.start + i % rn.first].riders.push(r); });
        var di = T.DIVISIONS.indexOf(dn); return { division: dn, di: di < 0 ? 100 + idx : di, heats: heats, n: riders.length, extra: extra };
      });
    }
    function skipInfo(map, dn) { // a division that has started (a heat is live/finished or has scores) is left alone; otherwise it can be rebuilt
      var ids = [], busyDiv = false, riders = [];
      Object.keys(map || {}).forEach(function (id) {
        var h = map[id]; if ((h.division || "") !== dn) return; ids.push(id);
        if (h.status || ["j1", "j2", "j3", "j4", "ov"].some(function (k) { return h[k] && Object.keys(h[k]).length; })) busyDiv = true;
        Object.keys(h.s || {}).forEach(function (sid) { riders.push(h.s[sid].n || ""); });
      });
      return { ids: ids, busy: busyDiv, riders: riders };
    }
    function planPanel(list) {
      var c = el("section", "panel adm-plan"), existing = planTarget !== "new" ? planHeats : null;
      c.appendChild(el("h3", "heat-title", "Create heats"));
      c.appendChild(el("p", "sub", "Builds the heats from the " + list.length + (list.length === 1 ? " rider" : " riders") + " in the list below, shuffled. Every division gets all its rounds. Choose where the riders start; Automatic picks the first round the numbers need. If you add more riders later, run this again: divisions that have not started are rebuilt, and started ones are never touched."));
      var ctl = el("div", "jrow adm-ctl"), ts = el("select"), o1 = el("option", null, "Put the heats in: a new meet (from the Sign-up page details)"), ss = el("select");
      ts.setAttribute("aria-label", "Meet to put the heats in"); o1.value = "new"; ts.appendChild(o1);
      (meetsList || []).filter(function (m) { return m.status !== "closed"; }).forEach(function (m) { var o = el("option", null, "Add to: " + m.title + " · " + U.fmtDate(m.date)); o.value = m.id; ts.appendChild(o); });
      if (!planTarget || !Array.prototype.some.call(ts.options, function (o) { return o.value === planTarget; })) planTarget = ts.options.length > 1 ? ts.options[1].value : "new";
      ts.value = planTarget; ts.addEventListener("change", function () { planTarget = ts.value; planHeats = null; draw(); });
      ss.setAttribute("aria-label", "Riders per heat for Automatic");
      [3, 4, 5, 6, 7, 8].forEach(function (n) { var o = el("option", null, "Automatic: " + n + " riders per heat"); o.value = String(n); ss.appendChild(o); }); ss.value = String(heatSize);
      ss.addEventListener("change", function () { setHeatSize(parseInt(ss.value, 10)); draw(); });
      ctl.appendChild(ts); ctl.appendChild(ss);
      ctl.appendChild(btn("Shuffle again", "ghost small", function () { planSeed = Math.floor(Math.random() * 1e9) + 1; draw(); }));
      c.appendChild(ctl);
      if (planTarget !== "new" && planHeats === null) { var t0 = planTarget; planHeats = {}; once(t0).then(function (m) { if (planTarget === t0) { planHeats = m; draw(); } }).catch(function () {}); }
      var plan = buildPlan(list, heatSize, planSeed, existing, planFmt), warn = [], rebuild = false;
      var seen = {}, dups = []; list.forEach(function (s) { var k = nname(s.name); if (seen[k] && dups.indexOf(s.name) < 0) dups.push(s.name); seen[k] = 1; });
      if (dups.length) warn.push("Signed up in more than one division: " + dups.join(", ") + ". Remove the extra sign-up before creating heats.");
      if (planTarget === "new") warn.push("A new meet is created with the name, date and beach from the Sign-up page tab. Check those first.");
      plan.forEach(function (d) {
        var sk = existing ? skipInfo(existing, d.division) : { busy: false, ids: [] };
        if (!sk.busy && sk.ids.length) rebuild = true;
        if (!d.n && !sk.ids.length && planTarget === "new") return;
        var row = el("div", "adm-prev"), line = el("div", "adm-prevtop"), note = "";
        line.appendChild(el("strong", null, d.division + " · " + d.n + (d.n === 1 ? " rider" : " riders")));
        if (sk.busy) { line.appendChild(el("span", "adm-tag", "Started: left as it is")); note = "A heat is live or finished, or has scores. Add riders to that division on the Meets tab."; }
        else {
          var fs = el("select", "adm-fmt"); fs.setAttribute("aria-label", "Format for " + d.division);
          FORMATS.forEach(function (f) { var o = el("option", null, f[1]); o.value = f[0]; fs.appendChild(o); }); fs.value = planFmt[d.division] || "auto";
          fs.addEventListener("change", function () { planFmt[d.division] = fs.value; draw(); }); line.appendChild(fs);
          if (d.extra.length) note = "Keeps " + d.extra.join(", ") + " (added straight into a heat).";
          else if (!d.n) note = "Nobody yet. Empty heats are made so walk-ups can be added.";
          else if (d.n === 1) note = "Only 1 rider so far.";
        }
        row.appendChild(line);
        if (!sk.busy) row.appendChild(el("span", "adm-n", d.heats.map(function (h) { return h.name + (h.riders.length ? " (" + h.riders.length + ")" : ""); }).join(" · ")));
        if (note) row.appendChild(el("small", "adm-n", note));
        c.appendChild(row);
      });
      if (rebuild) warn.unshift("Divisions that have not started are rebuilt from the latest list. Moves you made by hand in them are redone.");
      if (warn.length) { var ul = el("ul", "adm-warn"); warn.forEach(function (w) { ul.appendChild(el("li", null, w)); }); c.insertBefore(ul, c.children[3] || null); }
      var act2 = el("div", "jrow"), go = el("button", null, existing && Object.keys(existing).length ? "Recreate heats" : "Create heats"); go.type = "button"; go.disabled = busy;
      go.addEventListener("click", function () { createHeats(list); }); act2.appendChild(go); act2.appendChild(btn("Close", "ghost", function () { planOpen = false; draw(); })); c.appendChild(act2);
      return c;
    }
    function createHeats(list) {
      var target = planTarget; busy = true; snoteSet("Creating heats…", false);
      var meetP = target === "new" ? F.getSite().then(function (m) {
        m = m || {}; if (!T.dateOk(m.date || "")) throw bad("Set the meet date in the Sign-up page tab first, then try again.");
        return F.createEmptyMeet({ title: m.title || "Club meet", date: m.date, beach: m.beach || "" });
      }) : Promise.resolve(target);
      var mid = "", skipped = [], made = 0, riders = 0;
      meetP.then(function (id) { mid = id; return target === "new" ? {} : once(id); }).then(function (map) {
        var plan = buildPlan(list, heatSize, planSeed, target === "new" ? null : map, planFmt), remove = [], use = [];
        plan.forEach(function (d) { var sk = skipInfo(map, d.division); if (sk.busy) { skipped.push(d.division); return; } remove = remove.concat(sk.ids); use.push(d); made += d.heats.length; riders += d.n; });
        if (!use.length) throw bad("Every division in that meet has already started, so nothing was changed.");
        return F.createHeats(mid, use, remove);
      }).then(function () {
        busy = false; planOpen = false; planHeats = null; planTarget = mid; tab = "meets"; manage = ""; mnote = "Built " + made + " heats for " + riders + " riders." + (skipped.length ? " Left alone because they have started: " + skipped.join(", ") + "." : "") + " Adjust them below, then Judge 1 can start scoring."; mbad = false;
        setManage(mid);
      }).catch(function (e) { busy = false; snoteSet((e && e.text) || msg(e), true); });
    }

    function sorted(list) { return list.slice().sort(function (a, b) { return div_(a.division) - div_(b.division) || (a.name || "").localeCompare(b.name || ""); }); }
    function div_(name) { var i = T.DIVISIONS.indexOf(name); return i < 0 ? 99 : i; }
    function groups(list) {
      var g = {}, out = [];
      sorted(list).forEach(function (s) { var k = s.division || "No division"; if (!g[k]) { g[k] = { name: k, riders: [] }; out.push(g[k]); } g[k].riders.push(s); });
      return out;
    }

    /* meets: create, edit, heats and divisions, close, reopen, delete */
    function setManage(id) {
      manage = manage === id ? "" : id; heatsMap = null; act = null; confirm = "";
      if (stopHeats) { stopHeats(); stopHeats = null; }
      if (manage) { var mine = manage; stopHeats = F.listenHeats(mine, function (map) { if (mine !== manage || !map) return; heatsMap = map; if (tab === "meets" && !isTyping()) draw(); }); }
      draw();
    }
    function run(label, p, after) {
      busy = true; mnote = label; mbad = false; act = null; confirm = ""; draw();
      p.then(function (r) { mnote = "Done."; if (after) after(r); })
        .catch(function (e) { mnote = (e && e.text) || msg(e); mbad = true; })
        .then(function () { busy = false; draw(); });
    }
    function printOut(pa) { // opens the print dialog for #printArea (Save as PDF there)
      document.body.classList.add("printing");
      var done = function () { document.body.classList.remove("printing"); if (pa.parentNode) pa.remove(); window.removeEventListener("afterprint", done); };
      window.addEventListener("afterprint", done);
      setTimeout(function () { try { window.print(); } catch (e) { done(); } }, 50);
    }
    function printResults(m) { // the finished meet's results, one table per division and heat
      F.getSnap(m.id).then(function (sn) {
        var divs = (sn && sn.divisions) || [], pa = $("printArea"); if (pa) pa.remove(); pa = el("div"); pa.id = "printArea"; document.body.appendChild(pa);
        pa.appendChild(el("h1", null, m.title || "Club meet")); pa.appendChild(el("p", null, [U.fmtDate(m.date), m.beach].filter(Boolean).join(" · ")));
        if (!divs.length) pa.appendChild(el("p", null, "No results were saved for this meet."));
        divs.forEach(function (d) {
          pa.appendChild(el("h2", null, d.name));
          d.heats.forEach(function (h) {
            pa.appendChild(el("h3", null, h.heat));
            var tb = el("table", "pr-res"), tr = el("tr"), withScores = h.surfers.some(function (x) { return x.waves && x.waves.length; });
            (withScores ? ["Place", "Surfer", "Waves", "Best 2 total"] : ["Place", "Surfer"]).forEach(function (c) { tr.appendChild(el("th", null, c)); }); tb.appendChild(tr);
            h.surfers.forEach(function (x) {
              var row = el("tr"); row.appendChild(el("td", null, String(x.rank || "–"))); row.appendChild(el("td", "pr-name", x.name));
              if (withScores) { row.appendChild(el("td", null, (x.waves || []).map(function (w) { return Number(w).toFixed(2); }).join(", "))); row.appendChild(el("td", null, Number(x.total || 0).toFixed(2))); }
              tb.appendChild(row);
            });
            pa.appendChild(tb);
          });
        });
        printOut(pa);
      }).catch(function (e) { fail(msg(e)); });
    }
    function fail(text) { mnote = text; mbad = true; act = null; confirm = ""; draw(); }
    function once(id) { // the heats of a meet, read once
      return new Promise(function (res, rej) {
        var done = false, stop = null;
        stop = F.listenHeats(id, function (map) { if (done) return; done = true; setTimeout(function () { if (stop) stop(); }, 0); if (map) res(map); else rej(new Error("x")); });
      });
    }
    function bad(text) { var e = new Error(text); e.text = text; return e; }
    function moreMenu(open, items) { var d = el("details", "adm-menu"); d.open = open; d.appendChild(el("summary", null, "More")); items.forEach(function (b) { d.appendChild(b); }); return d; }
    function small(label, cls, fn) { var b = btn(label, cls || "ghost small", fn); b.disabled = busy; return b; }
    function tap(label, key, fn) { // a button that needs a second tap
      var on = confirm === key, b = btn(on ? "Tap again to confirm" : label, "ghost small danger", function () { if (!on) { confirm = key; act = null; return draw(); } confirm = ""; fn(); });
      b.disabled = busy; return b;
    }
    function nameForm(label, initial, ph, onSave) {
      var f = el("form", "jrow"); f.noValidate = true;
      var i = el("input", "jinput"); i.type = "text"; i.value = initial || ""; i.placeholder = ph || label; i.setAttribute("aria-label", label); i.autocomplete = "off";
      var go = el("button", null, "Save"); go.type = "submit"; var cn = btn("Cancel", "ghost", function () { act = null; draw(); });
      f.appendChild(i); f.appendChild(go); f.appendChild(cn);
      f.addEventListener("submit", function (e) { e.preventDefault(); var v = i.value.replace(/\s+/g, " ").trim().slice(0, 40); if (!v) return fail("Enter a name."); onSave(v); });
      setTimeout(function () { i.focus(); i.select(); }, 0); return f;
    }
    function metaForm(m) { // new meet / edit meet details
      var f = el("form", "stack adm-form"); f.noValidate = true;
      function field(label, type, value, ph) { var w = el("div", "field"), l = el("label", null, label), i = el("input"); i.type = type; i.value = value || ""; i.autocomplete = "off"; if (ph) i.placeholder = ph; w.appendChild(l); w.appendChild(i); f.appendChild(w); l.textContent = label; return i; }
      var fn = field("Meet name", "text", m ? m.title : "", "For example: December meet"), fd = field("Date", "date", m ? m.date : ""), fb = field("Beach", "text", m ? m.beach : "", "For example: Cox");
      var row = el("div", "row"), ok = el("button", null, m ? "Save changes" : "Create meet"); ok.type = "submit";
      row.appendChild(ok); row.appendChild(btn("Cancel", "ghost", function () { newForm = false; editId = ""; draw(); })); f.appendChild(row);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var info = { title: fn.value.replace(/\s+/g, " ").trim().slice(0, 40), date: fd.value, beach: fb.value.replace(/\s+/g, " ").trim().slice(0, 60) };
        if (info.title.length < 2) return fail("Enter the meet name."); if (!T.dateOk(info.date)) return fail("Pick the meet date.");
        newForm = false; editId = "";
        run(m ? "Saving…" : "Creating…", m ? F.updateMeet(m.id, info) : F.createMeet(info));
      });
      return f;
    }
    function drawMeets() {
      var top = el("section", "panel"), hd = el("div", "adm-divhead");
      hd.appendChild(el("h2", null, "Meets")); hd.lastChild.style.flex = "1";
      hd.appendChild(small("New meet", "", function () { newForm = !newForm; editId = ""; draw(); }));
      top.appendChild(hd);
      top.appendChild(el("p", "sub", "Create meets, manage divisions and heats, close a meet to publish its results, reopen or delete it."));
      if (mnote) { var n = el("p", "jnote" + (mbad ? " bad" : ""), mnote); n.setAttribute("role", "status"); top.appendChild(n); }
      if (newForm) top.appendChild(metaForm(null));
      view.appendChild(top);
      if (!meetsList) return view.appendChild(U.loadingBox("Loading meets…"));
      if (!meetsList.length) { var e0 = el("section", "panel"); e0.appendChild(el("p", "hint", "No meets yet.")); return view.appendChild(e0); }
      meetsList.forEach(function (m) {
        var c = el("section", "panel adm-meet"), t = el("div", "adm-divhead"), closed = m.status === "closed";
        t.appendChild(el("h3", "heat-title", m.title || "Club meet")); t.lastChild.style.flex = "1";
        t.appendChild(el("span", "badge" + (closed ? " closed" : " live"), closed ? "Closed" : "Open")); c.appendChild(t);
        c.appendChild(el("p", "when", [U.fmtDate(m.date), m.beach].filter(Boolean).join(" · ")));
        var row = el("div", "jrow");
        if (!closed) {
          row.appendChild(small(manage === m.id ? "Hide heats" : "Manage heats", "ghost small", function () { setManage(m.id); }));
          row.appendChild(small("Edit details", "ghost small", function () { editId = editId === m.id ? "" : m.id; newForm = false; draw(); }));
          row.appendChild(tap("Close meet", "close:" + m.id, function () {
            run("Closing…", once(m.id).then(function (map) {
              var hs = Object.keys(map).map(function (k) { return map[k]; });
              if (hs.some(function (h) { return h.status === "live"; })) throw bad("A heat is still live. Ask the head judge to set it to Heat is over first.");
              var snap = T.publicMeet(Object.assign({ id: m.id }, m), map), issues = [];
              if (!snap.divisions.length) throw bad("Nothing has been scored in this meet yet.");
              var waiting = hs.filter(function (h) { return !h.status && h.s && Object.keys(h.s).length; }).length;
              if (waiting) issues.push(waiting + (waiting === 1 ? " heat has riders but was never run" : " heats have riders but were never run"));
              var unscored = 0; snap.divisions.forEach(function (d) { d.heats.forEach(function (h) { if (h.status === "complete") h.surfers.forEach(function (x) { if (!x.waves.length) unscored++; }); }); });
              if (unscored) issues.push(unscored + (unscored === 1 ? " rider in a finished heat has no score" : " riders in finished heats have no score"));
              if (issues.length && closeWarn !== m.id) { closeWarn = m.id; throw bad("Before closing: " + issues.join("; ") + ". To close anyway, tap Close meet again, then confirm."); }
              closeWarn = "";
              return F.closeMeet(m.id, snap);
            }), function () { if (manage === m.id) setManage(m.id); });
          }));
        } else {
          row.appendChild(small("Results PDF", "ghost small", function () { printResults(m); }));
          row.appendChild(tap("Reopen", "reopen:" + m.id, function () { run("Reopening…", F.reopenMeet(m.id)); }));
        }
        row.appendChild(small("Delete meet", "ghost small danger", function () { delId = delId === m.id ? "" : m.id; editId = ""; draw(); }));
        c.appendChild(row);
        if (editId === m.id) c.appendChild(metaForm(m));
        if (delId === m.id) {
          var f = el("form", "stack"); f.noValidate = true; f.appendChild(el("p", "err", "This permanently deletes " + (m.title || "this meet") + " and every score. Type DELETE to confirm."));
          var r2 = el("div", "jrow"), ip = el("input", "jinput"); ip.type = "text"; ip.placeholder = "Type DELETE"; ip.autocomplete = "off";
          var go = el("button", "danger", "Delete meet"); go.type = "submit";
          r2.appendChild(ip); r2.appendChild(go); r2.appendChild(btn("Cancel", "ghost", function () { delId = ""; draw(); })); f.appendChild(r2); c.appendChild(f);
          f.addEventListener("submit", function (e) {
            e.preventDefault(); if (ip.value.trim() !== "DELETE") return fail("Type DELETE exactly to confirm.");
            delId = ""; if (manage === m.id) { manage = ""; if (stopHeats) { stopHeats(); stopHeats = null; } }
            run("Deleting…", F.heatIds(m.id).then(function (ids) { return F.deleteMeet(m.id, ids); }));
          });
        }
        if (manage === m.id && !closed) c.appendChild(heatsPanel(m));
        view.appendChild(c);
      });
    }
    function hasScores(h, sid) {
      return ["j1", "j2", "j3", "j4"].some(function (k) { return h[k] && h[k][sid] && h[k][sid].length; }) || ((h.ov || {})[sid] || []).some(function (x) { return typeof x === "number" && x >= 0; });
    }
    function roundOf(name) { var t = String(name || "").toLowerCase(); return /quarter/.test(t) ? 1 : /semi/.test(t) ? 2 : /final/.test(t) ? 3 : 0; }
    function startRound(heats) { // the earliest round that has riders in it; Finals when nobody is placed yet
      var rs = heats.filter(function (h) { return h.n > 0; }).map(function (h) { return roundOf(h.name); });
      return rs.length ? Math.min.apply(null, rs) : 3;
    }
    function moveRider(m, fromId, sid, toId) {
      var from = heatsMap && heatsMap[fromId], to = heatsMap && heatsMap[toId]; if (!from || !to || fromId === toId) return;
      var name = ((from.s || {})[sid] || {}).n || "This rider";
      if (hasScores(from, sid)) return fail(name + " already has scores in this heat, so they cannot be moved.");
      if (to.status === "closed" || from.status === "closed") return fail("A closed heat cannot be changed.");
      if (Object.keys(to.s || {}).some(function (k) { return nname(to.s[k].n) === nname(name); })) return fail(name + " is already in that heat.");
      run("Moving…", F.moveSurfer(m.id, fromId, toId, sid, name));
    }
    function heatsPanel(m) {
      var box = el("div", "adm-heats");
      if (!heatsMap) { box.appendChild(U.loadingBox("Loading heats…")); return box; }
      var list = Object.keys(heatsMap).map(function (id) {
        var h = heatsMap[id], cm = T.heatColors(h), riders = Object.keys(h.s || {}).map(function (sid) { return { sid: sid, name: h.s[sid].n || "", o: h.s[sid].o || 0, color: cm[sid], scored: hasScores(h, sid) }; }).sort(function (a, b2) { return a.o - b2.o; });
        return { id: id, division: h.division || "", di: h.di || 0, name: h.name || "", hi: h.hi || 0, status: h.status || "", n: riders.length, riders: riders };
      }).sort(function (a, b2) { return (a.di - b2.di) || (a.hi - b2.hi); });
      var divs = [], idx = {};
      list.forEach(function (h) { var d = idx[h.division]; if (!d) { d = idx[h.division] = { name: h.division, di: h.di, heats: [] }; divs.push(d); } d.heats.push(h); });
      var redo = el("div", "jrow");
      redo.appendChild(small("Redo heat creation", "ghost small", function () { tab = "signups"; planOpen = true; walkinOpen = false; planTarget = m.id; planHeats = null; confirm = ""; draw(); window.scrollTo(0, 0); }));
      var ridersAll = []; list.forEach(function (h) { if (h.status !== "closed") h.riders.forEach(function (r) { if (!r.scored) ridersAll.push({ heat: h.id, sid: r.sid }); }); });
      if (ridersAll.length) redo.appendChild(tap("Empty all heats (" + ridersAll.length + ")", "emptyall", function () {
        run("Emptying…", Promise.all(ridersAll.map(function (x) { return F.removeSurfer(m.id, x.heat, x.sid); })), function () { mnote = "Took " + ridersAll.length + " riders out of the heats. Riders who have scores were left in."; });
      }));
      redo.appendChild(small("Print heat list", "ghost small", function () { printSheets("list"); }));
      box.appendChild(redo);
      function printSheets(kind) { // paper backup: the heat list
        var pa = $("printArea"); if (pa) pa.remove(); pa = el("div"); pa.id = "printArea"; document.body.appendChild(pa);
        var head = [m.title, U.fmtDate(m.date), m.beach].filter(Boolean).join(" · ");
        if (kind === "list") {
          pa.appendChild(el("h1", null, "Heat list")); pa.appendChild(el("p", null, head));
          divs.forEach(function (d) {
            var hs = d.heats.filter(function (h) { return h.n; }); if (!hs.length) return;
            pa.appendChild(el("h2", null, d.name));
            hs.forEach(function (h) { pa.appendChild(el("h3", null, h.name)); var ol = el("ol"); h.riders.forEach(function (r) { ol.appendChild(el("li", null, r.name)); }); pa.appendChild(ol); });
          });
        }
        printOut(pa);
      }
      var sizeRow = el("div", "jrow adm-sizerow"); sizeRow.appendChild(el("span", "jlabel", "Riders per heat:"));
      var ss = el("select"); ss.setAttribute("aria-label", "Riders per heat");
      [3, 4, 5, 6, 7, 8].forEach(function (n) { var o = el("option", null, String(n)); o.value = String(n); ss.appendChild(o); }); ss.value = String(heatSize);
      ss.addEventListener("change", function () { setHeatSize(parseInt(ss.value, 10)); draw(); }); sizeRow.appendChild(ss);
      sizeRow.appendChild(el("small", "adm-n", "Used to show open spots. Drag a name onto another heat to move them, or use Move to."));
      box.appendChild(sizeRow);
      var optCache = {};
      function moveOptions(fromId) { // the "Move…" choices for riders of one heat, built once and copied per rider
        if (optCache[fromId]) return optCache[fromId];
        var fr = document.createDocumentFragment(), o0 = el("option", null, "Move…"); o0.value = ""; fr.appendChild(o0);
        divs.forEach(function (dd) { var og = el("optgroup"); og.label = dd.name; dd.heats.forEach(function (hh) { if (hh.id !== fromId && hh.status !== "closed") { var o = el("option", null, hh.name); o.value = hh.id; og.appendChild(o); } }); if (og.children.length) fr.appendChild(og); });
        return (optCache[fromId] = fr);
      }
      divs.forEach(function (d) {
        var total = d.heats.reduce(function (a, h) { return a + h.n; }, 0), dv = el("div", "adm-div2" + (total ? "" : " empty")), t = el("div", "adm-divhead");
        t.appendChild(el("strong", "adm-dname", d.name + (total ? " · " + total + (total === 1 ? " rider" : " riders") : ""))); t.lastChild.style.flex = "1";
        var key = "div:" + d.name;
        t.appendChild(small("Add rider to division", "ghost small", function () { act = { k: "walkin", key: key }; confirm = ""; draw(); }));
        t.appendChild(moreMenu(confirm === "deldiv:" + d.name, [
          small("Rename", "ghost small", function () { act = { k: "rendiv", key: key }; confirm = ""; draw(); }),
          small("Add heat", "ghost small", function () { act = { k: "addheat", key: key }; confirm = ""; draw(); }),
          tap("Delete division", "deldiv:" + d.name, function () {
            if (divs.length < 2) return fail("A meet needs at least one division.");
            run("Deleting…", F.deleteHeats(m.id, d.heats.map(function (h) { return h.id; })));
          })]));
        dv.appendChild(t);
        if (act && act.key === key) {
          if (act.k === "rendiv") dv.appendChild(nameForm("New division name", d.name, "", function (v) {
            if (divs.some(function (x) { return x !== d && x.name.toLowerCase() === v.toLowerCase(); })) return fail("There is already a division with that name.");
            run("Saving…", F.renameDivision(m.id, d.heats.map(function (h) { return h.id; }), v));
          }));
          if (act.k === "addheat") dv.appendChild(nameForm("New heat name", "", "New heat name", function (v) {
            if (d.heats.some(function (x) { return x.name.toLowerCase() === v.toLowerCase(); })) return fail("This division already has a heat with that name.");
            run("Adding…", F.addHeat(m.id, d.name, d.di, v, d.heats.reduce(function (a, x) { return Math.max(a, x.hi); }, 0) + 1));
          }));
          if (act.k === "walkin") dv.appendChild(nameForm("Rider name", "", "Rider name", function (v) {
            // goes to the first-round heat with the most room
            var low = startRound(d.heats);
            var cands = d.heats.filter(function (h) { return roundOf(h.name) === low && h.status !== "closed"; });
            if (!cands.length) return fail("There is no open heat in " + d.name + " to add to.");
            if (d.heats.some(function (h) { return h.riders.some(function (r) { return nname(r.name) === nname(v); }); })) return fail(v + " is already in " + d.name + ".");
            cands.sort(function (x, y) { return (x.n - y.n) || (x.hi - y.hi); });
            run("Adding…", F.addSurfer(m.id, cands[0].id, T.newId(), v, Date.now()), function () { mnote = "Added " + v + " to " + d.name + ", " + cands[0].name + "."; });
          }));
        }
        var ul = el("ul", "adm-heatlist"), ulEmpty = el("ul", "adm-heatlist");
        var lowRound = startRound(d.heats);
        d.heats.forEach(function (h) {
          var li = el("li", "adm-heat" + (h.n ? "" : " empty")), line = el("div", "adm-rider"), hk = "heat:" + h.id;
          line.appendChild(el("span", "adm-name", h.name));
          var info = h.n + (h.n === 1 ? " rider" : " riders") + (h.status === "live" ? " · live" : h.status === "complete" ? " · finished" : h.status === "closed" ? " · closed" : "");
          line.appendChild(el("small", "adm-n", info));
          if (roundOf(h.name) === lowRound && h.n > 0 && h.n < heatSize && h.status === "") line.appendChild(el("span", "adm-spots", (heatSize - h.n) + (heatSize - h.n === 1 ? " spot open" : " spots open")));
          if (h.n > 6) line.appendChild(el("span", "adm-flag", "Crowded"));
          line.appendChild(small("Add here", "ghost small", function () { act = { k: "addrider", key: hk }; confirm = ""; draw(); }));
          line.appendChild(moreMenu(confirm === "delheat:" + h.id, [
            small("Rename", "ghost small", function () { act = { k: "renheat", key: hk }; confirm = ""; draw(); }),
            tap(h.n ? "Delete (" + h.n + ")" : "Delete", "delheat:" + h.id, function () {
              if (d.heats.length < 2) return fail("A division needs at least one heat. Delete the division instead.");
              run("Deleting…", F.deleteHeat(m.id, h.id));
            })]));
          li.appendChild(line);
          if (h.riders.length) {
            var chips = el("div", "adm-chips2");
            h.riders.forEach(function (r) {
              var chip = el("span", "adm-chip" + (r.scored ? " scored" : "")); var rc = r.color && T.colorInfo(r.color); if (rc) { var rsw = el("button", "cdot cdot-btn"); rsw.type = "button"; rsw.style.background = rc.hex; rsw.title = rc.name + ": tap to change colour"; rsw.setAttribute("aria-label", "Change jersey colour for " + r.name + " (now " + rc.name + ")"); rsw.addEventListener("click", function () { var k = h.id + ":" + r.sid; cpk = cpk === k ? "" : k; draw(); }); chip.appendChild(rsw); } chip.appendChild(el("span", null, r.name));
              if (r.scored) chip.title = "Has scores: cannot be moved";
              else {
                var mv = el("select", "adm-move"); mv.setAttribute("aria-label", "Move " + r.name + " to another heat");
                mv.appendChild(moveOptions(h.id).cloneNode(true));
                mv.addEventListener("change", function () { if (mv.value) moveRider(m, h.id, r.sid, mv.value); });
                chip.appendChild(mv);
                var x = btn(confirm === "rm:" + h.id + r.sid ? "Remove?" : "×", "adm-x", function () { var k = "rm:" + h.id + r.sid; if (confirm !== k) { confirm = k; return draw(); } confirm = ""; run("Removing…", F.removeSurfer(m.id, h.id, r.sid)); });
                x.setAttribute("aria-label", "Remove " + r.name); chip.appendChild(x);
                dragSource(chip, "rider:" + h.id + ":" + r.sid);
              }
              chips.appendChild(chip);
            });
            li.appendChild(chips);
            var who = h.riders.filter(function (r) { return cpk === h.id + ":" + r.sid; })[0];
            if (who && heatsMap && heatsMap[h.id]) {
              var pk = el("div", "cpick adm-cpick"); pk.setAttribute("role", "group"); pk.setAttribute("aria-label", "Jersey colour for " + who.name);
              pk.appendChild(el("p", "hint", "Colour for " + who.name + ". If someone else in this heat has it, you swap."));
              T.COLORS.forEach(function (x) {
                var holder = h.riders.filter(function (o) { return o.color === x[0] && o.sid !== who.sid; })[0];
                var cb = el("button", "cswatch" + (x[0] === who.color ? " on" : "")); cb.type = "button"; cb.style.background = x[2]; cb.disabled = busy;
                cb.setAttribute("aria-label", x[1] + (holder ? ", swaps with " + holder.name : "")); cb.title = x[1] + (holder ? " (swaps with " + holder.name + ")" : "");
                cb.appendChild(el("span", "cwl", x[1]));
                cb.addEventListener("click", function () {
                  cpk = ""; if (x[0] === who.color) return draw();
                  run("Saving colour…", F.setColors(m.id, h.id, T.recolor(heatsMap[h.id], who.sid, x[0])));
                });
                pk.appendChild(cb);
              });
              li.appendChild(pk);
            }
          }
          if (act && act.key === hk) {
            if (act.k === "renheat") li.appendChild(nameForm("New heat name", h.name, "", function (v) {
              if (d.heats.some(function (x) { return x !== h && x.name.toLowerCase() === v.toLowerCase(); })) return fail("This division already has a heat with that name.");
              run("Saving…", F.renameHeat(m.id, h.id, v));
            }));
            if (act.k === "addrider") li.appendChild(nameForm("Rider name", "", "Rider name", function (v) {
              if (h.riders.some(function (r) { return nname(r.name) === nname(v); })) return fail(v + " is already in this heat.");
              if (h.status === "closed") return fail("A closed heat cannot be changed.");
              run("Adding…", F.addSurfer(m.id, h.id, T.newId(), v, Date.now()));
            }));
          }
          dropTarget(li, function (payload) { var p = payload.split(":"); if (p[0] === "rider") moveRider(m, p[1], p[2], h.id); });
          (h.n || h.status ? ul : ulEmpty).appendChild(li);
        });
        dv.appendChild(ul);
        if (ulEmpty.children.length) { // heats with nobody in them stay out of the way until opened
          var ed = el("details", "adm-emptyheats"), ek = d.name;
          ed.appendChild(el("summary", null, (ul.children.length ? "Empty heats" : "Heats") + " (" + ulEmpty.children.length + ")"));
          ed.appendChild(ulEmpty);
          ed.open = !!emptyOpen[ek] || (!!act && ulEmpty.querySelector("form") !== null) || confirm.indexOf("delheat:") === 0 && d.heats.some(function (h) { return confirm === "delheat:" + h.id && !h.n; });
          ed.addEventListener("toggle", function () { emptyOpen[ek] = ed.open; });
          dv.appendChild(ed);
        }
        box.appendChild(dv);
      });
      var ad = el("div", "adm-div2"); ad.appendChild(small("Add division", "ghost small", function () { act = { k: "adddiv", key: "adddiv" }; confirm = ""; draw(); }));
      if (act && act.k === "adddiv") ad.appendChild(nameForm("New division name", "", "New division name", function (v) {
        if (divs.some(function (x) { return x.name.toLowerCase() === v.toLowerCase(); })) return fail("There is already a division with that name.");
        var di = divs.reduce(function (a, x) { return Math.max(a, x.di); }, 0) + 1;
        run("Adding…", F.addDivision(m.id, v, di));
      }));
      box.appendChild(ad); return box;
    }

    /* newsletter */
    function drawNews() {
      var c = el("section", "panel"); c.appendChild(el("h2", null, "Newsletter"));
      if (!subs) { c.appendChild(U.loadingBox("Loading…")); return view.appendChild(c); }
      c.appendChild(el("p", "sub", subs.length + (subs.length === 1 ? " person is" : " people are") + " subscribed. Each one agreed to get club emails."));
      c.appendChild(btn("Download CSV", "ghost small", function () {
        var rows = [["Received", "Name", "Email", "Consent wording"]]; subs.forEach(function (s) { rows.push([stamp(s.created), s.name, s.email, s.consentText]); }); download("newsletter.csv", csv(rows));
      }));
      var ul = el("div", "adm-list");
      subs.slice().sort(function (a, b) { return (b.created || 0) - (a.created || 0); }).forEach(function (s) {
        var r = el("div", "jrow past"); r.appendChild(el("span", "jlabel", (s.name ? s.name + " · " : "") + s.email));
        var id = s.id; r.appendChild(btn(confirm === id ? "Tap again to remove" : "Remove", "ghost small danger", function () { if (confirm !== id) { confirm = id; return draw(); } confirm = ""; F.deleteListItem("subscribers", id).catch(function () {}); }));
        ul.appendChild(r);
      });
      c.appendChild(ul); view.appendChild(c);
    }


    /* waivers: who has signed (online or on paper) for the picked meet */
    function wvFor(name) { var n = nname(name); return (waivers || []).filter(function (w) { return w.meet === pickMeet && nname(w.rider) === n; }); }
    function wvSub() {
      if (!signups || !waivers) return "";
      var list = signups.filter(function (s) { return s.meet === pickMeet; });
      return list.length ? list.filter(function (s) { return wvFor(s.name).length; }).length + "/" + list.length : "";
    }

    /* printable copies of waivers: the browser's Print dialog can "Save as PDF" */
    function printWaivers(list) {
      var old = document.getElementById("printArea"); if (old) old.remove();
      var host = el("div"); host.id = "printArea";
      var W = U.WAIVER || { ver: "", sections: [] };
      list.forEach(function (w) {
        var pg = el("section", "pw");
        pg.appendChild(el("h1", null, "Tofino Boardriders Club"));
        pg.appendChild(el("p", "pw-sub", "Beach sporting event: participant waiver and release"));
        var dl = el("dl", "pw-dl");
        [["Meet", w.meet], ["Rider", w.rider], ["Rider under 19", w.minor ? "Yes: signed by parent or legal guardian" : "No: signed by the rider"], [w.minor ? "Parent or guardian" : "Signed by", w.paper ? "On paper (marked by the organizer)" : w.signer], ["Relationship", w.paper || !w.minor ? "" : w.relation], ["Phone or email", w.paper ? "" : w.contact], ["Signed on", stamp(w.created)], ["Wording version", w.ver]].forEach(function (r) { if (!r[1]) return; dl.appendChild(el("dt", null, r[0])); dl.appendChild(el("dd", null, r[1])); });
        pg.appendChild(dl);
        if (w.paper) pg.appendChild(el("p", "pw-note", "The signed paper copy is kept separately by the club. " + (w.note || "")));
        else {
          if (W.ver === w.ver) W.sections.forEach(function (s) { pg.appendChild(el("h2", null, s.h)); s.p.forEach(function (t) { pg.appendChild(el("p", "pw-p", t)); }); });
          else pg.appendChild(el("p", "pw-note", "This waiver was signed under wording version " + w.ver + ". The wording of that version is kept in the club records."));
          if (w.sig && w.sig.length > 40 && /^data:image\/png;base64,/.test(w.sig)) { pg.appendChild(el("p", "pw-label", "Signature")); var im = el("img", "pw-sig"); im.src = w.sig; im.alt = "Signature of " + (w.signer || w.rider); pg.appendChild(im); }
        }
        host.appendChild(pg);
      });
      document.body.appendChild(host); document.body.classList.add("wv-printing");
      var done = function () { document.body.classList.remove("wv-printing"); var p = document.getElementById("printArea"); if (p) p.remove(); window.removeEventListener("afterprint", done); };
      window.addEventListener("afterprint", done);
      setTimeout(function () { window.print(); }, 150);
    }
    function wvDetails(w) {
      var d = el("div", "adm-wv");
      var dl = el("dl", "adm-dl");
      [["Rider", w.rider], ["Signed by", w.paper ? "On paper" : w.signer], ["Relationship", w.paper ? "" : w.relation], ["Rider under 19", w.minor ? "Yes" : "No"], ["Contact", w.contact], ["Signed", stamp(w.created)], ["Wording version", w.ver], ["Meet", w.meet], ["Note", w.note]].forEach(function (r) { if (!r[1]) return; dl.appendChild(el("dt", null, r[0])); dl.appendChild(el("dd", null, r[1])); });
      d.appendChild(dl);
      if (w.sig && w.sig.length > 40 && /^data:image\/png;base64,/.test(w.sig)) { var im = el("img", "wvsig"); im.src = w.sig; im.alt = "Signature of " + (w.signer || w.rider); d.appendChild(im); }
      var wd = U.WAIVER && U.WAIVER.ver === w.ver ? null : el("p", "hint", "This waiver was signed under wording version " + w.ver + ".");
      if (wd) d.appendChild(wd);
      d.appendChild(btn("Print / save this waiver as PDF", "ghost small", function () { printWaivers([w]); }));
      d.appendChild(btn(confirm === "wvdel" + w.id ? "Tap again to delete this waiver" : "Delete this waiver", "ghost small danger", function () {
        if (confirm !== "wvdel" + w.id) { confirm = "wvdel" + w.id; return draw(); } confirm = ""; wvOpen = ""; F.deleteListItem("waivers", w.id).catch(function () {});
      }));
      return d;
    }
    function drawWaivers() {
      if (wvErr && !waivers) { var ec = el("section", "panel"); ec.appendChild(el("h2", null, "Waivers")); ec.appendChild(el("p", "err", "The waivers cannot be read yet. Publish the newest firestore.rules in the Firebase console (Firestore Database, Rules), then refresh this page.")); return view.appendChild(ec); }
      if (!signups || !waivers) return view.appendChild(U.loadingBox("Loading waivers…"));
      var ms = wvMeets();
      if (ms.length && !ms.some(function (m) { return m.name === pickMeet; })) pickMeet = ms[0].name;
      var list = signups.filter(function (s) { return s.meet === pickMeet; }).sort(function (a, b) { return nname(a.name) < nname(b.name) ? -1 : 1; });
      var c = el("section", "panel"); c.appendChild(el("h2", null, "Waivers"));
      if (ms.length > 1) { c.appendChild(el("p", "level", "Meet")); c.appendChild(tabRow(ms.map(function (m) { return { id: m.name, label: m.name, sub: m.n + " signed up" }; }), pickMeet, "Meets", function (id) { pickMeet = id; confirm = ""; wvOpen = ""; draw(); })); }
      var signed = list.filter(function (s) { return wvFor(s.name).length; });
      var head = el("div", "adm-head"), tl = el("div");
      head.appendChild(el("div", "adm-total", signed.length + "/" + list.length));
      tl.appendChild(el("strong", null, "riders with a waiver")); tl.appendChild(el("small", null, pickMeet || "No sign-ups yet")); head.appendChild(tl); c.appendChild(head);
      var tools = el("div", "jrow");
      tools.appendChild(btn(wvMissing ? "Show everyone" : "Show missing only", "ghost small", function () { wvMissing = !wvMissing; draw(); }));
      tools.appendChild(btn("Download CSV", "ghost small", function () {
        var rows = [["Signed", "Meet", "Rider", "Under 19", "Signed by", "Relationship", "Contact", "On paper", "Wording version"]];
        (waivers || []).slice().sort(function (a, b) { return (a.created || 0) - (b.created || 0); }).forEach(function (w) { rows.push([stamp(w.created), w.meet, w.rider, w.minor ? "yes" : "no", w.paper ? "" : w.signer, w.paper ? "" : w.relation, w.contact || "", w.paper ? "yes" : "", w.ver]); });
        download("waivers.csv", csv(rows));
      }));
      tools.appendChild(btn("Save all as PDF", "ghost small", function () {
        var all = (waivers || []).filter(function (w) { return w.meet === pickMeet; }).sort(function (x, y) { return nname(x.rider) < nname(y.rider) ? -1 : 1; });
        if (!all.length) return; printWaivers(all);
      }));
      c.appendChild(tools);
      var ul = el("div", "adm-list"), shown = 0;
      list.forEach(function (s) {
        var ws = wvFor(s.name); if (wvMissing && ws.length) return; shown++;
        var r = el("div", "jrow past"), lab = el("span", "jlabel", s.name + " · " + s.division); r.appendChild(lab);
        var w = ws[0];
        if (w) { r.appendChild(el("span", "wv-chip ok", w.paper ? "Paper" : "Signed")); if (w.minor) r.appendChild(el("span", "wv-chip min", "Under 19")); r.appendChild(btn(wvOpen === w.id ? "Hide" : "View", "ghost small", function () { wvOpen = wvOpen === w.id ? "" : w.id; confirm = ""; draw(); })); }
        else {
          r.appendChild(el("span", "wv-chip miss", "Missing"));
          r.appendChild(btn(confirm === "wvpaper" + s.id ? "Tap again to confirm" : "Mark signed", "ghost small", function () {
            if (confirm !== "wvpaper" + s.id) { confirm = "wvpaper" + s.id; return draw(); } confirm = "";
            F.addWaivers([{ meet: pickMeet, rider: s.name, minor: false, signer: "On paper", relation: "", contact: "paper", sig: "data:image/png;base64,", ver: "paper", created: Date.now(), paper: true, note: "Marked signed by the organizer (paper waiver)." }]).catch(function () {});
          }));
        }
        ul.appendChild(r);
        if (w && wvOpen === w.id) ul.appendChild(wvDetails(w));
      });
      if (!list.length) ul.appendChild(el("p", "hint", "No sign-ups for this meet yet."));
      else if (!shown) ul.appendChild(el("p", "hint", "Everyone has a waiver."));
      c.appendChild(ul);
      // waivers for this meet that match nobody on the list (spelling differences, or the rider is not signed up yet)
      var names = {}; list.forEach(function (s) { names[nname(s.name)] = 1; });
      var loose = (waivers || []).filter(function (w) { return w.meet === pickMeet && !names[nname(w.rider)]; });
      if (loose.length) {
        c.appendChild(el("h3", "heat-title", "Waivers with no matching sign-up"));
        c.appendChild(el("p", "hint", "The name is spelled differently, or the rider is not signed up. Open one to see who signed it. To fix a mismatch, tap Mark signed on the rider above."));
        var ul2 = el("div", "adm-list");
        loose.forEach(function (w) {
          var r = el("div", "jrow past"); r.appendChild(el("span", "jlabel", w.rider + (w.signer && w.signer !== w.rider ? " (signed by " + w.signer + ")" : "")));
          r.appendChild(btn(wvOpen === w.id ? "Hide" : "View", "ghost small", function () { wvOpen = wvOpen === w.id ? "" : w.id; confirm = ""; draw(); })); ul2.appendChild(r);
          if (wvOpen === w.id) ul2.appendChild(wvDetails(w));
        });
        c.appendChild(ul2);
      }
      view.appendChild(c);
    }

    /* sign-up page details */
    function drawSite() {
      var c = el("section", "panel"), f = el("form", "stack"); f.noValidate = true;
      c.appendChild(el("h2", null, "Sign-up page")); c.appendChild(el("p", "sub", "These details show on the Home and Meet sign up pages."));
      var fields = {};
      function fld(key, label, type, ph) {
        var w = el("div", "field"), l = el("label", null, label), i = el(type === "area" ? "textarea" : "input");
        if (type !== "area") i.type = type; i.id = "adm-" + key; i.autocomplete = "off"; if (ph) i.placeholder = ph; l.setAttribute("for", i.id); w.appendChild(l); w.appendChild(i); f.appendChild(w); fields[key] = i;
      }
      fld("title", "Meet name", "text", "December meet"); fld("date", "Date (leave empty if not set)", "date"); fld("time", "Start time", "text", "9:00 am"); fld("beach", "Beach", "text", "Beach to be announced"); fld("note", "Note under the details", "area");
      var open = el("select"); open.id = "adm-open"; [["yes", "Sign-ups are open"], ["no", "Sign-ups are closed"]].forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; open.appendChild(op); });
      var ow = el("div", "field"); ow.appendChild(el("label", null, "Sign-ups")); ow.appendChild(open); f.appendChild(ow);
      var note = el("p", "jnote", ""), save = el("button", null, "Save sign-up page"); save.type = "submit"; f.appendChild(save); f.appendChild(note); c.appendChild(f); view.appendChild(c);
      F.getSite().then(function (m) { m = m || {}; fields.title.value = m.title || ""; fields.date.value = m.date || ""; fields.time.value = m.time || ""; fields.beach.value = m.beach || ""; fields.note.value = m.note || ""; open.value = m.signupOpen === false ? "no" : "yes"; });
      f.addEventListener("submit", function (e) {
        e.preventDefault(); save.disabled = true; note.className = "jnote"; note.textContent = "Saving…";
        F.setSite({ title: fields.title.value.trim().slice(0, 60), date: fields.date.value, time: fields.time.value.trim().slice(0, 30), beach: fields.beach.value.trim().slice(0, 80), note: fields.note.value.trim().slice(0, 300), signupOpen: open.value === "yes" })
          .then(function () { note.textContent = "Saved. The Home and Meet sign up pages show it now."; })
          .catch(function (x) { note.className = "jnote bad"; note.textContent = msg(x); }).then(function () { save.disabled = false; });
      });
    }

    stops.push(F.listenMeets({}, function (l) { if (l) { meetsList = l; if (tab === "meets" && !isTyping()) draw(); else drawTabs(); } }));
    stops.push(F.listenList("signups", function (l) { if (l) { signups = l; if (tab === "signups" && !isTyping()) draw(); else drawTabs(); } }));
    stops.push(F.listenList("waivers", function (l, bad) { if (bad) { wvErr = true; if (tab === "waivers") draw(); return; } if (l) { wvErr = false; waivers = l; if (tab === "waivers" && !isTyping()) draw(); else drawTabs(); } }));
    stops.push(F.listenList("subscribers", function (l) { if (l) { subs = l; if (tab === "news") draw(); else drawTabs(); } }));
    function isTyping() { var a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); }
    draw();
  }

  host.appendChild(U.loadingBox("Loading…"));
  F.me().then(function (me) { if (me && me.role === "organizer") app(); else showLogin(""); });
})();
