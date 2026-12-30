// Creates a Stripe Checkout Session for the shop cart, Winter session registration or summer camp.
// Prices are always computed here from _catalog.json, never trusted from the browser.
const CAT = require('./_catalog.json');
const crypto = require('crypto');
const { WAIVER_VERSION, waiverText, waiverKey } = require('./_waiver.js');
const db = require('./_db');
const PRICING = require('./_pricing.js');
const FAM = require('./_family');
// host-family link: sha256 of the private code. Hosts get 50% off each lesson they attend ($27.50 per attended lesson); Suites are not discounted.
const HOST_HASHES = ['0324281b77b5d194de50f017a24a30a11b0804fc97464ac8a05715fcd5b24cd3'];
const hostOf = (code) => { const c = clean(code, 40); return !!c && HOST_HASHES.includes(crypto.createHash('sha256').update(c).digest('hex')); };

const PICKUP = [['Audubon Park', 'audubon'], ['Baldwin Park', 'baldwin'], ['Dr. Phillips', 'drphillips'], ['Windermere', 'windermere']];
const WAIVER_REQUIRED = false; // paused Dec 6, 2026 while the attorney reviews it (also regpages.py WAIVER_ON)
const CAMP_OPEN = true;
const CLUBS = ['Winter Park · Monday', 'Audubon Park · Tuesday', 'Baldwin Park · Thursday', 'Windermere · Thursday', 'Dr. Phillips · Sunday'];
// Spring 2027 club days and class dates (no class Feb 15). Same list as register/spring/index.html
const SPRING_CLUBS = ['Winter Park · Monday', 'Audubon Park · Tuesday', 'Baldwin Park · Thursday', 'Dr. Phillips · Sunday'];
const SPRING_DAYS = { Monday: ['Jan 18', 'Jan 25', 'Feb 1', 'Feb 8', 'Feb 22', 'Mar 1', 'Mar 8'], Tuesday: ['Jan 19', 'Jan 26', 'Feb 2', 'Feb 9', 'Feb 16', 'Feb 23', 'Mar 2', 'Mar 9'], Thursday: ['Jan 21', 'Jan 28', 'Feb 4', 'Feb 11', 'Feb 18', 'Feb 25', 'Mar 4', 'Mar 11'], Sunday: ['Jan 24', 'Jan 31', 'Feb 7', 'Feb 14', 'Feb 21', 'Feb 28', 'Mar 7', 'Mar 14'] };
// club days with no class (e.g. coaches at Nationals): taken off automatically
const NO_CLASS = { 'Dr. Phillips · Sunday': ['Dec 13'] };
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
  if (!(await require('./_limit').allow(req, 'checkout', 25, 3600))) return bad(res, 'Too many tries. Please wait a few minutes or call or text (407) 223-4466.', 429);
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
    custom_text: { submit: { message: 'By sharing your phone number, you agree to get calls and texts from Backyard Chess Club about classes and events. Reply STOP anytime to opt out.' } },
    success_url: `${origin}/thank-you?session_id={CHECKOUT_SESSION_ID}`,
    line_items: {},
    metadata: { sms_consent: 'v1 checkout' },
    payment_intent_data: { metadata: {} },
  };
  const meta = (k, v) => { const s = clean(v, 480); if (s) { params.metadata[k] = s; params.payment_intent_data.metadata[k] = s; } };
  const line = (i, name, desc, cents, qty) => {
    params.line_items[i] = { quantity: qty, price_data: { currency: 'usd', unit_amount: cents, product_data: Object.assign({ name: clean(name, 120) }, desc ? { description: clean(desc, 300) } : {}) } };
  };

  let li = 0; const kinds = []; const desc = []; let parentName = ''; const waivers = [];
  // signed-in family (optional): lets a waiver already on file count, and saves children and sizes for next time
  let fam = null, onFileOk = false, freshWaiver = null; const famKids = [];
  const sessBody = body.type === 'session' ? body : body.type === 'cart' ? body.session : null;
  try {
    if (db.connected()) {
      await db.migrate(); fam = await FAM.sessionFamily(req);
      if (fam && sessBody && sessBody.waiver && sessBody.waiver.onFile === true) {
        const pairs = (Array.isArray(sessBody.kids) ? sessBody.kids : []).map((k) => [clean(k.student, 80), waiverKey(clean(k.club, 60).replace('Baldwin Park · Monday', 'Winter Park · Monday'))]);
        onFileOk = await FAM.waiverOnFile(fam.id, WAIVER_VERSION, pairs);
      }
    }
  } catch (e) { console.error('family lookup failed', e && e.message); fam = null; }
  const fail = (msg) => { throw Object.assign(new Error(msg), { user: true }); };

  const addShop = (rawItems) => {
    const items = Array.isArray(rawItems) ? rawItems.slice(0, 30) : [];
    if (!items.length) return;
    const merged = {};
    for (const it of items) {
      const p = CAT.products[clean(it.id, 60)];
      const size = clean(it.size, 40);
      const qty = Math.floor(Number(it.qty));
      if (!p || !p.variants[size] || !(qty >= 1 && qty <= 20)) fail('Something in your cart is no longer available. Please refresh the page.');
      const k = p.id + '|' + size;
      merged[k] = (merged[k] || 0) + qty;
    }
    const summary = [];
    for (const [k, qty] of Object.entries(merged)) {
      const [id, size] = k.split('|');
      const p = CAT.products[id]; const [price, stock] = p.variants[size];
      if (stock !== null && qty > stock) fail(stock > 0 ? `Only ${stock} left of ${p.name} (${size}).` : `${p.name} (${size}) just sold out.`);
      const one = Object.keys(p.variants).length === 1;
      line(li++, p.name, one ? '' : 'Size: ' + size, price * 100, qty);
      summary.push(`${qty}x ${p.name}${one ? '' : ' (' + size + ')'}`);
    }
    params.custom_fields = {
      0: { key: 'pickup', type: 'dropdown', label: { type: 'custom', custom: 'Apparel pickup at club' }, dropdown: { options: Object.fromEntries(PICKUP.map(([l, v], n) => [n, { label: l, value: v }])) } },
      1: { key: 'student', type: 'text', optional: 'true', label: { type: 'custom', custom: 'Student name (for pickup)' } },
    };
    kinds.push('shop'); desc.push('BYC shop order'); meta('order', summary.join('; '));
  };

  const addSession = (b) => {
    if (!b) return;
    const s = CAT.session;
    const DAYS = { Monday: ['Dec 7', 'Dec 14', 'Jan 4', 'Jan 11'], Tuesday: ['Dec 8', 'Dec 15', 'Jan 5', 'Jan 12'], Thursday: ['Dec 10', 'Dec 17', 'Jan 7', 'Jan 14'], Sunday: ['Dec 13', 'Dec 20', 'Jan 10', 'Jan 17'] };
    const parent = clean(b.parent, 80);
    const kids = Array.isArray(b.kids) ? b.kids : [];
    if (!kids.length || kids.length > 6) fail('Please add between 1 and 6 students.');
    if (parent.length < 2) fail('Please fill in every required field.');
    const early = Date.now() < Date.parse(s.early_until_utc);
    const host = hostOf(b.hostCode);
    const names = [];
    const nk = (v) => clean(v, 80).toLowerCase().replace(/\s+/g, ' ');
    const w = b.waiver || {};
    const onFile = w.onFile === true && onFileOk;
    if (WAIVER_REQUIRED && !onFile && (w.agreed !== true || !nk(w.signature) || nk(w.signature) !== nk(parent))) fail('Please sign the Host Venue Release and Waiver with your full name (it must match the parent name).');
    const byClub = {};
    for (const k of kids) { const c = clean(k.club, 60).replace('Baldwin Park · Monday', 'Winter Park · Monday'); (byClub[c] = byClub[c] || []).push(clean(k.student, 80)); }
    const signedAt = new Date().toISOString();
    const ip = clean(String(req.headers['x-forwarded-for'] || '').split(',')[0], 60);
    if (!WAIVER_REQUIRED) meta('waiver', 'not required (paused)');
    else if (onFile) meta('waiver', `on file in parent account ${fam.email} (${WAIVER_VERSION})`);
    else {
      for (const [club, children] of Object.entries(byClub)) waivers.push({ club, children, parent, signature: clean(w.signature, 80), signedAt, ip, version: WAIVER_VERSION, ...waiverText(parent, children, club) });
      meta('waiver', `signed by ${clean(w.signature, 80)} at ${signedAt} (${WAIVER_VERSION}, ${ip || 'ip n/a'})`);
      freshWaiver = { signature: clean(w.signature, 80), ip, pairs: Object.entries(byClub).flatMap(([club, children]) => children.map((c) => [c, waiverKey(club)])) };
    }
    if (host && b.hostAgreed !== true) fail('Please read and agree to the Host Family Requirements.');
    if (host) meta('host_family', 'yes, agreed to Host Family Requirements');
    for (let n = 0; n < kids.length; n++) {
      const k = kids[n];
      const student = clean(k.student, 80), grade = clean(k.grade, 10), club = clean(k.club, 60).replace('Baldwin Park · Monday', 'Winter Park · Monday');
      if (student.length < 3 || !GRADES.includes(grade) || !CLUBS.includes(club)) fail('Please fill in every required field for the Winter session.');
      const off = NO_CLASS[club] || [];
      const classDates = (DAYS[club.split(' · ')[1]] || []).filter((d) => !off.includes(d));
      const missedDates = [...new Set((Array.isArray(k.missedDates) ? k.missedDates : []).map((d) => clean(d, 10)))].filter((d) => classDates.includes(d));
      if (missedDates.length > 3) fail('Each student can miss up to 3 classes.');
      const missed = missedDates.length;
      const offTxt = off.length ? ` · no class ${off.join(', ')} (Nationals, −$${off.length * s.per_missed})` : '';
      const natsOver = Date.now() > Date.parse('2026-12-14T05:00:00Z'); // Nationals (Dec 11-13) has passed: no Nationals Suite charge
      const skipN = natsOver || k.skipNationals === true;
      const skips = [skipN && !natsOver ? 'Nationals' : '', k.skipStates === true ? 'States' : ''].filter(Boolean);
      // lessons, Suites, late fee and items are priced separately; only lessons can be discounted (see _pricing.js)
      const P = PRICING.winterChild({ cfg: s, early, host, index: n, classes: classDates.length + off.length, off: off.length, missed, skipN, skipS: k.skipStates === true, items: [] });
      const money = (c) => '$' + (c / 100).toFixed(2).replace('.00', '');
      line(li++, s.name, `${student} · ${grade} · ${club}${missed ? ` · missing ${missedDates.join(', ')} (−$${P.missedAmt})` : ''}${offTxt}${skips.length ? ` · no ${skips.join(' or ')} Suite (−$${skips.length * PRICING.SUITE})` : ''}${P.sibPct ? ` · sibling discount ${P.sibPct}% on lessons (−${money(P.sibCents)})` : ''}${P.hostOff ? ` · host family 50% off ${P.attended} lessons (−$${P.hostOff.toFixed(2).replace('.00', '')})` : ''}${host ? ' · late fee waived' : early ? ' · early bird' : ` · late fee $${P.lateFee}`}`, P.totalCents, 1);
      meta(`student_${n + 1}`, `${student} | ${grade} | ${club} | missing: ${missedDates.join(', ') || 'none'} | suites skipped: ${skips.join(', ') || 'none'} | lichess: ${clean(k.lichess, 40) || '-'}`);
      names.push(student); famKids.push({ student, grade, club, lichess: clean(k.lichess, 40) });
    }
    parentName = parentName || parent;
    kinds.push('session'); desc.push(`${s.name}: ${names.join(', ')}`); meta('session', s.name);
    meta('session_parent', parent); meta('students', String(kids.length)); meta('pricing', early ? 'early bird' : 'regular');
  };

  const addSpring = (b) => {
    if (!b) return;
    if (kinds.includes('session')) fail('Please check out Winter and Spring separately. Remove one from your cart, then come back for the other.');
    const s = CAT.spring;
    const parent = clean(b.parent, 80);
    const kids = Array.isArray(b.kids) ? b.kids : [];
    if (!kids.length || kids.length > 6) fail('Please add between 1 and 6 students.');
    if (parent.length < 2) fail('Please fill in every required field.');
    if (WAIVER_REQUIRED) fail('Spring registration is paused while we update our waiver. Please call or text (407) 223-4466.'); // wire the waiver in before turning it back on
    meta('waiver', 'not required (paused)');
    const early = Date.now() < Date.parse(s.early_until_utc);
    const host = hostOf(b.hostCode);
    if (host && b.hostAgreed !== true) fail('Please read and agree to the Host Family Requirements.');
    if (host) meta('host_family', 'yes, agreed to Host Family Requirements');
    const names = [];
    const money = (c) => '$' + (c / 100).toFixed(2).replace('.00', '');
    for (let n = 0; n < kids.length; n++) {
      const k = kids[n];
      const student = clean(k.student, 80), grade = clean(k.grade, 10), club = clean(k.club, 60);
      if (student.length < 3 || !GRADES.includes(grade) || !SPRING_CLUBS.includes(club)) fail('Please fill in every required field for the Spring session.');
      const classDates = SPRING_DAYS[club.split(' · ')[1]];
      const missedDates = classDates.filter((d) => Array.isArray(k.missedDates) && k.missedDates.includes(d));
      if (missedDates.length > 3) fail('Each student can miss up to 3 classes.');
      const P = PRICING.springChild({ cfg: s, early, host, index: n, classes: classDates.length, missed: missedDates.length });
      line(li++, s.name, `${student} · ${grade} · ${club}${missedDates.length ? ` · missing ${missedDates.join(', ')} (−$${P.missedAmt})` : ''}${P.sibPct ? ` · sibling discount ${P.sibPct}% (−${money(P.sibCents)})` : ''}${P.hostOff ? ` · host family 50% off ${P.attended} lessons (−${money(P.hostOff * 100)})` : ''}${host ? ' · late fee waived' : early ? ' · early bird' : ` · late fee $${P.lateFee}`}`, P.totalCents, 1);
      meta(`student_${n + 1}`, `${student} | ${grade} | ${club} | missing: ${missedDates.join(', ') || 'none'} | lichess: ${clean(k.lichess, 40) || '-'}`);
      names.push(student); famKids.push({ student, grade, club, lichess: clean(k.lichess, 40) });
    }
    parentName = parentName || parent;
    // kind stays 'session' so the coach roster, order emails and admin pages pick it up; the session name says which one
    kinds.push('session'); desc.push(`${s.name}: ${names.join(', ')}`); meta('session', s.name);
    meta('session_parent', parent); meta('students', String(kids.length)); meta('pricing', early ? 'early bird' : 'regular');
  };

  const addCamp = (b) => {
    if (!b) return;
    if (!CAMP_OPEN) fail('Summer camp registration opens December 11.');
    const parent = clean(b.parent, 80);
    const kids = Array.isArray(b.kids) ? b.kids : [];
    if (!kids.length || kids.length > 6) fail('Please add between 1 and 6 campers.');
    if (parent.length < 2) fail('Please fill in every required field.');
    const names = [];
    for (let n = 0; n < kids.length; n++) {
      const k = kids[n];
      // one or both weeks per camper (older carts send a single week)
      const raw = Array.isArray(k.weeks) && k.weeks.length ? k.weeks : [k.week];
      const weeks = ['june', 'july'].filter((w) => raw.includes(w));
      const care = CARE[k.care] ? k.care : '';
      const lunch = k.lunch === true;
      const student = clean(k.student, 80), grade = clean(k.grade, 10);
      if (!weeks.length || !care) fail('Please choose a camp week and schedule.');
      if (student.length < 3 || !GRADES.includes(grade)) fail('Please fill in every required field for camp.');
      for (const week of weeks) {
        const c = CAT.camps[week];
        line(li++, c.name, `${student} · ${grade} · ${c.dates}`, c.base * 100, 1);
        if (CARE[care][1]) line(li++, 'Camp · ' + CARE[care][0], `${student} · ${c.dates}`, CARE[care][1] * 100, 1);
        if (lunch) line(li++, 'Camp · Lunch all week', `${student} · ${c.dates}`, c.lunch * 100, 1);
      }
      meta(`camper_${n + 1}`, `${student} | ${grade} | ${weeks.map((w) => CAT.camps[w].dates).join(' + ')} | ${CARE[care][0]} | lunch: ${lunch ? 'yes' : 'no'}`);
      names.push(student); famKids.push({ student, grade });
    }
    parentName = parentName || parent;
    kinds.push('camp'); desc.push(`BYC Summer Camp 2027: ${names.join(', ')}`);
    meta('camp_parent', parent); meta('campers', String(kids.length)); meta('notes', b.notes);
  };

  // Suites only (hidden /suites page): $110 per Suite, per child, full price. An event stops selling the day after it ends.
  const SUITES = [['nationals', 'Nationals Suite', 'Dec 11 – 13, 2026', '2026-12-13'], ['states', 'States Suite', 'Jan 16 – 17, 2027', '2027-01-17']];
  const addSuites = (b) => {
    b = b || {}; const kids = Array.isArray(b.kids) ? b.kids.slice(0, 6) : [];
    const parent = clean(b.parent, 80); if (!parent) fail('Please enter the parent name.');
    if (!kids.length) fail('Please add your child.');
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    const open = SUITES.filter((e) => today <= e[3]);
    const names = [];
    kids.forEach((k, n) => {
      const student = clean(k.student, 80), grade = clean(k.grade, 10);
      if (!student || !GRADES.includes(grade)) fail('Please fill in each child’s name and grade.');
      const picked = open.filter((e) => k[e[0]] === true);
      if (!picked.length) fail(`Please pick at least one Suite for ${student}.`);
      picked.forEach((e) => line(li++, e[1], `${student} · ${grade} · ${e[2]}`, PRICING.SUITE * 100, 1));
      meta(`suite_${n + 1}`, `${student} | ${grade} | ${picked.map((e) => e[1]).join(', ')}`);
      names.push(student); famKids.push({ student, grade });
    });
    parentName = parent;
    kinds.push('suites'); desc.push(`BYC Suites: ${names.join(', ')}`);
  };

  try {
    if (body.type === 'suites') addSuites(body);
    else if (body.type === 'shop') { addShop(body.items); if (!li) fail('Your cart is empty.'); }
    else if (body.type === 'session') addSession(body);
    else if (body.type === 'spring') addSpring(body);
    else if (body.type === 'camp') addCamp(body);
    else if (body.type === 'cart') { addSession(body.session); addSpring(body.spring); addCamp(body.camp); addShop(body.items); if (!li) fail('Your cart is empty.'); }
    else fail('Unknown checkout type.');
  } catch (e) {
    if (e && e.user) return bad(res, e.message);
    throw e;
  }
  if (li > 100) return bad(res, 'Your cart is too large for one checkout. Please split it into two.');
  const back = clean(body.back, 80);
  params.cancel_url = origin + (/^\/[a-z0-9\-\/]*$/i.test(back) ? back : '/');
  params.payment_intent_data.description = clean(desc.join(' + '), 900);
  meta('kind', kinds.join('+')); if (parentName) meta('parent', parentName);
  if (fam) {
    meta('family', String(fam.id)); params.customer_email = fam.email;
    try {
      await FAM.saveKids(fam.id, famKids);
      if (body.type === 'shop' || body.type === 'cart') await FAM.saveSizes(fam.id, body.items);
      if (freshWaiver) await FAM.saveWaivers(fam.id, WAIVER_VERSION, freshWaiver.signature, freshWaiver.ip, freshWaiver.pairs);
      if (parentName) await db.q("update families set name = $2 where id = $1 and name = ''", [fam.id, parentName]);
    } catch (e) { console.error('family save failed', e && e.message); }
  }

  // signed waivers: PDF saved to Drive + emailed (via the Apps Script hook). Never blocks checkout; the Stripe metadata keeps the record too.
  if (waivers.length && process.env.FREE_LESSON_HOOK) {
    await Promise.all(waivers.map((wv) => fetch(process.env.FREE_LESSON_HOOK, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ type: 'waiver', key: process.env.FREE_LESSON_KEY || '', ...wv }), redirect: 'follow' })
      .then((r) => r.text()).catch((e) => console.error('waiver save failed', e && e.message))));
  }

  // one-time account credit for a signed-in family: comes off the whole total (Stripe needs at least $0.50 left to charge)
  if (fam) {
    try {
      const g = await require('./_credits').available(Object.assign({}, fam, { name: fam.name || parentName }));
      const sub = Object.values(params.line_items).reduce((t, l) => t + (l.price_data.unit_amount || 0) * (parseInt(l.quantity, 10) || 1), 0);
      const off = g ? Math.min(g.cents, sub - 50) : 0;
      if (off > 0) {
        const cr = await fetch('https://api.stripe.com/v1/coupons', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: encode({ amount_off: off, currency: 'usd', duration: 'once', max_redemptions: 1, name: g.label }) });
        const c = await cr.json();
        if (cr.ok && c.id) { params.discounts = [{ coupon: c.id }]; delete params.allow_promotion_codes; meta('credit', g.key + ':' + off); }
        else console.error('credit coupon failed', c && c.error && c.error.message);
      }
    } catch (e) { console.error('credit lookup failed', e && e.message); }
  }

  try {
    const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: encode(params),
    });
    const d = await r.json();
    if (r.ok && d.url) await require('./_stats').logEvent(req, { type: 'checkout', path: clean(body.back, 80), label: kinds.join('+'), vid: clean(body.vid, 40), sid: clean(body.sid, 40) });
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
