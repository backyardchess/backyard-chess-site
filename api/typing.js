// TypePhoon: a TypeRacer-style typing race for BYC kids and coaches, ranked by words per minute.
// POST {action:'start', u, grade}  -> {run, words}      the server picks a fixed passage and starts its clock
// POST {action:'finish', run, typed:[...], errors, ms} -> {wpm, acc, best, rank, of}   typed must be the whole passage
// GET                                -> {top:[...10]}   best score per player (kids and coaches), runs at 80%+ accuracy
// Players type their first name (older scores used Lichess usernames and still link to their player card). WPM is worked out on the server
// from the words it handed out and the time it measured, so a page can't just send a number.
const crypto = require('crypto');
const { q, migrate, connected } = require('./_db');
const { GRADES, words } = require('./_typing_words');
const { isBad } = require('./_clean');

const MIN_ACC = 80;
let kidsCache = { at: 0, map: null };
async function kids(req) {
  if (kidsCache.map && Date.now() - kidsCache.at < 10 * 60 * 1000) return kidsCache.map;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const r = await fetch(`https://${host}/assets/lichess-live.json`, { cache: 'no-store' });
  const j = await r.json();
  const map = new Map([...(j.kids || []), ...(j.coaches || [])].map((k) => [String(k.u || k.id).toLowerCase(), k.u || k.id]));
  kidsCache = { at: Date.now(), map };
  return map;
}
const bad = (m, status = 400) => Object.assign(new Error(m), { status });

