// Bobby Bot: play and analyze against a Fischer-style engine.
// Opening moves come from Fischer's own games (data/fischer.json, built by scripts/build-fischer.mjs);
// after the book, Stockfish proposes candidate moves and a Fischer style score picks among the good ones.
import { Chess } from './lib/chess.js';
import { posKey, openingName, PIECE_VAL } from './lib/core.js';

const BASE = new URL('./', import.meta.url).href; // works at /leaderboard/fischer and when hosted elsewhere
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const START = new Chess().fen();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Levels: "which Bobby" ----------
// depth = engine search depth, mpv = candidates compared, temp = randomness in centipawns (0 = best Fischer-style move),
// tol = how far below the engine's best a move may be and still win on style, era = book uses games up to this year.
const LEVELS = [
  { id: 'kid', name: 'Bobby, age 8', note: 'Brooklyn, 1951 · just learned from the box', tag: 'Beginner', depth: 2, mpv: 8, temp: 240, tol: 400, era: 1957 },
  { id: '1956', name: 'Bobby, age 13', note: '1956 · the "Game of the Century" year', tag: 'Club', depth: 4, mpv: 6, temp: 90, tol: 200, era: 1957 },
  { id: '1958', name: 'Bobby, age 15', note: '1958 · youngest grandmaster in the world', tag: 'Expert', depth: 8, mpv: 5, temp: 35, tol: 80, era: 1958 },
  { id: '1963', name: 'Bobby, U.S. Champion', note: '1963/64 · won the championship 11–0', tag: 'Master', depth: 12, mpv: 4, temp: 12, tol: 35, era: 1964 },
  { id: '1972', name: 'Bobby, World Champion', note: '1972 · Reykjavik', tag: 'Full strength', depth: 16, mpv: 4, temp: 0, tol: 18, era: 1972 },
];

// ---------- State ----------
const S = {
  data: null,
  mode: 'play',            // play | analyze
  startFen: START,
  line: [],                // SAN moves from startFen
  cursor: 0,               // number of moves shown on the board
  userColor: 'w',
  pickColor: 'w',
  level: LEVELS[1],
  book: true,
  showEval: false,
  live: false,
  orient: 'w',
  selected: null,
  botThinking: false,
  gameToken: 0,
  over: null,              // result text when a play game ends
  gameInfo: null,          // loaded Fischer game {gi}
  savedLine: null,         // moves of the loaded game, for "Restore"
  review: null,            // {evals:[cp white POV per ply], marks:[]}
  arrows: [],
  lastEval: null,
  botTag: null,
};
const savedKeys = ['mode', 'startFen', 'line', 'cursor', 'userColor', 'pickColor', 'book', 'showEval', 'orient', 'over', 'gameInfo', 'savedLine'];
function save() {
  try {
    const o = {}; for (const k of savedKeys) o[k] = S[k];
    o.level = S.level.id;
    localStorage.setItem('byc_fischer', JSON.stringify(o));
  } catch (e) {}
}
function load() {
  try {
    const o = JSON.parse(localStorage.getItem('byc_fischer') || 'null');
    if (!o) return;
    for (const k of savedKeys) if (k in o) S[k] = o[k];
    S.level = LEVELS.find((l) => l.id === o.level) || S.level;
  } catch (e) {}
}

// ---------- Chess helpers ----------
function chessAt(n = S.cursor) {
  const c = new Chess(S.startFen);
  for (let i = 0; i < n; i++) c.move(S.line[i]);
  return c;
}
function verboseLine() {
  const c = new Chess(S.startFen); const out = [];
  for (const san of S.line) out.push(c.move(san));
  return out;
}
const plyOffset = () => (S.startFen.split(' ')[1] === 'b' ? 1 : 0);
const fullMoveStart = () => parseInt(S.startFen.split(' ')[5] || '1', 10);
function moveLabel(i) { // i = index into line
  const p = i + plyOffset();
  const n = fullMoveStart() + Math.floor(p / 2);
  return p % 2 === 0 ? `${n}.` : `${n}…`;
}
function uciToMove(u) { return { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }; }
function pvToSan(fen, pv, max = 10) {
  const c = new Chess(fen); const out = [];
  for (const u of pv.slice(0, max)) { try { out.push(c.move(uciToMove(u)).san); } catch (e) { break; } }
  return out;
}
function sanLineText(fen, sans) {
  const parts = fen.split(' '); let side = parts[1]; let n = parseInt(parts[5] || '1', 10); let s = '';
  sans.forEach((m, i) => {
    if (side === 'w') s += `${n}.${m} `; else s += (i === 0 ? `${n}…${m} ` : `${m} `);
    if (side === 'b') n++; side = side === 'w' ? 'b' : 'w';
  });
  return s.trim();
}
const fmtCp = (cp) => (cp == null ? '' : Math.abs(cp) >= 90000 ? `${cp > 0 ? '' : '-'}M${Math.ceil((100000 - Math.abs(cp)) / 100)}` : `${cp > 0 ? '+' : ''}${(cp / 100).toFixed(1)}`);
const winP = (cp) => 1 / (1 + Math.exp(-0.00368208 * Math.max(-2000, Math.min(2000, cp))));

// ---------- Engine ----------
class Engine {
  constructor() {
    this.w = new Worker(BASE + 'engine/stockfish-19-lite-single.js');
    this.seq = 0; this.job = null; this.listeners = [];
    this.w.onmessage = (e) => this.onLine(String(e.data));
    this.ready = this.cmd('uci', 'uciok').then(() => this.cmd('isready', 'readyok'));
  }
  cmd(c, until) {
    return new Promise((res) => { this.listeners.push({ until, res }); this.w.postMessage(c); });
  }
  onLine(line) {
    for (let i = 0; i < this.listeners.length; i++) {
      if (line.startsWith(this.listeners[i].until)) { const l = this.listeners.splice(i, 1)[0]; l.res(line); return; }
    }
    const j = this.job; if (!j) return;
    if (line.startsWith('info') && line.includes(' pv ')) {
      const t = line.split(' ');
      const g = (k) => { const i = t.indexOf(k); return i >= 0 ? t[i + 1] : null; };
      const depth = +g('depth'); const mp = +(g('multipv') || 1);
      let cp; const si = t.indexOf('score');
      if (t[si + 1] === 'cp') cp = +t[si + 2]; else { const m = +t[si + 2]; cp = m > 0 ? 100000 - m * 100 : -100000 - m * 100; }
      if (t.includes('lowerbound') || t.includes('upperbound')) return;
      const pv = t.slice(t.indexOf('pv') + 1);
      j.lines[mp - 1] = { cp, pv, depth, mp };
      j.depth = Math.max(j.depth, depth);
      if (j.onInfo) j.onInfo(j);
    } else if (line.startsWith('bestmove')) {
      this.job = null; j.best = line.split(' ')[1]; if (j.best === '(none)') j.best = null; j.resolve(j);
    }
  }
  async go(fen, { depth = 12, multipv = 1, movetime } = {}, onInfo) {
    const my = ++this.seq;
    await this.ready;
    if (this.job) { const j = this.job; this.w.postMessage('stop'); await j.done; }
    if (my !== this.seq) return null;
    let resolve; const done = new Promise((r) => (resolve = r));
    this.job = { lines: [], depth: 0, onInfo, resolve, done, fen, stm: fen.split(' ')[1] };
    this.w.postMessage(`setoption name MultiPV value ${multipv}`);
    this.w.postMessage(`position fen ${fen}`);
    // depth limit plus a time cap so the strongest levels stay quick on phones
    this.w.postMessage(movetime ? `go depth ${depth} movetime ${movetime}` : `go depth ${depth}`);
    const r = await done;
    return my === this.seq ? r : null;
  }
  stop() { this.seq++; if (this.job) this.w.postMessage('stop'); }
}
let engine = null;
function getEngine() { if (!engine) engine = new Engine(); return engine; }

