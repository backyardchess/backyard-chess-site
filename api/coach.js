// Coaches portal API. POST { action, ...data }. Session cookie "byc_coach" (emailed sign-in links, no passwords).
const { q, tx, migrate, sha, token } = require('./_db');
const sw = require('./_swiss');

const SITE = 'https://www.backyardchessclub.com';
const CLUBS = ['Winter Park', 'Audubon Park', 'Millenia', 'Fischer', 'Magnus', 'Windermere', 'Dr. Phillips'];
const OWNER = 'kwalker@backyardchessclub.com';
// Baldwin Park Thursday is two groups: Fischer and Magnus. One-time move of old 'Baldwin Park' rows.
const MAGNUS_KIDS = ['gus', 'mihai', 'alex j', 'ethan h', 'maisie', 'panos', 'xander', 'myron', 'mabel', 'sebastian'];
let splitDone = false;
async function splitBaldwin() {
  if (splitDone) return; splitDone = true;
  const old = await q("select id, first, last from players where club = 'Baldwin Park'");
  for (const p of old) {
    const f = String(p.first || '').toLowerCase().trim(), li = String(p.last || '').trim().charAt(0).toLowerCase();
    const mag = MAGNUS_KIDS.some((k) => { const [kf, kl] = k.split(' '); return kf === f && (!kl || kl === li); });
    await q('update players set club = $1 where id = $2', [mag ? 'Magnus' : 'Fischer', p.id]);
  }
  await q("update sections set club = case when name ilike '%magnus%' then 'Magnus' else 'Fischer' end where club = 'Baldwin Park'");
  await q("update coaches set clubs = replace(clubs, 'Baldwin Park', 'Fischer|Magnus') where clubs like '%Baldwin Park%'");
}
const ADMINS = (process.env.ADMIN_EMAILS || 'kwalker@backyardchessclub.com,info@backyardchessclub.com,backyardchessclub@gmail.com')
  .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const RESULTS = ['1-0', '0-1', '1/2', '1F', '0F'];

const clean = (v, max = 200) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max);
const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function mail(to, subject, html) {
  const hook = process.env.FREE_LESSON_HOOK;
  if (!hook) throw bad('Email is not set up yet', 503);
  const r = await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
    body: JSON.stringify({ type: 'mail', to, subject, html, key: process.env.FREE_LESSON_KEY || '' }) });
  const t = await r.text();
  if (!/"ok"\s*:\s*true/.test(t)) throw bad('Could not send the email. Ask Coach Kiani to redeploy the Apps Script.', 502);
}

function cookie(req, name) {
  const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : '';
}
async function sessionCoach(req) {
  const t = cookie(req, 'byc_coach'); if (!t) return null;
  const rows = await q("select c.* from sessions s join coaches c on c.id = s.coach_id where s.token_hash = $1 and s.expires > now() and c.active", [sha(t)]);
  return rows[0] || null;
}
const pub = (c) => c && { id: c.id, name: c.name, email: c.email, role: c.role, owner: String(c.email || '').toLowerCase() === OWNER, clubs: c.clubs ? c.clubs.split('|').filter(Boolean) : [] };

// ---------- ladder helpers ----------
async function loadSection(id) {
  const [s] = await q('select * from sections where id = $1', [id]);
  if (!s) throw bad('Section not found', 404);
  const players = await q(`select p.id, p.first, p.last, p.club, p.grade, p.rating, p.uscf_id, p.uscf_note, sp.withdrawn from section_players sp join players p on p.id = sp.player_id where sp.section_id = $1 order by p.first, p.last`, [id]);
  const rounds = await q('select n, day::text as day, status from rounds where section_id = $1 order by n', [id]);
  const games = await q('select id, round, board, white, black, result from games where section_id = $1 order by round, board', [id]);
  const absences = await q('select round, player_id as player, points from absences where section_id = $1', [id]);
  absences.forEach((a) => { a.points = Number(a.points); });
  const byePts = Number(s.bye_points);
  const P = players.map((p) => ({ id: p.id, name: p.first + (p.last ? ' ' + p.last : ''), rating: p.rating || 0 }));
  const G = games.map((g) => ({ ...g, byePoints: byePts }));
  const table = sw.standings(P, G, absences);
  return { section: { ...s, bye_points: byePts }, players, rounds, games, absences, standings: table };
}

async function pairRound(coach, b) {
  const sid = int(b.section_id); const present = (Array.isArray(b.present) ? b.present : []).map(int).filter(Boolean);
  const d = await loadSection(sid);
  const last = d.rounds[d.rounds.length - 1];
  if (last && last.status !== 'done') {
    const lastGames = d.games.filter((g) => g.round === last.n);
    if (lastGames.some((g) => g.black != null && g.result == null)) throw bad('Finish entering results for round ' + last.n + ' first.');
  }
  const n = last ? last.n + 1 : 1;
  if (d.section.rounds_planned && n > d.section.rounds_planned) throw bad('All ' + d.section.rounds_planned + ' rounds of ' + d.section.name + ' are done.');
  const active = d.players.filter((p) => !p.withdrawn).map((p) => p.id);
  const here = present.filter((id) => active.includes(id));
  if (here.length < 2) throw bad('Mark at least 2 players present.');
  const P = d.players.map((p) => ({ id: p.id, name: p.first + ' ' + p.last, rating: p.rating || 0 }));
  const { pairs, bye } = sw.pair(P, d.games, d.absences, here, { round: n });
  const ops = [['insert into rounds (section_id, n, day, status) values ($1, $2, $3, $4)', [sid, n, day(b.day) || null, 'paired']]];
  pairs.forEach((p, i) => ops.push(['insert into games (section_id, round, board, white, black, updated_by) values ($1,$2,$3,$4,$5,$6)', [sid, n, i + 1, p.white, p.black, coach.id]]));
  if (bye) ops.push(["insert into games (section_id, round, board, white, black, result, updated_by) values ($1,$2,$3,$4,null,'bye',$5)", [sid, n, pairs.length + 1, bye, coach.id]]);
  active.filter((id) => !here.includes(id)).forEach((id) => {
    const prev = d.absences.filter((a) => a.player === id).length;
    ops.push(['insert into absences (section_id, round, player_id, points) values ($1,$2,$3,$4)', [sid, n, id, sw.absencePoints(d.section.absent_rule, prev)]]);
  });
  await tx(ops);
  return loadSection(sid);
}

