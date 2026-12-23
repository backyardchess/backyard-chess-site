// Prize sign-up for free online Lichess events (/open). Saves one row per player per event.
const { q, migrate } = require('./_db');
const clean = (v, max = 120) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const send = (code, o) => { res.statusCode = code; res.end(JSON.stringify(o)); };
  if (req.method !== 'POST') return send(405, {});
  if (!(await require('./_limit').allow(req, 'open', 8, 3600))) return require('./_limit').tooMany(res, true);
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};
  const d = { event: clean(b.event, 60) || 'New Year Kids Arena 2027', kid: true, first: clean(b.first, 40), last: clean(b.last, 40),
    lichess: clean(b.lichess, 30).replace(/^@/, ''), city: clean(b.city, 60), grade: clean(b.grade, 10), parent: clean(b.parent, 80), email: clean(b.email, 120).toLowerCase() };
  if (!d.first || !d.last || !/^[A-Za-z0-9_-]{2,30}$/.test(d.lichess)) return send(400, { error: 'Please check the player name and Lichess username.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return send(400, { error: 'Please enter a valid email.' });
  if (d.kid && (!d.parent || !d.grade)) return send(400, { error: 'Please add the grade and parent name.' });
  try {
    await migrate();
    await q(`insert into open_players (event, kid, first, last, lichess, city, grade, parent, email) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      on conflict (event, lower(lichess)) do update set kid = excluded.kid, first = excluded.first, last = excluded.last, city = excluded.city, grade = excluded.grade, parent = excluded.parent, email = excluded.email`,
      [d.event, d.kid, d.first, d.last, d.lichess, d.city, d.kid ? d.grade : '', d.kid ? d.parent : '', d.email]);
    try { await require('./_stats').logEvent(req, { type: 'lead', path: '/open', label: d.event }); } catch (e) {}
    send(200, { ok: true });
  } catch (e) {
    console.error('open signup failed', e && e.message);
    send(500, { error: 'Could not save. Please call or text (407) 223-4466.' });
  }
};
