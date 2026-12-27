const fs=require('node:fs'),assert=require('node:assert/strict'),cp=require('node:child_process'),{JSDOM}=require('jsdom');
const html=require('./helpers/public-baseline.cjs')(fs.readFileSync('index.html','utf8'));
const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://test.example'}),w=dom.window,d=w.document;
w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
w.eval([...d.scripts].find(s=>s.textContent.includes('let allOrders =')).textContent+'\nwindow.login=()=>{adminPassword="synthetic";};');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const el=id=>d.getElementById(id),click=id=>el(id).click();
let rows=[],writes=[],release,readRelease,holdReads=false;
const alerts=[];w.alert=text=>alerts.push(text);w.confirm=()=>{throw new Error('Detail deletion must use the inline confirmation');};
w.fetch=async(url,options={})=>{
 if(url.includes('visitors'))return{ok:true,json:async()=>({total:0,today:0})};
 if(options.method){
  const body=JSON.parse(options.body);writes.push({method:options.method,body});
  const ok=await new Promise(resolve=>release=resolve);
  if(ok)rows=rows.filter(row=>row.id!==body.id);
  return{ok,status:ok?200:503};
 }
 if(holdReads)await new Promise(resolve=>readRelease=resolve);
 return{ok:true,json:async()=>({orders:structuredClone(rows),stats:{total:rows.length,users:rows.length,completed:0,cancelled:0}})};
};
const seed=async(n=23)=>{rows=Array.from({length:n},(_,i)=>({id:'synthetic-'+i,fullName:'تجريبي '+i,displayNumber:'NFT-'+(i+1),status:i%2?'رقم 1':'جديد',phone1:'0550000001'}));await w.renderAdminOrders();};
const open=id=>w.showOrderDetails(rows.find(row=>row.id===id));
const selected=()=>el('admin-detail-value-fullName')?.textContent;
const startDelete=async()=>{click('adminDetailDelete');click('adminDetailConfirmDelete');await tick();};
(async()=>{
 w.login();await seed();open('synthetic-0');
 assert.equal(el('adminDetailDelete').textContent,'حذف الطلب');
 click('adminDetailDelete');assert.equal(el('adminDetailDeleteConfirmation').hidden,false);assert.equal(writes.length,0);
 assert.equal(d.activeElement,el('adminDetailCancelDelete'),'Safe default focus');
 click('adminDetailCancelDelete');assert.equal(writes.length,0);assert.equal(el('adminDetailDeleteConfirmation').hidden,true);
 await startDelete();assert.equal(writes.length,1);assert.equal(el('adminDetailDelete').disabled,true);assert.equal(el('adminDetailConfirmDelete').disabled,true);
 click('adminDetailConfirmDelete');click('adminDetailDelete');assert.equal(writes.length,1,'No duplicate DELETE');
 assert.equal(selected(),'تجريبي 0','No optimistic destruction before database success');
 release(false);await tick();await tick();assert.equal(selected(),'تجريبي 0');assert.equal(rows.length,23);assert.equal(alerts.length,1);assert.equal(el('adminDetailDelete').disabled,false);
 // Local UI must update before the subsequent dashboard reconciliation finishes.
 await startDelete();holdReads=true;release(true);await tick();
 assert.equal(selected(),'تجريبي 1');assert.equal(el('adminDetailPosition').textContent,'1 من 22');
 assert.equal(d.querySelector('[data-order-id="synthetic-0"]'),null);
 assert.ok(d.querySelector('.pagination-summary').textContent.includes('22'));
 assert.equal(el('adminDetailDeleteConfirmation').hidden,true);assert.equal(writes[1].method,'DELETE');assert.deepEqual(writes[1].body,{id:'synthetic-0'});
 holdReads=false;readRelease();await tick();await tick();
 // Last row on the last page selects its predecessor and clamps the page.
 open('synthetic-22');await startDelete();release(true);await tick();await tick();
 assert.equal(selected(),'تجريبي 21');assert.equal(el('adminDetailPosition').textContent,'21 من 21');assert.equal(d.querySelector('[aria-current="page"]').textContent,'3');
 open('synthetic-21');await startDelete();release(true);await tick();await tick();
 assert.equal(selected(),'تجريبي 20');assert.equal(el('adminDetailPosition').textContent,'20 من 20');assert.equal(d.querySelector('[aria-current="page"]').textContent,'2','Empty last page is removed');
 // Deletion at a page boundary follows the successor, including its page.
 open('synthetic-10');await startDelete();release(true);await tick();await tick();
 assert.equal(selected(),'تجريبي 11');assert.equal(d.querySelector('[aria-current="page"]').textContent,'1');
 open('synthetic-11');await startDelete();release(true);await tick();await tick();
 assert.equal(selected(),'تجريبي 12');assert.equal(d.querySelector('[aria-current="page"]').textContent,'1');
 // Confirmation never follows navigation to another order.
 click('adminDetailDelete');w.navigateOrderDetails(1);assert.equal(el('adminDetailDeleteConfirmation').hidden,true);
 const before=writes.length;click('adminDetailConfirmDelete');assert.equal(writes.length,before);
 // A delayed write must not steal selection from a different order.
 open('synthetic-2');await startDelete();open('synthetic-4');release(true);await tick();await tick();assert.equal(selected(),'تجريبي 4');
 // Single matching row closes the dialog even if other categories still contain orders.
 w.setOrderFilter('رقم 1');el('searchInput').value='تجريبي 3';w.resetOrderPage();open('synthetic-3');await startDelete();release(true);await tick();await tick();
 assert.equal(el('adminDetails').open,false);assert.equal(d.querySelector('[aria-current="page"]').textContent,'1');
 assert.ok(el('filteredCountText').textContent.endsWith('0'));assert.ok(rows.length>0);
 w.setOrderFilter('all');el('searchInput').value='';w.resetOrderPage();await seed(1);open('synthetic-0');await startDelete();release(true);await tick();await tick();
 assert.equal(rows.length,0);assert.equal(el('adminDetails').open,false);assert.ok(d.querySelector('.pagination-summary').textContent.includes('0'));
 // Public page, registration, list markup and all unrelated scripts/styles are unchanged.
 const previous=cp.execFileSync('git',['show','377da22abc1db59e2f5b29f08423ba0ab1e1c44c:emahata-site/index.html'],{encoding:'utf8'});
 const normalize=text=>{const doc=new JSDOM(text).window.document;doc.querySelector('#adminDetails').remove();for(const id of ['admin-compact-detail-layout','admin-light-blue-theme'])doc.getElementById(id).remove();[...doc.scripts].find(s=>s.textContent.includes('let allOrders =')).remove();return doc.documentElement.outerHTML;};
 assert.equal(normalize(html),normalize(previous));
 for(const id of ['admin-compact-detail-layout'])for(const rule of d.getElementById(id).sheet.cssRules)for(const inner of rule.cssRules?[...rule.cssRules]:[rule])if(inner.selectorText)for(const selector of inner.selectorText.split(','))assert.ok(selector.trim().startsWith('#adminDetails'));
 assert.equal(w.getComputedStyle(el('adminDetailDelete')).backgroundColor,'rgb(185, 28, 28)');
 assert.equal(w.getComputedStyle(el('adminDetailDelete')).color,'rgb(255, 255, 255)');
 console.log('Detail delete PASS: cancel, explicit confirm, duplicate guard, failure retention, immediate local update, next/previous/empty, paging/filter, navigation during pending write, public DOM unchanged.');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>w.close());
