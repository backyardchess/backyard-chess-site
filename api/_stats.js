// First-party site statistics. Anonymous: no IPs, no names. Visitors are a random id kept in the browser.
const { q, migrate } = require('./_db');
const clean = (v, max = 200) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|quora|pinterest|vercel|lighthouse|headless|python|curl|wget|monitor/i;

function agent(ua, touch) {
  ua = String(ua || '');
  const tablet = /iPad|Tablet|PlayBook|Silk|Kindle/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) || (/Macintosh/i.test(ua) && touch);
  const phone = !tablet && /iPhone|iPod|Android.*Mobile|Mobi|Windows Phone/i.test(ua);
  const device = tablet ? 'Tablet' : phone ? 'Phone' : 'Desktop';
  const os = /iPhone|iPod/i.test(ua) ? 'iOS' : (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && touch)) ? 'iPadOS' : /Android/i.test(ua) ? 'Android' : /Windows/i.test(ua) ? 'Windows' : /CrOS/i.test(ua) ? 'ChromeOS' : /Mac OS X|Macintosh/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : 'Other';
  const browser = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung' : /FBAN|FBAV|Instagram/.test(ua) ? (/Instagram/.test(ua) ? 'Instagram app' : 'Facebook app') : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Other';
  return { device, os, browser };
}

// fields: { type, path, ref, utm_source, utm_medium, utm_campaign, vid, sid, label, amount_cents, touch }
async function logEvent(req, f) {
  try {
    const h = (req && req.headers) || {};
    const ua = h['user-agent'] || '';
    if (BOT.test(ua)) return;
    await migrate();
    const a = agent(ua, !!f.touch);
    const dec = (v) => { try { return decodeURIComponent(v || ''); } catch (e) { return v || ''; } };
    await q(`insert into site_events (type, path, ref, utm_source, utm_medium, utm_campaign, device, os, browser, city, region, country, vid, sid, label, amount_cents)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
      [clean(f.type, 30), clean(f.path, 200), clean(f.ref, 120).toLowerCase(), clean(f.utm_source, 60), clean(f.utm_medium, 60), clean(f.utm_campaign, 80),
        a.device, a.os, a.browser, clean(dec(h['x-vercel-ip-city']), 60), clean(h['x-vercel-ip-country-region'], 20), clean(h['x-vercel-ip-country'], 4),
        clean(f.vid, 40), clean(f.sid, 40), clean(f.label, 200), Number.isFinite(+f.amount_cents) ? Math.round(+f.amount_cents) : 0]);
  } catch (e) { console.error('stat failed', e && e.message); }
}

module.exports = { logEvent, agent };
