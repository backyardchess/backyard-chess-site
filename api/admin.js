// Owner-only command centre API for /admin. POST { action }.
// Sign-in reuses the coaches portal session (cookie "byc_coach"), but only Coach Kiani's own email gets in.
// Family names and emails are read live from Stripe and the database at request time. None are stored in this repo.
const { q, migrate, sha, token } = require('./_db');

const SITE = 'https://www.backyardchessclub.com';
const OWNER = 'kwalker@backyardchessclub.com';
const TZ = 'America/New_York';
const GOAL = 700;
const GROUP_SIZE = 12; // kids a club group comfortably holds
const LEDGER_TTL_MS = 10 * 60 * 1000;
const LAPSED_DAYS = 150; // no payment for ~5 months = a family we have probably lost

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const clean = (v, max = 200) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DAY = 86400000;

function cookie(req, name) {
  const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : '';
}
async function owner(req) {
  const t = cookie(req, 'byc_coach'); if (!t) return null;
  const [c] = await q('select c.* from sessions s join coaches c on c.id = s.coach_id where s.token_hash = $1 and s.expires > now() and c.active', [sha(t)]);
  return c && String(c.email || '').toLowerCase() === OWNER ? c : null;
}
async function mail(to, subject, html) {
  const hook = process.env.FREE_LESSON_HOOK;
  if (!hook) throw bad('Email is not set up yet', 503);
  const r = await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
    body: JSON.stringify({ type: 'mail', to, subject, html, key: process.env.FREE_LESSON_KEY || '' }) });
  if (!/"ok"\s*:\s*true/.test(await r.text())) throw bad('Could not send the sign-in email. Try again in a minute.', 502);
}

// ---------- sign-in (owner only; same answer for any other email) ----------
async function login(b) {
  const email = clean(b.email, 120).toLowerCase();
  if (email !== OWNER) return { ok: true };
  let [c] = await q('select * from coaches where lower(email) = $1', [email]);
  if (!c) [c] = await q("insert into coaches (email, name, role) values ($1, 'Coach Kiani', 'admin') returning *", [email]);
  if (!c.active) return { ok: true };
  const t = token();
  await q("insert into logins (token_hash, coach_id, expires) values ($1, $2, now() + interval '20 minutes')", [sha(t), c.id]);
  const link = SITE + '/kiani/centre#t=' + t;
  await mail(email, 'Your BYC command centre sign-in link',
    `<p>Hi Coach Kiani,</p><p><a href="${esc(link)}" style="display:inline-block;padding:12px 22px;background:#FFC83D;color:#0A0806;border-radius:999px;font-weight:700;text-decoration:none">Open the command centre</a></p><p style="color:#666;font-size:13px">This link works once and expires in 20 minutes.</p>`);
  return { ok: true };
}
async function verify(b, res) {
  const t = clean(b.t, 100); if (!t) throw bad('Missing link');
  const [l] = await q('update logins set used = true where token_hash = $1 and not used and expires > now() returning coach_id', [sha(t)]);
  if (!l) throw bad('That sign-in link expired or was already used. Request a new one.', 401);
  const [c] = await q('select * from coaches where id = $1', [l.coach_id]);
  if (!c || String(c.email || '').toLowerCase() !== OWNER) throw bad('This page is only for Coach Kiani.', 403);
  const s = token();
  await q("insert into sessions (token_hash, coach_id, expires) values ($1, $2, now() + interval '60 days')", [sha(s), c.id]);
  res.setHeader('Set-Cookie', `byc_coach=${s}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 86400}`);
  return { ok: true };
}

