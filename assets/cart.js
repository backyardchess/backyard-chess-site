/* Backyard Chess Club — one cart for the whole site.
   Holds apparel (localStorage byc_cart), a Winter or Spring session registration and a camp registration (byc_reg).
   A floating cart button opens a drawer; one Stripe checkout covers everything.
   Prices shown here are for display; /api/checkout recomputes every price on the server. */
(function () {
  var KS = 'byc_cart', KR = 'byc_reg';
  function read(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function money(n) { n = Math.round(n * 100) / 100; return '$' + (n % 1 ? n.toFixed(2) : n.toLocaleString('en-US')); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // A completed Stripe payment lands on /thank-you?session_id=…: empty the cart.
  try {
    if (/^\/thank-you/.test(location.pathname) && /session_id=/.test(location.search)) { localStorage.removeItem(KS); localStorage.removeItem(KR); }
  } catch (e) {}

  // Winter 2026 registration is closed: take a leftover Winter registration out of the cart
  try { var old = read(KR, {}); if (old && old.session) { delete old.session; localStorage.setItem(KR, JSON.stringify(old)); } } catch (e) {}

  var state = { open: false, busy: false, err: '' };
  function shop() { var c = read(KS, []); return Array.isArray(c) ? c : []; }
  function reg() { var r = read(KR, {}); return r && typeof r === 'object' ? r : {}; }
  function count() {
    var n = shop().reduce(function (s, l) { return s + (l.qty || 0); }, 0);
    var r = reg();
    if (r.session) n += (r.session.kids || []).length;
    if (r.spring) n += (r.spring.kids || []).length;
    if (r.camp) n += (r.camp.kids || []).length;
    return n;
  }
  function total() {
    var t = shop().reduce(function (s, l) { return s + (l.price || 0) * (l.qty || 0); }, 0);
    var r = reg();
    if (r.session) t += r.session.total || 0;
    if (r.spring) t += r.spring.total || 0;
    if (r.camp) t += r.camp.total || 0;
    return t;
  }

  var css = '' +
    '.bc-fab[hidden],.bc-scrim[hidden],.bc-panel[hidden]{display:none!important}' +
    '.bc-fab{position:fixed;right:20px;bottom:20px;z-index:60;display:inline-flex;align-items:center;gap:10px;min-height:54px;padding:0 22px 0 18px;border-radius:999px;border:0;background:#FFC83D;color:#0A0806;font:800 16px "Plus Jakarta Sans",sans-serif;cursor:pointer;box-shadow:0 10px 40px -6px rgba(255,200,61,0.65),0 0 0 1px rgba(255,255,255,0.25) inset;transition:transform .3s cubic-bezier(.2,.8,.2,1),box-shadow .3s ease;animation:bcIn .45s cubic-bezier(.2,.8,.2,1)}' +
    '.bc-fab:hover{transform:translateY(-2px);box-shadow:0 14px 50px -6px rgba(255,200,61,0.85)}' +
    '.bc-fab .bc-n{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;padding:0 7px;border-radius:999px;background:#0A0806;color:#FFC83D;font-size:13px}' +
    '.bc-fab.bump{animation:bcBump .5s cubic-bezier(.2,.8,.2,1)}' +
    '@keyframes bcIn{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}' +
    '@keyframes bcBump{0%{transform:scale(1)}35%{transform:scale(1.12)}100%{transform:scale(1)}}' +
    '.bc-scrim{position:fixed;inset:0;z-index:70;background:rgba(4,3,6,0.62);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);opacity:0;transition:opacity .3s ease}' +
    '.bc-scrim.on{opacity:1}' +
    '.bc-panel{position:fixed;top:0;right:0;bottom:0;z-index:71;width:min(440px,100%);display:flex;flex-direction:column;background:linear-gradient(180deg,#14110D,#0A0907);border-left:1px solid rgba(255,200,61,0.28);box-shadow:-30px 0 80px -20px rgba(0,0,0,0.8);color:#FFF;font-family:"Plus Jakarta Sans",sans-serif;transform:translateX(100%);transition:transform .42s cubic-bezier(.2,.8,.2,1)}' +
    '.bc-panel.on{transform:none}' +
    '.bc-head{display:flex;align-items:center;justify-content:space-between;padding:22px 22px 14px;border-bottom:1px solid rgba(255,255,255,0.08)}' +
    '.bc-title{font:700 26px Urbanist,sans-serif;letter-spacing:-0.02em;margin:0}' +
    '.bc-x{width:42px;height:42px;border-radius:50%;border:1px solid rgba(255,200,61,0.45);background:transparent;color:#FFC83D;font-size:18px;cursor:pointer}' +
    '.bc-body{flex:1;overflow:auto;padding:16px 22px 10px;display:flex;flex-direction:column;gap:14px}' +
    '.bc-eb{font-size:11px;font-weight:700;letter-spacing:0.24em;text-transform:uppercase;color:#FFC83D;margin-top:4px}' +
    '.bc-card{border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.035);border-radius:16px;padding:14px 16px;display:flex;flex-direction:column;gap:8px}' +
    '.bc-row{display:flex;justify-content:space-between;gap:12px;font-size:14px;line-height:1.45}' +
    '.bc-row span:first-child{color:rgba(255,255,255,0.72)}' +
    '.bc-row b{white-space:nowrap}' +
    '.bc-top{display:flex;justify-content:space-between;align-items:baseline;gap:10px}' +
    '.bc-top strong{font-size:16px}' +
    '.bc-acts{display:flex;gap:14px;font-size:13px}' +
    '.bc-link{background:none;border:0;padding:0;color:#FFC83D;font:600 13px "Plus Jakarta Sans",sans-serif;cursor:pointer;text-decoration:none}' +
    '.bc-link.dim{color:rgba(255,255,255,0.55)}' +
    '.bc-item{display:flex;gap:12px;align-items:center}' +
    '.bc-item img{width:58px;height:58px;border-radius:12px;object-fit:cover;background:#000;flex:none}' +
    '.bc-item .bc-mid{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}' +
    '.bc-item .bc-mid strong{font-size:15px;line-height:1.3}' +
    '.bc-q{display:inline-flex;align-items:center;gap:8px;font-size:14px}' +
    '.bc-q button{width:28px;height:28px;border-radius:50%;border:1px solid rgba(255,255,255,0.22);background:rgba(255,255,255,0.04);color:#FFF;font-size:15px;cursor:pointer}' +
    '.bc-empty{padding:40px 0;text-align:center;color:rgba(255,255,255,0.6);font-size:15px;line-height:1.6}' +
    '.bc-empty a{color:#FFC83D;text-decoration:none;font-weight:700}' +
    '.bc-foot{padding:16px 22px calc(18px + env(safe-area-inset-bottom));border-top:1px solid rgba(255,255,255,0.08);display:flex;flex-direction:column;gap:10px;background:rgba(0,0,0,0.25)}' +
    '.bc-total{display:flex;justify-content:space-between;align-items:baseline}' +
    '.bc-total span{font-size:15px;color:rgba(255,255,255,0.75)}' +
    '.bc-total b{font:800 30px Urbanist,sans-serif;color:#FFC83D}' +
    '.bc-go{min-height:56px;border-radius:999px;border:0;background:#FFC83D;color:#0A0806;font:800 17px "Plus Jakarta Sans",sans-serif;cursor:pointer;box-shadow:0 0 30px rgba(255,200,61,0.45);transition:transform .25s ease,box-shadow .25s ease}' +
    '.bc-go:hover{transform:translateY(-1px);box-shadow:0 0 46px rgba(255,200,61,0.75)}' +
    '.bc-go[disabled]{opacity:.6;cursor:wait}' +
    '.bc-keep{min-height:46px;border-radius:999px;border:1px solid rgba(255,255,255,0.22);background:transparent;color:#FFF;font:600 15px "Plus Jakarta Sans",sans-serif;cursor:pointer}' +
    '.bc-err{font-size:14px;color:#FF8A8A}' +
    '.bc-note{font-size:12px;color:rgba(255,255,255,0.45);text-align:center}' +
    '.bc-shop{display:flex;flex-wrap:wrap;gap:8px}' +
    '.bc-shop a{font-size:13px;font-weight:700;color:#FFC83D;text-decoration:none;border:1px solid rgba(255,200,61,0.35);border-radius:999px;padding:7px 12px}' +
    '@media (max-width:760px){.bc-fab{right:14px;bottom:calc(14px + env(safe-area-inset-bottom));min-height:50px;padding:0 18px 0 14px;font-size:15px}.bc-panel{top:auto;width:100%;max-height:88vh;border-left:0;border-top:1px solid rgba(255,200,61,0.3);border-radius:24px 24px 0 0;transform:translateY(100%)}}' +
    '@media (prefers-reduced-motion:reduce){.bc-fab,.bc-panel,.bc-scrim{transition:none;animation:none}}';

  var fab, scrim, panel;
  function build() {
    if (fab) return;
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    fab = document.createElement('button');
    fab.className = 'bc-fab'; fab.type = 'button'; fab.setAttribute('aria-label', 'Open cart');
    fab.addEventListener('click', function () { api.open(); });
    document.body.appendChild(fab);
    scrim = document.createElement('div'); scrim.className = 'bc-scrim'; scrim.hidden = true;
    scrim.addEventListener('click', function () { api.close(); });
    panel = document.createElement('aside'); panel.className = 'bc-panel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-label', 'Your cart');
    panel.addEventListener('click', onClick);
    document.body.appendChild(scrim); document.body.appendChild(panel);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && state.open) api.close(); });
  }

  function regCard(kind, r) {
    var title = kind === 'session' ? 'Winter 2026 session' : kind === 'spring' ? 'Spring 2027 session' : 'Summer Camp 2027';
    var edit = kind === 'session' ? '/register/winter' : kind === 'spring' ? '/register/spring' : '/register/camp';
    var who = (r.kids || []).map(function (k) { return esc(k.student); }).join(', ');
    var rows = (r.lines || []).map(function (l) { return '<div class="bc-row"><span>' + esc(l.k) + '</span><b>' + esc(l.v) + '</b></div>'; }).join('');
    return '<div class="bc-card"><div class="bc-top"><strong>' + title + '</strong><b>' + money(r.total || 0) + '</b></div>' +
      (who ? '<div class="bc-row"><span>' + who + '</span></div>' : '') + rows +
      '<div class="bc-acts"><a class="bc-link" href="' + edit + '">Edit</a><button class="bc-link dim" data-rm="' + kind + '">Remove</button></div></div>';
  }

  function render() {
    build();
    var n = count(), t = total();
    var hide = /^\/thank-you/.test(location.pathname);
    fab.hidden = hide || n === 0 || state.open;
    fab.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 7h12l-1.2 11.2a2 2 0 0 1-2 1.8H9.2a2 2 0 0 1-2-1.8z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>Cart<span class="bc-n">' + n + '</span>' + (t ? money(t) : '');
    if (!state.open) return;
    var r = reg(), items = shop(), body = '';
    if (r.session || r.spring || r.camp) {
      body += '<span class="bc-eb">Registrations</span>';
      if (r.session) body += regCard('session', r.session);
      if (r.spring) body += regCard('spring', r.spring);
      if (r.camp) body += regCard('camp', r.camp);
    }
    if (items.length) {
      body += '<span class="bc-eb">Apparel</span><div class="bc-card">';
      items.forEach(function (l, i) {
        body += '<div class="bc-item">' + (l.img ? '<img src="' + esc(l.img) + '" alt="">' : '') +
          '<div class="bc-mid"><strong>' + esc(l.name || 'BYC apparel') + '</strong>' +
          '<span class="bc-q">' + (l.size && l.size !== 'One size' ? esc(l.size) + ' · ' : '') +
          '<button data-dec="' + i + '" aria-label="Fewer">−</button>' + (l.qty || 1) + '<button data-inc="' + i + '" aria-label="More">+</button></span></div>' +
          '<div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px"><b>' + (l.price ? money(l.price * l.qty) : '') + '</b><button class="bc-link dim" data-del="' + i + '">Remove</button></div></div>';
      });
      body += '<div class="bc-row"><span>Free pickup at your club.</span></div></div>';
    }
    var empty = !body;
    if (empty) body = '<div class="bc-empty">Your cart is empty.<br><a href="/register/spring">Register for Spring 2027 →</a></div>';
    var add = '';
    if (!empty) {
      var links = [];
      if (!r.spring && !r.session) links.push('<a href="/register/spring">+ Spring session</a>');
      if (!r.camp) links.push('<a href="/register/camp">+ Summer camp</a>');
      links.push('<a href="/shop">+ Apparel</a>');
      add = '<span class="bc-eb">Add more</span><div class="bc-shop">' + links.join('') + '</div>';
    }
    panel.innerHTML = '<div class="bc-head"><h2 class="bc-title">Your cart</h2><button class="bc-x" data-close="1" aria-label="Close cart">✕</button></div>' +
      '<div class="bc-body">' + body + add + '</div>' +
      (empty ? '' : '<div class="bc-foot"><div class="bc-total"><span>Total</span><b>' + money(t) + '</b></div>' +
        (state.err ? '<span class="bc-err">' + esc(state.err) + '</span>' : '') +
        '<button class="bc-go" data-go="1"' + (state.busy ? ' disabled' : '') + '>' + (state.busy ? 'Opening secure checkout…' : 'Checkout · ' + money(t)) + '</button>' +
        '<button class="bc-keep" data-close="1">Keep shopping</button>' +
        '<span class="bc-note">Secure checkout by Stripe. Registrations are non-refundable.</span></div>');
  }

  function onClick(e) {
    var b = e.target.closest('[data-close],[data-rm],[data-dec],[data-inc],[data-del],[data-go]');
    if (!b) return;
    if (b.hasAttribute('data-close')) return api.close();
    if (b.hasAttribute('data-go')) return api.checkout();
    var items = shop();
    if (b.hasAttribute('data-rm')) { var r = reg(); delete r[b.getAttribute('data-rm')]; write(KR, r); }
    if (b.hasAttribute('data-del')) { items.splice(+b.getAttribute('data-del'), 1); write(KS, items); }
    if (b.hasAttribute('data-dec')) { var i = +b.getAttribute('data-dec'); if (items[i].qty > 1) items[i].qty--; else items.splice(i, 1); write(KS, items); }
    if (b.hasAttribute('data-inc')) { var j = +b.getAttribute('data-inc'); var max = items[j].max == null ? 20 : Math.min(20, items[j].max); if (items[j].qty < max) items[j].qty++; write(KS, items); }
    state.err = ''; render(); notify();
  }

  function notify() { try { window.dispatchEvent(new CustomEvent('byc:cart')); } catch (e) {} }

  var api = {
    count: count, total: total,
    open: function () {
      build(); state.open = true; scrim.hidden = false; panel.hidden = false; render();
      requestAnimationFrame(function () { scrim.classList.add('on'); panel.classList.add('on'); });
      document.documentElement.style.overflow = 'hidden';
    },
    close: function () {
      if (!panel) return;
      state.open = false; scrim.classList.remove('on'); panel.classList.remove('on');
      document.documentElement.style.overflow = '';
      setTimeout(function () { if (!state.open) { scrim.hidden = true; panel.hidden = true; } }, 420);
      render();
    },
    setReg: function (kind, data) { var r = reg(); r[kind] = data; write(KR, r); render(); notify(); if (fab) { fab.classList.remove('bump'); void fab.offsetWidth; fab.classList.add('bump'); } },
    refresh: function () { render(); },
    checkout: function () {
      if (state.busy) return;
      var r = reg(), items = shop();
      if (!r.session && !r.spring && !r.camp && !items.length) return;
      state.busy = true; state.err = ''; render();
      fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'cart', items: items.map(function (l) { return { id: l.id, size: l.size, qty: l.qty }; }), session: r.session || null, spring: r.spring || null, camp: r.camp || null, back: location.pathname }) })
        .then(function (res) { return res.json().catch(function () { return {}; }).then(function (d) { return { ok: res.ok, d: d }; }); })
        .then(function (x) {
          if (x.ok && x.d.url) { location.href = x.d.url; return; }
          state.busy = false; state.err = x.d.error || 'Checkout is unavailable right now. Please try again.'; render();
        })
        .catch(function () { state.busy = false; state.err = 'Checkout is unavailable right now. Please try again.'; render(); });
    }
  };
  window.BYCCart = api;
  window.addEventListener('storage', function (e) { if (e.key === KS || e.key === KR) render(); });
  window.addEventListener('pageshow', function () { state.busy = false; render(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render); else render();
})();
