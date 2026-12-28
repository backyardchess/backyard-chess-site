/* Mobile carousels: any column of 3+ stacked cards becomes a swipe row with arrows, dots and autoplay. */
(function () {
  'use strict';
  var MQ = window.matchMedia('(max-width: 760px)');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SKIP = '.rgrid, .rcol, .shop2, .sheet, .drawer, footer, header, form, .regwrap, .no-car, .intro';

  function cards(el) {
    var kids = Array.prototype.filter.call(el.children, function (c) {
      return c.nodeType === 1 && !c.__dyn && c.getBoundingClientRect().height > 0 && getComputedStyle(c).position !== 'absolute';
    });
    return kids;
  }

  function isStack(el) {
    if (el.closest(SKIP) || el.__car) return false;
    var cs = getComputedStyle(el);
    if (!(cs.display === 'grid' || cs.display === 'flex' || cs.display === 'block')) return false;
    var k = cards(el);
    if (k.length < 3) return false;
    var gc = k.filter(function (c) { return c.classList.contains('gc') || c.querySelector(':scope > .gc'); }).length;
    if (gc < k.length) return false;
    var x0 = Math.round(k[0].getBoundingClientRect().left);
    for (var i = 1; i < k.length; i++) { if (Math.abs(Math.round(k[i].getBoundingClientRect().left) - x0) > 2) return false; }
    var h = k[k.length - 1].getBoundingClientRect().bottom - k[0].getBoundingClientRect().top;
    return h > window.innerHeight * 0.7;
  }

  function build(el) {
    el.__car = true;
    el.classList.add('mcar');
    var ctl = document.createElement('div');
    ctl.__dyn = true;
    ctl.className = 'mcar-ctl';
    ctl.innerHTML = '<button class="mcar-btn" aria-label="Previous">‹</button><span class="mcar-dots"></span><button class="mcar-btn" aria-label="Next">›</button>';
    el.parentNode.insertBefore(ctl, el.nextSibling);
    el.__ctl = ctl;
    var dots = ctl.querySelector('.mcar-dots');
    var prev = ctl.children[0], next = ctl.children[2];
    var idx = 0, timer = null, idleUntil = 0, visible = false;

    function items() { return cards(el); }
    function renderDots() {
      var n = items().length;
      if (dots.children.length !== n) {
        dots.innerHTML = '';
        for (var i = 0; i < n; i++) { var d = document.createElement('i'); d.setAttribute('data-i', i); dots.appendChild(d); }
      }
      Array.prototype.forEach.call(dots.children, function (d, i) { d.className = i === idx ? 'on' : ''; });
    }
    function go(i, user) {
      var k = items(); if (!k.length) return;
      idx = (i + k.length) % k.length;
      var t = k[idx];
      el.scrollTo({ left: t.offsetLeft - el.offsetLeft - (el.clientWidth - t.offsetWidth) / 2, behavior: 'smooth' });
      renderDots();
      if (user) idleUntil = Date.now() + 7000;
    }
    function nearest() {
      var k = items(), mid = el.scrollLeft + el.clientWidth / 2, best = 0, bd = 1e9;
      k.forEach(function (c, i) { var cm = c.offsetLeft - el.offsetLeft + c.offsetWidth / 2; var d = Math.abs(cm - mid); if (d < bd) { bd = d; best = i; } });
      return best;
    }
    prev.addEventListener('click', function () { go(idx - 1, true); });
    next.addEventListener('click', function () { go(idx + 1, true); });
    dots.addEventListener('click', function (e) { var i = e.target.getAttribute('data-i'); if (i !== null) go(+i, true); });
    var st;
    el.addEventListener('scroll', function () { clearTimeout(st); st = setTimeout(function () { idx = nearest(); renderDots(); }, 80); }, { passive: true });
    ['touchstart', 'pointerdown', 'wheel'].forEach(function (ev) { el.addEventListener(ev, function () { idleUntil = Date.now() + 7000; }, { passive: true }); });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }, { threshold: 0.4 }).observe(el);
    if (!reduce) timer = setInterval(function () { if (visible && Date.now() > idleUntil && el.__car && !document.hidden) go(idx + 1, false); }, 3000);
    el.__stop = function () { clearInterval(timer); };
    renderDots();
  }

  function teardown(el) {
    el.__car = false; el.classList.remove('mcar');
    if (el.__stop) el.__stop();
    if (el.__ctl && el.__ctl.parentNode) el.__ctl.parentNode.removeChild(el.__ctl);
  }

  function scan() {
    var root = document.getElementById('dc-root'); if (!root) return;
    var on = Array.prototype.slice.call(root.querySelectorAll('.mcar'));
    if (!MQ.matches) { on.forEach(teardown); return; }
    // keep class on existing carousels (re-render may strip it)
    root.querySelectorAll('*').forEach(function (el) {
      if (el.__car) { el.classList.add('mcar'); if (el.__ctl && !el.__ctl.isConnected) el.parentNode.insertBefore(el.__ctl, el.nextSibling); return; }
    });
    root.querySelectorAll('div, ul, ol, section').forEach(function (el) { if (isStack(el)) build(el); });
  }

  var t = null;
  function soon() { if (t) return; t = setTimeout(function () { t = null; scan(); }, 250); }
  window.addEventListener('dc:render', soon);
  window.addEventListener('load', soon);
  window.addEventListener('resize', soon);
  if (MQ.addEventListener) MQ.addEventListener('change', soon);
  setTimeout(scan, 600);
})();

