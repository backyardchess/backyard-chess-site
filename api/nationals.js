// Live Nationals tracker for the Results tab on /nationals.
// The team room list lives only in the NATIONALS_TEAM environment variable ("First Last;grade;school|..."), never in this public repo.
// GET  /api/nationals -> the team room kids (first name + last initial), each round's result, live player and team standings
//                        and which kids are still missing the current round.
// POST /api/nationals {id, round, result, opp?} -> report one round with taps. result: win | draw | loss | bye | clear. opp = opponent's rating (required for win, loss and draw).
//   Reporting the same round again replaces it; clear removes it (used by Undo).
// Teams: kids from the same school AND the same grade. Team score = top 3 scores (US Chess K-12 Grade Championships rule).
const crypto = require('crypto');
const { q, connected } = require('./_db');
const lim = require('./_limit');

const EVENT = 'nationals-2026';
const ROUNDS = 7;
const TEAM_SIZE = 3;
const GRADES = ['K', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
const RESULTS = { win: 1, draw: 0.5, loss: 0, bye: 0.5 };

const idOf = (name) => crypto.createHash('sha1').update(EVENT + ':' + name.toLowerCase()).digest('hex').slice(0, 10);
const show = (name) => { const p = name.split(' '); return p[0] + (p.length > 1 ? ' ' + p[p.length - 1].charAt(0).toUpperCase() + '.' : ''); };

function team() {
  const kids = String(process.env.NATIONALS_TEAM || '').split('|').map((x) => x.trim()).filter(Boolean).map((x) => {
    const [name, grade, school] = x.split(';').map((s) => String(s || '').replace(/\s+/g, ' ').trim());
    return { id: idOf(name), name: show(name), full: name, grade: String(grade || '').toUpperCase(), school: school || '' };
  }).filter((k) => k.full);
  // kids' own US Chess ratings live only in NATIONALS_RATINGS ("First Last=1078|..."), never in this public repo
  const rt = {};
  String(process.env.NATIONALS_RATINGS || '').split('|').forEach((x) => { const i = x.lastIndexOf('='); if (i > 0) { const r = parseInt(x.slice(i + 1), 10); if (r >= 100 && r <= 3000) rt[x.slice(0, i).replace(/\s+/g, ' ').trim().toLowerCase()] = r; } });
  kids.forEach((k) => { k.rating = rt[k.full.toLowerCase()] || null; });
  // two kids with the same first name and last initial get their full last name
  const count = {}; kids.forEach((k) => { count[k.name] = (count[k.name] || 0) + 1; });
  kids.forEach((k) => { if (count[k.name] > 1) k.name = k.full; });
  return kids;
}

let made = null;
function table() {
  if (!made) made = q(`create table if not exists nat_tracker (
    event text not null, kid text not null, round int not null, result text not null,
    updated timestamptz not null default now(), primary key (event, kid, round))`)
    .then(() => q('alter table nat_tracker add column if not exists opp int'))
    .then(() => q('alter table nat_tracker add column if not exists color text'))
    .catch((e) => { made = null; throw e; });
  return made;
}

// Official US Chess results pasted in by the owner live in NATIONALS_IMPORT (JSON: [{n: roster name, r: round, res, opp, c}]),
// never in this public repo. Each new version is written once and overrides what parents typed for those rounds.
let imported = null;
// official pairing numbers (#), opponent numbers and grades from the import, so the standings read like US Chess's own
let offRaw = null, off = {};
function official() {
  const raw = String(process.env.NATIONALS_IMPORT || '');
  if (raw === offRaw) return off;
  offRaw = raw; off = {};
  let list = []; try { list = JSON.parse(raw); } catch (e) { list = []; }
  (Array.isArray(list) ? list : []).forEach((x) => {
    const k = String(x.n || '').toLowerCase(); if (!k) return;
    const o = off[k] || (off[k] = { pn: null, g: '', r: {} });
    if (x.pn) o.pn = parseInt(x.pn, 10) || null;
    if (x.g) o.g = String(x.g).toUpperCase();
    o.r[parseInt(x.r, 10)] = { res: x.res, on: parseInt(x.on, 10) || null, om: String(x.om || '').slice(0, 40) };
  });
  return off;
}
async function applyImport() {
  const raw = String(process.env.NATIONALS_IMPORT || '').trim();
  if (!raw) return;
  const ver = crypto.createHash('sha1').update(raw).digest('hex').slice(0, 12);
  if (imported === ver) return;
  await q('create table if not exists nat_meta (k text primary key, v text not null)');
  const [m] = await q('select v from nat_meta where k = $1', ['import:' + EVENT]);
  if (m && m.v === ver) { imported = ver; return; }
  let list = [];
  try { list = JSON.parse(raw); } catch (e) { return; }
  // the official standings are the whole picture: clear older rows (including anything parents typed) first
  await q('delete from nat_tracker where event = $1', [EVENT]);
  const ids = {}; team().forEach((k) => { ids[k.full.toLowerCase()] = k.id; });
  for (const x of list) {
    const id = ids[String(x.n || '').toLowerCase()], round = parseInt(x.r, 10), result = String(x.res || '');
    if (!id || !(round >= 1 && round <= ROUNDS) || !(result in RESULTS)) continue;
    const opp = x.opp === 0 ? 0 : (x.opp >= 100 && x.opp <= 3000 ? x.opp : null);
    const color = x.c === 'white' || x.c === 'black' ? x.c : null;
    await q(`insert into nat_tracker (event, kid, round, result, opp, color) values ($1,$2,$3,$4,$5,$6)
      on conflict (event, kid, round) do update set result = excluded.result, opp = coalesce(excluded.opp, nat_tracker.opp), color = coalesce(excluded.color, nat_tracker.color), updated = now()`,
    [EVENT, id, round, result, opp, color]);
  }
  await q('insert into nat_meta (k, v) values ($1, $2) on conflict (k) do update set v = excluded.v', ['import:' + EVENT, ver]);
  imported = ver;
}

async function standings() {
  const roster = team();
  const rows = await q('select kid, round, result, opp, color, updated from nat_tracker where event = $1 order by updated', [EVENT]);
  const res = {}, opp = {}, col = {};
  rows.forEach((r) => { (res[r.kid] || (res[r.kid] = {}))[r.round] = r.result; (opp[r.kid] || (opp[r.kid] = {}))[r.round] = r.opp == null ? null : Number(r.opp); (col[r.kid] || (col[r.kid] = {}))[r.round] = r.color || ''; });
  // current round = the latest round with a played game (win, draw or loss); byes entered ahead of time don't move it
  const current = rows.reduce((m, r) => (r.result === 'bye' ? m : Math.max(m, r.round)), 0) || 1;
  const gi = (g) => { const i = GRADES.indexOf(g); return i < 0 ? 99 : i; };
  const of = official();
  roster.forEach((k) => { const o = of[k.full.toLowerCase()]; if (o && !k.grade && o.g) k.grade = o.g; });
  const kids = roster.map((k) => {
    const mine = res[k.id] || {}, mo = opp[k.id] || {}, mc = col[k.id] || {};
    const rounds = Array.from({ length: ROUNDS }, (_, i) => mine[i + 1] || '');
    // 0 means the opponent was unrated
    const opps = Array.from({ length: ROUNDS }, (_, i) => (mine[i + 1] && mo[i + 1] != null ? mo[i + 1] : null));
    const colors = Array.from({ length: ROUNDS }, (_, i) => (mine[i + 1] && mc[i + 1]) || '');
    const o = of[k.full.toLowerCase()] || { pn: null, r: {} };
    // opponent's pairing number, only while the result still matches the official one
    const onos = rounds.map((r, i) => (r && o.r[i + 1] && o.r[i + 1].res === r ? o.r[i + 1].on : null));
    const onms = rounds.map((r, i) => (r && o.r[i + 1] && o.r[i + 1].res === r ? o.r[i + 1].om || '' : ''));
    return { id: k.id, name: k.name, grade: k.grade, school: k.school, rating: k.rating, pn: o.pn, onos, onms, rounds, opps, colors, score: rounds.reduce((t, r, i) => t + (i < current ? RESULTS[r] || 0 : 0), 0) };
    // byes requested for later rounds count once that round is played, like the official totals
  });
  const byTeam = {};
  kids.forEach((k) => { const key = k.grade + '|' + k.school.toLowerCase(); (byTeam[key] || (byTeam[key] = { school: k.school, grade: k.grade, kids: [] })).kids.push(k); });
  const teams = Object.values(byTeam).filter((t) => t.kids.length >= 3).map((t) => {
    const top = t.kids.slice().sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return { school: t.school, grade: t.grade, score: top.slice(0, TEAM_SIZE).reduce((s, k) => s + k.score, 0),
      players: top.map((k, i) => ({ id: k.id, name: k.name, score: k.score, counts: i < TEAM_SIZE })) };
  }).sort((a, b) => gi(a.grade) - gi(b.grade) || b.score - a.score || a.school.localeCompare(b.school));
  const missing = kids.filter((k) => !k.rounds[current - 1]).map((k) => k.id);
  return { updated: rows.length ? rows[rows.length - 1].updated : null, rounds: ROUNDS, teamSize: TEAM_SIZE, current, missing,
    kids: kids.sort((a, b) => a.name.localeCompare(b.name)), teams };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const send = (code, o) => { res.statusCode = code; res.end(JSON.stringify(o)); };
  if (!connected()) return send(503, { error: 'Live results are not connected yet.' });
  try {
    await table();
    await applyImport().catch(() => {});
    if (req.method === 'GET') return send(200, await standings());
    // results now come only from the official US Chess standings, so parents no longer report rounds
    return send(405, { error: 'Results come from the official US Chess standings.' });
    if (req.method !== 'POST') return send(405, {});
    // the whole team room can share one hotel wifi address, so the limit is generous
    if (!(await lim.allow(req, 'natres', 1500, 3600))) return lim.tooMany(res, true);
    let b = req.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    b = b || {};
    const id = String(b.id || ''), round = parseInt(b.round, 10), result = String(b.result || '').toLowerCase();
    let o = parseInt(String(b.opp == null ? '' : b.opp).replace(/\D/g, ''), 10);
    let c = String(b.color || '').toLowerCase(); c = c === 'white' || c === 'black' ? c : null; // color played (optional)
    o = String(b.opp || '').toLowerCase() === 'unrated' ? 0 : (o >= 100 && o <= 3000 ? o : null); // opponent rating (0 = unrated), required below for win, loss and draw
    const kid = team().find((k) => k.id === id);
    if (!kid) return send(400, { error: 'Tap your name first.' });
    if (!(round >= 1 && round <= ROUNDS)) return send(400, { error: 'Tap a round.' });
    if ((result === 'win' || result === 'loss' || result === 'draw') && o === null) return send(400, { error: 'Enter your opponent’s rating first.' });
    if (result === 'clear') await q('delete from nat_tracker where event = $1 and kid = $2 and round = $3', [EVENT, id, round]);
    else if (result in RESULTS) {
      await q(`insert into nat_tracker (event, kid, round, result, opp, color) values ($1,$2,$3,$4,$5,$6)
        on conflict (event, kid, round) do update set result = excluded.result, opp = coalesce(excluded.opp, nat_tracker.opp), color = coalesce(excluded.color, nat_tracker.color), updated = now()`, [EVENT, id, round, result, o, c]);
    } else return send(400, { error: 'Tap a result.' });
    return send(200, { ok: true, standings: await standings() });
  } catch (e) {
    return send(e.status || 500, { error: 'Something went wrong. Please try again or tell a coach.' });
  }
};
