const fs=require('node:fs'),assert=require('node:assert/strict'),cp=require('node:child_process'),{JSDOM}=require('jsdom');
const html=require('./helpers/public-baseline.cjs')(fs.readFileSync('index.html','utf8'));
const base=cp.execFileSync('git',['show','6a3b3aae8c9a97bffb1593d5de9cf7cac72ac48b:emahata-site/index.html'],{encoding:'utf8'});
const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://test.example'}),w=dom.window,d=w.document;
w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
w.eval([...d.scripts].find(s=>s.textContent.includes('let allOrders =')).textContent+'\nwindow.login=()=>{adminPassword="synthetic";};');
const statuses=['جديد','تحت الملاحظة','رقم 1','رقم 2','مكتمل','ملغاة / خطأ'];
let rows=statuses.map((status,i)=>({id:'synthetic-'+i,fullName:'طلب تجريبي '+i,status,displayNumber:String(i+1),phone1:'0550000001',phone2:'0660000002'}));
let reads=0,writes=0,fail=false;
w.alert=()=>{};
w.fetch=async(url,opt={})=>{
 if(url.includes('visitors'))return {ok:true,json:async()=>({total:0,today:0})};
 if(opt.method){writes++;const patch=JSON.parse(opt.body);if(!fail)rows=rows.map(r=>r.id===patch.id?{...r,...patch}:r);return {ok:!fail,status:fail?503:200};}
 reads++;return {ok:true,json:async()=>({orders:structuredClone(rows),stats:{total:6,users:6,completed:1,cancelled:1}})};
};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
// Verify intended colors numerically, not just the existence of class names.
const rgb=hex=>hex.replace('#','').match(/../g).map(n=>parseInt(n,16));
const lum=hex=>rgb(hex).map(n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;}).reduce((a,n,i)=>a+n*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
const palettes=[['#92400e','#fffbeb','#d97706'],['#5b21b6','#f5f3ff','#7c3aed'],['#1e40af','#eff6ff','#2563eb'],['#155e75','#ecfeff','#0891b2'],['#065f46','#ecfdf5','#059669'],['#991b1b','#fef2f2','#dc2626']];
(async()=>{
 w.login();await w.renderAdminOrders();
 const ruleSheet=d.getElementById('admin-light-blue-theme').sheet;
 const rules=[...ruleSheet.cssRules];
 for(const rule of rules)if(rule.selectorText)for(const selector of rule.selectorText.split(','))assert.ok(/^#admin(?:Modal|Details)/.test(selector.trim()),selector);
 for(const [i,status]of statuses.entries()){
  const card=d.querySelector(`[data-order-id="synthetic-${i}"]`),badge=card.querySelector('.admin-status-pill');
  assert.equal(badge.dataset.status,status);assert.ok(badge.textContent);assert.equal(badge.children.length,0,'Status label is plain safe text');
  const paletteRule=rules.find(r=>r.selectorText?.includes(`[data-status="${status}"]`));assert.ok(paletteRule);
  const [ink,bg,dot]=palettes[i];
  assert.equal(paletteRule.style.getPropertyValue('--status-ink'),ink);
  assert.equal(paletteRule.style.getPropertyValue('--status-bg'),bg);
  assert.equal(paletteRule.style.getPropertyValue('--status-dot'),dot);
  assert.ok(contrast(ink,bg)>=4.5,status+' readable text');assert.ok(contrast(dot,bg)>=3,status+' visible dot');
  assert.ok(d.querySelector(`[data-order-filter="${status}"]`),'Each built-in category has an independently styled counter');
 }
 assert.equal(new Set(palettes.map(p=>p[2])).size,6,'Every status has a distinct dot');
 assert.ok(rules.some(r=>r.selectorText?.includes('.admin-status-pill::before')),'Dots are rendered by the badge pseudo element');
 const first=d.querySelector('.ultra-card');
 for(const [selector,bg,fg]of [['.admin-delete-order','rgb(185, 28, 28)','rgb(255, 255, 255)'],['.order-open-details','rgb(29, 78, 216)','rgb(255, 255, 255)'],['a[href^="tel:"]','rgb(236, 254, 255)','rgb(21, 94, 117)']]){
  const style=w.getComputedStyle(first.querySelector(selector));assert.equal(style.backgroundColor,bg,selector);assert.equal(style.color,fg,selector);assert.equal(style.opacity,'1');
 }
 assert.ok(contrast('#ffffff','#b91c1c')>=4.5);assert.ok(contrast('#ffffff','#1d4ed8')>=4.5);
 assert.equal(first.querySelector('.admin-delete-order').textContent,'حذف');assert.equal(first.querySelector('a[href^="tel:"]').textContent,'اتصال');
 assert.equal(w.getComputedStyle(d.getElementById('adminDetails')).backgroundColor,'rgb(255, 255, 255)');
 first.querySelector('.order-open-details').click();
 const selected=d.getElementById('admin-detail-value-status');assert.equal(selected.dataset.status,'جديد');
 const input=d.querySelector('#adminDetailActions input');input.value='مسودة مستقلة';input.dispatchEvent(new w.Event('input'));
 rows[0].status='رقم 2';await w.renderAdminOrders();
 assert.equal(d.getElementById('admin-detail-value-status'),selected,'A status color update keeps the same detail node');assert.equal(selected.dataset.status,'رقم 2');
 assert.equal(d.querySelector('#adminDetailActions input'),input);assert.equal(input.value,'مسودة مستقلة');
 const stable=d.querySelector('[data-order-id="synthetic-1"]');
 const select=d.querySelector('[data-order-id="synthetic-0"] select');select.value='مكتمل';select.dispatchEvent(new w.Event('change'));await flush();await flush();
 assert.equal(d.querySelector('[data-order-id="synthetic-0"] .admin-status-pill').dataset.status,'مكتمل');assert.equal(selected.dataset.status,'مكتمل');assert.equal(d.querySelector('[data-order-id="synthetic-1"]'),stable);
 fail=true;const retry=d.querySelector('[data-order-id="synthetic-0"] select');retry.value='ملغاة / خطأ';retry.dispatchEvent(new w.Event('change'));await flush();await flush();
 assert.equal(retry.value,'مكتمل');assert.equal(selected.dataset.status,'مكتمل','Failed writes do not present a new persisted state');
 const prior=writes;d.getElementById('adminDetailNext').click();assert.equal(writes,prior,'Color and navigation do not save drafts');
 d.getElementById('adminDetailPrevious').click();assert.equal(d.querySelector('#adminDetailActions input').value,'مسودة مستقلة');
 // Exact public markup/styles/non-admin scripts against the currently published source.
 function publicDOM(text){const doc=new JSDOM(text).window.document;doc.querySelectorAll('#adminModal,#adminDetails,#admin-light-blue-theme,#admin-compact-detail-layout').forEach(el=>el.remove());[...doc.scripts].filter(s=>s.textContent.includes('let allOrders =')).forEach(s=>s.remove());return doc.documentElement.outerHTML.replace(/>\s+</g,'><');}
 assert.equal(publicDOM(html),publicDOM(base),'Homepage, registration and navigation remain unchanged');
 // Preserve unrelated state/network/rendering methods. Deletion behavior is covered in admin-detail-delete.
 for(const [start,end]of [['function filterOrders()','const orderStatuses'],['function switchOrderView(','function setOrderFilter('],['async function loadAdminOrders()','async function refreshVisitorStats()']]){
  const extract=text=>text.slice(text.indexOf(start),text.indexOf(end));assert.equal(extract(html),extract(base),start);
 }
 console.log('Light theme PASS: six distinct status pills/dots, label+dot contrast, readable solid delete/open buttons, white dialog, persisted status synchronization, failure rollback, stable unrelated nodes/drafts, unchanged unrelated state/network methods and public DOM.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>w.close());