// ---------- Stripe ledger: every successful payment, grouped into families by email ----------
async function stripeCharges() {
  const key = process.env.STRIPE_SECRET_KEY; if (!key) return null;
  const out = []; let after = '';
  for (let page = 0; page < 60; page++) {
    const u = 'https://api.stripe.com/v1/charges?limit=100' + (after ? '&starting_after=' + after : '');
    const r = await fetch(u, { headers: { Authorization: 'Bearer ' + key } });
    const j = await r.json();
    if (!r.ok) throw new Error('stripe ' + r.status + ' ' + ((j.error || {}).message || ''));
    for (const c of j.data || []) {
      if (c.status !== 'succeeded' || !c.paid) continue;
      const net = (c.amount || 0) - (c.amount_refunded || 0); if (net <= 0) continue;
      const bd = c.billing_details || {};
      const email = String(bd.email || c.receipt_email || (String(c.description || '').match(/Charge for (\S+@\S+)/) || [])[1] || '').toLowerCase();
      out.push({ t: c.created * 1000, cents: net, email, name: clean(bd.name || '', 80), phone: clean(bd.phone || '', 30), kind: clean((c.metadata || {}).kind || '', 30) });
    }
    if (!j.has_more || !j.data.length) break;
    after = j.data[j.data.length - 1].id;
  }
  return out;
}

function titleName(n) { return String(n || '').toLowerCase().replace(/\b[a-z]/g, (m) => m.toUpperCase()).replace(/\s+/g, ' ').trim(); }

function buildLedger(charges, now) {
  const fam = {};
  for (const c of charges) {
    const id = c.email || ('name:' + c.name.toLowerCase());
    if (!c.email && !c.name) continue;
    const f = fam[id] || (fam[id] = { email: c.email, name: '', phone: '', cents: 0, n: 0, first: c.t, last: c.t, years: {} });
    f.cents += c.cents; f.n += 1;
    if (c.t < f.first) f.first = c.t;
    if (c.t >= f.last) { f.last = c.t; if (c.name) f.name = titleName(c.name); if (c.phone) f.phone = c.phone; }
    if (!f.name && c.name) f.name = titleName(c.name);
    const y = new Date(c.t).getUTCFullYear(); f.years[y] = (f.years[y] || 0) + c.cents;
  }
  const list = Object.values(fam).map((f) => ({ ...f, days_since: Math.floor((now - f.last) / DAY) }));
  // revenue by month (last 24 months, New York time)
  const months = {};
  for (const c of charges) {
    const k = new Date(c.t).toLocaleString('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit' }).slice(0, 7);
    months[k] = (months[k] || 0) + c.cents;
  }
  return { built: now, families: list, months, count: charges.length };
}

async function ledger(force) {
  const now = Date.now();
  if (!force) {
    const [r] = await q("select v from settings where k = 'admin_ledger'");
    if (r) { try { const L = JSON.parse(r.v); if (now - L.built < LEDGER_TTL_MS) return L; } catch (e) { /* rebuild */ } }
  }
  const charges = await stripeCharges();
  if (!charges) return null;
  const L = buildLedger(charges, now);
  await q("insert into settings (k, v) values ('admin_ledger', $1) on conflict (k) do update set v = excluded.v", [JSON.stringify(L)]);
  return L;
}

// ---------- the at-a-glance picture ----------
const sum = (a, f) => a.reduce((s, x) => s + (f ? f(x) : x), 0);
const safe = async (fn, fallback) => { try { return await fn(); } catch (e) { console.error('admin part failed', e && e.message); return fallback; } };

