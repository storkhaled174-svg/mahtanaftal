const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const {maintenanceGate:gate} = require('../lib/maintenance.js');
const env = {MAINTENANCE_MODE:'true',MAINTENANCE_UNLOCK_SECRET:'synthetic-maintenance-fixture'};
const now = 1800000000;
const req = (path, options) => new Request('https://example.test' + path, options);
(async () => {
  for (const path of ['/', '/order', '/order.html', '/terms', '/privacy-policy', '/admindashboard','/index.html','/form-submission.js','/images/image_10.png','/missing']) {
    const res = gate(req(path),env,now);
    assert.equal(res.status,503,path);
    assert.match(res.headers.get('Cache-Control'),/no-store/);
    const dom = new JSDOM(await res.text());
    assert.equal(dom.window.document.documentElement.dir,'rtl');
    assert.equal(dom.window.document.querySelector('h1').textContent,'الموقع متوقف مؤقتاً');
    assert.equal(dom.window.document.querySelectorAll('a,button,form,script,input').length,0);
    assert.ok(!dom.window.document.body.textContent.includes(env.MAINTENANCE_UNLOCK_SECRET));
  }
  for (const path of ['/api/orders','/api/orders/','/api/order','/api/order-share','/api/visitors','/api/maintenance-status']) {
    for (const method of ['GET','POST','PATCH','DELETE','OPTIONS']) {
      const res = gate(req(path,{method}),env,now);
      assert.equal(res.status,503);
      assert.equal((await res.json()).code,'MAINTENANCE_MODE');
    }
  }
  for (const weight of [400,700]) {
    const font = `/fonts/cairo-arabic-${weight}-normal.woff2`;
    assert.equal(gate(req(font),env,now),null);
    assert.equal(gate(req(font,{method:'POST'}),env,now).status,503);
  }
  assert.equal(gate(req('/fonts/other-file.js'),env,now).status,503);
  assert.equal(await gate(req('/',{method:'HEAD'}),env,now).text(),'');
  assert.equal(gate(req('/api/orders',{method:'POST'}),{MAINTENANCE_MODE:'false'},now),null);
  assert.equal(gate(req('/order'),{},now),null);
  assert.equal(gate(req('/?unlock=wrong'),env,now).headers.get('Set-Cookie'),null);
  assert.equal(gate(req('/?unlock=synthetic-maintenance-fixture'),{MAINTENANCE_MODE:'true'},now).headers.get('Set-Cookie'),null);
  const res = gate(req('/?unlock=' + env.MAINTENANCE_UNLOCK_SECRET + '&view=admin'),env,now);
  assert.equal(res.status,303);
  assert.equal(res.headers.get('Location'),'/?view=admin');
  const set = res.headers.get('Set-Cookie');
  assert.match(set,/HttpOnly; Secure; SameSite=Strict/);
  assert.ok(!set.includes('Max-Age'));
  assert.ok(!set.includes(env.MAINTENANCE_UNLOCK_SECRET));
  const cookie = set.split(';')[0];
  for (const path of ['/', '/api/orders','/form-submission.js','/order']) assert.equal(gate(req(path,{headers:{cookie}}),env,now),null);
  assert.equal(gate(req('/api/orders',{method:'POST',headers:{cookie}}),env,now),null);
  assert.equal(gate(req('/',{headers:{cookie}}),env,now + 12*3600).status,503);
  assert.equal(gate(req('/',{headers:{cookie}}),{...env,MAINTENANCE_UNLOCK_SECRET:'rotated-fixture'},now).status,503);
  assert.equal(gate(req('/',{headers:{cookie:cookie + 'x'}}),env,now).status,503);
  assert.equal(gate(req('/',{headers:{cookie:'__Host-maintenance_session=' + env.MAINTENANCE_UNLOCK_SECRET}}),env,now).status,503);
  assert.equal(gate(req('/?unlock=' + env.MAINTENANCE_UNLOCK_SECRET,{method:'POST'}),env,now).headers.get('Set-Cookie'),null);
  // The public build cannot expose the middleware or secret-bearing source.
  assert.ok(!fs.readFileSync('scripts/build.mjs','utf8').includes("'middleware.js'"));
  console.log('Maintenance gate: all paths, all methods, no-store, RTL, disable, session tamper/expiry/rotation pass');
})().catch(error => {console.error(error);process.exit(1);});