// ---------- actions ----------
const A = {};

async function sendLink(c, welcome) {
    // at most one link per minute per coach (stops inbox flooding)
    const [recent] = await q("select 1 from logins where coach_id = $1 and expires > now() + interval '19 minutes' limit 1", [c.id]);
    if (recent) return;
    const t = token();
    await q("insert into logins (token_hash, coach_id, expires) values ($1, $2, now() + interval '20 minutes')", [sha(t), c.id]);
    const link = SITE + '/coach#t=' + t;
    await mail(c.email, welcome ? 'Welcome to the BYC coaches portal' : 'Your BYC coaches sign-in link',
      `<p>Hi ${esc(c.name.split(' ')[0])},</p>${welcome ? '<p>You’re all set up. Tap below to sign in to the coaches portal.</p>' : ''}<p><a href="${link}" style="display:inline-block;padding:12px 22px;background:#FFC83D;color:#0A0806;border-radius:999px;font-weight:700;text-decoration:none">Sign in to the coaches portal</a></p><p style="color:#666;font-size:13px">This link works once and expires in 20 minutes. Next time, go to ${SITE}/coach and enter your email.</p>`);
}
// Private invite link: /coach#join=CODE lets a new coach sign themselves up.
async function inviteCode(reset) {
  if (reset) await q('delete from settings where k = $1', ['coach_invite']);
  const [r] = await q('select v from settings where k = $1', ['coach_invite']);
  if (r) return r.v;
  const v = token().slice(0, 22);
  await q('insert into settings (k, v) values ($1, $2) on conflict (k) do nothing', ['coach_invite', v]);
  return (await q('select v from settings where k = $1', ['coach_invite']))[0].v;
}
// clubs a coach works + Head/Assistant for each, from form fields clubs[] and role_<index in CLUBS>
function clubPicks(b) {
  const clubs = (Array.isArray(b.clubs) ? b.clubs : b.clubs ? [b.clubs] : []).filter((c) => CLUBS.includes(c));
  const roles = {}; clubs.forEach((c) => { roles[c] = b['role_' + CLUBS.indexOf(c)] === 'head' ? 'head' : 'assistant'; });
  return { clubs: clubs.join('|'), roles: JSON.stringify(roles) };
}
const SIZES = ['Adult S', 'Adult M', 'Adult L', 'Adult XL', 'Adult 2XL', 'Adult 3XL'];
A.join = async (b) => {
  const code = clean(b.invite, 60);
  if (!code || code !== await inviteCode(false)) throw bad('This invite link is no longer valid. Ask Coach Kiani for a new one.', 403);
  const email = clean(b.email, 120).toLowerCase(), name = clean(b.name, 60).replace(/\s+/g, ' ');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Enter a valid email.');
  if (name.split(' ').length < 2) throw bad('Enter your first and last name.');
  const phone = clean(b.phone, 30); if (phone.replace(/\D/g, '').length < 10) throw bad('Enter your cell number.');
  const venmo = clean(b.venmo, 40).replace(/^@+/, ''); if (!/^[A-Za-z0-9_-]{3,40}$/.test(venmo)) throw bad('Enter your Venmo username.');
  const shirt = SIZES.includes(b.shirt) ? b.shirt : '', hoodie = SIZES.includes(b.hoodie) ? b.hoodie : '';
  if (!shirt || !hoodie) throw bad('Pick your T-shirt and hoodie sizes.');
  const pk = clubPicks(b); if (!pk.clubs) throw bad('Select the clubs you coach.');
  let [c] = await q('select * from coaches where lower(email) = $1', [email]);
  if (c && !c.active) throw bad('This email can’t join right now. Ask Coach Kiani.', 403);
  const fresh = !c;
  // An existing coach's details (Venmo especially) are never changed through the public invite form: just send their sign-in link.
  if (c) { await sendLink(c, false); return { ok: true }; }
  [c] = await q("insert into coaches (email, name, role, phone, venmo, shirt, hoodie, clubs, club_roles) values ($1,$2,'coach',$3,$4,$5,$6,$7,$8) returning *", [email, name, phone, venmo, shirt, hoodie, pk.clubs, pk.roles]);
  await sendLink(c, true);
  if (fresh) mail('info@backyardchessclub.com', 'New coach joined the portal: ' + name, `<p><b>${esc(name)}</b> joined the coaches portal.</p><p>${esc(email)} · ${esc(phone)}<br>Venmo: @${esc(venmo)}<br>T-shirt: ${esc(shirt)} · Hoodie: ${esc(hoodie)}<br>Clubs: ${esc(Object.entries(JSON.parse(pk.roles)).map(([k, v]) => (LADDER_NAME[k] || k) + ' (' + (v === 'head' ? 'Head' : 'Assistant') + ')').join(', '))}</p>`).catch(() => {});
  return { ok: true };
};
A.login = async (b) => {
  const email = clean(b.email, 120).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Enter a valid email.');
  let [c] = await q('select * from coaches where lower(email) = $1', [email]);
  if (!c && ADMINS.includes(email)) [c] = await q("insert into coaches (email, name, role) values ($1, 'Coach Kiani', 'admin') returning *", [email]);
  if (c && c.active) await sendLink(c, false);
  return { ok: true }; // same answer either way
};