async function overview(force) {
  const now = Date.now();
  const L = await safe(() => ledger(force), null);
  const yr = new Date().toLocaleString('en-CA', { timeZone: TZ, year: 'numeric' }).slice(0, 4) | 0;

  // students: active roster by club (coaches portal) + this session's paid registrations
  const roster = await safe(() => q("select club, count(*)::int as n from players where active group by club order by n desc"), []);
  const students = sum(roster, (r) => r.n);
  const [sess] = await safe(() => q("select session from registrations where session <> '' group by session order by (session = 'Backyard Chess Club · Winter 2026' and now() < timestamptz '2027-01-16 05:00:00+00') desc, max(paid_at) desc limit 1"), []);
  const regs = sess ? await safe(() => q('select club, day_name, count(*)::int as n, count(distinct lower(email))::int as fams, coalesce(sum(amount_cents),0)::int as cents from registrations where session = $1 group by club, day_name order by n desc', [sess.session]), []) : [];

  // every student registered for this session, A–Z (one row per student)
  const registered = sess ? await safe(() => q("select student, grade, club, sid, n from (select distinct on (lower(trim(r.student))) trim(r.student) as student, r.grade, coalesce(nullif(p.club, ''), r.club) as club, r.session_id as sid, r.n from registrations r left join players p on p.id = r.player_id where r.session = $1 order by lower(trim(r.student)), r.paid_at desc) x order by lower(student)", [sess.session]), []) : [];

  // money
  let money = null, families = null;
  if (L) {
    const F = L.families;
    const mk = (d) => new Date(d).toLocaleString('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit' }).slice(0, 7);
    const thisM = mk(now), lastM = mk(new Date(new Date().setMonth(new Date().getMonth() - 1)));
    const ytd = sum(Object.entries(L.months).filter(([k]) => k.startsWith(String(yr))), ([, v]) => v);
    const prevYtd = sum(Object.entries(L.months).filter(([k]) => k.startsWith(String(yr - 1)) && k.slice(5) <= thisM.slice(5)), ([, v]) => v);
    const last12 = []; const d = new Date(); d.setDate(1);
    for (let i = 11; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 15); const k = mk(x); last12.push({ k, cents: L.months[k] || 0 }); }
    money = { this_month: L.months[thisM] || 0, last_month: L.months[lastM] || 0, ytd, prev_ytd: prevYtd, months: last12, payments: L.count };

    const paidIn = (f, y) => (f.years[y] || 0) > 0;
    const lastYr = F.filter((f) => paidIn(f, yr - 1));
    const kept = lastYr.filter((f) => paidIn(f, yr));
    const active = F.filter((f) => f.days_since <= 180);
    const fresh = F.filter((f) => new Date(f.first).getFullYear() === yr);
    const pick = (f) => ({ name: f.name || f.email, email: f.email, phone: f.phone, lifetime: f.cents, last: new Date(f.last).toISOString().slice(0, 10), days_since: f.days_since, payments: f.n, this_year: f.years[yr] || 0, last_year: f.years[yr - 1] || 0 });
    const lapsed = F.filter((f) => f.days_since >= LAPSED_DAYS && f.cents >= 30000).sort((a, b) => b.cents - a.cents);
    families = {
      active: active.length, total: F.length, new_this_year: fresh.length,
      retention: lastYr.length ? Math.round((kept.length / lastYr.length) * 100) : null, retained: kept.length, last_year: lastYr.length,
      lapsed_count: lapsed.length, lapsed_value: sum(lapsed, (f) => f.cents),
      lapsed: lapsed.slice(0, 25).map(pick),
      top: F.filter((f) => f.days_since < LAPSED_DAYS).sort((a, b) => b.cents - a.cents).slice(0, 10).map(pick),
      quiet: F.filter((f) => f.days_since >= 75 && f.days_since < LAPSED_DAYS && f.cents >= 30000).sort((a, b) => b.cents - a.cents).slice(0, 10).map(pick),
    };
  }

  // website (last 7 days vs the 7 before)
  const web = await safe(async () => {
    const win = (a, b) => `ts >= now() - interval '${a} days' and ts < now() - interval '${b} days'`;
    const one = async (w) => (await q(`select count(distinct sid) filter (where type = 'pv')::int as visits, count(distinct vid) filter (where type = 'pv')::int as visitors,
      count(*) filter (where type = 'lead')::int as leads, count(*) filter (where type = 'checkout')::int as checkouts, count(*) filter (where type = 'purchase')::int as purchases,
      coalesce(sum(amount_cents) filter (where type = 'purchase'), 0)::int as sales from site_events where ${w}`))[0];
    const now7 = await one(win(7, 0)), prev7 = await one(win(14, 7));
    const live = (await q("select count(distinct sid)::int as n from site_events where type = 'pv' and ts >= now() - interval '5 minutes'"))[0].n;
    const today = (await q("select count(distinct sid)::int as n from site_events where type = 'pv' and ts >= date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York'"))[0].n;
    const refs = await q(`select ref, utm_source, count(*)::int as visits from (select distinct on (sid) ref, utm_source from site_events where type = 'pv' and ts >= now() - interval '30 days' order by sid, ts) f group by 1, 2`);
    const SRC = [[/google\./, 'Google'], [/instagram/, 'Instagram'], [/facebook|fb\.com/, 'Facebook'], [/groupme/, 'GroupMe'], [/bing\./, 'Bing'], [/chatgpt|openai/, 'ChatGPT'], [/lichess/, 'Lichess'], [/mail\.|outlook|gmail/, 'Email'], [/nextdoor/, 'Nextdoor'], [/tiktok/, 'TikTok']];
    const m = {}; refs.forEach((r) => { const s = r.utm_source ? titleName(r.utm_source) : !r.ref ? 'Direct / text link' : ((SRC.find(([re]) => re.test(r.ref)) || [])[1] || r.ref); m[s] = (m[s] || 0) + r.visits; });
    const sources = Object.entries(m).map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v).slice(0, 6);
    const pulse = await q("select type, extract(epoch from ts)::bigint as t from site_events where type in ('pv','lead','checkout','purchase','signin') and ts >= now() - interval '60 minutes' order by ts desc limit 200");
    const areas = await q("select city, count(distinct sid)::int as v from site_events where type = 'pv' and city <> '' and region = 'FL' and ts >= now() - interval '30 days' group by city order by v desc limit 8");
    return { now7, prev7, live, today, sources, pulse, areas };
  }, null);

  // team
  const team = await safe(async () => {
    const [c] = await q("select count(*) filter (where active)::int as coaches from coaches where lower(email) <> $1", [OWNER]);
    const [s] = await q("select count(*) filter (where status = 'open')::int as open_subs, count(*) filter (where status = 'claimed')::int as to_approve from subs where day >= current_date");
    const [f] = await q('select count(*) filter (where not read)::int as unread from feedback');
    const [i] = await q("select count(*)::int as n from incidents where created >= now() - interval '14 days'");
    return { coaches: c.coaches, open_subs: s.open_subs, to_approve: s.to_approve, unread_feedback: f.unread, incidents_14d: i.n };
  }, null);

  // clubs: kids per group vs a comfortable group size
  const clubs = roster.map((r) => ({ club: r.club || 'Unassigned', kids: r.n, room: Math.max(GROUP_SIZE - r.n, 0), full: r.n >= GROUP_SIZE }));

  // next moves: the few things worth doing today, most valuable first
  const moves = [];
  if (families && families.lapsed.length) {
    const top = families.lapsed.slice(0, 3);
    moves.push({ kind: 'winback', title: 'Win back ' + top.map((f) => f.name.split(' ')[0]).join(', '), why: 'Your three biggest lapsed families. $' + Math.round(sum(top, (f) => f.lifetime) / 100).toLocaleString() + ' spent with you before.', target: 'winback' });
  }
  if (families && families.quiet.length) moves.push({ kind: 'quiet', title: 'Check in with ' + families.quiet.length + ' quiet ' + (families.quiet.length === 1 ? 'family' : 'families'), why: 'No payment in 2 to 5 months. Catch them before they drift.', target: 'quiet' });
  if (team && team.to_approve) moves.push({ kind: 'team', title: 'Approve ' + team.to_approve + ' sub ' + (team.to_approve === 1 ? 'swap' : 'swaps'), why: 'A coach claimed a shift and is waiting on you.', target: 'team', link: '/coach' });
  if (team && team.open_subs) moves.push({ kind: 'team', title: team.open_subs + ' open sub ' + (team.open_subs === 1 ? 'request' : 'requests'), why: 'A club day still needs a coach.', target: 'team', link: '/coach' });
  if (team && team.incidents_14d) moves.push({ kind: 'alert', title: 'Read ' + team.incidents_14d + ' incident ' + (team.incidents_14d === 1 ? 'report' : 'reports'), why: 'Filed by coaches in the last 2 weeks.', target: 'team', link: '/coach' });
  if (team && team.unread_feedback) moves.push({ kind: 'team', title: team.unread_feedback + ' unread coach feedback', why: 'Anonymous notes from your coaches.', target: 'team', link: '/coach' });
  const roomy = clubs.filter((c) => c.room >= 4).sort((a, b) => b.room - a.room)[0];
  if (roomy) moves.push({ kind: 'grow', title: 'Fill ' + roomy.club + ': ' + roomy.room + ' open seats', why: 'Cheapest growth there is. The coach and host are already paid for.', target: 'clubs' });
  if (web && web.now7.leads === 0) moves.push({ kind: 'grow', title: 'No free-lesson requests this week', why: 'Post a club clip or ask two families for a referral.', target: 'web' });

  return {
    at: new Date(now).toISOString(), goal: GOAL, students, session: sess ? sess.session : '', regs, registered, money, families, web, team, clubs, moves: moves.slice(0, 5),
    stripe: !!L, ledger_age_s: L ? Math.round((now - L.built) / 1000) : null,
  };
}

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
  try {
    await migrate();
    const action = String(b.action || '');
    if (action === 'login') return send(200, await login(b));
    if (action === 'verify') return send(200, await verify(b, res));
    const me = await owner(req);
    if (!me) return send(401, { error: 'Please sign in' });
    if (action === 'overview') return send(200, await overview(!!b.refresh));
    if (action === 'reg.detail') return send(200, await regDetail(b));
    if (action === 'orders') return send(200, await orders(!!b.refresh));
    if (action === 'clubs') return send(200, await clubs());
    if (action === 'open.players') return send(200, { players: await q("select created, event, kid, first, last, lichess, city, grade, parent, email from open_players order by created desc limit 1000") });
    return send(400, { error: 'Unknown action' });
  } catch (e) {
    send(e.status || 500, { error: e.status ? e.message : 'Something went wrong. Try again.' });
    if (!e.status) console.error(e);
  }
};
module.exports._buildLedger = buildLedger;

