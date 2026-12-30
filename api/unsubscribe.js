// Marketing email opt-outs. A parent enters one email address and is done: no login, no fee, no other details.
// Saved to the database, and a notice goes to info@ so the address is left out of every later mailing.
const { q, migrate, connected } = require('./_db');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const end = (code, o) => { res.statusCode = code; res.end(JSON.stringify(o)); };
  if (req.method !== 'POST') return end(405, {});
  if (!(await require('./_limit').allow(req, 'unsub', 20, 3600))) return require('./_limit').tooMany(res, true);
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  const email = String((b && b.email) || '').trim().toLowerCase().slice(0, 160);
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email)) return end(400, { error: 'Please enter a valid email address.' });

  let saved = false, sent = false;
  if (connected()) {
    try {
      await migrate();
      await q("create table if not exists email_optouts (email text primary key, at timestamptz not null default now())");
      await q('insert into email_optouts (email) values ($1) on conflict (email) do nothing', [email]);
      saved = true;
    } catch (e) { console.error('unsubscribe save failed', e && e.message); }
  }
  const hook = process.env.FREE_LESSON_HOOK;
  if (hook) {
    try {
      const r = await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
        body: JSON.stringify({ type: 'mail', to: process.env.ORDER_EMAIL || 'info@backyardchessclub.com', subject: 'Email unsubscribe: ' + email,
          html: '<p><b>' + esc(email) + '</b> asked to stop getting marketing emails. Leave this address out of every future mailing.</p>', key: process.env.FREE_LESSON_KEY || '' }) });
      sent = /"ok"\s*:\s*true/.test(await r.text());
    } catch (e) { console.error('unsubscribe notice failed', e && e.message); }
  }
  // never tell a parent it worked unless the request was recorded somewhere
  if (!saved && !sent) return end(502, { error: 'That did not go through. Please email info@backyardchessclub.com and we will take you off the list.' });
  return end(200, { ok: true });
};
