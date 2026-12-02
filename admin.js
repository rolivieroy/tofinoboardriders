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
    var bar = el("div", "jbar"), who = el("span", "jwho", "Organizer"), out = btn("Log out", "ghost small", function () {
      stops.forEach(function (s) { s(); }); F.logout().then(function () { showLogin(""); });
    });
    bar.appendChild(who); bar.appendChild(out); host.appendChild(bar);
    var tabs = el("div"), view = el("div", "stack"); host.appendChild(tabs); host.appendChild(view);
    function drawTabs() {
      tabs.textContent = "";
      tabs.appendChild(tabRow([{ id: "signups", label: "Sign-ups", sub: signups ? String(count()) : "" }, { id: "news", label: "Newsletter", sub: subs ? String(subs.length) : "" }, { id: "site", label: "Sign-up page" }, { id: "old", label: "Old results" }], tab, "Admin sections", function (id) { tab = id; confirm = ""; draw(); }));
    }
    function count() { return (signups || []).filter(function (s) { return s.meet === pickMeet; }).length; }
    function draw() { drawTabs(); view.textContent = ""; ({ signups: drawSignups, news: drawNews, site: drawSite, old: drawOld })[tab](); }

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
        var rows = [["Received", "Meet", "Division", "Name", "Email", "Phone", "Emergency contact", "Emergency phone", "Notes"]];
        sorted(list).forEach(function (s) { rows.push([stamp(s.created), s.meet, s.division, s.name, s.email, s.phone, s.ecName, s.ecPhone, s.notes]); });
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
          [["Email", s.email], ["Phone", s.phone || "none"], ["Emergency contact", s.ecName + (s.ecPhone ? " · " + s.ecPhone : "")], ["Notes", s.notes || "none"], ["Signed up", stamp(s.created)]].forEach(function (r) { dl.appendChild(el("dt", null, r[0])); dl.appendChild(el("dd", null, r[1])); });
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

    stops.push(F.listenList("signups", function (l) { if (l) { signups = l; if (tab === "signups" && !isTyping()) draw(); else drawTabs(); } }));
    stops.push(F.listenList("subscribers", function (l) { if (l) { subs = l; if (tab === "news") draw(); else drawTabs(); } }));
    function isTyping() { var a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); }
    draw();
  }

  host.appendChild(U.loadingBox("Loading…"));
  F.me().then(function (me) { if (me && me.role === "organizer") app(); else showLogin(""); });
})();
