// One-time account credits. A credit comes off a family's checkout total automatically when they are signed in,
// and is used up only once that checkout is actually paid (an abandoned checkout keeps the credit).
// To give a family credit, add a line to GRANTS with a new unique key.
const { q, migrate } = require('./_db');

const GRANTS = [
  // Grace Hsu (Hsu family), Dec 2026: $157.50 off her next order, host checkout included
  { key: 'hsu-2026-12', cents: 15750, label: 'BYC account credit', emails: ['vipahs@hotmail.com'], names: ['grace hsu', 'vincent hsu'] },
];

const matches = (g, fam) => {
  const email = String(fam.email || '').toLowerCase(); const name = String(fam.name || '').toLowerCase().trim();
  if (g.emails.includes(email)) return true;
  return g.names.some((n) => n.includes(' ') ? name === n : name.split(/\s+/).includes(n));
};

// the credit this signed-in family can use right now (or null)
async function available(fam) {
  if (!fam) return null;
  await migrate();
  for (const g of GRANTS) {
    if (!matches(g, fam)) continue;
    const [used] = await q('select 1 from family_credit_uses where key = $1', [g.key]);
    if (!used) return g;
  }
  return null;
}

// called with every paid Stripe checkout session: marks its credit as used
async function markUsed(s) {
  const md = (s && s.metadata) || {};
  if (!s || s.payment_status !== 'paid' || !md.credit) return;
  const [key, cents] = String(md.credit).split(':');
  await migrate();
  await q('insert into family_credit_uses (key, session_id, cents, family_id) values ($1, $2, $3, $4) on conflict (key) do nothing',
    [key, s.id, parseInt(cents, 10) || 0, parseInt(md.family, 10) || null]);
}

module.exports = { available, markUsed, GRANTS };