/* On arrival at an action page, glide so the whole form is in view. */
(function () {
  if (location.hash && !/^#(june|july|club=)/.test(location.hash)) return;
  var done = false;
  function go() {
    if (done || window.scrollY > 40) return;
    var el = document.querySelector('[data-focus]');
    var top0 = document.querySelector('.top');
    var hdr0 = top0 && getComputedStyle(top0).position === 'sticky' ? top0.getBoundingClientRect().height : 0;
    if (!el) {
      if (location.pathname === '/' || location.pathname === '/index.html') return;
      var eb = document.querySelector('#dc-root .site > section .eb, #dc-root .site section .eb');
      if (!eb) return;
      done = true;
      var y0 = Math.max(0, Math.min(140, window.scrollY + eb.getBoundingClientRect().top - hdr0 - 28));
      if (y0 > 8) window.scrollTo({ top: y0, behavior: 'instant' });
      return;
    }
    done = true;
    var top = document.querySelector('.top');
    var hdr = top && getComputedStyle(top).position === 'sticky' ? top.getBoundingClientRect().height : 0;
    // Free lesson: show the "Book a free lesson" heading first, then glide softly down so "Parent name" sits at the top
    var pn = /^\/free-lesson/.test(location.pathname) && document.querySelector('input[name=parent]');
    if (pn) {
      var lab = pn.closest('label') || pn;
      var eb1 = document.querySelector('#dc-root .site section .eb');
      var yA = eb1 ? Math.max(0, Math.min(140, window.scrollY + eb1.getBoundingClientRect().top - hdr - 28)) : 0;
      if (yA > 8) window.scrollTo({ top: yA, behavior: 'instant' });
      var stop = false;
      ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (e) { window.addEventListener(e, function () { stop = true; }, { passive: true, once: true }); });
      setTimeout(function () {
        if (stop) return;
        var from = window.scrollY, to = Math.max(0, window.scrollY + lab.getBoundingClientRect().top - hdr - 20), t0 = null, dur = 1500;
        if (to - from < 8) return;
        var ss = function (x) { return x * x * x * (x * (x * 6 - 15) + 10); }; // smootherstep: slow start, soft stop
        (function step(ts) { if (stop) return; if (t0 === null) t0 = ts; var k = Math.min(1, (ts - t0) / dur);
          window.scrollTo({ top: from + (to - from) * ss(k), behavior: 'instant' }); if (k < 1) { requestAnimationFrame(step); return; }
          var off = lab.getBoundingClientRect().top - hdr - 20; if (Math.abs(off) > 4) window.scrollBy({ top: off, behavior: 'smooth' }); })(performance.now());
      }, 700);
      return;
    }
    var r = el.getBoundingClientRect(), vh = window.innerHeight;
    var y;
    if (r.height + hdr + 32 <= vh) y = window.scrollY + r.bottom - vh + 24;
    else y = window.scrollY + r.top - hdr - 16;
    y = Math.max(0, Math.min(y, window.scrollY + r.top - hdr - 16));
    if (y > 8) window.scrollTo({ top: y, behavior: 'instant' });
  }
  try { history.scrollRestoration = 'manual'; } catch (e) {}
  window.addEventListener('dc:render', function () { requestAnimationFrame(go); });
  window.addEventListener('load', go);
  setTimeout(go, 200);
})();

/* Hero badge: flash the zenith glow, then go to the 5-star reviews. */
document.addEventListener('click', function (e) {
  var a = e.target.closest && e.target.closest('a.wow');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  a.classList.add('zen');
  var go = a.getAttribute('href');
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  setTimeout(function () { location.href = go; }, reduce ? 0 : 450);
});

