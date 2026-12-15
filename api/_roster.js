// Paid registrations -> coach portal roster. Idempotent: safe to run on the thank-you page and again from Stripe sync.
const { q } = require('./_db');

const clean = (v, max = 200) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max);

// s = Stripe checkout session (paid). Returns number of new roster rows.
async function importSession(s) {
  if (!s || s.payment_status !== 'paid') return 0;
  try { await require('./_credits').markUsed(s); } catch (e) { console.error('credit mark failed', e && e.message); }
  const md = s.metadata || {};
  if (String(md.kind || '').indexOf('session') < 0) return 0;
  const session = clean(md.session || 'Backyard Chess Club · Winter 2026', 60);
  const email = clean((s.customer_details && s.customer_details.email) || s.customer_email || '', 120).toLowerCase();
  const phone = clean(s.customer_details && s.customer_details.phone, 30);
  const parent = clean(md.parent || (s.customer_details && s.customer_details.name) || '', 80);
  const paid = new Date((s.created || 0) * 1000).toISOString();
  let added = 0;
  for (const [k, v] of Object.entries(md).filter(([k]) => /^student_\d+$/.test(k)).sort()) {
    const p = String(v).split(' | ');
    const student = clean(p[0], 80); if (!student) continue;
    const grade = clean(p[1], 20); const clubDay = clean(p[2], 60);
    const club = clean(clubDay.split(' · ')[0], 40); const dayName = clean(clubDay.split(' · ')[1] || '', 20);
    const get = (lbl) => { const f = p.find((x) => x.indexOf(lbl + ':') === 0); return f ? clean(f.slice(lbl.length + 1), 200) : ''; };
    const missing = get('missing'); const lichess = get('lichess').replace(/^-$/, '');
    const parts = student.split(/\s+/); const first = parts[0]; const last = parts.slice(1).join(' ');
    // find or create the player on that club's roster
    // Baldwin Park Thursday is split into Fischer and Magnus: keep a returning kid in their group, new kids start in Fischer (coaches can move them)
    const clubs = club === 'Baldwin Park' ? ['Fischer', 'Magnus'] : [club];
    let [pl] = await q('select id from players where lower(first) = lower($1) and lower(last) = lower($2) and club in ($3, $4) order by active desc, id limit 1', [first, last, clubs[0], clubs[clubs.length - 1]]);
    if (!pl) [pl] = await q('insert into players (first, last, club, grade) values ($1, $2, $3, $4) returning id', [first, last, clubs[0], grade]);
    else await q("update players set active = true, grade = case when $2 <> '' then $2 else grade end where id = $1", [pl.id, grade]);
    const ins = await q(`insert into registrations (session_id, n, session, club, day_name, student, grade, parent, email, phone, missing, lichess, amount_cents, paid_at, player_id)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) on conflict (session_id, n) do nothing returning n`,
      [s.id, parseInt(k.slice(8), 10), session, club, dayName, student, grade, parent, email, phone, missing, lichess, s.amount_total || 0, paid, pl.id]);
    if (ins[0]) added++;
  }
  return added;
}

// Pull recent paid checkouts from Stripe so nothing is missed (e.g. a parent closed the tab before the thank-you page).
let lastSync = 0;
async function syncFromStripe(force) {
  const key = process.env.STRIPE_SECRET_KEY; if (!key) return 0;
  if (!force && Date.now() - lastSync < 3 * 60 * 1000) return 0;
  lastSync = Date.now();
  const since = Math.floor(Date.UTC(2026, 10, 15) / 1000); // Winter 2026 registration opened after Nov 15
  let after = '', added = 0;
  for (let page = 0; page < 10; page++) {
    const u = 'https://api.stripe.com/v1/checkout/sessions?limit=100&status=complete&created[gte]=' + since + (after ? '&starting_after=' + after : '');
    const r = await fetch(u, { headers: { Authorization: 'Bearer ' + key } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(j.data)) break;
    for (const s of j.data) added += await importSession(s);
    if (!j.has_more || !j.data.length) break;
    after = j.data[j.data.length - 1].id;
  }
  return added;
}

module.exports = { importSession, syncFromStripe };
