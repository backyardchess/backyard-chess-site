// Popular searches: the 5 most-tapped search results over the last 30 days (3+ taps each),
// read from the Apps Script hook. Cached at the edge for 30 minutes.
module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  let top = [];
  const hook = process.env.FREE_LESSON_HOOK;
  if (hook) {
    try {
      const url = hook + (hook.includes('?') ? '&' : '?') + 'action=popular&key=' + encodeURIComponent(process.env.FREE_LESSON_KEY || '');
      const r = await fetch(url, { redirect: 'follow' });
      const j = await r.json();
      if (j && j.ok && Array.isArray(j.top)) top = j.top.filter((x) => x && typeof x.u === 'string' && /^(\/|tel:|mailto:|https:\/\/groupme\.com\/)/.test(x.u))
        .slice(0, 5).map((x) => ({ t: String(x.t || '').slice(0, 120), u: x.u.slice(0, 200) }));
    } catch (e) {}
  }
  res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=86400');
  res.end(JSON.stringify({ top }));
};
