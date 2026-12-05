const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {statsResetAt, countsTowardStats} = require('../lib/stats-baseline');
const reset = '2026-12-05T21:00:00.000Z';
process.env.STATS_RESET_AT = reset;
assert.equal(statsResetAt(), reset);
assert.equal(countsTowardStats('2026-12-05T20:59:59Z', reset), false);
assert.equal(countsTowardStats(reset, reset), true);
assert.equal(countsTowardStats(undefined, reset), false);
assert.equal(countsTowardStats(undefined, null), true);
process.env.STATS_RESET_AT = 'bad';
assert.throws(statsResetAt, /Invalid STATS_RESET_AT/);
process.env.STATS_RESET_AT = reset;
const statuses = ['جديد','تحت الملاحظة','رقم 1','رقم 2','مكتمل','ملغاة / خطأ'];
const rows = statuses.map((status,i) => ({data:{id:'old'+i,status,phone1:'0550000001',fullName:'قديم',customStatus:'قديم',date:reset},created_at:'2026-12-05T20:00:00Z',order_sequence:i+1}));
let lastQuery = '';
const sql = async (parts,...values) => {
  lastQuery = parts.join('?');
  assert.ok(!/DELETE|UPDATE|INSERT|ALTER|CREATE|TRUNCATE/.test(lastQuery), 'Dashboard reads must never mutate records');
  return rows;
};
const sandbox = {module:{exports:{}},process:{env:{ADMIN_PASSWORD:'synthetic',DATABASE_URL:'mock'}},require:name => name === '@neondatabase/serverless' ? {neon:()=>sql} : require(name)};
vm.runInNewContext(fs.readFileSync('api/orders.js','utf8'),sandbox);
async function getDashboard(authorization = 'Bearer synthetic') {
  let status, body;
  const res = {setHeader(){},status(n){status=n;return this;},json(value){body=value;}};
  await sandbox.module.exports({method:'GET',query:{dashboard:'1'},headers:{authorization}},res);
  return {status,body};
}
(async () => {
  const initial = await getDashboard();
  assert.equal(initial.status,200);
  assert.equal(initial.body.orders.length,6);
  assert.equal(initial.body.stats.total,0);
  assert.equal(initial.body.stats.users,0);
  assert.equal(initial.body.stats.completed,0);
  assert.equal(initial.body.stats.cancelled,0);
  assert.ok(initial.body.orders.every(o => o.countsTowardStats === false));
  assert.ok(!/WHERE|LIMIT/.test(lastQuery), 'Full list cannot be scoped to the baseline');
  assert.equal((await getDashboard('')).status,401);
  const dom = new JSDOM(fs.readFileSync('index.html','utf8'),{runScripts:'outside-only',url:'https://test.example'});
  const w = dom.window;
  try {
    const script = [...w.document.scripts].find(s => s.textContent.includes('let allOrders =')).textContent;
    w.eval(script + '\nwindow.testLogin = () => {adminPassword="synthetic";};');
    w.alert = message => {throw new Error(message);};
    w.testLogin();
    w.fetch = async url => ({ok:true,json:async()=>url.includes('visitors') ? {total:0,today:0} : (await getDashboard()).body});
    await w.renderAdminOrders();
    assert.equal(w.document.querySelectorAll('.ultra-card').length,6);
    for (const id of ['totalOrdersCount','registeredUsersCount','completedOrdersCount','cancelledOrdersCount','pendingOrdersCount','underNoteOrdersCount','number1OrdersCount','number2OrdersCount','todayRegistrationsCount']) assert.equal(w.document.getElementById(id).textContent,'0',id);
    assert.equal(w.document.getElementById('customStatusStats').textContent,'قديم0');
    // Leave a deliberate stale search/status/page filter; the next stored order clears it.
    w.setOrderFilter('مكتمل');
    w.document.getElementById('searchInput').value = 'not-found'; w.filterOrders();
    rows.unshift({data:{id:'new',status:'جديد',fullName:'جديد',phone1:'0660000001',date:'2000-01-01T00:00:00Z'},created_at:new Date(Math.max(Date.now(),Date.parse(reset))).toISOString(),order_sequence:7});
    await w.renderAdminOrders();
    assert.equal(w.document.querySelectorAll('.ultra-card').length,7);
    assert.equal(w.document.querySelector('.ultra-card').textContent.includes('جديد'),true);
    assert.equal(w.document.getElementById('searchInput').value,'');
    assert.equal(w.document.getElementById('ordersPageSize').value,'10');
    assert.equal(w.document.getElementById('totalOrdersCount').textContent,'1');
    assert.equal(w.document.getElementById('registeredUsersCount').textContent,'1');
    assert.equal(w.document.getElementById('todayRegistrationsCount').textContent,'1','Server receipt time wins over client date');
    for (const [status,id] of statuses.map((s,i)=>[s,['pendingOrdersCount','underNoteOrdersCount','number1OrdersCount','number2OrdersCount','completedOrdersCount','cancelledOrdersCount'][i]])) {
      rows[0].data.status = status;
      await w.renderAdminOrders();
      assert.equal(w.document.getElementById(id).textContent,'1',status);
      assert.equal(w.document.getElementById('totalOrdersCount').textContent,'1');
      assert.equal(w.document.querySelectorAll('.ultra-card').length,7);
    }
    rows.push(...Array.from({length:24},(_,i)=>({data:{id:'extra'+i,status:'جديد'},created_at:'2026-12-04T00:00:00Z',order_sequence:8+i})));
    await w.renderAdminOrders();
    assert.equal(w.document.querySelectorAll('.ultra-card').length,10,'Default page bounds rendered cards');
    w.changeOrdersPageSize('all');
    assert.equal(w.document.querySelectorAll('.ultra-card').length,31,'All-record mode remains available');
    assert.equal((await getDashboard()).body.stats.total,1);
    w.changeOrdersPageSize('10');
    assert.equal(w.document.querySelectorAll('.ultra-card').length,10,'Explicit pagination remains available');
    w.resetAdminOrderView(); w.filterOrders();
    assert.equal(w.document.querySelectorAll('.ultra-card').length,10);
    w.changeOrdersPageSize('all');
    assert.equal(w.document.querySelectorAll('.ultra-card').length,31);
    const source = fs.readFileSync('api/visitors.js','utf8');
    let visitorQuery, visitorValues;
    const visitorSql = async (parts,...values) => {visitorQuery=parts.join('?');visitorValues=values;return [{total:'0',today:'0'}];};
    const ctx = {module:{exports:{}},process:{env:{ADMIN_PASSWORD:'synthetic',DATABASE_URL:'mock'}},require:name => name === '@neondatabase/serverless' ? {neon:()=>visitorSql} : require(name)};
    vm.runInNewContext(source,ctx);
    let visitorStats;
    await ctx.module.exports({method:'GET',headers:{authorization:'Bearer synthetic'}},{setHeader(){},status(){return this;},json(v){visitorStats=v;}});
    assert.equal(visitorStats.total,'0');
    assert.ok(visitorQuery.includes('last_seen >= ?::timestamptz'));
    assert.deepEqual(visitorValues,[reset,reset]);
    assert.ok(visitorQuery.includes('Africa/Algiers'));
  } finally {await new Promise(resolve => setImmediate(resolve));w.close();delete process.env.STATS_RESET_AT;}
  console.log('Baseline PASS: complete historical list, zero counters, new arrivals, all statuses, server dates, explicit filters and non-destructive visitor query.');
})().catch(error=>{console.error(error);process.exitCode=1;});
