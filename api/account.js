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
  const kids = await q('select student, grade, club, lichess, tee, hoodie from family_kids where family_id = $1 order by id', [f.id]);
  const waivers = await q("select student, club, version, signature, to_char(signed_at at time zone 'America/New_York', 'Mon FMDD, YYYY') as signed from family_waivers where family_id = $1 order by signed_at desc", [f.id]);
  const orders = await q("select kind, amount_cents, summary, to_char(paid_at at time zone 'America/New_York', 'Mon FMDD, YYYY') as paid from family_orders where family_id = $1 order by paid_at desc limit 50", [f.id]);
  let sizes = {}; try { sizes = JSON.parse(f.sizes || '{}') || {}; } catch (e) {}
  const k0 = kids.find((k) => k.tee || k.hoodie); if (k0) { if (!sizes.tee && k0.tee) sizes.tee = k0.tee; if (!sizes.hoodie && k0.hoodie) sizes.hoodie = k0.hoodie; }
  return { family: { email: f.email, name: f.name, phone: f.phone }, kids, sizes, waiverVersion: WAIVER_VERSION,
    waivers: waivers.filter((w) => w.version === WAIVER_VERSION), orders };
}

// email info@ about every new paid checkout (sent once per Stripe session)
async function notifyOrder(s, md, email, phone) {
  const money = '$' + ((s.amount_total || 0) / 100).toFixed(2).replace('.00', '');
  const kind = String(md.kind || 'order');
  const who = md.parent || (s.customer_details && s.customer_details.name) || email;
  const rows = Object.entries(md).filter(([k]) => /^(student_|camper_|suite_)/.test(k)).sort().map(([, v]) => {
    const p = String(v).split(' | '); return '<li><b>' + esc(p[0]) + '</b> · ' + esc(p.slice(1).join(' · ')) + '</li>'; }).join('');
  const label = kind.indexOf('session') >= 0 ? (/Spring/.test(String(md.session || '')) ? 'Spring registration' : 'Winter registration') : kind.indexOf('camp') >= 0 ? 'Camp registration' : kind.indexOf('suites') >= 0 ? 'Suites order' : 'Shop order';
  const pi = typeof s.payment_intent === 'string' ? s.payment_intent : '';
  // open the coach portal on the club this registration is for (Baldwin Park lands on Fischer, where new kids start)
  const firstClub = (Object.entries(md).filter(([k]) => /^student_\d+$/.test(k)).sort().map(([, v]) => (String(v).split(' | ')[2] || '').split(' · ')[0])[0]) || '';
  const rosterClub = kind.indexOf('session') >= 0 ? (firstClub === 'Baldwin Park' ? 'Fischer' : firstClub || 'Winter Park') : '';
  const html = '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#111">'
    + '<h2 style="margin:0 0 6px">' + esc(label) + ' · ' + esc(money) + '</h2>'
    + '<p style="margin:0 0 12px"><b>' + esc(who) + '</b><br>' + esc(email) + (phone ? '<br>' + esc(phone) : '') + '</p>'
    + (rows ? '<ul style="padding-left:18px;margin:0 0 12px">' + rows + '</ul>' : '')
    + (md.order ? '<p style="margin:0 0 12px">' + esc(md.order) + '</p>' : '')
    + '<p style="margin:0 0 12px;color:#555;font-size:13px">' + esc([md.pricing, md.waiver ? 'waiver ' + md.waiver : '', md.host_family ? 'host family' : '', md.notes ? 'notes: ' + md.notes : ''].filter(Boolean).join(' · ')) + '</p>'
    + (rosterClub ? '<p style="margin:16px 0"><a href="https://www.backyardchessclub.com/coach#club=' + encodeURIComponent(rosterClub) + '" style="display:inline-block;padding:12px 22px;background:#FFC83D;color:#0A0806;border-radius:999px;font-weight:700;text-decoration:none">See the current roster →</a></p>' : '')
    + (pi ? '<p style="margin:0"><a href="https://dashboard.stripe.com/payments/' + esc(pi) + '">Open in Stripe</a></p>' : '') + '</div>';
  await mail(process.env.ORDER_EMAIL || 'info@backyardchessclub.com', label + ': ' + who + ' · ' + money, html);
}

const A = {};
A.status = async () => ({ enabled: true });

