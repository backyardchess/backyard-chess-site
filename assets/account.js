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
