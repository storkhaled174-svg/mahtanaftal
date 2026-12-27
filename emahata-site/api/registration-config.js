const {configuration} = require('../lib/registration-protection');
module.exports = (req, res) => {
  res.setHeader('Cache-Control','no-store');
  if (req.method !== 'GET') return res.status(405).json({error:'Method not allowed'});
  const config = configuration();
  if (!config.ready) return res.status(503).json({error:'Registration protection unavailable'});
  return res.status(200).json({siteKey:config.siteKey});
};
