/* Today's species, on the Kin of the Day card.

   Seven of the nine daily cards say something about today (dailies.js: played or not);
   Kin of the Day keeps no play state, so its card said nothing and read the same every
   day. This puts today's species on it — "Today: the chimpanzee, 6.5 million years
   back" — which is the site's own headline, so it spoils nothing.

   The pick is NOT recomputed here. The card imports the site's own kin-logic.js and
   pool.json and asks them, so a new pool or a changed shuffle on kin-of-the-day can
   never leave the hub naming a different species from the one the link opens on. Both
   come from the same origin; ~18 KB gzipped, fetched only when the card nears the
   screen, and a failure leaves the card exactly as it was before this file existed.

   Plain script, like dailies.js: loads from a bare <script src> and from node's require. */
(function (root) {
  'use strict';

  var REPO = 'kin-of-the-day';

  // The line for `key` (kin's own local-date key), from the site's logic module L.
  function line(L, pool, key) {
    var sp = pool && pool.species;
    if (!sp || !sp.length) return null;
    var s = sp[L.pickIndex(sp.length, key)];
    if (!s || !s.common || !(s.age > 0)) return null;
    return 'Today: the ' + s.common + ', ' + L.fmtAge(s.age) + ' back';
  }

  function attach(doc, load) {
    var a = doc.querySelector('a.hit[href$="/' + REPO + '/"]');
    if (!a) return null;
    return load().then(function (got) {
      var text = line(got[0], got[1], got[0].dayKey(new Date()));
      if (!text) return null;
      var p = doc.createElement('p');
      p.className = 'today';
      p.textContent = text;
      a.insertBefore(p, a.querySelector('.where'));
      return text;
    }).catch(function () { return null; });
  }

  var api = { REPO: REPO, line: line, attach: attach };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.Kin = api;
    var base = '/' + REPO + '/';
    var load = function () {
      return Promise.all([
        import(base + 'kin-logic.js'),
        fetch(base + 'data/pool.json').then(function (r) { if (!r.ok) throw r.status; return r.json(); }),
      ]);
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