/* Whole-card click: any card (.gc / .glow) with one destination link is clickable anywhere in its empty space. */
(function () {
  function target(card) {
    if (!card || card.tagName === 'A' || card.closest('a')) return null;
    if (card.querySelector('input,select,textarea,.mspanel')) return null;
    var links = [].slice.call(card.querySelectorAll('a[href]')).filter(function (a) {
      if (a.parentElement && a.parentElement.closest('.gc, .glow') !== card) return false;
      var h = a.getAttribute('href') || '';
      return h && h !== '#' && !/^(tel|mailto|sms):/i.test(h);
    });
    if (!links.length) return null;
    var first = links[0].href;
    for (var i = 1; i < links.length; i++) if (links[i].href !== first) return null;
    return links[0];
  }
  function mark() {
    [].forEach.call(document.querySelectorAll('.gc, .glow'), function (c) {
      var t = target(c);
      c.classList.toggle('cardlink', !!t);
    });
  }
  var st = document.createElement('style');
  st.textContent = '.cardlink{cursor:pointer}.cardlink:hover .arrow,.cardlink:hover a.btn{filter:brightness(1.12)}.cardlink:hover .arrow{color:#FFE08A}';
  document.head.appendChild(st);
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button) return;
    if (e.target.closest('a,button,input,select,textarea,label,summary,[onclick],[role="button"]')) return;
    var card = e.target.closest('.gc, .glow');
    var a = target(card);
    if (!a) return;
    if (window.getSelection && String(window.getSelection()).length > 2) return;
    a.click();
  });
  var t; function soon() { clearTimeout(t); t = setTimeout(mark, 120); }
  window.addEventListener('dc:render', soon); window.addEventListener('load', soon);
  try { new MutationObserver(soon).observe(document.getElementById('dc-root') || document.body, { childList: true, subtree: true }); } catch (e) {}
  setTimeout(mark, 400);
})();

/* Instant tabs: preload pages before they're tapped so the next page (and its crow intro) opens immediately. */
(function () {
  var done = {};
  function pf(href) {
    try {
      var u = new URL(href, location.href);
      if (u.origin !== location.origin || /^\/(api|assets)\//.test(u.pathname) || /\.[a-z0-9]+$/i.test(u.pathname)) return;
      var k = u.pathname.replace(/\/+$/, '') || '/';
      if (k === (location.pathname.replace(/\/+$/, '') || '/') || done[k]) return;
      done[k] = 1;
      fetch(k, { credentials: 'same-origin', priority: 'low' }).catch(function () { done[k] = 0; });
    } catch (e) {}
  }
  function near(e) { var a = e.target && e.target.closest && e.target.closest('a[href]'); if (a) pf(a.href); }
  document.addEventListener('touchstart', near, { passive: true, capture: true });
  document.addEventListener('mouseover', near, { passive: true, capture: true });
  document.addEventListener('focusin', near, true);
  function warm() {
    var c = navigator.connection; if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return;
    var seen = {}, list = [];
    [].forEach.call(document.querySelectorAll('header a[href], footer a[href]'), function (a) { var h = a.getAttribute('href') || ''; if (h.charAt(0) === '/' && !seen[h.split('#')[0]]) { seen[h.split('#')[0]] = 1; list.push(a.href); } });
    var i = 0; (function next() { if (i >= list.length) return; pf(list[i++]); setTimeout(next, 250); })();
  }
  var ric = window.requestIdleCallback || function (f) { return setTimeout(f, 1200); };
  if (document.readyState === 'complete') ric(warm); else window.addEventListener('load', function () { ric(warm); });
})();

/* Site stats: anonymous page views, visits and key clicks -> /api/track (stored in the site's own database). */
(function () {
  if (/^\/coach/.test(location.pathname)) return;
  var rid = function () { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); };
  var vid = '', sid = '';
  try { vid = localStorage.getItem('byc_vid') || ''; if (!vid) { vid = rid(); localStorage.setItem('byc_vid', vid); } } catch (e) { vid = rid(); }
  try { var s = JSON.parse(localStorage.getItem('byc_sid') || 'null'); if (!s || Date.now() - s.t > 30 * 60 * 1000) s = { id: rid() }; s.t = Date.now(); localStorage.setItem('byc_sid', JSON.stringify(s)); sid = s.id; } catch (e) { sid = rid(); }
  window.BYCStat = { vid: vid, sid: sid };
  var touch = (navigator.maxTouchPoints || 0) > 1;
  function send(o) {
    o.vid = vid; o.sid = sid; o.touch = touch;
    var body = JSON.stringify(o);
    try { if (navigator.sendBeacon && navigator.sendBeacon('/api/track', new Blob([body], { type: 'text/plain' }))) return; } catch (e) {}
    try { fetch('/api/track', { method: 'POST', body: body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }); } catch (e) {}
  }
  var sp = new URLSearchParams(location.search), ref = '';
  try { if (document.referrer) { var r = new URL(document.referrer); if (r.host !== location.host) ref = r.host.replace(/^www\./, ''); } } catch (e) {}
  send({ type: 'pv', path: location.pathname.replace(/\/+$/, '') || '/', ref: ref, utm_source: sp.get('utm_source') || '', utm_medium: sp.get('utm_medium') || '', utm_campaign: sp.get('utm_campaign') || '' });
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest && e.target.closest('a[href],button'); if (!el) return;
    var href = el.getAttribute('href') || '', txt = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60), label = '';
    if (/^\/register/.test(href)) label = 'Register · ' + href;
    else if (/writereview/.test(href)) label = 'Google review';
    else if (/^tel:/.test(href)) label = 'Call';
    else if (/^mailto:/.test(href)) label = 'Email';
    else if (/^\/free-lesson/.test(href)) label = 'Free lesson';
    else if (/groupme\.com/.test(href)) label = 'GroupMe';
    else if (/instagram\.com|facebook\.com|tiktok\.com|youtube\.com/.test(href)) label = 'Social · ' + href.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
    else if (/lichess\.org/.test(href)) label = 'Lichess link';
    else if (el.tagName === 'BUTTON' && /^(Share my card|Download|Add to cart|Look me up)/i.test(txt)) label = txt.replace(/\s*→$/, '');
    if (label) send({ type: 'click', path: location.pathname, label: label });
  }, true);
  var of = window.fetch;
  if (of) window.fetch = function (u, o) {
    try { if (typeof u === 'string' && /^\/api\/(checkout|account|free-lesson)/.test(u) && o && typeof o.body === 'string' && o.body.charAt(0) === '{') { var b = JSON.parse(o.body); b.vid = vid; b.sid = sid; o = Object.assign({}, o, { body: JSON.stringify(b) }); } } catch (e) {}
    return of.apply(this, arguments.length > 1 ? [u, o] : arguments);
  };
})();

