const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const html = fs.readFileSync('index.html','utf8');
const dom = new JSDOM(html, {runScripts:'outside-only', url:'https://preview.example.test'});
const w = dom.window;
const adminScript = [...w.document.scripts].find(s => s.textContent.includes('let allOrders =')).textContent;
w.eval(adminScript + "\nwindow.setTestAdminPassword = value => { adminPassword = value; };");
w.document.querySelectorAll('[data-order-filter]').forEach(button => { button.onclick = new w.Function(button.getAttribute('onclick')); });
w.setInterval = () => 1;
w.alert = message => { throw new Error(message); };
const id = 'NFT-2026-AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA';
let stored = {id, status:'تحت الملاحظة', customStatus:'مهزش', fullName:'طلب تجريبي', date:'2026-11-28T12:00:00Z'};
let patchQuery;
const source = fs.readFileSync('api/orders.js','utf8');
const sql = async (parts,...values) => {
  const text = parts.join('?');
  if (text.includes('UPDATE mhatati_orders')) {
    patchQuery = {text,values};
    // Model the JSONB merge for a manual status PATCH; keep existing notes.
    Object.assign(stored, JSON.parse(values[0]));
    return [{id}];
  }
  if (text.includes('SELECT')) return [{id, data:{...stored}, order_sequence:1}];
  throw new Error('Unexpected SQL: ' + text);
};
const sandbox = {module:{exports:{}},process:{env:{ADMIN_PASSWORD:'synthetic-only',DATABASE_URL:'mock-only'}},require:name => name === '@neondatabase/serverless' ? {neon:()=>sql} : require(name)};
vm.runInNewContext(source,sandbox);
async function request(body, authorization = 'Bearer synthetic-only') {
  let status, result;
  const res = {setHeader(){}, status(n){status=n;return this;}, json(data){result=data;return data;}};
  await sandbox.module.exports({method:'PATCH',headers:{authorization},body:{id,...body}},res);
  return {status,result};
}
let lastBody;
let failPatch = false;
let readRows = null;
w.fetch = async (url, options = {}) => {
  if (options.method === 'PATCH') {
    lastBody = JSON.parse(options.body);
    if (failPatch) return {ok:false,status:503};
    const result = await request(lastBody);
    return {ok:result.status === 200,status:result.status,json:async()=>result.result};
  }
  if (url.startsWith('/api/visitors')) return {ok:true,json:async()=>({today:0,total:0})};
  return {ok:true,json:async()=>({orders:readRows || [{...stored,displayNumber:'NFT-000001'}], stats:{total:1,users:1,completed:0,cancelled:0}})};
};
const flush = () => new Promise(resolve => setImmediate(resolve));
(async () => {
  // Aggregate and exact level filtering, including legacy effective status.
  const rows = [{status:'تحت الملاحظة'},{status:'تحت الملاحظة · 1'},{status:'تحت الملاحظة · 2'},{status:'جديد'},{status:'مكتمل'},{status:'ملغاة / خطأ'}];
  assert.equal(rows.filter(o => w.matchesOrderFilter(o,'تحت الملاحظة',null)).length,3);
  for (const level of [1,2]) {
    const status = 'تحت الملاحظة · ' + level;
    assert.equal(rows.filter(o => w.matchesOrderFilter(o,status,null)).length,1);
    assert.equal(w.normalizedStatus(status),status);
    assert.equal(w.matchesOrderFilter({status,customStatus:'مهزش'},'all','مهزش'),true);
    assert.equal(w.matchesOrderFilter({status,customStatus:'مهزش'},'all','50%'),false);
  }
  w.setTestAdminPassword('synthetic-only');
  await w.renderAdminOrders();
  const select = w.document.querySelector('.ultra-card select');
  assert.deepEqual([...select.options].map(o=>o.textContent),['🟡 قيد الانتظار','📝 تحت الملاحظة','📝 تحت الملاحظة · 1','📝 تحت الملاحظة · 2','🟢 مكتملة','🔴 ملغاة','✎ ملاحظة / حالة مخصصة']);
  for (const level of [1,2]) {
    const status = 'تحت الملاحظة · ' + level;
    const button = w.document.querySelector('.ultra-card .note-level-' + level);
    assert.equal(button.textContent,String(level)); button.click();
    await flush(); await flush();
    assert.equal(lastBody.status,status);
    assert.equal(lastBody.customStatus,undefined,'Level buttons must set a real status, not a note');
    assert.equal(stored.status,status); assert.equal(stored.statusManuallySet,true);
    assert.equal(stored.customStatus,'مهزش','Existing notes survive a level change');
    assert.equal(w.document.querySelector('.ultra-card select').value,status);
    assert.equal(w.document.querySelector('.ultra-card .note-level-' + level).getAttribute('aria-pressed'),'true');
    assert.equal(w.document.getElementById('underNoteOrdersCount').textContent,'1');
    assert.equal(JSON.parse(patchQuery.values[0]).status,status);
    assert.equal(patchQuery.values[1],false,'Manual levels bypass automatic note transition');
    assert.ok(!patchQuery.text.includes(status),'Status is a bound SQL value');
  }
  w.setOrderFilter('تحت الملاحظة');
  assert.equal(w.document.getElementById('underNoteFilters').hidden,false);
  assert.equal(w.document.querySelectorAll('.ultra-card').length,1);
  w.setOrderFilter('تحت الملاحظة · 1');
  assert.equal(w.document.querySelectorAll('.ultra-card').length,0);
  w.document.querySelector('#underNoteFilters .note-level-2').click();
  assert.equal(w.document.querySelectorAll('.ultra-card').length,1);
  assert.equal(w.document.querySelector('#underNoteFilters .note-level-2').getAttribute('aria-pressed'),'true');
  w.setOrderFilter('all');
  assert.equal(w.document.getElementById('underNoteFilters').hidden,true);
  // An unsuccessful write keeps the persisted level, and re-enables the controls.
  failPatch = true;
  const alerts = []; w.alert = message => alerts.push(message);
  w.document.querySelector('.ultra-card .note-level-1').click();
  await flush(); await flush();
  assert.equal(alerts.length,1); assert.equal(stored.status,'تحت الملاحظة · 2');
  assert.equal(w.document.querySelector('.ultra-card select').value,stored.status);
  assert.equal(w.document.querySelector('.ultra-card .note-level-1').disabled,false);
  failPatch = false;
  // Dropdown uses the same persisted status path, and clears levels normally.
  const current = w.document.querySelector('.ultra-card select');
  current.value = 'مكتمل'; current.dispatchEvent(new w.Event('change'));
  await flush(); await flush();
  assert.equal(stored.status,'مكتمل');
  assert.equal(w.document.getElementById('underNoteOrdersCount').textContent,'0');
  assert.equal((await request({status:'تحت الملاحظة · 3'})).status,400);
  assert.equal((await request({status:'تحت الملاحظة · 1'},'')).status,401);
  // Fresh reads and public signed cards preserve the persisted level as-is.
  for (const level of [1,2]) {
    const status = 'تحت الملاحظة · ' + level;
    await request({status}); await w.renderAdminOrders();
    assert.equal(w.document.querySelector('.ultra-card select').value,status);
    const {publicOrder} = require('../lib/order-share');
    assert.equal(publicOrder({id,data:stored}).status,status);
  }
  readRows = rows.map((order,index)=>({...order,id:String(index),fullName:'طلب ' + index,displayNumber:'NFT-' + index}));
  await w.renderAdminOrders();
  assert.equal(w.document.getElementById('underNoteOrdersCount').textContent,'3');
  assert.equal(w.document.getElementById('pendingOrdersCount').textContent,'1');
  w.setOrderFilter('تحت الملاحظة');
  assert.equal(w.document.querySelectorAll('.ultra-card').length,3);
  w.document.getElementById('searchInput').value = 'طلب 1'; w.filterOrders();
  assert.equal(w.document.querySelectorAll('.ultra-card').length,1);
  assert.equal(w.document.querySelector('.ultra-card select').value,'تحت الملاحظة · 1');
  assert.equal(w.document.documentElement.dir,'rtl');
  await flush();
  dom.window.close();
  console.log('Note levels PASS: dropdown, quick buttons, authenticated bound PATCH, reload, preserved notes, aggregate KPI, exact filters, denial and public status.');
})().catch(error=>{dom.window.close();console.error(error);process.exitCode=1;});
