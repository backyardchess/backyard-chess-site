// Per-visitor rate limits so a bot hammering a form or tracker can't run up costs or flood the database.
// allow(req, bucket, max, seconds) -> true when this visitor is still under `max` hits in the window.
// Fails open: if the database is down, real parents are never blocked.
const { q, migrate, connected } = require('./_db');

const ipOf = (req) => String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim().slice(0, 64);

async function allow(req, bucket, max, seconds) {
  if (!connected()) return true;
  try {
    await migrate();
    const [r] = await q(
      `insert into rate_hits (k, b, n, win) values ($1, $2, 1, now())
       on conflict (k, b) do update set
         n = case when rate_hits.win < now() - make_interval(secs => $3::int) then 1 else rate_hits.n + 1 end,
         win = case when rate_hits.win < now() - make_interval(secs => $3::int) then now() else rate_hits.win end
       returning n`, [ipOf(req), bucket, seconds]);
    if (Math.random() < 0.01) q("delete from rate_hits where win < now() - interval '1 day'").catch(() => {});
    return !r || r.n <= max;
  } catch (e) { return true; }
}

function tooMany(res, json) {
  res.statusCode = 429; res.setHeader('Retry-After', '600');
  return res.end(json ? JSON.stringify({ error: 'Too many tries. Please wait a few minutes or call or text (407) 223-4466.' }) : '');
}

module.exports = { allow, tooMany, ipOf };
