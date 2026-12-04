// The global maintenance middleware rejects this before reaching the handler
// when the visitor is locked. Clients must check before contacting Formcarry.
module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(204).end();
};