A.verify = async (b, req, res) => {
  const t = clean(b.t, 100); if (!t) throw bad('Missing link');
  const [l] = await q('update logins set used = true where token_hash = $1 and not used and expires > now() returning coach_id', [sha(t)]);
  if (!l) throw bad('That sign-in link expired or was already used. Request a new one.', 401);
  const s = token();
  await q("insert into sessions (token_hash, coach_id, expires) values ($1, $2, now() + interval '60 days')", [sha(s), l.coach_id]);
  res.setHeader('Set-Cookie', `byc_coach=${s}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 86400}`);
  const [c] = await q('select * from coaches where id = $1', [l.coach_id]);
  return { me: pub(c) };
};

A.logout = async (b, req, res) => {
  const t = cookie(req, 'byc_coach'); if (t) await q('delete from sessions where token_hash = $1', [sha(t)]);
  res.setHeader('Set-Cookie', 'byc_coach=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  return { ok: true };
};

// Every club gets a Swiss ladder for the session; every registered kid is entered in their club's ladder.
const LADDER_NAME = { 'Winter Park': 'Tal', 'Audubon Park': 'Capablanca', 'Fischer': 'Fischer', 'Magnus': 'Magnus', 'Windermere': 'Kasparov', 'Dr. Phillips': 'Karpov', 'Millenia': 'Millenia' };
async function ensureLadders() {
  await q(`update coaches set clubs = 'Magnus', club_roles = '{"Magnus":"head"}' where lower(email) = 'chessmoo22@gmail.com' and club_roles = '{}'`);
  const have = await q("select club from sections where kind = 'ladder' and status = 'active'");
  for (const c of CLUBS.filter((c) => !have.some((h) => h.club === c))) {
    await q("insert into sections (name, session, club, kind, absent_rule, bye_points, public, sort) values ($1, 'Winter 2026', $2, 'ladder', 'half_first', 1, true, 0)", [LADDER_NAME[c] + ' Tournament Games', c]);
  }
  await q("update sections set name = regexp_replace(name, ' Ladder$', ' Tournament Games') where kind = 'ladder' and name like '% Ladder'");
  // registered kids -> their club's active ladder; leave other clubs' ladders if they moved (Fischer <-> Magnus)
  await q(`insert into section_players (section_id, player_id)
    select s.id, p.id from registrations r join players p on p.id = r.player_id join sections s on s.club = p.club and s.kind = 'ladder' and s.status = 'active'
    where p.active on conflict (section_id, player_id) do nothing`);
  await q(`update section_players sp set withdrawn = true from sections s, players p
    where sp.section_id = s.id and sp.player_id = p.id and s.kind = 'ladder' and s.status = 'active' and s.club <> p.club and not sp.withdrawn
      and not exists (select 1 from games g where g.section_id = s.id and (g.white = p.id or g.black = p.id))`);
  await q(`update section_players sp set withdrawn = false from sections s, players p
    where sp.section_id = s.id and sp.player_id = p.id and s.kind = 'ladder' and s.status = 'active' and s.club = p.club and sp.withdrawn
      and exists (select 1 from registrations r where r.player_id = p.id)`);
}
A.bootstrap = async (b, req, res, me) => {
  try { await splitBaldwin(); } catch (e) { splitDone = false; console.error('baldwin split failed', e && e.message); }
  if (me && me.clubs) me.clubs = me.clubs.replace('Baldwin Park', 'Fischer|Magnus');
  
  const subs = await q(`select s.id, s.club, s.day::text as day, s.note, s.status, s.coach_id, c.name as coach, cl.name as claimed_by_name, s.claimed_by from subs s join coaches c on c.id = s.coach_id left join coaches cl on cl.id = s.claimed_by where s.day >= current_date - 1 and s.status <> 'cancelled' order by s.day`);
  const lessons = await q('select id, title, level, day::text as day, body, link, created_by from lessons order by coalesce(day, created::date) desc, id desc limit 40');
  const hours = await q("select id, day::text as day, club, role, hours, note from hours where coach_id = $1 and day > current_date - 70 order by day desc, id desc", [me.id]);
  const timesheets = await q('select period_end::text as period_end, submitted_at::text as submitted_at from timesheets where coach_id = $1 order by period_end desc limit 10', [me.id]);
  hours.forEach((h) => { h.hours = Number(h.hours); });
  try { await require('./_roster').syncFromStripe(false); } catch (e) { console.error('roster sync failed', e && e.message); }
  try { await ensureLadders(); } catch (e) { console.error('ladders failed', e && e.message); }
  try { await require('./_uscf').refresh(q, 6); } catch (e) { console.error('uscf failed', e && e.message); }
  const sections = await q("select id, name, session, club, kind, rounds_planned, status, absent_rule, public, sort from sections where status = 'active' order by sort, club, name");
  const players = await q('select id, first, last, club, grade, rating, uscf_id from players where active order by first, last');
  const roster = await q("select r.session, coalesce(nullif(p.club, ''), r.club) as club, r.day_name, r.student, r.grade, r.parent, r.email, r.phone, r.missing, r.lichess, r.paid_at::text as paid_at, r.player_id from registrations r left join players p on p.id = r.player_id order by 2, lower(r.student)");
  // Coaches only get the parent's name and phone (for emergencies). Full contact info is for Coach Kiani only.
  const full = String(me.email || '').toLowerCase() === OWNER;
  const rosterOut = full ? roster : roster.map((r) => ({ session: r.session, club: r.club, day_name: r.day_name, student: r.student, grade: r.grade, parent: r.parent, phone: r.phone, player_id: r.player_id }));
  // who coaches where (names only) so every coach can see the staff at a glance
  const staff = (await q("select name, clubs, club_roles from coaches where active and clubs <> '' order by name")).map((c) => ({ name: c.name, clubs: c.clubs.split('|').filter(Boolean), roles: (() => { try { return JSON.parse(c.club_roles || '{}'); } catch (e) { return {}; } })() }));
  return { me: pub(me), clubs: CLUBS, sections, players, roster: rosterOut, subs, lessons, hours, timesheets, staff, venues: require('./_venues.js') };
};

A['attendance.get'] = async (b) => {
  const club = clean(b.club, 40), d = day(b.day); if (!CLUBS.includes(club) || !d) throw bad('Pick a club and date');
  const rows = await q('select player_id, present from attendance where club = $1 and day = $2', [club, d]);
  return { marks: rows };
};
A['attendance.set'] = async (b, req, res, me) => {
  const club = clean(b.club, 40), d = day(b.day); if (!CLUBS.includes(club) || !d) throw bad('Pick a club and date');
  const marks = (Array.isArray(b.marks) ? b.marks : []).slice(0, 200);
  if (!marks.length) return { ok: true };
  await tx(marks.map((m) => m.present === null
    ? ['delete from attendance where club = $1 and day = $2 and player_id = $3', [club, d, int(m.player_id)]]
    : ['insert into attendance (club, day, player_id, present, by_coach) values ($1,$2,$3,$4,$5) on conflict (club, day, player_id) do update set present = excluded.present, by_coach = excluded.by_coach',
      [club, d, int(m.player_id), !!m.present, me.id]]));
  return { ok: true };
};

A['player.add'] = async (b) => {
  const first = clean(b.first, 40), last = clean(b.last, 40), club = clean(b.club, 40);
  if (!first) throw bad('First name is required');
  const [p] = await q('insert into players (first, last, club, grade, rating) values ($1,$2,$3,$4,$5) returning id, first, last, club, grade, rating', [first, last, club, clean(b.grade, 10), int(b.rating)]);
  if (int(b.section_id)) await q('insert into section_players (section_id, player_id) values ($1,$2) on conflict do nothing', [int(b.section_id), p.id]);
  return { player: p };
};

A['section.get'] = async (b) => loadSection(int(b.id));
A['section.join'] = async (b) => { // add an existing player to a section (or bring back a withdrawn one)
  const sid = int(b.section_id), pid = int(b.player_id);
  await q('insert into section_players (section_id, player_id) values ($1,$2) on conflict (section_id, player_id) do update set withdrawn = false', [sid, pid]);
  return loadSection(sid);
};
A['round.pair'] = async (b, req, res, me) => pairRound(me, b);
A['round.unpair'] = async (b, req, res, me) => {
  const sid = int(b.section_id), n = int(b.n);
  const games = await q('select result, black from games where section_id = $1 and round = $2', [sid, n]);
  if (games.some((g) => g.black != null && g.result != null) && me.role !== 'admin') throw bad('Results are already in for this round. Ask Coach Kiani to undo it.');
  const [mx] = await q('select max(n) as n from rounds where section_id = $1', [sid]);
  if (mx.n !== n) throw bad('Only the latest round can be undone.');
  await tx([['delete from games where section_id = $1 and round = $2', [sid, n]], ['delete from absences where section_id = $1 and round = $2', [sid, n]], ['delete from rounds where section_id = $1 and n = $2', [sid, n]]]);
  return loadSection(sid);
};
A['result.set'] = async (b, req, res, me) => {
  const id = int(b.game_id); const r = b.result === null || b.result === '' ? null : clean(b.result, 4);
  if (r !== null && !RESULTS.includes(r)) throw bad('Bad result');
  const [g] = await q('update games set result = $1, updated = now(), updated_by = $2 where id = $3 and black is not null returning section_id, round', [r, me.id, id]);
  if (!g) throw bad('Game not found', 404);
  const open = await q('select 1 from games where section_id = $1 and round = $2 and black is not null and result is null limit 1', [g.section_id, g.round]);
  await q('update rounds set status = $1 where section_id = $2 and n = $3', [open.length ? 'paired' : 'done', g.section_id, g.round]);
  return loadSection(g.section_id);
};
A['absence.set'] = async (b) => {
  const sid = int(b.section_id);
  await q('update absences set points = $1 where section_id = $2 and round = $3 and player_id = $4', [num(b.points) === 0.5 ? 0.5 : num(b.points) === 1 ? 1 : 0, sid, int(b.round), int(b.player_id)]);
  return loadSection(sid);
};

A['hours.add'] = async (b, req, res, me) => {
  const d = day(b.day), club = clean(b.club, 40);
  if (!d || !(CLUBS.includes(club) || club === 'Camp' || club === 'Event' || club === 'Other')) throw bad('Pick a date and club');
  const h = num(b.hours); if (h == null || h <= 0 || h > 12) throw bad('Hours must be between 0 and 12');
  await q('insert into hours (coach_id, day, club, role, hours, note) values ($1,$2,$3,$4,$5,$6)', [me.id, d, club, clean(b.role, 30) || 'Coach', h, clean(b.note, 300)]);
  return A.bootstrap(b, req, res, me);
};
// Biweekly timesheets, paid every other Friday (Dec 11 2026, ...). Each covers Monday 11 days before payday through the Sunday 2 days after it.
const PAY_ANCHOR = Date.UTC(2026, 11, 11), DAYMS = 86400000;
const CLUB_DOW = { 'Winter Park': 1, 'Audubon Park': 2, 'Millenia': 3, 'Fischer': 4, 'Magnus': 4, 'Windermere': 4, 'Dr. Phillips': 0 };
const isPeriodEnd = (d) => { const t = Date.parse(d + 'T00:00:00Z'); return !isNaN(t) && ((t - PAY_ANCHOR) / DAYMS) % 14 === 0; };
const periodStart = (end) => new Date(Date.parse(end + 'T00:00:00Z') - 11 * DAYMS).toISOString().slice(0, 10);
const periodLast = (end) => new Date(Date.parse(end + 'T00:00:00Z') + 2 * DAYMS).toISOString().slice(0, 10);
const NAT_PAY = '2026-12-25';
A['timesheet.save'] = async (b, req, res, me) => {
  const end = day(b.period_end); if (!end || !isPeriodEnd(end)) throw bad('Pick a pay period');
  const start = periodStart(end), last = periodLast(end);
  const ticks = (Array.isArray(b.ticks) ? b.ticks : []).slice(0, 60).map((t) => ({ d: day(t.day), c: clean(t.club, 40) }))
    .filter((t) => t.d && t.d >= start && t.d <= last && CLUB_DOW[t.c] === new Date(t.d + 'T00:00:00Z').getUTCDay());
  const keep = (await q("select 1 from timesheets where coach_id = $1 and period_end = $2", [me.id, end])).length;
  const ops = [["delete from hours where coach_id = $1 and day between $2 and $3 and club not in ('Camp', 'Event', 'Other')", [me.id, start, last]]];
  ticks.forEach((t) => ops.push(["insert into hours (coach_id, day, club, role, hours, note) values ($1,$2,$3,'Coach',2,'')", [me.id, t.d, t.c]]));
  // Nationals 2026 weekend hours are paid on the Dec 25 payday; stored as an Event row on the period's first day
  if (end === NAT_PAY && b.nationals != null) {
    const nh = num(b.nationals); if (nh != null && (nh < 0 || nh > 60)) throw bad('Nationals hours must be between 0 and 60');
    ops.push(["delete from hours where coach_id = $1 and club = 'Event' and note = 'Nationals' and day between $2 and $3", [me.id, start, last]]);
    if (nh > 0) ops.push(["insert into hours (coach_id, day, club, role, hours, note) values ($1,$2,'Event','Coach',$3,'Nationals')", [me.id, start, nh]]);
  }
  if (b.submit) ops.push(['insert into timesheets (coach_id, period_end) values ($1,$2) on conflict (coach_id, period_end) do update set submitted_at = now()', [me.id, end]]);
  await tx(ops);
  return A.bootstrap(b, req, res, me);
};
A['hours.delete'] = async (b, req, res, me) => {
  await q("delete from hours where id = $1 and (coach_id = $2 or $3) and created > now() - interval '21 days'", [int(b.id), me.id, me.role === 'admin']);
  return A.bootstrap(b, req, res, me);
};

A['feedback.add'] = async (b) => { // anonymous on purpose: nothing about the sender is stored
  const m = clean(b.message, 3000); if (m.length < 3) throw bad('Write a little more.');
  await q('insert into feedback (topic, message) values ($1, $2)', [clean(b.topic, 60), m]);
  return { ok: true };
};

A['sub.add'] = async (b, req, res, me) => {
  const d = day(b.day), club = clean(b.club, 40); if (!d || !CLUBS.includes(club)) throw bad('Pick a club and date');
  await q('insert into subs (coach_id, club, day, note) values ($1,$2,$3,$4)', [me.id, club, d, clean(b.note, 300)]);
  return A.bootstrap(b, req, res, me);
};
A['sub.claim'] = async (b, req, res, me) => {
  const [s] = await q("update subs set status = 'claimed', claimed_by = $1 where id = $2 and status = 'open' and coach_id <> $1 returning club, day::text as day", [me.id, int(b.id)]);
  if (!s) throw bad('Someone already took that one.');
  mail('info@backyardchessclub.com', `Sub claimed: ${s.club} ${s.day}`, `<p>${esc(me.name)} will cover ${esc(s.club)} on ${esc(s.day)}. Approve it in the coaches portal.</p>`).catch(() => {});
  return A.bootstrap(b, req, res, me);
};
A['sub.cancel'] = async (b, req, res, me) => {
  await q("update subs set status = 'cancelled' where id = $1 and (coach_id = $2 or $3)", [int(b.id), me.id, me.role === 'admin']);
  return A.bootstrap(b, req, res, me);
};

A['incident.add'] = async (b, req, res, me) => {
  const d = day(b.day), club = clean(b.club, 40), kind = clean(b.kind, 20), desc = clean(b.description, 4000);
  if (!d || !club || !kind || desc.length < 5) throw bad('Fill in the date, club, type and what happened.');
  const row = [me.id, club, d, clean(b.at_time, 20), kind, clean(b.players, 300), desc, clean(b.action, 2000), !!b.parent_notified];
  await q('insert into incidents (coach_id, club, day, at_time, kind, players, description, action, parent_notified) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)', row);
  const GEM = { 'Winter Park': 'Tal', 'Audubon Park': 'Capablanca', 'Windermere': 'Kasparov', 'Dr. Phillips': 'Karpov' }, cn = GEM[club] || club;
  const html = `<h3>${esc(kind)} report: ${esc(cn)}, ${esc(d)}</h3><p><b>Reported by:</b> ${esc(me.name)}<br><b>Players involved:</b> ${esc(row[5]) || '-'}</p><p><b>What happened:</b><br>${esc(desc).replace(/\n/g, '<br>')}</p><p><b>Action taken:</b><br>${esc(row[7]).replace(/\n/g, '<br>') || '-'}</p><p><b>Parent notified:</b> ${row[8] ? 'Yes' : 'No'}</p>`;
  mail('info@backyardchessclub.com', `Incident report (${kind}): ${cn} ${d}`, html).catch(() => {});
  return { ok: true };
};

A['lesson.add'] = async (b, req, res, me) => {
  const title = clean(b.title, 120); if (!title) throw bad('Add a title');
  const link = clean(b.link, 500); if (link && !/^https:\/\//.test(link)) throw bad('Links must start with https://');
  await q('insert into lessons (title, level, day, body, link, created_by) values ($1,$2,$3,$4,$5,$6)', [title, clean(b.level, 40), day(b.day), clean(b.body, 6000), link, me.id]);
  return A.bootstrap(b, req, res, me);
};
A['lesson.delete'] = async (b, req, res, me) => {
  await q('delete from lessons where id = $1 and (created_by = $2 or $3)', [int(b.id), me.id, me.role === 'admin']);
  return A.bootstrap(b, req, res, me);
};

// ---------- admin ----------
const ADMIN = {};
const OWNER_ONLY = new Set(['stats.get', 'invite.get', 'invite.reset', 'coach.list', 'coach.save', 'coach.delete', 'timesheet.report', 'hours.report', 'feedback.list', 'feedback.read', 'incident.list']);
ADMIN['stats.get'] = async (b, req, res, me) => {
  if (!me || String(me.email || '').toLowerCase() !== OWNER) throw bad('Only Coach Kiani can see stats', 403);
  const days = [1, 7, 30, 90, 365].includes(int(b.days)) ? int(b.days) : 30;
  const W = "ts >= now() - ($1 || ' days')::interval";
  const P = [String(days)];
  const one = async (sql) => (await q(sql, P))[0] || {};
  const tot = await one(`select count(*)::int as pageviews, count(distinct sid)::int as visits, count(distinct vid)::int as visitors from site_events where type = 'pv' and ${W}`);
  const ses = await one(`select coalesce(avg(n), 0)::float as pages_per_visit, coalesce(avg(case when n = 1 then 1 else 0 end), 0)::float as bounce, coalesce(avg(secs), 0)::float as avg_secs from (select sid, count(*) as n, extract(epoch from max(ts) - min(ts)) as secs from site_events where type = 'pv' and ${W} group by sid) x`);
  const nw = await one(`select count(*)::int as n from (select vid from site_events where type = 'pv' group by vid having min(ts) >= now() - ($1 || ' days')::interval) x`);
  const grp = (col, where, lim = 12) => q(`select ${col} as k, count(*)::int as pv, count(distinct sid)::int as visits from site_events where ${where} and ${W} group by 1 order by visits desc, pv desc limit ${lim}`, P);
  const daily = await q(`select to_char(date_trunc('day', ts at time zone 'America/New_York'), 'YYYY-MM-DD') as d, count(*)::int as pv, count(distinct sid)::int as visits from site_events where type = 'pv' and ${W} group by 1 order by 1`, P);
  const pages = await grp('path', "type = 'pv'", 15);
  const refs = await q(`select ref, utm_source, count(*)::int as visits from (select distinct on (sid) ref, utm_source from site_events where type = 'pv' and ${W} order by sid, ts) f group by 1, 2`, P);
  const SRC = [[/google\./, 'Google'], [/instagram/, 'Instagram'], [/facebook|fb\.com|^m\.facebook/, 'Facebook'], [/groupme/, 'GroupMe'], [/bing\./, 'Bing'], [/yahoo/, 'Yahoo'], [/duckduckgo/, 'DuckDuckGo'], [/chatgpt|openai/, 'ChatGPT'], [/claude\.ai/, 'Claude'], [/perplexity/, 'Perplexity'], [/lichess/, 'Lichess'], [/mail\.|outlook|gmail/, 'Email'], [/yelp/, 'Yelp'], [/nextdoor/, 'Nextdoor'], [/tiktok/, 'TikTok'], [/youtube/, 'YouTube'], [/squarespace/, 'Old site']];
  const srcMap = {};
  refs.forEach((r) => { const src = r.utm_source ? r.utm_source.replace(/^./, (c) => c.toUpperCase()) : !r.ref ? 'Direct / text link' : ((SRC.find(([re]) => re.test(r.ref)) || [])[1] || r.ref); srcMap[src] = (srcMap[src] || 0) + r.visits; });
  const sources = Object.entries(srcMap).map(([k, visits]) => ({ k, visits })).sort((a, b2) => b2.visits - a.visits).slice(0, 12);
  const devices = await grp('device', "type = 'pv'"), os = await grp('os', "type = 'pv'"), browsers = await grp('browser', "type = 'pv'", 8);
  const cities = await grp("case when city = '' then 'Unknown' else city || coalesce(nullif(', ' || region, ', '), '') end", "type = 'pv'", 12);
  const hours = await q(`select extract(hour from ts at time zone 'America/New_York')::int as h, count(distinct sid)::int as visits from site_events where type = 'pv' and ${W} group by 1 order by 1`, P);
  const weekdays = await q(`select extract(dow from ts at time zone 'America/New_York')::int as d, count(distinct sid)::int as visits from site_events where type = 'pv' and ${W} group by 1 order by 1`, P);
  const clicks = await q(`select label as k, count(*)::int as n from site_events where type = 'click' and ${W} group by 1 order by n desc limit 15`, P);
  const ev = await q(`select type, count(*)::int as n, count(distinct sid)::int as visits, coalesce(sum(amount_cents), 0)::int as cents from site_events where type in ('checkout', 'purchase', 'lead', 'signin', 'search') and ${W} group by 1`, P);
  const E = {}; ev.forEach((e) => { E[e.type] = e; });
  const regVisits = (await one(`select count(distinct sid)::int as n from site_events where type = 'pv' and path like '/register%' and ${W}`)).n || 0;
  const searches = await q(`select lower(label) as k, count(*)::int as n from site_events where type = 'search' and label <> '' and ${W} group by 1 order by n desc limit 12`, P);
  const sales = await q(`select label as k, count(*)::int as n, coalesce(sum(amount_cents), 0)::int as cents from site_events where type = 'purchase' and ${W} group by 1 order by cents desc`, P);
  const [first] = await q('select min(ts)::text as since from site_events');
  return { days, since: first.since, totals: { ...tot, ...ses, new_visitors: nw.n || 0 }, daily, pages, sources, devices, os, browsers, cities, hours, weekdays, clicks, searches, sales,
    funnel: { visits: tot.visits || 0, register_visits: regVisits, checkouts: (E.checkout || {}).visits || 0, purchases: (E.purchase || {}).n || 0, revenue_cents: (E.purchase || {}).cents || 0, leads: (E.lead || {}).n || 0, signins: (E.signin || {}).n || 0 } };
};
ADMIN['invite.get'] = async (b, req, res, me) => {
  if (String(me.email || '').toLowerCase() !== OWNER) throw bad('Only Coach Kiani can invite coaches', 403);
  return { link: SITE + '/coach#join=' + await inviteCode(!!b.reset) };
};
ADMIN['coach.list'] = async () => ({ coaches: (await q('select id, email, name, role, clubs, club_roles, active, phone, venmo, shirt, hoodie from coaches order by active desc, name')).map((c) => ({ ...c, clubs: c.clubs ? c.clubs.split('|') : [], club_roles: (() => { try { return JSON.parse(c.club_roles || '{}'); } catch (e) { return {}; } })() })) });
ADMIN['coach.save'] = async (b) => {
  const email = clean(b.email, 120).toLowerCase(), name = clean(b.name, 60);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name) throw bad('Name and a valid email are required');
  const pk = clubPicks(b), clubs = pk.clubs;
  const role = b.role === 'admin' ? 'admin' : 'coach';
  if (int(b.id)) await q('update coaches set email = $1, name = $2, role = $3, clubs = $4, active = $5, club_roles = $6 where id = $7', [email, name, role, clubs, b.active !== false, pk.roles, int(b.id)]);
  else await q('insert into coaches (email, name, role, clubs, club_roles) values ($1,$2,$3,$4,$5) on conflict (email) do update set name = excluded.name, role = excluded.role, clubs = excluded.clubs, club_roles = excluded.club_roles, active = true', [email, name, role, clubs, pk.roles]);
  if (b.active === false && int(b.id)) await q('delete from sessions where coach_id = $1', [int(b.id)]);
  return ADMIN['coach.list']();
};
// delete a coach who has no work on record (hours, timesheets, subs, incidents); anyone with history gets deactivated instead
ADMIN['coach.delete'] = async (b, req, res, me) => {
  const id = int(b.id); if (!id) throw bad('Pick a coach');
  if (id === me.id) throw bad('You can’t delete your own account');
  const [c] = await q('select role from coaches where id = $1', [id]); if (!c) return ADMIN['coach.list']();
  if (c.role === 'admin') throw bad('Change their role to Coach before deleting');
  const [u] = await q('select (select count(*) from hours where coach_id = $1) + (select count(*) from timesheets where coach_id = $1) + (select count(*) from subs where coach_id = $1 or claimed_by = $1) + (select count(*) from incidents where coach_id = $1) as n', [id]);
  if (Number(u.n) > 0) throw bad('This coach has hours, subs or reports on record. Uncheck Active instead so their history stays.');
  await tx([['delete from sessions where coach_id = $1', [id]], ['delete from logins where coach_id = $1', [id]], ['update lessons set created_by = null where created_by = $1', [id]], ['delete from coaches where id = $1', [id]]]);
  return ADMIN['coach.list']();
};
ADMIN['player.save'] = async (b) => {
  const first = clean(b.first, 40); if (!first) throw bad('First name is required');
  const v = [first, clean(b.last, 40), clean(b.club, 40), clean(b.grade, 10), int(b.rating), b.active !== false];
  if (int(b.id)) await q('update players set first=$1, last=$2, club=$3, grade=$4, rating=$5, active=$6 where id=$7', [...v, int(b.id)]);
  else await q('insert into players (first, last, club, grade, rating, active) values ($1,$2,$3,$4,$5,$6)', v);
  return { players: await q('select id, first, last, club, grade, rating, active from players order by active desc, first, last') };
};
ADMIN['player.move'] = async (b, req, res, me) => {
  const club = CLUBS.includes(b.club) ? b.club : ''; if (!club || !int(b.id)) throw bad('Pick a club');
  await q('update players set club = $1 where id = $2', [club, int(b.id)]);
  return A.bootstrap(b, req, res, me);
};
ADMIN['uscf.refresh'] = async (b, req, res, me) => {
  const sid = int(b.section_id);
  const ids = sid ? (await q('select player_id from section_players where section_id = $1 and not withdrawn', [sid])).map((r) => r.player_id) : [];
  const r = await require('./_uscf').refresh(q, 40, ids.slice(0, 40));
  return { ...r, ...(sid ? await loadSection(sid) : {}) };
};
ADMIN['player.list'] = async () => ({ players: await q('select id, first, last, club, grade, rating, active from players order by active desc, first, last') });
ADMIN['section.list'] = async () => ({ sections: await q('select s.*, (select count(*) from section_players sp where sp.section_id = s.id and not sp.withdrawn)::int as players, (select count(*) from rounds r where r.section_id = s.id)::int as rounds from sections s order by status, sort, session desc, name') });
ADMIN['section.save'] = async (b) => {
  const name = clean(b.name, 60); if (!name) throw bad('Name the section');
  const club = CLUBS.includes(b.club) ? b.club : '';
  const v = [name, clean(b.session, 40), club, b.kind === 'oneday' ? 'oneday' : 'ladder', int(b.rounds_planned), b.status === 'done' ? 'done' : 'active',
    ['half_first', 'zero', 'half_all'].includes(b.absent_rule) ? b.absent_rule : 'half_first', num(b.bye_points) === 0.5 ? 0.5 : 1, b.public !== false, int(b.sort) || 0];
  let id = int(b.id);
  if (id) await q('update sections set name=$1, session=$2, club=$3, kind=$4, rounds_planned=$5, status=$6, absent_rule=$7, bye_points=$8, public=$9, sort=$10 where id=$11', [...v, id]);
  else id = (await q('insert into sections (name, session, club, kind, rounds_planned, status, absent_rule, bye_points, public, sort) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id', v))[0].id;
  if (Array.isArray(b.player_ids)) {
    const ids = b.player_ids.map(int).filter(Boolean);
    const cur = (await q('select player_id from section_players where section_id = $1', [id])).map((r) => r.player_id);
    const ops = [];
    ids.filter((p) => !cur.includes(p)).forEach((p) => ops.push(['insert into section_players (section_id, player_id) values ($1,$2) on conflict do nothing', [id, p]]));
    cur.forEach((p) => ops.push(['update section_players set withdrawn = $1 where section_id = $2 and player_id = $3', [!ids.includes(p), id, p]]));
    if (ops.length) await tx(ops);
  }
  return ADMIN['section.list']();
};
ADMIN['section.delete'] = async (b) => {
  const id = int(b.id);
  const r = await q('select 1 from rounds where section_id = $1 limit 1', [id]);
  if (r.length) throw bad('This section has rounds. Mark it Done instead.');
  await tx([['delete from section_players where section_id = $1', [id]], ['delete from sections where id = $1', [id]]]);
  return ADMIN['section.list']();
};
ADMIN['timesheet.report'] = async (b, req, res, me) => {
  if (!me || String(me.email || '').toLowerCase() !== OWNER) throw bad('Only Coach Kiani can see timesheets', 403);
  const end = day(b.period_end); if (!end || !isPeriodEnd(end)) throw bad('Pick a pay period');
  const start = periodStart(end), last = periodLast(end);
  const coaches = await q('select c.id, c.name, t.submitted_at::text as submitted_at from coaches c left join timesheets t on t.coach_id = c.id and t.period_end = $1 where c.active order by c.name', [end]);
  const rows = await q('select coach_id, day::text as day, club, hours, note from hours where day between $1 and $2 order by day', [start, last]);
  return { period_end: end, start, last, coaches: coaches.map((c) => ({ ...c, entries: rows.filter((r) => r.coach_id === c.id).map((r) => ({ day: r.day, club: r.club, hours: Number(r.hours), note: r.note })) })) };
};
ADMIN['hours.report'] = async (b, req, res, me) => {
  if (!me || String(me.email || '').toLowerCase() !== OWNER) throw bad('Only Coach Kiani can see hours', 403);
  const from = day(b.from) || '2000-01-01', to = day(b.to) || '2100-01-01';
  const rows = await q('select h.id, h.day::text as day, h.club, h.role, h.hours, h.note, c.name as coach, c.id as coach_id from hours h join coaches c on c.id = h.coach_id where h.day between $1 and $2 order by h.day desc, c.name', [from, to]);
  rows.forEach((r) => { r.hours = Number(r.hours); });
  return { rows };
};
ADMIN['feedback.list'] = async () => ({ feedback: await q('select id, created::text as created, topic, message, read from feedback order by created desc limit 200') });
ADMIN['feedback.read'] = async (b) => { await q('update feedback set read = true where id = $1', [int(b.id)]); return ADMIN['feedback.list'](); };
ADMIN['incident.list'] = async () => ({ incidents: await q('select i.*, i.day::text as day, i.created::text as created, c.name as coach from incidents i join coaches c on c.id = i.coach_id order by i.day desc, i.id desc limit 200') });
ADMIN['sub.approve'] = async (b, req, res, me) => { await q("update subs set status = 'approved' where id = $1 and status = 'claimed'", [int(b.id)]); return A.bootstrap(b, req, res, me); };

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('X-Robots-Tag', 'noindex');
  const send = (status, obj) => { res.statusCode = status; res.end(JSON.stringify(obj)); };
  if (req.method !== 'POST') return send(405, { error: 'POST only' });
  // same-site requests only
  const origin = req.headers.origin || '';
  if (origin && !/^https:\/\/(www\.)?backyardchessclub\.com$|^https:\/\/backyard-chess-site[\w-]*\.vercel\.app$|^http:\/\/localhost(:\d+)?$/.test(origin)) return send(403, { error: 'Forbidden' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};
  try {
    await migrate();
    const action = String(b.action || '');
    if (action === 'login' || action === 'verify' || action === 'logout' || action === 'join') return send(200, await A[action](b, req, res));
    const me = await sessionCoach(req);
    if (!me) return send(401, { error: 'Please sign in' });
    if (action === 'me') return send(200, { me: pub(me) });
    if (A[action]) return send(200, await A[action](b, req, res, me));
    if (ADMIN[action]) {
      if (me.role !== 'admin') return send(403, { error: 'Only Coach Kiani can do that' });
      // business and team info (stats, revenue, hours, coach contacts, invites, feedback, incidents) is for Coach Kiani's own account only, even for other admins
      if (OWNER_ONLY.has(action) && String(me.email || '').toLowerCase() !== OWNER) return send(403, { error: 'Only Coach Kiani can do that' });
      return send(200, await ADMIN[action](b, req, res, me));
    }
    return send(400, { error: 'Unknown action' });
  } catch (e) {
    send(e.status || 500, { error: e.status ? e.message : 'Something went wrong. Try again.' });
    if (!e.status) console.error(e);
  }
};
module.exports._A = A; module.exports._ADMIN = ADMIN;
