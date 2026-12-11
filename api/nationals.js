// Live Nationals tracker for the Results tab on /nationals.
// POST /api/nationals {first, last, grade, school, round, result} -> a parent or kid reports one round.
//   Only kids on the Nationals Suite roster (SUITE_ROSTER) can be reported. Reporting the same round again replaces it.
// GET  /api/nationals -> live individual standings by grade + team standings by school and grade.
//   Kids are shown as first name + last initial. Team score = top 3 scores from the same school AND grade (US Chess K-12 rule).
const { q, connected } = require('./_db');
const { findRoster } = require('./suite-check');
const lim = require('./_limit');

const EVENT = 'nationals-2026';
const ROUNDS = 7;
const TEAM_SIZE = 3;
const GRADES = ['K', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
const RESULTS = { win: 1, draw: 0.5, loss: 0, bye: 0.5 };

const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const schoolKey = (s) => clean(s, 80).toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const show = (raw) => { const p = raw.split(' '); const f = p[0]; const l = p.slice(1).join(' '); return f.charAt(0).toUpperCase() + f.slice(1) + (l ? ' ' + l.charAt(0).toUpperCase() + '.' : ''); };

let made = null;
function table() {
  if (!made) made = q(`create table if not exists nat_results (
    event text not null, kid text not null, round int not null, points numeric not null, result text not null,
    grade text not null, school text not null, updated timestamptz not null default now(), primary key (event, kid, round))`).catch((e) => { made = null; throw e; });
  return made;
}

async function standings() {
  const rows = await q('select kid, round, points, result, grade, school, updated from nat_results where event = $1 order by updated', [EVENT]);
  const kids = {};
  for (const r of rows) {
    const k = kids[r.kid] || (kids[r.kid] = { name: show(r.kid), rounds: {}, grade: r.grade, school: r.school });
    k.rounds[r.round] = r.result; k.grade = r.grade; k.school = r.school; // latest report wins for grade and school
  }
  const players = Object.values(kids).map((k) => {
    const score = Object.values(k.rounds).reduce((t, res) => t + (RESULTS[res] || 0), 0);
    return { name: k.name, grade: k.grade, school: k.school, score, played: Object.keys(k.rounds).length,
      rounds: Array.from({ length: ROUNDS }, (_, i) => k.rounds[i + 1] || '') };
  });
  const teamsMap = {};
  for (const p of players) {
    const key = p.grade + '|' + schoolKey(p.school);
    const t = teamsMap[key] || (teamsMap[key] = { school: p.school, grade: p.grade, kids: [] });
    t.kids.push(p);
  }
  const teams = Object.values(teamsMap).filter((t) => t.kids.length >= 2).map((t) => {
    const top = t.kids.slice().sort((a, b) => b.score - a.score);
    return { school: t.school, grade: t.grade, score: top.slice(0, TEAM_SIZE).reduce((s, p) => s + p.score, 0),
      players: top.map((p) => ({ name: p.name, score: p.score, counts: top.indexOf(p) < TEAM_SIZE })) };
  });
  const gi = (g) => GRADES.indexOf(g);
  players.sort((a, b) => gi(a.grade) - gi(b.grade) || b.score - a.score || a.name.localeCompare(b.name));
  teams.sort((a, b) => gi(a.grade) - gi(b.grade) || b.score - a.score || a.school.localeCompare(b.school));
  const seen = {};
  const schools = players.map((p) => p.school).filter((x) => { const k = schoolKey(x); if (seen[k]) return false; seen[k] = 1; return true; }).sort();
  return { updated: rows.length ? rows[rows.length - 1].updated : null, rounds: ROUNDS, teamSize: TEAM_SIZE, players, teams, schools };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const send = (code, o) => { res.statusCode = code; res.end(JSON.stringify(o)); };
  if (!connected()) return send(503, { error: 'Live results are not connected yet.' });
  try {
    await table();
    if (req.method === 'GET') return send(200, await standings());
    if (req.method !== 'POST') return send(405, {});
    if (!(await lim.allow(req, 'natres', 60, 3600))) return lim.tooMany(res, true);
    let b = req.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    b = b || {};
    const first = clean(b.first, 60), last = clean(b.last, 60), school = clean(b.school, 80);
    const grade = clean(b.grade, 3).toUpperCase(), round = parseInt(b.round, 10), result = clean(b.result, 8).toLowerCase();
    if (!first || !last) return send(400, { error: 'Enter your child’s first and last name.' });
    if (!GRADES.includes(grade)) return send(400, { error: 'Choose a grade.' });
    if (!school) return send(400, { error: 'Enter your child’s school.' });
    if (!(round >= 1 && round <= ROUNDS)) return send(400, { error: 'Choose a round.' });
    if (!(result in RESULTS)) return send(400, { error: 'Choose a result.' });
    const kid = findRoster(first, last, 'nationals');
    if (!kid) return send(403, { error: 'We could not find your child on the BYC Nationals list.\nCheck the spelling or ask a coach in Wekiwa 8.' });
    const key = kid.toLowerCase();
    await q(`insert into nat_results (event, kid, round, points, result, grade, school) values ($1,$2,$3,$4,$5,$6,$7)
      on conflict (event, kid, round) do update set points = excluded.points, result = excluded.result, grade = excluded.grade, school = excluded.school, updated = now()`,
    [EVENT, key, round, RESULTS[result], result, grade, school]);
    // keep grade and school the same on every round for this kid
    await q('update nat_results set grade = $3, school = $4 where event = $1 and kid = $2', [EVENT, key, grade, school]);
    return send(200, { ok: true, name: show(key), standings: await standings() });
  } catch (e) {
    return send(e.status || 500, { error: 'Something went wrong. Please try again or tell a coach.' });
  }
};
