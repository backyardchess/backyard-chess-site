// Page views and clicks from the site's own pages (sent with sendBeacon). Always answers 204.
const { logEvent } = require('./_stats');
const TYPES = ['pv', 'click'];
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'POST' && await require('./_limit').allow(req, 'track', 900, 3600)) {
    let b = req.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    if (Buffer.isBuffer(b)) { try { b = JSON.parse(b.toString('utf8')); } catch (e) { b = {}; } }
    b = b || {};
    const host = String(req.headers.host || '');
    const origin = String(req.headers.origin || req.headers.referer || '');
    if (TYPES.includes(b.type) && (!origin || origin.indexOf(host) >= 0)) await logEvent(req, b);
  }
  res.statusCode = 204; res.end();
};
