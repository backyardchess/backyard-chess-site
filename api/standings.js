// Public ladder standings for the Leaderboard tab. GET /api/standings            -> live sections (status active)
//                                                GET /api/standings?section=12 -> one public section (live or finished)
//                                                GET /api/standings?list=1     -> finished public sections, for the archive
const { q, migrate, connected } = require('./_db');
const sw = require('./_swiss');

// kids are shown as first name + last initial
const show = (p) => p.first + (p.last ? ' ' + p.last.trim()[0].toUpperCase() + '.' : '');

async function build(s) {
  const players = await q('select p.id, p.first, p.last, p.rating, sp.withdrawn from section_players sp join players p on p.id = sp.player_id where sp.section_id = $1', [s.id]);
  const rounds = await q('select n, day::text as day, status from rounds where section_id = $1 order by n', [s.id]);
  const games = await q('select round, board, white, black, result from games where section_id = $1 order by round, board', [s.id]);
  const abs = await q('select round, player_id as player, points from absences where section_id = $1', [s.id]);
  abs.forEach((a) => { a.points = Number(a.points); });
  const byePts = Number(s.bye_points);
  const names = {}; players.forEach((p) => { names[p.id] = show(p); });
  const P = players.map((p) => ({ id: p.id, name: names[p.id], rating: 0 }));
  const table = sw.standings(P, games.map((g) => ({ ...g, byePoints: byePts })), abs)
    .filter((r) => !players.find((p) => p.id === r.id && p.withdrawn) || r.played || r.score)
    .map((r) => ({ rank: r.rank, name: r.name, score: r.score, buc1: r.buc1, bucT: r.bucT, rounds: rounds.map((rd) => (r.rounds[rd.n] ? r.rounds[rd.n].code : '')) }));
  const last = rounds[rounds.length - 1];
  const pairings = last ? games.filter((g) => g.round === last.n).map((g) => ({ board: g.board, white: names[g.white], black: g.black == null ? null : names[g.black], result: g.result })) : [];
  return { id: s.id, name: s.name, session: s.session, club: s.club, kind: s.kind, status: s.status, roundsPlanned: s.rounds_planned,
    rounds: rounds.map((r) => ({ n: r.n, day: r.day, status: r.status })), current: last ? { n: last.n, day: last.day, status: last.status, pairings } : null, standings: table };
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  const send = (status, obj, cache) => { res.statusCode = status; res.setHeader('Cache-Control', cache || 'public, s-maxage=30, stale-while-revalidate=300'); res.end(JSON.stringify(obj)); };
  if (!connected()) return send(200, { sections: [], live: false });
  try {
    await migrate();
    const u = new URL(req.url, 'http://x');
    const id = parseInt(u.searchParams.get('section'), 10);
    if (id) {
      const [s] = await q('select * from sections where id = $1 and public', [id]);
      if (!s) return send(404, { error: 'Not found' });
      return send(200, { section: await build(s) });
    }
    if (u.searchParams.get('list')) {
      const rows = await q("select id, name, session, club, kind from sections where public and status = 'done' order by created desc");
      return send(200, { sections: rows }, 'public, s-maxage=300, stale-while-revalidate=3600');
    }
    const live = await q("select * from sections where public and status = 'active' order by sort, club, name");
    const out = [];
    for (const s of live) out.push(await build(s));
    send(200, { sections: out, live: true });
  } catch (e) {
    console.error(e);
    send(200, { sections: [], live: false, error: 'unavailable' }, 'no-store');
  }
};