// One registrant's checkout, read live from Stripe: what was paid, discounts, missed classes, Suites taken off
async function regDetail(b) {
  const sid = clean(b.sid, 120); if (!/^cs_(live|test)_\w+$/.test(sid)) throw bad('Unknown registration');
  const key = process.env.STRIPE_SECRET_KEY; if (!key) throw bad('Stripe is not connected', 503);
  const u = 'https://api.stripe.com/v1/checkout/sessions/' + sid + '?expand[]=line_items.data.price.product&expand[]=total_details.breakdown&expand[]=payment_intent.latest_charge';
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + key } });
  const s = await r.json();
  if (!r.ok) throw bad(((s.error || {}).message) || 'Could not load that checkout', 502);
  const md = s.metadata || {};
  const kids = Object.keys(md).filter((k) => /^(student|suite)_\d+$/.test(k)).sort().map((k) => {
    const p = String(md[k]).split('|').map((x) => x.trim());
    const get = (pre) => { const f = p.find((x) => x.toLowerCase().startsWith(pre)); return f ? f.slice(pre.length).replace(/^:\s*/, '').trim() : ''; };
    return k.startsWith('suite_') ? { student: p[0], grade: p[1] || '', suites: p[2] || '' }
      : { student: p[0], grade: p[1] || '', club: p[2] || '', missing: get('missing'), skipped: get('suites skipped'), lichess: get('lichess') };
  });
  const ch = s.payment_intent && s.payment_intent.latest_charge;
  return {
    sid, kind: md.kind || '', session: md.session || '', n: parseInt(b.n, 10) || 0,
    paid: s.payment_status === 'paid', created: s.created,
    total: s.amount_total || 0, subtotal: s.amount_subtotal || 0, discount: ((s.total_details || {}).amount_discount) || 0,
    discounts: (((s.total_details || {}).breakdown || {}).discounts || []).map((d) => ({ name: (d.discount && d.discount.coupon && d.discount.coupon.name) || 'Discount', amount: d.amount })),
    host: !!md.host_family, pricing: md.pricing || '',
    refunded: ch ? (ch.amount_refunded || 0) : 0, card: ch && ch.payment_method_details && ch.payment_method_details.card ? (ch.payment_method_details.card.wallet ? ch.payment_method_details.card.wallet.type.replace('_', ' ') + ' · ' : '') + ch.payment_method_details.card.brand + ' ' + ch.payment_method_details.card.last4 : '',
    parent: (s.customer_details || {}).name || md.parent || '', email: (s.customer_details || {}).email || '', phone: (s.customer_details || {}).phone || '',
    kids,
    lines: ((s.line_items || {}).data || []).map((l) => ({ name: (l.price && l.price.product && l.price.product.name) || l.description || '', detail: (l.price && l.price.product && l.price.product.description) || '', qty: l.quantity || 1, amount: l.amount_total || 0, gross: l.amount_subtotal || 0 })),
  };
}
module.exports._regDetail = regDetail;