// ---------- Fischer's book ----------
function bookMoves(fen, { fischerOnly = false, era = null } = {}) {
  const D = S.data; if (!D) return [];
  const arr = D.pos[posKey(fen)]; if (!arr) return [];
  const stm = fen.split(' ')[1];
  const by = new Map();
  for (let i = 0; i < arr.length; i += 2) {
    const g = D.games[arr[i]]; const ply = arr[i + 1];
    const san = g._m[ply]; if (!san) continue;
    const fischerMoving = g.c === stm;
    if (fischerOnly && !fischerMoving) continue;
    if (era && +g.y > era) continue;
    const pts = g.r === '1/2-1/2' ? 0.5 : (g.r === '1-0') === (g.c === 'w') ? 1 : 0;
    const o = by.get(san) || { san, n: 0, pts: 0, games: [], fischer: 0 };
    o.n++; o.pts += pts; o.games.push({ gi: arr[i], ply }); if (fischerMoving) o.fischer++;
    by.set(san, o);
  }
  // make sure the SAN is legal here (it always is for an identical position, but be safe)
  const c = new Chess(fen);
  const legal = new Set(c.moves());
  return [...by.values()].filter((o) => legal.has(o.san)).sort((a, b) => b.n - a.n);
}
const fpCache = new Map();
function fischerPlayed(fen, san) {
  const k = posKey(fen);
  if (!fpCache.has(k)) fpCache.set(k, new Set(bookMoves(fen, { fischerOnly: true }).map((o) => o.san)));
  return fpCache.get(k).has(san);
}
function pickBook(fen) {
  if (!S.book) return null;
  let opts = bookMoves(fen, { fischerOnly: true, era: S.level.era });
  if (!opts.length) opts = bookMoves(fen, { fischerOnly: true });
  if (!opts.length) return null;
  // Weight by how often he chose it and how well it scored for him.
  const w = opts.map((o) => o.n * (0.35 + o.pts / o.n));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < opts.length; i++) { r -= w[i]; if (r <= 0) return opts[i]; }
  return opts[0];
}
function gameRef(gi) {
  const g = S.data.games[gi];
  const opp = (g.c === 'w' ? g.b : g.w).split(',')[0];
  const ev = g.e && g.e !== '?' ? g.e.replace(/\s*\d{4}\s*$/, '') : '';
  return `${opp}${ev ? ', ' + ev : ''}${g.y ? ' ' + g.y : ''}`;
}

// ---------- Fischer style score ----------
// Small centipawn bonuses that tilt the choice between moves the engine rates about equal.
// Each one reflects something measured in his games or well known about his play.
function count(c, color, type) { let n = 0; for (const r of c.board()) for (const s of r) if (s && s.color === color && s.type === type) n++; return n; }
function pawnFiles(c, color) { const f = Array(8).fill(0); for (const r of c.board()) for (const s of r) if (s && s.color === color && s.type === 'p') f[s.square.charCodeAt(0) - 97]++; return f; }
function structPenalty(files) {
  let p = 0;
  files.forEach((n, i) => { if (n > 1) p += (n - 1) * 12; if (n && !files[i - 1] && !files[i + 1]) p += 8; });
  return p;
}
function mobility(fen, color) {
  const t = fen.split(' '); t[1] = color; t[3] = '-';
  try { return new Chess(t.join(' ')).moves().length; } catch (e) { return null; }
}
function styleOf(fen, uci, cp) {
  const c = new Chess(fen); const me = c.turn(); const opp = me === 'w' ? 'b' : 'w';
  const ply = (parseInt(fen.split(' ')[5], 10) - 1) * 2 + (me === 'b' ? 1 : 0);
  const myB = count(c, me, 'b'), oppB = count(c, opp, 'b');
  const filesBefore = pawnFiles(c, me), mobBefore = c.moves().length;
  let mv; try { mv = c.move(uciToMove(uci)); } catch (e) { return { bonus: 0, why: [], cons: [] }; }
  let bonus = 0; const why = [], cons = [];
  const add = (v, w) => { bonus += v; if (w && v >= 8) why.push(w); else if (w && v <= -8) cons.push(w); };

  // Bishops: by move 35 his games had him with bishop against knight 1.5x as often as the reverse,
  // and he took bishops with knights more often than his opponents did. He did trade B for N freely in the
  // opening (Ruy Lopez Exchange), so the penalty is mild and only applies when it gives up the pair.
  if (mv.piece === 'b' && mv.captured === 'n') add(myB >= 2 ? -12 : -3, myB >= 2 ? 'gives up the bishop pair' : '');
  if (mv.captured === 'b' && oppB >= 2 && mv.piece !== 'b') add(12, 'takes away the bishop pair');
  // Direct, forcing play: he gave 5.9 checks per 100 moves to his opponents' 4.6.
  if (mv.san.includes('+')) add(6, '');
  if (mv.captured) add(3, '');
  // Rooks: seventh rank and open files.
  if (mv.piece === 'r') {
    if (mv.to[1] === (me === 'w' ? '7' : '2')) add(15, 'rook to the seventh rank');
    const f = mv.to.charCodeAt(0) - 97; const mine = pawnFiles(c, me)[f], theirs = pawnFiles(c, opp)[f];
    if (!mine && !theirs) add(10, 'takes the open file'); else if (!mine) add(5, '');
  }
  // Clean pawn structure.
  const sp = structPenalty(pawnFiles(c, me)) - structPenalty(filesBefore);
  if (sp) add(-sp, sp > 0 ? 'weakens the pawns' : 'fixes the pawn structure');
  // Opening principles he wrote and played by.
  if (ply < 24) {
    if (mv.san.startsWith('O-O')) add(14, 'castles to safety');
    else if (mv.piece === 'k') add(-16, '');
    if ((mv.piece === 'n' || mv.piece === 'b') && mv.from[1] === (me === 'w' ? '1' : '8')) add(8, 'develops a piece');
    if (mv.piece === 'p' && ['d4', 'e4', 'd5', 'e5', 'c4', 'c5'].includes(mv.to)) add(7, 'claims the center');
    if (mv.piece === 'q' && ply < 14 && !mv.captured) add(-10, '');
  }
  // Convert when ahead: trade pieces, especially queens. Keep pieces on when behind.
  if (mv.captured && PIECE_VAL[mv.captured] >= PIECE_VAL[mv.piece] - 40 && mv.captured !== 'p') {
    if (cp >= 180) add(mv.captured === 'q' ? 20 : 10, 'trades down while ahead');
    else if (cp <= -150) add(-10, '');
  }
  // Activity.
  if (!c.inCheck()) {
    const m = mobility(c.fen(), me);
    if (m != null) { const d = Math.max(-15, Math.min(15, (m - mobBefore) * 1.2)); add(d, d >= 8 ? 'activates the pieces' : ''); }
  }
  return { bonus, why, cons, san: mv.san };
}

async function fischerMove(fen, level, { forHint = false } = {}) {
  const book = forHint ? bookMoves(fen, { fischerOnly: true })[0] || null : pickBook(fen);
  if (book) return { san: book.san, source: 'book', book };
  const r = await getEngine().go(fen, { depth: level.depth, multipv: level.mpv, movetime: level.cap || 2500 });
  if (!r) return null;
  const lines = r.lines.filter(Boolean);
  if (!lines.length) return null;
  const best = lines[0].cp;
  const cands = lines.map((l) => {
    const st = styleOf(fen, l.pv[0], l.cp);
    return { uci: l.pv[0], cp: l.cp, pv: l.pv, ...st, score: l.cp + st.bonus };
  });
  let pool = cands.filter((x) => x.cp >= best - level.tol);
  if (best > 90000) pool = cands.filter((x) => x.cp > 90000); // never miss a forced mate
  let pick;
  if (!level.temp || forHint) pick = pool.reduce((a, b) => (b.score > a.score ? b : a));
  else {
    const mx = Math.max(...pool.map((x) => x.score));
    const w = pool.map((x) => Math.exp((x.score - mx) / level.temp));
    let rr = Math.random() * w.reduce((a, b) => a + b, 0);
    pick = pool[pool.length - 1];
    for (let i = 0; i < pool.length; i++) { rr -= w[i]; if (rr <= 0) { pick = pool[i]; break; } }
  }
  return { san: pick.san, source: 'engine', pick, best: cands[0], cands };
}

