// Shared helpers for parent (family) accounts. Used by account.js and checkout.js.
const { q, sha } = require('./_db');

const clean = (v, max = 200) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const nk = (v) => clean(v, 120).toLowerCase().replace(/\s+/g, ' ');

function cookie(req, name) {
  const m = String((req.headers && req.headers.cookie) || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : '';
}

async function sessionFamily(req) {
  const t = cookie(req, 'byc_family'); if (!t) return null;
  const rows = await q('select f.* from family_sessions s join families f on f.id = s.family_id where s.token_hash = $1 and s.expires > now()', [sha(t)]);
  return rows[0] || null;
}

// size bucket for an apparel product id
const sizeKind = (id) => /hoodie/.test(id) ? 'hoodie' : /tee/.test(id) ? 'tee' : /polo/.test(id) ? 'polo' : /jacket/.test(id) ? 'jacket' : '';

async function saveKids(fid, kids) {
  for (const k of kids) {
    const student = clean(k.student, 80); if (student.length < 3) continue;
    const ex = await q('select id from family_kids where family_id = $1 and lower(student) = $2', [fid, nk(student)]);
    const vals = [clean(k.grade, 10), clean(k.club, 60), clean(k.lichess, 40)];
    if (ex[0]) await q("update family_kids set grade = coalesce(nullif($2, ''), grade), club = coalesce(nullif($3, ''), club), lichess = coalesce(nullif($4, ''), lichess), updated = now() where id = $1", [ex[0].id, ...vals]);
    else await q('insert into family_kids (family_id, student, grade, club, lichess) values ($1, $2, $3, $4, $5)', [fid, student, ...vals]);
  }
}

async function saveSizes(fid, items) {
  const [f] = await q('select sizes from families where id = $1', [fid]); if (!f) return;
  let sizes = {}; try { sizes = JSON.parse(f.sizes || '{}') || {}; } catch (e) {}
  let changed = false;
  for (const it of items || []) { const kind = sizeKind(clean(it.id, 60)); const size = clean(it.size, 40); if (kind && size) { sizes[kind] = size; changed = true; } }
  if (changed) await q('update families set sizes = $2 where id = $1', [fid, JSON.stringify(sizes)]);
}

// true when every (child, club) pair already has a signed waiver of this version
async function waiverOnFile(fid, version, pairs) {
  if (!pairs.length) return false;
  const rows = await q('select lower(student) as s, club from family_waivers where family_id = $1 and version = $2', [fid, version]);
  const have = new Set(rows.map((r) => nk(r.s) + '|' + r.club));
  return pairs.every(([student, club]) => have.has(nk(student) + '|' + club));
}

async function saveWaivers(fid, version, signature, ip, pairs) {
  for (const [student, club] of pairs) {
    const ex = await q('select id from family_waivers where family_id = $1 and version = $2 and lower(student) = $3 and club = $4', [fid, version, nk(student), club]);
    if (!ex[0]) await q('insert into family_waivers (family_id, student, club, version, signature, ip) values ($1, $2, $3, $4, $5, $6)', [fid, clean(student, 80), club, version, clean(signature, 80), clean(ip, 60)]);
  }
}

module.exports = { clean, nk, cookie, sessionFamily, saveKids, saveSizes, waiverOnFile, saveWaivers, sizeKind };
