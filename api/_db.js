// Postgres over Neon's HTTP endpoint (no npm dependencies). DATABASE_URL comes from the Vercel Neon integration.
// q(sql, params) -> rows ; tx([[sql, params], ...]) -> [rows, ...] in one transaction.

const crypto = require('crypto');

const CONN = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
let testDb = null; // local tests inject a PGlite instance

const TYPES = { 16: 'bool', 20: 'int', 21: 'int', 23: 'int', 700: 'num', 701: 'num', 1700: 'num', 114: 'json', 3802: 'json' };
function parseVal(v, t) {
  if (v == null) return null;
  switch (TYPES[t]) {
    case 'bool': return v === 't' || v === true || v === 'true';
    case 'int': return parseInt(v, 10);
    case 'num': return Number(v);
    case 'json': return typeof v === 'string' ? JSON.parse(v) : v;
    default: return v;
  }
}
function parseResult(r) {
  const f = r.fields || [];
  return (r.rows || []).map((row) => {
    const o = {};
    f.forEach((fd, i) => { const v = Array.isArray(row) ? row[i] : row[fd.name]; o[fd.name] = parseVal(v, fd.dataTypeID); });
    return o;
  });
}

function endpoint() {
  const u = new URL(CONN.replace(/^postgres(ql)?:/, 'https:'));
  return 'https://' + u.hostname + '/sql';
}

async function neon(body, batch) {
  const headers = { 'Content-Type': 'application/json', 'Neon-Connection-String': CONN, 'Neon-Raw-Text-Output': 'true', 'Neon-Array-Mode': 'false' };
  if (batch) { headers['Neon-Batch-Isolation-Level'] = 'ReadCommitted'; headers['Neon-Batch-Read-Only'] = 'false'; }
  const r = await fetch(endpoint(), { method: 'POST', headers, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.message || ('db ' + r.status)); e.code = j.code; throw e; }
  return j;
}

async function q(sql, params = []) {
  if (testDb) { const r = await testDb.query(sql, params); return r.rows; }
  if (!CONN) throw Object.assign(new Error('Database not connected yet'), { status: 503 });
  return parseResult(await neon({ query: sql, params }));
}

async function tx(list) {
  if (testDb) {
    return testDb.transaction(async (t) => { const out = []; for (const [s, p] of list) out.push((await t.query(s, p || [])).rows); return out; });
  }
  if (!CONN) throw Object.assign(new Error('Database not connected yet'), { status: 503 });
  const j = await neon({ queries: list.map(([s, p]) => ({ query: s, params: p || [] })) }, true);
  return (j.results || []).map(parseResult);
}