// ---------- Board ----------
const grid = $('grid'), boardEl = $('board');
let dragging = null;
function sqName(r, f) { return 'abcdefgh'[f] + (8 - r); }
function sqXY(sq) { // 0..7 in screen coordinates
  const f = sq.charCodeAt(0) - 97, r = 8 - +sq[1];
  return S.orient === 'w' ? [f, r] : [7 - f, 7 - r];
}
function canMove() {
  if (S.botThinking) return false;
  if (S.mode === 'play') return !S.over && S.cursor === S.line.length && chessAt().turn() === S.userColor;
  return true;
}
function render() {
  const c = chessAt();
  const hist = verboseLine();
  const last = S.cursor > 0 ? hist[S.cursor - 1] : null;
  const legal = S.selected ? c.moves({ square: S.selected, verbose: true }) : [];
  const kingSq = c.inCheck() ? c.board().flat().find((s) => s && s.type === 'k' && s.color === c.turn()).square : null;
  let html = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const r = S.orient === 'w' ? y : 7 - y, f = S.orient === 'w' ? x : 7 - x;
    const sq = sqName(r, f); const p = c.get(sq);
    const cls = ['sq', (r + f) % 2 ? 'd' : 'l'];
    if (last && (last.from === sq || last.to === sq)) cls.push('last');
    if (S.selected === sq) cls.push('sel');
    if (kingSq === sq) cls.push('chk');
    let inner = '';
    if (x === 0) inner += `<span class="coord r">${8 - r}</span>`;
    if (y === 7) inner += `<span class="coord f">${'abcdefgh'[f]}</span>`;
    if (p) inner += `<div class="pc${dragging && dragging.from === sq ? ' drag' : ''}" style="background-image:url(${BASE}pieces/${p.color}${p.type.toUpperCase()}.svg)"></div>`;
    const tgt = legal.find((m) => m.to === sq);
    if (tgt) inner += p ? '<span class="ring"></span>' : '<span class="dot"></span>';
    html += `<div class="${cls.join(' ')}" data-sq="${sq}">${inner}</div>`;
  }
  grid.innerHTML = html;
  drawArrows();
  renderPlayers();
  renderMoves();
  renderEvalBar();
  $('evalbar').classList.toggle('flip', S.orient === 'b');
  updateButtons();
}
function drawArrows() {
  const svg = $('arrows'); let s = '<defs>';
  const cols = { g: '#FFC83D', b: '#4FA8FF', r: '#FF5A5A' };
  for (const k in cols) s += `<marker id="ah${k}" markerWidth="3" markerHeight="3" refX="0.2" refY="1.5" orient="auto"><path d="M0,0 L3,1.5 L0,3 z" fill="${cols[k]}"/></marker>`;
  s += '</defs>';
  for (const a of S.arrows) {
    const [x1, y1] = sqXY(a.from), [x2, y2] = sqXY(a.to);
    const cx1 = x1 + 0.5, cy1 = y1 + 0.5, cx2 = x2 + 0.5, cy2 = y2 + 0.5;
    const L = Math.hypot(cx2 - cx1, cy2 - cy1); const k = (L - 0.5) / L;
    s += `<line x1="${cx1}" y1="${cy1}" x2="${cx1 + (cx2 - cx1) * k}" y2="${cy1 + (cy2 - cy1) * k}" stroke="${cols[a.c || 'g']}" stroke-width="0.16" stroke-linecap="round" opacity="0.85" marker-end="url(#ah${a.c || 'g'})"/>`;
  }
  svg.innerHTML = s;
}
function renderPlayers() {
  const bot = `Bobby Bot <span class="tag">· ${esc(S.level.name)}</span>${S.botThinking ? '<span class="think" title="Thinking"></span>' : ''}`;
  let w, b;
  if (S.mode === 'play') { w = S.userColor === 'w' ? 'You' : bot; b = S.userColor === 'b' ? 'You' : bot; }
  else if (S.gameInfo) { const g = S.data.games[S.gameInfo.gi]; w = esc(g.w); b = esc(g.b); }
  else { w = 'White'; b = 'Black'; }
  const top = S.orient === 'w' ? b : w, bottom = S.orient === 'w' ? w : b;
  $('whoTop').innerHTML = `<span>${top}</span>`;
  $('whoBot').innerHTML = `<span>${bottom}</span>${S.gameInfo && S.mode === 'analyze' ? `<span class="tag">${esc(S.data.games[S.gameInfo.gi].e)} ${esc(S.data.games[S.gameInfo.gi].y)} · ${esc(S.data.games[S.gameInfo.gi].r)}</span>` : ''}`;
}
function renderMoves() {
  const marks = S.review ? S.review.marks : [];
  const D = S.data;
  let html = '';
  // flag moves that Fischer himself played in this position
  const c = new Chess(S.startFen);
  S.line.forEach((san, i) => {
    const p = i + plyOffset();
    if (p % 2 === 0 || i === 0) html += `<span class="n">${moveLabel(i)}</span>`;
    const bk = D && i < 50 ? fischerPlayed(c.fen(), san) : false;
    c.move(san);
    const m = marks[i]; const ann = m ? `<span class="ann ${m.k}">${m.s}</span>` : '';
    html += `<span class="mv${i + 1 === S.cursor ? ' cur' : ''}${bk ? ' bk' : ''}" data-i="${i + 1}" title="${bk ? 'Fischer played this move here' : ''}">${esc(san)}${ann}</span>`;
  });
  if (S.over && S.mode === 'play') html += ` <b>${esc(S.over)}</b>`;
  if (!html) html = '<span class="mute">No moves yet.</span>';
  for (const id of ['moves1', 'moves2']) {
    const el = $(id); el.innerHTML = html;
    const cur = el.querySelector('.cur'); if (cur) el.scrollTop = cur.offsetTop - el.clientHeight / 2;
  }
}
function renderEvalBar() {
  const show = S.mode === 'analyze' ? (S.live || !!S.review) : S.showEval;
  $('evalbar').style.visibility = show ? 'visible' : 'hidden';
  let cp = S.lastEval;
  if (S.review && S.review.evals[S.cursor] != null && !S.live) cp = S.review.evals[S.cursor];
  if (cp == null) { $('evalW').style.height = '50%'; $('evalT').textContent = ''; return; }
  const h = Math.round(winP(cp) * 100);
  $('evalW').style.height = h + '%';
  $('evalT').textContent = fmtCp(cp).replace('+', '');
  $('evalbar').classList.toggle('neg', cp < 0);
}
function updateButtons() {
  $('takeback').disabled = S.mode !== 'play' || S.line.length === 0 || S.botThinking;
  $('resign').disabled = S.mode !== 'play' || !!S.over || S.line.length === 0;
  $('hint').disabled = !canMove() || S.mode !== 'play';
  $('restoreGame').style.display = S.savedLine && S.savedLine.join(' ') !== S.line.join(' ') ? '' : 'none';
}

