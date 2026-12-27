// Remove only this feature's explicit public DOM changes for historical layout checks.
module.exports = html => html
  .replace('    <script src="registration-protection.js"></script>\n', '')
  .replace('id="naftalForm" action="/api/orders"', 'id="naftalForm" action="https://formcarry.com/s/wBFskeIx7lr"');
