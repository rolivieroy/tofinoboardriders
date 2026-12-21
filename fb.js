/* Tofino Boardriders Club: the Firebase data layer (live scores). Loaded by the Live, Results and Score entry pages.
   Everything the pages need from the database goes through window.TBC. The Firebase settings are in site.js (CONFIG.firebase). */
(function () {
  "use strict";
  var T = window.TBC = window.TBC || {};
  var VERSION = "10.12.2", BASE = "https://www.gstatic.com/firebasejs/" + VERSION + "/";
  var WAVES = 15, SEATS = 4;

  // What a new meet is built from: divisions in this order, each with these heats (edit to change the template).
  T.DIVISIONS = ["U14 Girls", "U14 Boys", "U18 Girls", "U18 Boys", "Open Women", "Open Men", "Masters Women", "Masters Men"];
  T.HEATS = ["Quarter-Final Heat 1", "Quarter-Final Heat 2", "Quarter-Final Heat 3", "Quarter-Final Heat 4", "Semi-Final Heat 1", "Semi-Final Heat 2", "Finals"];
  T.MIN_JUDGES = 4; // a wave counts once all 4 judges have scored it (a meet can change it with its own "min" setting)

  function r2(n) { return Math.round(n * 100) / 100; }
  function num(x) { return typeof x === "number" && isFinite(x) && x >= 0 && x <= 10 ? x : null; }
  function newId() { return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3); }
  T.newId = newId;

  /* ---------- scoring (best two waves added) ---------- */
  /* ---------- jersey colours: who is who without names ---------- */
  T.COLORS = [["red", "Red", "#D4402B"], ["white", "White", "#F5F5F5"], ["green", "Green", "#2E9E4F"], ["blue", "Blue", "#2A6FDB"], ["black", "Black", "#1B1B1B"], ["yellow", "Yellow", "#F2B21E"], ["pink", "Pink", "#F08CB4"], ["orange", "Orange", "#F27D21"]];
  T.colorInfo = function (id) { for (var i = 0; i < T.COLORS.length; i++) if (T.COLORS[i][0] === id) return { id: id, name: T.COLORS[i][1], hex: T.COLORS[i][2] }; return null; };
  // Colour of every rider in a heat doc: a saved colour (c) stays; riders without one take the first free colour in order (red, white, green, blue, black, yellow, pink, orange).
  T.heatColors = function (h) {
    var s = h.s || {}, sids = Object.keys(s).sort(function (a, b) { return (s[a].o || 0) - (s[b].o || 0) || (a < b ? -1 : 1); }), used = {}, out = {};
    sids.forEach(function (sid) { var c = s[sid].c; if (c && T.colorInfo(c) && !used[c]) { out[sid] = c; used[c] = 1; } });
    var free = T.COLORS.map(function (x) { return x[0]; }).filter(function (c) { return !used[c]; });
    sids.forEach(function (sid) { if (!out[sid]) out[sid] = free.shift() || null; });
    return out;
  };
  // Give one rider a colour. Whoever had it takes the colour that rider had (a swap). Returns the whole heat's colours.
  T.recolor = function (h, sid, color) {
    var cur = T.heatColors(h), old = cur[sid];
    Object.keys(cur).forEach(function (x) { if (x !== sid && cur[x] === color) cur[x] = old; });
    cur[sid] = color; return cur;
  };
  // One heat document -> the heat as people see it. `seat` (1 to 4) adds that judge's own scores for the judges' screen.
  T.heatView = function (id, h, min, seat) {
    var hm = Math.floor(+h.min); if (hm >= 1 && hm <= SEATS) min = hm; // the head judge can set how many scores a wave needs for this heat
    var out = { id: id, division: h.division || "", heat: h.name || "", status: h.status || "", di: h.di || 0, hi: h.hi || 0, surfers: [], min: min };
    var sids = Object.keys(h.s || {}).sort(function (a, b) { return (h.s[a].o || 0) - (h.s[b].o || 0) || (a < b ? -1 : 1); }), cmap = T.heatColors(h);
    sids.forEach(function (sid) {
      var info = h.s[sid], ov = (h.ov || {})[sid] || [], cols = [];
      for (var q = 1; q <= SEATS; q++) cols.push(((h["j" + q] || {})[sid]) || []);
      var waves = [], j = [], avg = [], n = [], pres = [], allRows = [], anyJ = false, pend = null;
      for (var k = 0; k < WAVES; k++) {
        var cnt = 0, sum = 0, row = [], who = [];
        for (q = 0; q < SEATS; q++) { var v = num(cols[q][k]); row.push(v); if (v !== null) { cnt++; sum += v; anyJ = true; who.push(q + 1); } }
        pres.push(who); allRows.push(row);
        var o = ov[k], official = null;
        if (typeof o === "number" && o >= 0) official = r2(o);
        else if (o === -1) official = null;
        else if (o === -2 && cnt >= 1) official = r2(sum / cnt); // Judge 1 chose to count the scores that are in; later changes still update it
        else if (cnt >= min) official = r2(sum / cnt);
        avg.push(official); n.push(cnt);
        if (official === null && cnt > 0 && !pend) pend = { w: k + 1, n: cnt }; // a wave some judges have scored but that does not count yet
        if (official !== null) { waves.push(official); j.push(row); }
      }
      var s = { id: sid, row: sid, name: info.n || "", waves: waves, fs: null, color: cmap[sid] || null, pend: pend };
      if (anyJ) s.j = j;
      if (seat >= 1) { s.all = allRows; s.mine = []; (cols[seat - 1] || []).forEach(function (x) { if (num(x) !== null) s.mine.push(r2(x)); }); s.avg = avg; s.n = n; s.pres = pres; s.fin = ov.slice(0, WAVES).map(function (o) { return typeof o === "number" && o >= 0 ? "set" : o === -2 ? "cnt" : ""; }); var top = -1; for (k = 0; k < WAVES; k++) if (n[k] || avg[k] !== null) top = k; s.avg.length = s.n.length = s.pres.length = top + 1; }
      out.surfers.push(s);
    });
    T.scoreHeat(out);
    return out;
  };
  // Best two waves are added; ties go to the higher best wave, then the second best.
  T.scoreHeat = function (h) {
    h.surfers.forEach(function (s) {
      var order = [], i;
      for (i = 0; i < s.waves.length; i++) order.push(i);
      order.sort(function (a, b) { return (s.waves[b] - s.waves[a]) || (a - b); });
      s.best = order.slice(0, 2);
      s.b1 = s.best.length > 0 ? s.waves[s.best[0]] : 0;
      s.b2 = s.best.length > 1 ? s.waves[s.best[1]] : 0;
      s.scored = s.waves.length > 0;
      s.total = s.waves.length ? r2(s.b1 + s.b2) : 0;
    });
    var pos = h.surfers.map(function (s, i) { return { s: s, i: i }; });
    pos.sort(function (a, b) { return ((b.s.scored ? 1 : 0) - (a.s.scored ? 1 : 0)) || (b.s.total - a.s.total) || (b.s.b1 - a.s.b1) || (b.s.b2 - a.s.b2) || (a.i - b.i); });
    var rank = 0, prev = "";
    pos.forEach(function (p, n) {
      if (!p.s.scored) { p.s.rank = 0; return; }
      var key = p.s.total + "|" + p.s.b1 + "|" + p.s.b2;
      if (key !== prev) { rank = n + 1; prev = key; }
      p.s.rank = rank;
    });
    h.surfers = pos.map(function (p) { return p.s; });
    var scored = h.surfers.filter(function (s) { return s.scored; });
    if (scored.length) {
      var leader = scored[0], second = scored.length > 1 ? scored[1] : null;
      leader.lead = r2(leader.total - (second ? second.total : 0));
      if (h.status === "live") h.surfers.forEach(function (s) {
        if (s.rank === 1 || !s.scored) return;
        var needed = r2(leader.total - s.b1 + 0.01);
        if (needed <= 10) s.needed = needed;
      });
    }
  };
  // As soon as a heat is finished or closed, its top two move up to the next round.
  // Riders are spread across the next round's heats (winner of heat 1 and runner-up of heat 2 meet, and so on) so heat-mates are split up.
  // Returns null when nothing should move yet, else { writes: [{ heatId, name }], to: [heat names], skipped: [heat names] }.
  T.advancePlan = function (map, min, division, doneId, doneStatus) {
    var norm = function (x) { return String(x || "").replace(/\s+/g, " ").trim().toLowerCase(); };
    var rd = function (n) { n = String(n || "").toLowerCase(); return /round (1|of)/.test(n) ? 0 : /quarter/.test(n) ? 1 : /semi/.test(n) ? 2 : /final/.test(n) ? 3 : -1; };
    var hs = Object.keys(map).filter(function (k) { return (map[k].division || "") === division; }).map(function (k) {
      return { id: k, h: map[k], r: rd(map[k].name), hi: map[k].hi || 0, status: k === doneId ? doneStatus : (map[k].status || ""), n: Object.keys(map[k].s || {}).length };
    }).filter(function (x) { return x.r >= 0; }).sort(function (a, b) { return a.hi - b.hi; });
    var cur = hs.filter(function (x) { return x.id === doneId; })[0];
    if (!cur || cur.r >= 3 || (doneStatus !== "complete" && doneStatus !== "closed")) return null;
    if (!cur.n || cur.h.man) return null;
    var UP = Math.max(1, Math.min(6, Math.floor(+cur.h.up) || 2));
    var same = hs.filter(function (x) { return x.r === cur.r; });
    var nr = 9; hs.forEach(function (x) { if (x.r > cur.r && x.r < nr) nr = x.r; });
    var targets = hs.filter(function (x) { return x.r === nr; });
    if (!targets.length) return null;
    var started = function (x) { return !!x.status || ["j1", "j2", "j3", "j4", "ov"].some(function (k) { return x.h[k] && Object.keys(x.h[k]).length; }); };
    var have = {}; targets.forEach(function (t) { Object.keys(t.h.s || {}).forEach(function (sid) { have[norm(t.h.s[sid].n)] = 1; }); });
    var writes = [], to = {}, skipped = {};
    [cur].forEach(function (x) {
      var i = same.indexOf(x), v = T.heatView(x.id, x.h, min, 0), top = v.surfers.filter(function (s) { return s.scored || v.surfers.length <= UP; }).slice(0, UP);
      top.forEach(function (s, p) {
        var t = targets[(i + p) % targets.length], k = norm(s.name);
        if (have[k]) return;
        if (started(t)) { skipped[t.h.name] = 1; return; }
        have[k] = 1; to[t.h.name] = 1; writes.push({ heatId: t.id, name: s.name, from: doneId });
      });
    });
    return writes.length || Object.keys(skipped).length ? { writes: writes, to: Object.keys(to), skipped: Object.keys(skipped) } : null;
  };
  // After a finished heat's scores are changed: who should now be in the next round, compared with who was moved up from this heat.
  // Returns null when nothing differs. Riders moved up before this feature existed carry no marker and are never removed.
  T.advanceFix = function (map, min, division, doneId) {
    var norm = function (x) { return String(x || "").replace(/\s+/g, " ").trim().toLowerCase(); };
    var rd = function (n) { n = String(n || "").toLowerCase(); return /round (1|of)/.test(n) ? 0 : /quarter/.test(n) ? 1 : /semi/.test(n) ? 2 : /final/.test(n) ? 3 : -1; };
    var hs = Object.keys(map).filter(function (k) { return (map[k].division || "") === division; }).map(function (k) {
      return { id: k, h: map[k], r: rd(map[k].name), hi: map[k].hi || 0, status: map[k].status || "" };
    }).filter(function (x) { return x.r >= 0; }).sort(function (a, b) { return a.hi - b.hi; });
    var cur = hs.filter(function (x) { return x.id === doneId; })[0];
    if (!cur || cur.r >= 3 || (cur.status !== "complete" && cur.status !== "closed") || !Object.keys(cur.h.s || {}).length || cur.h.man) return null;
    var UP = Math.max(1, Math.min(6, Math.floor(+cur.h.up) || 2));
    var same = hs.filter(function (x) { return x.r === cur.r; }), nr = 9; hs.forEach(function (x) { if (x.r > cur.r && x.r < nr) nr = x.r; });
    var targets = hs.filter(function (x) { return x.r === nr; }); if (!targets.length) return null;
    var started = function (x) { return !!x.status || ["j1", "j2", "j3", "j4", "ov"].some(function (k) { return x.h[k] && Object.keys(x.h[k]).length; }); };
    var v = T.heatView(cur.id, cur.h, min, 0), i = same.indexOf(cur);
    var top = v.surfers.filter(function (x) { return x.scored || v.surfers.length <= UP; }).slice(0, UP), keep = {};
    top.forEach(function (x) { keep[norm(x.name)] = 1; });
    var roster = {}; Object.keys(cur.h.s || {}).forEach(function (sid) { roster[norm((cur.h.s[sid] || {}).n)] = 1; });
    var present = {}, stale = [], add = [], blocked = {};
    targets.forEach(function (t) { Object.keys(t.h.s || {}).forEach(function (sid) {
      var e = t.h.s[sid], k = norm(e.n); present[k] = 1; // stale = came from this heat (marked, or a rider of this heat) but is no longer in its top 2
      if ((e.f === doneId || roster[k]) && !keep[k]) { if (started(t)) blocked[t.h.name] = 1; else stale.push({ heatId: t.id, sid: sid, name: e.n, heatName: t.h.name }); }
    }); });
    top.forEach(function (x, p) {
      if (present[norm(x.name)]) return;
      var t = targets[(i + p) % targets.length];
      if (started(t)) blocked[t.h.name] = 1; else add.push({ heatId: t.id, name: x.name, from: doneId, heatName: t.h.name });
    });
    if (!stale.length && !add.length && !Object.keys(blocked).length) return null;
    return { top: top.map(function (x) { return x.name; }), remove: stale, add: add, blocked: Object.keys(blocked) };
  };
  // Judge 1 picks the riders who move up (a heat judged on paper): the same places as the automatic move, no scores needed.
  T.manualPlan = function (map, division, heatId, names) {
    var norm = function (x) { return String(x || "").replace(/\s+/g, " ").trim().toLowerCase(); };
    var rd = function (n) { n = String(n || "").toLowerCase(); return /round (1|of)/.test(n) ? 0 : /quarter/.test(n) ? 1 : /semi/.test(n) ? 2 : /final/.test(n) ? 3 : -1; };
    var hs = Object.keys(map).filter(function (k) { return (map[k].division || "") === division; }).map(function (k) {
      return { id: k, h: map[k], r: rd(map[k].name), hi: map[k].hi || 0, status: map[k].status || "" };
    }).filter(function (x) { return x.r >= 0; }).sort(function (a, b) { return a.hi - b.hi; });
    var cur = hs.filter(function (x) { return x.id === heatId; })[0];
    if (!cur || cur.r >= 3) return null;
    var same = hs.filter(function (x) { return x.r === cur.r; }), nr = 9; hs.forEach(function (x) { if (x.r > cur.r && x.r < nr) nr = x.r; });
    var targets = hs.filter(function (x) { return x.r === nr; }); if (!targets.length) return null;
    var started = function (x) { return !!x.status || ["j1", "j2", "j3", "j4", "ov"].some(function (k) { return x.h[k] && Object.keys(x.h[k]).length; }); };
    var have = {}; targets.forEach(function (t) { Object.keys(t.h.s || {}).forEach(function (sid) { have[norm(t.h.s[sid].n)] = 1; }); });
    var i = same.indexOf(cur), writes = [], to = {}, skipped = {}, already = [];
    names.forEach(function (name, p) {
      var t = targets[(i + p) % targets.length], k = norm(name);
      if (have[k]) { already.push(name); return; }
      if (started(t)) { skipped[t.h.name] = 1; return; }
      have[k] = 1; to[t.h.name] = 1; writes.push({ heatId: t.id, name: name, from: heatId });
    });
    return { writes: writes, to: Object.keys(to), skipped: Object.keys(skipped), already: already };
  };
  // A finished heat goes back to Live/Waiting: who moved up from it should leave the next round (unless that heat already started).
  T.retractPlan = function (map, division, doneId) {
    var norm = function (x) { return String(x || "").replace(/\s+/g, " ").trim().toLowerCase(); };
    var rd = function (n) { n = String(n || "").toLowerCase(); return /round (1|of)/.test(n) ? 0 : /quarter/.test(n) ? 1 : /semi/.test(n) ? 2 : /final/.test(n) ? 3 : -1; };
    var hs = Object.keys(map).filter(function (k) { return (map[k].division || "") === division; }).map(function (k) {
      return { id: k, h: map[k], r: rd(map[k].name), status: map[k].status || "" };
    }).filter(function (x) { return x.r >= 0; });
    var cur = hs.filter(function (x) { return x.id === doneId; })[0];
    if (!cur || cur.r >= 3) return { remove: [], blocked: [] };
    var nr = 9; hs.forEach(function (x) { if (x.r > cur.r && x.r < nr) nr = x.r; });
    var targets = hs.filter(function (x) { return x.r === nr; });
    var started = function (x) { return !!x.status || ["j1", "j2", "j3", "j4", "ov"].some(function (k) { return x.h[k] && Object.keys(x.h[k]).length; }); };
    var roster = {}; Object.keys(cur.h.s || {}).forEach(function (sid) { roster[norm((cur.h.s[sid] || {}).n)] = 1; });
    var remove = [], blocked = {};
    targets.forEach(function (t) { Object.keys(t.h.s || {}).forEach(function (sid) {
      var e = t.h.s[sid]; if (!(e.f === doneId || roster[norm(e.n)])) return;
      if (started(t)) blocked[t.h.name] = 1; else remove.push({ heatId: t.id, sid: sid, name: e.n, heatName: t.h.name });
    }); });
    return { remove: remove, blocked: Object.keys(blocked) };
  };
  // The heat as the public pages show it (a closed heat counts as finished). Heats nobody has started are hidden (null).
  // With showUpcoming (Judge 1 published the heats), heats not started yet are shown too: names only, no scores.
  T.publicHeat = function (v, showUpcoming) {
    var hasData = v.surfers.some(function (s) { return s.waves.length; });
    var st = v.status === "live" ? "live" : (v.status === "complete" || v.status === "closed" || hasData) ? "complete" : "upcoming";
    if (st === "upcoming" && showUpcoming === true && v.surfers.length) return { division: v.division, heat: v.heat, status: "upcoming", surfers: v.surfers.map(function (s) { return { name: s.name, waves: [], best: 0, total: 0, rank: 0 }; }) };
    if (st === "upcoming" || !v.surfers.length) return null;
    return { division: v.division, heat: v.heat, status: st, surfers: v.surfers.map(function (s) {
      var o = { name: s.name, waves: s.waves, best: s.best, total: s.total, rank: s.rank };
      if (v.status === "live" && s.color) o.color = s.color;
      if (v.status === "live" && s.pend) o.pend = s.pend; // only how many judges are in, never the scores
      if (s.lead != null) o.lead = s.lead; if (s.needed != null) o.needed = s.needed; if (s.j) o.j = s.j;
      return o;
    }) };
  };
  function finalHeat(name) { var s = String(name || "").toLowerCase(); return /final/.test(s) && !/semi|quarter|quater|1\/4|1\/2|eighth|round/.test(s); }
  // A meet, with divisions in order and each division's heats: the final first, then semis, then earlier rounds.
  T.publicMeet = function (meet, heats) {
    var min = meet.min || T.MIN_JUDGES, divs = {}, order = [];
    Object.keys(heats || {}).map(function (id) { return T.heatView(id, heats[id], min, 0); })
      .sort(function (a, b) { return (a.di - b.di) || (a.hi - b.hi); })
      .forEach(function (v) {
        var p = T.publicHeat(v); if (!p) return;
        if (!divs[v.division]) { divs[v.division] = { name: v.division, heats: [] }; order.push(v.division); }
        divs[v.division].heats.push(p);
      });
    var divisions = order.map(function (n) { var d = divs[n]; d.heats = d.heats.map(function (h, i) { return { h: h, i: i }; }).sort(function (a, b) { return (finalHeat(b.h.heat) ? 1 : 0) - (finalHeat(a.h.heat) ? 1 : 0) || a.i - b.i; }).map(function (x) { return x.h; }); return d; });
    return { id: meet.id, dateISO: meet.date, title: meet.title || "Club meet", beach: meet.beach || "", divisions: divisions };
  };

  /* ---------- connection ---------- */
  var cfg = window.TBC_FIREBASE || {}, S = null, db = null, auth = null, uid = "";
  T.configured = !!(cfg.projectId && cfg.apiKey);
  T.ready = null;
  if (T.configured) T.ready = (function () {
    return Promise.all([import(BASE + "firebase-app.js"), import(BASE + "firebase-firestore.js"), import(BASE + "firebase-auth.js")]).then(function (m) {
      S = m[1]; var app = m[0].initializeApp(cfg);
      // Keep a copy on the device, so scores typed with no signal wait there and are sent when the signal comes back (even after a reload).
      var fsOpts = { experimentalAutoDetectLongPolling: true }; db = null;
      var inApp = /Instagram|FBAN|FBAV|FB_IAB|TikTok|Snapchat|MicroMessenger|Line\//i.test(navigator.userAgent || ""); // in-app browsers often break IndexedDB, so keep things in memory there
      try { if (!inApp && S.persistentLocalCache) { var lc = {}; if (S.persistentMultipleTabManager) lc.tabManager = S.persistentMultipleTabManager(); db = S.initializeFirestore(app, Object.assign({ localCache: S.persistentLocalCache(lc) }, fsOpts)); } } catch (e) { db = null; }
      if (!db) db = S.initializeFirestore(app, fsOpts);
      try { auth = inApp && m[2].initializeAuth && m[2].inMemoryPersistence ? m[2].initializeAuth(app, { persistence: m[2].inMemoryPersistence }) : m[2].getAuth(app); } catch (e) { auth = m[2].getAuth(app); }
      return new Promise(function (resolve, reject) {
        var done = false;
        m[2].onAuthStateChanged(auth, function (u) { if (u && !done) { done = true; uid = u.uid; resolve(); } });
        m[2].signInAnonymously(auth).catch(reject);
      });
    });
  })();
  function ref() { var a = [db]; for (var i = 0; i < arguments.length; i++) a.push(arguments[i]); return S.doc.apply(null, a); }
  function col() { var a = [db]; for (var i = 0; i < arguments.length; i++) a.push(arguments[i]); return S.collection.apply(null, a); }
  function ready(fn) { return function () { var a = arguments; return T.ready.then(function () { return fn.apply(null, a); }); }; }
  function withId(d) { return Object.assign({ id: d.id }, d.data()); }

  var F = T.fb = {};
  /* ---------- logging in ---------- */
  // The code is checked by the database's own rules; this never stores it on the device.
  F.login = ready(function (code, seat, organizer) { // seat 0 = head judge (or organizer), 1 to 4 = judges, 5 = scribe
    var role = organizer ? "organizer" : seat === 0 ? "head" : seat === 5 ? "scribe" : "judge";
    return Promise.resolve().then(function () { return S.setDoc(ref("judges", uid), { code: String(code), role: role, seat: seat }); }).then(function () { return F.me(); })
      .catch(function () { return null; });
  });
  F.me = ready(function () {
    return S.getDoc(ref("judges", uid)).then(function (d) { return d.exists() ? { role: d.data().role, seat: d.data().seat } : null; }).catch(function () { return null; });
  });
  F.logout = ready(function () { return S.deleteDoc(ref("judges", uid)).catch(function () {}); });

  /* ---------- reading ---------- */
  // Meets, newest first. onlyOpen / limit keep the Live page small.
  F.listenMeets = function (opts, cb) {
    var stop = function () {}, dead = false;
    T.ready.then(function () {
      if (dead) return;
      var parts = [col("meets")];
      if (opts.onlyOpen) parts.push(S.where("status", "==", "open"));
      stop = S.onSnapshot(S.query.apply(null, parts), function (snap) {
        var list = snap.docs.map(withId).filter(function (m) { return !(opts.hideTest && m.test); }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
        cb(opts.limit ? list.slice(0, opts.limit) : list);
      }, function () { cb(null, true); });
    });
    return function () { dead = true; stop(); };
  };
  F.listenHeats = function (meetId, cb) {
    var stop = function () {}, dead = false;
    T.ready.then(function () {
      if (dead) return;
      stop = S.onSnapshot(col("meets", meetId, "heats"), function (snap) {
        var map = {}; snap.docs.forEach(function (d) { map[d.id] = d.data(); });
        cb(map, snap.metadata.hasPendingWrites);
      }, function () { cb(null, false, true); });
    });
    return function () { dead = true; stop(); };
  };
  F.heatIds = ready(function (meetId) { return S.getDocs(col("meets", meetId, "heats")).then(function (snap) { return snap.docs.map(function (d) { return d.id; }); }); });
  F.getSnap = ready(function (meetId) {
    return S.getDoc(ref("meets", meetId, "snap", "s")).then(function (d) { return d.exists() ? JSON.parse(d.data().json) : null; });
  });

  /* ---------- writing: every call returns a promise ---------- */
  function heatDoc(division, di, name, hi) { return { division: division, di: di, name: name, hi: hi, status: "", s: {} }; }
  function dateOk(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s); }
  F.createMeet = ready(function (info) {
    var id = newId(), b = S.writeBatch(db);
    b.set(ref("meets", id), { title: info.title, date: info.date, beach: info.beach || "", status: "open", live: false, created: Date.now() });
    T.DIVISIONS.forEach(function (d, di) { T.HEATS.forEach(function (h, hi) { b.set(ref("meets", id, "heats", newId()), heatDoc(d, di, h, hi)); }); });
    return b.commit().then(function () { return id; });
  });
  F.updateMeet = ready(function (id, info) { return S.updateDoc(ref("meets", id), { title: info.title, date: info.date, beach: info.beach || "" }); });
  // Judge 1 switch: may judges see each other's scores (once they have entered their own for that wave)?
  F.setPublished = ready(function (id, on) { return S.updateDoc(ref("meets", id), { published: !!on }); });
  F.setShare = ready(function (id, on) { return S.updateDoc(ref("meets", id), { shareScores: !!on }); });
  F.setLive = ready(function (id, on) { return S.updateDoc(ref("meets", id), { live: !!on }); });
  F.setMin = ready(function (meetId, heatId, n) { return S.updateDoc(ref("meets", meetId, "heats", heatId), { min: n }); });
  F.setPaper = ready(function (meetId, heatId, arr) { return S.updateDoc(ref("meets", meetId, "heats", heatId), { paper: arr }); });
  F.setHideNames = ready(function (id, on) { return S.updateDoc(ref("meets", id), { hideNames: !!on }); });
  // The scribe types in scores for judges on paper. upd = { "3.sid": [scores...] }: one write for the whole wave.
  F.setPaperScores = ready(function (meetId, heatId, upd) { var u = {}; Object.keys(upd).forEach(function (k) { u["j" + k] = upd[k]; }); return S.updateDoc(ref("meets", meetId, "heats", heatId), u); });
  F.setUp = ready(function (meetId, heatId, up) { return S.updateDoc(ref("meets", meetId, "heats", heatId), { up: up }); });
  F.setMan = ready(function (meetId, heatId, on) { return S.updateDoc(ref("meets", meetId, "heats", heatId), { man: !!on }); });
  F.setStatus = ready(function (meetId, heatId, status) { return S.updateDoc(ref("meets", meetId, "heats", heatId), { status: status }); });
  F.addSurfer = ready(function (meetId, heatId, sid, name, order) {
    var u = {}; u["s." + sid] = { n: name, o: order }; return S.updateDoc(ref("meets", meetId, "heats", heatId), u);
  });
  F.advance = ready(function (meetId, writes) { // add the riders who moved up (one write per heat)
    var by = {}, t = Date.now();
    writes.forEach(function (w, i) { (by[w.heatId] = by[w.heatId] || {})["s." + T.newId()] = w.from ? { n: w.name, o: t + i, f: w.from } : { n: w.name, o: t + i }; });
    return Promise.all(Object.keys(by).map(function (id) { return S.updateDoc(ref("meets", meetId, "heats", id), by[id]); }));
  });
  F.fixAdvance = ready(function (meetId, removes, adds) { // swap the riders moved up from a heat whose scores changed (one write per heat)
    var by = {}, t = Date.now();
    removes.forEach(function (x) { (by[x.heatId] = by[x.heatId] || {})["s." + x.sid] = S.deleteField(); });
    adds.forEach(function (w, i) { (by[w.heatId] = by[w.heatId] || {})["s.adv_" + w.from + "_" + String(w.name).toLowerCase().replace(/[^a-z0-9]/g, "")] = { n: w.name, o: t + i, f: w.from }; }); // fixed id: two devices doing this at once make one rider, not two
    return Promise.all(Object.keys(by).map(function (id) { return S.updateDoc(ref("meets", meetId, "heats", id), by[id]); }));
  });
  F.setColors = ready(function (meetId, heatId, map) { // save every rider's jersey colour in one write
    var u = {}; Object.keys(map).forEach(function (sid) { if (map[sid]) u["s." + sid + ".c"] = map[sid]; });
    return Object.keys(u).length ? S.updateDoc(ref("meets", meetId, "heats", heatId), u) : Promise.resolve();
  });
  F.renameSurfer = ready(function (meetId, heatId, sid, name) {
    var u = {}; u["s." + sid + ".n"] = name; return S.updateDoc(ref("meets", meetId, "heats", heatId), u);
  });
  F.removeSurfer = ready(function (meetId, heatId, sid) {
    var u = {}; u["s." + sid] = S.deleteField(); return S.updateDoc(ref("meets", meetId, "heats", heatId), u);
  });
  F.setScores = ready(function (meetId, heatId, seat, sid, arr) { // a judge's own scores for one surfer
    var u = {}; u["j" + seat + "." + sid] = arr.length ? arr : S.deleteField(); return S.updateDoc(ref("meets", meetId, "heats", heatId), u);
  });
  F.setOverride = ready(function (meetId, heatId, sid, arr) { // the head judge's (or solo) official waves; -1 = no wave, null = use the average
    var u = {}; u["ov." + sid] = arr; return S.updateDoc(ref("meets", meetId, "heats", heatId), u);
  });
  F.renameHeat = ready(function (meetId, heatId, name) { return S.updateDoc(ref("meets", meetId, "heats", heatId), { name: name }); });
  F.addHeat = ready(function (meetId, division, di, name, hi) { return S.setDoc(ref("meets", meetId, "heats", newId()), heatDoc(division, di, name, hi)); });
  F.deleteHeat = ready(function (meetId, heatId) { return S.deleteDoc(ref("meets", meetId, "heats", heatId)); });
  F.renameDivision = ready(function (meetId, heatIds, name) {
    var b = S.writeBatch(db); heatIds.forEach(function (id) { b.update(ref("meets", meetId, "heats", id), { division: name }); }); return b.commit();
  });
  F.addDivision = ready(function (meetId, name, di) {
    var b = S.writeBatch(db); T.HEATS.forEach(function (h, hi) { b.set(ref("meets", meetId, "heats", newId()), heatDoc(name, di, h, hi)); }); return b.commit();
  });
  F.deleteHeats = ready(function (meetId, heatIds) {
    var b = S.writeBatch(db); heatIds.forEach(function (id) { b.delete(ref("meets", meetId, "heats", id)); }); return b.commit();
  });
  // Closing saves the finished meet as one document, so the public pages read one thing instead of every heat.
  F.closeMeet = ready(function (meetId, snapshot) {
    return S.setDoc(ref("meets", meetId, "snap", "s"), { json: JSON.stringify(snapshot) }).then(function () { return S.updateDoc(ref("meets", meetId), { status: "closed", live: false }); });
  });
  F.reopenMeet = ready(function (meetId) {
    return S.updateDoc(ref("meets", meetId), { status: "open" }).then(function () { return S.deleteDoc(ref("meets", meetId, "snap", "s")).catch(function () {}); });
  });
  F.deleteMeet = ready(function (meetId, heatIds) {
    return F.deleteHeats(meetId, heatIds).then(function () { return S.deleteDoc(ref("meets", meetId, "snap", "s")).catch(function () {}); }).then(function () { return S.deleteDoc(ref("meets", meetId)); });
  });

  /* ---------- sign-up page, newsletter, sign-up lists ---------- */
  // Document ids are a hash of the details, so a rider can cancel without anyone being able to read the list.
  T.hash = function (text) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    });
  };
  function norm(s) { return String(s || "").replace(/\s+/g, " ").trim().toLowerCase(); }
  T.signupId = function (meet, name, email) { return T.hash("signup|" + norm(meet) + "|" + norm(name) + "|" + norm(email)); };
  T.subId = function (email) { return T.hash("news|" + norm(email)); };
  F.getSite = ready(function () { return S.getDoc(ref("site", "meet")).then(function (d) { return d.exists() ? d.data() : null; }).catch(function () { return null; }); });
  F.setSite = ready(function (info) { return S.setDoc(ref("site", "meet"), info); });
  F.signup = ready(function (id, data) { return S.setDoc(ref("signups", id), data); });
  F.cancelSignup = ready(function (id) { return S.deleteDoc(ref("signups", id)); });
  F.subscribe = ready(function (id, data) { return S.setDoc(ref("subscribers", id), data); });
  F.unsubscribe = ready(function (id) { return S.deleteDoc(ref("subscribers", id)); });
  F.listenList = function (name, cb) { // organizer only: signups or subscribers
    var stop = function () {}, dead = false;
    T.ready.then(function () {
      if (dead) return;
      stop = S.onSnapshot(col(name), function (snap) { cb(snap.docs.map(withId)); }, function () { cb(null, true); });
    });
    return function () { dead = true; stop(); };
  };
  // Waivers: anyone can add one (the rules check the fields); only the organizer can read them. One document per rider.
  F.addWaivers = ready(function (docs) {
    var b = S.writeBatch(db);
    docs.forEach(function (d) { b.set(ref("waivers", newId()), d); });
    return b.commit();
  });
  F.deleteListItem = ready(function (name, id) { return S.deleteDoc(ref(name, id)); });
  // Which judges have their phone open: each judge's page writes a heartbeat now and then; Judge 1 reads them.
  F.heartbeat = ready(function (seat) { return S.setDoc(ref("presence", String(seat)), { t: Date.now() }); });
  F.listenPresence = function (cb) {
    var stop = function () {}, dead = false;
    T.ready.then(function () {
      if (dead) return;
      stop = S.onSnapshot(col("presence"), function (snap) { var o = {}; snap.docs.forEach(function (d) { o[d.id] = d.data().t; }); cb(o); }, function () { cb(null); });
    });
    return function () { dead = true; stop(); };
  };

  /* ---------- organizer: moving riders, walk-ins, creating heats from sign-ups ---------- */
  F.updateSignup = ready(function (id, fields) { return S.updateDoc(ref("signups", id), fields); });
  F.addWalkin = ready(function (data) { return S.setDoc(ref("signups", newId()), data); });
  F.createEmptyMeet = ready(function (info) {
    var id = newId(), doc = { title: info.title, date: info.date, beach: info.beach || "", status: "open", live: false, created: Date.now() };
    if (info.test) doc.test = true; // a testing meet: hidden from the public Live and Results pages
    return S.setDoc(ref("meets", id), doc).then(function () { return id; });
  });
  // plan = [{ division, di, heats: [{ name, hi, riders: [name, ...] }] }]; removeIds = empty heats being replaced
  F.createHeats = ready(function (meetId, plan, removeIds) {
    var b = S.writeBatch(db), t = Date.now(), n = 0;
    (removeIds || []).forEach(function (id) { b.delete(ref("meets", meetId, "heats", id)); });
    plan.forEach(function (d) {
      d.heats.forEach(function (h) {
        var doc = heatDoc(d.division, d.di, h.name, h.hi);
        h.riders.forEach(function (name, i) { doc.s[newId() + i] = { n: name, o: t + i }; });
        b.set(ref("meets", meetId, "heats", newId() + n++), doc);
      });
    });
    return b.commit();
  });
  // Move a rider to another heat (only a rider with no scores yet): one batch, so they are never in both or neither.
  F.moveSurfer = ready(function (meetId, fromHeat, toHeat, sid, name) {
    var b = S.writeBatch(db), a = {}, c = {}, nid = newId();
    a["s." + sid] = S.deleteField(); c["s." + nid] = { n: name, o: Date.now() };
    b.update(ref("meets", meetId, "heats", fromHeat), a); b.update(ref("meets", meetId, "heats", toHeat), c);
    return b.commit();
  });
  T.dateOk = dateOk;
  /* ---------- testing tools (Admin address ending in ?test=1) ---------- */
  F.addTestSignups = ready(function (rows) { // made-up sign-ups, one batch
    var b = S.writeBatch(db); rows.forEach(function (r) { b.set(ref("signups", newId()), r); }); return b.commit();
  });
  F.autoScore = ready(function (meetId, heatId, map) { // Solo testing: random waves for every rider; map = { riderId: [scores] }
    var a = {}, o = {}; Object.keys(map).forEach(function (sid) { a["j1." + sid] = map[sid]; o["ov." + sid] = map[sid]; });
    var r = ref("meets", meetId, "heats", heatId);
    return S.updateDoc(r, a).then(function () { return S.updateDoc(r, o); });
  });
  F.deleteSignups = ready(function (ids) {
    var b = S.writeBatch(db); ids.forEach(function (id) { b.delete(ref("signups", id)); }); return b.commit();
  });

  /* ---------- the Live menu tab, for pages that do not load the database library ---------- */
  // One small request: is any meet marked live? (Allowed by the rules because meets are public.)
  T.anyLive = function () {
    if (!T.configured) return Promise.resolve(false);
    var url = "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(cfg.projectId) + "/databases/(default)/documents:runQuery?key=" + encodeURIComponent(cfg.apiKey);
    var body = { structuredQuery: { from: [{ collectionId: "meets" }], where: { fieldFilter: { field: { fieldPath: "live" }, op: "EQUAL", value: { booleanValue: true } } }, limit: 10 } };
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); }).then(function (d) { return Array.isArray(d) && d.some(function (x) { return x.document && !(x.document.fields && x.document.fields.test); }); });
  };
})();
