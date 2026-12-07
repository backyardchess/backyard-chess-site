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
  try { var sid = new URLSearchParams(location.search).get('session_id'); if (sid && /^\/thank-you/.test(path)) api({ action: 'confirm', session_id: sid }); } catch (e) {}

  var css = document.createElement('style');
  css.textContent = '' +
    '.bacct-chip{white-space:nowrap;position:fixed;left:20px;bottom:20px;z-index:60;display:inline-flex;align-items:center;gap:8px;min-height:50px;padding:0 20px;border-radius:999px;border:1px solid rgba(255,200,61,0.55);background:rgba(12,10,16,0.92);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#fff;font:700 15px "Plus Jakarta Sans",sans-serif;cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,0.45),0 0 24px -8px rgba(255,200,61,0.6)}' +
    '.bacct-chip b{color:#FFC83D;font-weight:700}' +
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
    '@media (max-width:620px){.bacct-chip{left:12px;bottom:12px;min-height:46px;padding:0 16px;font-size:14px}}';
  document.head.appendChild(css);

  var chip = null, ov = null, enabled = false, signedIn = false;
  function render() {
    if (!showChip || !enabled) { if (chip) chip.remove(); chip = null; return; }
    if (!chip) { chip = document.createElement('button'); chip.type = 'button'; chip.className = 'bacct-chip'; chip.onclick = open; document.body.appendChild(chip); }
    var f = window.BYCFamily;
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
      api({ action: 'verify', email: em, code: c }).then(function (d) { if (d.family) { close(); set(d); } else codeStep(em, d.error || 'That code did not work.'); }).catch(function () { codeStep(em, 'Something went wrong. Try again.'); }); };
    go.onclick = verify; inp.oninput = function () { if (inp.value.replace(/\D/g, '').length === 6) verify(); }; inp.onkeydown = function (e) { if (e.key === 'Enter') verify(); };
    b.querySelector('.bacct-lnk').onclick = function () { emailStep(em); };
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
      '<button class="bacct-lnk">Sign out</button>');
    b.querySelector('.bacct-lnk').onclick = function () { api({ action: 'logout' }).then(function () { close(); set(null); }); };
  }

  api({ action: 'status' }).then(function (s) {
    enabled = !!(s && s.enabled);
    if (!enabled) { window.BYCFamily = null; return; }
    return api({ action: 'me' }).then(function (d) { set(d && d.family ? d : null); });
  }).catch(function () {});
})();