// ----- input: click and drag -----
function sqFromPoint(x, y) {
  const r = boardEl.getBoundingClientRect();
  if (x < r.left || y < r.top || x > r.right || y > r.bottom) return null;
  const fx = Math.floor((x - r.left) / (r.width / 8)), fy = Math.floor((y - r.top) / (r.height / 8));
  return S.orient === 'w' ? sqName(fy, fx) : sqName(7 - fy, 7 - fx);
}
boardEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const sq = sqFromPoint(e.clientX, e.clientY); if (!sq) return;
  if (!canMove()) return;
  const c = chessAt(); const p = c.get(sq);
  if (S.selected && S.selected !== sq) {
    const ok = c.moves({ square: S.selected, verbose: true }).some((m) => m.to === sq);
    if (ok) { tryMove(S.selected, sq); return; }
  }
  if (p && p.color === c.turn()) {
    S.selected = sq; S.arrows = S.arrows.filter((a) => a.c === 'x');
    const size = boardEl.getBoundingClientRect().width / 8;
    const gh = document.createElement('div'); gh.className = 'ghost';
    gh.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX}px;top:${e.clientY}px;background-image:url(${BASE}pieces/${p.color}${p.type.toUpperCase()}.svg)`;
    dragging = { from: sq, ghost: gh, moved: false, x: e.clientX, y: e.clientY };
    render();
    document.body.appendChild(gh);
    boardEl.setPointerCapture(e.pointerId);
  } else { S.selected = null; render(); }
});
boardEl.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  if (Math.hypot(e.clientX - dragging.x, e.clientY - dragging.y) > 4) dragging.moved = true;
  dragging.ghost.style.left = e.clientX + 'px'; dragging.ghost.style.top = e.clientY + 'px';
});
function endDrag(e) {
  if (!dragging) return;
  const d = dragging; dragging = null; d.ghost.remove();
  const to = e ? sqFromPoint(e.clientX, e.clientY) : null;
  if (to && to !== d.from && d.moved) { tryMove(d.from, to); return; }
  render();
}
boardEl.addEventListener('pointerup', endDrag);
boardEl.addEventListener('pointercancel', () => endDrag(null));

function askPromotion(color) {
  return new Promise((res) => {
    const box = document.createElement('div'); box.className = 'promo';
    for (const t of ['q', 'r', 'b', 'n']) {
      const b = document.createElement('button'); b.style.backgroundImage = `url(${BASE}pieces/${color}${t.toUpperCase()}.svg)`;
      b.setAttribute('aria-label', { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[t]);
      b.onclick = (ev) => { ev.stopPropagation(); box.remove(); res(t); };
      box.appendChild(b);
    }
    box.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    boardEl.appendChild(box);
  });
}
async function tryMove(from, to) {
  const c = chessAt();
  const opts = c.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  S.selected = null;
  if (!opts.length) { render(); return; }
  let promotion;
  if (opts.some((m) => m.promotion)) { render(); promotion = await askPromotion(c.turn()); }
  const mv = c.move({ from, to, promotion });
  playSan(mv.san, true);
}

// ---------- Moves & game flow ----------
function playSan(san, byUser) {
  if (S.cursor < S.line.length) {
    if (S.line[S.cursor] === san) { S.cursor++; afterMove(byUser); return; }
    S.line = S.line.slice(0, S.cursor);
    S.review = null;
  }
  S.line.push(san); S.cursor = S.line.length;
  if (S.review) S.review = null;
  afterMove(byUser);
}
function afterMove(byUser) {
  S.arrows = []; S.lastEval = S.mode === 'play' ? S.lastEval : null;
  checkOver();
  save(); render();
  if (S.mode === 'play' && byUser && !S.over) botTurn();
  if (S.mode === 'analyze' || S.live) refreshAnalysis();
  else if (S.showEval && !S.botThinking) evalNow();
}
function checkOver() {
  if (S.mode !== 'play') return;
  const c = chessAt(S.line.length);
  let res = null;
  if (c.isCheckmate()) res = c.turn() === 'w' ? '0-1' : '1-0';
  else if (c.isStalemate()) res = '½-½ stalemate';
  else if (c.isThreefoldRepetition()) res = '½-½ repetition';
  else if (c.isInsufficientMaterial()) res = '½-½ insufficient material';
  else if (c.isDrawByFiftyMoves()) res = '½-½ fifty-move rule';
  if (res) endGame(res);
}
function endGame(res) {
  S.over = res; S.botThinking = false;
  const youWon = (res === '1-0' && S.userColor === 'w') || (res === '0-1' && S.userColor === 'b');
  const youLost = (res === '1-0' && S.userColor === 'b') || (res === '0-1' && S.userColor === 'w');
  const msg = youWon ? `You beat ${S.level.name}! Fischer lost only a handful of games a year at his peak. Nice work.`
    : youLost ? `${S.level.name} wins. Review the game to see where it turned.` : 'Draw. A half point against Bobby is a good result.';
  say(`<b>${esc(res)}</b> · ${esc(msg)}`);
  const ban = document.createElement('div'); ban.className = 'banner';
  ban.innerHTML = `<b>${youWon ? 'You win' : youLost ? 'Bobby wins' : 'Draw'}</b><div class="small">${esc(res)}</div><div class="row" style="justify-content:center;margin-top:12px"><button class="btn" data-act="review">Review game</button><button class="btn2" data-act="again">Play again</button></div>`;
  ban.addEventListener('pointerdown', (e) => e.stopPropagation());
  ban.onclick = (e) => {
    const a = e.target.dataset.act; if (!a) return;
    ban.remove();
    if (a === 'review') { setTab('analyze'); startReview(); } else newGame();
  };
  boardEl.querySelectorAll('.banner').forEach((b) => b.remove());
  boardEl.appendChild(ban);
  save();
}
function say(html, id = 'say') { $(id).innerHTML = html; }

async function botTurn(tries = 0) {
  if (S.mode !== 'play' || S.over) return;
  const c = chessAt(S.line.length);
  if (c.turn() === S.userColor || S.botThinking) return;
  S.botThinking = true; render();
  const token = S.gameToken;
  const t0 = performance.now();
  let r = null;
  try { r = await fischerMove(c.fen(), S.level); } catch (e) { console.error(e); }
  const wait = 350 + Math.random() * 400 - (performance.now() - t0);
  if (wait > 0) await sleep(wait);
  if (token !== S.gameToken || S.mode !== 'play') { S.botThinking = false; render(); return; }
  S.botThinking = false;
  if (!r) { render(); if (tries < 3) { await sleep(60); botTurn(tries + 1); } return; }
  if (r.source === 'book') {
    const b = r.book; const eg = b.games.slice(0, 2).map((x) => gameRef(x.gi)).join('; ');
    say(`<b>${esc(moveLabel(S.line.length) + r.san)}</b> · Fischer's own move. He played it here in ${b.fischer} of his games and scored ${Math.round(100 * b.pts / b.n)}%. ${eg ? `For example: ${esc(eg)}.` : ''}`);
  } else {
    const why = r.pick.why.length ? r.pick.why.join(', ') : (r.pick.uci === r.best.uci ? 'the most precise move' : 'a practical choice');
    S.lastEval = c.turn() === 'w' ? r.pick.cp : -r.pick.cp; // white's point of view
    say(`<b>${esc(moveLabel(S.line.length) + r.san)}</b> · ${esc(why[0].toUpperCase() + why.slice(1))}.${r.pick.uci !== r.best.uci && S.level.temp <= 12 ? ' (Engine slightly prefers ' + esc(r.best.san) + '; Bobby goes for style.)' : ''}`);
  }
  playSan(r.san, false);
}
async function evalNow() {
  const fen = chessAt().fen();
  const r = await getEngine().go(fen, { depth: 12 });
  if (!r || !r.lines[0]) return;
  S.lastEval = fen.split(' ')[1] === 'w' ? r.lines[0].cp : -r.lines[0].cp;
  renderEvalBar();
}

