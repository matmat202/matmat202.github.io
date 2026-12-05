/* Today's biggest earthquake, on the Shaken card.

   The daily shelf all say something about today; the "Everywhere" cards said nothing.
   Shaken's own summary element (#sMax in its app.js) reads `M<mag> · <place>` for the
   biggest quake in the chosen window, so this paints exactly that for the past day: it
   spoils nothing and shows what the site is in one glance.

   SAME CATALOGUE AS THE SITE, so the hub can only ever show the quake the link opens on.
   shaken fetches 2.5_month.geojson and filters client-side; this fetches 2.5_day.geojson,
   the same catalogue at the same M2.5+ threshold over the past 24 h. Checked rather than
   assumed (2026-12-05): both carried 54 events and the same biggest — M6.4 "Fiji region",
   us6000ufsm — at about a thirtieth of the bytes.

   THE FEED IS NOT ALL EARTHQUAKES, which is the trap this file exists to avoid. The
   251-event all_day feed on 2026-12-05 held one 'quarry blast' and one 'explosion', so a
   naive max over properties.mag can report a quarry blast as the day's biggest
   earthquake. It would not have bitten that day — both were small — so a one-day eyeball
   check would have passed it. The predicate below is shaken's own (quake-logic.js:87):
   `p.type !== 'earthquake' || typeof p.mag !== 'number'`. mag IS nullable in this feed.

   Fetched when the card nears the screen; any failure leaves the card exactly as it was.
   Plain script, like lamp.js: loads from a bare <script src> and from node's require. */
(function (root) {
  'use strict';

  var REPO = 'shaken';
  var FEED = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson';

  // shaken's own fmtMag (quake-logic.js), so the two pages never disagree on a rounding.
  function fmtMag(m) { return m.toFixed(1); }

  // The biggest earthquake in a parsed feed, or null. Ties go to the more recent, so the
  // answer does not depend on the order USGS happens to serve the features in.
  function biggest(feed) {
    var fs = feed && feed.features, best = null;
    if (!Array.isArray(fs)) return null;
    for (var i = 0; i < fs.length; i++) {
      var p = fs[i] && fs[i].properties;
      if (!p) continue;
      // shaken/site/quake-logic.js:87, to the character.
      if (p.type !== 'earthquake' || typeof p.mag !== 'number') continue;
      if (typeof p.place !== 'string' || !p.place) continue;
      if (!best || p.mag > best.mag || (p.mag === best.mag && p.time > best.time)) {
        best = { mag: p.mag, place: p.place, time: typeof p.time === 'number' ? p.time : 0 };
      }
    }
    return best;
  }

  // What the card shows for a feed, or null if the feed names no earthquake. A quiet day
  // is reported as nothing rather than as a stale or widened answer.
  function view(feed) {
    var b = biggest(feed);
    if (!b) return null;
    return {
      mag: b.mag, place: b.place,
      text: 'M' + fmtMag(b.mag) + ' · ' + b.place,
      label: 'Biggest earthquake in the past day: magnitude '
        + fmtMag(b.mag) + ', ' + b.place,
    };
  }

  function attach(doc, load) {
    var a = doc.querySelector('a.hit[href$="/' + REPO + '/"]');
    if (!a) return null;
    return load().then(function (feed) {
      var v = view(feed);
      if (!v) return null;
      var p = doc.createElement('p');
      p.className = 'today quake';
      p.setAttribute('aria-label', v.label);
      p.appendChild(doc.createTextNode('Today: ' + v.text));
      a.insertBefore(p, a.querySelector('.where'));
      return v;
    }).catch(function () { return null; });
  }

  var api = { REPO: REPO, FEED: FEED, fmtMag: fmtMag, biggest: biggest, view: view, attach: attach };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.Quake = api;
    var load = function () {
      return fetch(FEED).then(function (r) { if (!r.ok) throw r.status; return r.json(); });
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
