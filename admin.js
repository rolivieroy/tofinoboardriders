/* Tofino Boardriders Club: organizer's sign-up list, newsletter list, sign-up page details and old-meet import. */
(function () {
  "use strict";
  var U = window.TBC_UI, T = window.TBC;
  if (!U || !T || !T.configured || !U.$("judgeApp")) return;
  var el = U.el, F = T.fb, root = null;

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

  function build() {
    var box = el("details", "panel otools admin"), stops = [];
    box.appendChild(el("summary", null, "Sign-ups, newsletter and sign-up page"));
    var body = el("div"); box.appendChild(body);

    /* sign-up page details */
    var site = el("form", "stack"); site.noValidate = true;
    site.appendChild(el("p", "level", "Sign-up page (shown on the home page)"));
    var f = {};
    function fld(key, label, type, ph) {
      var w = el("div", "field"), l = el("label", null, label), i = el(type === "area" ? "textarea" : "input");
      if (type !== "area") i.type = type; i.id = "adm-" + key; i.autocomplete = "off"; if (ph) i.placeholder = ph; l.setAttribute("for", i.id);
      w.appendChild(l); w.appendChild(i); site.appendChild(w); f[key] = i;
    }
    fld("title", "Meet name", "text", "December meet"); fld("date", "Date (leave empty if not set)", "date"); fld("time", "Start time", "text", "9:00 am");
    fld("beach", "Beach", "text", "Beach to be announced"); fld("note", "Note under the details", "area");
    var open = el("select"); open.id = "adm-open"; [["yes", "Sign-ups are open"], ["no", "Sign-ups are closed"]].forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; open.appendChild(op); });
    var ow = el("div", "field"); ow.appendChild(el("label", null, "Sign-ups")); ow.appendChild(open); site.appendChild(ow);
    var siteNote = el("p", "jnote", ""), save = el("button", null, "Save sign-up page"); save.type = "submit";
    site.appendChild(save); site.appendChild(siteNote); body.appendChild(site);
    site.addEventListener("submit", function (e) {
      e.preventDefault(); save.disabled = true; siteNote.className = "jnote"; siteNote.textContent = "Saving…";
      F.setSite({ title: f.title.value.trim().slice(0, 60), date: f.date.value, time: f.time.value.trim().slice(0, 30), beach: f.beach.value.trim().slice(0, 80), note: f.note.value.trim().slice(0, 300), signupOpen: open.value === "yes" })
        .then(function () { siteNote.textContent = "Saved. The home page shows it now."; })
        .catch(function (x) { siteNote.className = "jnote bad"; siteNote.textContent = msg(x); }).then(function () { save.disabled = false; });
    });

    /* sign-ups */
    body.appendChild(el("p", "level", "Sign-ups"));
    var suBar = el("div", "jrow"), pick = el("select"), suCount = el("span", "jlabel", "");
    pick.id = "adm-meet"; suBar.appendChild(pick); suBar.appendChild(suCount);
    var dl = btn("Download CSV", "ghost small", function () {
      var rows = [["Received", "Meet", "Name", "Division", "Email", "Phone", "Emergency contact", "Emergency phone", "Notes"]];
      shown().forEach(function (s) { rows.push([stamp(s.created), s.meet, s.name, s.division, s.email, s.phone, s.ecName, s.ecPhone, s.notes]); });
      download("signups.csv", csv(rows));
    });
    suBar.appendChild(dl); body.appendChild(suBar);
    var suList = el("div", "adm-list"); body.appendChild(suList);
    var signups = null, confirm = "";
    function shown() { return (signups || []).filter(function (s) { return !pick.value || s.meet === pick.value; }).sort(function (a, b) { return (a.division || "").localeCompare(b.division || "") || (a.name || "").localeCompare(b.name || ""); }); }
    function drawSignups() {
      var keep = pick.value, metas = {};
      (signups || []).forEach(function (s) { metas[s.meet] = (metas[s.meet] || 0) + 1; });
      pick.textContent = "";
      var names = Object.keys(metas).sort().reverse();
      names.forEach(function (n) { var o = el("option", null, n + " (" + metas[n] + ")"); o.value = n; pick.appendChild(o); });
      pick.value = names.indexOf(keep) >= 0 ? keep : (names[0] || "");
      suList.textContent = "";
      var list = shown(); suCount.textContent = list.length + " signed up";
      if (!list.length) suList.appendChild(el("p", "hint", signups ? "No sign-ups yet." : "Loading…"));
      list.forEach(function (s) {
        var row = el("div", "jcard"), top = el("div", "jtop"), who = el("div", "who");
        who.appendChild(el("span", "nm-btn", s.name)); who.appendChild(el("small", null, s.division + " · " + s.email + (s.phone ? " · " + s.phone : "")));
        who.appendChild(el("small", null, "Emergency: " + s.ecName + " " + s.ecPhone + (s.notes ? " · Notes: " + s.notes : "")));
        top.appendChild(who);
        var id = s.id, del = btn(confirm === id ? "Tap again to remove" : "Remove", "ghost small danger", function () {
          if (confirm !== id) { confirm = id; return drawSignups(); }
          confirm = ""; F.deleteListItem("signups", id).catch(function () {});
        });
        top.appendChild(del); row.appendChild(top); suList.appendChild(row);
      });
    }
    pick.addEventListener("change", function () { confirm = ""; drawSignups(); });

    /* newsletter */
    body.appendChild(el("p", "level", "Newsletter"));
    var nBar = el("div", "jrow"), nCount = el("span", "jlabel", ""), subs = null;
    nBar.appendChild(nCount);
    nBar.appendChild(btn("Download CSV", "ghost small", function () {
      var rows = [["Received", "Name", "Email", "Consent wording"]];
      (subs || []).forEach(function (s) { rows.push([stamp(s.created), s.name, s.email, s.consentText]); }); download("newsletter.csv", csv(rows));
    }));
    body.appendChild(nBar);
    var nList = el("div", "adm-list"); body.appendChild(nList);
    function drawSubs() {
      nList.textContent = ""; nCount.textContent = subs ? subs.length + " subscribed" : "Loading…";
      (subs || []).sort(function (a, b) { return (b.created || 0) - (a.created || 0); }).forEach(function (s) {
        var r = el("div", "jrow past"); r.appendChild(el("span", "jlabel", (s.name ? s.name + " · " : "") + s.email));
        var id = s.id; r.appendChild(btn("Remove", "ghost small danger", function () { F.deleteListItem("subscribers", id).catch(function () {}); })); nList.appendChild(r);
      });
    }

    /* import old meets from the Google Sheet (one time) */
    body.appendChild(el("p", "level", "Old meets from the Google Sheet"));
    body.appendChild(el("p", "hint", "Copies finished meets (such as October and November) from the old sheet into Firebase. Safe to run twice: meets already here are skipped."));
    var impNote = el("p", "jnote", ""), imp = btn("Import past meets", "", function () {
      imp.disabled = true; impNote.className = "jnote"; impNote.textContent = "Reading the old sheet…";
      var have = {}, added = 0, skipped = 0;
      new Promise(function (res) { var done = false, stop = F.listenMeets({}, function (l) { if (!done && l) { done = true; res(l); setTimeout(stop, 0); } }); })
        .then(function (list) { list.forEach(function (m) { have[m.date] = true; }); return U.getJSON("view=results"); })
        .then(function (d) {
          var meets = (d.meets || []).filter(function (m) { return m.dateISO; }), chain = Promise.resolve();
          meets.forEach(function (m) {
            chain = chain.then(function () {
              if (have[m.dateISO]) { skipped++; return; }
              impNote.textContent = "Copying " + (m.title || m.dateISO) + "…";
              return U.getJSON("view=resultsmeet&date=" + encodeURIComponent(m.dateISO)).then(function (r) {
                var divs = r.meet && r.meet.divisions || [];
                if (!divs.length) { skipped++; return; }
                return F.importMeet({ title: m.title, date: m.dateISO, beach: m.beach }, divs).then(function () { added++; });
              });
            });
          });
          return chain;
        })
        .then(function () { impNote.textContent = "Done. Copied " + added + " meet" + (added === 1 ? "" : "s") + (skipped ? ", skipped " + skipped + " already here or empty" : "") + "."; })
        .catch(function (x) { impNote.className = "jnote bad"; impNote.textContent = x && x.code ? msg(x) : "Could not read the old sheet. Check the endpoint in site.js and try again."; })
        .then(function () { imp.disabled = false; });
    });
    body.appendChild(imp); body.appendChild(impNote);

    /* only listen while this panel is open */
    function start() {
      if (stops.length) return;
      F.getSite().then(function (m) {
        m = m || {}; f.title.value = m.title || ""; f.date.value = m.date || ""; f.time.value = m.time || ""; f.beach.value = m.beach || ""; f.note.value = m.note || ""; open.value = m.signupOpen === false ? "no" : "yes";
      });
      stops.push(F.listenList("signups", function (l) { if (l) { signups = l; drawSignups(); } }));
      stops.push(F.listenList("subscribers", function (l) { if (l) { subs = l; drawSubs(); } }));
      drawSignups(); drawSubs();
    }
    function stop() { stops.forEach(function (s) { s(); }); stops = []; }
    box.addEventListener("toggle", function () { if (box.open) start(); else stop(); });
    box._stop = stop;
    return box;
  }
  window.TBC_ADMIN = {
    node: function () { if (!root) root = build(); return root; },
    reset: function () { if (root && root._stop) root._stop(); root = null; }
  };
})();
