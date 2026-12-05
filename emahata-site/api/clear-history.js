const { neon } = require('@neondatabase/serverless');
const { createHash, timingSafeEqual } = require('node:crypto');
const { statsResetAt } = require('../lib/stats-baseline');
const digest = value => createHash('sha256').update(value).digest();

// Explicit operator action only. Never invoked by deployment, polling or page load.
// Cutoff comes from server configuration, not from an arbitrary client date.
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  if (req.method !== 'POST') return res.status(405).json({error:'Method not allowed'});
  const expected = String(process.env.ADMIN_PASSWORD || '').trim();
  const supplied = String(req.headers.authorization || '').replace(/^Bearer /, '').trim();
  if (!expected || !timingSafeEqual(digest(supplied), digest(expected))) return res.status(401).json({error:'Admin login required'});
  if (!req.headers.host || req.headers.origin !== `https://${req.headers.host}` ||
      (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) return res.status(403).json({error:'Same-origin request required'});
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return res.status(415).json({error:'JSON required'});
  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; }
  catch { return res.status(400).json({error:'Invalid JSON'}); }
  let cutoff;
  try { cutoff = statsResetAt(); }
  catch { return res.status(503).json({error:'Invalid launch configuration'}); }
  if (!cutoff || !process.env.DATABASE_URL) return res.status(503).json({error:'Launch configuration required'});
  if (Date.parse(cutoff) > Date.now()) return res.status(409).json({error:'Launch has not started'});
  if (!body || body.confirm !== 'DELETE OLD HISTORY' || body.cutoff !== cutoff) return res.status(409).json({error:'Explicit confirmation of the current launch boundary required'});
  try {
    const sql = neon(process.env.DATABASE_URL);
    // Atomic, repeat-safe deletion. New orders and recently active visitors survive.
    // No table/schema/sequence/configuration changes, no Formcarry access.
    const result = await sql.transaction([
      sql`WITH removed AS (DELETE FROM mhatati_orders WHERE created_at < ${cutoff}::timestamptz RETURNING 1) SELECT COUNT(*)::text AS deleted FROM removed`,
      sql`WITH removed AS (DELETE FROM mhatati_visitors WHERE last_seen < ${cutoff}::timestamptz RETURNING 1) SELECT COUNT(*)::text AS deleted FROM removed`,
      sql`SELECT (SELECT COUNT(*)::text FROM mhatati_orders WHERE created_at < ${cutoff}::timestamptz) AS old_orders, (SELECT COUNT(*)::text FROM mhatati_visitors WHERE last_seen < ${cutoff}::timestamptz) AS old_visitors`
    ]);
    return res.status(200).json({ok:true, cutoff, deletedOrders:Number(result[0][0].deleted), deletedVisitors:Number(result[1][0].deleted), remainingOldOrders:Number(result[2][0].old_orders), remainingOldVisitors:Number(result[2][0].old_visitors)});
  } catch {
    // No credentials, customer fields or database error details in the response.
    return res.status(503).json({error:'Cleanup failed; retry after checking database availability'});
  }
};
