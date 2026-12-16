/* Backyard Chess parent accounts: email + 6-digit code sign-in.
   Sets window.BYCFamily (null when signed out) and fires a "byc-family" event the registration pages use to fill in
   children, sizes and the waiver on file. Shows nothing until accounts are switched on (database + email connected). */
(function () {
  if (window.__bycAcct) return; window.__bycAcct = 1;
  var path = location.pathname;
  var showChip = /^\/(register|shop)/.test(path);
  var api = function (body) {
    return fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { d._status = r.status; return d; }); });
  };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var set = function (d) { window.BYCFamily = d || null; try { window.dispatchEvent(new CustomEvent('byc-family', { detail: window.BYCFamily })); } catch (e) {} render(); };

  // record a finished checkout on the thank-you page (works signed in or not)
  try { var sid = new URLSearchParams(location.search).get('session_id'); if (sid && /^\/thank-you/.test(path)) api({ action: 'confirm', session_id: sid }).then(showClubs); } catch (e) {}

  // thank-you page: show where the club meets, with a one-tap "Copy address"
  function showClubs(d) {
    if (!d || !d.clubs || !d.clubs.length) return;
    var tries = 0;
    (function place() {
      var host = [].filter.call(document.querySelectorAll('.glow'), function (g) { return /One small favor/.test(g.textContent); })[0];
      if (!host) { if (tries++ < 40) setTimeout(place, 150); return; }
      if (host.querySelector('.bloc')) return;
      var st = document.createElement('style');
      st.textContent = '.bloc{width:100%;max-width:560px;margin-top:10px;display:flex;flex-direction:column;gap:10px}' +
        '.bloc-r{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 16px;border-radius:16px;border:1px solid rgba(255,200,61,0.35);background:rgba(255,200,61,0.06);text-align:left}' +
        '.bloc-r small{display:block;font:700 11px "Plus Jakarta Sans",sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#FFC83D;margin-bottom:4px}' +
        '.bloc-r b{display:block;font:600 15px "Plus Jakarta Sans",sans-serif;color:#fff}' +
        '.bloc-r em{display:block;font-style:normal;font-size:12px;color:rgba(255,255,255,0.55);margin-top:3px}' +
        '.bloc-c{flex:0 0 auto;min-height:40px;padding:0 16px;border-radius:999px;border:1px solid rgba(255,200,61,0.6);background:transparent;color:#FFC83D;font:700 13px "Plus Jakarta Sans",sans-serif;cursor:pointer;white-space:nowrap}' +
        '.bloc-c.ok{background:#FFC83D;color:#0A0806}' +
        '.bloc-r b{white-space:nowrap;font-size:clamp(12.5px,3.6vw,15px)}@media (max-width:520px){.bloc-r{flex-direction:column;align-items:center;text-align:center}}';
      document.head.appendChild(st);
      var box = document.createElement('div'); box.className = 'bloc';
      box.innerHTML = d.clubs.map(function (c) {
        return '<div class="bloc-r"><div><small>Club location' + (d.clubs.length > 1 ? ' · ' + esc(c.name) : '') + '</small><b>' + esc(c.address) + '</b>' + (c.note ? '<em>' + esc(c.note) + '</em>' : '') + '</div>' +
          '<button type="button" class="bloc-c" data-addr="' + esc(c.address) + '">Copy address</button></div>';
      }).join('');
      box.addEventListener('click', function (e) {
        var b = e.target.closest('.bloc-c'); if (!b) return;
        var t = b.getAttribute('data-addr'), done = function () { b.textContent = 'Copied ✓'; b.classList.add('ok'); setTimeout(function () { b.textContent = 'Copy address'; b.classList.remove('ok'); }, 2200); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { fallback(t); done(); }); else { fallback(t); done(); }
      });
      host.appendChild(box);
    })();
  }
  function fallback(t) { var a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch (e) {} a.remove(); }

  var css = document.createElement('style');
  css.textContent = '' +
    '.bacct-chip{white-space:nowrap;position:fixed;left:20px;bottom:20px;z-index:60;display:inline-flex;align-items:center;gap:8px;min-height:50px;padding:0 20px;border-radius:999px;border:1px solid rgba(255,200,61,0.55);background:rgba(12,10,16,0.92);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#fff;font:700 15px "Plus Jakarta Sans",sans-serif;cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,0.45),0 0 24px -8px rgba(255,200,61,0.6)}' +
    '.bacct-chip b{color:#FFC83D;font-weight:700}' +
    '.bacct-chip.zen{border:1px solid transparent;background:linear-gradient(#120E18,#120E18) padding-box,linear-gradient(120deg,#B46BFF,#FF6EC7) border-box;animation:bacctGlow 2.2s ease-in-out infinite alternate}' +
    '.bacct-chip.zen b{background:linear-gradient(90deg,#D9A8FF,#FF6EC7);-webkit-background-clip:text;background-clip:text;color:transparent}' +
    '@keyframes bacctGlow{from{box-shadow:0 10px 30px rgba(0,0,0,0.45),0 0 14px -4px rgba(180,107,255,0.7)}to{box-shadow:0 10px 30px rgba(0,0,0,0.45),0 0 28px 2px rgba(255,110,199,0.75)}}' +
    '@media (prefers-reduced-motion:reduce){.bacct-chip.zen{animation:none}}' +
    '.bacct-ov{position:fixed;inset:0;z-index:95;background:rgba(5,4,8,0.8);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:flex-start;justify-content:center;padding:20px;overflow:auto}' +
    '.bacct-box{width:100%;max-width:440px;margin:auto;border-radius:24px;border:1px solid rgba(255,200,61,0.35);background:linear-gradient(170deg,#17131c,#0b0910);padding:28px;color:#fff;font-family:"Plus Jakarta Sans",sans-serif;display:flex;flex-direction:column;gap:14px;box-shadow:0 0 60px -10px rgba(255,200,61,0.35)}' +
    '.bacct-box h3{margin:0;font:800 26px Urbanist,sans-serif;letter-spacing:-0.02em}' +
    '.bacct-box p{margin:0;color:rgba(255,255,255,0.72);font-size:15px;line-height:1.5}' +
    '.bacct-in{min-height:52px;padding:0 18px;border-radius:14px;border:1px solid rgba(255,200,61,0.35);background:rgba(255,255,255,0.04);color:#fff;font:500 17px "Plus Jakarta Sans",sans-serif;outline:none;width:100%;box-sizing:border-box}' +
    '.bacct-in.code{letter-spacing:0.4em;text-align:center;font-weight:800;font-size:24px}' +
    '.bacct-go{min-height:52px;border:0;border-radius:999px;background:#FFC83D;color:#0A0806;font:700 16px "Plus Jakarta Sans",sans-serif;cursor:pointer;box-shadow:0 0 26px rgba(255,200,61,0.45)}' +
    '.bacct-go[disabled]{opacity:0.6}' +
    '.bacct-lnk{background:none;border:0;color:#FFC83D;font:600 14px "Plus Jakarta Sans",sans-serif;cursor:pointer;padding:6px 0;text-align:left}' +
    '.bacct-err{color:#FF8A8A;font-size:14px}' +
    '.bacct-x{align-self:flex-end;margin:-10px -10px 0 0;width:40px;height:40px;border-radius:50%;border:1px solid rgba(255,200,61,0.45);background:transparent;color:#FFC83D;font-size:18px;cursor:pointer}' +
    '.bacct-row{display:flex;flex-direction:column;gap:2px;padding:12px 14px;border-radius:14px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);font-size:14px}' +
    '.bacct-row strong{font-size:15px}' +
    '.bacct-kid{display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:16px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.03)}' +
    '.bacct-kid .hd{display:flex;justify-content:space-between;align-items:center;font:800 12px Urbanist,sans-serif;letter-spacing:0.18em;color:#FFC83D}' +
    '.bacct-2{display:grid;grid-template-columns:1fr 1fr;gap:10px}' +
    '.bacct-sel{min-height:48px;padding:0 10px;text-overflow:ellipsis;border-radius:12px;border:1px solid rgba(255,255,255,0.18);background:#14111a;color:#fff;font:500 15px "Plus Jakarta Sans",sans-serif;width:100%;box-sizing:border-box}' +
    '.bacct-f{min-height:48px;padding:0 14px;border-radius:12px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.04);color:#fff;font:500 15px "Plus Jakarta Sans",sans-serif;width:100%;box-sizing:border-box;outline:none}' +
    '.bacct-lab{display:flex;flex-direction:column;gap:6px;font-size:13px;color:rgba(255,255,255,0.7)}' +
    '.bacct-add{min-height:48px;border-radius:14px;border:1px dashed rgba(255,200,61,0.55);background:transparent;color:#FFC83D;font:700 15px "Plus Jakarta Sans",sans-serif;cursor:pointer}' +
    '.bacct-box.wide{max-width:560px}' +
    '@media (max-width:620px){.bacct-chip{left:12px;bottom:12px;min-height:46px;padding:0 16px;font-size:14px}}';
  document.head.appendChild(css);

  var chip = null, ov = null, enabled = false, signedIn = false;
  function render() {
    if (!showChip || !enabled) { if (chip) chip.remove(); chip = null; return; }
    if (!chip) { chip = document.createElement('button'); chip.type = 'button'; chip.className = 'bacct-chip'; chip.onclick = open; document.body.appendChild(chip); }
    var f = window.BYCFamily;
    chip.className = 'bacct-chip' + (f ? ' zen' : '');
    chip.innerHTML = f ? '<b>✓</b> Signed in' + (f.family && f.family.name ? ' · ' + esc(f.family.name.split(' ')[0]) : '') : 'Returning family? <b>Sign in</b>';
  }
  function close() { if (ov) ov.remove(); ov = null; }
  function modal(html) { close(); ov = document.createElement('div'); ov.className = 'bacct-ov'; ov.innerHTML = '<div class="bacct-box" role="dialog" aria-modal="true">' + '<button class="bacct-x" aria-label="Close">✕</button>' + html + '</div>'; ov.onclick = function (e) { if (e.target === ov) close(); }; ov.querySelector('.bacct-x').onclick = close; document.body.appendChild(ov); return ov.querySelector('.bacct-box'); }
  function open() { if (window.BYCFamily) return account(); emailStep(''); }
  window.BYCAccount = { open: open, enabled: function () { return enabled; } };

  function emailStep(pre, err) {
    var b = modal('<h3>Sign in with your email</h3><p>Your children, sizes and signed waiver are saved for next time.</p>' +
      '<input class="bacct-in" type="email" autocomplete="email" inputmode="email" placeholder="you@email.com" value="' + esc(pre) + '">' +
      (err ? '<span class="bacct-err">' + esc(err) + '</span>' : '') + '<button class="bacct-go">Email me a code</button>' +
      '<p style="font-size:13px">New here? Use the email you want receipts sent to.</p>');
    var inp = b.querySelector('input'), go = b.querySelector('.bacct-go');
    setTimeout(function () { inp.focus(); }, 50);
    var send = function () { var em = inp.value.trim(); if (!em) return; go.disabled = true; go.textContent = 'Sending…';
      api({ action: 'login', email: em }).then(function (d) { if (d.ok) codeStep(em); else emailStep(em, d.error || 'Something went wrong. Try again.'); }).catch(function () { emailStep(em, 'Something went wrong. Try again.'); }); };
    go.onclick = send; inp.onkeydown = function (e) { if (e.key === 'Enter') send(); };
  }
  function codeStep(em, err) {
    var b = modal('<h3>Check your email</h3><p>We sent a 6-digit code to <strong style="color:#fff">' + esc(em) + '</strong>.</p>' +
      '<input class="bacct-in code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••">' +
      (err ? '<span class="bacct-err">' + esc(err) + '</span>' : '') + '<button class="bacct-go">Sign in</button><button class="bacct-lnk">Use a different email</button>');
    var inp = b.querySelector('input'), go = b.querySelector('.bacct-go');
    setTimeout(function () { inp.focus(); }, 50);
    var verify = function () { var c = inp.value.replace(/\D/g, ''); if (c.length !== 6) return; go.disabled = true; go.textContent = 'Signing in…';
      api({ action: 'verify', email: em, code: c }).then(function (d) { if (d.family) { set(d); if (!(d.kids || []).length || !d.family.name) setupStep(d, true); else close(); } else codeStep(em, d.error || 'That code did not work.'); }).catch(function () { codeStep(em, 'Something went wrong. Try again.'); }); };
    go.onclick = verify; inp.oninput = function () { if (inp.value.replace(/\D/g, '').length === 6) verify(); }; inp.onkeydown = function (e) { if (e.key === 'Enter') verify(); };
    b.querySelector('.bacct-lnk').onclick = function () { emailStep(em); };
  }

  var GRADES = ['K', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
  var CLUBS = ['Winter Park · Monday', 'Audubon Park · Tuesday', 'Baldwin Park · Thursday', 'Windermere · Thursday', 'Dr. Phillips · Sunday'];
  var SIZES = ['Youth Small', 'Youth Medium', 'Youth Large', 'Youth XLarge', 'Adult Small', 'Adult Medium', 'Adult Large', 'Adult XLarge'];
  var short = function (o) { return String(o).replace('Youth ', 'Youth ').replace('Adult ', 'Adult ').replace(/XLarge$/, 'XL').replace(/Large$/, 'L').replace(/Medium$/, 'M').replace(/Small$/, 'S').replace(' · Monday', ' · Mon').replace(' · Tuesday', ' · Tue').replace(' · Thursday', ' · Thu').replace(' · Sunday', ' · Sun').replace('Winter Park', 'Winter Pk').replace('Audubon Park', 'Audubon').replace('Baldwin Park', 'Baldwin').replace('Dr. Phillips', 'Dr. Phillips'); };
  var opts = function (list, cur, blank) { return '<option value="">' + blank + '</option>' + list.map(function (o) { return '<option value="' + esc(o) + '"' + (o === cur ? ' selected' : '') + '>' + esc(short(o)) + '</option>'; }).join(''); };
  function setupStep(d, first, err) {
    var fam = (d && d.family) || {};
    var kids = ((d && d.kids) || []).map(function (k) { var nm = String(k.student || '').split(' '); return { first: nm.shift() || '', last: nm.join(' '), grade: k.grade || '', club: k.club || '', tee: k.tee || '', hoodie: k.hoodie || '' }; });
    if (!kids.length) kids.push({ first: '', last: '', grade: '', club: '', tee: '', hoodie: '' });
    var draw = function (msg) {
      var b = modal('<h3>' + (first ? 'Set up your family' : 'Edit your family') + '</h3><p>' + (first ? 'Add each child once.<br>Registration and the shop fill in from here.' : 'Changes save to your account.') + '</p>' +
        '<label class="bacct-lab">Parent name<input class="bacct-f" data-k="name" autocomplete="name" placeholder="Your full name" value="' + esc(fam.name || '') + '"></label>' +
        '<label class="bacct-lab">Phone<input class="bacct-f" data-k="phone" type="tel" autocomplete="tel" placeholder="(407) 555-0123" value="' + esc(fam.phone || '') + '"></label>' +
        '<span style="display:block;font-size:11px;line-height:1.45;color:rgba(255,255,255,0.5);margin:-4px 0 2px">By sharing your phone number, you agree to get calls and texts from Backyard Chess Club about classes and events.<br>Reply STOP anytime to opt out.</span>' +
        kids.map(function (k, i) { return '<div class="bacct-kid" data-i="' + i + '"><div class="hd"><span>CHILD ' + (i + 1) + '</span>' + (kids.length > 1 ? '<button class="bacct-lnk" data-rm="' + i + '" style="padding:0;letter-spacing:0">Remove</button>' : '') + '</div>' +
          '<div class="bacct-2"><input class="bacct-f" data-f="first" placeholder="First name" autocapitalize="words" value="' + esc(k.first) + '"><input class="bacct-f" data-f="last" placeholder="Last name" autocapitalize="words" value="' + esc(k.last) + '"></div>' +
          '<div class="bacct-2"><select class="bacct-sel" data-f="grade">' + opts(GRADES, k.grade, 'Grade') + '</select><select class="bacct-sel" data-f="club">' + opts(CLUBS, k.club, 'Club day') + '</select></div>' +
          '<span style="font-size:12px;color:rgba(255,255,255,0.55);margin-bottom:-4px">Shirt sizes</span><div class="bacct-2"><select class="bacct-sel" data-f="tee">' + opts(SIZES, k.tee, 'Tee') + '</select><select class="bacct-sel" data-f="hoodie">' + opts(SIZES, k.hoodie, 'Hoodie') + '</select></div></div>'; }).join('') +
        '<button class="bacct-add">+ Add another child</button>' + (msg ? '<span class="bacct-err">' + esc(msg) + '</span>' : '') +
        '<button class="bacct-go bacct-save">Save my family</button>' + (first ? '<button class="bacct-lnk bacct-skip">Skip for now</button>' : ''));
      b.classList.add('wide');
      var read = function () { b.querySelectorAll('.bacct-kid').forEach(function (el) { var k = kids[+el.getAttribute('data-i')]; el.querySelectorAll('[data-f]').forEach(function (x) { k[x.getAttribute('data-f')] = x.value.trim(); }); }); fam = { name: b.querySelector('[data-k=name]').value.trim(), phone: b.querySelector('[data-k=phone]').value.trim(), email: fam.email }; };
      b.querySelector('.bacct-add').onclick = function () { read(); if (kids.length < 8) { var last = kids[kids.length - 1] || {}; kids.push({ first: '', last: last.last || '', grade: '', club: last.club || '', tee: '', hoodie: '' }); } draw(); setTimeout(function () { var f = ov && ov.querySelectorAll('[data-f=first]'); if (f && f.length) f[f.length - 1].focus(); }, 30); };
      b.querySelectorAll('[data-rm]').forEach(function (x) { x.onclick = function () { read(); kids.splice(+x.getAttribute('data-rm'), 1); draw(); }; });
      var sk = b.querySelector('.bacct-skip'); if (sk) sk.onclick = close;
      var sv = b.querySelector('.bacct-save');
      sv.onclick = function () { read();
        var cap = function (v) { return v.replace(/\s+/g, ' ').replace(/(^|[\s\-'’])(\p{Ll})/gu, function (m, a, c) { return a + c.toUpperCase(); }); };
        var list = kids.filter(function (k) { return k.first || k.last; }).map(function (k) { return { student: cap((k.first + ' ' + k.last).trim()), grade: k.grade, club: k.club, tee: k.tee, hoodie: k.hoodie }; });
        if (!fam.name) return draw('Please add your name.');
        if (String(fam.phone || '').replace(/\D/g, '').length < 10) return draw('Please add a phone number so coaches can reach you.');
        if (!list.length) return draw('Please add at least one child.');
        if (list.some(function (k) { return k.student.split(' ').length < 2; })) return draw('Please add a first and last name for each child.');
        sv.disabled = true; sv.textContent = 'Saving…';
        api({ action: 'save', name: cap(fam.name), phone: fam.phone, kids: list }).then(function (r) { if (r.family) { close(); set(r); } else draw(r.error || 'Something went wrong. Try again.'); }).catch(function () { draw('Something went wrong. Try again.'); });
      };
    };
    draw(err);
  }
  function account() {
    var f = window.BYCFamily || {}; var fam = f.family || {};
    var kids = (f.kids || []).map(function (k) { return '<div class="bacct-row"><strong>' + esc(k.student) + '</strong><span style="color:rgba(255,255,255,0.65)">' + esc([k.grade, k.club].filter(Boolean).join(' · ')) + '</span></div>'; }).join('');
    var orders = (f.orders || []).map(function (o) { return '<div class="bacct-row"><strong>' + esc(o.paid) + ' · $' + (o.amount_cents / 100).toFixed(2).replace('.00', '') + '</strong><span style="color:rgba(255,255,255,0.65)">' + esc(String(o.summary || o.kind).split(' ; ').map(function (s) { return s.split(' | ')[0]; }).join(', ')) + '</span></div>'; }).join('');
    var sz = f.sizes || {}; var sizes = Object.keys(sz).map(function (k) { return k.charAt(0).toUpperCase() + k.slice(1) + ': ' + sz[k]; }).join(' · ');
    var w = (f.waivers || []).length;
    var b = modal('<h3>' + esc(fam.name || 'Your account') + '</h3><p>' + esc(fam.email || '') + '</p>' +
      (kids ? '<span style="font:800 12px Urbanist;letter-spacing:0.2em;color:#FFC83D">CHILDREN</span>' + kids : '') +
      (w ? '<p>✓ Waiver on file for ' + w + (w === 1 ? ' child' : ' children') + '</p>' : '') +
      (sizes ? '<p>Saved sizes · ' + esc(sizes) + '</p>' : '') +
      '<span style="font:800 12px Urbanist;letter-spacing:0.2em;color:#FFC83D">ORDERS</span>' + (orders || '<p>No orders yet.</p>') +
      '<button class="bacct-go bacct-edit">Edit family</button><button class="bacct-lnk">Sign out</button>');
    b.querySelector('.bacct-edit').onclick = function () { setupStep(f, false); };
    b.querySelector('.bacct-lnk').onclick = function () { api({ action: 'logout' }).then(function () { close(); set(null); }); };
  }

  api({ action: 'status' }).then(function (s) {
    enabled = !!(s && s.enabled);
    if (!enabled) { window.BYCFamily = null; return; }
    return api({ action: 'me' }).then(function (d) { set(d && d.family ? d : null); });
  }).catch(function () {});
})();

// Keyboard access: Escape closes the open pop-up, and a "Skip to content" link appears for keyboard users.
(function () {
  if (typeof document === 'undefined') return;
  var shown = function (el) { return el && el.offsetParent !== null || (el && getComputedStyle(el).position === 'fixed' && getComputedStyle(el).display !== 'none'); };
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var list = Array.prototype.slice.call(document.querySelectorAll('.ovl, .kzov, [aria-modal="true"] [aria-label="Close"], [style*="position:fixed;inset:0"][onclick]'));
    for (var i = list.length - 1; i >= 0; i--) { if (shown(list[i])) { list[i].click(); e.preventDefault(); return; } }
  });
  var add = function () {
    if (document.getElementById('bycskip')) return;
    var st = document.createElement('style');
    st.textContent = '#bycskip{position:fixed;left:12px;top:-60px;z-index:9999;padding:10px 16px;border-radius:12px;background:#FFC83D;color:#0A0806;font:800 15px "Plus Jakarta Sans",sans-serif;text-decoration:none;transition:top .15s}#bycskip:focus{top:12px}';
    document.head.appendChild(st);
    var a = document.createElement('a'); a.id = 'bycskip'; a.href = '#main'; a.textContent = 'Skip to content';
    a.addEventListener('click', function (e) {
      e.preventDefault();
      var h = document.querySelector('header'); var t = h && h.nextElementSibling;
      while (t && (t.tagName === 'STYLE' || t.tagName === 'SCRIPT')) t = t.nextElementSibling;
      t = t || document.querySelector('main, section');
      if (t) { t.setAttribute('tabindex', '-1'); t.focus(); t.scrollIntoView(); }
    });
    document.body.insertBefore(a, document.body.firstChild);
  };
  if (document.body) add(); else document.addEventListener('DOMContentLoaded', add);
})();

// Results: tap a result to see its photo large. The photo flies out of its card, a gold light sweeps across it,
// and the result's details rise in underneath. Arrows or swipe move between results; Esc, ✕ or a tap outside closes.
(function () {
  if (typeof document === 'undefined') return;
  var onResults = function () { return /^\/results\/?$/.test(location.pathname) || /GResults/.test(location.pathname); };
  var css = '#rlb{font-family:"Plus Jakarta Sans",system-ui,sans-serif;position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:84px 24px 24px;box-sizing:border-box}' +
    '#rlb .rlb-bg{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 40%,rgba(255,200,61,0.16),rgba(5,4,8,0.92) 60%);backdrop-filter:blur(14px) saturate(1.2);-webkit-backdrop-filter:blur(14px) saturate(1.2);opacity:0;transition:opacity .45s ease}' +
    '#rlb.on .rlb-bg{opacity:1}' +
    '#rlb .rlb-fr{position:relative;border-radius:22px;overflow:hidden;box-shadow:0 30px 90px -20px rgba(0,0,0,0.9),0 0 0 1.5px rgba(255,200,61,0.55),0 0 60px -10px rgba(255,200,61,0.55);will-change:transform}' +
    '#rlb .rlb-fr img{display:block;max-width:min(92vw,900px);max-height:68vh;width:auto;height:auto}' +
    '#rlb .rlb-fr::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 35%,rgba(255,236,170,0.55) 48%,rgba(255,255,255,0.75) 50%,rgba(255,236,170,0.55) 52%,transparent 65%);transform:translateX(-120%);pointer-events:none}' +
    '#rlb.shine .rlb-fr::after{animation:rlbShine 1.1s cubic-bezier(.2,.7,.2,1) .05s}' +
    '@keyframes rlbShine{to{transform:translateX(120%)}}' +
    '#rlb .rlb-cap{position:relative;text-align:center;color:#fff;opacity:0;transform:translateY(14px);transition:opacity .45s ease .25s,transform .55s cubic-bezier(.2,.8,.2,1) .25s;max-width:92vw}' +
    '#rlb.on .rlb-cap{opacity:1;transform:none}' +
    '#rlb .rlb-cap .pill{margin-bottom:8px}#rlb .rlb-cap strong{display:block;font:800 clamp(22px,3vw,32px) Urbanist,sans-serif}#rlb .rlb-cap span.ev{display:block;color:rgba(255,255,255,0.72);font-size:15px;margin-top:4px}' +
    '#rlb .rlb-cap span.yr{display:block;font-size:12px;font-weight:700;letter-spacing:0.18em;color:#FFC83D;margin-top:6px}' +
    '#rlb button{position:absolute;z-index:2;width:48px;height:48px;border-radius:50%;border:1px solid rgba(255,200,61,0.5);background:rgba(10,8,6,0.6);color:#FFC83D;font-size:20px;cursor:pointer;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);opacity:0;transition:opacity .35s ease .2s,background .2s}' +
    '#rlb.on button{opacity:1}#rlb button:hover{background:rgba(255,200,61,0.18)}' +
    '#rlb .rlb-x{top:18px;right:18px}#rlb .rlb-p{left:18px;top:50%;margin-top:-24px}#rlb .rlb-n{right:18px;top:50%;margin-top:-24px}' +
    '@media (max-width:640px){#rlb .rlb-p,#rlb .rlb-n{top:auto;bottom:22px;margin:0}#rlb .rlb-p{left:calc(50% - 60px)}#rlb .rlb-n{right:calc(50% - 60px)}#rlb .rlb-fr img{max-height:62vh}}' +
    '@media (prefers-reduced-motion:reduce){#rlb .rlb-fr{transition:none!important}#rlb.shine .rlb-fr::after{animation:none}}' +
    'figure.gc.ani .pic img{cursor:zoom-in}' +
    '#rlb .rlb-fx{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:1}#rlb .rlb-fx.top{z-index:3}#rlb .rlb-fr,#rlb .rlb-cap{z-index:2}' +
    '#rlb .rlb-crow{position:absolute;z-index:3;pointer-events:none;left:0;top:0;width:var(--w);will-change:transform;animation:rlbFly var(--d) cubic-bezier(.45,.05,.4,1) forwards}' +
    '#rlb .rlb-crow svg{display:block;width:100%;height:auto;fill:#FFC83D;stroke:#FFE9A8;stroke-width:.5;overflow:visible}' +
    '#rlb .rlb-crow .wg{transform-box:view-box;transform-origin:30px 15px;animation:rlbFlap .22s ease-in-out infinite alternate}' +
    '@keyframes rlbFlap{from{transform:scaleY(1)}to{transform:scaleY(-.35)}}' +
    '@keyframes rlbFly{0%{transform:translate(var(--x0),var(--y0)) scale(.6);opacity:0}12%{opacity:1}85%{opacity:1}100%{transform:translate(var(--x1),var(--y1)) scale(1.05);opacity:0}}' +
    '#rlb .rlb-fe{position:absolute;left:50%;top:45%;will-change:transform,opacity;width:var(--s);height:calc(var(--s)*2.6);opacity:0;animation:rlbFe var(--t) cubic-bezier(.2,.7,.3,1) var(--dl) forwards}' +
    '#rlb .rlb-fe svg{width:100%;height:100%;display:block}' +
    '@keyframes rlbFe{0%{opacity:0;transform:translate(-50%,-50%) rotate(var(--r0)) scale(.4)}15%{opacity:1}100%{opacity:0;transform:translate(calc(-50% + var(--fx)),calc(-50% + var(--fy))) rotate(var(--r1)) scale(1)}}' +
    '#rlb .rlb-w{position:absolute;z-index:3;left:0;top:0;pointer-events:none;transition:transform 1.5s cubic-bezier(.3,.7,.25,1),opacity .6s ease;will-change:transform}' +
    '#rlb .rlb-w .bob{animation:rlbBob var(--b) ease-in-out infinite alternate}' +
    '#rlb .rlb-w svg{display:block;width:100%;height:auto;overflow:visible}' +
    '#rlb .rlb-w .wf,#rlb .rlb-w .wn{transform-box:view-box;transform-origin:110px 62px;animation:rlbWing var(--fp,.24s) ease-in-out infinite alternate;transition:transform .35s ease}' +
    '#rlb .rlb-w .wf{animation-delay:-.03s}' +
    '@keyframes rlbWing{from{transform:scaleY(1)}to{transform:scaleY(-.6)}}' +
    '#rlb .rlb-w .lg{opacity:0;transition:opacity .25s ease .15s}' +
    '#rlb .rlb-w .bd,#rlb .rlb-w .hd{transform-box:view-box;transition:transform .4s ease}#rlb .rlb-w .bd{transform-origin:120px 72px}#rlb .rlb-w .hd{transform-origin:146px 60px}' +
    '#rlb .rlb-w .wfold{opacity:0;transition:opacity .2s ease}#rlb .rlb-w.landed .wfold{opacity:1}#rlb .rlb-w.landed .wf,#rlb .rlb-w.landed .wn{opacity:0;animation:none}' +
    '#rlb .rlb-w.landed .lg{opacity:1}#rlb .rlb-w.landed .bd{transform:rotate(-12deg)}' +
    '#rlb .rlb-w.landed .hd{animation:rlbLook 3.6s ease-in-out .6s infinite}' +
    '@keyframes rlbBob{0%{transform:translate(0,0)}50%{transform:translate(var(--dx),calc(var(--dy) * -1))}100%{transform:translate(calc(var(--dx) * -1),var(--dy))}}' +
    '@keyframes rlbLook{0%,55%,100%{transform:rotate(0)}65%{transform:rotate(-12deg)}78%{transform:rotate(10deg) translateY(1px)}90%{transform:rotate(0)}}' +
    '#rlb .rlb-fr img{transition:transform .45s cubic-bezier(.2,.8,.2,1);cursor:zoom-in}#rlb .rlb-fr.zoom img{cursor:zoom-out}' +
    '#rlb .rlb-hint{position:absolute;z-index:3;left:50%;bottom:10px;transform:translateX(-50%);font-size:12px;color:rgba(255,255,255,0.55);opacity:0;transition:opacity .5s ease 1.2s;pointer-events:none;white-space:nowrap}#rlb.on .rlb-hint{opacity:1}' +
    '@media (prefers-reduced-motion:reduce){#rlb .rlb-fx{display:none}#rlb .rlb-w,#rlb .rlb-w *{animation:none!important;transition:none!important}}';
  var st = null, box = null, idx = -1, list = [], src = null;
  function figs() { return Array.prototype.slice.call(document.querySelectorAll('figure.gc.ani')).filter(function (f) { return f.offsetParent !== null && f.querySelector('.pic img'); }); }
  function info(f) { var c = f.querySelector('figcaption'); var sp = c ? c.querySelectorAll('span') : [];
    return { img: f.querySelector('.pic img').currentSrc || f.querySelector('.pic img').src, alt: f.querySelector('.pic img').alt || '', place: sp[0] ? sp[0].textContent : '', who: c && c.querySelector('strong') ? c.querySelector('strong').textContent : '', ev: sp[1] ? sp[1].textContent : '', yr: sp[2] ? sp[2].textContent : '' }; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fill(d) {
    box.querySelector('.rlb-fr').innerHTML = '<img src="' + esc(d.img) + '" alt="' + esc(d.alt) + '">';
    box.querySelector('.rlb-cap').innerHTML = (d.place ? '<span class="pill">' + esc(d.place) + '</span>' : '') + '<strong>' + esc(d.who) + '</strong><span class="ev">' + esc(d.ev) + '</span><span class="yr">' + esc(d.yr) + '</span>';
  }
  function flyFrom(fromImg) {
    var fr = box.querySelector('.rlb-fr'), im = fr.querySelector('img');
    var go = function () {
      var a = fromImg.getBoundingClientRect(), b = fr.getBoundingClientRect();
      if (!b.width) return;
      var sx = a.width / b.width, sy = a.height / b.height, dx = (a.left + a.width / 2) - (b.left + b.width / 2), dy = (a.top + a.height / 2) - (b.top + b.height / 2);
      fr.style.transition = 'none'; fr.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + sx + ',' + sy + ')';
      fr.getBoundingClientRect();
      fr.style.transition = 'transform .62s cubic-bezier(.16,1,.3,1)'; fr.style.transform = 'none';
      box.classList.remove('shine'); setTimeout(function () { if (box) box.classList.add('shine'); }, 380);
    };
    if (im.complete) go(); else im.onload = go;
  }
  var CROW = '<svg viewBox="0 0 60 30" aria-hidden="true"><path class="wg" d="M30 15 C24 5 13 3 1 7 C11 9 20 13 27 18Z"/><path class="wg" d="M30 15 C35 6 44 4 55 6 C46 9 39 13 33 18Z"/><ellipse cx="31" cy="17" rx="8" ry="3.4"/><circle cx="38.5" cy="15.6" r="2.6"/><path d="M40.5 15 L46 16.2 L40.5 17.4Z"/><path d="M24 16.2 L16 13.5 L17.5 20Z"/></svg>';
  function feather(c) { return '<svg viewBox="0 0 20 52" aria-hidden="true"><path d="M10 51 C10 40 10 20 10 2" stroke="' + c + '" stroke-width="1.2" fill="none" opacity=".9"/><path d="M10 4 C3 10 1 22 3 34 C5 40 8 44 10 46 C12 44 15 40 17 34 C19 22 17 10 10 4Z" fill="' + c + '" opacity=".85"/><path d="M10 12 L4 18 M10 20 L3 27 M10 28 L4 35 M10 14 L16 20 M10 22 L17 29 M10 30 L16 36" stroke="rgba(0,0,0,.35)" stroke-width=".8"/></svg>'; }
  // a few crows sweep across and feathers burst out from behind the photo
  function flourish() {
    if (!box || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    var fx = document.createElement('div'); fx.className = 'rlb-fx'; var vw = innerWidth, vh = innerHeight, h = '';
    [].forEach(function (c, i) {
      var ltr = i % 2 === 0, y = vh * c[1];
      h += '<div class="rlb-crow" style="--w:' + c[2] + 'px;--d:' + c[3] + 's;animation-delay:' + c[0] + 's;opacity:0;--x0:' + (ltr ? -120 : vw + 60) + 'px;--y0:' + (y + 60) + 'px;--x1:' + (ltr ? vw + 80 : -140) + 'px;--y1:' + (y - 50) + 'px">' +
        (ltr ? CROW : CROW.replace('<svg ', '<svg style="transform:scaleX(-1)" ')) + '</div>';
    });
    var cols = ['#FFC83D', '#FFE08A', '#FFFFFF', '#FFD36B', '#F6CFA2', '#FFE9A8'];
    for (var i = 0; i < 14; i++) {
      var ang = (i / 14) * Math.PI * 2 + Math.random() * 0.4, dist = Math.min(vw, vh) * (0.32 + Math.random() * 0.25);
      h += '<div class="rlb-fe" style="--s:' + (10 + Math.random() * 10).toFixed(0) + 'px;--t:' + (1.6 + Math.random() * 1.2).toFixed(2) + 's;--dl:' + (0.15 + Math.random() * 0.25).toFixed(2) + 's;--fx:' + (Math.cos(ang) * dist).toFixed(0) + 'px;--fy:' + (Math.sin(ang) * dist * 0.8 + 60 + Math.random() * 80).toFixed(0) + 'px;--r0:' + (Math.random() * 360).toFixed(0) + 'deg;--r1:' + (Math.random() * 720 - 360).toFixed(0) + 'deg">' + feather(cols[i % cols.length]) + '</div>';
    }
    var cut = h.indexOf('<div class="rlb-fe"'), tmp = document.createElement('div'); tmp.innerHTML = h.slice(0, cut);
    var crows = Array.prototype.slice.call(tmp.children); crows.forEach(function (c) { box.appendChild(c); });
    fx.innerHTML = h.slice(cut); box.insertBefore(fx, box.querySelector('.rlb-fr'));
    setTimeout(function () { fx.remove(); crows.forEach(function (c) { c.remove(); }); }, 3600);
  }
  var BIRD = '<svg viewBox="40 0 155 100" aria-hidden="true" style="overflow:visible"><g class="wf"><g transform="translate(10 -3)"><path d="M130 60 C120 36 100 16 72 4 L77 14 L63 9 L70 19 L54 16 L63 26 L49 26 L60 34 L48 38 L64 43 C80 52 92 60 98 66Z" fill="#C9962A" stroke="#C9962A" stroke-width="3" stroke-linejoin="round"/><path d="M130 60 C120 36 100 16 72 4 L77 14 L63 9 L70 19 L54 16 L63 26 L49 26 L60 34 L48 38 L64 43 C80 52 92 60 98 66Z" fill="#17120C"/></g></g><g class="lg" fill="none" stroke="#FFC83D" stroke-width="3.4" stroke-linecap="round"><path d="M116 78 L113 90 L107 92 M113 90 L119 92"/><path d="M131 78 L132 90 L126 92 M132 90 L138 91"/></g><g class="bd"><g fill="#FFC83D" stroke="#FFC83D" stroke-width="3.4" stroke-linejoin="round"><path d="M102 64 L56 56 L70 65 L42 67 L66 73 L46 82 L74 79 L60 90 L102 80Z"/><path d="M94 72 C100 56 126 48 148 51 C160 55 162 68 152 73 C140 82 116 84 96 79Z"/></g><g class="hd"><g fill="#FFC83D" stroke="#FFC83D" stroke-width="3.4" stroke-linejoin="round"><path d="M140 64 L135 76 L143 69 L142 80 L150 70 L153 78 L157 67Z"/><path d="M134 56 C135 42 145 34 156 35 C166 36 170 43 170 50 C169 60 162 67 152 68 C144 68 137 64 134 56Z"/><path d="M167 44 C176 42 185 46 191 54 C183 51 176 52 168 56Z"/></g><g fill="#0A0806"><path d="M140 64 L135 76 L143 69 L142 80 L150 70 L153 78 L157 67Z"/><path d="M134 56 C135 42 145 34 156 35 C166 36 170 43 170 50 C169 60 162 67 152 68 C144 68 137 64 134 56Z"/><path d="M167 44 C176 42 185 46 191 54 C183 51 176 52 168 56Z"/></g><circle cx="157" cy="46" r="3.2" fill="#FFC83D"/></g><g fill="#0A0806"><path d="M102 64 L56 56 L70 65 L42 67 L66 73 L46 82 L74 79 L60 90 L102 80Z"/><path d="M94 72 C100 56 126 48 148 51 C160 55 162 68 152 73 C140 82 116 84 96 79Z"/></g></g><g class="wfold"><path d="M150 58 C134 54 112 56 96 64 L60 70 L84 74 L66 79 L96 76 C116 74 136 68 150 58Z" fill="#FFC83D" stroke="#FFC83D" stroke-width="3.4" stroke-linejoin="round"/><path d="M150 58 C134 54 112 56 96 64 L60 70 L84 74 L66 79 L96 76 C116 74 136 68 150 58Z" fill="#0A0806"/></g><g class="wn"><path d="M130 60 C120 36 100 16 72 4 L77 14 L63 9 L70 19 L54 16 L63 26 L49 26 L60 34 L48 38 L64 43 C80 52 92 60 98 66Z" fill="#FFC83D" stroke="#FFC83D" stroke-width="3.4" stroke-linejoin="round"/><path d="M130 60 C120 36 100 16 72 4 L77 14 L63 9 L70 19 L54 16 L63 26 L49 26 L60 34 L48 38 L64 43 C80 52 92 60 98 66Z" fill="#0A0806"/></g></svg>';
  var crowsOn = [];
  function crowEl(w, sit, flip) {
    var e = document.createElement('div'); e.className = 'rlb-w'; e.style.width = w + 'px';
    e.innerHTML = '<div class="bob" style="--b:' + (1.6 + Math.random()).toFixed(2) + 's;--dx:' + (4 + Math.random() * 8).toFixed(0) + 'px;--dy:' + (5 + Math.random() * 8).toFixed(0) + 'px"><div class="fl" style="' + (flip ? 'transform:scaleX(-1);' : '') + '--fp:' + (0.22 + Math.random() * 0.08).toFixed(2) + 's">' + BIRD + '</div></div>';
    e.style.transform = 'translate(' + (flip ? innerWidth + 120 : -160) + 'px,' + (Math.random() * innerHeight * 0.5) + 'px)';
    return e;
  }
  // where each crow ends up, measured from the photo's frame
  function crowSpots() {
    var r = box.querySelector('.rlb-fr').getBoundingClientRect(), vw = innerWidth, sm = vw < 640;
    var pw = Math.max(80, Math.min(130, r.width * 0.2)), ph = pw * 0.645;
    return [
      { x: r.left + r.width * 0.1, y: r.top + 3 - pw * 0.605, w: pw, sit: true, flip: false },
      { x: r.right - r.width * 0.1 - pw, y: r.top + 3 - pw * 0.605, w: pw, sit: true, flip: true },
      { x: Math.max(6, r.left - (sm ? 50 : 140)), y: r.top + r.height * 0.22, w: sm ? 54 : 86, flip: false },
      { x: Math.min(vw - (sm ? 58 : 96), r.right + (sm ? 4 : 50)), y: r.top + r.height * 0.4, w: sm ? 54 : 82, flip: true },
      { x: r.left + r.width * 0.5 - 22, y: Math.max(6, r.top - ph - (sm ? 30 : 60)), w: sm ? 46 : 70, flip: Math.random() < 0.5 },
      { x: Math.max(6, r.left - (sm ? 44 : 100)), y: r.top + r.height * 0.62, w: sm ? 46 : 66, flip: false }
    ];
  }
  function crowsIn() {
    if (!box || crowsOn.length) return;
    crowSpots().forEach(function (sp, i) {
      var c = crowEl(sp.w, sp.sit, sp.flip); box.appendChild(c); crowsOn.push(c);
      setTimeout(function () { c.style.transform = 'translate(' + sp.x + 'px,' + sp.y + 'px)'; }, 60 + i * 260);
      if (sp.sit) setTimeout(function () { c.classList.add('landed'); c.querySelector('.bob').style.animation = 'none'; }, 60 + i * 260 + 1500);
    });
  }
  function crowsPlace() {
    if (!box || !crowsOn.length) return;
    crowSpots().forEach(function (sp, i) { var c = crowsOn[i]; if (!c) return; c.style.width = sp.w + 'px'; c.style.transform = 'translate(' + sp.x + 'px,' + sp.y + 'px)'; });
  }
  function crowsOut(b) {
    crowsOn.forEach(function (c, i) { c.classList.remove('landed'); var left = i % 2 === 0; c.style.transition = 'transform .9s cubic-bezier(.5,0,.8,.5),opacity .9s ease'; c.style.transform = 'translate(' + (left ? -200 : innerWidth + 200) + 'px,' + (-120 - Math.random() * 100) + 'px)'; c.style.opacity = '0'; });
    crowsOn = [];
  }
  // double-click / double-tap: zoom in 2.5x where you tapped; move to look around; double again to zoom out
  function zoomAt(fr, cx, cy) {
    var im = fr.querySelector('img'), r = im.getBoundingClientRect();
    if (fr.classList.contains('zoom')) { fr.classList.remove('zoom'); im.style.transform = ''; return; }
    fr.classList.add('zoom'); im.style.transformOrigin = ((cx - r.left) / r.width * 100) + '% ' + ((cy - r.top) / r.height * 100) + '%'; im.style.transform = 'scale(2.5)';
  }
  function panTo(fr, cx, cy) {
    if (!fr.classList.contains('zoom')) return; var im = fr.querySelector('img'), r = fr.getBoundingClientRect();
    im.style.transition = 'transform-origin .12s linear'; im.style.transformOrigin = Math.max(0, Math.min(100, (cx - r.left) / r.width * 100)) + '% ' + Math.max(0, Math.min(100, (cy - r.top) / r.height * 100)) + '%';
  }
  function open(f) {
    list = figs(); idx = list.indexOf(f); src = f;
    if (!st) { st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); }
    box = document.createElement('div'); box.id = 'rlb'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Result photo');
    box.innerHTML = '<div class="rlb-bg"></div><div class="rlb-fr"></div><div class="rlb-cap"></div><button class="rlb-x" aria-label="Close">✕</button><button class="rlb-p" aria-label="Previous result">‹</button><button class="rlb-n" aria-label="Next result">›</button>';
    document.body.appendChild(box); document.body.style.overflow = 'hidden';
    fill(info(f)); flyFrom(f.querySelector('.pic img'));
    requestAnimationFrame(function () { box.classList.add('on'); });
    setTimeout(flourish, 520); setTimeout(crowsIn, 700);
    var frm = box.querySelector('.rlb-fr'), lastTap = 0;
    frm.addEventListener('dblclick', function (e) { e.preventDefault(); zoomAt(frm, e.clientX, e.clientY); });
    frm.addEventListener('mousemove', function (e) { panTo(frm, e.clientX, e.clientY); });
    frm.addEventListener('touchend', function (e) { var t = Date.now(), p = e.changedTouches[0]; if (t - lastTap < 300) { e.preventDefault(); zoomAt(frm, p.clientX, p.clientY); lastTap = 0; } else lastTap = t; });
    frm.addEventListener('touchmove', function (e) { if (frm.classList.contains('zoom')) { e.preventDefault(); panTo(frm, e.touches[0].clientX, e.touches[0].clientY); } }, { passive: false });
    window.addEventListener('resize', crowsPlace);
    box.addEventListener('click', function (e) {
      if (e.target.closest('.rlb-x') || e.target.classList.contains('rlb-bg')) close();
      else if (e.target.closest('.rlb-p')) step(-1); else if (e.target.closest('.rlb-n')) step(1);
    });
    var x0 = null; box.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    box.addEventListener('touchend', function (e) { if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); x0 = null; });
    box.querySelector('.rlb-x').focus({ preventScroll: true });
  }
  function step(d) {
    var zf = box && box.querySelector('.rlb-fr.zoom'); if (zf) return;
    if (!list.length) return; idx = (idx + d + list.length) % list.length; src = list[idx];
    var fr = box.querySelector('.rlb-fr'); fr.style.transition = 'transform .22s ease, opacity .22s ease'; fr.style.opacity = '0'; fr.style.transform = 'translateX(' + (d * -40) + 'px) scale(.96)';
    setTimeout(function () { fill(info(src)); fr.style.transition = 'none'; fr.style.transform = 'translateX(' + (d * 40) + 'px) scale(.96)'; fr.getBoundingClientRect();
      fr.style.transition = 'transform .45s cubic-bezier(.16,1,.3,1), opacity .3s ease'; fr.style.opacity = '1'; fr.style.transform = 'none'; var ni = fr.querySelector('img'); if (ni.complete) setTimeout(crowsPlace, 80); else ni.onload = function () { setTimeout(crowsPlace, 80); };
      box.classList.remove('shine'); setTimeout(function () { if (box) box.classList.add('shine'); }, 200); }, 200);
  }
  function close() {
    if (!box) return; var b = box, fr = b.querySelector('.rlb-fr'), to = src && src.querySelector('.pic img');
    b.classList.remove('on');
    if (to && to.getBoundingClientRect().width) { var a = to.getBoundingClientRect(), r = fr.getBoundingClientRect();
      fr.style.transition = 'transform .45s cubic-bezier(.4,0,.2,1)'; fr.style.transform = 'translate(' + ((a.left + a.width / 2) - (r.left + r.width / 2)) + 'px,' + ((a.top + a.height / 2) - (r.top + r.height / 2)) + 'px) scale(' + (a.width / r.width) + ',' + (a.height / r.height) + ')'; }
    else { fr.style.transition = 'opacity .3s'; fr.style.opacity = '0'; }
    crowsOut(b); window.removeEventListener('resize', crowsPlace);
    box = null; document.body.style.overflow = '';
    setTimeout(function () { b.remove(); }, 460);
    if (src) try { src.focus({ preventScroll: true }); } catch (e) {}
  }
  document.addEventListener('click', function (e) {
    if (box || !onResults()) return; var f = e.target.closest && e.target.closest('figure.gc.ani'); if (!f || !f.querySelector('.pic img')) return;
    e.preventDefault(); open(f);
  });
  document.addEventListener('keydown', function (e) {
    if (box) { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); return; }
    if (onResults() && (e.key === 'Enter' || e.key === ' ') && document.activeElement && document.activeElement.matches && document.activeElement.matches('figure.gc.ani')) { e.preventDefault(); open(document.activeElement); }
  }, true);
})();
