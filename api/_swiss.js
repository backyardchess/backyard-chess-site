// BYC Swiss engine: standings, tiebreaks and pairings. Pure functions, no I/O.
//
// players: [{ id, name, rating }]           everyone in the section (withdrawn ones too)
// games:   [{ round, white, black, result }] black null = pairing bye; result '1-0' | '0-1' | '1/2' | '1F' | '0F' | 'bye' | null (not played yet)
// absences:[{ round, player, points }]      not paired that round (0 or 0.5 points)
//
// Results: '1F' = white wins by forfeit, '0F' = black wins by forfeit (no game played, not counted for colors/rematches).

const pts = (res, asWhite) => {
  if (res === '1-0' || res === '1F') return asWhite ? 1 : 0;
  if (res === '0-1' || res === '0F') return asWhite ? 0 : 1;
  if (res === '1/2') return 0.5;
  return 0;
};

function tally(players, games, absences, uptoRound) {
  const S = {};
  players.forEach((p) => { S[p.id] = { id: p.id, name: p.name, rating: p.rating || 0, score: 0, opps: [], colors: [], byes: 0, rounds: {}, played: 0, wins: 0 }; });
  games.forEach((g) => {
    if (uptoRound && g.round > uptoRound) return;
    const w = S[g.white]; if (!w) return;
    if (g.black == null) { // pairing bye
      if (g.result === 'bye' || g.result == null) { w.score += g.byePoints != null ? g.byePoints : 1; w.byes++; w.rounds[g.round] = { code: '+BYE' }; }
      return;
    }
    const b = S[g.black]; if (!b) return;
    if (g.result == null) { w.rounds[g.round] = { code: 'W' + g.black, pending: true }; b.rounds[g.round] = { code: 'B' + g.white, pending: true }; return; }
    const forfeit = g.result === '1F' || g.result === '0F';
    const pw = pts(g.result, true), pb = pts(g.result, false);
    w.score += pw; b.score += pb;
    if (!forfeit) { w.opps.push(g.black); b.opps.push(g.white); w.colors.push('W'); b.colors.push('B'); w.played++; b.played++; }
    else { w.forfeitOpps = (w.forfeitOpps || []).concat(g.black); b.forfeitOpps = (b.forfeitOpps || []).concat(g.white); }
    if (pw === 1) w.wins++; if (pb === 1) b.wins++;
    const sym = (p) => (p === 1 ? '+' : p === 0.5 ? '=' : '-');
    w.rounds[g.round] = { code: sym(pw) + 'W' + g.black, f: forfeit };
    b.rounds[g.round] = { code: sym(pb) + 'B' + g.white, f: forfeit };
  });
  absences.forEach((a) => {
    if (uptoRound && a.round > uptoRound) return;
    const s = S[a.player]; if (!s) return;
    s.score += Number(a.points) || 0;
    s.rounds[a.round] = { code: Number(a.points) ? '=ABS' : 'ABS' };
  });
  return S;
}

// Standings with Buchholz Cut 1 and Buchholz total (opponents' scores; unplayed rounds count nothing).
function standings(players, games, absences, opts = {}) {
  const S = tally(players, games, absences, opts.uptoRound);
  const rows = Object.values(S).map((s) => {
    const os = s.opps.map((o) => (S[o] ? S[o].score : 0)).sort((a, b) => a - b);
    const bucT = os.reduce((a, b) => a + b, 0);
    const buc1 = os.length > 1 ? bucT - os[0] : bucT;
    return { ...s, buc1, bucT };
  });
  rows.sort((a, b) => b.score - a.score || b.buc1 - a.buc1 || b.bucT - a.bucT || b.wins - a.wins || b.rating - a.rating || String(a.name).localeCompare(String(b.name)));
  let rank = 0, prev = null;
  rows.forEach((r, i) => {
    const key = [r.score, r.buc1, r.bucT].join('|');
    if (key !== prev) rank = i + 1;
    r.rank = rank; prev = key;
  });
  // replace opponent ids in round codes with that opponent's place number, like a crosstable
  const place = {}; rows.forEach((r, i) => { place[r.id] = i + 1; });
  rows.forEach((r) => {
    Object.keys(r.rounds).forEach((k) => {
      const c = r.rounds[k].code;
      const m = c.match(/^([+=-]?)([WB])(\d+)$/);
      if (m) r.rounds[k] = { ...r.rounds[k], code: m[1] + m[2] + (place[m[3]] || '?'), opp: Number(m[3]) };
    });
  });
  return rows;
}

// colour preference: >0 wants white, <0 wants black. Absolute (|v|>=2) when it would be a third in a row or diff >= 2.
function colourPref(s) {
  const c = s.colors; if (!c.length) return 0;
  const diff = c.filter((x) => x === 'W').length - c.filter((x) => x === 'B').length;
  const last2 = c.slice(-2).join('');
  if (diff >= 1 || last2 === 'WW') return last2 === 'WW' || diff >= 2 ? -2 : -1;
  if (diff <= -1 || last2 === 'BB') return last2 === 'BB' || diff <= -2 ? 2 : 1;
  return c[c.length - 1] === 'W' ? -0.5 : 0.5;
}

