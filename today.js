/* Today on campus, on the hub: facts the other sites already know, read live.

   The point of the hub owning this is that every site serves from matmat202.github.io, so
   it can read their published data with no copy of its own:

     dinner specials  /stanford-dining-menus/data/specials.json   same origin
     break closures   /stanford-dining-menus/data/holidays.json   same origin (only during a break)
                      /stanford-dining-menus/data/site.json       hall ids -> names
     next tide        NOAA CO-OPS, the API tide-table itself calls (CORS *)
     sunset           /daylight/sun-logic.js, imported as daylight's own module
     the film         /stanford-theatre/data/archive.json             same origin

   Each line links to the site that answers it in full. A line whose source fails is
   dropped rather than shown stale or guessed: specials.json covers a two-week PDF, so on
   a day outside it the honest answer is "none listed", not the nearest day's.

   Campus clock throughout (America/Los_Angeles): a visitor in New York at 11 pm is asking
   about Stanford's evening, not their own tomorrow.

   Plain script with the logic exported for node, like dailies.js. */
(function (root) {
  'use strict';

  var TZ = 'America/Los_Angeles';
  var CAMPUS = { lat: 37.4275, lon: -122.1697, tz: TZ };
  // Palo Alto Yacht Harbor: the nearest prediction station to campus (subordinate, so
  // high/low only, which is all this line uses).
  var STATION = { id: '9414525', name: 'Palo Alto Yacht Harbor' };

  function parts(now) {
    var o = {};
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now).forEach(function (p) { o[p.type] = p.value; });
    return o;
  }
  // 'YYYY-MM-DD' on campus.
  function campusDay(now) { var p = parts(now); return p.year + '-' + p.month + '-' + p.day; }
  // 'YYYY-MM-DD HH:MM' on campus: the shape NOAA's lst_ldt predictions use, so the two
  // compare as strings with no instant conversion (NOAA has done the DST work already).
  function campusWall(now) { var p = parts(now); return campusDay(now) + ' ' + p.hour + ':' + p.minute; }

  function clock(hhmm) {
    var h = +hhmm.slice(0, 2), m = hhmm.slice(3, 5);
    return (h % 12 || 12) + ':' + m + (h < 12 ? ' am' : ' pm');
  }

  // Whose dinner the line is about: today's until the last hall's dinner ends (20:30 on
  // weekdays, per site.json's hours), tomorrow's after 21:00. At 10 pm tonight's
  // special is a menu nobody can still eat.
  var DINNER_OVER = 21;
  function dinnerDay(now) {
    var day = campusDay(now);
    if (+parts(now).hour < DINNER_OVER) return { day: day, tomorrow: false };
    var t = new Date(Date.parse(day + 'T12:00:00Z') + 86400000);
    return { day: t.toISOString().slice(0, 10), tomorrow: true };
  }

  // The dinner specials for `day` as [{hall, text, event}], hall named as the dining site
  // names it. null when the day is outside every source's date range (unknown, not "none").
  function specialsOn(specials, site, day) {
    var covered = (specials.sources || []).some(function (s) { return s.from <= day && day <= s.to; });
    if (!covered) return null;
    var names = {};
    ((site && site.halls) || []).forEach(function (h) { names[h.id] = h.name; });
    return (specials.specials || [])
      .filter(function (s) { return s.date === day; })
      .map(function (s) { return { hall: names[s.hall] || s.hall, text: s.text, event: !!s.event }; })
      .sort(function (a, b) { return a.hall < b.hall ? -1 : a.hall > b.hall ? 1 : 0; });
  }

  // Halls serving the same special share one line: [{halls:[names], text, event}], in the
  // order of each group's first hall. On Thanksgiving 2026 seven of eight halls served one
  // 250-character menu, and listing it per hall made the band two phone screens tall.
  function groupSpecials(sp) {
    var groups = [], byText = {};
    (sp || []).forEach(function (s) {
      var g = byText[s.text];
      if (!g) { g = byText[s.text] = { halls: [], text: s.text, event: false }; groups.push(g); }
      g.halls.push(s.hall);
      g.event = g.event || s.event;
    });
    return groups;
  }
  function hallsLabel(g, total) {
    return g.halls.length > 1 && g.halls.length === total ? 'Every hall' : g.halls.join(', ');
  }

  // Which halls a break closes right now, from the dining site's holidays.json (its
  // hand-transcribed R&DE break PDF; site.json keeps listing regular hours through it).
  // null when no hall in site.json is closed at `now` -- an ordinary day shows no line.
  // Else {label, open: [names], closed: n, dinner: [start, end] | null}, dinner set only
  // when the break's hall_hours give every open hall the same dinner today.
  // Comparisons are on the campus wall clock 'YYYY-MM-DDTHH:MM', the file's own format.
  function breakHalls(H, site, now) {
    if (!H || !H.closed) return null;
    var t = campusWall(now).replace(' ', 'T'), day = t.slice(0, 10);
    var halls = (site && site.halls) || [], open = [], closed = 0;
    halls.forEach(function (h) {
      var shut = H.closed.some(function (c) {
        return t >= c.from && t < c.until && c.keys.indexOf('hall:' + h.id) >= 0;
      });
      if (shut) closed++; else open.push(h);
    });
    if (!closed) return null;
    var label = H.label || 'the break';
    (H.labels || []).forEach(function (l) { if (t >= l.from && t < l.until) label = l.label; });
    var dinner = null;
    if (open.length) {
      var ds = open.map(function (h) {
        var r = (H.hall_hours || []).filter(function (r) {
          return r.ids.indexOf(h.id) >= 0 && day >= r.from && day <= r.to;
        })[0];
        return r && r.hours && r.hours.Dinner ? r.hours.Dinner.join('-') : null;
      });
      if (ds[0] && ds.every(function (d) { return d === ds[0]; })) dinner = ds[0].split('-');
    }
    return { label: label, open: open.map(function (h) { return h.name; }), closed: closed, dinner: dinner };
  }
  function pad5(hm) { return hm.length === 4 ? '0' + hm : hm; }
  function breakLabel(b) {
    if (!b.open.length) return 'Every hall closed for ' + b.label;
    var names = b.open.length === 1 ? b.open[0]
      : b.open.slice(0, -1).join(', ') + ' and ' + b.open[b.open.length - 1];
    return b.label + ': only ' + names + ' open, ' + b.closed + ' closed' +
      (b.dinner ? '; dinner ' + clock(pad5(b.dinner[0])) + '–' + clock(pad5(b.dinner[1])) : '');
  }

  // What the Stanford Theatre is showing, from the theatre site's archive.json
  // ({films: [{t, y, s: [[start, program, end?]]}]}, transcribed from its program pages).
  // {on, start, end, films: [{t, y}]}: the bill on today (on: true), else the next run to
  // open within two weeks; null if neither. A showing with no end on file is one day,
  // except that one which opened in the last three days could be a run still going, and
  // "Thursday" for a film that is on tonight is worse than no line, so that gives null.
  var BILL_AHEAD = 14, BILL_UNSURE = 3;
  function addDays(day, n) { return new Date(Date.parse(day + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function filmBill(archive, now) {
    var today = campusDay(now), last = addDays(today, BILL_AHEAD), unsure = addDays(today, -BILL_UNSURE);
    var runs = [], doubt = false;
    ((archive && archive.films) || []).forEach(function (f) {
      (f.s || []).forEach(function (s) {
        var start = s[0], end = s[2] || s[0];
        if (!s[2] && start < today && start >= unsure) doubt = true;
        if (end >= today && start <= last) runs.push({ start: start, end: end, film: { t: f.t, y: f.y } });
      });
    });
    if (doubt || !runs.length) return null;
    var on = runs.filter(function (r) { return r.start <= today; });
    var pick = on.length ? on : runs.filter(function (r) {
      return r.start === runs.reduce(function (m, x) { return x.start < m ? x.start : m; }, runs[0].start);
    });
    var ends = pick.map(function (r) { return r.end; });
    var films = pick.map(function (r) { return r.film; })
      .filter(function (f, i, a) { return a.findIndex(function (g) { return g.t === f.t && g.y === f.y; }) === i; })
      .sort(function (a, b) { return a.t < b.t ? -1 : a.t > b.t ? 1 : 0; });
    return {
      on: !!on.length, start: on.length ? today : pick[0].start, films: films,
      // Runs on together that close on different days: say no end rather than the wrong one.
      end: ends.every(function (e) { return e === ends[0]; }) ? ends[0] : null,
    };
  }
  var WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // A campus date as a reader says it from `today`: today, tomorrow, a weekday within the
  // week, else 'Dec 3'.
  function dayWord(day, today) {
    var gap = Math.round((Date.parse(day) - Date.parse(today)) / 864e5);
    if (gap === 0) return 'today';
    if (gap === 1) return 'tomorrow';
    if (gap > 1 && gap < 7) return WEEKDAY[new Date(Date.parse(day + 'T12:00:00Z')).getUTCDay()];
    return MON[+day.slice(5, 7) - 1] + ' ' + +day.slice(8, 10);
  }
  function billLabel(b, now) {
    var today = campusDay(now), ts = b.films.map(function (f) { return f.t + (f.y ? ' (' + f.y + ')' : ''); });
    var names = ts.length === 1 ? ts[0] : ts.slice(0, -1).join(', ') + ' and ' + ts[ts.length - 1];
    var from = dayWord(b.start, today);
    var to = b.end && b.end > b.start ? dayWord(b.end, today) : null;
    var span = !to ? from : from + (to === 'tomorrow' ? ' and ' : b.on ? ' through ' : ' to ') + to;
    return names + ', ' + span;
  }

  // The first high or low strictly after now, from NOAA's {predictions:[{t,v,type}]}.
  function nextTide(noaa, now) {
    var wall = campusWall(now);
    var ps = (noaa && noaa.predictions) || [];
    for (var i = 0; i < ps.length; i++) {
      if (ps[i].t > wall) {
        return {
          high: ps[i].type === 'H', feet: +ps[i].v,
          time: clock(ps[i].t.slice(11, 16)), today: ps[i].t.slice(0, 10) === wall.slice(0, 10),
        };
      }
    }
    return null;
  }
  function tideLabel(t) {
    return (t.high ? 'High' : 'Low') + ' tide ' + (t.today ? '' : 'tomorrow ') + t.time +
      ', ' + t.feet.toFixed(1) + ' ft';
  }

  // Sunset if it is still ahead today, else tomorrow's sunrise. `sunOn` is daylight's.
  function sunNext(sunOn, now) {
    var d = campusDay(now).split('-').map(Number);
    var s = sunOn(d, CAMPUS);
    if (s.set != null && now.getTime() < s.set) return { kind: 'Sunset', at: s.set };
    var t = new Date(Date.UTC(d[0], d[1] - 1, d[2] + 1));
    var n = sunOn([t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()], CAMPUS);
    return n.rise == null ? null : { kind: 'Sunrise tomorrow', at: n.rise };
  }
  // To the nearest minute, as daylight (the page this line links to) and almanacs give it:
  // the wall clock alone drops the seconds, so a 4:53:47 sunset read 4:53 here and 4:54 there.
  function sunLabel(s) {
    return s.kind + ' ' + clock(campusWall(new Date(Math.round(s.at / 60e3) * 60e3)).slice(11, 16));
  }

  function noaaUrl(now) {
    return 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?' + new URLSearchParams({
      product: 'predictions', application: 'matmat202-hub', station: STATION.id,
      datum: 'MLLW', interval: 'hilo', units: 'english', time_zone: 'lst_ldt', format: 'json',
      begin_date: campusDay(now).replace(/-/g, ''), range: '168',
    });
  }

  // NOAA's gateway is flaky on a cold URL, and the URL turns cold every campus midnight
  // (begin_date moves): measured 2026-12-01, the day's first browser requests failed in
  // 80 ms to 10 s with a 504 that carries no CORS header, then the same URL served fine.
  // So: retry, and failing that, read the copy the last good answer left in localStorage.
  // A prediction is a fixed instant, not a reading that ages, so a saved week of them is
  // as right as a fresh one; nextTide() still takes only the first one after now, and a
  // copy with none left ahead shows no line rather than a past tide. A week (range 168)
  // so a once-a-week visitor still has one.
  var TIDE_KEY = 'hub-tide', TIDE_WAITS = [1500, 4000];
  function retry(get, waits, sleep) {
    return get().catch(function (e) {
      if (!waits.length) throw e;
      return sleep(waits[0]).then(function () { return retry(get, waits.slice(1), sleep); });
    });
  }
  function saveTide(store, noaa) {
    try { store.setItem(TIDE_KEY, JSON.stringify({ station: STATION.id, predictions: noaa.predictions })); } catch (e) {}
  }
  function savedTide(store) {
    try {
      var s = JSON.parse(store.getItem(TIDE_KEY));
      return s && s.station === STATION.id && Array.isArray(s.predictions) ? s : null;
    } catch (e) { return null; }
  }

  var API = {
    STATION: STATION, CAMPUS: CAMPUS, campusDay: campusDay, campusWall: campusWall, clock: clock,
    dinnerDay: dinnerDay, specialsOn: specialsOn, groupSpecials: groupSpecials, hallsLabel: hallsLabel, breakHalls: breakHalls, breakLabel: breakLabel, nextTide: nextTide, tideLabel: tideLabel,
    filmBill: filmBill, dayWord: dayWord, billLabel: billLabel,
    sunNext: sunNext, sunLabel: sunLabel, noaaUrl: noaaUrl,
    TIDE_KEY: TIDE_KEY, TIDE_WAITS: TIDE_WAITS, retry: retry, saveTide: saveTide, savedTide: savedTide,
  };
  if (typeof module === 'object' && module.exports) { module.exports = API; return; }
  root.HubToday = API;

  // ---- the page ------------------------------------------------------------------
  var box = document.getElementById('today');
  if (!box) return;
  var now = new Date();
  function json(u) { return fetch(u).then(function (r) { if (!r.ok) throw r.status; return r.json(); }); }
  function row(id, href, html) {
    var li = document.getElementById(id);
    li.querySelector('a').href = href;
    li.querySelector('.v').innerHTML = html;
    li.hidden = false;
    box.hidden = false;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }

  Promise.all([json('/stanford-dining-menus/data/specials.json'), json('/stanford-dining-menus/data/site.json')])
    .then(function (r) {
      var dd = dinnerDay(now), sp = specialsOn(r[0], r[1], dd.day);
      if (sp == null) return;
      var when = dd.tomorrow ? 'tomorrow' : 'today';
      row('t-dinner', '/stanford-dining-menus/', sp.length
        ? (dd.tomorrow ? '<span class="at">Tomorrow</span>' : '') +
          '<ul>' + groupSpecials(sp).map(function (g) {
            return '<li><b>' + esc(hallsLabel(g, sp.length)) + '</b> ' + esc(g.text) + '</li>';
          }).join('') + '</ul>'
        : 'No specials listed for ' + when);
    }).catch(function () {});

  Promise.all([json('/stanford-dining-menus/data/holidays.json'), json('/stanford-dining-menus/data/site.json')])
    .then(function (r) {
      var b = breakHalls(r[0], r[1], now);
      if (b) row('t-halls', '/stanford-dining-menus/', esc(breakLabel(b)));
    }).catch(function () {});

  json('/stanford-theatre/data/archive.json').then(function (a) {
    var b = filmBill(a, now);
    if (b) row('t-film', '/stanford-theatre/', esc(billLabel(b, now)) + ' <span class="at">at the Stanford Theatre</span>');
  }).catch(function () {});

  var store = null;
  try { store = root.localStorage; } catch (e) {}   // blocked storage throws on access
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  retry(function () { return json(noaaUrl(now)); }, TIDE_WAITS, sleep).then(function (r) {
    if (store && r && r.predictions) saveTide(store, r);
    return r;
  }, function (e) {
    var s = store && savedTide(store);
    if (!s) throw e;
    return s;
  }).then(function (r) {
    var t = nextTide(r, now);
    if (t) row('t-tide', '/tide-table/', esc(tideLabel(t)) + ' <span class="at">at ' + STATION.name + '</span>');
  }).catch(function () {});

  import('/daylight/sun-logic.js').then(function (m) {
    var s = sunNext(m.sunOn, now);
    if (s) row('t-sun', '/daylight/', esc(sunLabel(s)) + ' <span class="at">on campus</span>');
  }).catch(function () {});
})(this);