A.login = async (b, req) => {
  const email = clean(b.email, 120).toLowerCase();
  if (!emailOk(email)) throw bad('Please enter a valid email.');
  // one code per minute per email; a fresh code resets tries, so this also caps guessing
  const [prev] = await q("select 1 from family_codes where email = $1 and expires > now() + interval '14 minutes'", [email]);
  if (prev) throw bad('We just sent a code. Check your email, or wait a minute to get a new one.', 429);
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await q("insert into family_codes (email, code_hash, expires, tries) values ($1, $2, now() + interval '15 minutes', 0) on conflict (email) do update set code_hash = $2, expires = now() + interval '15 minutes', tries = 0", [email, sha(email + ':' + code)]);
  await require('./_stats').logEvent(req, { type: 'signin', path: '/account' });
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

const GRADES = ['K', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
const SIZES = ['Youth Small', 'Youth Medium', 'Youth Large', 'Youth XLarge', 'Adult Small', 'Adult Medium', 'Adult Large', 'Adult XLarge'];
const CLUBS = ['Winter Park · Monday', 'Audubon Park · Tuesday', 'Millenia · Wednesday', 'Baldwin Park · Thursday', 'Windermere · Thursday', 'Dr. Phillips · Sunday'];
A.save = async (b, req) => {
  const f = await sessionFamily(req); if (!f) throw bad('Not signed in', 401);
  if (Array.isArray(b.kids) && String(b.phone || '').replace(/\D/g, '').length < 10 && !f.phone) throw bad('Please add a phone number so coaches can reach you.');
  await q("update families set name = coalesce(nullif($2, ''), name), phone = coalesce(nullif($3, ''), phone) where id = $1", [f.id, clean(b.name, 80), clean(b.phone, 30)]);
  if (Array.isArray(b.kids)) {
    const kids = b.kids.slice(0, 8).map((k) => ({ student: clean(k.student, 80).replace(/\s+/g, ' '), grade: GRADES.includes(k.grade) ? k.grade : '', club: CLUBS.includes(k.club) ? k.club : '',
      tee: SIZES.includes(k.tee) ? k.tee : '', hoodie: SIZES.includes(k.hoodie) ? k.hoodie : '' })).filter((k) => k.student.length >= 3);
    const old = await q('select id, lower(student) as s, lichess from family_kids where family_id = $1', [f.id]);
    const keep = [];
    for (const k of kids) {
      const ex = old.find((o) => o.s === k.student.toLowerCase());
      if (ex) { keep.push(ex.id); await q('update family_kids set student = $2, grade = $3, club = $4, tee = $5, hoodie = $6, updated = now() where id = $1', [ex.id, k.student, k.grade, k.club, k.tee, k.hoodie]); }
      else { const [n] = await q('insert into family_kids (family_id, student, grade, club, tee, hoodie) values ($1, $2, $3, $4, $5, $6) returning id', [f.id, k.student, k.grade, k.club, k.tee, k.hoodie]); keep.push(n.id); }
    }
    for (const o of old) if (!keep.includes(o.id)) await q('delete from family_kids where id = $1', [o.id]);
  }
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
  const summary = Object.entries(md).filter(([k]) => /^(student_|camper_|suite_|order)/.test(k)).map(([, v]) => v).join(' ; ');
  const ins = await q('insert into family_orders (session_id, family_id, email, kind, amount_cents, summary) values ($1, $2, $3, $4, $5, $6) on conflict (session_id) do nothing returning session_id',
    [sid, fid, email, clean(md.kind, 40), s.amount_total || 0, clean(summary, 2000)]);
  if (ins[0]) { try { await notifyOrder(s, md, email, phone); } catch (e) { console.error('order email failed', e && e.message); } }
  if (ins[0]) await require('./_stats').logEvent(req, { type: 'purchase', path: '/thank-you', label: clean(md.kind, 40), amount_cents: s.amount_total || 0, vid: clean(b.vid, 40), sid: clean(b.sid, 40) });
  try { await require('./_roster').importSession(s); } catch (e) { console.error('roster import failed', e && e.message); }
  // club locations for the thank-you card (one per club registered for)
  const ADDR = { 'Winter Park': ['Tal', '1647 Barcelona Way, Winter Park, FL 32789'], 'Audubon Park': ['Capablanca', '1935 Lakeside Drive, Orlando, FL 32803'],
    'Baldwin Park': ['Baldwin Park', '4537 Anson Lane, Orlando, FL 32814'], 'Windermere': ['Kasparov', '9135 Balmoral Mews Square, Windermere, FL 34786'], 'Dr. Phillips': ['Karpov', '8059 Chilton Drive, Orlando, FL 32836'],
    'Millenia': ['Millenia', '5089 Dove Tree St, Orlando, FL'] };
  // Baldwin Park Thursday is two groups: use the roster to tell Fischer (4537) from Magnus (4555)
  ADDR.Fischer = ['Fischer', '4537 Anson Lane, Orlando, FL 32814']; ADDR.Magnus = ['Magnus', '4555 Anson Lane, Orlando, FL 32814'];
  let group = {};
  try { (await q('select r.n, p.club from registrations r join players p on p.id = r.player_id where r.session_id = $1', [sid])).forEach((r) => { group[r.n] = r.club; }); } catch (e) {}
  const clubs = [];
  Object.entries(md).filter(([k]) => /^student_\d+$/.test(k)).forEach(([k, v]) => {
    const cd = String(v).split(' | ')[2] || '', day = cd.split(' · ')[1] || '';
    let club = cd.split(' · ')[0];
    if (club === 'Baldwin Park') club = group[parseInt(k.slice(8), 10)] === 'Magnus' ? 'Magnus' : 'Fischer';
    const a = ADDR[club]; if (a && !clubs.some((c) => c.club === club)) clubs.push({ club, name: a[0], day, address: a[1] });
  });
  return { ok: true, clubs };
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
