/* Tofino Boardriders Club: Admin page (organizer only): sign-ups, newsletter, sign-up page details, October and November results. */
(function () {
  "use strict";
  var U = window.TBC_UI, T = window.TBC;
  if (!U || !T || !U.$("adminApp")) return;
  var el = U.el, $ = U.$, tabRow = U.tabRow, F = T.fb, host = $("adminApp");
  if (!T.configured) return U.showMessage(host, "The database is not connected yet.");

  /* October and November: finishing order only (no wave scores were recorded for these two meets). */
  function places(names) { return names.map(function (n, i) { return { name: n, rank: i + 1, total: 0, waves: [], best: [] }; }); }
  function div(name, names) { return { name: name, heats: [{ heat: "Finals", status: "placings", surfers: places(names) }] }; }
  var OLD = [
    { title: "October", date: "2026-10-18", beach: "North Chesterman", divisions: [
      div("U18 Girls", ["Snow", "Ella", "Savannah", "Jade", "Bryna"]),
      div("U18 Boys", ["Shea", "Mica", "Dusty", "Eddie", "Jules"]),
      div("Open Women", ["Jasmine", "Aqua", "Jade", "Ella", "Savannah", "Snow"]),
      div("Open Men", ["Shea", "Harrison", "Kai", "Aaron", "Cole"]),
      div("Masters Women", ["Joey", "Sarah", "Laura", "Carley"])] },
    { title: "November", date: "2026-11-28", beach: "North Chesterman", divisions: [
      div("U14 Girls", ["Millie", "Ella", "Roo"]),
      div("U14 Boys", ["Rufus", "Smith", "Owen", "Theo"]),
      div("U18 Boys", ["Clay", "Shea", "Mica", "Sloan"]),
      div("Women 20-30", ["Ocea", "Jasmine", "Jade", "Mev"]),
      div("Women 30+", ["Kat", "Joey", "Sarah", "Carly"]),
      div("Open Men", ["Raph", "Kieren", "Aran", "Oli"])] }
  ];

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
    var tab = "signups", stops = [], signups = null, subs = null, pickMeet = "", confirm = "", box = el("div", "stack");
    var meetsList = null, manage = "", heatsMap = null, stopHeats = null, act = null, mnote = "", mbad = false, busy = false, newForm = false, editId = "", delId = "";
    var bar = el("div", "jbar"), who = el("span", "jwho", "Organizer"), out = btn("Log out", "ghost small", function () {
      stops.forEach(function (s) { s(); }); if (stopHeats) stopHeats(); F.logout().then(function () { showLogin(""); });
    });
    bar.appendChild(who); bar.appendChild(out); host.appendChild(bar);
    var tabs = el("div"), view = el("div", "stack"); host.appendChild(tabs); host.appendChild(view);
    function drawTabs() {
      tabs.textContent = "";
      tabs.appendChild(tabRow([{ id: "signups", label: "Sign-ups", sub: signups ? String(count()) : "" }, { id: "meets", label: "Meets", sub: meetsList ? String(meetsList.filter(function (m) { return m.status !== "closed"; }).length) + " open" : "" }, { id: "news", label: "Newsletter", sub: subs ? String(subs.length) : "" }, { id: "site", label: "Sign-up page" }, { id: "old", label: "Old results" }], tab, "Admin sections", function (id) { tab = id; confirm = ""; draw(); }));
    }
    function count() { return (signups || []).filter(function (s) { return s.meet === pickMeet; }).length; }
    function draw() { drawTabs(); view.textContent = ""; ({ signups: drawSignups, meets: drawMeets, news: drawNews, site: drawSite, old: drawOld })[tab](); }

    /* sign-ups, grouped by division so the organizer can build the heats */
    function meets() {
      var m = {}; (signups || []).forEach(function (s) { var x = m[s.meet] || (m[s.meet] = { n: 0, last: 0 }); x.n++; x.last = Math.max(x.last, s.created || 0); });
      return Object.keys(m).sort(function (a, b) { return m[b].last - m[a].last; }).map(function (k) { return { name: k, n: m[k].n }; });
    }
    function drawSignups() {
      var ms = meets();
      if (!signups) return view.appendChild(U.loadingBox("Loading sign-ups…"));
      if (!ms.length) { var e0 = el("section", "panel"); e0.appendChild(el("p", "hint", "No sign-ups yet. They show here as soon as someone signs up on the Meet sign up page.")); return view.appendChild(e0); }
      if (!ms.some(function (m) { return m.name === pickMeet; })) pickMeet = ms[0].name;
      var list = signups.filter(function (s) { return s.meet === pickMeet; });
      var head = el("section", "panel");
      if (ms.length > 1) { head.appendChild(el("p", "level", "Meet")); head.appendChild(tabRow(ms.map(function (m) { return { id: m.name, label: m.name, sub: m.n + " signed up" }; }), pickMeet, "Meets", function (id) { pickMeet = id; confirm = ""; draw(); })); }
      var top = el("div", "adm-head");
      top.appendChild(el("div", "adm-total", String(list.length))); var tl = el("div"); tl.appendChild(el("strong", null, list.length === 1 ? "rider signed up" : "riders signed up")); tl.appendChild(el("small", null, pickMeet)); top.appendChild(tl);
      var tools = el("div", "jrow");
      tools.appendChild(btn("Download CSV", "ghost small", function () {
        var rows = [["Received", "Meet", "Division", "Name", "Email", "Phone", "Notes"]];
        sorted(list).forEach(function (s) { rows.push([stamp(s.created), s.meet, s.division, s.name, s.email, s.phone, s.notes]); });
        download("signups.csv", csv(rows));
      }));
      var all = btn("Copy all names", "ghost small", function () { copy(groups(list).map(function (g) { return g.name + "\n" + g.riders.map(function (r) { return r.name; }).join("\n"); }).join("\n\n"), all); });
      tools.appendChild(all); top.appendChild(tools); head.appendChild(top);
      // at a glance: how many in each division
      var chips = el("ul", "chips adm-chips"); groups(list).forEach(function (g) { var li = el("li", null, g.name + " · " + g.riders.length); chips.appendChild(li); });
      head.appendChild(chips); view.appendChild(head);
      groups(list).forEach(function (g) {
        var c = el("section", "panel adm-div"), t = el("div", "adm-divhead");
        t.appendChild(el("h3", "heat-title", g.name)); t.appendChild(el("span", "adm-n", g.riders.length + (g.riders.length === 1 ? " rider" : " riders")));
        var cp = btn("Copy names", "ghost small", function () { copy(g.riders.map(function (r) { return r.name; }).join("\n"), cp); }); t.appendChild(cp);
        c.appendChild(t);
        var ol = el("ol", "adm-riders");
        g.riders.forEach(function (s) {
          var li = el("li"), line = el("div", "adm-rider"), n = el("span", "adm-name", s.name);
          var more = el("details", "adm-more"); more.appendChild(el("summary", null, "Details"));
          var dl = el("dl", "adm-dl");
          [["Email", s.email], ["Phone", s.phone || "none"], ["Notes", s.notes || "none"], ["Signed up", stamp(s.created)]].forEach(function (r) { dl.appendChild(el("dt", null, r[0])); dl.appendChild(el("dd", null, r[1])); });
          more.appendChild(dl);
          var id = s.id, del = btn(confirm === id ? "Tap again to remove" : "Remove", "ghost small danger", function () {
            if (confirm !== id) { confirm = id; return draw(); }
            confirm = ""; F.deleteListItem("signups", id).catch(function () {});
          });
          line.appendChild(n); line.appendChild(more); line.appendChild(del); li.appendChild(line); ol.appendChild(li);
        });
        c.appendChild(ol); view.appendChild(c);
      });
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
    function fail(text) { mnote = text; mbad = true; act = null; confirm = ""; draw(); }
    function once(id) { // the heats of a meet, read once
      return new Promise(function (res, rej) {
        var done = false, stop = null;
        stop = F.listenHeats(id, function (map) { if (done) return; done = true; setTimeout(function () { if (stop) stop(); }, 0); if (map) res(map); else rej(new Error("x")); });
      });
    }
    function bad(text) { var e = new Error(text); e.text = text; return e; }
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
              if (hs.some(function (h) { return h.status === "live"; })) throw bad("A heat is still live. Ask Judge 1 to set it to Finished first.");
              var snap = T.publicMeet(Object.assign({ id: m.id }, m), map);
              if (!snap.divisions.length) throw bad("Nothing has been scored in this meet yet.");
              return F.closeMeet(m.id, snap);
            }), function () { if (manage === m.id) setManage(m.id); });
          }));
        } else row.appendChild(small("Reopen", "ghost small", function () { run("Reopening…", F.reopenMeet(m.id)); }));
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
    function heatsPanel(m) {
      var box = el("div", "adm-heats");
      if (!heatsMap) { box.appendChild(U.loadingBox("Loading heats…")); return box; }
      var list = Object.keys(heatsMap).map(function (id) { var h = heatsMap[id]; return { id: id, division: h.division || "", di: h.di || 0, name: h.name || "", hi: h.hi || 0, status: h.status || "", n: Object.keys(h.s || {}).length }; })
        .sort(function (a, b) { return (a.di - b.di) || (a.hi - b.hi); });
      var divs = [], idx = {};
      list.forEach(function (h) { var d = idx[h.division]; if (!d) { d = idx[h.division] = { name: h.division, di: h.di, heats: [] }; divs.push(d); } d.heats.push(h); });
      divs.forEach(function (d) {
        var dv = el("div", "adm-div2"), t = el("div", "adm-divhead");
        t.appendChild(el("strong", "adm-dname", d.name)); t.lastChild.style.flex = "1";
        var key = "div:" + d.name;
        t.appendChild(small("Rename", "ghost small", function () { act = { k: "rendiv", key: key }; confirm = ""; draw(); }));
        t.appendChild(small("Add heat", "ghost small", function () { act = { k: "addheat", key: key }; confirm = ""; draw(); }));
        t.appendChild(tap("Delete division", "deldiv:" + d.name, function () {
          if (divs.length < 2) return fail("A meet needs at least one division.");
          run("Deleting…", F.deleteHeats(m.id, d.heats.map(function (h) { return h.id; })));
        }));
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
        }
        var ul = el("ul", "adm-heatlist");
        d.heats.forEach(function (h) {
          var li = el("li"), line = el("div", "adm-rider"), hk = "heat:" + h.id;
          line.appendChild(el("span", "adm-name", h.name)); line.appendChild(el("small", "adm-n", h.n + (h.n === 1 ? " surfer" : " surfers") + (h.status === "live" ? " · live" : h.status === "complete" ? " · finished" : h.status === "closed" ? " · closed" : "")));
          line.appendChild(small("Rename", "ghost small", function () { act = { k: "renheat", key: hk }; confirm = ""; draw(); }));
          line.appendChild(tap("Delete", "delheat:" + h.id, function () {
            if (d.heats.length < 2) return fail("A division needs at least one heat. Delete the division instead.");
            run("Deleting…", F.deleteHeat(m.id, h.id));
          }));
          li.appendChild(line);
          if (act && act.key === hk) li.appendChild(nameForm("New heat name", h.name, "", function (v) {
            if (d.heats.some(function (x) { return x !== h && x.name.toLowerCase() === v.toLowerCase(); })) return fail("This division already has a heat with that name.");
            run("Saving…", F.renameHeat(m.id, h.id, v));
          }));
          ul.appendChild(li);
        });
        dv.appendChild(ul); box.appendChild(dv);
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

    /* October and November */
    function drawOld() {
      var c = el("section", "panel"); c.appendChild(el("h2", null, "October and November results"));
      c.appendChild(el("p", "sub", "Adds the October 18 and November 28 meets to Past results, with the finishing order only (no wave scores were recorded). If either meet is already on the site, it is replaced by this version."));
      OLD.forEach(function (m) { c.appendChild(el("p", "hint", m.title + " · " + m.date + " · " + m.divisions.map(function (d) { return d.name + " (" + d.heats[0].surfers.length + ")"; }).join(", "))); });
      var note = el("p", "jnote", ""), go = btn("Add October and November results", "", function () {
        go.disabled = true; note.className = "jnote"; note.textContent = "Saving…";
        new Promise(function (res) { var done = false, stop = F.listenMeets({}, function (l) { if (!done && l) { done = true; res(l); setTimeout(stop, 0); } }); })
          .then(function (existing) {
            var chain = Promise.resolve();
            OLD.forEach(function (m) {
              existing.filter(function (x) { return x.date === m.date || String(x.title || "").toLowerCase() === m.title.toLowerCase(); }).forEach(function (x) {
                chain = chain.then(function () { return F.heatIds(x.id).then(function (ids) { return F.deleteMeet(x.id, ids); }); });
              });
              chain = chain.then(function () { return F.importMeet({ title: m.title, date: m.date, beach: m.beach }, m.divisions); });
            });
            return chain;
          })
          .then(function () { note.textContent = "Done. Both meets are in Past results."; })
          .catch(function (x) { note.className = "jnote bad"; note.textContent = msg(x); })
          .then(function () { go.disabled = false; });
      });
      c.appendChild(go); c.appendChild(note); view.appendChild(c);
    }

    stops.push(F.listenMeets({}, function (l) { if (l) { meetsList = l; if (tab === "meets" && !isTyping()) draw(); else drawTabs(); } }));
    stops.push(F.listenList("signups", function (l) { if (l) { signups = l; if (tab === "signups" && !isTyping()) draw(); else drawTabs(); } }));
    stops.push(F.listenList("subscribers", function (l) { if (l) { subs = l; if (tab === "news") draw(); else drawTabs(); } }));
    function isTyping() { var a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); }
    draw();
  }

  host.appendChild(U.loadingBox("Loading…"));
  F.me().then(function (me) { if (me && me.role === "organizer") app(); else showLogin(""); });
})();
