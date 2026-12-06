// Is this child on the BYC Nationals Suite roster? Fuzzy match (typos, nicknames, a different last name).
// The roster lives only in the SUITE_ROSTER environment variable ("First Last|First Last|..."), never in this public repo.
// Answers only yes/no, so the list itself is never exposed.

const NICK = {
  nick: ['nikolas', 'nicholas', 'nicolas', 'nico'], nicky: ['nikolas', 'nicholas', 'nico'], niko: ['nikolas', 'nico'], nik: ['nikolas'],
  callie: ['caroline'], carrie: ['caroline'], caro: ['caroline'], carol: ['caroline'], lina: ['caroline'],
  gus: ['augustus', 'august', 'gus'], augie: ['augustus', 'august', 'gus'],
  alex: ['alexander', 'alexandra', 'alex', 'xander'], xander: ['alexander', 'xander'], zander: ['xander', 'alexander'],
  dan: ['danny', 'daniel'], danny: ['daniel', 'danny'], daniel: ['danny'],
  dave: ['david'], davey: ['david'], david: ['david'],
  matt: ['matthew'], matty: ['matthew'], matthew: ['matthew'],
  joe: ['joseph'], joey: ['joseph'], jo: ['joseph'],
  sam: ['samarth', 'samuel'], sammy: ['samarth'],
  zak: ['zakariya'], zack: ['zakariya'], zach: ['zakariya'], zac: ['zakariya'], zakaria: ['zakariya'], zakariyah: ['zakariya'],
  charlie: ['charlotte'], lottie: ['charlotte'], char: ['charlotte'],
  rey: ['reyansh'], rey_: ['reyansh'], ray: ['reyansh'], vish: ['vishal'], shy: ['shyam'], krishna: ['krish'],
  tris: ['tristan'], mav: ['maverick'], ricky: ['maverick'], george: ['george'], georgie: ['george'],
  mark: ['mark'], marky: ['mark'], penny: ['penn'], panagiotis: ['panos'], pano: ['panos'], landen: ['landon'],
  andy: ['angad'], ari: ['ari'], aryan: ['aarav'], aaru: ['aarav'], mike: ['mihai'], mikey: ['mihai'], myro: ['myron'],
  evan: ['evan'], ethan: ['ethan'], fin: ['finley'], finn: ['finley'], kyle: ['kyle'], luke: ['lucas'], luca: ['lucas'],
};

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z\s-]/g, '').replace(/\s+/g, ' ').trim();
const flat = (s) => s.replace(/[\s-]/g, '');

function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const close = (a, b) => { if (!a || !b) return false; const t = Math.max(a.length, b.length) <= 4 ? 1 : 2; return lev(a, b) <= t; };

function firstMatches(typed, real) {
  if (!typed || !real) return false;
  if (typed === real || close(typed, real)) return true;
  if ((NICK[typed] || []).some((r) => r === real || close(r, real))) return true;
  if ((NICK[real] || []).includes(typed)) return true;
  if (typed.length >= 3 && real.startsWith(typed)) return true; // "Nik" -> Nikolas
  if (real.length >= 3 && typed.startsWith(real)) return true;
  return false;
}

function roster() {
  return String(process.env.SUITE_ROSTER || '').split('|').map((n) => norm(n)).filter((n) => n.includes(' '))
    .map((n) => { const parts = n.split(' '); return { first: flat(parts[0]), last: flat(parts.slice(1).join(' ')) }; });
}

function onRoster(first, last) {
  const f = flat(norm(first)), l = flat(norm(last));
  if (!f) return false;
  const R = roster();
  // 1. last name right (or a typo away) and the first name fits (typo, nickname, prefix) or shares the first letter
  if (l && R.some((r) => close(l, r.last) && (firstMatches(f, r.first) || f[0] === r.first[0]))) return true;
  // 2. a different last name: the exact first name, and only one roster kid has it
  const byFirst = R.filter((r) => r.first === f);
  if (byFirst.length === 1) return true;
  return false;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};
  const first = String(b.first || '').slice(0, 60), last = String(b.last || '').slice(0, 60);
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ match: onRoster(first, last) }));
};
module.exports.onRoster = onRoster;
