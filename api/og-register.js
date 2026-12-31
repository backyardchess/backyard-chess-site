// Link preview for /register: the Spring & camp image with live camp spots remaining.
// 40 camp spots (20 per week x June and July). Each paid camper-week takes one.
// Counts paid camp checkouts in Stripe, then serves the matching pre-drawn image from /assets/og/spots/.
// Cached at the edge for 10 minutes, so the preview stays current without calling Stripe on every share.
const TOTAL = 40;
const SINCE = Math.floor(Date.parse('2026-12-01T00:00:00Z') / 1000);

async function campWeeksTaken(key) {
  let taken = 0, after = '';
  for (let page = 0; page < 30; page++) {
    const u = 'https://api.stripe.com/v1/checkout/sessions?limit=100&status=complete&created[gte]=' + SINCE + (after ? '&starting_after=' + after : '');
    const r = await fetch(u, { headers: { Authorization: 'Bearer ' + key } });
    if (!r.ok) throw new Error('stripe ' + r.status);
    const j = await r.json();
    for (const s of j.data || []) {
      const md = s.metadata || {};
      if (s.payment_status !== 'paid' || String(md.kind || '').indexOf('camp') < 0) continue;
      for (const k of Object.keys(md)) {
        if (!/^camper_\d+$/.test(k)) continue;
        const weeks = String(md[k]).split('|')[2] || '';
        taken += weeks.split('+').filter((w) => w.trim()).length || 1;
      }
    }
    if (!j.has_more || !j.data || !j.data.length) break;
    after = j.data[j.data.length - 1].id;
  }
  return taken;
}

module.exports = async (req, res) => {
  let left = TOTAL;
  try {
    const key = process.env.STRIPE_SECRET_KEY;
    if (key) left = Math.max(0, TOTAL - (await campWeeksTaken(key)));
  } catch (e) { console.error('og-register count failed', e && e.message); }
  const host = (req.headers && (req.headers['x-forwarded-host'] || req.headers.host)) || 'www.backyardchessclub.com';
  try {
    const r = await fetch('https://' + host + '/assets/og/spots/register-' + left + '.jpg');
    if (!r.ok) throw new Error('image ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=600, s-maxage=600, stale-while-revalidate=3600');
    res.setHeader('X-Spots-Left', String(left));
    return res.end(buf);
  } catch (e) {
    res.statusCode = 302;
    res.setHeader('Location', '/assets/og/register.jpg?v=12');
    return res.end();
  }
};
