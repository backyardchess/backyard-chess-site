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

function roster(event) {
  const raw = event === 'states' ? process.env.STATES_ROSTER : process.env.SUITE_ROSTER;
  return String(raw || '').split('|').map((n) => n.trim()).filter(Boolean).map((n) => {
    let first, last;
    if (n.includes(';')) { [first, last] = n.split(';'); } else { const parts = norm(n).split(' '); first = parts[0]; last = parts.slice(1).join(' '); }
    first = norm(first); last = flat(norm(last));
    const firsts = [flat(first), ...first.split(' ')].filter(Boolean);
    return { first: flat(first), firsts, last, raw: n.replace(';', ' ').replace(/\s+/g, ' ').trim() };
  }).filter((r) => r.first && r.last);
}

// The roster kid this typed name points to (their roster spelling), or null.
function findRoster(first, last, event) {
  const f = flat(norm(first)), l = flat(norm(last));
  if (!f) return null;
  const R = roster(event);
  const fits = (r) => r.firsts.some((rf) => firstMatches(f, rf));
  // 1. last name right (or a typo away) and the first name fits (typo, nickname, prefix, middle name) or shares the first letter
  if (l) {
    const hits = R.filter((r) => close(l, r.last) && (fits(r) || r.firsts.some((rf) => rf[0] === f[0])));
    if (hits.length) return (hits.find(fits) || hits[0]).raw;
  }
  // 2. a different last name: an exact first name that only one roster kid has
  const byFirst = R.filter((r) => r.firsts.includes(f));
  if (byFirst.length === 1) return byFirst[0].raw;
  return null;
}
const onRoster = (first, last, event) => !!findRoster(first, last, event);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
  if (!(await require('./_limit').allow(req, 'suite', 60, 3600))) return require('./_limit').tooMany(res, true);
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};
  const first = String(b.first || '').slice(0, 60), last = String(b.last || '').slice(0, 60);
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ match: onRoster(first, last, b.event === 'states' ? 'states' : 'nationals') }));
};
module.exports.onRoster = onRoster;
module.exports.findRoster = findRoster;
