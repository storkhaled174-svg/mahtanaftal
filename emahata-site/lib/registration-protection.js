const {createHmac} = require('node:crypto');
const {isIP} = require('node:net');
function configuration(env = process.env) {
  const siteKey = String(env.TURNSTILE_SITE_KEY || '').trim();
  const secret = String(env.TURNSTILE_SECRET_KEY || '').trim();
  const hostnames = String(env.TURNSTILE_HOSTNAMES || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  return {siteKey, secret, hostnames, ready:!!siteKey && !!secret && hostnames.length > 0};
}
async function verify(req, body, {env = process.env, request = fetch} = {}) {
  const config = configuration(env);
  if (!config.ready) return {status:503, code:'PROTECTION_UNAVAILABLE'};
  const token = body.turnstileToken;
  if (typeof token !== 'string' || !token || token.length > 2048) return {status:403, code:'BOT_CHECK_FAILED'};
  // Vercel overwrites this header. Do not trust CF-Connecting-IP or client body fields.
  const ip = String(req.headers?.['x-vercel-forwarded-for'] || '').trim();
  if (!isIP(ip)) return {status:503, code:'PROTECTION_UNAVAILABLE'};
  try {
    const response = await request('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({secret:config.secret, response:token, remoteip:ip}),
      signal:AbortSignal.timeout(8000)
    });
    if (!response.ok) return {status:503, code:'PROTECTION_UNAVAILABLE'};
    const result = await response.json();
    if (result.success !== true || result.action !== 'registration' || !config.hostnames.includes(String(result.hostname || '').toLowerCase())) return {status:403, code:'BOT_CHECK_FAILED'};
    return {ipHash:createHmac('sha256', config.secret).update('registration-ip:'+ip).digest('hex')};
  } catch {
    return {status:503, code:'PROTECTION_UNAVAILABLE'};
  }
}
async function save(sql, order) {
  // One short shared transaction lock makes the count/check/insert atomic across
  // serverless instances. READ COMMITTED gives the second statement a fresh snapshot.
  // Uses only the existing table, server-created created_at, and JSON metadata.
  const results = await sql.transaction(tx => [
    tx`SELECT pg_advisory_xact_lock(17291, 1)`,
    tx`WITH policy AS (
      SELECT
        (SELECT count(*) FROM mhatati_orders WHERE created_at > now() - interval '15 minutes'
          AND data->>'registrationIpHash' = ${order.registrationIpHash}) >= 5 AS limited,
        EXISTS(SELECT 1 FROM mhatati_orders WHERE created_at > now() - interval '24 hours'
          AND id <> ${order.id} AND (data->>'nid' = ${order.nid}
            OR (data->>'phone1' = ${order.phone1} AND data->>'brand' = ${order.brand} AND data->>'size' = ${order.size}))) AS duplicate
    ), saved AS (
      INSERT INTO mhatati_orders (id,data)
        SELECT ${order.id}, ${JSON.stringify(order)}::jsonb FROM policy
        WHERE NOT limited AND NOT duplicate
        ON CONFLICT (id) DO NOTHING RETURNING id
    ) SELECT (SELECT id FROM saved) AS inserted_id,
      (SELECT data FROM mhatati_orders WHERE id = ${order.id}) AS previous,
      limited, duplicate FROM policy`
  ], {isolationLevel:'ReadCommitted'});
  return results[1][0];
}
module.exports = {configuration, verify, save};
