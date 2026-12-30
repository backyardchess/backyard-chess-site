// Shared Winter session pricing. One source for the registration page and api/checkout.js so the page total matches Stripe.
// A child's price is split into parts. Only the LESSONS part can be discounted (missed classes, host family, sibling %).
// Suites, the late fee and any bundled item (hoodies, merch, supplies) are always charged at full price.
(function (factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else window.BYCPricing = factory();
})(function () {
  var SUITE = 110; // Nationals Suite and States Suite, each
  var WINTER = { price: 500, price_early: 450, per_missed: 55 }; // the page uses this; checkout uses api/_catalog.json (same numbers, written by export.py)

  // sibling discount on lessons: 1st child 0%, 2nd 5%, 3rd and up 15%. Host link: none.
  function sibPct(index, host) { return (host || index < 1) ? 0 : (index === 1 ? 5 : 15); }

  // o: { cfg: { price, price_early, per_missed }, early, host, index, classes, off, missed, skipN, skipS, items: [{ name, cents }] }
  function winterChild(o) {
    var cfg = o.cfg, per = cfg.per_missed;
    var lateFee = (o.early || o.host) ? 0 : cfg.price - cfg.price_early; // $50 after early bird; waived on the host link
    var nationals = o.skipN ? 0 : SUITE, states = o.skipS ? 0 : SUITE;
    var lessonsFull = cfg.price_early - 2 * SUITE; // lesson part of the session, before deductions
    var offAmt = o.off * per, missedAmt = o.missed * per;
    var attended = Math.max(0, o.classes - o.off - o.missed);
    var hostOff = (o.host && o.index === 0) ? attended * per / 2 : 0; // host family: 50% off each attended lesson, first child
    var lessons = Math.max(0, lessonsFull - offAmt - missedAmt - hostOff);
    var pct = sibPct(o.index, o.host);
    var lessonCents = Math.round(lessons * 100);
    var sibCents = Math.round(lessonCents * pct / 100);
    var itemsCents = (o.items || []).reduce(function (s, it) { return s + Math.round(Number(it.cents) || 0); }, 0);
    var totalCents = lessonCents - sibCents + (nationals + states + lateFee) * 100 + itemsCents;
    return { lessonsFull: lessonsFull, lessons: lessons, offAmt: offAmt, missedAmt: missedAmt, hostOff: hostOff, attended: attended,
      nationals: nationals, states: states, lateFee: lateFee, sibPct: pct, sibCents: sibCents, itemsCents: itemsCents, totalCents: totalCents };
  }

  // Spring 2027: no Suites, so the whole early bird price is lessons. Flat for every club day, including Monday's 7 classes.
  var SPRING = { price: 500, price_early: 450, per_missed: 55 }; // the page uses this; checkout uses api/_catalog.json (same numbers)
  function springChild(o) {
    var cfg = o.cfg, per = cfg.per_missed;
    var lateFee = (o.early || o.host) ? 0 : cfg.price - cfg.price_early;
    var missedAmt = o.missed * per, attended = Math.max(0, o.classes - o.missed);
    var hostOff = (o.host && o.index === 0) ? attended * per / 2 : 0;
    var lessons = Math.max(0, cfg.price_early - missedAmt - hostOff);
    var pct = sibPct(o.index, o.host), lessonCents = Math.round(lessons * 100), sibCents = Math.round(lessonCents * pct / 100);
    return { lessons: lessons, missedAmt: missedAmt, hostOff: hostOff, attended: attended, lateFee: lateFee, sibPct: pct, sibCents: sibCents, totalCents: lessonCents - sibCents + lateFee * 100 };
  }

  return { SUITE: SUITE, WINTER: WINTER, SPRING: SPRING, sibPct: sibPct, winterChild: winterChild, springChild: springChild };
});
