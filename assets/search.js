/* BYC site search: a popup opened from the header search button, "/" or Ctrl/Cmd+K.
   Index is /assets/search-index.json (built by export.py). */
(function () {
  var idx = null, loading = null, ov, input, list, sel = 0, items = [];
  var QUICK = [
    { t: 'Register for Winter 2026', u: '/register/winter', k: 'Page' },
    { t: 'Register for Spring 2027', u: '/register/spring', k: 'Page' },
    { t: 'Book a free lesson', u: '/free-lesson', k: 'Page' },
    { t: '2026–27 schedule', u: '/clubs#schedule', k: 'Section' },
    { t: 'Summer camp 2027', u: '/clubs#camp', k: 'Section' },
    { t: 'Parent FAQ', u: '/faq', k: 'Page' }
  ];
  var pop = null;
  function loadPop() {
    if (pop) return;
    pop = [];
    fetch('/api/popular').then(function (r) { return r.json(); }).then(function (j) {
      pop = (j && j.top) || [];
      if (ov && ov.classList.contains('on') && !input.value.trim()) render();
    }).catch(function () {});
  }
  function popular() {
    var seen = {}, outp = [];
    (pop || []).concat(QUICK).forEach(function (e) {
      if (outp.length >= 5 || seen[e.u]) return; seen[e.u] = 1;
      var k = e.k;
      if (!k && idx) { for (var i = 0; i < idx.length; i++) if (idx[i].u === e.u) { k = idx[i].k; break; } }
      outp.push({ t: e.t, u: e.u, k: k || 'Popular' });
    });
    return outp;
  }
  function log(d) {
    try {
      var body = JSON.stringify(d);
      if (navigator.sendBeacon) navigator.sendBeacon('/api/search-log', new Blob([body], { type: 'text/plain' }));
      else fetch('/api/search-log', { method: 'POST', body: body, keepalive: true });
    } catch (e) {}
  }
  var missT = null, lastMiss = '';
  function load() {
    if (idx) return Promise.resolve(idx);
    if (!loading) loading = fetch('/assets/search-index.json', { cache: 'force-cache' }).then(function (r) { return r.json(); })
      .then(function (d) { idx = d.map(function (e) { e._t = norm(e.t); e._x = norm((e.k || '') + ' ' + (e.w || '') + ' ' + (e.s || '')); return e; }); return idx; })
      .catch(function () { loading = null; return []; });
    return loading;
  }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '').replace(/[^a-z0-9$ ]+/g, ' '); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var SYN = { price: 'cost', prices: 'cost', pay: 'cost', fee: 'cost', fees: 'cost', money: 'cost', tuition: 'cost', where: 'address', location: 'address', when: 'time', hoodie: 'hoodies', shirt: 'tee', tshirt: 'tee', shirts: 'tee', sign: 'register', signup: 'register', enroll: 'register', trial: 'free', rating: 'uscf', ratings: 'uscf' };
  function search(q) {
    var words = norm(q).split(' ').filter(Boolean);
    if (!words.length || !idx) return [];
    var out = [];
    idx.forEach(function (e) {
      var score = 0, ok = true;
      words.forEach(function (w) {
        var w2 = SYN[w];
        var inT = e._t.indexOf(w) >= 0 || (w2 && e._t.indexOf(w2) >= 0);
        var inX = e._x.indexOf(w) >= 0 || (w2 && e._x.indexOf(w2) >= 0);
        if (!inT && !inX) { ok = false; return; }
        score += inT ? 10 : 3;
        if ((' ' + e._t).indexOf(' ' + w) >= 0) score += 4;
      });
      if (ok) out.push({ e: e, s: score + (e.p || 0) });
    });
    out.sort(function (a, b) { return b.s - a.s; });
    return out.slice(0, 8).map(function (o) { return o.e; });
  }
  function build() {
    var css = document.createElement('style');
    css.textContent =
      '.bycs-ov{position:fixed;inset:0;z-index:90;background:rgba(5,4,8,0.78);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:none;align-items:flex-start;justify-content:center;padding:max(64px,8vh) 16px 24px}' +
      '.bycs-ov.on{display:flex}' +
      '.bycs-box{width:100%;max-width:620px;border-radius:22px;border:1px solid rgba(255,200,61,0.4);background:#0D0B12;box-shadow:0 0 70px -18px rgba(255,200,61,0.5);overflow:hidden;font-family:"Plus Jakarta Sans",sans-serif;color:#fff;animation:bycsIn .25s cubic-bezier(.2,.8,.2,1)}' +
      '@keyframes bycsIn{from{opacity:0;transform:translateY(-10px) scale(.98)}to{opacity:1;transform:none}}' +
      '.bycs-top{display:flex;align-items:center;gap:12px;padding:0 14px 0 20px;border-bottom:1px solid rgba(255,255,255,0.1)}' +
      '.bycs-top svg{flex:0 0 auto;color:#FFC83D}' +
      '.bycs-in{flex:1;min-width:0;height:62px;background:none;border:0;outline:none;color:#fff;font:500 17px "Plus Jakarta Sans",sans-serif}' +
      '.bycs-in::placeholder{color:rgba(255,255,255,0.45)}.bycs-in::-webkit-search-cancel-button{-webkit-appearance:none;display:none}' +
      '.bycs-x{flex:0 0 auto;width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,0.2);background:none;color:rgba(255,255,255,0.75);font-size:16px;cursor:pointer}' +
      '.bycs-list{max-height:min(60vh,460px);overflow:auto;padding:8px;overscroll-behavior:contain}' +
      '.bycs-h{padding:10px 12px 6px;font-size:11px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#FFC83D}' +
      '.bycs-r{display:flex;align-items:center;gap:12px;padding:12px;border-radius:14px;color:#fff;text-decoration:none;border:1px solid transparent}' +
      '.bycs-r.sel{background:rgba(255,200,61,0.09);border-color:rgba(255,200,61,0.35)}' +
      '.bycs-r b{display:block;font-size:15.5px;font-weight:700;line-height:1.35}' +
      '.bycs-r span.s{display:block;font-size:13px;color:rgba(255,255,255,0.6);line-height:1.45;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.bycs-k{flex:0 0 auto;font-size:10.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;padding:4px 9px;border-radius:999px;border:1px solid rgba(255,255,255,0.2);color:rgba(255,255,255,0.7)}' +
      '.bycs-m{flex:1;min-width:0}' +
      '.bycs-none{padding:18px 14px 20px;font-size:15px;line-height:1.6;color:rgba(255,255,255,0.75)}' +
      '.bycs-none a{color:#FFC83D;font-weight:700;text-decoration:none}' +
      '@media (max-width:620px){.bycs-ov{padding:12px 10px}.bycs-in{font-size:16px}}';
    document.head.appendChild(css);
    ov = document.createElement('div');
    ov.className = 'bycs-ov';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-label', 'Search Backyard Chess Club');
    ov.innerHTML = '<div class="bycs-box"><div class="bycs-top"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20.5 20.5l-4.2-4.2"/></svg>' +
      '<input class="bycs-in" type="search" enterkeyhint="go" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Search clubs, schedule, prices, FAQ…" aria-label="Search the site">' +
      '<button type="button" class="bycs-x" aria-label="Close search">✕</button></div><div class="bycs-list" role="listbox"></div></div>';
    document.body.appendChild(ov);
    input = ov.querySelector('.bycs-in');
    list = ov.querySelector('.bycs-list');
    ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('.bycs-x')) close(); });
    input.addEventListener('input', render);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); if (items[sel]) pick(items[sel]); }
      else if (e.key === 'Escape') close();
    });
    list.addEventListener('mousemove', function (e) { var r = e.target.closest('.bycs-r'); if (r) { sel = +r.dataset.i; mark(); } });
    list.addEventListener('click', function (e) { var r = e.target.closest('.bycs-r'); if (r) { e.preventDefault(); pick(items[+r.dataset.i] || { u: r.getAttribute('href'), t: '' }); } });
  }
  function row(e, i) {
    return '<a class="bycs-r' + (i === sel ? ' sel' : '') + '" role="option" data-i="' + i + '" href="' + esc(e.u) + '"><span class="bycs-m"><b>' + esc(e.t) + '</b>' +
      (e.s ? '<span class="s">' + esc(e.s) + '</span>' : '') + '</span><span class="bycs-k">' + esc(e.k || '') + '</span></a>';
  }
  function render() {
    var q = input.value.trim();
    sel = 0;
    clearTimeout(missT);
    if (!q) { items = popular(); list.innerHTML = '<div class="bycs-h">Popular</div>' + items.map(row).join(''); return; }
    load().then(function () {
      if (input.value.trim() !== q) return;
      items = search(q);
      if (!items.length && q.length >= 3) missT = setTimeout(function () { var qq = input.value.trim(); if (qq === q && qq !== lastMiss) { lastMiss = qq; log({ q: qq, hit: false }); } }, 1800);
      list.innerHTML = items.length ? items.map(row).join('')
        : '<div class="bycs-none">No matches for “' + esc(q) + '”.<br>Call or text <a href="tel:4072234466">(407) 223-4466</a> or browse the <a href="/faq">Parent FAQ</a>.</div>';
    });
  }
  function mark() { [].forEach.call(list.querySelectorAll('.bycs-r'), function (r) { r.classList.toggle('sel', +r.dataset.i === sel); }); }
  function move(d) { if (!items.length) return; sel = (sel + d + items.length) % items.length; mark(); var r = list.querySelector('.bycs-r.sel'); if (r) r.scrollIntoView({ block: 'nearest' }); }
  function pick(e) { clearTimeout(missT); log({ q: input.value.trim(), t: e.t, u: e.u, hit: true }); go(e.u); }
  function go(u) {
    close();
    var a = document.createElement('a'); a.href = u;
    if (a.pathname.replace(/\/$/, '') === location.pathname.replace(/\/$/, '') && a.hash) {
      if (location.hash === a.hash) { var el = document.getElementById(a.hash.slice(1)); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); window.dispatchEvent(new HashChangeEvent('hashchange')); }
      else location.hash = a.hash;
    } else location.href = u;
  }
  var last = null;
  function open() {
    if (!ov) build();
    last = document.activeElement;
    ov.classList.add('on');
    document.documentElement.style.overflow = 'hidden';
    input.value = '';
    render();
    setTimeout(function () { input.focus(); }, 30);
    load().then(function () { if (!input.value.trim()) render(); });
    loadPop();
  }
  function close() {
    if (!ov || !ov.classList.contains('on')) return;
    ov.classList.remove('on');
    document.documentElement.style.overflow = '';
    if (last && last.focus) try { last.focus(); } catch (e) {}
  }
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-search]'); if (b) { e.preventDefault(); open(); } });
  document.addEventListener('keydown', function (e) {
    var t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); open(); }
    else if (e.key === '/' && !typing) { e.preventDefault(); open(); }
  });
  window.BYCSearch = { open: open, close: close };
})();
