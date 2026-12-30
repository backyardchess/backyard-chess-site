// Free lesson requests: forwarded to a Google Apps Script web app (FREE_LESSON_HOOK env var)
// that adds a row to the "BYC Free Lesson Requests" sheet and emails info@backyardchessclub.com.

const clean = (v, max = 300) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'POST') { res.statusCode = 405; return res.end('{}'); }
  if (!(await require('./_limit').allow(req, 'lead', 6, 3600))) return require('./_limit').tooMany(res, true);
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};
  const d = {
    parent: clean(b.parent, 80), phone: clean(b.phone, 40), email: clean(b.email, 120), grade: clean(b.grade, 60),
    school: clean(b.school, 300), children: Math.min(Math.max(parseInt(b.children, 10) || 1, 1), 4), clubs: (Array.isArray(b.clubs) ? b.clubs : []).map((c) => clean(c, 60)).slice(0, 12).join(', '),
    experience: clean(b.experience, 200), hosting: clean(b.hosting, 60),
    notes: clean(b.notes, 1000), page: clean(b.page, 200), at: new Date().toISOString(), sms_consent: 'v1 free lesson form',
  };
  // chess experience also leads the notes, so it shows in the info@ email and the sheet without changing the Apps Script
  if (d.hosting) d.notes = `Hosting a weekly club: ${d.hosting}` + (d.notes ? ` | ${d.notes}` : '');
  if (d.experience) d.notes = `Chess experience: ${d.experience}` + (d.notes ? ` | ${d.notes}` : '');
  if (!d.parent || !d.phone || !d.email || !d.grade || !d.experience || !d.clubs || !d.hosting) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'Please fill in every field except school.' })); }
  const hook = process.env.FREE_LESSON_HOOK;
  if (!hook) { res.statusCode = 503; return res.end(JSON.stringify({ error: 'not configured' })); }
  try {
    const r = await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...d, key: process.env.FREE_LESSON_KEY || '' }), redirect: 'follow' });
    const t = await r.text();
    if (!r.ok || !/"ok"\s*:\s*true/.test(t)) throw new Error('hook ' + r.status);
    await require('./_stats').logEvent(req, { type: 'lead', path: d.page, label: d.clubs, vid: clean(b.vid, 40), sid: clean(b.sid, 40) });
    res.end(JSON.stringify({ ok: true }));
  } catch (e) {
    res.statusCode = 502; res.end(JSON.stringify({ error: 'Could not send. Please call or text (407) 223-4466.' }));
  }
};