// Self-update: if the site was redeployed since this page loaded, reload it fresh (once per new build)
(function () {
  try {
    var u = new URL(location.href);
    if (u.searchParams.has('_b')) { u.searchParams.delete('_b'); history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash); }
    var m = document.querySelector('meta[name="byc-build"]'); if (!m || !window.fetch) return;
    var cur = m.getAttribute('content'), busy = false;
    var chk = function () {
      if (busy) return; busy = true;
      fetch('/assets/build.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
        busy = false;
        if (!j || !j.id || j.id === cur) return;
        var k = 'byc_build_' + j.id; try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch (e) {}
        var n = new URL(location.href); n.searchParams.set('_b', j.id); location.replace(n.toString());
      }).catch(function () { busy = false; });
    };
    chk();
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') chk(); });
    window.addEventListener('pageshow', function (e) { if (e.persisted) chk(); });
  } catch (e) {}
})();

/* Arriving on a #section link (e.g. /clubs#schedule): keep the section in place while the page
   finishes loading, since images and cards above it change the layout after the first jump. */
(function () {
  var id = (location.hash || '').slice(1);
  if (!/^[a-z][\w-]*$/i.test(id)) return;
  var stop = false, t0 = Date.now();
  ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (e) { window.addEventListener(e, function () { stop = true; }, { passive: true, once: true }); });
  function fix() {
    if (stop || Date.now() - t0 > 4000) return;
    var el = document.getElementById(id); if (!el) return;
    var top = document.querySelector('.top');
    var hdr = top && getComputedStyle(top).position === 'sticky' ? top.getBoundingClientRect().height : 0;
    var y = el.getBoundingClientRect().top + window.scrollY - hdr - 12;
    if (Math.abs(window.scrollY - y) > 4) window.scrollTo({ top: y, behavior: 'instant' });
  }
  [0, 150, 400, 800, 1400, 2200, 3200].forEach(function (ms) { setTimeout(fix, ms); });
  window.addEventListener('load', fix);
  window.addEventListener('dc:render', fix);
})();

// Lunch menu "i": keep the popup inside the screen, and close it on a tap anywhere else
(function () {
  document.addEventListener('toggle', function (e) {
    var d = e.target;
    if (!d.classList || !d.classList.contains('lunchi') || !d.open) return;
    var lp = d.querySelector('.lp'); if (!lp) return;
    lp.style.left = '-10px';
    var r = lp.getBoundingClientRect(), pad = 16, over = r.right - (document.documentElement.clientWidth - pad);
    if (over > 0) lp.style.left = (-10 - over) + 'px';
  }, true);
  document.addEventListener('click', function (e) {
    document.querySelectorAll('details.lunchi[open]').forEach(function (d) { if (!d.contains(e.target)) d.open = false; });
  });
})();