// Pair the players in `present` for the next round.
// Returns { pairs: [{ white, black }], bye: id|null }
function pair(players, games, absences, present, opts = {}) {
  const S = tally(players, games, absences);
  const ids = present.filter((id) => S[id]);
  // seed order: score, then rating, then name
  const order = ids.slice().sort((a, b) => S[b].score - S[a].score || S[b].rating - S[a].rating || String(S[a].name).localeCompare(String(S[b].name)));
  const met = (a, b) => S[a].opps.includes(b);
  // Odd field: the pairing bye goes to the lowest-ranked player who has not had one,
  // as long as everyone else can still be paired without a rematch. Nobody gets a second pairing bye
  // unless every player has already had one.
  if (order.length % 2 === 1) {
    const cand = order.slice().reverse();
    const fresh = cand.filter((id) => S[id].byes === 0);
    for (const b of fresh) { const r = pairPool(S, order.filter((id) => id !== b), opts, false); if (r) return { pairs: r, bye: b }; }
    const b = fresh[0] || cand[0];
    return { pairs: pairPool(S, order.filter((id) => id !== b), opts, true), bye: b };
  }
  return { pairs: pairPool(S, order, opts, false) || pairPool(S, order, opts, true), bye: null };
}

// Pair an even list (already in rank order). strict = no rematches; returns null if impossible.
function pairPool(S, pool, opts, allowRematch) {
  const met = (a, b) => S[a].opps.includes(b);
  const n = pool.length;
  const idx = {}; pool.forEach((id, i) => { idx[id] = i; });
  // score groups for "top half vs bottom half" targets
  const groupOf = {}; const groups = {};
  pool.forEach((id) => { const k = S[id].score; (groups[k] = groups[k] || []).push(id); groupOf[id] = k; });
  const target = {}; // ideal opponent index within the whole list
  Object.values(groups).forEach((g) => {
    const h = Math.floor(g.length / 2);
    g.forEach((id, i) => { const j = i < h ? i + h : i - h; target[id] = idx[g[Math.min(j, g.length - 1)]]; });
  });
  const cost = (a, b) => {
    const sd = Math.abs(S[a].score - S[b].score);
    let c = sd * 100 + Math.abs(idx[b] - target[a]);
    const pa = colourPref(S[a]), pb = colourPref(S[b]);
    if (Math.abs(pa) >= 2 && Math.abs(pb) >= 2 && Math.sign(pa) === Math.sign(pb)) c += 60; // both absolutely want the same colour
    else if (pa && pb && Math.sign(pa) === Math.sign(pb)) c += 3;
    return c;
  };
  const used = new Array(n).fill(false);
  const result = [];
  let best = null, bestCost = Infinity, steps = 0;
  const MAX_STEPS = 200000;
  function dfs(acc, total, allowRematch) {
    if (total >= bestCost || steps++ > MAX_STEPS) return;
    let i = used.indexOf(false);
    if (i === -1) { bestCost = total; best = acc.slice(); return; }
    used[i] = true;
    const a = pool[i];
    const cands = [];
    for (let j = i + 1; j < n; j++) if (!used[j]) {
      const b = pool[j];
      const rem = met(a, b);
      if (rem && !allowRematch) continue;
      cands.push([j, cost(a, b) + (rem ? 5000 : 0)]);
    }
    cands.sort((x, y) => x[1] - y[1]);
    for (const [j, c] of cands) {
      used[j] = true; acc.push([a, pool[j]]);
      dfs(acc, total + c, allowRematch);
      acc.pop(); used[j] = false;
      if (best && steps > MAX_STEPS) break;
    }
    used[i] = false;
  }
  dfs(result, 0, allowRematch);
  if (!best) return null;
  const pairs = (best || []).map(([a, b]) => {
    const pa = colourPref(S[a]), pb = colourPref(S[b]);
    let whiteA;
    if (pa !== pb) whiteA = pa > pb;
    else {
      // same preference: give the higher-ranked player their preference, alternating from their last colour
      const la = S[a].colors[S[a].colors.length - 1];
      whiteA = la ? la === 'B' : (opts.round || 1) % 2 === 1;
    }
    return whiteA ? { white: a, black: b } : { white: b, black: a };
  });
  // board order: higher score first, then rank
  pairs.sort((x, y) => Math.max(S[y.white].score, S[y.black].score) - Math.max(S[x.white].score, S[x.black].score)
    || (S[y.white].score + S[y.black].score) - (S[x.white].score + S[x.black].score)
    || Math.min(idx[x.white], idx[x.black]) - Math.min(idx[y.white], idx[y.black]));
  return pairs;
}

// points for a player missing a round under the section's rule
function absencePoints(rule, previousAbsences) {
  if (rule === 'half_all') return 0.5;
  if (rule === 'zero') return 0;
  return previousAbsences === 0 ? 0.5 : 0; // 'half_first': first missed round is a half-point bye
}

module.exports = { standings, pair, absencePoints, tally, colourPref };