function newGame() {
  boardEl.querySelectorAll('.banner,.promo').forEach((b) => b.remove());
  getEngine().stop();
  S.gameToken = (S.gameToken || 0) + 1;
  S.mode = 'play'; S.startFen = START; S.line = []; S.cursor = 0; S.over = null; S.review = null;
  S.gameInfo = null; S.savedLine = null; S.arrows = []; S.lastEval = null; S.botThinking = false;
  $('reviewBox').style.display = 'none'; $('reviewSum').textContent = '';
  S.userColor = S.pickColor === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : S.pickColor;
  S.orient = S.userColor;
  say(S.userColor === 'w' ? `You have White against <b>${esc(S.level.name)}</b>. Your move.` : `You have Black. <b>${esc(S.level.name)}</b> opens…`);
  save(); render();
  botTurn();
}
function playFromHere() {
  const c = chessAt();
  getEngine().stop();
  boardEl.querySelectorAll('.banner').forEach((b) => b.remove());
  S.gameToken = (S.gameToken || 0) + 1;
  // In one of Fischer's games you take his opponent's side; otherwise you keep the side to move.
  let you = c.turn();
  if (S.gameInfo) you = S.data.games[S.gameInfo.gi].c === 'w' ? 'b' : 'w';
  S.mode = 'play'; S.startFen = c.fen(); S.line = []; S.cursor = 0; S.over = null; S.review = null; S.arrows = [];
  S.userColor = you; S.orient = you; S.savedLine = null; S.gameInfo = null; S.botThinking = false;
  setTab('play');
  say(`New game from this position. You have ${you === 'w' ? 'White' : 'Black'}; ${c.turn() === you ? 'your move.' : 'Bobby to move.'}`);
  save(); render(); botTurn();
}
function takeback() {
  if (S.mode !== 'play' || !S.line.length) return;
  getEngine().stop(); S.gameToken = (S.gameToken || 0) + 1; S.botThinking = false;
  boardEl.querySelectorAll('.banner').forEach((b) => b.remove());
  S.over = null;
  S.line.pop();
  // take back to the user's turn
  if (S.line.length && chessAt(S.line.length).turn() !== S.userColor) S.line.pop();
  S.cursor = S.line.length; S.arrows = [];
  if (chessAt(S.line.length).turn() !== S.userColor) { save(); render(); botTurn(); return; }
  say('Move taken back. Your turn.'); save(); render();
}
async function hint() {
  if (!canMove()) return;
  const fen = chessAt().fen();
  say('Thinking like Bobby…');
  const r = await fischerMove(fen, { ...LEVELS[4], depth: 13, cap: 1500 }, { forHint: true });
  if (!r) return;
  const m = new Chess(fen).move(r.san);
  S.arrows = [{ from: m.from, to: m.to, c: 'b' }];
  say(r.source === 'book' ? `Hint: <b>${esc(r.san)}</b>, the move Fischer played here.` : `Hint: <b>${esc(r.san)}</b>${r.pick.why.length ? ' · ' + esc(r.pick.why.join(', ')) : ''}.`);
  render();
}

// ---------- Analysis ----------
let liveTimer = null;
function refreshAnalysis() {
  renderBookHere();
  clearTimeout(liveTimer);
  if (S.live) liveTimer = setTimeout(runLive, 120);
}
async function runLive() {
  if (S.botThinking) return;
  const fen = chessAt().fen();
  const stm = fen.split(' ')[1];
  $('liveBox').style.display = '';
  $('liveInfo').textContent = 'Thinking…';
  const r = await getEngine().go(fen, { depth: 18, multipv: 3 }, (j) => {
    if (j.fen !== fen) return;
    const ls = j.lines.filter(Boolean);
    $('liveInfo').textContent = `Depth ${j.depth} · Stockfish 19 lite`;
    $('liveLines').innerHTML = ls.map((l, i) => {
      const cp = stm === 'w' ? l.cp : -l.cp;
      return `<div data-u="${l.pv[0]}" title="Play this move"><b>${fmtCp(cp)}</b> ${esc(sanLineText(fen, pvToSan(fen, l.pv, 12)))}</div>`;
    }).join('');
    if (ls[0]) {
      S.lastEval = stm === 'w' ? ls[0].cp : -ls[0].cp; renderEvalBar();
      const u = ls[0].pv[0]; S.arrows = S.arrows.filter((a) => a.c !== 'g').concat([{ from: u.slice(0, 2), to: u.slice(2, 4), c: 'g' }]); drawArrows();
    }
  });
  if (r) $('liveInfo').textContent = `Depth ${r.depth} · Stockfish 19 lite (done)`;
}
function renderBookHere() {
  const fen = chessAt().fen();
  const bm = bookMoves(fen);
  if (!bm.length) { $('bookHere').innerHTML = S.cursor > 50 ? 'Past the opening: the book covers his first 25 moves.' : 'No game of his reached this exact position.'; return; }
  const rows = bm.slice(0, 8).map((o) => {
    const eg = o.games.slice(0, 3).map((x) => `<a href="#" data-gi="${x.gi}" data-ply="${x.ply}">${esc(gameRef(x.gi))}</a>`).join(' · ');
    return `<tr><td><a href="#" data-san="${esc(o.san)}"><b>${esc(o.san)}</b></a></td><td>${o.n}</td><td>${o.fischer === o.n ? 'Fischer' : o.fischer === 0 ? 'Opponent' : 'Both'}</td><td>${Math.round(100 * o.pts / o.n)}%</td><td class="small">${eg}${o.games.length > 3 ? ' …' : ''}</td></tr>`;
  }).join('');
  $('bookHere').innerHTML = `<table><thead><tr><th>Move</th><th>Games</th><th>Played by</th><th>Fischer scored</th><th>Examples</th></tr></thead><tbody>${rows}</tbody></table>`;
}
async function bobbyPick() {
  const fen = chessAt().fen();
  say('Bobby is looking at the position…', 'say2');
  const bm = bookMoves(fen, { fischerOnly: true });
  if (bm.length) {
    const top = bm[0]; const m = new Chess(fen).move(top.san);
    S.arrows = [{ from: m.from, to: m.to, c: 'b' }]; drawArrows();
    say(`<b>${esc(top.san)}</b> · This is the real Fischer's choice: he played it here ${top.fischer} time${top.fischer > 1 ? 's' : ''} (scored ${Math.round(100 * top.pts / top.n)}%).${bm.length > 1 ? ' He also tried ' + bm.slice(1, 3).map((o) => esc(o.san)).join(', ') + '.' : ''}`, 'say2');
    return;
  }
  const r = await fischerMove(fen, { ...LEVELS[4], depth: 16, cap: 4000 }, { forHint: true });
  if (!r) return;
  const m = new Chess(fen).move(r.san);
  S.arrows = [{ from: m.from, to: m.to, c: 'b' }];
  if (r.best.uci !== r.pick.uci) S.arrows.push({ from: r.best.uci.slice(0, 2), to: r.best.uci.slice(2, 4), c: 'g' });
  drawArrows();
  const stm = fen.split(' ')[1];
  const others = r.cands.slice(0, 4).map((x) => `${esc(x.san)} ${fmtCp(stm === 'w' ? x.cp : -x.cp)}${x.why.length ? ' (' + esc(x.why[0]) + ')' : x.cons.length ? ' (' + esc(x.cons[0]) + ')' : ''}`).join(' · ');
  say(`<b>${esc(r.san)}</b> (blue)${r.pick.why.length ? ' · ' + esc(r.pick.why.join(', ')) : ''}.${r.best.uci !== r.pick.uci ? ` Engine's top move is ${esc(r.best.san)} (gold); Bobby's style tips it to ${esc(r.san)}.` : ' Engine agrees.'}<div class="small" style="margin-top:6px">Candidates: ${others}</div>`, 'say2');
}

