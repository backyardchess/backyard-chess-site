// Builds leaderboard/fischer/data/fischer.json from scripts/data/fischer-games.pgn.
// Run: node scripts/build-fischer.mjs
//
// Output:
//   games   - every game: players, event, year, result, Fischer's colour, ECO and the moves in SAN
//   pos     - position key -> [gameIndex, ply, ...] for the first 50 plies of every game (opening book + "his games from here")
//   profile - style statistics measured over the whole collection (shown on the page and used to tune the bot)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from '../leaderboard/fischer/lib/chess.js';
import { posKey, openingName } from '../leaderboard/fischer/lib/core.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'scripts/data/fischer-games.pgn'), 'utf8');
const BOOK_PLIES = 50;

const chunks = src.split(/\n\s*\n(?=\[Event )/).map(s => s.trim()).filter(Boolean);
const games = [], pos = {};
const isF = n => /fischer/i.test(n || '');
const tidy = n => (n || '?').replace(/\s*\(.*?\)\s*/g, '').replace(/^Robert James Fischer$|^Robert J FISCHER$|^Fischer Robert J$|^Fischer, R\.?$|^Fischer$/i, 'Fischer, Robert James').trim();

const P = {
  n: 0, white: { n: 0, pts: 0 }, black: { n: 0, pts: 0 }, first: {}, vsE4: {}, vsD4: {}, openings: {},
  plies: 0, castle: { k: 0, q: 0, none: 0 }, bxn: 0, nxb: 0, oppBxn: 0, oppNxb: 0,
  pairAt25: 0, oppPairAt25: 0, reached25: 0, bVsN35: 0, nVsB35: 0, reached35: 0, oppChecks: 0, oppMoves: 0, queensOff30: 0, queensOff30Pts: 0, rook7: 0, oppRook7: 0,
  checks: 0, captures: 0, moves: 0, quickWins: 0, wins: 0, losses: 0, draws: 0,
  years: {},
};

for (const pgn of chunks) {
  const c = new Chess();
  try { c.loadPgn(pgn); } catch (e) { console.warn('skip:', pgn.slice(0, 80).replace(/\n/g, ' '), e.message); continue; }
  const h = c.getHeaders();
  const fc = isF(h.White) ? 'w' : isF(h.Black) ? 'b' : null;
  if (!fc) continue;
  const hist = c.history({ verbose: true });
  if (hist.length < 6) continue;
  const res = h.Result || '*';
  const fpts = res === '1/2-1/2' ? 0.5 : res === '1-0' ? (fc === 'w' ? 1 : 0) : res === '0-1' ? (fc === 'b' ? 1 : 0) : null;
  if (fpts === null) continue;
  const year = (h.Date || '').slice(0, 4).replace(/\?/g, '') || '';
  const gi = games.length;
  games.push({
    w: tidy(h.White), b: tidy(h.Black), e: (h.Event || '').replace(/\s+/g, ' ').trim(), s: (h.Site || '').trim(),
    y: year, r: res, c: fc, eco: h.ECO && h.ECO !== '?' ? h.ECO : '', rd: h.Round && h.Round !== '?' ? h.Round : '',
    m: hist.map(m => m.san).join(' '),
  });

  // positions + per-move stats
  const g = new Chess();
  let castled = null;
  for (let i = 0; i < hist.length; i++) {
    if (i < BOOK_PLIES) (pos[posKey(g.fen())] ||= []).push(gi, i);
    const mv = hist[i];
    const mine = mv.color === fc;
    if (!mine) { P.oppMoves++; if (mv.san.includes('+')) P.oppChecks++; }
    if (mine) {
      P.moves++;
      if (mv.san.includes('+')) P.checks++;
      if (mv.captured) P.captures++;
      if (mv.san.startsWith('O-O-O')) castled = 'q'; else if (mv.san.startsWith('O-O')) castled ||= 'k';
    }
    if (mv.piece === 'b' && mv.captured === 'n') mine ? P.bxn++ : P.oppBxn++;
    if (mv.piece === 'n' && mv.captured === 'b') mine ? P.nxb++ : P.oppNxb++;
    if (mv.piece === 'r' && mv.to[1] === (mv.color === 'w' ? '7' : '2')) mine ? P.rook7++ : P.oppRook7++;
    g.move(mv.san);
    const cnt = (col, t) => g.board().flat().filter(s => s && s.type === t && s.color === col).length;
    const oc = fc === 'w' ? 'b' : 'w';
    if (i === 49) { // after move 25
      P.reached25++;
      if (cnt(fc, 'b') >= 2) P.pairAt25++;
      if (cnt(oc, 'b') >= 2) P.oppPairAt25++;
    }
    if (i === 69) { // after move 35: who has bishop against knight?
      P.reached35++;
      const fb = cnt(fc, 'b'), ob = cnt(oc, 'b'), fn = cnt(fc, 'n'), on = cnt(oc, 'n');
      if (fb > ob && on > fn) P.bVsN35++;
      if (ob > fb && fn > on) P.nVsB35++;
    }
    if (i === 59) {
      const qs = g.board().flat().filter(s => s && s.type === 'q').length;
      if (qs === 0) { P.queensOff30++; P.queensOff30Pts += fpts; }
    }
  }
  P.castle[castled || 'none']++;

  P.n++; P.plies += hist.length;
  P[fc === 'w' ? 'white' : 'black'].n++; P[fc === 'w' ? 'white' : 'black'].pts += fpts;
  if (fpts === 1) { P.wins++; if (hist.length <= 60) P.quickWins++; } else if (fpts === 0) P.losses++; else P.draws++;
  if (fc === 'w') P.first[hist[0].san] = (P.first[hist[0].san] || 0) + 1;
  else if (hist[0].san === 'e4') P.vsE4[hist[1].san] = (P.vsE4[hist[1].san] || 0) + 1;
  else if (['d4', 'c4', 'Nf3'].includes(hist[0].san)) P.vsD4[hist[0].san + ' ' + hist[1].san] = (P.vsD4[hist[0].san + ' ' + hist[1].san] || 0) + 1;
  const on = openingName(games[gi].eco);
  if (on) { const o = (P.openings[on] ||= { n: 0, pts: 0, w: 0, b: 0 }); o.n++; o.pts += fpts; o[fc]++; }
  if (year) P.years[year] = (P.years[year] || 0) + 1;
}

const pct = (a, b) => b ? Math.round(1000 * a / b) / 10 : 0;
const top = (o, k = 6) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, k);
const profile = {
  games: P.n, wins: P.wins, draws: P.draws, losses: P.losses,
  scoreWhite: pct(P.white.pts, P.white.n), scoreBlack: pct(P.black.pts, P.black.n), nWhite: P.white.n, nBlack: P.black.n,
  avgMoves: Math.round(P.plies / P.n / 2),
  firstMoves: top(P.first), vsE4: top(P.vsE4), vsD4: top(P.vsD4),
  openings: Object.entries(P.openings).sort((a, b) => b[1].n - a[1].n).slice(0, 12)
    .map(([name, o]) => ({ name, n: o.n, score: pct(o.pts, o.n), asWhite: o.w, asBlack: o.b })),
  castleK: pct(P.castle.k, P.n), castleQ: pct(P.castle.q, P.n), castleNone: pct(P.castle.none, P.n),
  pairAt25: P.pairAt25, oppPairAt25: P.oppPairAt25, reached25: P.reached25,
  bVsN35: P.bVsN35, nVsB35: P.nVsB35, reached35: P.reached35,
  bxn: P.bxn, nxb: P.nxb, oppBxn: P.oppBxn, oppNxb: P.oppNxb,
  rook7: P.rook7, oppRook7: P.oppRook7,
  checkRate: pct(P.checks, P.moves), oppCheckRate: pct(P.oppChecks, P.oppMoves), captureRate: pct(P.captures, P.moves),
  queenlessBy30: pct(P.queensOff30, P.n), queenlessScore: pct(P.queensOff30Pts, P.queensOff30),
  quickWins: P.quickWins,
  years: Object.entries(P.years).sort(),
};

const out = { built: new Date().toISOString().slice(0, 10), games, pos, profile };
writeFileSync(join(root, 'leaderboard/fischer/data/fischer.json'), JSON.stringify(out));
console.log(`${games.length} games, ${Object.keys(pos).length} positions`);
console.log(JSON.stringify(profile, null, 1));
