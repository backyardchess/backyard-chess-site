// Parent accounts. POST { action, ...data }. Email + 6-digit code sign-in (no passwords). Cookie "byc_family".
// Actions: status, login {email}, verify {email, code}, me, save {name, phone}, logout, confirm {session_id}
const crypto = require('crypto');
const { q, migrate, sha, token, connected } = require('./_db');
const { clean, cookie, sessionFamily } = require('./_family');
const { WAIVER_VERSION } = require('./_waiver.js');

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const enabled = () => connected() && !!process.env.FREE_LESSON_HOOK;

async function mail(to, subject, html) {
  const r = await fetch(process.env.FREE_LESSON_HOOK, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
    body: JSON.stringify({ type: 'mail', to, subject, html, key: process.env.FREE_LESSON_KEY || '' }) });
  const t = await r.text();
  if (!/"ok"\s*:\s*true/.test(t)) throw bad('We could not send the email right now. Please continue without signing in.', 502);
}

async function profile(f) {
  const kids = await q('select student, grade, club, lichess from family_kids where family_id = $1 order by id', [f.id]);
  const waivers = await q("select student, club, version, signature, to_char(signed_at at time zone 'America/New_York', 'Mon FMDD, YYYY') as signed from family_waivers where family_id = $1 order by signed_at desc", [f.id]);
  const orders = await q("select kind, amount_cents, summary, to_char(paid_at at time zone 'America/New_York', 'Mon FMDD, YYYY') as paid from family_orders where family_id = $1 order by paid_at desc limit 50", [f.id]);
  let sizes = {}; try { sizes = JSON.parse(f.sizes || '{}') || {}; } catch (e) {}
  return { family: { email: f.email, name: f.name, phone: f.phone }, kids, sizes, waiverVersion: WAIVER_VERSION,
    waivers: waivers.filter((w) => w.version === WAIVER_VERSION), orders };
}

const A = {};
A.status = async () => ({ enabled: true });

A.login = async (b) => {
  const email = clean(b.email, 120).toLowerCase();
  if (!emailOk(email)) throw bad('Please enter a valid email.');
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await q("insert into family_codes (email, code_hash, expires, tries) values ($1, $2, now() + interval '15 minutes', 0) on conflict (email) do update set code_hash = $2, expires = now() + interval '15 minutes', tries = 0", [email, sha(email + ':' + code)]);
  await mail(email, 'Your Backyard Chess sign-in code: ' + code,
    `<p>Your Backyard Chess sign-in code is</p><p style="font-size:32px;font-weight:800;letter-spacing:6px;margin:8px 0">${esc(code)}</p><p style="color:#666;font-size:13px">It expires in 15 minutes. If you didn't ask for it, you can ignore this email.</p>`);
  return { ok: true };
};

A.verify = async (b, req, res) => {
  const email = clean(b.email, 120).toLowerCase(); const code = clean(b.code, 10).replace(/\D/g, '');
  const [c] = await q('select * from family_codes where email = $1', [email]);
  if (!c || new Date(c.expires) < new Date()) throw bad('That code expired. Request a new one.', 401);
  if (c.tries >= 5) throw bad('Too many tries. Request a new code.', 429);
  if (c.code_hash !== sha(email + ':' + code)) { await q('update family_codes set tries = tries + 1 where email = $1', [email]); throw bad('That code is not right. Check your email and try again.', 401); }
  await q('delete from family_codes where email = $1', [email]);
  let [f] = await q('select * from families where email = $1', [email]);
  if (!f) [f] = await q('insert into families (email) values ($1) returning *', [email]);
  // link earlier orders paid with this email
  await q('update family_orders set family_id = $1 where family_id is null and lower(email) = $2', [f.id, email]);
  const s = token();
  await q("insert into family_sessions (token_hash, family_id, expires) values ($1, $2, now() + interval '365 days')", [sha(s), f.id]);
  await q('update families set last_seen = now() where id = $1', [f.id]);
  res.setHeader('Set-Cookie', `byc_family=${s}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${365 * 86400}`);
  return profile(f);
};

A.logout = async (b, req, res) => {
  const t = cookie(req, 'byc_family'); if (t) await q('delete from family_sessions where token_hash = $1', [sha(t)]);
  res.setHeader('Set-Cookie', 'byc_family=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  return { ok: true };
};

A.me = async (b, req) => { const f = await sessionFamily(req); if (!f) throw bad('Not signed in', 401); return profile(f); };

A.save = async (b, req) => {
  const f = await sessionFamily(req); if (!f) throw bad('Not signed in', 401);
  await q("update families set name = coalesce(nullif($2, ''), name), phone = coalesce(nullif($3, ''), phone) where id = $1", [f.id, clean(b.name, 80), clean(b.phone, 30)]);
  const [f2] = await q('select * from families where id = $1', [f.id]);
  return profile(f2);
};

// Record a paid Stripe checkout (called from the thank-you page). Verified with Stripe, idempotent.
A.confirm = async (b, req) => {
  const sid = clean(b.session_id, 200); const key = process.env.STRIPE_SECRET_KEY;
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(sid) || !key) return { ok: false };
  const r = await fetch('https://api.stripe.com/v1/checkout/sessions/' + sid, { headers: { Authorization: 'Bearer ' + key } });
  const s = await r.json().catch(() => ({}));
  if (!r.ok || s.payment_status !== 'paid') return { ok: false };
  const md = s.metadata || {};
  const email = clean((s.customer_details && s.customer_details.email) || s.customer_email || '', 120).toLowerCase();
  let fid = parseInt(md.family, 10) || null;
  if (!fid && email) { const [f] = await q('select id from families where email = $1', [email]); if (f) fid = f.id; }
  const phone = clean(s.customer_details && s.customer_details.phone, 30);
  if (fid && phone) await q("update families set phone = $2 where id = $1 and phone = ''", [fid, phone]);
  if (fid && md.parent) await q("update families set name = $2 where id = $1 and name = ''", [fid, clean(md.parent, 80)]);
  const summary = Object.entries(md).filter(([k]) => /^(student_|camper_|order)/.test(k)).map(([, v]) => v).join(' ; ');
  await q('insert into family_orders (session_id, family_id, email, kind, amount_cents, summary) values ($1, $2, $3, $4, $5, $6) on conflict (session_id) do nothing',
    [sid, fid, email, clean(md.kind, 40), s.amount_total || 0, clean(summary, 2000)]);
  return { ok: true };
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('X-Robots-Tag', 'noindex');
  const send = (status, obj) => { res.statusCode = status; res.end(JSON.stringify(obj)); };
  if (req.method !== 'POST') return send(405, { error: 'POST only' });
  const origin = req.headers.origin || '';
  if (origin && !/^https:\/\/(www\.)?backyardchessclub\.com$|^https:\/\/backyard-chess-site[\w-]*\.vercel\.app$|^http:\/\/localhost(:\d+)?$/.test(origin)) return send(403, { error: 'Forbidden' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};
  const action = String(b.action || '');
  if (!enabled()) return send(200, action === 'status' ? { enabled: false } : { error: 'Accounts are not set up yet', disabled: true });
  try {
    await migrate();
    if (!A[action]) return send(400, { error: 'Unknown action' });
    send(200, await A[action](b, req, res));
  } catch (e) {
    send(e.status || 500, { error: e.status ? e.message : 'Something went wrong. Please try again.' });
    if (!e.status) console.error(e);
  }
};
module.exports._A = A;
