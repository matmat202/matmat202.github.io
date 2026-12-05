/* Today's pair, on the Same Until the Lamp card.

   It was the one daily card that said nothing about today. This paints the day's two
   squares twice — as they look in daylight (the same) and under a warm bulb (apart) —
   which is the site's own headline, so it spoils nothing and shows what the site is in
   one glance.

   The pick is NOT recomputed here. The site's card.py writes day/NNN.json (~150 bytes,
   NNN = metamer.js's own 0-based local day of the year) beside each share card, and this
   reads that file, so the hub can only ever show the pair the link opens on. Fetched when
   the card nears the screen; a failure leaves the card exactly as it was.

   Plain script, like kin.js: loads from a bare <script src> and from node's require. */
(function (root) {
  'use strict';

  var REPO = 'same-until-the-lamp';
  var HEX = /^#[0-9a-f]{6}$/i;

  // metamer.js dayIndex(), verbatim: 0-based day of the year in local time.
  function dayIndex(d) {
    return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(d.getFullYear(), 0, 1)) / 864e5);
  }
  function file(d) { return 'day/' + String(dayIndex(d)).padStart(3, '0') + '.json'; }

  // What the card shows for one day's record, or null if the record is not a pair.
  function view(day) {
    var pair = function (p) { return Array.isArray(p) && p.length === 2 && HEX.test(p[0]) && HEX.test(p[1]); };
    if (!day || !pair(day.daylight) || !pair(day.bulb) || !(day.split > 0) || !(day.match >= 0)) return null;
    return {
      daylight: day.daylight, bulb: day.bulb,
      // rounded as the site's own distance line rounds them (metamer.js)
      label: "Today's pair: " + day.match.toFixed(1) + ' apart in daylight, ' + Math.round(day.split) + ' under a warm bulb',
    };
  }

  function swatches(doc, colours) {
    var s = doc.createElement('span');
    s.className = 'lamp-pair';
    for (var i = 0; i < 2; i++) {
      var q = doc.createElement('i');
      q.style.background = colours[i];
      s.appendChild(q);
    }
    return s;
  }

  function group(doc, colours, words) {
    var g = doc.createElement('span');
    g.className = 'lamp-light';
    g.appendChild(swatches(doc, colours));
    g.appendChild(doc.createTextNode(words));
    return g;
  }

  function attach(doc, load) {
    var a = doc.querySelector('a.hit[href$="/' + REPO + '/"]');
    if (!a) return null;
    return load().then(function (day) {
      var v = view(day);
      if (!v) return null;
      var p = doc.createElement('p');
      p.className = 'today lamp';
      p.setAttribute('aria-label', v.label);
      p.appendChild(doc.createTextNode('Today: '));
      // each light's squares stay on one line with their words, so a narrow card breaks between the lights
      p.appendChild(group(doc, v.daylight, ' in daylight,'));
      p.appendChild(doc.createTextNode(' '));
      p.appendChild(group(doc, v.bulb, ' under a bulb'));
      a.insertBefore(p, a.querySelector('.where'));
      return v;
    }).catch(function () { return null; });
  }

  var api = { REPO: REPO, dayIndex: dayIndex, file: file, view: view, attach: attach };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.Lamp = api;
    var load = function () {
      return fetch('/' + REPO + '/' + file(new Date())).then(function (r) { if (!r.ok) throw r.status; return r.json(); });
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
