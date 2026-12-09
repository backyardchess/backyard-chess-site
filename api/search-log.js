// Site search logging: forwards { q, t, u, hit } to the Apps Script hook (FREE_LESSON_HOOK),
// which appends a row to the "Searches" tab. No personal info is sent.
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
  if (!(await require('./_limit').allow(req, 'search', 60, 3600))) { res.statusCode = 204; return res.end(); }
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};
  const u = clean(b.u, 200);
  // only our own pages, phone, email or GroupMe count as results
  if (u && !/^(\/|tel:|mailto:|https:\/\/groupme\.com\/)/.test(u)) { res.statusCode = 204; return res.end(); }
  const d = { type: 'search', q: clean(b.q, 100), t: clean(b.t, 120), u, hit: !!b.hit && !!u };
  if (!d.q && !d.u) { res.statusCode = 204; return res.end(); }
  await require('./_stats').logEvent(req, { type: 'search', path: d.u, label: d.q, vid: clean(b.vid, 40), sid: clean(b.sid, 40) });
  const hook = process.env.FREE_LESSON_HOOK;
  if (hook) {
    try {
      await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ...d, key: process.env.FREE_LESSON_KEY || '' }), redirect: 'follow' });
    } catch (e) {}
  }
  res.statusCode = 204; res.end();
};
