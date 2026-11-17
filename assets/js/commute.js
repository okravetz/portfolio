// Commute tool. All trip data comes from _data/commute.yml (embedded in the page).
(function () {
  "use strict";
  var D = JSON.parse(document.getElementById("commute-data").textContent);
  var TZ = "America/New_York";
  var fmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

  var state = { from: "home", mode: "now", when: "" };
  try { var saved = localStorage.getItem("commute-from"); if (saved && D.places[saved]) state.from = saved; } catch (e) {}

  function $(id) { return document.getElementById(id); }
  function el(tag, text, cls) { var n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; return n; }

  // ---- time helpers (everything is New York wall-clock) ----
  function nyNow() {
    var p = {}; fmt.formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
    return { day: Date.UTC(+p.year, +p.month - 1, +p.day) / 864e5, min: +p.hour * 60 + +p.minute + +p.second / 60, y: +p.year, m: +p.month, d: +p.day };
  }
  function dayType(dayIdx) { var w = new Date(dayIdx * 864e5).getUTCDay(); return w === 0 ? "sunday" : w === 6 ? "saturday" : "weekday"; }
  function parseHM(s) { var m = /^(\d{1,2}):(\d{2})/.exec(s); return m ? +m[1] * 60 + +m[2] : null; }
  function parseInput(v) { // "YYYY-MM-DDTHH:MM"
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v || ""); if (!m) return null;
    return { day: Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5, min: +m[4] * 60 + +m[5] };
  }
  function toInputValue(day, min) {
    var d = new Date(day * 864e5), h = Math.floor(min / 60) % 24, mi = Math.floor(min % 60);
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) + "T" + pad(h) + ":" + pad(mi);
  }
  function clock(min) {
    min = Math.round(min); var d = Math.floor(min / 1440); min = ((min % 1440) + 1440) % 1440;
    var h = Math.floor(min / 60), m = min % 60, ap = h >= 12 ? "PM" : "AM", h12 = h % 12 || 12;
    return h12 + ":" + (m < 10 ? "0" : "") + m + " " + ap + (d > 0 ? " (+1 day)" : "");
  }
  function dayLabel(day, nowDay) {
    var diff = day - nowDay; if (diff === 0) return "today"; if (diff === 1) return "tomorrow";
    return new Date(day * 864e5).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
  }

  // ---- schedule lookup ----
  function entries(route, day) {
    var t = (route.times || {})[dayType(day)] || [];
    return t.map(function (e) { return typeof e === "string" ? { t: parseHM(e) } : { t: parseHM(e.t), note: e.note }; }).filter(function (e) { return e.t != null; });
  }
  // Departures that leave on calendar day `day` (service after midnight on the previous day counts).
  function departuresOn(leg, day) {
    var out = [];
    leg.routes.forEach(function (r) {
      entries(r, day).forEach(function (e) { if (e.t < 1440) out.push({ route: r, t: e.t, note: e.note, day: day }); });
      entries(r, day - 1).forEach(function (e) { if (e.t >= 1440) out.push({ route: r, t: e.t - 1440, note: e.note, day: day }); });
    });
    return out.sort(function (a, b) { return a.t - b.t; });
  }
  function nextDepartures(leg, day, minBusTime, count) {
    var out = [];
    for (var off = 0; off < 8 && out.length < count; off++) {
      departuresOn(leg, day + off).forEach(function (d) { if ((off > 0 || d.t >= minBusTime) && out.length < count) out.push(d); });
    }
    return out;
  }
  function rideOf(leg, r) { return r.ride_minutes != null ? r.ride_minutes : leg.ride_minutes; }
  function latestArriving(leg, day, arriveMin) {
    var best = null;
    for (var off = 0; off >= -1 && !best; off--) {
      departuresOn(leg, day + off).forEach(function (d) {
        var abs = d.t + off * 1440; // minutes relative to `day` midnight
        var arr = abs + rideOf(leg, d.route) + leg.egress_minutes;
        if (arr <= arriveMin && (!best || abs > best.abs)) best = { d: d, abs: abs, arr: arr };
      });
    }
    return best;
  }

  // ---- map links ----
  function mapUrl(q) { return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q); }

  // ---- rendering ----
  function legFor() {
    var f = state.from;
    var dest = f === "work" ? "home" : "work";
    return { dest: dest, leg: D.legs.filter(function (l) { return l.from === f && l.to === dest; })[0] };
  }
  function countdown(secs) {
    if (secs <= 0) return "departing now";
    var h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = Math.floor(secs % 60);
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    return (h ? h + ":" + p(m) : m) + ":" + p(s) + (h ? "" : "") ;
  }

  function stopBlock(leg, d) {
    var dl = el("dl"), r = d.route;
    var isPA = leg.from === "work";
    dl.appendChild(el("dt", isPA ? "Gate" : "Stop"));
    if (isPA) {
      dl.appendChild(el("dd", r.gate ? r.gate : "Gate not set (add it to _data/commute.yml)"));
    } else {
      var dd = el("dd", leg.stop.name);
      if (leg.stop.corner) { dd.appendChild(document.createElement("br")); dd.appendChild(el("span", leg.stop.corner + (leg.stop.corner_confirmed ? "" : " (unconfirmed)"), "muted")); }
      dl.appendChild(dd);
    }
    var mq = leg.stop.map_query;
    var a = el("a", "Open stop in Maps"); a.href = mapUrl(mq); a.target = "_blank"; a.rel = "noopener";
    var dd2 = el("dd"); dd2.appendChild(a); dl.appendChild(dd2);
    if (isPA && r.dropoff) { dl.appendChild(el("dt", "Get off")); dl.appendChild(el("dd", r.dropoff)); }
    return dl;
  }

  var target = null;
  function tick() {
    var cd = $("countdown"); if (!cd || !target) return;
    var n = nyNow(), secs = ((target.day - n.day) * 1440 + target.min - n.min) * 60;
    if (secs < -1 && state.mode === "now") { render(); return; }
    cd.textContent = countdown(secs);
  }
  function render() {
    var res = $("result"); res.textContent = ""; target = null;
    var info = legFor(), leg = info.leg, now = nyNow();
    if (!leg) { res.appendChild(el("p", "No trip is set up for this starting point.")); return; }
    res.appendChild(el("div", D.places[leg.from].label + " → " + D.places[leg.to].label, "muted"));

    if (!leg.routes.length) {
      res.appendChild(el("p", "No bus is set up for this trip yet. Add the route and stop in _data/commute.yml.", "notice"));
      return;
    }
    var anyTimes = leg.routes.some(function (r) { return ["weekday", "saturday", "sunday"].some(function (k) { return ((r.times || {})[k] || []).length; }); });
    if (!anyTimes) {
      res.appendChild(el("p", "Routes are listed but there are no departure times loaded. Generate them with scripts/njt-gtfs-to-commute.py (see docs/commute-tool.md).", "notice"));
      leg.routes.forEach(function (r) { res.appendChild(el("p", r.label + " – " + r.description + (r.verified ? "" : " (unverified)"))); });
      res.appendChild(stopBlock(leg, { route: leg.routes[0] }));
      return;
    }

    var at, deps, suggestion = null, startAt;
    if (state.mode === "arrive") {
      var arr = parseInput(state.when);
      if (!arr) { res.appendChild(el("p", "Pick an arrival time.")); return; }
      var best = latestArriving(leg, arr.day, arr.min);
      if (!best) { res.appendChild(el("p", "No bus gets you there by " + clock(arr.min) + " " + dayLabel(arr.day, now.day) + " with the times loaded.", "notice")); return; }
      suggestion = best; deps = [best.d];
    } else {
      at = state.mode === "leave" ? parseInput(state.when) : { day: now.day, min: now.min };
      if (!at) { res.appendChild(el("p", "Pick a departure time.")); return; }
      deps = nextDepartures(leg, at.day, at.min + leg.access_minutes, 4);
      if (!deps.length) { res.appendChild(el("p", "No departures found in the next 7 days.", "notice")); return; }
    }

    var d = deps[0];
    var busAbs = suggestion ? suggestion.abs : d.t;            // minutes from midnight of d.day
    var busDay = suggestion ? (state.mode === "arrive" ? parseInput(state.when).day : d.day) : d.day;
    var secs = ((busDay - now.day) * 1440 + busAbs - now.min) * 60;

    var head = el("div"); var big = el("div", d.route.label + (d.note ? " " + d.note : ""), "big");
    if (!d.route.verified) big.appendChild(el("span", "unverified", "badge"));
    head.appendChild(big); head.appendChild(el("div", d.route.description, "muted"));
    res.appendChild(head);

    var when = el("p"); when.appendChild(el("strong", "Departs " + clock(busAbs)));
    when.appendChild(document.createTextNode(" " + dayLabel(busDay, now.day)));
    res.appendChild(when);
    var cd = el("div", countdown(secs), "count"); cd.id = "countdown";
    res.appendChild(cd);
    target = { day: busDay, min: busAbs };
    var leaveBy = busAbs - leg.access_minutes;
    res.appendChild(el("p", "Leave by " + clock(leaveBy) + " (" + leg.access_label + ": " + leg.access_minutes + " min, assumed)", "muted"));
    var rideM = rideOf(leg, d.route);
    res.appendChild(el("p", "Arrives about " + clock(busAbs + rideM + leg.egress_minutes) + " (" + rideM + " min ride, then " + leg.egress_label + ": " + leg.egress_minutes + " min; estimates)", "muted"));
    res.appendChild(stopBlock(leg, d));

    if (state.mode !== "arrive" && deps.length > 1) {
      res.appendChild(el("div", "Later", "muted"));
      var ul = el("ul", null, "later");
      deps.slice(1).forEach(function (x) {
        ul.appendChild(el("li", x.route.label + (x.note ? " " + x.note : "") + " at " + clock(x.t) + (x.day !== d.day ? " " + dayLabel(x.day, now.day) : "") + (leg.from === "work" ? (x.route.gate ? " · " + x.route.gate : "") : "")));
      });
      res.appendChild(ul);
    }
  }

  // ---- controls ----
  function buildChips() {
    var box = $("from-chips"); box.textContent = "";
    Object.keys(D.places).forEach(function (k) {
      var b = el("button", D.places[k].label); b.type = "button"; b.setAttribute("aria-pressed", String(state.from === k));
      b.addEventListener("click", function () { state.from = k; try { localStorage.setItem("commute-from", k); } catch (e) {} buildChips(); render(); });
      box.appendChild(b);
    });
  }
  function setMode(mode) {
    state.mode = mode;
    Array.prototype.forEach.call(document.querySelectorAll("#mode-chips button"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.mode === mode)); });
    $("when-row").hidden = mode === "now";
    $("when-label").textContent = mode === "arrive" ? "Arrive by" : "Leave at";
    if (mode !== "now" && !$("when-input").value) {
      var n = nyNow(); $("when-input").value = toInputValue(n.day, Math.ceil(n.min / 5) * 5 + (mode === "arrive" ? 60 : 0)); state.when = $("when-input").value;
    }
    render();
  }
  Array.prototype.forEach.call(document.querySelectorAll("#mode-chips button"), function (b) { b.addEventListener("click", function () { setMode(b.dataset.mode); }); });
  $("when-input").addEventListener("input", function (e) { state.when = e.target.value; render(); });

  function km(a, b) {
    var R = 6371, rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function locate() {
    var msg = $("locate-msg");
    if (!navigator.geolocation) { msg.textContent = "Location isn't available in this browser."; return; }
    msg.textContent = "Finding you…";
    navigator.geolocation.getCurrentPosition(function (pos) {
      var me = { lat: pos.coords.latitude, lng: pos.coords.longitude }, best = null;
      Object.keys(D.places).forEach(function (k) { var d = km(me, D.places[k]); if (!best || d < best.d) best = { k: k, d: d }; });
      state.from = best.k; buildChips(); render();
      msg.textContent = "Nearest: " + D.places[best.k].label + " (" + best.d.toFixed(1) + " km; place coordinates are approximate)";
    }, function () { msg.textContent = "Couldn't get your location. Pick a starting point instead."; }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  }
  $("locate").addEventListener("click", locate);
  try { if (navigator.permissions) navigator.permissions.query({ name: "geolocation" }).then(function (p) { if (p.state === "granted") locate(); }); } catch (e) {}

  buildChips(); render();
  setInterval(tick, 1000);
  setInterval(render, 30000);
})();
