/* BYC Coaches Portal */
(function () {
  var S = { me: null, d: null, tab: 'club', club: '', day: today(), att: {}, secs: {}, open: {}, adm: 'coaches', A: {} };
  var app = document.getElementById('app'), tabsEl = document.getElementById('tabs'), whoEl = document.getElementById('who');

  var GEMS = { 'Winter Park': ['Tal', 'ruby', 'Mon', ''], 'Audubon Park': ['Capablanca', 'sapphire', 'Tue', ''], 'Fischer': ['Fischer', 'platinum', 'Thu', ''], 'Magnus': ['Magnus', 'diamond', 'Thu', ''], 'Windermere': ['Kasparov', 'emerald', 'Thu', ''], 'Dr. Phillips': ['Karpov', 'opal', 'Sun', ''], 'Millenia': ['Millenia', 'amethyst', 'Wed', ''] };
  var GEMICON = { ruby: '♦', amethyst: '♦', sapphire: '♦', platinum: '◆', diamond: '◇', emerald: '♦', opal: '◈' };
  function cname(c) { return GEMS[c] ? GEMS[c][0] : c; }
  function gemOf(c) { return GEMS[c] ? GEMS[c][1] : 'ruby'; }
  function regCount() { var seen = {}; (S.d && S.d.roster || []).forEach(function (r) { seen[(r.student + '|' + r.club).toLowerCase()] = 1; }); return Object.keys(seen).length; }
  function today() { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nice(d) { if (!d) return ''; var x = new Date(d + 'T12:00:00'); return x.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  function fphone(p) { var d = String(p || '').replace(/\D/g, ''); if (d.length === 11 && d[0] === '1') d = d.slice(1); return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : p; }
  function pname(p) { return p ? p.first + (p.last ? ' ' + p.last : '') : '?'; }
  function fmt(n) { n = Number(n); return n % 1 ? String(n).replace('.5', '½').replace(/^0½/, '½') : String(n); }
  var toastT;
  function toast(msg, err) { var t = document.getElementById('toast'); t.textContent = msg; t.className = 'toast on' + (err ? ' err' : ''); clearTimeout(toastT); toastT = setTimeout(function () { t.className = 'toast'; }, 2600); }

  function api(action, data) {
    var body = Object.assign({ action: action }, data || {});
    return fetch('/api/coach', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (r.status === 401 && action !== 'verify') { S.me = null; loginView(); throw new Error('Please sign in'); } if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); });
  }
  function fail(e) { toast(e.message || 'Something went wrong', true); }

  // ---------- sign in ----------
  function loginView(sent) {
    tabsEl.hidden = true; whoEl.innerHTML = '';
    app.innerHTML = '<div class="card gold" style="max-width:460px;margin:40px auto"><div class="stack">' +
      '<span class="eb">Coaches portal</span><h1>Sign <span class="g">in</span></h1>' +
      (sent ? '<p>Check your email. We sent a sign-in link to <b>' + esc(sent) + '</b>.<br>It works once and expires in 20 minutes.</p><button class="btn2" data-act="relogin">Use a different email</button>'
        : '<p class="muted">Sign in with your email.<br>We’ll send you a link to log in.</p>' +
          '<form data-form="login" class="stack"><label>Email<input name="email" type="email" autocomplete="email" required placeholder="you@example.com"></label><button class="btn" type="submit">Email me a sign-in link</button></form>') +
      '</div></div>';
  }

  var CLUB_ORDER = ['Winter Park', 'Audubon Park', 'Millenia', 'Fischer', 'Magnus', 'Windermere', 'Dr. Phillips'];
  function clubPicker(on, roles) {
    on = on || []; roles = roles || {};
    return '<div class="jclubs">' + CLUB_ORDER.map(function (c, i) { var g = GEMS[c], chk = on.indexOf(c) >= 0, head = roles[c] === 'head';
      return '<div class="jrow"><label class="jck"><input type="checkbox" name="clubs" value="' + esc(c) + '"' + (chk ? ' checked' : '') + '><span class="dot gem-' + g[1] + '"></span><span><b>' + esc(g[0]) + '</b><small>' + esc(g[3] + ' · ' + g[2]) + '</small></span></label>' +
        '<span class="jrole"><label><input type="radio" name="role_' + i + '" value="head"' + (head ? ' checked' : '') + '><span>Head coach</span></label><label><input type="radio" name="role_' + i + '" value="assistant"' + (head ? '' : ' checked') + '><span>Assistant</span></label></span></div>'; }).join('') + '</div>';
  }
  var SIZES = ['Adult S', 'Adult M', 'Adult L', 'Adult XL', 'Adult 2XL', 'Adult 3XL'];
  function joinView(code, done) {
    tabsEl.hidden = true; whoEl.innerHTML = '';
    var sz = function (n) { return '<select name="' + n + '" required><option value="">Pick a size</option>' + SIZES.map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select>'; };
    app.innerHTML = '<div class="card gold" style="max-width:520px;margin:40px auto"><div class="stack">' +
      '<span class="eb">Backyard Chess Club</span><h1>Join the <span class="g">coaches</span></h1>' +
      (done ? '<p>You’re in!<br>Check <b>' + esc(done) + '</b> for your sign-in link.</p><p class="muted small">Next time, go to backyardchessclub.com/coach and enter your email.</p>'
        : '<p class="muted">Fill this out once.<br>We’ll email you a link to sign in.</p>' +
          '<form data-form="join" class="grid2"><input type="hidden" name="invite" value="' + esc(code) + '">' +
          '<label style="grid-column:1/-1">Full name<input name="name" required autocomplete="name" autocapitalize="words" placeholder="First and last name"></label>' +
          '<label style="grid-column:1/-1">Email<input name="email" type="email" required autocomplete="email" placeholder="you@example.com"></label>' +
          '<label>Cell phone<input name="phone" type="tel" required autocomplete="tel" placeholder="(407) 555-0123"></label>' +
          '<label>Venmo username<input name="venmo" required autocapitalize="none" placeholder="@your-venmo"></label>' +
          '<label>T-shirt size' + sz('shirt') + '</label><label>Hoodie size' + sz('hoodie') + '</label>' +
          '<div style="grid-column:1/-1"><span class="jlab">Select all clubs you coach</span><span class="muted small" style="display:block;margin:2px 0 10px">Then pick Head coach or Assistant for each.</span>' + clubPicker() + '</div>' +
          '<button class="btn" type="submit" style="grid-column:1/-1">Join the coaches portal</button></form>') +
      '</div></div>';
  }

  // ---------- shell ----------
  // owner-only things (stats, revenue, invites, team timesheets, parent emails) show only on /kiani, never on /coach
  function OWN() { return !!(window.BYC_ADMIN && S.me && S.me.owner); }
  var TABS = [['club', '♟', 'Club day'], ['hours', '⏱', 'Hours'], ['subs', '⇄', 'Subs'], ['reports', '✎', 'Reports'], ['stats', '📈', 'Stats'], ['admin', '⚙', 'Team'], ['centre', '◈', 'Admin']];
  function shell() {
    var rc = regCount(); whoEl.innerHTML = '<span class="regc pop" title="Students registered this session"><b>' + rc + '</b>registered</span><span class="name">' + esc(S.me.name) + '</span><button data-act="logout">Sign out</button>';
    tabsEl.hidden = false;
    tabsEl.innerHTML = TABS.filter(function (t) { return t[0] === 'centre' ? OWN() : t[0] === 'stats' ? OWN() : (t[0] !== 'admin' || (S.me.role === 'admin' && (!S.me.owner || !!window.BYC_ADMIN))); })
      .map(function (t) { return '<button data-act="tab" data-v="' + t[0] + '" class="' + (S.tab === t[0] ? 'on' : '') + '"><span>' + t[1] + '</span>' + t[2] + '</button>'; }).join('');
    render();
  }
  function centreView() {
    return '<iframe class="centre" src="/kiani/centre" title="BYC command centre"></iframe>';
  }
  function centreFit() {
    var f = app.querySelector('iframe.centre'); if (!f) return;
    var fit = function () { try { var d = f.contentDocument; if (d && d.documentElement) f.style.height = Math.max(600, d.documentElement.scrollHeight) + 'px'; } catch (e) {} };
    f.addEventListener('load', function () { fit(); try { new ResizeObserver(fit).observe(f.contentDocument.documentElement); } catch (e) { setInterval(fit, 1000); } });
  }
  function render() {
    app.classList.toggle('wide', S.tab === 'centre');
    if (S.tab === 'centre' && app.querySelector('iframe.centre')) { [].forEach.call(tabsEl.children, function (b) { b.classList.toggle('on', b.dataset.v === S.tab); }); return; }
    var v = { club: clubView, hours: hoursView, subs: subsView, reports: reportsView, lessons: lessonsView, stats: statsView, admin: adminView, centre: centreView }[S.tab] || clubView;
    app.innerHTML = v();

    [].forEach.call(tabsEl.children, function (b) { b.classList.toggle('on', b.dataset.v === S.tab); });
  }
  function load() {
    return api('bootstrap').then(function (d) {
      S.d = d; S.me = d.me;
      Object.keys(d.venues || {}).forEach(function (c) { if (GEMS[c]) GEMS[c][3] = d.venues[c]; }); // addresses come only after sign-in
      if (!S.club) S.club = (d.me.clubs && d.me.clubs[0]) || d.clubs[0];
      // a past-due Clubs worked sheet opens first so it gets done
      // (the current sheet is always shown first; a late one stays as a second option)
      shell(); if (S.tab === 'club') loadClub();
    });
  }

  // ---------- club day ----------
  // Dinner alternates weekly (Mon–Sun weeks): week of Dec 7, 2026 = pizza, the next = Chick-fil-A, and so on.
  function dinnerOf(d) { var t = Date.parse(d + 'T12:00:00Z'), w = Math.floor((t - Date.parse('2026-12-07T00:00:00Z')) / (7 * 86400000)); return ((w % 2) + 2) % 2 === 0 ? 'pizza' : 'cfa'; }
  function dinnerChip(d) { var p = dinnerOf(d) === 'pizza', nx = dinnerOf(new Date(Date.parse(d + 'T12:00:00Z') + 7 * 86400000).toISOString().slice(0, 10)) === 'pizza';
    return '<div class="dinner ' + (p ? 'pz' : 'cf') + '"><span class="de">' + (p ? '🍕' : '🐔') + '</span><span><b>' + (p ? 'Pizza night' : 'Chick-fil-A night') + '</b><small>Next week: ' + (nx ? '🍕 Pizza' : '🐔 Chick-fil-A') + '</small></span></div>'; }
  function staffOf(c) { var st = S.d.staff || [];
    return { head: st.filter(function (x) { return x.clubs.indexOf(c) >= 0 && x.roles[c] === 'head'; }).map(function (x) { return x.name; }),
      asst: st.filter(function (x) { return x.clubs.indexOf(c) >= 0 && x.roles[c] !== 'head'; }).map(function (x) { return x.name; }) }; }
  function staffLine(c) { var f = staffOf(c);
    return '<div class="srow"><span class="srole hd">Head</span><span class="sname">' + (f.head.length ? esc(f.head.join(', ')) : '<i>Not set</i>') + '</span></div>' +
      '<div class="srow"><span class="srole">Assistant</span><span class="sname">' + (f.asst.length ? esc(f.asst.join(', ')) : '<i>None yet</i>') + '</span></div>'; }
  function staffCard() {
    var open = !!S.open.staffAll;
    return '<div class="card staff"><div class="row sb"><h3 class="clubhead"><span class="dot gem-' + gemOf(S.club) + '"></span>' + esc(cname(S.club)) + ' coaches</h3>' +
      '<button class="btn2 sm" data-act="staffall">' + (open ? 'Hide all clubs' : 'All clubs') + '</button></div>' + staffLine(S.club) +
      (open ? '<div class="sgrid">' + CLUB_ORDER.map(function (c) { return '<div class="scell"><div class="sct"><span class="dot gem-' + gemOf(c) + '"></span><b>' + esc(cname(c)) + '</b><small>' + esc(GEMS[c][2]) + '</small></div>' + staffLine(c) + '</div>'; }).join('') + '</div>' : '') + '</div>'; }
  function clubPlayers() { return S.d.players.filter(function (p) { return p.club === S.club; }); }
  function clubSections() { return S.d.sections.filter(function (s) { return s.club === S.club && s.kind === 'ladder'; }); }
  function events() { return S.d.sections.filter(function (s) { return s.kind === 'oneday'; }); }
  function loadClub() {
    var ids = clubSections().concat(events()).map(function (s) { return s.id; });
    api('attendance.get', { club: S.club, day: S.day }).then(function (r) {
      S.att = {}; r.marks.forEach(function (m) { S.att[m.player_id] = m.present; }); if (S.tab === 'club') render();
    }).catch(fail);
    ids.forEach(function (id) { api('section.get', { id: id }).then(function (d) { S.secs[id] = d; if (S.tab === 'club') render(); }).catch(fail); });
  }
  function clubView() {
    var clubs = S.d.clubs, mine = (S.me.clubs || []).filter(function (c) { return clubs.indexOf(c) >= 0; });
    var order = mine.concat(clubs.filter(function (c) { return mine.indexOf(c) < 0; }));
    var kids = clubPlayers();
    var here = kids.filter(function (p) { return S.att[p.id] === true; }).length;
    var h = '<div class="row sb"><div class="stack" style="gap:6px"><span class="eb">' + esc(nice(S.day)) + '</span><h1>Club <span class="g">day</span></h1>' + dinnerChip(S.day) + '</div>' +
      '<label style="width:170px">Date<input type="date" data-act-change="day" value="' + S.day + '"></label></div>' +
      '<div class="gems">' + order.map(function (c) { var g = GEMS[c] || [c, 'ruby', '', c]; var n = (S.d.roster || []).filter(function (r) { return r.club === c; }).length;
        return '<button class="gem gem-' + g[1] + (c === S.club ? ' on' : '') + '" data-act="club" data-v="' + esc(c) + '"><span class="gi">' + n + '</span><span class="gt"><b>' + esc(g[0]) + '</b><small>' + esc([g[3], g[2]].filter(Boolean).join(' · ')) + '</small></span>' + '</button>'; }).join('') + '</div>';
    h += staffCard();
    var reg = (S.d.roster || []).filter(function (r) { return r.club === S.club; });
    var sessName = reg.length ? reg[0].session : 'Winter 2026';
    h += '<div class="card"><div class="row sb"><h3 class="clubhead"><span class="dot gem-' + gemOf(S.club) + '"></span>' + esc(cname(S.club)) + ' · ' + esc(sessName) + ' roster <span class="muted small">' + reg.length + ' registered</span></h3>' +
      (reg.length && OWN() ? '<a class="btn2 sm" href="mailto:?bcc=' + encodeURIComponent(reg.map(function (r) { return r.email; }).filter(function (e, i, a) { return e && a.indexOf(e) === i; }).join(',')) + '">Email parents</a>' : '') + '</div>' +
      (reg.length ? '<p class="muted small" style="margin:6px 0 10px">' + (OWN() ? 'Paid registrations land here automatically.' : 'Parent phone numbers are for emergencies only.') + '</p>' + reg.map(function (r) {
        var other = r.player_id && S.me.role === 'admin' ? { Fischer: 'Magnus', Magnus: 'Fischer' }[S.club] : '';
        return '<div style="padding:10px 0;border-top:1px solid rgba(255,255,255,0.08)"><div class="rrow"><div class="rkid"><strong>' + esc(r.student) + '</strong>' + (r.grade ? '<span class="rgrade">' + esc(r.grade) + '</span>' : '') + (other ? '<button class="btn2 sm rmove" data-act="movekid" data-v="' + r.player_id + '" data-c="' + other + '">Move to ' + other + '</button>' : '') + '</div>' +
          '<div class="rpar"><span class="rpn">' + esc(r.parent || 'Parent') + '</span>' +
          (r.phone ? '<a href="tel:' + esc(r.phone.replace(/[^0-9+]/g, '')) + '">' + esc(fphone(r.phone)) + '</a>' : '') +
          (r.email ? '<a href="mailto:' + esc(r.email) + '">' + esc(r.email) + '</a>' : '') + '</div></div>' +
          (OWN() && r.missing && r.missing !== 'none' ? '<div class="muted small" style="margin-top:4px">Missing: ' + esc(r.missing) + '</div>' : '') + '</div>';
      }).join('') : '<p class="muted" style="margin-top:8px">No paid registrations for ' + esc(cname(S.club)) + ' yet.</p>') + '</div>';
    h += '<div class="card"><div class="row sb"><h3>Attendance <span class="muted small">' + here + ' of ' + kids.length + ' here</span></h3><button class="btn2 sm" data-act="allhere">Everyone’s here</button></div>' +
      '<p class="muted small" style="margin:6px 0 12px">Tap once for here, twice for absent, three times to clear.</p><div class="kids">' +
      kids.map(function (p) { var a = S.att[p.id]; return '<button class="kid ' + (a === true ? 'in' : a === false ? 'out' : '') + '" data-act="att" data-v="' + p.id + '"><span class="dot"></span>' + esc(pname(p)) + '</button>'; }).join('') +
      (kids.length ? '' : '<p class="muted">No kids on the ' + esc(cname(S.club)) + ' roster yet. Add one below.</p>') + '</div>' +
      '<details style="margin-top:12px"><summary>+ Add a new kid</summary><form data-form="addkid" class="grid2" style="margin-top:10px"><label>First name<input name="first" required autocapitalize="words"></label><label>Last name<input name="last" autocapitalize="words"></label><label>Grade<input name="grade" placeholder="e.g. 3rd"></label>' +
      '<label>Section<select name="section_id"><option value="">None yet</option>' + clubSections().map(function (s) { return '<option value="' + s.id + '">' + esc(s.name) + '</option>'; }).join('') + '</select></label><button class="btn" type="submit">Add to ' + esc(S.club) + '</button></form></details></div>';
    // kids here who aren't in a section
    var inSec = {}; clubSections().forEach(function (s) { var d = S.secs[s.id]; if (d) d.players.forEach(function (p) { if (!p.withdrawn) inSec[p.id] = 1; }); });
    var loose = kids.filter(function (p) { return S.att[p.id] === true && !inSec[p.id]; });
    if (loose.length && clubSections().length) {
      h += '<div class="card"><h3>Not in a section yet</h3><p class="muted small">These kids are here but won’t be paired until they join a section.</p>' + loose.map(function (p) {
        return '<div class="row sb" style="padding:6px 0"><span>' + esc(pname(p)) + '</span><span class="row">' + clubSections().map(function (s) { return '<button class="btn2 sm" data-act="join" data-s="' + s.id + '" data-p="' + p.id + '">→ ' + esc(s.name) + '</button>'; }).join('') + '</span></div>';
      }).join('') + '</div>';
    }
    var secs = clubSections();
    h += secs.length ? secs.map(sectionCard).join('') : '<div class="card"><p class="muted">No ladder section for ' + esc(cname(S.club)) + ' this session yet.' + (S.me.role === 'admin' ? ' Create one in Admin → Sections.' : ' Ask Coach Kiani to set it up.') + '</p></div>';
    var ev = events();
    if (ev.length) h += '<h2 style="margin-top:26px">Events</h2>' + ev.map(sectionCard).join('');
    return h;
  }
  function sectionCard(s) {
    var d = S.secs[s.id];
    var h = '<div class="card' + (s.kind === 'ladder' ? ' gold' : '') + '"><div class="row sb"><div class="stack" style="gap:4px"><span class="eb">' + esc(s.session || (s.kind === 'oneday' ? 'Event' : 'Tournament games')) + '</span><h2>' + esc(s.name) + '</h2></div>';
    if (!d) return h + '<span class="muted small">Loading…</span></div></div>';
    var last = d.rounds[d.rounds.length - 1];
    var byId = {}; d.players.forEach(function (p) { byId[p.id] = p; });
    var lastGames = last ? d.games.filter(function (g) { return g.round === last.n; }) : [];
    var pending = last && lastGames.some(function (g) { return g.black != null && !g.result; });
    h += '<span class="pill ' + (pending ? 'on' : 'ok') + '">' + (last ? 'Round ' + last.n + (s.rounds_planned ? ' of ' + s.rounds_planned : '') + (pending ? ' live' : ' done') : (s.rounds_planned ? s.rounds_planned + ' rounds' : 'Not started')) + '</span></div>';
    var view = S.open['view' + s.id] || 'rounds';
    h += '<div class="segs"><button class="' + (view === 'rounds' ? 'on' : '') + '" data-act="secview" data-s="' + s.id + '" data-v="rounds">Rounds</button><button class="' + (view === 'standings' ? 'on' : '') + '" data-act="secview" data-s="' + s.id + '" data-v="standings">Standings</button></div>';
    if (view === 'standings') {
      h += '<div class="scroll" style="margin-top:12px">' + standingsTable(d) + '</div><p class="muted small" style="margin-top:10px">Ranked by points. Ties go to Buc1 (opponents’ scores minus the lowest), then BucT (all opponents’ scores), then most wins.</p>';
      if (S.me.role === 'admin') h += '<div class="row" style="margin-top:12px"><button class="btn2 sm" data-act="uscf" data-s="' + s.id + '">Refresh USCF ratings</button></div>';
      return h + '</div>';
    }
    if (pending) {
      h += '<p class="muted small" style="margin:10px 0 4px">Tap the result for each board. White is listed first.</p><div>' + lastGames.map(function (g) { return boardRow(g, byId); }).join('') + '</div>';
      var anyRes = lastGames.some(function (g) { return g.black != null && g.result; });
      if (!anyRes || S.me.role === 'admin') h += '<div class="row" style="margin-top:12px"><button class="btn2 sm danger" data-act="unpair" data-s="' + s.id + '" data-n="' + last.n + '">Undo round ' + last.n + ' pairings</button></div>';
    } else {
      var members = d.players.filter(function (p) { return !p.withdrawn; });
      var present = s.kind === 'ladder' ? members.filter(function (p) { return S.att[p.id] === true; }) : members.filter(function (p) { return S.open['ev' + s.id + '_' + p.id] !== false; });
      var n = last ? last.n + 1 : 1;
      if (s.kind === 'oneday') {
        h += '<p class="muted small" style="margin:10px 0">Uncheck anyone not playing round ' + n + '.</p><div class="kids">' + members.map(function (p) {
          var on = S.open['ev' + s.id + '_' + p.id] !== false;
          return '<button class="kid ' + (on ? 'in' : 'out') + '" data-act="evp" data-s="' + s.id + '" data-p="' + p.id + '"><span class="dot"></span>' + esc(pname(p)) + '</button>';
        }).join('') + '</div>';
      } else {
        h += '<p class="muted small" style="margin:10px 0">' + present.length + ' of ' + members.length + ' players marked here. Absent kids sit out: ' + (s.absent_rule === 'zero' ? '0 points' : s.absent_rule === 'half_all' ? '½ point' : '½ point the first time, then 0') + '.</p>';
      }
      if (s.rounds_planned && n > s.rounds_planned) h += '<p class="muted small">All ' + s.rounds_planned + ' planned rounds are done.</p>';
      if (!(s.rounds_planned && n > s.rounds_planned)) h += '<button class="btn" data-act="pair" data-s="' + s.id + '"' + (present.length < 2 ? ' disabled' : '') + '>Generate round ' + n + ' · ' + present.length + ' players</button>';
    }
    if (last) {
      var abs = d.absences.filter(function (a) { return a.round === last.n; });
      if (abs.length) h += '<details style="margin-top:10px"><summary>Absent round ' + last.n + ' (' + abs.length + ')</summary>' + abs.map(function (a) {
        return '<div class="row sb" style="padding:6px 0"><span>' + esc(pname(byId[a.player])) + '</span><span class="res">' + [0, 0.5].map(function (v) { return '<button class="' + (a.points === v ? 'on' : '') + '" data-act="abs" data-s="' + s.id + '" data-r="' + a.round + '" data-p="' + a.player + '" data-v="' + v + '">' + fmt(v) + '</button>'; }).join('') + '</span></div>';
      }).join('') + '</details>';
    }
    if (d.rounds.length > (pending ? 1 : 0)) {
      h += '<details style="margin-top:4px"' + (S.open['hist' + s.id] ? ' open' : '') + ' data-act-toggle="hist' + s.id + '"><summary>Earlier rounds (fix a result)</summary>' + d.rounds.slice().reverse().filter(function (r) { return !(pending && r.n === last.n); }).map(function (r) {
        return '<div style="margin:10px 0 4px" class="eb">Round ' + r.n + (r.day ? ' · ' + esc(nice(r.day)) : '') + '</div>' + d.games.filter(function (g) { return g.round === r.n; }).map(function (g) { return boardRow(g, byId); }).join('');
      }).join('') + '</details>';
    }
    return h + '</div>';
  }
  function boardRow(g, byId) {
    if (g.black == null) return '<div class="board"><span class="bn">' + g.board + '</span><div class="names"><span>' + esc(pname(byId[g.white])) + '</span></div><span class="pill">Bye +1</span></div>';
    var R = [['1-0', '1–0'], ['1/2', '½'], ['0-1', '0–1']];
    return '<div class="board"><span class="bn">' + g.board + '</span><div class="names"><span class="w">' + esc(pname(byId[g.white])) + '</span><span class="b">' + esc(pname(byId[g.black])) + '</span></div><span class="res">' +
      R.map(function (x) { return '<button class="' + (g.result === x[0] ? 'on' : '') + '" data-act="res" data-g="' + g.id + '" data-v="' + x[0] + '" aria-label="' + x[1] + '">' + x[1] + '</button>'; }).join('') + '</span></div>';
  }
  function standingsTable(d) {
    if (!d.standings.length) return '<p class="muted">No players yet. Kids join automatically when their parents register.</p>';
    var info = {}; (d.players || []).forEach(function (p) { info[p.id] = p; });
    return '<table><thead><tr><th>#</th><th>Player</th><th class="num">USCF</th><th class="num">Pts</th><th class="num">Buc1</th><th class="num">BucT</th></tr></thead><tbody>' +
      d.standings.filter(function (r) { return !(info[r.id] || {}).withdrawn; }).map(function (r) { var p = info[r.id] || {};
        return '<tr><td>' + r.rank + '</td><td>' + esc(r.name) + '</td><td class="num">' + (r.rating ? r.rating : '<span class="muted small" title="' + esc(p.uscf_note || '') + '">Unrated</span>') + '</td><td class="num"><b>' + fmt(r.score) + '</b></td><td class="num">' + fmt(r.buc1) + '</td><td class="num">' + fmt(r.bucT) + '</td></tr>'; }).join('') + '</tbody></table>';
  }

  var attQ = {}, attT;
  function saveAtt() {
    var marks = Object.keys(attQ).map(function (k) { return { player_id: +k, present: attQ[k] }; }); attQ = {};
    if (marks.length) api('attendance.set', { club: S.club, day: S.day, marks: marks }).catch(fail);
  }

  // ---------- hours ----------
  // ---------- hours: biweekly club timesheet (due every other Friday) ----------
  var DOW = { 'Winter Park': 1, 'Audubon Park': 2, 'Millenia': 3, 'Fischer': 4, 'Magnus': 4, 'Windermere': 4, 'Dr. Phillips': 0 };
  var PAY0 = Date.UTC(2026, 11, 11), DMS = 86400000;
  function iso(t) { return new Date(t).toISOString().slice(0, 10); }
  // the sheet a day belongs to: each period runs through the Sunday after its Friday payday, so a new sheet takes over on that Monday
  function periodEnd(dstr) { var t = Date.parse(dstr + 'T00:00:00Z') - 2 * DMS; var k = Math.ceil((t - PAY0) / DMS / 14); return iso(PAY0 + k * 14 * DMS); }
  function shortDay(d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); }
  function onBreak(d) { return d >= '2026-12-21' && d <= '2027-01-03'; }
  // the last pay period stays up until 6 days after its payday (the Dec 11 sheet clears on Dec 17), then only the current one shows
  function prevLive() { var prev = iso(Date.parse(periodEnd(today()) + 'T00:00:00Z') - 14 * DMS); return today() < iso(Date.parse(prev + 'T00:00:00Z') + 6 * DMS) ? prev : ''; }
  // last pay period's sheet, if this coach hasn't submitted it yet
  function pastDue() { if (!S.d) return ''; var prev = prevLive(); if (!prev) return '';
    return (S.d.timesheets || []).some(function (x) { return x.period_end === prev; }) ? '' : prev; }
  function tsInit(end) {
    var st = iso(Date.parse(end + 'T00:00:00Z') - 11 * DMS), la = iso(Date.parse(end + 'T00:00:00Z') + 2 * DMS), t = {};
    S.d.hours.forEach(function (h) { if (h.day >= st && h.day <= la && DOW[h.club] != null) t[h.day + '|' + h.club] = true; });
    S.ts = { end: end, start: st, last: la, ticks: t, dirty: false };
  }
  function tsSummary(entries) {
    var by = {}; entries.forEach(function (e) { by[e.club] = (by[e.club] || 0) + 1; });
    return Object.keys(by).sort(function (a, b) { return by[b] - by[a]; }).map(function (c) { return '<span class="tchip gem-' + gemOf(c) + '">' + by[c] + ' ' + esc(cname(c)) + '</span>'; }).join('');
  }
  function hoursView() {
    var cur = periodEnd(today()), prev = prevLive();
    var pd = pastDue();
    if (!S.ts || (S.ts.end !== cur && (!prev || S.ts.end !== prev))) tsInit(cur);
    var T = S.ts, sub = (S.d.timesheets || []).filter(function (x) { return x.period_end === T.end; })[0];
    var days = [], t0 = Date.parse(T.start + 'T00:00:00Z');
    for (var i = 0; i < 14; i++) { var d = iso(t0 + i * DMS), w = new Date(d + 'T00:00:00Z').getUTCDay();
      var cl = S.d.clubs.filter(function (c) { return DOW[c] === w; }); if (cl.length && !onBreak(d)) days.push([d, cl]); }
    var picked = Object.keys(T.ticks).filter(function (k) { return T.ticks[k]; }).map(function (k) { var p = k.split('|'); return { day: p[0], club: p[1] }; });
    var h = '<span class="eb">Due every other Friday</span><h1>Clubs <span class="g">worked</span></h1>' +
      '<div class="gems" style="grid-template-columns:repeat(' + (prev ? 2 : 1) + ',1fr)">' + (!prev ? [cur] : [cur, prev]).map(function (e) { var s2 = (S.d.timesheets || []).some(function (x) { return x.period_end === e; });
        return '<button class="pchip' + (e === T.end ? ' on' : '') + (e === pd ? ' late' : '') + '" data-act="tsper" data-v="' + e + '"><b>' + (e === cur ? 'Due ' : e === pd ? 'Late · was due ' : 'Was due ') + esc(shortDay(e)) + '</b><small>' + (s2 ? 'Submitted ✓' : 'Not submitted') + '</small></button>'; }).join('') + '</div>' +
      '<div class="card"><div class="row sb"><h3>Select clubs you coached</h3><span class="muted small">' + esc(shortDay(T.start)) + ' – ' + esc(shortDay(T.last)) + '</span></div>' +
      days.map(function (x) { return '<div class="tsday"><div class="tsd">' + esc(shortDay(x[0])) + '</div><div class="tsrow">' + x[1].map(function (c) { var k = x[0] + '|' + c, on = !!T.ticks[k];
        return '<button class="tick gem-' + gemOf(c) + (on ? ' on' : '') + '" data-act="tstick" data-v="' + esc(k) + '"><span class="tbox">' + (on ? '✓' : '') + '</span>' + esc(cname(c)) + '</button>'; }).join('') + '</div></div>'; }).join('') +
      '<div class="tsfoot"><div><b>' + picked.length + (picked.length === 1 ? ' club' : ' clubs') + '</b> <span class="tsum">' + tsSummary(picked) + '</span></div>' +
      '<button class="btn" data-act="tssubmit">' + (sub && !T.dirty ? 'Submitted ✓ · Update' : 'Submit for ' + esc(shortDay(T.end))) + '</button></div>' +
      (sub ? '<p class="muted small" style="margin-top:8px">Submitted ' + esc(nice(sub.submitted_at.slice(0, 10))) + '. You can still change it and submit again.</p>' : '') + '</div>';
    var other = S.d.hours.filter(function (x) { return DOW[x.club] == null; });
    h += '<details class="card"><summary>Worked a camp or event?</summary><form data-form="hours" class="grid2" style="margin-top:12px"><label>Date<input type="date" name="day" value="' + today() + '" required></label>' +
      '<label>What<select name="club"><option>Camp</option><option>Event</option><option>Other</option></select></label>' +
      '<label>Hours<input type="number" name="hours" value="2" min="0.25" max="12" step="0.25" required></label><label>Note<input name="note" placeholder="e.g. Nationals"></label><button class="btn" type="submit">Add it</button></form>' +
      (other.length ? '<div class="scroll" style="margin-top:10px"><table><tbody>' + other.map(function (x) { return '<tr><td>' + esc(nice(x.day)) + '</td><td>' + esc(x.club) + (x.note ? '<div class="muted small">' + esc(x.note) + '</div>' : '') + '</td><td class="num">' + fmt(x.hours) + ' h</td><td class="num"><button class="btn2 sm" data-act="delhours" data-v="' + x.id + '">✕</button></td></tr>'; }).join('') + '</tbody></table></div>' : '') + '</details>';
    if (OWN()) {
      var R = S.tr || {};
      // archive: every earlier payday since Dec 11, 2026 that has rotated off the coaches' view
      var arch = []; for (var a = Date.parse((prev || cur) + 'T00:00:00Z') - (prev ? 14 : 14) * DMS; a >= PAY0; a -= 14 * DMS) arch.push(iso(a));
      if (prev) arch = arch.filter(function (e) { return e !== prev; });
      var RE = S.trEnd && arch.indexOf(S.trEnd) >= 0 ? S.trEnd : T.end;
      h += '<div class="card"><div class="row sb"><h3>Team timesheets</h3><span class="muted small">' + esc(shortDay(RE)) + ' payday' + (RE !== T.end ? ' · archive' : '') + '</span></div>';
      if (arch.length) h += '<div class="row" style="flex-wrap:wrap;gap:6px;margin:6px 0 12px"><span class="muted small">Archive</span>' + [T.end].concat(arch).map(function (e) { return '<button class="btn2 sm' + (e === RE ? ' on' : '') + '" data-act="trarch" data-v="' + e + '">' + (e === T.end ? 'This sheet' : esc(shortDay(e))) + '</button>'; }).join('') + '</div>';
      if (!R.d || R.d.period_end !== RE) { if (!R.loading) { S.tr = { loading: true }; api('timesheet.report', { period_end: RE }).then(function (r) { S.tr = { d: r }; if (S.tab === 'hours') render(); }).catch(fail); } h += '<p class="muted">Loading…</p>'; }
      else h += R.d.coaches.map(function (c) { var cl = c.entries.filter(function (e) { return DOW[e.club] != null; }), ot = c.entries.filter(function (e) { return DOW[e.club] == null; });
        return '<div class="tsteam"><div class="row sb"><b>' + esc(c.name) + '</b><span class="muted small">' + (c.submitted_at ? 'Submitted ' + esc(nice(c.submitted_at.slice(0, 10))) : 'Not submitted') + '</span></div>' +
          '<div class="tsum" style="margin-top:6px">' + (cl.length ? tsSummary(cl) + '<span class="tchip tot">' + cl.length + ' clubs</span>' : '<span class="muted small">No clubs ticked</span>') + '</div>' +
          (ot.length ? '<div class="muted small" style="margin-top:4px">+ ' + ot.map(function (e) { return esc(e.club) + ' ' + fmt(e.hours) + 'h' + (e.note ? ' (' + esc(e.note) + ')' : ''); }).join(', ') + '</div>' : '') + '</div>'; }).join('');
      h += '</div>';
    }
    return h;
  }
  function weekStart() { var d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }

  // ---------- subs ----------
  function subsView() {
    var subs = S.d.subs;
    return '<span class="eb">Can’t make it?</span><h1>Sub <span class="g">requests</span></h1>' +
      '<div class="card"><form data-form="sub" class="grid2"><label>Club<select name="club">' + S.d.clubs.map(function (c) { return '<option value="' + esc(c) + '"' + (c === S.club ? ' selected' : '') + '>' + esc(cname(c)) + '</option>'; }).join('') + '</select></label>' +
      '<label>Date<input type="date" name="day" min="' + today() + '" required></label><label style="grid-column:1/-1">Note<input name="note" placeholder="e.g. exam that night"></label><button class="btn" type="submit">Ask for a sub</button></form></div>' +
      '<div class="card"><h3>Upcoming</h3>' + (subs.length ? subs.map(function (s) {
        var mine = s.coach_id === S.me.id, btn = '';
        if (s.status === 'open' && !mine) btn = '<button class="btn sm" data-act="claim" data-v="' + s.id + '">I’ll cover it</button>';
        if (s.status === 'claimed' && S.me.role === 'admin') btn += '<button class="btn sm" data-act="approve" data-v="' + s.id + '">Approve</button>';
        if (mine || S.me.role === 'admin') btn += '<button class="btn2 sm" data-act="cancelsub" data-v="' + s.id + '">Cancel</button>';
        var st = s.status === 'open' ? '<span class="pill warn">Needs a sub</span>' : s.status === 'claimed' ? '<span class="pill on">' + esc(s.claimed_by_name) + ' covering</span>' : '<span class="pill ok">Approved · ' + esc(s.claimed_by_name) + '</span>';
        return '<div class="row sb" style="padding:10px 0;border-top:1px solid rgba(255,255,255,0.08)"><div><b>' + esc(s.club) + '</b> · ' + esc(nice(s.day)) + '<div class="muted small">' + esc(s.coach) + (s.note ? ': ' + esc(s.note) : '') + '</div></div><div class="row">' + st + btn + '</div></div>';
      }).join('') : '<p class="muted">No sub requests right now.</p>') + '</div>';
  }

  // ---------- reports ----------
  function reportsView() {
    return '<span class="eb">Keep everyone safe</span><h1>Incident <span class="g">report</span></h1>' +
      '<div class="card"><form data-form="incident" class="grid2"><label>Date<input type="date" name="day" value="' + today() + '" required></label>' +
      '<label>Club<select name="club">' + S.d.clubs.concat(['Camp', 'Event']).map(function (c) { return '<option value="' + esc(c) + '"' + (c === S.club ? ' selected' : '') + '>' + esc(cname(c)) + '</option>'; }).join('') + '</select></label>' +
      '<label>Type<select name="kind"><option selected>Behavior</option><option>Injury</option><option>Property damage</option><option>Other</option></select></label>' +
      '<label style="grid-column:1/-1">Kids involved<input name="players" placeholder="First names"></label>' +
      '<label style="grid-column:1/-1">What happened<textarea name="description" required></textarea></label>' +
      '<label style="grid-column:1/-1">What you did about it<textarea name="action" style="min-height:80px"></textarea></label>' +
      '<label class="check" style="grid-column:1/-1"><input type="checkbox" name="parent_notified"> A parent was told at pick-up</label><button class="btn" type="submit">Send report</button></form>' +
      '<p class="muted small" style="margin:10px 0 0">Reports go straight to Coach Kiani by email.</p></div>' +
      '<span class="eb" style="display:block;margin-top:30px">Speak freely</span><h1>Anonymous <span class="g">feedback</span></h1>' +
      '<div class="card"><form data-form="feedback" class="stack"><label>Topic<select name="topic"><option>Clubs</option><option>Kids & parents</option><option>Schedule</option><option>Pay</option><option>Ideas</option><option>Other</option></select></label>' +
      '<label>Your message<textarea name="message" required placeholder="What’s working, what isn’t, ideas…"></textarea></label><button class="btn" type="submit">Send anonymously</button></form>' +
      '<p class="muted small" style="margin:10px 0 0">We don’t save who sent it. Coach Kiani only sees the topic, message and date.</p></div>';
  }

  // ---------- lessons ----------
  function lessonsView() {
    var L = S.d.lessons;
    return '<span class="eb">Teach the same thing everywhere</span><h1>Lesson <span class="g">library</span></h1>' +
      '<details class="card"><summary>+ Add a lesson</summary><form data-form="lesson" class="grid2" style="margin-top:12px"><label style="grid-column:1/-1">Title<input name="title" required placeholder="e.g. Knight forks"></label>' +
      '<label>Level<select name="level"><option>All levels</option><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></label><label>Week of<input type="date" name="day"></label>' +
      '<label style="grid-column:1/-1">Plan<textarea name="body" placeholder="Warm-up, key ideas, puzzles, homework"></textarea></label><label style="grid-column:1/-1">Link (Lichess study, Google Drive)<input name="link" type="url" placeholder="https://"></label><button class="btn" type="submit">Save lesson</button></form></details>' +
      (L.length ? L.map(function (l) {
        var del = (l.created_by === S.me.id || S.me.role === 'admin') ? '<button class="btn2 sm" data-act="dellesson" data-v="' + l.id + '">Delete</button>' : '';
        return '<div class="card"><div class="row sb"><div class="stack" style="gap:4px"><span class="eb">' + esc(l.level || 'All levels') + (l.day ? ' · Week of ' + esc(nice(l.day)) : '') + '</span><h3>' + esc(l.title) + '</h3></div>' + del + '</div>' +
          (l.body ? '<p class="lesson-body">' + esc(l.body) + '</p>' : '') + (l.link ? '<p style="margin:10px 0 0"><a class="btn2 sm" href="' + esc(l.link) + '" target="_blank" rel="noopener">Open material ↗</a></p>' : '') + '</div>';
      }).join('') : '<div class="card"><p class="muted">No lessons yet. Add the first one above.</p></div>');
  }

  // ---------- admin ----------
  var ADM = [['coaches', 'Coaches'], ['sections', 'Sections'], ['players', 'Players'], ['hrs', 'Hours'], ['fb', 'Feedback'], ['inc', 'Incidents']];
  // admins other than Coach Kiani only manage sections and players; coaches, hours, feedback and incidents stay with Coach Kiani
  function admList() { return OWN() ? ADM : ADM.filter(function (x) { return x[0] === 'sections' || x[0] === 'players'; }); }
  function adminView() {
    if (!admList().some(function (x) { return x[0] === S.adm; })) S.adm = admList()[0][0];
    var h = '<span class="eb">Coach Kiani only</span><h1>Ad<span class="g">min</span></h1><div class="chips" style="margin:14px 0">' + admList().map(function (a) { return '<button class="chip' + (S.adm === a[0] ? ' on' : '') + '" data-act="adm" data-v="' + a[0] + '">' + a[1] + '</button>'; }).join('') + '</div>';
    var A = S.A;
    if (S.adm === 'coaches') {
      var cs = A.coaches || [], ed = A.editCoach || {};
      if (OWN()) {
        if (!A.invite && !A.invLoading) { A.invLoading = true; api('invite.get').then(function (r) { A.invite = r.link; A.invLoading = false; if (S.tab === 'admin') render(); }).catch(fail); }
        h += '<div class="card gold"><h3>Invite coaches</h3><p class="muted small" style="margin:6px 0 12px">Send this link to a coach. They sign up with their email, phone, Venmo and shirt sizes, then get a sign-in link by email.</p>' +
          '<div class="invbox"><input readonly value="' + esc(A.invite || 'Loading…') + '" onclick="this.select()"><button class="btn sm" data-act="copyinv">Copy link</button></div>' +
          '<div class="row" style="margin-top:10px"><button class="btn2 sm" data-act="resetinv">Make a new link</button><span class="muted small">The old link stops working.</span></div></div>';
      }
      h += '<div class="card"><h3>' + (ed.id ? 'Edit coach' : 'Add a coach') + '</h3><form data-form="coach" class="grid2" style="margin-top:10px"><input type="hidden" name="id" value="' + (ed.id || '') + '"><label>Name<input name="name" required value="' + esc(ed.name || '') + '"></label><label>Email<input name="email" type="email" required value="' + esc(ed.email || '') + '"></label>' +
        '<label>Role<select name="role"><option value="coach">Coach</option><option value="admin"' + (ed.role === 'admin' ? ' selected' : '') + '>Admin</option></select></label>' +
        '<div style="grid-column:1/-1"><span class="jlab">Clubs and role</span>' + clubPicker(ed.clubs, ed.club_roles) + '</div>' +
        (ed.id ? '<label class="check"><input type="checkbox" name="active"' + (ed.active !== false ? ' checked' : '') + '> Active (uncheck to remove access)</label>' : '') +
        '<div class="row"><button class="btn" type="submit">' + (ed.id ? 'Save' : 'Add coach') + '</button>' + (ed.id ? '<button type="button" class="btn2" data-act="newcoach">Cancel</button>' : '') + (ed.id && ed.id !== S.me.id ? '<button type="button" class="btn2" data-act="delcoach" data-v="' + ed.id + '" style="margin-left:auto;color:#FF8A80;border-color:rgba(255,138,128,0.45)">Delete coach</button>' : '') + '</div></form><p class="muted small" style="margin:10px 0 0">They sign in with that email. No passwords.</p></div>' +
        '<div class="card"><div class="scroll"><table><tbody>' + cs.map(function (c) { return '<tr><td><b>' + esc(c.name) + '</b>' + (c.role === 'admin' ? ' <span class="pill on" style="margin-left:10px">Admin</span>' : '') + (c.active ? '' : ' <span class="pill">Inactive</span>') + '<div class="muted small">' + esc(c.email) + (c.phone ? ' · ' + esc(fphone(c.phone)) : '') + '</div>' + (c.venmo || c.shirt ? '<div class="muted small">' + (c.venmo ? 'Venmo @' + esc(c.venmo) : '') + (c.shirt ? ' · Shirt ' + esc(c.shirt) + ' · Hoodie ' + esc(c.hoodie) : '') + '</div>' : '') + '</td><td class="small">' + esc(c.clubs.map(function (k) { return cname(k) + ((c.club_roles || {})[k] === 'head' ? ' (Head)' : ' (Asst)'); }).join(', ')) + '</td><td class="num"><button class="btn2 sm" data-act="editcoach" data-v="' + c.id + '">Edit</button></td></tr>'; }).join('') + '</tbody></table></div></div>';
    } else if (S.adm === 'sections') {
      var ss = A.sections || [], es = A.editSec;
      if (es) {
        var pool = (A.players || S.d.players).filter(function (p) { return p.active !== false && (!A.secFilter || p.club === A.secFilter); });
        var sel = es.sel || {};
        h += '<div class="card gold"><h3>' + (es.id ? 'Edit section' : 'New section') + '</h3><form data-form="section" class="grid2" style="margin-top:10px"><input type="hidden" name="id" value="' + (es.id || '') + '">' +
          '<label>Name<input name="name" required value="' + esc(es.name || '') + '" placeholder="e.g. Tal"></label><label>Session<input name="session" value="' + esc(es.session || 'Winter 2026') + '"></label>' +
          '<label>Type<select name="kind"><option value="ladder">Tournament games (weekly)</option><option value="oneday"' + (es.kind === 'oneday' ? ' selected' : '') + '>One-day event</option></select></label>' +
          '<label>Club<select name="club"><option value="">None (event)</option>' + S.d.clubs.map(function (c) { return '<option value="' + esc(c) + '"' + (es.club === c ? ' selected' : '') + '>' + esc(cname(c)) + '</option>'; }).join('') + '</select></label>' +
          '<label>Rounds planned<input type="number" name="rounds_planned" min="1" max="20" value="' + esc(es.rounds_planned || '') + '"></label>' +
          '<label>Missed round<select name="absent_rule"><option value="half_first">½ for first missed, then 0</option><option value="zero"' + (es.absent_rule === 'zero' ? ' selected' : '') + '>Always 0</option><option value="half_all"' + (es.absent_rule === 'half_all' ? ' selected' : '') + '>Always ½</option></select></label>' +
          '<label>Status<select name="status"><option value="active">Active</option><option value="done"' + (es.status === 'done' ? ' selected' : '') + '>Done (moves to archive)</option></select></label>' +
          '<label>Order<input type="number" name="sort" value="' + esc(es.sort || 0) + '"></label>' +
          '<label class="check" style="grid-column:1/-1"><input type="checkbox" name="public"' + (es.public !== false ? ' checked' : '') + '> Show standings on the website</label>' +
          '<div style="grid-column:1/-1"><div class="row sb"><b>Players (' + Object.keys(sel).filter(function (k) { return sel[k]; }).length + ')</b><span class="row"><select data-act-change="secfilter" style="width:auto;min-height:36px"><option value="">All clubs</option>' + S.d.clubs.map(function (c) { return '<option value="' + esc(c) + '"' + (A.secFilter === c ? ' selected' : '') + '>' + esc(cname(c)) + '</option>'; }).join('') + '</select><button type="button" class="btn2 sm" data-act="selall">Select shown</button></span></div>' +
          '<div class="kids" style="margin-top:10px">' + pool.map(function (p) { return '<button type="button" class="kid ' + (sel[p.id] ? 'in' : '') + '" data-act="selp" data-v="' + p.id + '"><span class="dot"></span>' + esc(pname(p)) + '</button>'; }).join('') + '</div></div>' +
          '<div class="row"><button class="btn" type="submit">Save section</button><button type="button" class="btn2" data-act="closesec">Cancel</button>' + (es.id ? '<button type="button" class="btn2 danger" data-act="delsec" data-v="' + es.id + '">Delete</button>' : '') + '</div></form></div>';
      } else h += '<button class="btn" data-act="newsec" style="margin:6px 0 4px">+ New section</button>';
      h += '<div class="card"><div class="scroll"><table><thead><tr><th>Section</th><th>Club</th><th class="num">Kids</th><th class="num">Rds</th><th></th></tr></thead><tbody>' + ss.map(function (s) {
        return '<tr><td><b>' + esc(s.name) + '</b> <span class="pill' + (s.status === 'active' ? ' ok' : '') + '">' + (s.status === 'active' ? 'Active' : 'Done') + '</span><div class="muted small">' + esc(s.session) + (s.kind === 'oneday' ? ' · Event' : '') + '</div></td><td class="small">' + esc(s.club || '-') + '</td><td class="num">' + s.players + '</td><td class="num">' + s.rounds + '</td><td class="num"><button class="btn2 sm" data-act="editsec" data-v="' + s.id + '">Edit</button></td></tr>';
      }).join('') + '</tbody></table></div></div>';
    } else if (S.adm === 'players') {
      var ps = (A.players || []).filter(function (p) { return !A.pq || (pname(p) + ' ' + p.club).toLowerCase().indexOf(A.pq.toLowerCase()) >= 0; }), ep = A.editPlayer || {};
      h += '<div class="card"><h3>' + (ep.id ? 'Edit player' : 'Add a player') + '</h3><form data-form="player" class="grid2" style="margin-top:10px"><input type="hidden" name="id" value="' + (ep.id || '') + '"><label>First<input name="first" required value="' + esc(ep.first || '') + '"></label><label>Last<input name="last" value="' + esc(ep.last || '') + '"></label>' +
        '<label>Club<select name="club"><option value="">None</option>' + S.d.clubs.map(function (c) { return '<option value="' + esc(c) + '"' + (ep.club === c ? ' selected' : '') + '>' + esc(cname(c)) + '</option>'; }).join('') + '</select></label><label>Grade<input name="grade" value="' + esc(ep.grade || '') + '"></label>' +
        '<label>Rating (helps first-round pairings)<input type="number" name="rating" value="' + esc(ep.rating || '') + '"></label>' + (ep.id ? '<label class="check"><input type="checkbox" name="active"' + (ep.active !== false ? ' checked' : '') + '> Active</label>' : '') +
        '<div class="row"><button class="btn" type="submit">' + (ep.id ? 'Save' : 'Add player') + '</button>' + (ep.id ? '<button type="button" class="btn2" data-act="newplayer">Cancel</button>' : '') + '</div></form></div>' +
        '<input placeholder="Search players" data-act-input="pq" value="' + esc(A.pq || '') + '" style="margin:6px 0">' +
        '<div class="card"><div class="scroll"><table><tbody>' + ps.map(function (p) { return '<tr><td><b>' + esc(pname(p)) + '</b>' + (p.active ? '' : ' <span class="pill">Inactive</span>') + '<div class="muted small">' + esc(p.club || 'No club') + (p.grade ? ' · ' + esc(p.grade) : '') + '</div></td><td class="num">' + (p.rating || '') + '</td><td class="num"><button class="btn2 sm" data-act="editplayer" data-v="' + p.id + '">Edit</button></td></tr>'; }).join('') + '</tbody></table></div></div>';
    } else if (S.adm === 'hrs') {
      var rows = A.hrows || [], tot = {};
      rows.forEach(function (r) { tot[r.coach] = (tot[r.coach] || 0) + r.hours; });
      h += '<div class="card"><form data-form="hrs" class="grid2"><label>From<input type="date" name="from" value="' + (A.hfrom || monthStart()) + '"></label><label>To<input type="date" name="to" value="' + (A.hto || today()) + '"></label><div class="row"><button class="btn" type="submit">Show</button><button type="button" class="btn2" data-act="csv">Download CSV</button></div></form></div>' +
        '<div class="card"><h3>Totals</h3><div class="scroll"><table><tbody>' + Object.keys(tot).sort().map(function (k) { return '<tr><td>' + esc(k) + '</td><td class="num"><b>' + fmt(tot[k]) + ' h</b></td></tr>'; }).join('') + '</tbody></table></div></div>' +
        '<div class="card"><h3>Every entry</h3><div class="scroll"><table><tbody>' + rows.map(function (r) { return '<tr><td>' + esc(nice(r.day)) + '</td><td>' + esc(r.coach) + '<div class="muted small">' + esc(r.club) + ' · ' + esc(r.role) + (r.note ? ' · ' + esc(r.note) : '') + '</div></td><td class="num">' + fmt(r.hours) + '</td><td class="num"><button class="btn2 sm" data-act="admdelhours" data-v="' + r.id + '">✕</button></td></tr>'; }).join('') + '</tbody></table></div></div>';
    } else if (S.adm === 'fb') {
      h += (A.feedback || []).map(function (f) { return '<div class="card' + (f.read ? '' : ' unread') + '"><div class="row sb"><span class="eb">' + esc(f.topic || 'Feedback') + ' · ' + esc(String(f.created).slice(0, 10)) + '</span>' + (f.read ? '' : '<button class="btn2 sm" data-act="fbread" data-v="' + f.id + '">Mark read</button>') + '</div><p class="lesson-body">' + esc(f.message) + '</p></div>'; }).join('') || '<div class="card"><p class="muted">No feedback yet.</p></div>';
    } else if (S.adm === 'inc') {
      h += (A.incidents || []).map(function (i) { return '<div class="card"><span class="eb">' + esc(i.kind) + ' · ' + esc(cname(i.club)) + ' · ' + esc(nice(i.day)) + '</span><p style="margin:8px 0 0"><b>' + esc(i.coach) + '</b>' + (i.players ? ' · Kids: ' + esc(i.players) : '') + (i.parent_notified ? ' · Parent told' : ' · Parent not told') + '</p><p class="lesson-body">' + esc(i.description) + '</p>' + (i.action ? '<p class="lesson-body muted">Action: ' + esc(i.action) + '</p>' : '') + '</div>'; }).join('') || '<div class="card"><p class="muted">No incident reports.</p></div>';
    }
    return h;
  }
  function monthStart() { return today().slice(0, 8) + '01'; }
  function statsLoad() {
    S.st = S.st || { days: 30 }; S.st.loading = true; render();
    api('stats.get', { days: S.st.days }).then(function (r) { S.st.d = r; S.st.loading = false; if (S.tab === 'stats') render(); }).catch(fail);
  }
  function statsView() {
    var st = S.st || { days: 30 }, d = st.d;
    var h = '<div class="row sb"><div class="stack" style="gap:6px"><span class="eb">Website</span><h1>Site <span class="g">stats</span></h1></div></div>' +
      '<div class="chips" style="margin:14px 0">' + [[1, 'Today'], [7, '7 days'], [30, '30 days'], [90, '90 days'], [365, 'Year']].map(function (o) { return '<button class="chip' + (st.days === o[0] ? ' on' : '') + '" data-act="stdays" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
    if (!d) return h + '<div class="card"><p class="muted">Loading…</p></div>';
    var t = d.totals, f = d.funnel, n = function (x) { return Number(x || 0).toLocaleString(); }, pct = function (a, b) { return b ? Math.round(a / b * 1000) / 10 + '%' : '–'; };
    var money = function (c) { return '$' + Math.round((c || 0) / 100).toLocaleString(); };
    var tile = function (v, l) { return '<div class="card" style="margin:0;padding:14px"><strong style="font-size:24px">' + v + '</strong><div class="muted small">' + l + '</div></div>'; };
    var mins = Math.floor((t.avg_secs || 0) / 60), secs = Math.round((t.avg_secs || 0) % 60);
    h += '<div class="grid2" style="gap:10px;margin-bottom:14px">' + tile(n(t.visits), 'Visits') + tile(n(t.visitors), 'Unique visitors') + tile(n(t.pageviews), 'Page views') + tile(n(t.new_visitors), 'New visitors') +
      tile((t.pages_per_visit || 0).toFixed(1), 'Pages per visit') + tile(mins + 'm ' + secs + 's', 'Avg visit length') + tile(Math.round((t.bounce || 0) * 100) + '%', 'Left after 1 page') + tile(money(f.revenue_cents), 'Revenue from site') + '</div>';
    var max = Math.max.apply(null, d.daily.map(function (x) { return x.visits; }).concat([1]));
    if (d.daily.length > 1) h += '<div class="card"><h3>Visits per day</h3><div style="display:flex;align-items:flex-end;gap:2px;height:120px;margin-top:10px">' + d.daily.map(function (x) {
      return '<div title="' + esc(x.d) + ': ' + x.visits + ' visits" style="flex:1;min-width:2px;background:linear-gradient(180deg,#FFD36B,#C8901A);border-radius:3px 3px 0 0;height:' + Math.max(2, Math.round(x.visits / max * 100)) + '%"></div>'; }).join('') +
      '</div><div class="row sb muted small" style="margin-top:6px"><span>' + esc(d.daily[0].d) + '</span><span>' + esc(d.daily[d.daily.length - 1].d) + '</span></div></div>';
    h += '<div class="card"><h3>Sign-up funnel</h3>' + [['Visits', f.visits], ['Saw a register page', f.register_visits], ['Started checkout', f.checkouts], ['Paid', f.purchases]].map(function (r, i, a) {
      return '<div class="row sb" style="padding:7px 0;border-top:1px solid rgba(255,255,255,0.07)"><span>' + r[0] + '</span><span><b>' + n(r[1]) + '</b>' + (i ? ' <span class="muted small">' + pct(r[1], a[0][1]) + ' of visits</span>' : '') + '</span></div>'; }).join('') +
      '<div class="row sb" style="padding:7px 0;border-top:1px solid rgba(255,255,255,0.07)"><span>Free lesson requests</span><b>' + n(f.leads) + '</b></div><div class="row sb" style="padding:7px 0;border-top:1px solid rgba(255,255,255,0.07)"><span>Parent sign-ins</span><b>' + n(f.signins) + '</b></div></div>';
    var list = function (title, rows, key, val, fmt) {
      if (!rows || !rows.length) return '';
      var tot = rows.reduce(function (s2, r) { return s2 + (r[val] || 0); }, 0) || 1;
      return '<div class="card"><h3>' + title + '</h3>' + rows.map(function (r) {
        return '<div style="padding:6px 0"><div class="row sb"><span>' + esc(fmt ? fmt(r[key]) : r[key]) + '</span><b>' + n(r[val]) + '</b></div><div style="height:4px;border-radius:2px;background:rgba(255,255,255,0.06);margin-top:4px"><div style="height:100%;border-radius:2px;background:#FFC83D;width:' + Math.round(r[val] / tot * 100) + '%"></div></div></div>'; }).join('') + '</div>';
    };
    var DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    var hr = function (x) { x = +x; return (x % 12 || 12) + (x < 12 ? ' AM' : ' PM'); };
    h += list('Devices', d.devices, 'k', 'visits') + list('Where visitors come from', d.sources, 'k', 'visits') + list('Top pages', d.pages, 'k', 'pv') +
      list('Busiest days', d.weekdays, 'd', 'visits', function (x) { return DOW[x]; }) + list('Busiest hours (ET)', (d.hours || []).slice().sort(function (a, b) { return b.visits - a.visits; }).slice(0, 8), 'h', 'visits', hr) +
      list('Cities', d.cities, 'k', 'visits') + list('Phone & computer type', d.os, 'k', 'visits') + list('Browsers', d.browsers, 'k', 'visits') +
      list('Button taps', d.clicks, 'k', 'n') + list('Sales by type', (d.sales || []).map(function (r) { return { k: r.k + ' · ' + money(r.cents), n: r.n }; }), 'k', 'n') + list('Site searches', d.searches, 'k', 'n');
    h += '<p class="muted small" style="margin-top:10px">Tracking since ' + esc(String(d.since || 'today').slice(0, 10)) + '. Anonymous: no names or IP addresses are stored.</p>';
    return h;
  }
  function admLoad() {
    if (!admList().some(function (x) { return x[0] === S.adm; })) S.adm = admList()[0][0];
    var A = S.A, k = S.adm;
    var p = k === 'coaches' ? api('coach.list').then(function (r) { A.coaches = r.coaches; })
      : k === 'sections' ? Promise.all([api('section.list'), api('player.list')]).then(function (r) { A.sections = r[0].sections; A.players = r[1].players; })
      : k === 'players' ? api('player.list').then(function (r) { A.players = r.players; })
      : k === 'hrs' ? api('hours.report', { from: A.hfrom || monthStart(), to: A.hto || today() }).then(function (r) { A.hrows = r.rows; })
      : k === 'fb' ? api('feedback.list').then(function (r) { A.feedback = r.feedback; })
      : api('incident.list').then(function (r) { A.incidents = r.incidents; });
    p.then(render).catch(fail);
  }

  // ---------- events ----------
  function formData(f) {
    var o = {}; new FormData(f).forEach(function (v, k) { if (k === 'clubs') (o.clubs = o.clubs || []).push(v); else o[k] = v; });
    f.querySelectorAll('input[type=checkbox]').forEach(function (c) { if (c.name && c.name !== 'clubs') o[c.name] = c.checked; });
    return o;
  }
  function refreshSec(d) { S.secs[d.section.id] = d; render(); }

  document.addEventListener('submit', function (e) {
    var f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault();
    var o = formData(f), k = f.dataset.form, btn = f.querySelector('[type=submit]'); if (btn) btn.disabled = true;
    var done = function () { if (btn) btn.disabled = false; };
    var P;
    if (k === 'login') P = api('login', { email: o.email }).then(function () { loginView(o.email); });
    else if (k === 'join') P = api('join', o).then(function () { joinView('', o.email); });
    else if (k === 'addkid') P = api('player.add', Object.assign(o, { club: S.club })).then(function (r) { S.d.players.push(r.player); S.att[r.player.id] = true; attQ[r.player.id] = true; saveAtt(); toast(r.player.first + ' added'); loadClub(); });
    else if (k === 'hours') P = api('hours.add', o).then(function (d) { S.d = d; S.tr = null; toast('Added'); render(); });
    else if (k === 'sub') P = api('sub.add', o).then(function (d) { S.d = d; toast('Request posted'); render(); });
    else if (k === 'incident') P = api('incident.add', o).then(function () { toast('Report sent to Coach Kiani'); f.reset(); });
    else if (k === 'feedback') P = api('feedback.add', o).then(function () { toast('Sent anonymously. Thank you.'); f.reset(); });
    else if (k === 'lesson') P = api('lesson.add', o).then(function (d) { S.d = d; toast('Lesson saved'); render(); });
    else if (k === 'coach') P = api('coach.save', o).then(function (r) { S.A.coaches = r.coaches; S.A.editCoach = null; toast('Saved'); render(); });
    else if (k === 'player') P = api('player.save', o).then(function (r) { S.A.players = r.players; S.A.editPlayer = null; toast('Saved'); load(); });
    else if (k === 'section') { var es = S.A.editSec; o.player_ids = Object.keys(es.sel || {}).filter(function (x) { return es.sel[x]; }).map(Number);
      P = api('section.save', o).then(function (r) { S.A.sections = r.sections; S.A.editSec = null; toast('Section saved'); S.secs = {}; load(); }); }
    else if (k === 'hrs') { S.A.hfrom = o.from; S.A.hto = o.to; admLoad(); done(); return; }
    if (P) P.catch(fail).then(done); else done();
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.matches('[data-act-change="day"]')) { S.day = t.value || today(); S.att = {}; render(); loadClub(); }
    if (t.matches('[data-act-change="secfilter"]')) { S.A.secFilter = t.value; render(); }
  });
  function keepSec(e) { var f = e.target.closest && e.target.closest('form[data-form="section"]'); if (!f || !S.A.editSec || !e.target.name) return; var t = e.target; S.A.editSec[t.name] = t.type === 'checkbox' ? t.checked : t.value; }
  document.addEventListener('input', keepSec); document.addEventListener('change', keepSec);
  document.addEventListener('input', function (e) { if (e.target.matches('[data-act-input="pq"]')) { S.A.pq = e.target.value; var pos = e.target.selectionStart; render(); var i = app.querySelector('[data-act-input="pq"]'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } } });
  document.addEventListener('toggle', function (e) { var t = e.target; if (t.dataset && t.dataset.actToggle) S.open[t.dataset.actToggle] = t.open; }, true);

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el) return;
    var a = el.dataset.act, v = el.dataset.v;
    if (a === 'stdays') { S.st = S.st || {}; S.st.days = +v; S.st.d = null; statsLoad(); return; }
    if (a === 'tab') { S.tab = v; render(); window.scrollTo(0, 0); if (v === 'club') loadClub(); if (v === 'admin') admLoad(); if (v === 'stats') statsLoad(); return; }
    if (a === 'logout') { api('logout').finally(function () { S.me = null; loginView(); }); return; }
    if (a === 'relogin') { loginView(); return; }
    if (a === 'tsper') { tsInit(v); S.trEnd = null; render(); return; }
    if (a === 'trarch') { S.trEnd = v; S.tr = null; render(); return; }
    if (a === 'tstick') { S.ts.ticks[v] = !S.ts.ticks[v]; S.ts.dirty = true; render(); return; }
    if (a === 'tssubmit') { var tk = Object.keys(S.ts.ticks).filter(function (k) { return S.ts.ticks[k]; }).map(function (k) { var p = k.split('|'); return { day: p[0], club: p[1] }; });
      var keepEnd = S.ts.end; api('timesheet.save', { period_end: keepEnd, ticks: tk, submit: true }).then(function (d) { S.d = d; tsInit(keepEnd); S.tr = null; toast('Submitted. Thanks!'); render(); }).catch(fail); return; }
    if (a === 'club') { S.club = v; S.att = {}; render(); loadClub(); return; }
    if (a === 'movekid') { api('player.move', { id: +v, club: el.getAttribute('data-c') }).then(function (d) { S.d = d; render(); loadClub(); }).catch(fail); return; }
    if (a === 'att') { var cur = S.att[v]; var nx = cur === true ? false : cur === false ? null : true; if (nx === null) delete S.att[v]; else S.att[v] = nx; attQ[v] = nx; render(); clearTimeout(attT); attT = setTimeout(saveAtt, 500); return; }
    if (a === 'allhere') { clubPlayers().forEach(function (p) { S.att[p.id] = true; attQ[p.id] = true; }); render(); saveAtt(); return; }
    if (a === 'staffall') { S.open.staffAll = !S.open.staffAll; render(); return; }
    if (a === 'secview') { S.open['view' + el.dataset.s] = v; render(); return; }
    if (a === 'uscf') { el.disabled = true; el.textContent = 'Checking US Chess…'; api('uscf.refresh', { section_id: +el.dataset.s }).then(function (d2) { toast('Found ' + d2.found + ' of ' + d2.checked + ' on US Chess'); refreshSec(d2); }).catch(function (er) { fail(er); render(); }); return; }
    if (a === 'join') { api('section.join', { section_id: +el.dataset.s, player_id: +el.dataset.p }).then(refreshSec).catch(fail); return; }
    if (a === 'evp') { var key = 'ev' + el.dataset.s + '_' + el.dataset.p; S.open[key] = S.open[key] === false; render(); return; }
    if (a === 'pair') {
      var s = S.d.sections.filter(function (x) { return x.id === +el.dataset.s; })[0], d = S.secs[s.id];
      var mem = d.players.filter(function (p) { return !p.withdrawn; });
      var present = (s.kind === 'ladder' ? mem.filter(function (p) { return S.att[p.id] === true; }) : mem.filter(function (p) { return S.open['ev' + s.id + '_' + p.id] !== false; })).map(function (p) { return p.id; });
      el.disabled = true; el.textContent = 'Pairing…';
      saveAtt();
      api('round.pair', { section_id: s.id, present: present, day: S.day }).then(function (d2) { refreshSec(d2); toast('Round ' + d2.rounds[d2.rounds.length - 1].n + ' paired'); }).catch(function (er) { fail(er); render(); });
      return;
    }
    if (a === 'unpair') { if (!confirm('Undo round ' + el.dataset.n + ' pairings?')) return; api('round.unpair', { section_id: +el.dataset.s, n: +el.dataset.n }).then(refreshSec).catch(fail); return; }
    if (a === 'res') {
      var row = el.closest('.res'); var was = el.classList.contains('on');
      row.querySelectorAll('button').forEach(function (b) { b.classList.remove('on'); }); if (!was) el.classList.add('on');
      api('result.set', { game_id: +el.dataset.g, result: was ? null : v }).then(function (d3) { S.secs[d3.section.id] = d3; var last = d3.rounds[d3.rounds.length - 1]; if (last && last.status === 'done') { toast('Round ' + last.n + ' complete'); render(); } }).catch(function (er) { fail(er); loadClub(); });
      return;
    }
    if (a === 'abs') { api('absence.set', { section_id: +el.dataset.s, round: +el.dataset.r, player_id: +el.dataset.p, points: +v }).then(refreshSec).catch(fail); return; }
    if (a === 'delhours') { api('hours.delete', { id: +v }).then(function (d) { S.d = d; render(); }).catch(fail); return; }
    if (a === 'admdelhours') { if (!confirm('Delete this entry?')) return; api('hours.delete', { id: +v }).then(admLoad).catch(fail); return; }
    if (a === 'claim' || a === 'cancelsub' || a === 'approve') { api({ claim: 'sub.claim', cancelsub: 'sub.cancel', approve: 'sub.approve' }[a], { id: +v }).then(function (d) { S.d = d; render(); toast('Done'); }).catch(fail); return; }
    if (a === 'dellesson') { if (!confirm('Delete this lesson?')) return; api('lesson.delete', { id: +v }).then(function (d) { S.d = d; render(); }).catch(fail); return; }
    if (a === 'copyinv') { var inp = el.parentNode.querySelector('input'); (navigator.clipboard ? navigator.clipboard.writeText(inp.value) : Promise.reject()).then(function () { toast('Invite link copied'); }).catch(function () { inp.select(); document.execCommand('copy'); toast('Invite link copied'); }); return; }
    if (a === 'resetinv') { if (!confirm('Make a new invite link? The old one stops working.')) return; api('invite.get', { reset: true }).then(function (r) { S.A.invite = r.link; render(); toast('New invite link ready'); }).catch(fail); return; }
    if (a === 'adm') { S.adm = v; render(); admLoad(); return; }
    if (a === 'editcoach') { S.A.editCoach = (S.A.coaches || []).filter(function (c) { return c.id === +v; })[0]; render(); window.scrollTo(0, 0); return; }
    if (a === 'delcoach') { var dc = (S.A.coaches || []).filter(function (c) { return c.id === +v; })[0]; if (!confirm('Delete ' + (dc ? dc.name + ' (' + dc.email + ')' : 'this coach') + '? This can’t be undone.')) return; api('coach.delete', { id: +v }).then(function (r) { S.A.coaches = r.coaches; S.A.editCoach = null; toast('Deleted'); render(); }).catch(fail); return; }
    if (a === 'newcoach') { S.A.editCoach = null; render(); return; }
    if (a === 'editplayer') { S.A.editPlayer = (S.A.players || []).filter(function (p) { return p.id === +v; })[0]; render(); window.scrollTo(0, 0); return; }
    if (a === 'newplayer') { S.A.editPlayer = null; render(); return; }
    if (a === 'newsec') { S.A.editSec = { sel: {}, public: true, kind: 'ladder', session: 'Winter 2026' }; render(); return; }
    if (a === 'closesec') { S.A.editSec = null; render(); return; }
    if (a === 'editsec') {
      var sx = (S.A.sections || []).filter(function (x) { return x.id === +v; })[0];
      api('section.get', { id: +v }).then(function (d) { var sel = {}; d.players.forEach(function (p) { if (!p.withdrawn) sel[p.id] = true; }); S.A.editSec = Object.assign({}, sx, { sel: sel }); S.A.secFilter = sx.club || ''; render(); window.scrollTo(0, 0); }).catch(fail);
      return;
    }
    if (a === 'selp') { var es = S.A.editSec; es.sel[v] = !es.sel[v]; render(); return; }
    if (a === 'selall') { var es2 = S.A.editSec; (S.A.players || []).filter(function (p) { return p.active !== false && (!S.A.secFilter || p.club === S.A.secFilter); }).forEach(function (p) { es2.sel[p.id] = true; }); render(); return; }
    if (a === 'delsec') { if (!confirm('Delete this section?')) return; api('section.delete', { id: +v }).then(function (r) { S.A.sections = r.sections; S.A.editSec = null; render(); load(); }).catch(fail); return; }
    if (a === 'fbread') { api('feedback.read', { id: +v }).then(function (r) { S.A.feedback = r.feedback; render(); }).catch(fail); return; }
    if (a === 'csv') {
      var rows = [['Date', 'Coach', 'Club', 'Role', 'Hours', 'Note']].concat((S.A.hrows || []).map(function (r) { return [r.day, r.coach, r.club, r.role, r.hours, r.note]; }));
      var csv = rows.map(function (r) { return r.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
      var aEl = document.createElement('a'); aEl.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); aEl.download = 'byc-hours-' + (S.A.hfrom || monthStart()) + '-to-' + (S.A.hto || today()) + '.csv'; aEl.click();
      return;
    }
  });
  window.addEventListener('pagehide', saveAtt);

  // ---------- start ----------
  function fromLink() {
    var j = location.hash.match(/join=([\w-]+)/);
    if (j) { history.replaceState(null, '', location.pathname); joinView(j[1]); return true; }
    var m = location.hash.match(/t=([\w-]+)/);
    if (!m) return false;
    history.replaceState(null, '', location.pathname);
    app.innerHTML = '<p class="muted center pad">Signing you in…</p>';
    api('verify', { t: m[1] }).then(function () { return load(); }).catch(function (e) { loginView(); toast(e.message, true); });
    return true;
  }
  window.addEventListener('hashchange', fromLink);
  window.addEventListener('hashchange', function () { var c = location.hash.match(/club=([^&]+)/); if (!c) return; var v = decodeURIComponent(c[1]); history.replaceState(null, '', location.pathname); if (CLUB_ORDER.indexOf(v) >= 0 && S.d) { S.club = v; S.att = {}; S.tab = 'club'; shell(); loadClub(); } });
  (function () { var c = location.hash.match(/club=([^&]+)/); if (c) { try { var v = decodeURIComponent(c[1]); if (CLUB_ORDER.indexOf(v) >= 0) { S.club = v; try { sessionStorage.setItem('byc_club', v); } catch (e) {} } } catch (e) {} history.replaceState(null, '', location.pathname); }
    else { try { var sv = sessionStorage.getItem('byc_club'); if (sv && CLUB_ORDER.indexOf(sv) >= 0) S.club = sv; } catch (e) {} } })();
  if (!fromLink()) load().catch(function () { if (!S.me) loginView(); });
})();
