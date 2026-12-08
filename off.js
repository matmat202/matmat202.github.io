/* Who's off today, on the Who's Off card.

   The site's own heading (drawDay in whos-off/site/app.js) answers "is anyone off today?"
   with the count of countries that have a NATIONWIDE public holiday on the visitor's own
   date. This paints the same answer on the card, naming the countries when there are few
   enough to name: "Today: Independence Day in Åland Islands and Finland".

   SAME DATA, SAME DAY, SAME RULE AS THE SITE. It reads whos-off's own data/holidays.json
   (same origin, so no CORS question; 55 KB gzipped, fetched only when the card nears the
   screen), takes "today" from the visitor's clock exactly as the site's localToday does,
   and counts a country as off only for a row with no subdivision list — a regional-only
   day (a German Land, a Swiss canton) is not "off in Germany", which is the trap. Two
   national rows on one date are one country. The test checks all of that against the
   site's real on() over every date in the real file, so the card cannot disagree with
   the page it opens.

   A date outside the data's years gives no line, rather than a wrong "nobody is off".
   Plain script, like lamp.js: loads from a bare <script src> and from node's require. */
(function (root) {
  'use strict';

  var REPO = 'whos-off';
  var FILE = '/whos-off/data/holidays.json';
  var MAX_NAMED = 3;      // past three countries a count reads better than a list
  var MAX_HOLIDAY = 40;   // a holiday name longer than this is left out of the line

  // whos-off's localToday, to the character: the visitor's own calendar date.
  function localToday(d) {
    var p = function (x) { return String(x).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function countryName(data, cc) { return data.countries[cc] ? data.countries[cc][0] : cc; }

  // The countries off nationwide on date s, sorted as the site sorts them: [{cc, name}].
  function national(data, s) {
    var seen = {}, out = [];
    var ccs = Object.keys(data.h);
    for (var i = 0; i < ccs.length; i++) {
      var rows = data.h[ccs[i]];
      for (var j = 0; j < rows.length; j++) {
        var r = rows[j];
        if (r[0] !== s || r[2]) continue;
        if (seen[ccs[i]]) seen[ccs[i]].name += ' · ' + r[1];
        else { seen[ccs[i]] = { cc: ccs[i], name: r[1] }; out.push(seen[ccs[i]]); }
      }
    }
    return out.sort(function (a, b) {
      return countryName(data, a.cc).localeCompare(countryName(data, b.cc), 'en');
    });
  }

  function list(names) {
    if (names.length < 2) return names.join('');
    return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }

  // The holiday name more than half of nat share, exactly as written, as {name, k}; else
  // null. A strict majority, so there is never a tie to break, and a day of unrelated
  // holidays (7 Dec 2026: four countries, four names) keeps the generic line.
  function shared(nat) {
    var count = {}, best = null;
    for (var i = 0; i < nat.length; i++) {
      var k = count[nat[i].name] = (count[nat[i].name] || 0) + 1;
      if (!best || k > best.k) best = { name: nat[i].name, k: k };
    }
    return best && best.k >= 2 && best.k * 2 > nat.length ? best : null;
  }

  // What the card shows on date s, or null when the data cannot answer for that date.
  function view(data, s) {
    if (!data || !data.h || !data.countries || !Array.isArray(data.years)) return null;
    var y = +String(s).slice(0, 4);
    if (data.years.indexOf(y) < 0) return null;
    var nat = national(data, s), n = nat.length;
    var names = nat.map(function (x) { return countryName(data, x.cc); });
    var text, label;
    if (!n) {
      text = 'no nationwide public holiday anywhere';
      label = 'Today, no country has a nationwide public holiday';
    } else if (n <= MAX_NAMED) {
      var one = nat.every(function (x) { return x.name === nat[0].name; }) && nat[0].name.length <= MAX_HOLIDAY;
      text = (one ? nat[0].name : 'a public holiday') + ' in ' + list(names);
      label = 'Today: ' + text;
    } else {
      var top = shared(nat);
      if (top && top.name.length <= MAX_HOLIDAY) {
        // Most of the countries off share one holiday: say which. Three alphabetical names
        // out of 215 tell a reader nothing about New Year's Day; the name does. The rest are
        // not called "other holidays": on 1 May many are the same day as "Labour Day".
        text = top.name + ' in ' + top.k + ' countries' + (top.k < n ? ', and a public holiday in ' + (n - top.k) + ' more' : '');
      } else {
        text = 'a public holiday in ' + n + ' countries, ' + names.slice(0, MAX_NAMED).join(', ')
          + ' and ' + (n - MAX_NAMED) + ' more';
      }
      label = 'Today: ' + text;
    }
    return { date: s, n: n, ccs: nat.map(function (x) { return x.cc; }), text: text, label: label };
  }

  function attach(doc, load, now) {
    var a = doc.querySelector('a.hit[href$="/' + REPO + '/"]');
    if (!a) return null;
    return load().then(function (data) {
      var v = view(data, localToday(now ? now() : new Date()));
      if (!v) return null;
      var p = doc.createElement('p');
      p.className = 'today off';
      p.setAttribute('aria-label', v.label);
      p.appendChild(doc.createTextNode('Today: ' + v.text));
      a.insertBefore(p, a.querySelector('.where'));
      return v;
    }).catch(function () { return null; });
  }

  var api = { REPO: REPO, FILE: FILE, localToday: localToday, national: national, shared: shared, view: view, attach: attach };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.Off = api;
    var load = function () {
      return fetch(FILE).then(function (r) { if (!r.ok) throw r.status; return r.json(); });
    };
    var run = function () {
      var a = root.document.querySelector('a.hit[href$="/' + REPO + '/"]');
      if (!a) return;
      if (!('IntersectionObserver' in root)) { attach(root.document, load); return; }
      var io = new IntersectionObserver(function (es) {
        if (!es.some(function (e) { return e.isIntersecting; })) return;
        io.disconnect();
        attach(root.document, load);
      }, { rootMargin: '600px 0px' });
      io.observe(a);
    };
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', run);
    else run();
  }
})(typeof window !== 'undefined' ? window : this);
