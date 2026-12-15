// USCF rating lookup by name (Florida players) via the public US Chess ratings API (ratings.uschess.org's backend).
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');

// Returns { id, rating } for a single exact Florida name match, { ambiguous: n } for several, or null for none.
async function lookup(first, last) {
  if (!first || !last) return null;
  const u = 'https://ratings-api.uschess.org/api/v1/members?Fuzzy=' + encodeURIComponent(first + ' ' + last) + '&Size=40';
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(u, { headers: { Accept: 'application/json' }, signal: ctl.signal });
    if (!r.ok) throw new Error('US Chess ' + r.status);
    const j = await r.json();
    const items = (j.items || []).filter((m) => (m.stateRep || m.state || '') === 'FL' && norm(m.firstName) === norm(first) && norm(m.lastName) === norm(last));
    if (!items.length) return null;
    if (items.length > 1) return { ambiguous: items.length };
    const m = items[0], R = (sys) => ((m.ratings || []).find((x) => x.ratingSystem === sys && x.rating) || {}).rating;
    return { id: String(m.id), rating: R('R') || R('Q') || null };
  } finally { clearTimeout(t); }
}

// Ratings from the Nationals page are newer than US Chess until Nationals is rated, so lookups don't overwrite them before Dec 22.
// Look up players not checked in the last 7 days (a few per call so pages stay fast).
async function refresh(q, limit = 6, ids) {
  const rows = ids && ids.length
    ? await q('select id, first, last from players where id = any($1::int[])', ['{' + ids.join(',') + '}'])
    : await q("select p.id, p.first, p.last from players p where p.active and exists (select 1 from registrations r where r.player_id = p.id) and (p.uscf_checked is null or p.uscf_checked < now() - interval '7 days') order by p.uscf_checked nulls first limit $1", [limit]);
  let found = 0;
  await Promise.all(rows.map(async (p) => {
    try {
      const m = await lookup(p.first, p.last);
      if (m && m.id) { found++; await q('update players set uscf_id = $1, rating = case when now() < timestamptz \'2026-12-22\' then rating else coalesce($2, rating) end, uscf_checked = now(), uscf_note = $3 where id = $4', [m.id, m.rating, '', p.id]); }
      else await q('update players set uscf_checked = now(), uscf_note = $1 where id = $2', [m && m.ambiguous ? m.ambiguous + ' FL matches' : 'Not found', p.id]);
    } catch (e) { console.error('uscf lookup', p.id, e && e.message); }
  }));
  return { checked: rows.length, found };
}

module.exports = { lookup, refresh };
