// Hourly Lichess refresh for the leaderboard. Run by .github/workflows/lichess.yml.
// Reads assets/lichess-live.json, pulls the Backyard Club team from Lichess, updates ratings, games, play time and peaks,
// and writes the file back. The leaderboard page uses this file when it is newer than the data built into the page.
// Tournament (Swiss) results are not changed here.
import fs from 'node:fs';

const FILE = new URL('../assets/lichess-live.json', import.meta.url);
const TEAM = 'backyard-club';
const UA = { 'User-Agent': 'BackyardChessClub-leaderboard (info@backyardchessclub.com)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, opts = {}, tries = 3) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(url, { ...opts, headers: { ...UA, ...(opts.headers || {}) } });
    if (r.status === 429) { await sleep(61000); continue; }
    if (r.ok) return r;
    if (i === tries - 1) throw new Error(url + ' -> ' + r.status);
    await sleep(3000);
  }
  throw new Error(url + ' failed');
}

const RATED = ['bullet', 'blitz', 'rapid', 'classical', 'puzzle'];
const RUNS = ['storm', 'racer', 'streak'];
function perfsOf(u) {
  const p = {}, P = u.perfs || {};
  for (const k of RATED) { const v = P[k]; if (v && v.games > 0) p[k] = [v.rating, v.games, v.prov ? 1 : 0]; }
  for (const k of RUNS) { const v = P[k]; if (v && v.runs > 0) p[k] = [v.score, v.runs, 0]; }
  return p;
}

const live = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const now = Date.now(), day = now - (now % 86400000);

// 1. team members (newest first), with the date each joined
// full=true returns each member's whole profile (ratings included) in this one request, so we rarely need the batch call below
const team = (await (await get(`https://lichess.org/api/team/${TEAM}/users?full=true`)).text()).trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const joined = new Map(team.map((m) => [String(m.id || m.name).toLowerCase(), m.joinedTeamAt || null]));
// Ziv (jrimo) is a student: move him back to the kids board if he was listed as a coach
{
  const i = (live.coaches || []).findIndex((c) => c.id === 'jrimo');
  if (i >= 0) { (live.kids || (live.kids = [])).push(live.coaches[i]); live.coaches.splice(i, 1); }
}
const coachIds = new Set((live.coaches || []).map((c) => c.id));
const ids = [...new Set([...joined.keys(), ...coachIds])];

// safety: a short or failed member list must never wipe the board
const known = (live.kids || []).length;
if (joined.size < Math.max(20, Math.floor(known * 0.8))) throw new Error(`team list looks incomplete (${joined.size} vs ${known} known); not saving`);

// 2. full profiles: team members come with the team list; only others (e.g. coaches not on the team) need the batch call
const users = new Map();
for (const u of team) if (u && u.id && u.perfs && !u.disabled && !u.closed) users.set(u.id, u);
const missing = ids.filter((id) => !users.has(id));
for (let i = 0; i < missing.length; i += 300) {
  try {
    const r = await get('https://lichess.org/api/users', { method: 'POST', body: missing.slice(i, i + 300).join(','), headers: { 'Content-Type': 'text/plain' } });
    for (const u of await r.json()) if (u && u.id && !u.disabled && !u.closed) users.set(u.id, u);
  } catch (e) { console.log('profiles batch skipped (Lichess busy); keeping last numbers for', missing.length, 'players'); }
  await sleep(4000);
}

function refresh(k) {
  const u = users.get(k.id); if (!u) return false;
  const other = k.p && k.p.other;
  k.u = u.username || k.u; k.p = perfsOf(u); if (other) k.p.other = other;
  if (u.playTime && typeof u.playTime.total === 'number') k.pt = Math.round(u.playTime.total / 3600);
  const pk = k.pk || (k.pk = {});
  for (const perf of RATED) { const v = k.p[perf]; if (v && !v[2] && (!pk[perf] || v[0] > pk[perf][0])) pk[perf] = [v[0], day]; }
  return true;
}

const kids = (live.kids || []).filter((k) => joined.has(k.id)); // drop anyone who left the team
for (const k of kids) refresh(k); // a player Lichess didn't return this hour keeps last hour's numbers
for (const c of live.coaches || []) refresh(c);
const have = new Set([...kids.map((k) => k.id), ...coachIds]);
const added = [];
for (const [id, at] of joined) {
  if (have.has(id) || !users.has(id)) continue;
  const k = { id, u: id, p: {}, w: 0, g: 0, b: null, t: 0, pod: 0, tp: 0, fe: null, since: at || now, pt: 0, pk: {} };
  refresh(k); kids.push(k); added.push(k.u);
}

// 3. Do-Nut Blunder challenge (Puzzle Streak, Dec 22 – Jan 15): only streak runs played during the challenge count.
// Baseline each player's runs the first time we see them; when runs go up, read their daily activity and keep the best
// streak score from challenge days. A new all-time best seen on the profile also counts.
const DNB_START = Date.parse('2026-12-22T05:00:00Z'), DNB_END = Date.parse('2027-01-16T05:00:00Z');
const dnb = live.dnb || (live.dnb = { start: DNB_START, end: DNB_END, base: {}, runs: {}, best: {} });
dnb.start = DNB_START; dnb.end = DNB_END;
if (now <= DNB_END + 2 * 3600000) {
  for (const k of kids) {
    if (coachIds.has(k.id)) continue;
    const s = k.p && k.p.streak; const score = s ? s[0] : 0, runs = s ? s[1] : 0;
    if (!dnb.base[k.id]) { dnb.base[k.id] = [score, runs]; dnb.runs[k.id] = runs; continue; }
    const prev = dnb.runs[k.id] || 0;
    if (runs <= prev) continue;
    let best = (dnb.best[k.id] || [0])[0];
    if (score > dnb.base[k.id][0]) best = Math.max(best, score);
    try {
      const acts = await (await get(`https://lichess.org/api/user/${k.id}/activity`)).json();
      for (const a of acts || []) {
        const t = a && a.interval && a.interval.start;
        const v = a && a.streak && (a.streak.score || a.streak.best);
        if (t && v && t >= DNB_START - 6 * 3600000 && t < DNB_END) best = Math.max(best, v);
      }
    } catch (e) { console.log('activity failed for ' + k.id + ': ' + e.message); }
    dnb.runs[k.id] = runs;
    // everyone who tries is listed (best 0 until a run's score is known); the time is when their best was set
    const had = dnb.best[k.id]; if (!had || best > had[0]) dnb.best[k.id] = [best, now];
    await sleep(2500);
  }
}

live.kids = kids; live.gen = now;
fs.writeFileSync(FILE, JSON.stringify(live));

// After the challenge ends, put the regular leaderboard link image back
if (now > DNB_END) {
  const f = 'leaderboard/index.html';
  try { const h = fs.readFileSync(f, 'utf8'); if (h.includes('og/leaderboard-dnb.jpg')) fs.writeFileSync(f, h.split('og/leaderboard-dnb.jpg').join('og/leaderboard.jpg')); } catch {}
}
console.log(`players ${kids.length}, coaches ${(live.coaches || []).length}, added ${added.join(', ') || 'none'}, left ${known - (kids.length - added.length)}`);