let reviewing = false;
async function startReview() {
  if (!S.line.length) { say('Play or load some moves first.', 'say2'); return; }
  if (reviewing) return;
  reviewing = true; S.live = false; $('optLive').checked = false; $('liveBox').style.display = 'none';
  getEngine().stop();
  const fens = [S.startFen]; { const c = new Chess(S.startFen); for (const s of S.line) { c.move(s); fens.push(c.fen()); } }
  const evals = Array(fens.length).fill(null); const best = Array(fens.length).fill(null);
  S.review = { evals, marks: [], best };
  $('reviewBox').style.display = '';
  for (let i = 0; i < fens.length; i++) {
    const c = new Chess(fens[i]);
    if (c.isCheckmate()) evals[i] = c.turn() === 'w' ? -100000 : 100000;
    else if (c.isDraw() || c.isStalemate()) evals[i] = 0;
    else {
      const r = await getEngine().go(fens[i], { depth: 11 });
      if (!r) { reviewing = false; say('Review stopped.', 'say2'); return; }
      const l = r.lines[0]; evals[i] = l ? (c.turn() === 'w' ? l.cp : -l.cp) : 0; best[i] = r.best;
    }
    $('reviewSum').textContent = `Reviewing… ${i}/${fens.length - 1}`;
    if (i % 4 === 0) drawGraph();
  }
  // classify
  const acc = { w: [], b: [] }; const cnt = { w: { b: 0, m: 0, i: 0, bk: 0 }, b: { b: 0, m: 0, i: 0, bk: 0 } };
  const marks = [];
  for (let i = 0; i < S.line.length; i++) {
    const side = fens[i].split(' ')[1];
    const before = winP(side === 'w' ? evals[i] : -evals[i]), after = winP(side === 'w' ? evals[i + 1] : -evals[i + 1]);
    const drop = Math.max(0, before - after) * 100;
    acc[side].push(Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669)));
    const bm = bookMoves(fens[i], { fischerOnly: true }).some((o) => o.san === S.line[i]);
    if (bm) cnt[side].bk++;
    let mk = null;
    if (drop >= 30) mk = { k: 'b', s: '??' }; else if (drop >= 20) mk = { k: 'm', s: '?' }; else if (drop >= 10) mk = { k: 'i', s: '?!' };
    if (mk) { cnt[side][mk.k]++; if (best[i]) { try { mk.better = new Chess(fens[i]).move(uciToMove(best[i])).san; } catch (e) {} } }
    marks[i] = mk;
  }
  S.review.marks = marks;
  const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : '–');
  const names = S.mode === 'play' ? { w: S.userColor === 'w' ? 'You' : 'Bobby', b: S.userColor === 'b' ? 'You' : 'Bobby' } : S.gameInfo ? { w: S.data.games[S.gameInfo.gi].w.split(',')[0], b: S.data.games[S.gameInfo.gi].b.split(',')[0] } : { w: 'White', b: 'Black' };
  $('reviewSum').innerHTML = ['w', 'b'].map((s) => `<b>${esc(names[s])}</b>: accuracy ${avg(acc[s])}% · ${cnt[s].b} blunder${cnt[s].b === 1 ? '' : 's'}, ${cnt[s].m} mistake${cnt[s].m === 1 ? '' : 's'}, ${cnt[s].i} inaccurac${cnt[s].i === 1 ? 'y' : 'ies'} · ${cnt[s].bk} Fischer book move${cnt[s].bk === 1 ? '' : 's'}`).join('<br>') + '<br>Click the graph or a marked move to jump there. Dotted underline = a move Fischer played in that position.';
  drawGraph();
  const worst = marks.map((m, i) => ({ m, i })).filter((x) => x.m && x.m.k === 'b');
  say(worst.length ? `Biggest turning point: <b>${esc(moveLabel(worst[0].i) + S.line[worst[0].i])}??</b>${worst[0].m.better ? `, better was <b>${esc(worst[0].m.better)}</b>` : ''}. Step through the game; each mark shows the engine's better move.` : 'No blunders found. Step through to see the evaluation of each move.', 'say2');
  reviewing = false;
  save(); render();
}
function drawGraph() {
  const ev = S.review ? S.review.evals : []; const n = Math.max(ev.length - 1, 1);
  const y = (cp) => 110 - winP(cp ?? 0) * 110;
  let d = `M0,${y(ev[0])}`;
  ev.forEach((cp, i) => { if (cp != null) d += ` L${(i / n) * 400},${y(cp)}`; });
  let marks = '';
  (S.review?.marks || []).forEach((m, i) => { if (m && m.k !== 'i') marks += `<circle cx="${((i + 1) / n) * 400}" cy="${y(ev[i + 1])}" r="3.5" fill="${m.k === 'b' ? '#FF5A5A' : '#FF9A3D'}"/>`; });
  const cx = (S.cursor / n) * 400;
  $('graph').innerHTML = `<rect x="0" y="0" width="400" height="55" fill="rgba(255,255,255,0.02)"/><path d="${d} L400,110 L0,110 Z" fill="rgba(244,241,234,0.85)"/><line x1="0" y1="55" x2="400" y2="55" stroke="rgba(255,200,61,0.4)" stroke-dasharray="3 3"/>${marks}<line x1="${cx}" y1="0" x2="${cx}" y2="110" stroke="#FFC83D" stroke-width="1.5"/>`;
}
$('graph').addEventListener('click', (e) => {
  if (!S.review) return; const r = e.currentTarget.getBoundingClientRect();
  goTo(Math.round(((e.clientX - r.left) / r.width) * (S.review.evals.length - 1)));
});

function goTo(n) {
  n = Math.max(0, Math.min(S.line.length, n));
  if (n === S.cursor) return;
  S.cursor = n; S.selected = null;
  S.arrows = [];
  if (S.review && S.review.marks[n - 1] && S.review.marks[n - 1].better) {
    const m = S.review.marks[n - 1];
    try { const mv = chessAt(n - 1).move(m.better); S.arrows.push({ from: mv.from, to: mv.to, c: 'g' }); } catch (e) {}
    say(`<b>${esc(moveLabel(n - 1) + S.line[n - 1] + m.s)}</b> · Better was <b>${esc(m.better)}</b> (gold arrow). Eval after the move: ${fmtCp(S.review.evals[n])}.`, 'say2');
  }
  if (S.mode === 'analyze') refreshAnalysis();
  if (S.review) drawGraph();
  save(); render();
}

