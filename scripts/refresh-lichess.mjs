// Hourly Lichess refresh for the leaderboard. Run by .github/workflows/lichess.yml.
// Reads assets/lichess-live.json, pulls the Backyard Club team from Lichess, updates ratings, games, play time and peaks,
// and writes the file back. The leaderboard page uses this file when it is newer than the data built into the page.
// Tournament (Swiss) results are not changed here.
import fs from 'node:fs';

const FILE = new URL('../assets/lichess-live.json', import.meta.url);
const TEAM = 'backyard-club';
const UA = { 'User-Agent': 'BackyardChessClub-leaderboard (info@backyardchessclub.com)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, opts = {}, tries = 4) {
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
const team = (await (await get(`https://lichess.org/api/team/${TEAM}/users`)).text()).trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const joined = new Map(team.map((m) => [String(m.id || m.name).toLowerCase(), m.joinedTeamAt || null]));
const coachIds = new Set((live.coaches || []).map((c) => c.id));
const ids = [...new Set([...joined.keys(), ...coachIds])];

// safety: a short or failed member list must never wipe the board
const known = (live.kids || []).length;
if (joined.size < Math.max(20, Math.floor(known * 0.8))) throw new Error(`team list looks incomplete (${joined.size} vs ${known} known); not saving`);

// 2. full profiles, 300 at a time
const users = new Map();
for (let i = 0; i < ids.length; i += 300) {
  const r = await get('https://lichess.org/api/users', { method: 'POST', body: ids.slice(i, i + 300).join(','), headers: { 'Content-Type': 'text/plain' } });
  for (const u of await r.json()) if (u && u.id && !u.disabled && !u.closed) users.set(u.id, u);
  await sleep(1500);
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

const kids = (live.kids || []).filter((k) => joined.has(k.id) && refresh(k)); // drop anyone who left the team
for (const c of live.coaches || []) refresh(c);
const have = new Set([...kids.map((k) => k.id), ...coachIds]);
const added = [];
for (const [id, at] of joined) {
  if (have.has(id) || !users.has(id)) continue;
  const k = { id, u: id, p: {}, w: 0, g: 0, b: null, t: 0, pod: 0, tp: 0, fe: null, since: at || now, pt: 0, pk: {} };
  refresh(k); kids.push(k); added.push(k.u);
}

live.kids = kids; live.gen = now;
fs.writeFileSync(FILE, JSON.stringify(live));
console.log(`players ${kids.length}, coaches ${(live.coaches || []).length}, added ${added.join(', ') || 'none'}, left ${known - (kids.length - added.length)}`);
