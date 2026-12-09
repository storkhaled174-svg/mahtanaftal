const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8');
const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://preview.example.test'}),w=dom.window,d=w.document;
w.HTMLDialogElement.prototype.showModal=function(){assert.equal(this.open,false);this.open=true;};
w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
w.eval([...d.scripts].find(s=>s.textContent.includes('let allOrders =')).textContent+'\nwindow.login=()=>{adminPassword="synthetic";};');
w.HTMLElement.prototype.scrollIntoView=function(){};
const row={id:'NFT-2026-AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA',fullName:'طلب تجريبي طويل',phone1:'0550000001',phone2:'0660000002',status:'جديد',wilaya:'الجزائر',baladiya:'باب الزوار',brand:'Iris',size:'205/55 R16',quantity:'2',nid:'298765432109876543',dahabia:'6280704000000000',expiry:'12/30',notes:'<img src=x onerror=alert(1)>',customStatus:'ملاحظة تجريبية',date:'2026-12-09T23:15:00Z',displayNumber:'1'};
let rows=[row,{...row,id:'other',fullName:'الطلب الثاني',phone1:'0770000003',customStatus:'ملاحظة أخرى',displayNumber:'2'}];
let reads=0,writes=0,fail=false,release,wait=false;
w.fetch=async(url,options={})=>{
 if(url.includes('visitors'))return {ok:true,json:async()=>({total:0,today:0})};
 if(options.method){writes++;const patch=JSON.parse(options.body);if(wait)await new Promise(resolve=>release=resolve);if(!fail)rows=rows.map(r=>r.id===patch.id?{...r,...patch}:r);return {ok:!fail,status:fail?503:200};}
 reads++;return {ok:true,json:async()=>({orders:structuredClone(rows),stats:{total:2,users:2,completed:0,cancelled:0}})};
};
const alerts=[];w.alert=message=>alerts.push(message);
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const panel=()=>d.getElementById('adminDetails');
const input=()=>d.querySelector('#adminDetailActions .custom-status-input');
const field=key=>d.querySelector(`[data-detail-field="${key}"]`);
(async()=>{
 w.login();await w.renderAdminOrders();
 const cards=[...d.querySelectorAll('.ultra-card')], first=cards[0];
 assert.equal(d.querySelectorAll('#ordersContainer .order-detail,#ordersContainer .custom-status-input,#ordersContainer .order-collapse').length,0,'List only mounts summary controls');
 const beforeReads=reads,beforeWrites=writes;
 first.querySelector('.order-open-details').click();
 assert.equal(panel().open,true);
 assert.equal(d.querySelectorAll('dialog[open]').length,1);
 for(const key of ['fullName','phone1','phone2','wilaya','baladiya','brand','size','quantity','nid','dahabia','expiry','notes','customStatus'])assert.ok(field(key).textContent.includes(row[key]),key);
 assert.equal(d.querySelector('#adminDetailContent img'),null,'Customer text cannot inject markup');
 assert.equal(field('date').textContent.includes('2026'),true);
 assert.equal(field('phone1').querySelector('dd span').dir,'ltr');
 assert.equal(d.querySelectorAll('#adminDetailActions a[href^="tel:"]').length,2);
 assert.equal(d.querySelectorAll('#adminDetailActions a[href^="https://wa.me/"]').length,2);
 assert.equal(d.querySelector('#adminDetailActions a[href^="https://wa.me/"]').rel,'noopener noreferrer');
 assert.equal(d.getElementById('adminDetailPrevious').disabled,true);
 // Each copy button reads its own value and leaves every other button alone.
 let copied='';Object.defineProperty(w,'isSecureContext',{value:true});
 Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>{copied=text;}},configurable:true});
 const copyButtons=['phone1','phone2','dahabia','nid'].map(key=>field(key).querySelector('button'));
 for(const [index,key]of ['phone1','phone2','dahabia','nid'].entries()){
  copyButtons[index].click();await flush();assert.equal(copied,row[key]);assert.equal(copyButtons[index].dataset.feedback,'success');
 }
 const summary=d.querySelector('.copy-order-summary');summary.click();await flush();
 for(const key of ['fullName','phone1','phone2','nid','dahabia','notes','expiry','customStatus'])assert.ok(copied.includes(row[key]),key);
 assert.ok(copied.includes('تاريخ الطلب بتوقيت الجزائر'));
 assert.equal(reads,beforeReads);assert.equal(writes,beforeWrites,'Opening, navigating and copying never save or fetch');
 // Scroll/drafts are keyed by the selected order, not the modal's position in the list.
 input().value='مسودة أولى';input().dispatchEvent(new w.Event('input'));
 panel().scrollTop=200;
 d.getElementById('adminDetailNext').click();
 assert.equal(input().value,'ملاحظة أخرى');
 assert.equal(panel().scrollTop,0);
 input().value='مسودة ثانية';input().dispatchEvent(new w.Event('input'));
 d.getElementById('adminDetailPrevious').click();
 assert.equal(input().value,'مسودة أولى');assert.equal(panel().scrollTop,200);
 assert.equal(d.querySelectorAll('.ultra-card')[0],first);
 const activeInput=input();rows[1].status='رقم 2';await w.renderAdminOrders();
 assert.equal(input(),activeInput,'Polling never replaces a focused editor');assert.equal(input().value,'مسودة أولى');
 // Explicit save updates the right order only, retaining the other draft.
 input().dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await flush();await flush();
 assert.equal(rows[0].customStatus,'مسودة أولى');assert.equal(rows[1].customStatus,'ملاحظة أخرى');
 assert.equal(field('customStatus').textContent.includes('مسودة أولى'),true);
 assert.equal(d.querySelector('.custom-status-feedback').textContent,'تم حفظ الملاحظة');
 d.getElementById('adminDetailNext').click();assert.equal(input().value,'مسودة ثانية');
 // A failed note write keeps the draft and enables retry without changing another order.
 fail=true;d.querySelector('#adminDetailActions .status-control>button[data-order-action]').click();await flush();await flush();
 assert.equal(rows[1].customStatus,'ملاحظة أخرى');assert.equal(input().value,'مسودة ثانية');assert.equal(input().disabled,false);assert.equal(alerts.length,1);
 fail=false;
 // Pending writes may complete after navigating to a different order, never patching its panel.
 wait=true;input().dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter'}));await flush();
 d.getElementById('adminDetailPrevious').click();assert.equal(input().value,'مسودة أولى');
 release();await flush();await flush();wait=false;
 assert.equal(rows[1].customStatus,'مسودة ثانية');assert.equal(field('fullName').textContent.includes(row.fullName),true);
 // Quick custom statuses remain available inside the detail panel.
 const tag=[...d.querySelectorAll('#adminDetailActions .quick-tag')].find(b=>b.textContent==='50%');tag.click();await flush();await flush();
 assert.equal(rows[0].customStatus,'50%');assert.equal(rows[1].customStatus,'مسودة ثانية');
 // Removing a note must not leave the same panel permanently in saving=true.
 d.querySelector('#adminDetailActions [aria-label="إزالة الملاحظة"]').click();await flush();await flush();
 assert.equal(rows[0].customStatus,'');
 input().value='بعد الإزالة';input().dispatchEvent(new w.Event('input'));
 input().dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter'}));await flush();await flush();
 assert.equal(rows[0].customStatus,'بعد الإزالة');
 // Reopen a pending order: all its controls unlock after the request settles.
 wait=true;const pending=w.mutateOrder('PATCH',rows[0],{customStatus:'حفظ جار'});await flush();
 d.getElementById('adminDetailNext').click();d.getElementById('adminDetailPrevious').click();
 assert.equal([...d.querySelectorAll('#adminDetailActions .quick-tag')].every(button=>button.disabled),true);
 release();await pending;wait=false;
 assert.equal([...d.querySelectorAll('#adminDetailActions .quick-tag')].every(button=>!button.disabled),true);
 // Fallback copy must live inside the top-layer dialog (body is inert while modal).
 Object.defineProperty(w.navigator,'clipboard',{value:undefined});
 d.execCommand=command=>{assert.equal(command,'copy');const area=panel().querySelector('textarea');assert.ok(area);copied=area.value;return true;};
 field('phone1').querySelector('button').click();await flush();assert.equal(copied,row.phone1);assert.equal(panel().querySelector('textarea'),null);
 const currentCard=d.querySelector('.ultra-card');panel().close();
 assert.equal(d.getElementById('adminDetailContent').children.length,0,'Close removes sensitive detail DOM');
 assert.equal(d.querySelector('.ultra-card'),currentCard,'Closing does not remount the list');
 currentCard.querySelector('.order-open-details').click();assert.equal(input().value,'حفظ جار');
 assert.equal(d.querySelector('.ultra-card'),currentCard);
 // The final cascade keeps important counters/custom categories and page controls high contrast.
 for(const id of ['todayRegistrationsCount','pendingOrdersCount','completedOrdersCount'])assert.equal(w.getComputedStyle(d.getElementById(id)).color,'rgb(255, 255, 255)',id);
 assert.equal(w.getComputedStyle(d.querySelector('.orders-pagination')).backgroundColor,'rgb(17, 17, 17)');
 assert.equal(w.getComputedStyle(d.getElementById('adminDetails')).color,'rgb(255, 255, 255)');
 // All monochrome presentation rules are scoped; there are no public form/header selectors.
 const css=d.getElementById('admin-monochrome-details').textContent;
 assert.ok(!css.includes('backdrop-filter:blur'));assert.ok(css.includes('color:#fff'));assert.ok(css.includes('background:#080808'));
 for(const rule of [...d.getElementById('admin-monochrome-details').sheet.cssRules]){
  const rules=rule.cssRules?[...rule.cssRules]:[rule];
  for(const inner of rules)if(inner.selectorText)for(const selector of inner.selectorText.split(','))assert.ok(/^#admin(?:Modal|Details|Detail)/.test(selector.trim()),selector);
 }
 // A QR result for an older panel cannot mount into the current order.
 const fetch=w.fetch;let releaseQR,mounts=0;
 w.OrderQR={mount:async()=>{mounts++;}};
 w.fetch=async(url,options)=>url==='/api/order-share'?new Promise(resolve=>{releaseQR=()=>resolve({ok:true,json:async()=>({sharePath:'/order#synthetic'})});}):fetch(url,options);
 [...d.querySelectorAll('#adminDetailActions>button')].find(button=>button.textContent==='QR / بطاقة الطلبية').click();await flush();
 d.getElementById('adminDetailNext').click();releaseQR();await flush();await flush();assert.equal(mounts,0);
 console.log('Detail modal PASS: lazy summaries, all fields, safe text, independent copy/feedback/fallback, summary, calls/messages, navigation/scroll/drafts, polling, note save/failure/async isolation, quick tags, unchanged list nodes, scoped monochrome styles.');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>w.close());