// names shown on the board (the Coach tag shows after a coach's name): coaches by override, kids by the name on their BYC registration (first name + last initial)
const NAME_OVERRIDE = { xxnarcissus: 'Kiani', ihaveamoose: 'Nyle', jrimo: 'Ziv' };
let namesCache = { at: 0, map: null };
const lich = (v) => String(v || '').trim().replace(/^https?:\/\/(www\.)?lichess\.org\/(@\/)?/i, '').replace(/^@/, '').split(/[\/?#\s]/)[0].toLowerCase();
const short = (full) => { const p = String(full || '').trim().split(/\s+/).filter(Boolean); if (!p.length) return ''; const f = p[0][0].toUpperCase() + p[0].slice(1); return p.length > 1 ? f + ' ' + p[p.length - 1][0].toUpperCase() + '.' : f; };
async function names() {
  if (namesCache.map && Date.now() - namesCache.at < 5 * 60 * 1000) return namesCache.map;
  const map = new Map();
  try {
    const rows = await q("select lichess, student from family_kids where lichess <> '' union all select lichess, student from registrations where lichess <> ''");
    for (const r of rows) { const k = lich(r.lichess); if (k && !map.has(k)) map.set(k, short(r.student)); }
  } catch (e) {}
  for (const [k, v] of Object.entries(NAME_OVERRIDE)) map.set(k, v);
  namesCache = { at: Date.now(), map };
  return map;
}

async function board(req) {
  let team = new Map(); try { if (req) team = await kids(req); } catch (e) {}
  const best = await q(`select distinct on (u) u, wpm, acc, grade from typing_scores where acc >= $1 order by u, wpm desc, acc desc, created`, [MIN_ACC]);
  const latestGrade = new Map((await q('select distinct on (u) u, grade from typing_scores order by u, created desc')).map((r) => [r.u, r.grade]));
  const nm = await names();
  const rows = best.map((r) => ({ u: r.u, n: nm.get(String(r.u).toLowerCase()) || r.u, l: team.has(String(r.u).toLowerCase()) ? 1 : 0, wpm: r.wpm, acc: r.acc, grade: latestGrade.get(r.u) || r.grade })).sort((a, b) => b.wpm - a.wpm || b.acc - a.acc);
  // one row per player: an old Lichess-username entry and a first-name entry with the same name keep only the best score
  const seen = new Map(), uniq = [];
  for (const r of rows) { const k = String(r.n).trim().toLowerCase(); const prev = seen.get(k); if (prev) { if (r.l) prev.l = 1; continue; } seen.set(k, r); uniq.push(r); }
  return { rows: uniq, top: uniq.slice(0, 10) };
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  const send = (status, obj) => { res.statusCode = status; res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(obj)); };
  if (!connected()) return send(503, { error: 'TypePhoon is warming up. Try again in a minute.' });
  try {
    await migrate();
    if (req.method === 'GET') { const b = await board(req); return send(200, { top: b.top, players: b.rows.length }); }
    if (req.method !== 'POST') return send(405, { error: 'POST only' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

    if (b.action === 'start') {
      // anyone who types a curse word, slur or mean word as a name is locked out of TypePhoon for 10 minutes
      const who = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
      const [ban] = await q('select extract(epoch from until - now()) as left from typing_bans where k = $1 and until > now()', [who]);
      if (ban) return send(403, { banned: true, left: Math.ceil(Number(ban.left)), error: 'TypePhoon is locked on this device for a few minutes.' });
      const raw = String(b.u || '').trim().slice(0, 60);
      // first name only: letters (plus a space, hyphen or apostrophe), shown on the board as typed with a capital first letter
      const clean = raw.replace(/\s+/g, ' ').slice(0, 20);
      if (isBad(clean)) {
        await q("insert into typing_bans (k, until) values ($1, now() + interval '10 minutes') on conflict (k) do update set until = excluded.until", [who]);
        return send(403, { banned: true, left: 600, error: 'That name isn’t allowed at Backyard Chess. TypePhoon is locked for 10 minutes.' });
      }
      if (!/^[A-Za-z][A-Za-z '\-]{0,19}$/.test(clean)) throw bad('Type your first name using letters only.');
      const u = clean.split(' ').map((w) => w ? w[0].toUpperCase() + w.slice(1) : w).join(' ');
      const grade = GRADES.includes(b.grade) ? b.grade : '';
      if (!grade) throw bad('Pick your grade first.');
      const [busy] = await q("select 1 from typing_runs where u = $1 and started > now() - interval '2 seconds'", [u]);
      if (busy) throw bad('One round at a time. Try again in a few seconds.', 429);
      await q("delete from typing_runs where started < now() - interval '1 day'");
      const run = crypto.randomBytes(12).toString('hex'); const pick = words(grade, b.seen); const w = pick.w;
      await q('insert into typing_runs (id, u, grade, words) values ($1,$2,$3,$4)', [run, u, grade, w.join(' ')]);
      return send(200, { run, u, words: w, pid: pick.id });
    }

    if (b.action === 'finish') {
      const [r] = await q("select id, u, grade, words, extract(epoch from now() - started) as secs, done from typing_runs where id = $1", [String(b.run || '')]);
      if (!r || r.done) throw bad('That round already ended. Start a new one.');
      const secs = Number(r.secs);
      if (secs > 30 * 60) throw bad('That passage timed out. Get a new one.');
      const want = r.words.split(' '); const typed = Array.isArray(b.typed) ? b.typed.map((x) => String(x)) : [];
      if (typed.length !== want.length || typed.some((t, i) => t !== want[i])) throw bad('Finish the whole passage first.');
      // time: the page's clock from the first key, never longer than the server's own clock allows
      const ms = Math.min(Math.max(1000, parseInt(b.ms, 10) || secs * 1000), secs * 1000 + 1500);
      const chars = want.join(' ').length;
      const wpm = Math.round(chars / 5 / (ms / 60000));
      if (wpm > 250) throw bad('That was too fast to count. Try again!');
      await q('update typing_runs set done = true where id = $1', [r.id]);
      const errors = Math.max(0, Math.min(5000, parseInt(b.errors, 10) || 0));
      const acc = Math.round((chars / (chars + errors)) * 100);
      if (chars) await q('insert into typing_scores (u, grade, wpm, acc) values ($1,$2,$3,$4)', [r.u, r.grade, wpm, acc]);
      const bd = await board(req);
      const me = bd.rows.findIndex((x) => x.u === r.u);
      return send(200, { u: r.u, grade: r.grade, wpm, acc, counted: acc >= MIN_ACC, minAcc: MIN_ACC, best: me >= 0 ? bd.rows[me].wpm : 0,
        rank: me >= 0 ? me + 1 : 0, of: bd.rows.length });
    }
    throw bad('Unknown action');
  } catch (e) {
    return send(e.status || 500, { error: e.status ? e.message : 'Something went wrong. Try again.' });
  }
};
