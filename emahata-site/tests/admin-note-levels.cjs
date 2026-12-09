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
let stored = {id, status:'تحت الملاحظة', customStatus:'مهزش', fullName:'طلب تجريبي', phone1:'0550000001', phone2:'0660000002', wilaya:'الجزائر', baladiya:'باب الزوار', brand:'Iris', size:'205/55 R16', date:'2026-11-28T12:00:00Z'};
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
async function request(body, authorization = 'Bearer synthetic-only', method = 'PATCH') {
  let status, result;
  const res = {setHeader(){}, status(n){status=n;return this;}, json(data){result=data;return data;}};
  await sandbox.module.exports({method,query:{dashboard:'1'},headers:{authorization},body:{id,...body}},res);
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
  if (readRows) return {ok:true,json:async()=>({orders:readRows,stats:{total:readRows.length,users:1,completed:1,cancelled:1}})};
  const result = await request({}, 'Bearer synthetic-only', 'GET');
  return {ok:result.status === 200,json:async()=>result.result};
};
const flush = () => new Promise(resolve => setImmediate(resolve));
(async () => {
  // Each named status is independent; old stored names remain readable.
  const rows = [{status:'تحت الملاحظة'},{status:'رقم 1'},{status:'رقم 2'},{status:'جديد'},{status:'مكتمل'},{status:'ملغاة / خطأ'}];
  assert.equal(rows.filter(o => w.matchesOrderFilter(o,'تحت الملاحظة',null)).length,1);
  for (const level of [1,2]) {
    const status = 'رقم ' + level;
    assert.equal(w.normalizedStatus('تحت الملاحظة · ' + level),status);
    assert.equal(w.matchesOrderFilter({status:'تحت الملاحظة · ' + level},status,null),true);
    assert.equal(w.matchesOrderFilter({status:'تحت الملاحظة · ' + level},'تحت الملاحظة',null),false);
    assert.equal(rows.filter(o => w.matchesOrderFilter(o,status,null)).length,1);
    assert.equal(w.normalizedStatus(status),status);
    assert.equal(w.matchesOrderFilter({status,customStatus:'مهزش'},'all','مهزش'),true);
    assert.equal(w.matchesOrderFilter({status,customStatus:'مهزش'},'all','50%'),false);
  }
  w.setTestAdminPassword('synthetic-only');
  await w.renderAdminOrders();
  const select = w.document.querySelector('.ultra-card select');
  assert.deepEqual([...select.options].map(o=>o.textContent),['🟡 قيد الانتظار','📝 تحت الملاحظة','رقم 1','رقم 2','🟢 مكتملة','🔴 ملغاة','✎ ملاحظة / حالة مخصصة']);
  for (const level of [1,2]) {
    const status = 'رقم ' + level;
    const dropdown = w.document.querySelector('.ultra-card select');
    dropdown.value = status; dropdown.dispatchEvent(new w.Event('change'));
    await flush(); await flush();
    assert.equal(lastBody.status,status);
    assert.equal(lastBody.customStatus,undefined,'Level buttons must set a real status, not a note');
    assert.equal(stored.status,status); assert.equal(stored.statusManuallySet,true);
    assert.equal(stored.customStatus,'مهزش','Existing notes survive a level change');
    assert.equal(w.document.querySelector('.ultra-card select').value,status);
    assert.equal(w.document.getElementById('underNoteOrdersCount').textContent,'0');
    assert.equal(JSON.parse(patchQuery.values[0]).status,status);
    assert.equal(patchQuery.values[1],false,'Manual levels bypass automatic note transition');
    assert.ok(!patchQuery.text.includes(status),'Status is a bound SQL value');
  }
  assert.equal(w.document.getElementById('underNoteFilters'),null);
  assert.equal(w.document.getElementById('number1OrdersCount').textContent,'0');
  assert.equal(w.document.getElementById('number2OrdersCount').textContent,'1');
  assert.equal(w.document.querySelectorAll('.note-level-1,.note-level-2').length,0);
  assert.equal(w.document.querySelectorAll('[data-order-filter="رقم 1"],[data-order-filter="رقم 2"]').length,2);
  // An unsuccessful write keeps the persisted level, and re-enables the controls.
  failPatch = true;
  const alerts = []; w.alert = message => alerts.push(message);
  const failedSelect = w.document.querySelector('.ultra-card select');
  failedSelect.value = 'رقم 1'; failedSelect.dispatchEvent(new w.Event('change'));
  await flush(); await flush();
  assert.equal(alerts.length,1); assert.equal(stored.status,'رقم 2');
  assert.equal(w.document.querySelector('.ultra-card select').value,stored.status);
  assert.equal(w.document.querySelector('.ultra-card select').disabled,false);
  failPatch = false;
  // Dropdown uses the same persisted status path, and clears levels normally.
  const current = w.document.querySelector('.ultra-card select');
  current.value = 'مكتمل'; current.dispatchEvent(new w.Event('change'));
  await flush(); await flush();
  assert.equal(stored.status,'مكتمل');
  assert.equal(w.document.getElementById('underNoteOrdersCount').textContent,'0');
  assert.equal((await request({status:'رقم 3'})).status,400);
  assert.equal((await request({status:'رقم 1'},'')).status,401);
  // Both dropdown choices persist through the authenticated handler and reload.
  for (const level of [1,2]) {
    const status = 'رقم ' + level;
    const dropdown = w.document.querySelector('.ultra-card select');
    dropdown.value = status; dropdown.dispatchEvent(new w.Event('change'));
    await flush(); await flush();
    assert.equal(stored.status,status);
    await w.renderAdminOrders();
    assert.equal(w.document.querySelector('.ultra-card select').value,status);
    const {publicOrder} = require('../lib/order-share');
    assert.equal(publicOrder({id,data:stored}).status,status);
    // Old rows are presented canonically without a backfill or lost custom note.
    stored.status = 'تحت الملاحظة · ' + level;
    await w.renderAdminOrders();
    assert.equal(w.document.querySelector('.ultra-card select').value,status);
    assert.equal(publicOrder({id,data:stored}).status,status);
    assert.equal(stored.customStatus,'مهزش');
    await request({status:stored.status});
    assert.equal(stored.status,status,'Old clients also write the canonical status');
    // Export actual CSV bytes, not just status labels, with the existing field order.
    let csvBlob;
    w.URL.createObjectURL = blob => {csvBlob=blob;return 'blob:synthetic';};
    w.URL.revokeObjectURL = () => {};
    w.HTMLAnchorElement.prototype.click = () => {};
    w.exportOrders();
    const csv = await new Promise(resolve => {const reader=new w.FileReader();reader.onload=()=>resolve(reader.result);reader.readAsText(csvBlob);});
    assert.ok(csv.includes(status + ' — مهزش'));
    assert.ok(!csv.includes('تحت الملاحظة ·'));
    for (const value of [stored.phone1,stored.phone2,stored.wilaya,stored.baladiya,stored.brand,stored.size,stored.date]) assert.ok(csv.includes(value));
    w.HTMLDialogElement.prototype.showModal = function() {this.open=true;};
    w.HTMLDialogElement.prototype.close = function() {this.open=false; this.dispatchEvent(new w.Event('close'));};
    w.showOrderDetails(stored);
    const content = w.document.getElementById('adminDetailContent');
    for (const value of [stored.phone1,stored.phone2,stored.wilaya,stored.baladiya,stored.brand,stored.size]) assert.ok(content.textContent.includes(value));
  }
  readRows = rows.map((order,index)=>({...order,id:String(index),fullName:'طلب ' + index,displayNumber:'NFT-' + index}));
  await w.renderAdminOrders();
  assert.equal(w.document.getElementById('underNoteOrdersCount').textContent,'1');
  assert.equal(w.document.getElementById('pendingOrdersCount').textContent,'1');
  for(const level of [1,2]) {
    assert.equal(w.document.getElementById('number'+level+'OrdersCount').textContent,'1');
    const card=w.document.querySelector('[data-order-filter="رقم '+level+'"]');
    assert.equal(card.className,w.document.querySelector('[data-order-filter="تحت الملاحظة"]').className);
    card.click();
    assert.equal(card.getAttribute('aria-pressed'),'true');
    assert.equal(w.document.querySelectorAll('.ultra-card').length,1);
    assert.equal(w.document.querySelector('.ultra-card select').value,'رقم '+level);
  }
  w.markOrderStatsUnavailable();
  for(const level of [1,2]) assert.equal(w.document.getElementById('number'+level+'OrdersCount').textContent,'—');
  await w.renderAdminOrders();
  for(const level of [1,2]) {
    assert.equal(w.document.getElementById('number'+level+'OrdersCount').textContent,'1');
    assert.equal(w.document.getElementById('number'+level+'OrdersCount').hasAttribute('aria-label'),false);
  }

  w.setOrderFilter('تحت الملاحظة');
  assert.equal(w.document.querySelectorAll('.ultra-card').length,1);
  w.setOrderFilter('رقم 1');
  w.document.getElementById('searchInput').value = 'طلب 1'; w.filterOrders();
  assert.equal(w.document.querySelectorAll('.ultra-card').length,1);
  assert.equal(w.document.querySelector('.ultra-card select').value,'رقم 1');
  assert.equal(w.document.documentElement.dir,'rtl');
  await flush();
  dom.window.close();
  console.log('Independent numbered statuses PASS: dropdown-only controls, authenticated bound PATCH, reload, preserved notes, matching KPI cards and click filters, exact filters, denial and public status.');
})().catch(error=>{dom.window.close();console.error(error);process.exitCode=1;});