const SCHEMA = `
create table if not exists coaches (id serial primary key, email text unique not null, name text not null, role text not null default 'coach', clubs text not null default '', active boolean not null default true, created timestamptz not null default now());
create table if not exists logins (token_hash text primary key, coach_id int not null, expires timestamptz not null, used boolean not null default false);
create table if not exists sessions (token_hash text primary key, coach_id int not null, expires timestamptz not null, created timestamptz not null default now());
create table if not exists players (id serial primary key, first text not null, last text not null default '', club text not null default '', grade text not null default '', rating int, active boolean not null default true, created timestamptz not null default now());
create table if not exists sections (id serial primary key, name text not null, session text not null default '', club text not null default '', kind text not null default 'ladder', rounds_planned int, status text not null default 'active', absent_rule text not null default 'half_first', bye_points numeric not null default 1, public boolean not null default true, sort int not null default 0, created timestamptz not null default now());
create table if not exists section_players (section_id int not null, player_id int not null, withdrawn boolean not null default false, primary key (section_id, player_id));
create table if not exists rounds (section_id int not null, n int not null, day date, status text not null default 'paired', created timestamptz not null default now(), primary key (section_id, n));
create table if not exists games (id serial primary key, section_id int not null, round int not null, board int not null, white int not null, black int, result text, updated timestamptz not null default now(), updated_by int);
create table if not exists absences (section_id int not null, round int not null, player_id int not null, points numeric not null default 0, primary key (section_id, round, player_id));
create table if not exists attendance (club text not null, day date not null, player_id int not null, present boolean not null, by_coach int, primary key (club, day, player_id));
create table if not exists hours (id serial primary key, coach_id int not null, day date not null, club text not null, role text not null default 'Coach', hours numeric not null default 2, note text not null default '', created timestamptz not null default now());
create table if not exists feedback (id serial primary key, created timestamptz not null default now(), topic text not null default '', message text not null, read boolean not null default false);
create table if not exists subs (id serial primary key, coach_id int not null, club text not null, day date not null, note text not null default '', status text not null default 'open', claimed_by int, created timestamptz not null default now());
create table if not exists incidents (id serial primary key, coach_id int not null, club text not null, day date not null, at_time text not null default '', kind text not null, players text not null default '', description text not null, action text not null default '', parent_notified boolean not null default false, created timestamptz not null default now());
create table if not exists lessons (id serial primary key, title text not null, level text not null default '', day date, body text not null default '', link text not null default '', created_by int, created timestamptz not null default now());
create index if not exists games_section on games (section_id, round);
create table if not exists families (id serial primary key, email text unique not null, name text not null default '', phone text not null default '', sizes text not null default '{}', created timestamptz not null default now(), last_seen timestamptz);
create table if not exists family_kids (id serial primary key, family_id int not null, student text not null, grade text not null default '', club text not null default '', lichess text not null default '', updated timestamptz not null default now());
create table if not exists family_waivers (id serial primary key, family_id int not null, student text not null, club text not null, version text not null, signature text not null, signed_at timestamptz not null default now(), ip text not null default '');
create table if not exists family_codes (email text primary key, code_hash text not null, expires timestamptz not null, tries int not null default 0);
create table if not exists family_sessions (token_hash text primary key, family_id int not null, expires timestamptz not null, created timestamptz not null default now());
create table if not exists family_orders (session_id text primary key, family_id int, email text not null default '', kind text not null default '', amount_cents int not null default 0, summary text not null default '', paid_at timestamptz not null default now());
create index if not exists family_kids_f on family_kids (family_id);
alter table family_kids add column if not exists tee text not null default '';
alter table family_kids add column if not exists hoodie text not null default '';
create index if not exists family_waivers_f on family_waivers (family_id);
create table if not exists registrations (session_id text not null, n int not null, session text not null default '', club text not null default '', day_name text not null default '', student text not null, grade text not null default '', parent text not null default '', email text not null default '', phone text not null default '', missing text not null default '', lichess text not null default '', amount_cents int not null default 0, paid_at timestamptz not null default now(), player_id int, created timestamptz not null default now(), primary key (session_id, n));
create index if not exists registrations_club on registrations (club, session);
create table if not exists site_events (id bigserial primary key, ts timestamptz not null default now(), type text not null, path text not null default '', ref text not null default '', utm_source text not null default '', utm_medium text not null default '', utm_campaign text not null default '', device text not null default '', os text not null default '', browser text not null default '', city text not null default '', region text not null default '', country text not null default '', vid text not null default '', sid text not null default '', label text not null default '', amount_cents int not null default 0);
alter table players add column if not exists uscf_id text;
alter table players add column if not exists uscf_checked timestamptz;
alter table players add column if not exists uscf_note text not null default '';
alter table coaches add column if not exists phone text not null default '';
alter table coaches add column if not exists venmo text not null default '';
alter table coaches add column if not exists shirt text not null default '';
alter table coaches add column if not exists hoodie text not null default '';
alter table coaches add column if not exists club_roles text not null default '{}';
create table if not exists settings (k text primary key, v text not null);
create table if not exists open_players (id serial primary key, created timestamptz not null default now(), event text not null default '', kid boolean not null default true, first text not null, last text not null default '', lichess text not null, city text not null default '', grade text not null default '', parent text not null default '', email text not null);
create unique index if not exists open_players_ev_li on open_players (event, lower(lichess));
create table if not exists typing_runs (id text primary key, u text not null, grade text not null, words text not null, started timestamptz not null default now(), done boolean not null default false);
create table if not exists typing_scores (id bigserial primary key, u text not null, grade text not null, wpm int not null, acc int not null, created timestamptz not null default now());
create index if not exists typing_scores_u on typing_scores (u);
create table if not exists typing_bans (k text primary key, until timestamptz not null);
create table if not exists family_credit_uses (key text primary key, session_id text not null, cents int not null default 0, family_id int, used_at timestamptz not null default now());
create table if not exists rate_hits (k text not null, b text not null, n int not null default 0, win timestamptz not null default now(), primary key (k, b));
create table if not exists timesheets (coach_id int not null, period_end date not null, submitted_at timestamptz not null default now(), primary key (coach_id, period_end));
create index if not exists site_events_ts on site_events (ts);
create index if not exists site_events_type_ts on site_events (type, ts);
update registrations set session = 'Backyard Chess Club · Winter 2026' where session = 'Winter 2026';
update players set club = 'Winter Park', active = true where lower(first) = 'charlotte' and last ilike 'a%' and not exists (select 1 from settings where k = 'fix-anderson-1');
update players set club = 'Audubon Park', active = true where lower(first) = 'sawyer' and last ilike 'a%' and not exists (select 1 from settings where k = 'fix-anderson-1');
insert into players (first, last, club, grade) select 'Charlotte', 'Anderson', 'Winter Park', '4th' where not exists (select 1 from players where lower(first) = 'charlotte' and last ilike 'a%') and not exists (select 1 from settings where k = 'fix-anderson-1');
insert into players (first, last, club, grade) select 'Sawyer', 'Anderson', 'Audubon Park', '6th' where not exists (select 1 from players where lower(first) = 'sawyer' and last ilike 'a%') and not exists (select 1 from settings where k = 'fix-anderson-1');
insert into settings (k, v) values ('fix-anderson-1', '1') on conflict (k) do nothing;
insert into registrations (session_id, n, session, club, day_name, student, grade, parent, amount_cents, player_id) select 'manual-dental-anderson', 1, 'Backyard Chess Club · Winter 2026', 'Winter Park', 'Monday', 'Charlotte Anderson', '4th', 'Anderson family (dental trade)', 0, (select id from players where lower(first) = 'charlotte' and last ilike 'a%' order by active desc, id limit 1) where not exists (select 1 from settings where k = 'dental-reg-1') on conflict (session_id, n) do nothing;
insert into registrations (session_id, n, session, club, day_name, student, grade, parent, amount_cents, player_id) select 'manual-dental-anderson', 2, 'Backyard Chess Club · Winter 2026', 'Audubon Park', 'Tuesday', 'Sawyer Anderson', '6th', 'Anderson family (dental trade)', 0, (select id from players where lower(first) = 'sawyer' and last ilike 'a%' order by active desc, id limit 1) where not exists (select 1 from settings where k = 'dental-reg-1') on conflict (session_id, n) do nothing;
insert into settings (k, v) values ('dental-reg-1', '1') on conflict (k) do nothing;
insert into registrations (session_id, n, session, club, day_name, student, grade, parent, amount_cents, player_id) select 'manual-prepaid-arias', 1, 'Backyard Chess Club · Winter 2026', 'Audubon Park', 'Tuesday', 'Nico Arias', '6th', 'Joy Arias (prepaid last session)', 0, (select id from players where lower(first) = 'nico' and last ilike 'ar%' order by active desc, id limit 1) where not exists (select 1 from settings where k = 'prepaid-reg-1') and not exists (select 1 from registrations where lower(student) like 'nico ar%') on conflict (session_id, n) do nothing;
insert into settings (k, v) values ('prepaid-reg-1', '1') on conflict (k) do nothing;
update players set rating = 1203 where id = (select id from players where lower(first) = 'myron' and upper(left(last, 1)) = 'B' order by active desc, (grade ilike '2%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 487 where id = (select id from players where lower(first) = 'nico' and upper(left(last, 1)) = 'A' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 425 where id = (select id from players where lower(first) = 'krish' and upper(left(last, 1)) = 'D' order by active desc, (grade ilike '5%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 530 where id = (select id from players where lower(first) = 'kyle' and upper(left(last, 1)) = 'W' order by active desc, (grade ilike '3%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 574 where id = (select id from players where lower(first) = 'george' and upper(left(last, 1)) = 'P' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 784 where id = (select id from players where lower(first) = 'lucas' and upper(left(last, 1)) = 'M' order by active desc, (grade ilike '3%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 319 where id = (select id from players where lower(first) = 'reyansh' and upper(left(last, 1)) = 'M' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 738 where id = (select id from players where lower(first) = 'jude' and upper(left(last, 1)) = 'F' order by active desc, (grade ilike '5%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 1081 where id = (select id from players where lower(first) = 'bodhi' and upper(left(last, 1)) = 'H' order by active desc, (grade ilike '7%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 712 where id = (select id from players where lower(first) = 'ayden' and upper(left(last, 1)) = 'A' order by active desc, (grade ilike '7%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 677 where id = (select id from players where lower(first) = 'caroline' and upper(left(last, 1)) = 'W' order by active desc, (grade ilike '4%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 193 where id = (select id from players where lower(first) = 'leela' and upper(left(last, 1)) = 'K' order by active desc, (grade ilike '5%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 211 where id = (select id from players where lower(first) = 'amir' and upper(left(last, 1)) = 'M' order by active desc, (grade ilike '2%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 852 where id = (select id from players where lower(first) = 'dylan' and upper(left(last, 1)) = 'D' order by active desc, (grade ilike '5%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 611 where id = (select id from players where lower(first) = 'penn' and upper(left(last, 1)) = 'C' order by active desc, (grade ilike '7%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 577 where id = (select id from players where lower(first) = 'charlotte' and upper(left(last, 1)) = 'A' order by active desc, (grade ilike '4%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 359 where id = (select id from players where lower(first) = 'angad' and upper(left(last, 1)) = 'P' order by active desc, (grade ilike '5%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 1056 where id = (select id from players where lower(first) = 'zakariya' and upper(left(last, 1)) = 'K' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 241 where id = (select id from players where lower(first) = 'jack' and upper(left(last, 1)) = 'C' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 1082 where id = (select id from players where lower(first) = 'maisie' and upper(left(last, 1)) = 'B' order by active desc, (grade ilike '5%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 1049 where id = (select id from players where lower(first) = 'xander' and upper(left(last, 1)) = 'B' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 1280 where id = (select id from players where lower(first) = 'mihai' and upper(left(last, 1)) = 'H' order by active desc, (grade ilike '4%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 273 where id = (select id from players where lower(first) = 'ari' and upper(left(last, 1)) = 'R' order by active desc, (grade ilike '4%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 941 where id = (select id from players where lower(first) = 'elon' and upper(left(last, 1)) = 'M' order by active desc, (grade ilike '5%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 684 where id = (select id from players where lower(first) = 'sawyer' and upper(left(last, 1)) = 'A' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 1782 where id = (select id from players where lower(first) = 'tristan' and upper(left(last, 1)) = 'S' order by active desc, (grade ilike '12%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 682 where id = (select id from players where lower(first) = 'joseph' and upper(left(last, 1)) = 'H' order by active desc, (grade ilike '7%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 1020 where id = (select id from players where lower(first) = 'shyam' and upper(left(last, 1)) = 'G' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 965 where id = (select id from players where lower(first) = 'ulas' and upper(left(last, 1)) = 'S' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 919 where id = (select id from players where lower(first) = 'boris' and upper(left(last, 1)) = 'E' order by active desc, (grade ilike '7%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 988 where id = (select id from players where lower(first) = 'landon' and upper(left(last, 1)) = 'W' order by active desc, (grade ilike '7%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 772 where id = (select id from players where lower(first) = 'mark' and upper(left(last, 1)) = 'K' order by active desc, (grade ilike '5%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 1003 where id = (select id from players where lower(first) = 'panos' and upper(left(last, 1)) = 'K' order by active desc, (grade ilike '7%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 702 where id = (select id from players where lower(first) = 'viaan' and upper(left(last, 1)) = 'G' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 890 where id = (select id from players where lower(first) = 'knox' and upper(left(last, 1)) = 'W' order by active desc, (grade ilike '7%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 1690 where id = (select id from players where lower(first) = 'gus' and upper(left(last, 1)) = 'B' order by active desc, (grade ilike '8%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 669 where id = (select id from players where lower(first) = 'aarav' and upper(left(last, 1)) = 'M' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 824 where id = (select id from players where lower(first) = 'stowe' and upper(left(last, 1)) = 'F' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 573 where id = (select id from players where lower(first) = 'jackson' and upper(left(last, 1)) = 'G' order by active desc, (grade ilike '5%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 569 where id = (select id from players where lower(first) = 'danny' and upper(left(last, 1)) = 'A' order by active desc, (grade ilike '4%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 962 where id = (select id from players where lower(first) = 'matthew' and upper(left(last, 1)) = 'L' order by active desc, (grade ilike '8%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 615 where id = (select id from players where lower(first) = 'finley' and upper(left(last, 1)) = 'B' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 675 where id = (select id from players where lower(first) = 'grant' and upper(left(last, 1)) = 'B' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 647 where id = (select id from players where lower(first) = 'maverick' and upper(left(last, 1)) = 'L' order by active desc, (grade ilike '6%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
update players set rating = 1070 where id = (select id from players where lower(first) = 'alex' and upper(left(last, 1)) = 'J' order by active desc, (grade ilike '7%') desc, id limit 1) and not exists (select 1 from settings where k = 'nat2026-ratings');
insert into settings (k, v) values ('nat2026-ratings', '1') on conflict (k) do nothing;
update players set club = 'Fischer', active = true where id in (select player_id from registrations where student ilike 'joseph highfield' and session = 'Backyard Chess Club · Winter 2026' and player_id is not null) and not exists (select 1 from settings where k = 'joseph-fischer-1');
update players set club = 'Fischer', active = true where lower(first) = 'joseph' and last ilike 'highfield%' and not exists (select 1 from settings where k = 'joseph-fischer-1');
update registrations set club = 'Baldwin Park', day_name = 'Thursday' where student ilike 'joseph highfield' and session = 'Backyard Chess Club · Winter 2026' and not exists (select 1 from settings where k = 'joseph-fischer-1');
insert into settings (k, v) values ('joseph-fischer-1', '1') on conflict (k) do nothing;
update coaches d set active = false where d.active and lower(trim(d.name)) = 'vikram srivastava'
  and not exists (select 1 from hours h where h.coach_id = d.id) and not exists (select 1 from timesheets t where t.coach_id = d.id)
  and exists (select 1 from coaches k where k.id <> d.id and k.active and lower(trim(k.name)) = lower(trim(d.name)) and exists (select 1 from timesheets t2 where t2.coach_id = k.id));
`;
let ready = null;
function migrate() {
  if (!ready) ready = (async () => { for (const s of SCHEMA.split(';').map((x) => x.trim()).filter(Boolean)) await q(s); })().catch((e) => { ready = null; throw e; });
  return ready;
}

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const token = () => crypto.randomBytes(32).toString('base64url');

module.exports = { q, tx, migrate, sha, token, connected: () => !!(CONN || testDb), _setTestDb: (d) => { testDb = d; ready = null; } };
