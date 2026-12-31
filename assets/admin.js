/* BYC command centre: owner-only. Data comes from /api/admin after an emailed sign-in. */
(function () {
  'use strict';
  var OWNER = 'kwalker@backyardchessclub.com';
  var app = document.getElementById('app');
  var D = null, famTab = 'lapsed', timer = null, net = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(c) { return '$' + Math.round((c || 0) / 100).toLocaleString('en-US'); }
  function short$(c) { var d = (c || 0) / 100; return d >= 10000 ? '$' + (d / 1000).toFixed(d >= 100000 ? 0 : 1) + 'k' : '$' + Math.round(d).toLocaleString('en-US'); }
  function ago(days) { if (days == null) return ''; if (days < 1) return 'today'; if (days < 45) return days + ' days ago'; var m = Math.round(days / 30.4); return m < 18 ? m + ' months ago' : (days / 365).toFixed(1) + ' years ago'; }
  function first(n) { var f = String(n || '').split(/[\s@]/)[0]; return f ? f.charAt(0).toUpperCase() + f.slice(1) : 'there'; }
  function toast(t) { var el = document.getElementById('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('on'); }, 2200); }

  function api(action, extra) {
    var body = Object.assign({ action: action }, extra || {});
    return fetch('/api/admin', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (r.status === 401) { var e = new Error('signin'); e.signin = true; throw e; } if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); });
  }

  // ---------- sign-in ----------
  function loginView(sent, err) {
    stop();
    document.getElementById('live').hidden = true; document.getElementById('brief').hidden = true;
    app.innerHTML = '<div class="login"><div class="eb">Owner only</div><h1 style="font-size:34px;margin-top:10px">Command <span class="g">centre</span></h1>' +
      (sent ? '<p class="muted" style="margin-top:14px">Check your email.<br>The sign-in link works once and expires in 20 minutes.</p><button class="btn ghost" id="again" style="margin-top:12px">Send another link</button>'
        : '<p class="muted" style="margin-top:10px">We’ll email you a one-time sign-in link.</p><input id="em" type="email" autocomplete="email" value="' + OWNER + '" aria-label="Email"><button class="btn" id="go">Email me a sign-in link</button>') +
      (err ? '<p style="color:#FF8A6B;margin-top:12px">' + esc(err) + '</p>' : '') + '</div>';
    var go = document.getElementById('go'), again = document.getElementById('again');
    if (go) go.onclick = function () { go.disabled = true; go.textContent = 'Sending…'; api('login', { email: document.getElementById('em').value }).then(function () { loginView(true); }, function (e) { loginView(false, e.message); }); };
    if (again) again.onclick = function () { loginView(false); };
  }

  // ---------- load ----------
  function load(refresh) {
    return api('overview', refresh ? { refresh: 1 } : {}).then(function (d) { D = d; render(); }, function (e) { if (e.signin) loginView(); else if (!D) app.innerHTML = '<p class="muted" style="text-align:center;padding:30vh 0">' + esc(e.message) + '</p>'; });
  }
  function stop() { clearInterval(timer); timer = null; if (net) { net.stop(); net = null; } }

  // ---------- render ----------
  function delta(a, b) { if (!b) return ''; var p = Math.round(((a - b) / b) * 100); return '<span class="delta ' + (p >= 0 ? 'up' : 'down') + '">' + (p >= 0 ? '▲ ' : '▼ ') + Math.abs(p) + '%</span>'; }
  function hour() { var h = new Date().getHours(); return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }

  function render() {
    var d = D, m = d.money, f = d.families, w = d.web, t = d.team;
    var live = document.getElementById('live'); live.hidden = !w; if (w) document.getElementById('liveTxt').textContent = w.live + (window.innerWidth < 430 ? ' live' : ' on the site now');
    var br = document.getElementById('brief'); br.hidden = false; br.onclick = brief;
    var pct = Math.min(100, (d.students / d.goal) * 100);
    var h = '';
    h += '<div class="greet"><h1>' + hour() + ', <span class="g">Coach</span></h1><p>' + (d.moves.length ? d.moves.length + (d.moves.length === 1 ? ' thing' : ' things') + ' worth your time today.' : 'Nothing urgent. Go play some chess.') + '</p></div>' +
      '<section class="hero" aria-label="Your business at a glance"><canvas id="net"></canvas>' +
      '<div class="core"><div class="n">' + d.students + '<span> / ' + d.goal + '</span></div><div class="l">Students</div></div></section>';

    // next moves
    h += '<section class="sec" id="moves"><div class="sh"><h2>Next <span class="g">moves</span></h2><small>Most valuable first</small></div><div class="moves">' +
      (d.moves.length ? d.moves.map(function (mv, i) {
        var tag = mv.link ? 'a href="' + esc(mv.link) + '"' : 'button type="button" data-go="' + esc(mv.target) + '" data-tab="' + esc(mv.kind === 'quiet' ? 'quiet' : mv.kind === 'winback' ? 'lapsed' : '') + '"';
        return '<' + tag + ' class="move ' + esc(mv.kind) + '"><span class="i">' + (i + 1) + '</span><span class="t"><b>' + esc(mv.title) + '</b><span class="w">' + esc(mv.why) + '</span></span><span aria-hidden="true">→</span></' + (mv.link ? 'a' : 'button') + '>';
      }).join('') : '<p class="empty">You’re all caught up.</p>') + '</div></section>';

    // goal
    h += '<section class="sec" id="goal"><div class="card"><div class="sh" style="margin:0"><h2>Road to <span class="g">700</span></h2><small>' + Math.round(pct) + '% there</small></div>' +
      '<div class="goalbar"><i style="width:' + pct.toFixed(1) + '%"></i></div><div class="marks"><span>' + d.students + ' students</span><span>' + Math.max(d.goal - d.students, 0) + ' to go</span></div>' +
      '<div class="grid g4" style="margin-top:16px">' +
      stat(d.clubs.length, 'Club groups') + stat(Math.ceil(d.goal / 12), 'Groups for 700') +
      stat(f ? f.active : '–', 'Paying families') + stat(f && f.retention != null ? f.retention + '%' : '–', 'Kept from last year') +
      '</div></div></section>';

    // money
    if (m) {
      var max = Math.max.apply(null, m.months.map(function (x) { return x.cents; }).concat([1]));
      h += '<section class="sec" id="money"><div class="sh"><h2>Money</h2><small>From Stripe · net of refunds</small></div><div class="grid g4">' +
        stat($(m.this_month), 'This month') + stat($(m.last_month), 'Last month') + stat($(m.ytd) + delta(m.ytd, m.prev_ytd), 'This year so far') + stat($(m.prev_ytd), 'Same point last year') + '</div>' +
        '<div class="card" style="margin-top:12px;padding-bottom:30px"><div class="eb">Last 12 months</div><div class="bars">' +
        m.months.map(function (x, i) { return '<div class="' + (i === m.months.length - 1 ? 'now' : '') + '" style="height:' + Math.max(2, (x.cents / max) * 100).toFixed(1) + '%" title="' + esc(x.k) + ': ' + $(x.cents) + '"><span>' + 'JFMAMJJASOND'.charAt(parseInt(x.k.slice(5), 10) - 1) + '</span></div>'; }).join('') +
        '</div></div></section>';
    } else {
      h += '<section class="sec"><div class="card empty">Stripe isn’t connected to the site yet, so money and family numbers are hidden.</div></section>';
    }

    // families
    if (f) {
      var lists = { lapsed: f.lapsed, quiet: f.quiet, top: f.top };
      var subs = { lapsed: f.lapsed_count + ' families · ' + $(f.lapsed_value) + ' lifetime', quiet: 'No payment in 2 to 5 months', top: 'Paying now, by lifetime spend' };
      h += '<section class="sec" id="winback"><div class="sh"><h2>Your <span class="g">families</span></h2><small>' + esc(subs[famTab]) + '</small></div>' +
        '<div class="tabs" role="tablist">' + [['lapsed', 'Win back'], ['quiet', 'Going quiet'], ['top', 'Top families']].map(function (x) { return '<button role="tab" data-fam="' + x[0] + '" class="' + (famTab === x[0] ? 'on' : '') + '">' + x[1] + ' · ' + lists[x[0]].length + '</button>'; }).join('') + '</div>' +
        '<div class="card" id="quiet">' + (lists[famTab].length ? lists[famTab].map(famRow).join('') : '<p class="empty">Nobody here right now.</p>') + '</div></section>';
    }

    // clubs
    h += '<section class="sec" id="clubs"><div class="sh"><h2>Clubs</h2><small>Kids per group · 12 is full</small></div><div class="card">' +
      (d.clubs.length ? d.clubs.map(function (c) { return '<div class="club"><b>' + esc(c.club) + '</b><div class="track"><i class="' + (c.full ? 'full' : '') + '" style="width:' + Math.min(100, (c.kids / 12) * 100).toFixed(0) + '%"></i></div><small>' + c.kids + (c.full ? ' full' : ' kids') + '</small></div>'; }).join('') : '<p class="empty">No players on the roster yet.</p>') +
      (d.session ? '<p class="muted" style="margin:12px 0 0;font-size:13px">' + esc(d.session) + ': ' + d.regs.reduce(function (s, r) { return s + r.n; }, 0) + ' students registered online.</p>' : '') + '</div></section>';

    // clubs at a glance
    h += '<section class="sec" id="glance"><div class="sh"><h2>Clubs <span class="g">at a glance</span></h2><small id="clsum"></small></div><div id="clbody">' + clubsHTML() + '</div></section>';
    if (!C.d && !C.loading) { C.loading = true; api('clubs').then(function (r) { C.d = r; C.loading = false; drawClubs(); }, function (e) { C.loading = false; C.err = e.message; drawClubs(); }); }

    // orders (every paid online checkout), filterable
    h += '<section class="sec" id="orders"><div class="sh"><h2>Orders</h2><small id="ordsum"></small></div><div id="ordbody">' + ordersHTML() + '</div></section>';
    if (!O.d && !O.loading) { O.loading = true; api('orders').then(function (r) { O.d = r.orders; O.loading = false; drawOrders(); }, function (e) { O.loading = false; O.err = e.message; drawOrders(); }); }

    // online prize events: who registered to be prize-eligible
    h += '<section class="sec" id="openreg"><div class="sh"><h2>Online arena <span class="g">sign-ups</span></h2><small id="opsum"></small></div><div id="opbody"><div class="card"><p class="empty">Loading…</p></div></div></section>';
    if (!OP.d && !OP.loading) { OP.loading = true; api('open.players').then(function (r) { OP.d = r.players; OP.loading = false; drawOpen(); }, function (e) { OP.loading = false; OP.err = e.message; drawOpen(); }); }
    else setTimeout(drawOpen, 0);

    // registered students, A–Z
    if (d.registered && d.registered.length) {
      h += '<section class="sec" id="registered"><div class="sh"><h2>Registered <span class="g">A–Z</span></h2><small>' + esc(d.session) + ' · ' + d.registered.length + ' students</small></div><div class="card"><div class="reglist">' +
        d.registered.map(function (r) { return '<button class="reg" data-sid="' + esc(r.sid || '') + '" data-n="' + esc(r.n || '') + '" data-name="' + esc(r.student) + '"><b>' + esc(r.student) + '</b><small>' + esc([r.grade, r.club].filter(Boolean).join(' · ')) + '</small></button>'; }).join('') + '</div></div></section>';
    }

    // website
    if (w) {
      h += '<section class="sec" id="web"><div class="sh"><h2>Website</h2><small>Last 7 days vs the 7 before</small></div><div class="grid g4">' +
        stat(w.now7.visits + delta(w.now7.visits, w.prev7.visits), 'Visits') + stat(w.now7.leads + delta(w.now7.leads, w.prev7.leads), 'Free-lesson requests') +
        stat(w.now7.checkouts, 'Started checkout') + stat(w.now7.purchases + (w.now7.sales ? ' · ' + short$(w.now7.sales) : ''), 'Paid online') + '</div>' +
        '<div class="grid g2" style="margin-top:12px"><div class="card"><div class="eb" style="margin-bottom:8px">Where visitors come from · 30 days</div>' + (w.sources.length ? w.sources.map(function (s) { return '<div class="src"><b>' + esc(s.k) + '</b><span>' + s.v + '</span></div>'; }).join('') : '<p class="empty">No visits yet.</p>') + '</div>' +
        '<div class="card"><div class="eb" style="margin-bottom:8px">Florida towns visiting · 30 days</div>' + (w.areas.length ? w.areas.map(function (s) { return '<div class="src"><b>' + esc(s.city) + '</b><span>' + s.v + '</span></div>'; }).join('') : '<p class="empty">No visits yet.</p>') + '</div></div></section>';
    }

    // team
    if (t) {
      h += '<section class="sec" id="team"><div class="sh"><h2>Team</h2><a class="btn ghost" href="/coach">Open coaches portal</a></div><div class="grid g4">' +
        stat(t.coaches, 'Coaches') + stat(t.open_subs + t.to_approve, 'Sub requests open') + stat(t.unread_feedback, 'Unread feedback') + stat(t.incidents_14d, 'Incidents · 14 days') + '</div></section>';
    }

    h += '<p class="foot">Updated ' + new Date(d.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + (d.ledger_age_s != null ? ' · Stripe ' + (d.ledger_age_s < 60 ? 'just now' : Math.round(d.ledger_age_s / 60) + ' min ago') : '') +
      ' · <button class="ib" id="refresh">Refresh now</button> <button class="ib" id="out">Sign out</button></p>';

    var y = window.scrollY; app.innerHTML = h; window.scrollTo(0, y);
    wire();
    if (net) net.stop();
    net = Net(document.getElementById('net'), d);
    if (!timer) timer = setInterval(function () { if (!document.hidden) load(false); }, 60000);
  }

  function stat(v, k) { return '<div class="card stat"><div class="v">' + v + '</div><div class="k">' + esc(k) + '</div></div>'; }

  function famRow(x) {
    var nm = x.name || x.email, quiet = famTab === 'quiet', top = famTab === 'top';
    var line = $(x.lifetime) + ' · paid ' + ago(x.days_since);
    var acts = '';
    if (x.email) acts += '<a class="btn" target="_blank" rel="noopener" href="' + esc(gmail(x, quiet ? 'quiet' : top ? 'thanks' : 'winback')) + '">Email</a><button class="btn ghost" data-copy="' + esc(x.email) + '">Copy</button>';
    if (x.phone) acts += '<a class="btn ghost" href="sms:' + esc(x.phone.replace(/[^\d+]/g, '')) + '">Text</a>';
    return '<div class="fam"><div class="who"><b>' + esc(nm) + '</b><small>' + esc(line) + '</small>' + (x.email ? '<small>' + esc(x.email) + '</small>' : '') + '</div><span class="acts">' + acts + '</span></div>';
  }

  // personal email drafts, sent from your own Gmail (info@) so you can edit before sending
  function gmail(x, kind) {
    var hi = 'Hi ' + first(x.name) + ',\n\n', sign = '\n\nCoach Kiani\nBackyard Chess Club\n(407) 223-4466';
    var su, body;
    if (kind === 'winback') { su = 'Missing your family at Backyard Chess Club'; body = hi + 'It’s Coach Kiani. It’s been a while since we’ve seen your family at club and I wanted to reach out personally.\n\nOur Winter session is running now and your child’s spot is here whenever you’re ready. If anything didn’t work for you last time, I’d really like to hear it.' + sign; }
    else if (kind === 'quiet') { su = 'Checking in from Backyard Chess Club'; body = hi + 'It’s Coach Kiani. Just checking in on how chess is going at home.\n\nIs there anything we can do better for your child this season? I’m always happy to hop on a quick call.' + sign; }
    else { su = 'Thank you from Backyard Chess Club'; body = hi + 'It’s Coach Kiani. I just wanted to say thank you for being part of Backyard Chess Club.\n\nFamilies like yours are the reason the club keeps growing. If you know another family who’d love it, their first club day is free.' + sign; }
    return 'https://mail.google.com/mail/?authuser=info@backyardchessclub.com&view=cm&fs=1&to=' + encodeURIComponent(x.email) + '&su=' + encodeURIComponent(su) + '&body=' + encodeURIComponent(body);
  }

  function wire() {
    app.querySelectorAll('[data-go]').forEach(function (b) { b.onclick = function () { if (b.dataset.tab) { famTab = b.dataset.tab; render(); } var el = document.getElementById(b.dataset.go); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });
    app.querySelectorAll('[data-fam]').forEach(function (b) { b.onclick = function () { famTab = b.dataset.fam; render(); }; });
    app.querySelectorAll('[data-copy]').forEach(function (b) { b.onclick = function () { copy(b.dataset.copy, 'Email copied'); }; });
    document.getElementById('refresh').onclick = function () { toast('Refreshing from Stripe…'); load(true).then(function () { toast('Up to date'); }); };
    document.getElementById('out').onclick = function () { fetch('/api/coach', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":"logout"}', credentials: 'same-origin' }).then(function () { D = null; loginView(); }); };
  }
  function copy(text, msg) {
    var done = function () { toast(msg); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
    function fallback() { var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('Could not copy'); } ta.remove(); }
  }

  // a plain-text snapshot to paste into Claude (or Grok) and ask what to do next
  function brief() {
    var d = D, m = d.money, f = d.families, w = d.web, t = d.team, L = [];
    L.push('Backyard Chess Club snapshot, ' + new Date(d.at).toLocaleString());
    L.push('Students: ' + d.students + ' of a ' + d.goal + ' goal. Club groups: ' + d.clubs.map(function (c) { return c.club + ' ' + c.kids; }).join(', ') + '.');
    if (m) L.push('Revenue: this month ' + $(m.this_month) + ', last month ' + $(m.last_month) + ', this year ' + $(m.ytd) + ' vs ' + $(m.prev_ytd) + ' at this point last year.');
    if (f) {
      L.push('Families paying in the last 6 months: ' + f.active + '. Kept from last year: ' + (f.retention != null ? f.retention + '%' : 'n/a') + '. New this year: ' + f.new_this_year + '.');
      L.push('Lapsed families: ' + f.lapsed_count + ' worth ' + $(f.lapsed_value) + ' lifetime. Biggest: ' + f.lapsed.slice(0, 5).map(function (x) { return x.name + ' (' + $(x.lifetime) + ', last paid ' + ago(x.days_since) + ')'; }).join('; ') + '.');
    }
    if (w) L.push('Website last 7 days: ' + w.now7.visits + ' visits (prev ' + w.prev7.visits + '), ' + w.now7.leads + ' free-lesson requests, ' + w.now7.purchases + ' online payments. Top sources: ' + w.sources.slice(0, 4).map(function (s) { return s.k + ' ' + s.v; }).join(', ') + '.');
    if (t) L.push('Team: ' + t.coaches + ' coaches, ' + (t.open_subs + t.to_approve) + ' sub requests open, ' + t.incidents_14d + ' incidents in 14 days.');
    L.push('', 'What are the three most valuable things I should do this week to grow toward 700 students without hurting quality?');
    copy(L.join('\n'), 'Snapshot copied. Paste it into Claude.');
  }

  // ---------- the neural map ----------
  function Net(canvas, d) {
    var ctx = canvas.getContext('2d'), W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2), raf = 0, alive = true;
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var m = d.money, f = d.families, w = d.web, t = d.team;
    var GOLD = '199,155,255', SAND = '225,204,190', GOOD = '126,226,168', WARN = '255,138,107';
    // satellites: [label, value, health colour, weight, section]
    var sats = [
      ['Revenue', m ? short$(m.this_month) + ' this mo' : '–', m && m.prev_ytd && m.ytd < m.prev_ytd ? WARN : GOLD, 1.1, 'money'],
      ['Families', f ? f.active + ' paying' : '–', GOLD, 1, 'winback'],
      ['Win back', f ? f.lapsed_count + ' lapsed' : '–', f && f.lapsed_count ? WARN : GOOD, 0.9, 'winback'],
      ['Clubs', d.clubs.length + ' groups', GOOD, 1, 'clubs'],
      ['Website', w ? w.now7.visits + ' visits · 7d' : '–', GOLD, 0.95, 'web'],
      ['Leads', w ? w.now7.leads + ' this week' : '–', w && !w.now7.leads ? WARN : GOOD, 0.85, 'web'],
      ['Coaches', t ? t.coaches + ' on team' : '–', t && (t.open_subs || t.incidents_14d) ? WARN : SAND, 0.9, 'team'],
    ];
    var nodes = [], links = [], pulses = [], dust = [];
    function layout() {
      var r = canvas.getBoundingClientRect(); W = r.width; H = r.height;
      canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var cx = W / 2, cy = H / 2 + 10, R = Math.min(W * 0.4, H * 0.38, 330), small = W < 560;
      nodes = [{ x: cx, y: cy, r: small ? 54 : 70, core: true }];
      sats.forEach(function (s, i) {
        var a = -Math.PI / 2 + (i / sats.length) * Math.PI * 2 + 0.25;
        nodes.push({ x: cx + Math.cos(a) * R * (small ? 0.95 : 1.12), y: cy + Math.sin(a) * R * 0.86, r: (small ? 7 : 9) * s[3] + 3, s: s, a: a, ph: Math.random() * 6 });
      });
      // small club neurons orbiting the Clubs node
      var ci = 4, cn = nodes[ci];
      // fanned out on the core side of the Clubs node, so they never sit on its label
      d.clubs.forEach(function (c, j) { var a = cn.a + Math.PI + (j - (d.clubs.length - 1) / 2) * 0.38, rr = small ? 30 : 42; nodes.push({ x: cn.x + Math.cos(a) * rr, y: cn.y + Math.sin(a) * rr, r: 2.5 + Math.min(c.kids, 14) * 0.22, club: c, parent: ci, ph: Math.random() * 6 }); });
      links = [];
      for (var i = 1; i <= sats.length; i++) { links.push([0, i]); links.push([i, i % sats.length + 1]); }
      for (var k = sats.length + 1; k < nodes.length; k++) links.push([nodes[k].parent, k]);
      dust = []; for (var q = 0; q < (small ? 40 : 80); q++) dust.push({ x: Math.random() * W, y: Math.random() * H, v: 0.08 + Math.random() * 0.25, s: Math.random() * 1.4 });
    }
    // real activity becomes light: each site event in the last hour fires a pulse into the core
    var queue = (w && w.pulse ? w.pulse : []).map(function (p) { return p.type; });
    function fire(type) {
      var from = type === 'purchase' ? 1 : type === 'lead' ? 6 : type === 'checkout' ? 1 : type === 'signin' ? 2 : 5;
      var col = type === 'purchase' ? GOLD : type === 'lead' ? GOOD : type === 'checkout' ? GOLD : SAND;
      pulses.push({ a: from, b: 0, t: 0, sp: 0.006 + Math.random() * 0.006, c: col, big: type === 'purchase' || type === 'lead' });
    }
    var last = 0, spawn = 0;
    function frame(ts) {
      if (!alive) return;
      var dt = Math.min(50, ts - (last || ts)); last = ts;
      ctx.clearRect(0, 0, W, H);
      var g = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, Math.max(W, H) * 0.6); g.addColorStop(0, 'rgba(199,155,255,0.07)'); g.addColorStop(1, 'rgba(7,6,10,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      dust.forEach(function (p) { p.y -= p.v * dt * 0.06; if (p.y < -4) { p.y = H + 4; p.x = Math.random() * W; } ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(p.x, p.y, p.s, p.s); });
      var tt = ts / 1000;
      links.forEach(function (l) { var A = nodes[l[0]], B = nodes[l[1]]; ctx.strokeStyle = 'rgba(199,155,255,' + (l[0] === 0 ? 0.16 : 0.08) + ')'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke(); });
      // ambient firing plus queued real events
      spawn += dt;
      if (spawn > (queue.length ? 380 : 1400)) { spawn = 0; if (queue.length) fire(queue.shift()); else { var i = 1 + Math.floor(Math.random() * sats.length); pulses.push({ a: i, b: Math.random() < 0.6 ? 0 : i % sats.length + 1, t: 0, sp: 0.004 + Math.random() * 0.004, c: GOLD, big: false }); } }
      pulses = pulses.filter(function (p) {
        p.t += p.sp * dt * 0.06 * 16; if (p.t >= 1) { if (p.b === 0) nodes[0].flash = 1; return false; }
        var A = nodes[p.a], B = nodes[p.b], x = A.x + (B.x - A.x) * p.t, y = A.y + (B.y - A.y) * p.t, rr = p.big ? 4 : 2.4;
        var gg = ctx.createRadialGradient(x, y, 0, x, y, rr * 5); gg.addColorStop(0, 'rgba(' + p.c + ',0.95)'); gg.addColorStop(1, 'rgba(' + p.c + ',0)'); ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(x, y, rr * 5, 0, 7); ctx.fill();
        return true;
      });
      // core: progress ring toward 700
      var c = nodes[0], fl = c.flash || 0; c.flash = Math.max(0, fl - dt / 600);
      ctx.beginPath(); ctx.arc(c.x, c.y, c.r + 14, 0, 7); ctx.fillStyle = 'rgba(199,155,255,' + (0.05 + fl * 0.12) + ')'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.beginPath(); ctx.arc(c.x, c.y, c.r + 6, 0, 7); ctx.stroke();
      ctx.strokeStyle = 'rgba(199,155,255,0.95)'; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(c.x, c.y, c.r + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, d.students / d.goal)); ctx.stroke();
      ctx.fillStyle = 'rgba(7,6,10,0.85)'; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, 7); ctx.fill();
      // satellites and club neurons
      for (var n = 1; n < nodes.length; n++) {
        var N = nodes[n], col = N.s ? N.s[2] : (N.club.full ? GOOD : GOLD), br = 0.55 + 0.45 * Math.sin(tt * 1.6 + N.ph);
        var halo = ctx.createRadialGradient(N.x, N.y, 0, N.x, N.y, N.r * 4); halo.addColorStop(0, 'rgba(' + col + ',' + (0.35 * br) + ')'); halo.addColorStop(1, 'rgba(' + col + ',0)');
        ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(N.x, N.y, N.r * 4, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(' + col + ',0.95)'; ctx.beginPath(); ctx.arc(N.x, N.y, N.r, 0, 7); ctx.fill();
        if (N.s) {
          var below = Math.sin(N.a) > -0.2, ly = N.y + (below ? N.r + 20 : -N.r - 24);
          ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '700 ' + (W < 560 ? 12 : 14) + 'px Urbanist, sans-serif'; ctx.fillText(N.s[0], N.x, ly);
          ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = '500 ' + (W < 560 ? 11 : 12) + 'px "Plus Jakarta Sans", sans-serif'; ctx.fillText(N.s[1], N.x, ly + 15);
        }
      }
      if (!reduce) raf = requestAnimationFrame(frame);
    }
    function hit(e) {
      var r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      for (var n = 1; n <= sats.length; n++) { var N = nodes[n]; if (Math.hypot(N.x - x, N.y - y) < 34) return N; }
      return null;
    }
    canvas.onclick = function (e) { var N = hit(e); if (N) { if (N.s[0] === 'Win back') famTab = 'lapsed'; if (N.s[0] === 'Families') famTab = 'top'; if (N.s[0] === 'Win back' || N.s[0] === 'Families') render(); var el = document.getElementById(N.s[4]); if (el) el.scrollIntoView({ behavior: 'smooth' }); } };
    canvas.onmousemove = function (e) { canvas.style.cursor = hit(e) ? 'pointer' : 'default'; };
    var onR = function () { layout(); if (reduce) frame(performance.now()); };
    window.addEventListener('resize', onR);
    layout(); raf = requestAnimationFrame(frame);
    return { stop: function () { alive = false; cancelAnimationFrame(raf); window.removeEventListener('resize', onR); } };
  }

  // ---------- clubs at a glance ----------
  // club details from the Winter 2026 sheet (database club name → what everyone calls it)
  var CLUBINFO = [
    ['Winter Park', 'Tal', 'Monday', 2, 'Katie', 'Phil, Maroula', 'Cole, Knox'],
    ['Audubon Park', 'Capablanca', 'Tuesday', 2, 'Bronwyn', 'Kiani', '—'],
    ['Fischer', 'Fischer', 'Thursday', 3, 'Pooja', 'Vikram, Ki', 'Anson, Cole'],
    ['Magnus', 'Magnus', 'Thursday', 4, 'Grace', 'Nick, Maroula', 'Elijah, Cole'],
    ['Windermere', 'Kasparov', 'Thursday', 3, 'Durga', 'Karim', 'Nihaal'],
    ['Dr. Phillips', 'Karpov', 'Sunday', 1, 'Sunil', 'Karim', 'Nihaal']];
  var C = { open: '', only: false };
  // Registered = has a registration row, exactly like the coach portal roster
  function status(r) {
    if (!r) return { k: 'no', t: 'Not registered' };
    if (/^manual-dental/.test(r.sid)) return { k: 'comp', t: 'Paid through dental' };
    if (/^manual-prepaid/.test(r.sid)) return { k: 'comp', t: 'Prepaid last session' };
    if (/^manual/.test(r.sid)) return { k: 'comp', t: 'Registered by Coach Kiani' };
    return { k: 'paid', t: 'Paid', sid: r.sid, n: r.n };
  }
  function clubsHTML() {
    if (C.err) return '<div class="card"><p class="muted">' + esc(C.err) + '</p></div>';
    if (!C.d) return '<div class="card"><p class="muted">Loading clubs…</p></div>';
    var d = C.d, total = 0, reg = 0;
    var groups = CLUBINFO.map(function (ci) {
      var cr = d.regs.filter(function (r) { return r.club === ci[0]; }), seen = {};
      var ps = d.players.filter(function (p) { return p.club === ci[0]; }).map(function (p) { var r = cr.filter(function (x) { return x.player_id === p.id; })[0]; if (r) seen[r.sid + '|' + r.n] = 1; return { p: p, s: status(r) }; });
      // registered kids the portal doesn't list as players in this club still count, same as /coach
      cr.forEach(function (r) { if (seen[r.sid + '|' + r.n]) return; var nm = String(r.student || '').trim().split(/\s+/); ps.push({ p: { id: 0, first: nm[0] || '', last: nm.slice(1).join(' '), grade: r.grade || '', rating: 0 }, s: status(r) }); });
      var dup = {}; ps = ps.filter(function (x) { if (x.s.k === 'no') return true; var k = x.s.sid ? x.s.sid + '|' + x.s.n : (x.p.first + x.p.last).toLowerCase() + x.s.t; if (dup[k]) return false; dup[k] = 1; return true; });
      var r = ps.filter(function (x) { return x.s.k !== 'no'; }).length, rated = ps.filter(function (x) { return x.p.rating > 0; });
      total += ps.length; reg += r;
      return { ci: ci, ps: ps, reg: r, avg: rated.length ? Math.round(rated.reduce(function (s, x) { return s + x.p.rating; }, 0) / rated.length) : 0 };
    });
    var h = '<div class="ostats"><div><b>' + total + '</b><small>Players</small></div><div><b style="color:#7FE3A8">' + reg + '</b><small>Registered</small></div><div><b style="color:#FF8A8A">' + (total - reg) + '</b><small>Not yet</small></div><div><b>' + (total ? Math.round(reg / total * 100) : 0) + '%</b><small>Signed up</small></div></div>' +
      '<div class="cbar"><i style="width:' + (total ? reg / total * 100 : 0) + '%"></i></div>' +
      '<div class="ofil" style="margin-top:12px"><button class="ofb' + (!C.only ? ' on' : '') + '" data-cl-only="0">Everyone</button><button class="ofb' + (C.only ? ' on' : '') + '" data-cl-only="1">Only not registered <i>' + (total - reg) + '</i></button></div>';
    h += '<div class="cgrid">' + groups.map(function (g) {
      var ci = g.ci, pct = g.ps.length ? g.reg / g.ps.length : 0, open = C.open === ci[0], miss = g.ps.length - g.reg;
      var ring = 'background:conic-gradient(' + (pct === 1 ? '#7FE3A8' : '#C79BFF') + ' ' + Math.round(pct * 360) + 'deg, rgba(255,255,255,0.08) 0)';
      var tile = '<button class="ctile' + (open ? ' on' : '') + (miss ? '' : ' full') + '" data-cl="' + esc(ci[0]) + '"><div class="ctop"><div><b>' + esc(ci[1]) + '</b><small>' + esc(ci[2]) + ' · Level ' + ci[3] + '</small></div>' +
        '<span class="cring" style="' + ring + '"><span>' + g.reg + '<i>/' + g.ps.length + '</i></span></span></div>' +
        '<div class="cmeta"><span>🏠 ' + esc(ci[4]) + '</span><span>♟ ' + esc(ci[5]) + '</span>' + (g.avg ? '<span>USCF avg ' + g.avg + '</span>' : '') + '</div>' +
        (miss ? '<div class="cmiss">' + miss + ' not registered</div>' : '<div class="cmiss ok">Everyone registered ✓</div>') + '</button>';
      if (!open) return tile;
      var rows = g.ps.filter(function (x) { return !C.only || x.s.k === 'no'; });
      var host = ci[4] === 'Grace' ? '<div class="cnote">Grace Hsu hosts here. ' + (d.hsuCreditUsed ? 'Her $157.50 credit has been used.' : 'Her $157.50 credit is waiting. She hasn’t checked out yet.') + '</div>' : '';
      return tile + '<div class="cpanel"><div class="cinfo"><div><small>Host</small><b>' + esc(ci[4]) + '</b></div><div><small>Coaches</small><b>' + esc(ci[5]) + '</b></div><div><small>Helpers</small><b>' + esc(ci[6]) + '</b></div><div><small>Location</small><b>' + esc((d.venues || {})[ci[0]] || '') + '</b></div></div>' + host +
        (rows.length ? rows.map(function (x) { var p = x.p, s = x.s, w = Math.max(4, Math.min(100, (p.rating || 0) / 18));
          return '<div class="crow ' + s.k + '"' + '><div class="cname"><b>' + esc(p.first + (p.last ? ' ' + p.last : '')) + '</b><small>' + esc(p.grade || '') + '</small></div>' +
            '<div class="crat"><span class="cr"><i style="width:' + w + '%"></i></span><em>' + (p.rating > 0 ? p.rating : 'unr') + '</em></div>' +
            (s.sid ? '<button class="cst paid creg" data-sid="' + esc(s.sid) + '" data-n="' + esc(s.n) + '" data-name="' + esc(p.first + ' ' + p.last) + '">Paid ›</button>' : '<span class="cst ' + s.k + '">' + esc(s.t) + '</span>') + '</div>'; }).join('')
          : '<p class="muted" style="padding:10px 2px">Everyone here is registered.</p>') + '</div>';
    }).join('') + '</div>';
    return h;
  }
  function drawClubs() { var el = document.getElementById('clbody'); if (el) el.innerHTML = clubsHTML(); }
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-cl],[data-cl-only]'); if (!t) return;
    if (t.hasAttribute('data-cl-only')) C.only = t.getAttribute('data-cl-only') === '1';
    else { var c = t.getAttribute('data-cl'); C.open = C.open === c ? '' : c; }
    drawClubs();
  });

  // ---------- orders ----------
  var O = { f: 'all', q: '' };
  var OF = [['all', 'All'], ['pro', 'Prorated'], ['suiteoff', 'Took off Suites'], ['suites', 'Suites page'], ['host', 'Host family'], ['disc', 'Discount']];
  function oTest(o, f) {
    if (f === 'pro') return o.kids.some(function (k) { return k.missing; });
    if (f === 'suiteoff') return o.kids.some(function (k) { return k.skipped; });
    if (f === 'suites') return o.kind === 'suites';
    if (f === 'host') return o.host;
    if (f === 'disc') return o.discount > 0;
    return true;
  }
  function oMatch(o) { var q = O.q.trim().toLowerCase(); if (!q) return true;
    return (o.parent + ' ' + o.email + ' #' + o.no + ' ' + o.kids.map(function (k) { return k.student + ' ' + (k.club || ''); }).join(' ')).toLowerCase().indexOf(q) > -1; }
  var OP = { d: null, loading: false, err: '' };
  function drawOpen() {
    var el = document.getElementById('opbody'), sm = document.getElementById('opsum'); if (!el) return;
    if (OP.err) { el.innerHTML = '<div class="card"><p class="empty">' + esc(OP.err) + '</p></div>'; return; }
    if (!OP.d) return;
    var kids = OP.d.filter(function (p) { return p.kid; }).length;
    if (sm) sm.textContent = OP.d.length + ' players · ' + kids + ' under 18';
    el.innerHTML = '<div class="card">' + (OP.d.length ? OP.d.map(function (p) {
      return '<div class="src" style="flex-wrap:wrap;gap:4px 12px"><b>' + esc(p.first + ' ' + p.last) + (p.kid ? ' · ' + esc(p.grade) : '') + '</b><span>@' + esc(p.lichess) + '</span>' +
        '<small style="flex-basis:100%;opacity:.75">' + esc([p.city, p.kid ? 'Parent: ' + p.parent : '', p.email].filter(Boolean).join(' · ')) + '</small></div>';
    }).join('') : '<p class="empty">No sign-ups yet.</p>') + '</div>';
  }
  function ordersHTML() {
    if (O.err) return '<div class="card"><p class="muted">' + esc(O.err) + '</p></div>';
    if (!O.d) return '<div class="card"><p class="muted">Loading orders from Stripe…</p></div>';
    var all = O.d, list = all.filter(function (o) { return oTest(o, O.f) && oMatch(o); });
    var sum = function (a) { return a.reduce(function (s, o) { return s + o.total; }, 0); };
    var kids = function (a) { return a.reduce(function (s, o) { return s + o.kids.length; }, 0); };
    var h = '<div class="ostats"><div><b>' + money(sum(list)) + '</b><small>' + (O.f === 'all' && !O.q ? 'Collected' : 'In this view') + '</small></div><div><b>' + list.length + '</b><small>Orders</small></div><div><b>' + kids(list) + '</b><small>Students</small></div><div><b>' + (list.length ? money(Math.round(sum(list) / list.length)) : '$0') + '</b><small>Avg order</small></div></div>' +
      '<div class="ofil">' + OF.map(function (f) { var n = all.filter(function (o) { return oTest(o, f[0]); }).length; return '<button class="ofb' + (O.f === f[0] ? ' on' : '') + '" data-of="' + f[0] + '">' + f[1] + ' <i>' + n + '</i></button>'; }).join('') + '</div>' +
      '<input class="oq" id="oq" type="search" placeholder="Search parent, student, email or #" value="' + esc(O.q) + '" aria-label="Search orders">' +
      '<div class="olist">' + (list.length ? list.map(orderCard).join('') : '<p class="muted" style="padding:18px 4px">No orders match.</p>') + '</div>';
    return h;
  }
  var OB = { winter: 'Winter 2026 session', spring: 'Spring 2027 session', suites: 'Suite passes', camp: 'Summer camp', shop: 'Shop order' };
  function obub(o) { var it = o.items || []; if (!it.length) return '';
    return '<span class="obub">' + it.map(function (k) { return '<img src="/assets/thumbs/' + k + '.jpg" alt="' + OB[k] + '" title="' + OB[k] + '" loading="lazy">'; }).join('') + '</span>'; }
  function orderCard(o) {
    var dt = new Date(o.created * 1000), mon = dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'America/New_York' }), day = dt.toLocaleDateString('en-US', { day: 'numeric', timeZone: 'America/New_York' }),
      tm = dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
    var tags = [];
    if (o.kind === 'suites') tags.push('<span class="rst">Suites page</span>');
    if (o.host) tags.push('<span class="rst host">Host family</span>');
    if (o.discount) tags.push('<span class="rst gold">−' + money(o.discount) + ' discount</span>');
    if (o.pricing === 'regular') tags.push('<span class="rst late">Late</span>');
    return '<button class="ocard" data-sid="' + esc(o.sid) + '" data-name="' + esc((o.kids[0] || {}).student || o.parent) + '">' +
      '<div class="odate"><small>' + esc(mon) + '</small><b>' + esc(day) + '</b><i>#' + String(o.no).padStart(3, '0') + '</i></div>' +
      '<div class="omain"><div class="otop"><b>' + obub(o) + esc(o.parent || 'Unknown') + '</b><span class="ototal">' + money(o.total) + '</span></div>' +
      '<small class="omail">' + esc(o.email) + ' · ' + esc(tm) + '</small>' +
      (o.order ? '<small class="omail" style="display:block;margin-top:4px">' + esc(o.order) + '</small>' : '') + '<div class="okids">' + o.kids.map(function (k) {
        var bits = []; if (k.missing) bits.push('<em class="w">missing ' + esc(k.missing) + '</em>'); if (k.skipped) bits.push('<em class="w">no ' + esc(k.skipped) + '</em>'); if (k.suites) bits.push('<em>' + esc(k.suites.replace(/ Suite/g, '')) + '</em>');
        return '<span class="okid"><b>' + esc(k.student) + '</b><small>' + esc([k.grade, (k.club || '').split(' · ')[0]].filter(Boolean).join(' · ')) + '</small>' + bits.join('') + '</span>'; }).join('') + '</div>' +
      (tags.length ? '<div class="rstags" style="margin:8px 0 0">' + tags.join('') + '</div>' : '') + '</div></button>';
  }
  function drawOrders() { var el = document.getElementById('ordbody'); if (!el) return; var had = document.activeElement && document.activeElement.id === 'oq', pos = had ? document.activeElement.selectionStart : 0;
    el.innerHTML = ordersHTML(); if (had) { var q = document.getElementById('oq'); q.focus(); try { q.setSelectionRange(pos, pos); } catch (e) {} } }
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-of]'); if (!b) return; O.f = b.getAttribute('data-of'); drawOrders(); });
  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'oq') { O.q = e.target.value; drawOrders(); } });

  // ---------- registrant detail (tap a name in Registered A–Z) ----------
  function money(c) { var d = (c || 0) / 100; return '$' + d.toLocaleString('en-US', { minimumFractionDigits: d % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function closeReg() { var o = document.getElementById('regsheet'); if (o) o.remove(); document.body.style.overflow = ''; }
  function regSheet(name, inner) {
    closeReg();
    var o = document.createElement('div'); o.id = 'regsheet'; o.className = 'rsov';
    o.innerHTML = '<div class="rs" role="dialog" aria-modal="true" aria-label="' + esc(name) + '"><button class="rsx" aria-label="Close">✕</button><div class="rsb">' + inner + '</div></div>';
    o.onclick = function (e) { if (e.target === o || e.target.closest('.rsx')) closeReg(); };
    document.body.appendChild(o); document.body.style.overflow = 'hidden';
  }
  function regView(name, d) {
    var me = d.kids.filter(function (k) { return k.student.toLowerCase() === name.toLowerCase(); })[0] || d.kids[0] || {};
    var others = d.kids.filter(function (k) { return k !== me; }).map(function (k) { return k.student; });
    var when = new Date(d.created * 1000).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    var row = function (k, v, cls) { return '<div class="rsr' + (cls ? ' ' + cls : '') + '"><span>' + k + '</span><b>' + v + '</b></div>'; };
    var skipped = me.skipped && me.skipped.toLowerCase() !== 'none' ? me.skipped : '';
    var missing = me.missing && me.missing.toLowerCase() !== 'none' ? me.missing : '';
    var h = '<div class="eb">' + esc(d.session || (d.kind === 'suites' ? 'Suites only' : 'Registration')) + '</div><h2 style="margin:6px 0 2px">' + esc(name) + '</h2>' +
      '<p class="muted" style="margin:0 0 14px">' + esc([me.grade, me.club].filter(Boolean).join(' · ')) + '</p>';
    h += '<div class="rstags">' +
      (d.kind === 'suites' ? '<span class="rst">Suites page: ' + esc(me.suites || '') + '</span>' : skipped ? '<span class="rst warn">Took off ' + esc(skipped) + ' Suite' + (skipped.indexOf(',') > -1 ? 's' : '') + '</span>' : '<span class="rst ok">Both Suites</span>') +
      (missing ? '<span class="rst warn">Prorated: missing ' + esc(missing) + '</span>' : d.kind === 'suites' ? '' : '<span class="rst ok">No missed classes</span>') +
      (d.pricing === 'regular' ? '<span class="rst late">Late</span>' : '') + (d.host ? '<span class="rst host">Host family</span>' : '') + (d.discounts.length ? d.discounts.map(function (x) { return '<span class="rst gold">' + esc(x.name) + '</span>'; }).join('') : '') +
      (d.refunded ? '<span class="rst bad">Refunded ' + money(d.refunded) + '</span>' : '') + '</div>';
    h += '<div class="rsbox">' + row('Paid', money(d.total), 'big') + (d.discount ? row('Before discounts', money(d.subtotal)) + row('Discounts', '−' + money(d.discount)) : '') +
      row('When', esc(when)) + (d.card ? row('Card', esc(d.card)) : '') + (others.length ? row('Same checkout', esc(others.join(', '))) : '') + '</div>';
    h += '<h3 class="rsh">What they paid for</h3><div class="rsbox">' + d.lines.map(function (l) {
      return '<div class="rsl"><div><b>' + esc(l.name) + (l.qty > 1 ? ' × ' + l.qty : '') + '</b>' + (l.detail ? '<small>' + esc(l.detail) + '</small>' : '') + '</div><b>' + money(l.amount) + '</b></div>'; }).join('') + '</div>';
    h += '<h3 class="rsh">Parent</h3><div class="rsbox">' + row('Name', esc(d.parent || '—')) + (d.email ? row('Email', '<a href="mailto:' + esc(d.email) + '">' + esc(d.email) + '</a>') : '') +
      (d.phone ? row('Phone', '<a href="tel:' + esc(d.phone) + '">' + esc(d.phone) + '</a>') : '') + (me.lichess && me.lichess !== '-' ? row('Lichess', esc(me.lichess)) : '') + '</div>' +
      '<a class="btn ghost" style="margin-top:14px;display:block;text-align:center" target="_blank" rel="noopener" href="https://dashboard.stripe.com/checkout/sessions/' + esc(d.sid) + '">Open in Stripe</a>';
    return h;
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.reg[data-sid], .ocard[data-sid], .creg[data-sid]'); if (!b) return;
    var name = b.getAttribute('data-name');
    if (/^manual-dental/.test(b.getAttribute('data-sid') || '')) { regSheet(name, '<h2>' + esc(name) + '</h2><p class="muted">Registered through the Anderson Dental trade.<br>No online payment.</p>'); return; }
    if (!b.getAttribute('data-sid')) { regSheet(name, '<h2>' + esc(name) + '</h2><p class="muted">No online checkout on file for this student.</p>'); return; }
    regSheet(name, '<p class="muted" style="padding:40px 0;text-align:center">Loading ' + esc(name) + '…</p>');
    api('reg.detail', { sid: b.getAttribute('data-sid'), n: b.getAttribute('data-n') }).then(function (d) { if (document.getElementById('regsheet')) regSheet(name, regView(name, d)); },
      function (err) { regSheet(name, '<h2>' + esc(name) + '</h2><p style="color:#FF8A6B">' + esc(err.message) + '</p>'); });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeReg(); });

  // ---------- start ----------
  var m = location.hash.match(/t=([\w-]+)/);
  if (m) {
    history.replaceState(null, '', location.pathname);
    app.innerHTML = '<p class="muted" style="text-align:center;padding:30vh 0">Signing you in…</p>';
    api('verify', { t: m[1] }).then(function () { load(false); }, function (e) { loginView(false, e.message); });
  } else load(false);
})();