// ---------- Fischer's game library ----------
function loadGame(gi, ply = 0) {
  getEngine().stop(); S.gameToken = (S.gameToken || 0) + 1; S.botThinking = false;
  boardEl.querySelectorAll('.banner').forEach((b) => b.remove());
  const g = S.data.games[gi];
  S.mode = 'analyze'; S.startFen = START; S.line = g._m.slice(); S.savedLine = g._m.slice(); S.cursor = ply;
  S.gameInfo = { gi }; S.review = null; S.over = null; S.arrows = []; S.lastEval = null;
  S.orient = g.c; $('reviewBox').style.display = 'none'; $('reviewSum').textContent = '';
  setTab('analyze');
  say(`<b>${esc(g.w)} – ${esc(g.b)}</b>, ${esc(g.e)}${g.s && g.s !== '?' ? ', ' + esc(g.s) : ''} ${esc(g.y)}${g.rd ? ', round ' + esc(g.rd) : ''}. Result ${esc(g.r)}${openingName(g.eco) ? ' · ' + esc(openingName(g.eco)) + ' (' + esc(g.eco) + ')' : ''}. Use ◀ ▶ or the arrow keys to step through. Press <b>Review game</b> to have the engine grade every move, or <b>Play Bobby from here</b> to take over his opponent's side.`, 'say2');
  save(); render(); refreshAnalysis();
}
function renderGames() {
  const q = $('gq').value.trim().toLowerCase(), col = $('gcol').value, res = $('gres').value;
  const words = q.split(/\s+/).filter(Boolean);
  const rows = []; let n = 0;
  S.data.games.forEach((g, i) => {
    if (col && g.c !== col) return;
    if (res) { const p = g.r === '1/2-1/2' ? 'h' : (g.r === '1-0') === (g.c === 'w') ? '1' : '0'; if (p !== res) return; }
    if (words.length && !words.every((w) => g._q.includes(w))) return;
    n++;
    if (rows.length < 400) rows.push(`<tr class="click" data-gi="${i}"><td>${esc(g.y)}</td><td>${g.c === 'w' ? '<b>' : ''}${esc(g.w.split(',')[0])}${g.c === 'w' ? '</b>' : ''}</td><td>${g.c === 'b' ? '<b>' : ''}${esc(g.b.split(',')[0])}${g.c === 'b' ? '</b>' : ''}</td><td>${esc(g.r.replace('1/2-1/2', '½–½'))}</td><td class="small">${esc(openingName(g.eco) || g.eco)}</td></tr>`);
  });
  $('gbody').innerHTML = rows.join('') || '<tr><td colspan="5" class="mute">No games match.</td></tr>';
  $('gcount').textContent = `${n} of ${S.data.games.length} games`;
}
const FAMOUS = [
  { t: 'Game of the Century, 1956', f: (g) => /byrne/i.test(g.w) && g.y === '1956' },
  { t: 'Spassky, Game 6, 1972', f: (g) => /spassky/i.test(g.b) && g.y === '1972' && /^c4/.test(g.m) },
  { t: 'Spassky, Game 3, 1972', f: (g) => /spassky/i.test(g.w) && g.y === '1972' && g.r === '0-1' && /Nf6.*e6.*c5.*d6/.test(g.m.slice(0, 40)) },
  { t: 'Larsen 6–0, 1971', f: (g) => /larsen/i.test(g.w + g.b) && g.y === '1971' && g.c === 'w' },
  { t: 'Taimanov 6–0, 1971', f: (g) => /taimanov/i.test(g.w + g.b) && g.y === '1971' },
  { t: 'Petrosian, 1971', f: (g) => /petrosian/i.test(g.w + g.b) && g.y === '1971' && g.r !== '1/2-1/2' && ((g.r === '1-0') === (g.c === 'w')) },
  { t: 'Beats Tal, Bled 1961', f: (g) => /tal,/i.test(g.b) && g.y === '1961' && g.r === '1-0' },
  { t: 'Spassky rematch, 1992', f: (g) => /spassky/i.test(g.w + g.b) && g.y === '1992' && g.c === 'w' && g.r === '1-0' },
];
function renderFamous() {
  $('famous').innerHTML = FAMOUS.map((f) => { const gi = S.data.games.findIndex(f.f); return gi < 0 ? '' : `<button class="chip" data-gi="${gi}">${esc(f.t)}</button>`; }).join('');
}

// ---------- Style tab ----------
function renderStyle() {
  const P = S.data.profile;
  const bars = (arr, total, fmt) => arr.map(([k, v]) => `<div class="bar"><span>${esc(fmt ? fmt(k) : k)}</span><i style="width:${Math.max(3, (100 * v) / total)}%"></i><em>${v}</em></div>`).join('');
  const sumF = P.firstMoves.reduce((a, b) => a + b[1], 0), sumE = P.vsE4.reduce((a, b) => a + b[1], 0), sumD = P.vsD4.reduce((a, b) => a + b[1], 0);
  const oMax = Math.max(...P.openings.map((o) => o.n));
  $('pane-style').innerHTML = `
    <div class="lbl">What ${P.games} of his games show</div>
    <div class="stat">
      <div><b>${P.scoreWhite}%</b><span>score with White (${P.nWhite} games)</span></div>
      <div><b>${P.scoreBlack}%</b><span>score with Black (${P.nBlack} games)</span></div>
      <div><b>${P.wins}/${P.draws}/${P.losses}</b><span>wins / draws / losses</span></div>
      <div><b>${P.bVsN35} : ${P.nVsB35}</b><span>games where he had bishop vs knight : knight vs bishop at move 35</span></div>
      <div><b>${P.rook7}</b><span>rook moves to the 7th rank (opponents: ${P.oppRook7})</span></div>
      <div><b>${P.checkRate}</b><span>checks per 100 moves (opponents: ${P.oppCheckRate})</span></div>
    </div>
    <div class="lbl">First move as White</div>${bars(P.firstMoves, sumF, (k) => '1.' + k)}
    <div class="lbl">Answer to 1.e4</div>${bars(P.vsE4, sumE, (k) => '1…' + k)}
    <div class="lbl">Answer to 1.d4 / 1.c4 / 1.Nf3</div>${bars(P.vsD4, sumD, (k) => '1.' + k.replace(' ', ' … '))}
    <div class="lbl">Favorite openings</div>
    ${P.openings.map((o) => `<div class="bar"><span>${esc(o.name)}</span><i style="width:${(100 * o.n) / oMax}%"></i><em>${o.n} · ${Math.round(o.score)}%</em></div>`).join('')}
    <div class="small">Number of games · Fischer's score in them.</div>
    <div class="lbl">How Bobby Bot copies him</div>
    <div class="prin">
      <div><b>His openings, move for move.</b> For the first 25 moves the bot plays only moves Fischer actually chose in the same position, weighted by how often he played them and how well they scored. Younger Bobbys use only games up to that year. 1.e4 as White; the Najdorf and King's Indian as Black.</div>
      <div><b>Bishops over knights, in the long run.</b> By move 35 he had bishop against knight in ${P.bVsN35} games and knight against bishop in only ${P.nVsB35}; at move 25 he still had both bishops in ${P.pairAt25} games to his opponents' ${P.oppPairAt25}. He happily played Bxc6 in the Ruy Lopez, so the bot only mildly avoids giving up the bishop pair and likes breaking up the other side's pair.</div>
      <div><b>Active rooks, forcing moves.</b> His rooks reached the seventh rank ${P.rook7} times to his opponents' ${P.oppRook7}, and he gave ${P.checkRate} checks per 100 moves to their ${P.oppCheckRate}. Rooks to open files and the seventh rank, and checks, get a bonus.</div>
      <div><b>Clean structure, simple wins.</b> Doubled and isolated pawns cost points; when ahead it trades pieces (especially queens) and heads for a won ending. ${P.queenlessBy30}% of his games were queenless by move 30, and he scored ${P.queenlessScore}% in them.</div>
      <div><b>Development and king safety first.</b> Early queen trips and king walks are discouraged; castling, central pawns and developing moves are rewarded.</div>
      <div><b>Always objective.</b> Style only decides between moves the engine rates close together. The full-strength Bobby lets style override the engine's top move only within 0.18 pawns, so it never "plays pretty" into a worse position.</div>
    </div>
    <p class="small" style="margin-top:14px">Built from ${P.games} games (${P.years[0]?.[0]}–${P.years[P.years.length - 1]?.[0]}) in public PGN collections. Data built ${esc(S.data.built)}.</p>`;
}

