// Creates a Stripe Checkout Session for the shop cart, Winter session registration or summer camp.
// Prices are always computed here from _catalog.json, never trusted from the browser.
const CAT = require('./_catalog.json');

const PICKUP = [['Baldwin Park', 'baldwin'], ['Audubon Park', 'audubon'], ['Dr. Phillips', 'drphillips']];
const CLUBS = ['Baldwin Park · Monday', 'Baldwin Park · Thursday', 'Audubon Park · Tuesday', 'Dr. Phillips · Thursday', 'Dr. Phillips · Sunday'];
const GRADES = ['K', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
const CARE = { regular: ['Regular 9:00–4:00', 0], early: ['Early drop-off 8:30', 35], late: ['Late pick-up 4:30', 35], extended: ['Extended 8:30–4:30', 60] };

function clean(v, max = 200) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }

// Stripe expects application/x-www-form-urlencoded with bracket notation for nested values.
function encode(obj, prefix, out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') encode(v, key, out);
    else out.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(v)));
  }
  return out.join('&');
}

function bad(res, msg, code = 400) { res.status(code).json({ error: msg }); }

module.exports = async (req, res) => {
  if (req.method !== 'POST') return bad(res, 'Method not allowed', 405);
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return bad(res, 'Online checkout is being set up. Please call or text (407) 223-4466 to pay.', 503);

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const origin = `https://${host}`;

  const params = {
    mode: 'payment',
    allow_promotion_codes: 'true',
    phone_number_collection: { enabled: 'true' },
    success_url: `${origin}/thank-you?session_id={CHECKOUT_SESSION_ID}`,
    line_items: {},
    metadata: {},
    payment_intent_data: { metadata: {} },
  };
  const meta = (k, v) => { const s = clean(v, 480); if (s) { params.metadata[k] = s; params.payment_intent_data.metadata[k] = s; } };
  const line = (i, name, desc, cents, qty) => {
    params.line_items[i] = { quantity: qty, price_data: { currency: 'usd', unit_amount: cents, product_data: Object.assign({ name: clean(name, 120) }, desc ? { description: clean(desc, 300) } : {}) } };
  };

  if (body.type === 'shop') {
    const items = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
    if (!items.length) return bad(res, 'Your cart is empty.');
    const merged = {};
    for (const it of items) {
      const p = CAT.products[clean(it.id, 60)];
      const size = clean(it.size, 40);
      const qty = Math.floor(Number(it.qty));
      if (!p || !p.variants[size] || !(qty >= 1 && qty <= 20)) return bad(res, 'Something in your cart is no longer available. Please refresh the page.');
      const k = p.id + '|' + size;
      merged[k] = (merged[k] || 0) + qty;
    }
    let i = 0; const summary = [];
    for (const [k, qty] of Object.entries(merged)) {
      const [id, size] = k.split('|');
      const p = CAT.products[id]; const [price, stock] = p.variants[size];
      if (stock !== null && qty > stock) return bad(res, stock > 0 ? `Only ${stock} left of ${p.name} (${size}).` : `${p.name} (${size}) just sold out.`);
      const one = Object.keys(p.variants).length === 1;
      line(i++, p.name, one ? '' : 'Size: ' + size, price * 100, qty);
      summary.push(`${qty}x ${p.name}${one ? '' : ' (' + size + ')'}`);
    }
    params.cancel_url = `${origin}/shop`;
    params.custom_fields = {
      0: { key: 'pickup', type: 'dropdown', label: { type: 'custom', custom: 'Pickup at club' }, dropdown: { options: Object.fromEntries(PICKUP.map(([l, v], n) => [n, { label: l, value: v }])) } },
      1: { key: 'student', type: 'text', optional: 'true', label: { type: 'custom', custom: 'Student name (for pickup)' } },
    };
    params.payment_intent_data.description = 'BYC shop order';
    meta('kind', 'shop'); meta('order', summary.join('; '));
  } else if (body.type === 'session') {
    const s = CAT.session;
    const DAYS = { Monday: ['Dec 7', 'Dec 14', 'Jan 4', 'Jan 11'], Tuesday: ['Dec 8', 'Dec 15', 'Jan 5', 'Jan 12'], Thursday: ['Dec 10', 'Dec 17', 'Jan 7', 'Jan 14'], Sunday: ['Dec 13', 'Dec 20', 'Jan 10', 'Jan 17'] };
    const student = clean(body.student, 80), grade = clean(body.grade, 10), club = clean(body.club, 60), parent = clean(body.parent, 80);
    if (student.length < 3 || !GRADES.includes(grade) || !CLUBS.includes(club) || parent.length < 2) return bad(res, 'Please fill in every required field.');
    const classDates = DAYS[club.split(' · ')[1]] || [];
    const missedDates = [...new Set((Array.isArray(body.missedDates) ? body.missedDates : []).map((d) => clean(d, 10)))].filter((d) => classDates.includes(d));
    if (missedDates.length > 3) return bad(res, 'You can miss up to 3 classes.');
    const missed = missedDates.length;
    const early = Date.now() < Date.parse(s.early_until_utc);
    const base = early ? s.price_early : s.price;
    const total = base - missed * s.per_missed;
    line(0, s.name, `${student} · ${grade} · ${club}${missed ? ` · missing ${missedDates.join(', ')} (−$${missed * s.per_missed})` : ''}${early ? ' · early bird' : ''}`, total * 100, 1);
    params.cancel_url = `${origin}/register/winter`;
    params.payment_intent_data.description = `${s.name}: ${student}`;
    meta('kind', 'session'); meta('student', student); meta('grade', grade); meta('club', club); meta('parent', parent);
    meta('missed_classes', String(missed)); meta('missed_dates', missedDates.join(', ') || 'none'); meta('lichess', body.lichess); meta('pricing', early ? 'early bird' : 'regular');
  } else if (body.type === 'camp') {
    const week = body.week === 'july' ? 'july' : body.week === 'june' ? 'june' : '';
    const care = CARE[body.care] ? body.care : '';
    const lunch = body.lunch === true;
    const c = CAT.camps[week];
    const student = clean(body.student, 80), grade = clean(body.grade, 10), parent = clean(body.parent, 80);
    if (!c || !care) return bad(res, 'Please choose a camp week and schedule.');
    if (student.length < 3 || !GRADES.includes(grade) || parent.length < 2) return bad(res, 'Please fill in every required field.');
    let i = 0;
    line(i++, c.name, `${student} · ${grade} · ${c.dates}`, c.base * 100, 1);
    if (CARE[care][1]) line(i++, 'Camp · ' + CARE[care][0], c.dates, CARE[care][1] * 100, 1);
    if (lunch) line(i++, 'Camp · Lunch all week', c.dates, c.lunch * 100, 1);
    params.cancel_url = `${origin}/register/camp#${week}`;
    params.payment_intent_data.description = `${c.name}: ${student}`;
    meta('kind', 'camp'); meta('week', c.dates); meta('student', student); meta('grade', grade); meta('parent', parent);
    meta('schedule', CARE[care][0]); meta('lunch', lunch ? 'yes' : 'no'); meta('notes', body.notes);
  } else {
    return bad(res, 'Unknown checkout type.');
  }

  try {
    const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: encode(params),
    });
    const d = await r.json();
    if (!r.ok || !d.url) {
      console.error('stripe error', d && d.error && d.error.message);
      return bad(res, 'Checkout could not start. Please try again or call (407) 223-4466.', 502);
    }
    res.status(200).json({ url: d.url });
  } catch (e) {
    console.error('checkout failed', e && e.message);
    bad(res, 'Checkout could not start. Please try again or call (407) 223-4466.', 502);
  }
};
