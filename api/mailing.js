// One-time sender for the Spring 2027 + camp emails. Temporary: removed from the site once the mailing is out.
// Every request must be signed with a private key that is not in this repository. One email per address,
// ever, per campaign; anyone in email_optouts is skipped. Stops working on its own after EXPIRES.
const crypto = require('crypto');
const { q, migrate, connected } = require('./_db');

const PUB = crypto.createPublicKey({ key: Buffer.from('MCowBQYDK2VwAyEAlb8nyiKW6O3x/IeUxK2EfWJ6DOotaiLKyXsO/Eedv0A=', 'base64'), format: 'der', type: 'spki' });
const EXPIRES = 1798677136904;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const end = (code, o) => { res.statusCode = code; res.end(JSON.stringify(o)); };
  if (req.method !== 'POST' || Date.now() > EXPIRES) return end(404, {});
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  const payload = String((b && b.payload) || ''), sig = Buffer.from(String((b && b.sig) || ''), 'base64');
  let good = false;
  try { good = crypto.verify(null, Buffer.from(payload), PUB, sig); } catch (e) {}
  if (!good) return end(404, {});
  const m = JSON.parse(payload);
  if (Math.abs(Date.now() - m.at) > 120000) return end(400, { error: 'stale' });
  if (!connected() || !process.env.FREE_LESSON_HOOK) return end(503, { error: 'not set up' });
  try {
    await migrate();
    await q('create table if not exists email_optouts (email text primary key, at timestamptz not null default now())');
    await q("create table if not exists email_mailings (campaign text not null, email text not null, grp text, status text not null default 'claimed', at timestamptz not null default now(), primary key (campaign, email))");
    if (m.check) return end(200, { optouts: (await q('select email from email_optouts where email = any($1::text[])', ['{' + m.check.map((e) => '"' + e + '"').join(',') + '}'])).map((r) => r.email) });
    const to = String(m.to || '').trim().toLowerCase();
    if (!/^[^\s@<>",]+@[^\s@<>",]+\.[^\s@<>",]+$/.test(to)) return end(400, { error: 'bad address' });
    if ((await q('select 1 as x from email_optouts where email = $1', [to])).length) return end(200, { skipped: 'optout' });
    // claim the address first, so a retry can never send the same family a second copy
    const won = await q('insert into email_mailings (campaign, email, grp) values ($1, $2, $3) on conflict do nothing returning email', [m.campaign, to, m.group]);
    if (!won.length) return end(200, { skipped: 'already' });
    const r = await fetch(process.env.FREE_LESSON_HOOK, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
      body: JSON.stringify({ type: 'mail', to, subject: m.subject, html: m.html, key: process.env.FREE_LESSON_KEY || '' }) });
    const t = await r.text(), ok = /"ok"\s*:\s*true/.test(t);
    await q('update email_mailings set status = $3 where campaign = $1 and email = $2', [m.campaign, to, ok ? 'sent' : 'failed']);
    return end(ok ? 200 : 502, ok ? { ok: true } : { error: 'hook', detail: t.replace(/<[^>]*>/g, ' ').slice(0, 300) });
  } catch (e) { return end(500, { error: String((e && e.message) || e).slice(0, 200) }); }
};