// ---------- Tabs, controls ----------
function setTab(t) {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.id === 'pane-' + t));
  if (t === 'analyze' && S.mode === 'play' && (S.over || !S.line.length)) { S.mode = 'analyze'; save(); }
  if (t === 'play' && S.mode === 'analyze') {
    S.live = false; $('optLive').checked = false; $('liveBox').style.display = 'none'; if (engine) engine.stop();
    say('You are in analysis. Press <b>New game</b> to play Bobby, or go back to Analyze and use <b>Play Bobby from here</b>.');
  }
  if (t === 'analyze') refreshAnalysis();
  render();
}
document.querySelector('.tabs').addEventListener('click', (e) => { const t = e.target.dataset.tab; if (t) setTab(t); });
function renderLevels() {
  $('levels').innerHTML = LEVELS.map((l) => `<button class="lv${l === S.level ? ' on' : ''}" data-id="${l.id}"><span>${esc(l.name)}<small>${esc(l.note)}</small></span><span class="st">${esc(l.tag)}</span></button>`).join('');
}
$('levels').addEventListener('click', (e) => {
  const b = e.target.closest('.lv'); if (!b) return;
  S.level = LEVELS.find((l) => l.id === b.dataset.id); renderLevels(); save(); render();
  if (S.mode === 'play' && S.line.length && !S.over) say(`Now playing <b>${esc(S.level.name)}</b> for the rest of this game.`);
});
$('colorPick').addEventListener('click', (e) => {
  const c = e.target.dataset.color; if (!c) return;
  S.pickColor = c; document.querySelectorAll('#colorPick .chip').forEach((b) => b.classList.toggle('on', b.dataset.color === c)); save();
});
$('optBook').onchange = (e) => { S.book = e.target.checked; save(); };
$('optEval').onchange = (e) => { S.showEval = e.target.checked; save(); render(); if (S.showEval) evalNow(); };
$('optLive').onchange = (e) => { S.live = e.target.checked; if (!S.live) { getEngine().stop(); $('liveBox').style.display = 'none'; S.arrows = []; } refreshAnalysis(); render(); };
$('newGame').onclick = newGame;
$('takeback').onclick = takeback;
$('hint').onclick = hint;
$('resign').onclick = () => { if (S.mode === 'play' && !S.over && S.line.length) { getEngine().stop(); S.gameToken++; endGame(S.userColor === 'w' ? '0-1' : '1-0'); render(); } };
$('bobbyPick').onclick = bobbyPick;
$('review').onclick = startReview;
$('playFromHere').onclick = playFromHere;
$('restoreGame').onclick = () => { if (S.savedLine) { S.line = S.savedLine.slice(); S.review = null; save(); render(); refreshAnalysis(); } };
$('navStart').onclick = () => goTo(0);
$('navPrev').onclick = () => goTo(S.cursor - 1);
$('navNext').onclick = () => goTo(S.cursor + 1);
$('navEnd').onclick = () => goTo(S.line.length);
$('flip').onclick = () => { S.orient = S.orient === 'w' ? 'b' : 'w'; save(); render(); };
document.addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.key === 'ArrowLeft') goTo(S.cursor - 1); else if (e.key === 'ArrowRight') goTo(S.cursor + 1);
  else if (e.key === 'Home') goTo(0); else if (e.key === 'End') goTo(S.line.length);
  else if (e.key === 'f') $('flip').click(); else return;
  e.preventDefault();
});
for (const id of ['moves1', 'moves2']) $(id).addEventListener('click', (e) => { const i = e.target.closest('.mv')?.dataset.i; if (i) goTo(+i); });
$('liveLines').addEventListener('click', (e) => {
  const u = e.target.closest('[data-u]')?.dataset.u; if (!u) return;
  try { playSan(chessAt().move(uciToMove(u)).san, true); } catch (err) {}
});
$('bookHere').addEventListener('click', (e) => {
  const a = e.target.closest('a'); if (!a) return; e.preventDefault();
  if (a.dataset.san) { if (S.mode === 'analyze') playSan(a.dataset.san, true); }
  else if (a.dataset.gi) loadGame(+a.dataset.gi, +a.dataset.ply);
});
$('gbody').addEventListener('click', (e) => { const r = e.target.closest('tr[data-gi]'); if (r) loadGame(+r.dataset.gi); });
$('famous').addEventListener('click', (e) => { const b = e.target.closest('[data-gi]'); if (b) loadGame(+b.dataset.gi); });
for (const id of ['gq', 'gcol', 'gres']) $(id).addEventListener('input', renderGames);

function exportPgn() {
  const c = new Chess(S.startFen);
  if (S.startFen !== START) { c.setHeader('SetUp', '1'); c.setHeader('FEN', S.startFen); }
  for (const s of S.line) c.move(s);
  const d = new Date(); const date = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  if (S.gameInfo) {
    const g = S.data.games[S.gameInfo.gi];
    c.setHeader('Event', g.e); c.setHeader('Site', g.s || '?'); c.setHeader('Date', g.y ? g.y + '.??.??' : '????.??.??');
    c.setHeader('White', g.w); c.setHeader('Black', g.b); c.setHeader('Result', g.r);
  } else {
    c.setHeader('Event', S.mode === 'play' ? 'Backyard Chess Club vs Bobby Bot' : 'Analysis'); c.setHeader('Site', 'backyardchessclub.com'); c.setHeader('Date', date);
    const bot = `Bobby Bot (${S.level.name})`;
    c.setHeader('White', S.mode === 'play' ? (S.userColor === 'w' ? 'You' : bot) : '?');
    c.setHeader('Black', S.mode === 'play' ? (S.userColor === 'b' ? 'You' : bot) : '?');
    const r = S.over ? (S.over.startsWith('½') ? '1/2-1/2' : S.over) : '*'; c.setHeader('Result', r);
  }
  return c.pgn();
}
async function copy(text, label) {
  try { await navigator.clipboard.writeText(text); say(`${label} copied to the clipboard.`, 'say2'); }
  catch (e) { $('pgnBox').value = text; say(`${label} is in the box below; copy it from there.`, 'say2'); }
}
$('copyPgn').onclick = () => { const p = exportPgn(); $('pgnBox').value = p; copy(p, 'PGN'); };
$('copyFen').onclick = () => copy(chessAt().fen(), 'FEN');
$('loadPgn').onclick = () => {
  const t = $('pgnBox').value.trim(); if (!t) return;
  getEngine().stop(); S.gameToken = (S.gameToken || 0) + 1; S.botThinking = false;
  const c = new Chess();
  try {
    if (/^[rnbqkpRNBQKP1-8]+(\/[rnbqkpRNBQKP1-8]+){7}\s+[wb]/.test(t)) { c.load(t); S.startFen = c.fen(); S.line = []; }
    else {
      c.loadPgn(t);
      const h = c.getHeaders(); S.startFen = h.FEN || START; S.line = c.history();
    }
  } catch (e) { say('Could not read that. Paste a full PGN (moves with numbers) or a FEN.', 'say2'); return; }
  S.mode = 'analyze'; S.cursor = 0; S.review = null; S.gameInfo = null; S.savedLine = S.line.slice(); S.over = null; S.arrows = [];
  $('reviewBox').style.display = 'none'; $('reviewSum').textContent = '';
  say(`Loaded ${S.line.length} moves. Step through, turn on engine lines, or press <b>Review game</b>.`, 'say2');
  save(); render(); refreshAnalysis();
};

// ---------- Boot ----------
async function boot() {
  load();
  renderLevels();
  document.querySelectorAll('#colorPick .chip').forEach((b) => b.classList.toggle('on', b.dataset.color === S.pickColor));
  $('optBook').checked = S.book; $('optEval').checked = S.showEval;
  render();
  const res = await fetch(BASE + 'data/fischer.json');
  S.data = await res.json();
  for (const g of S.data.games) {
    g._m = g.m.split(' ');
    g._q = `${g.w} ${g.b} ${g.e} ${g.s} ${g.y} ${g.eco} ${openingName(g.eco)}`.toLowerCase();
  }
  $('nGames').textContent = `${S.data.games.length}`;
  renderStyle(); renderGames(); renderFamous();
  if (S.mode === 'analyze') { setTab('analyze'); }
  render();
  getEngine(); // warm up the engine in the background
  if (S.mode === 'play' && !S.over && chessAt(S.line.length).turn() !== S.userColor) { S.cursor = S.line.length; botTurn(); }
  else if (S.mode === 'play' && S.line.length === 0 && !S.over) {
    say(`Pick a Bobby and press <b>New game</b>, or just move a piece to start as White against <b>${esc(S.level.name)}</b>.`);
  } else if (S.mode === 'play' && S.over) say(`Last game: <b>${esc(S.over)}</b>. Press <b>New game</b> to play again, or Analyze to review it.`);
}
boot();