// Clubs at a glance: every active player by club with rating, and whether they're registered for the current session
async function clubs() {
  const [sess] = await q("select session from registrations where session <> '' group by session order by (session = 'Backyard Chess Club · Winter 2026' and now() < timestamptz '2027-01-16 05:00:00+00') desc, max(paid_at) desc limit 1");
  const players = await q('select id, first, last, club, grade, rating from players where active order by club, rating desc nulls last, first');
  const regs = sess ? await q("select r.student, r.player_id, r.session_id as sid, r.n, r.grade, coalesce(nullif(p.club, ''), r.club) as club from registrations r left join players p on p.id = r.player_id where r.session = $1", [sess.session]) : [];
  let hsuCreditUsed = false; try { hsuCreditUsed = !!(await q("select 1 from family_credit_uses where key = 'hsu-2026-12'"))[0]; } catch (e) {}
  return { session: sess ? sess.session : '', players, regs, hsuCreditUsed, venues: require('./_venues.js') };
}

// Every paid online checkout since Winter registration opened, newest first, numbered like Squarespace orders
let ordersCache = null;
async function orders(force) {
  if (!force && ordersCache && Date.now() - ordersCache.at < 3 * 60 * 1000) return ordersCache.d;
  const key = process.env.STRIPE_SECRET_KEY; if (!key) return { orders: [] };
  const since = Math.floor(Date.UTC(2026, 10, 15) / 1000); const all = []; let after = '';
  for (let page = 0; page < 10; page++) {
    const u = 'https://api.stripe.com/v1/checkout/sessions?limit=100&status=complete&created[gte]=' + since + (after ? '&starting_after=' + after : '');
    const r = await fetch(u, { headers: { Authorization: 'Bearer ' + key } }); const j = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(j.data)) break;
    all.push(...j.data); if (!j.has_more || !j.data.length) break; after = j.data[j.data.length - 1].id;
  }
  const list = all.filter((s) => s.payment_status === 'paid' && s.metadata && /(^|\+)(session|suites|camp|shop)(\+|$)/.test(s.metadata.kind || '')).sort((a, b) => a.created - b.created).map((s, i) => {
    const md = s.metadata;
    const kids = Object.keys(md).filter((k) => /^(student|suite|camper)_\d+$/.test(k)).sort().map((k) => {
      const p = String(md[k]).split('|').map((x) => x.trim());
      const get = (pre) => { const f = p.find((x) => x.toLowerCase().startsWith(pre)); const v = f ? f.slice(pre.length).replace(/^:\s*/, '').trim() : ''; return v.toLowerCase() === 'none' || v === '-' ? '' : v; };
      if (k.startsWith('camper_')) return { student: p[0], grade: p[1] || '', club: 'Camp ' + (p[2] || '') };
      return k.startsWith('suite_') ? { student: p[0], grade: p[1] || '', suites: p[2] || '' } : { student: p[0], grade: p[1] || '', club: p[2] || '', missing: get('missing'), skipped: get('suites skipped') };
    });
    // what was bought, for the little photo bubbles on each order
    const items = String(md.kind || '').split('+').map((t) => t === 'session' ? (/spring/i.test(md.session || '') ? 'spring' : 'winter') : t).filter((t) => /^(winter|spring|suites|camp|shop)$/.test(t));
    return { no: i + 1, sid: s.id, created: s.created, kind: md.kind, items, order: md.order || '', session: md.session || '', pricing: md.pricing || '', host: !!md.host_family,
      parent: (s.customer_details || {}).name || md.parent || '', email: (s.customer_details || {}).email || '',
      total: s.amount_total || 0, subtotal: s.amount_subtotal || 0, discount: ((s.total_details || {}).amount_discount) || 0, kids };
  }).reverse();
  ordersCache = { at: Date.now(), d: { orders: list } };
  return ordersCache.d;
}
