const fs=require('node:fs'),cp=require('node:child_process'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const html=require('./helpers/public-baseline.cjs')(fs.readFileSync('index.html','utf8'));
const base=cp.execFileSync('git',['show','28e8a69619837aad7dbfd72fdeb49ec111fe838a:emahata-site/index.html'],{encoding:'utf8'});
const dom=new JSDOM(html),old=new JSDOM(base),w=dom.window,d=w.document;
// Non-admin runtime code stays byte-identical; admin presentation updates have dedicated behavior tests.
const publicScripts=doc=>[...doc.scripts].filter(s=>!s.textContent.includes('let allOrders =')).map(s=>s.outerHTML);
assert.deepEqual(publicScripts(d),publicScripts(old.window.document));
const style=d.getElementById('admin-compact-detail-layout');assert.ok(style);
for(const rule of [...style.sheet.cssRules]){
 for(const inner of rule.cssRules?[...rule.cssRules]:[rule]){
  if(inner.selectorText)for(const selector of inner.selectorText.split(','))assert.ok(selector.trim().startsWith('#adminDetails'),selector);
 }
}
const toolbar=d.querySelector('#adminDetails>.admin-detail-toolbar');
for(const id of ['adminDetailTitle','adminDetailPrevious','adminDetailPosition','adminDetailNext'])assert.ok(toolbar.contains(d.getElementById(id)),id);
assert.ok(toolbar.querySelector('[aria-label="إغلاق التفاصيل"]'));
assert.equal(w.getComputedStyle(toolbar).position,'sticky');
const workspace=d.querySelector('#adminDetails>.admin-detail-workspace');
assert.ok(workspace.contains(d.getElementById('adminDetailContent')));
assert.ok(workspace.contains(d.getElementById('adminDetailActions')));
assert.equal(w.getComputedStyle(workspace).gridTemplateColumns,'repeat(4,minmax(0,1fr))');
assert.equal(w.getComputedStyle(d.getElementById('adminDetailContent')).display,'contents');
assert.equal(w.getComputedStyle(d.getElementById('adminDetailActions')).display,'contents');
// Synthetic fields exercise cascade without introducing customer data or fetching APIs.
for(const key of ['fullName','sequence','phone1','phone2','nid','date','notes']){
 const box=d.createElement('div');box.className='order-detail';box.dataset.detailField=key;
 const label=d.createElement('dt'),value=d.createElement('dd');label.textContent=key;value.textContent='قيمة تجريبية طويلة 123456789012345678';box.append(label,value);d.getElementById('adminDetailContent').append(box);
 assert.equal(w.getComputedStyle(value).color,'rgb(15, 23, 42)');
 assert.equal(w.getComputedStyle(label).color,'rgb(71, 85, 105)');
 assert.equal(w.getComputedStyle(box).padding,'6px 8px');
}
const status=d.createElement('div');status.className='status-control';d.getElementById('adminDetailActions').append(status);
assert.equal(w.getComputedStyle(status).order,'2');
assert.equal(w.getComputedStyle(d.querySelector('[data-detail-field="nid"]')).order,'3');
assert.ok(style.textContent.includes('repeat(2,minmax(0,1fr))'),'Mobile keeps two columns, not a tall one-column stack');
assert.ok(!style.textContent.includes('text-overflow:ellipsis'));
assert.ok(!style.textContent.includes('max-height:0'));
assert.ok(!style.textContent.includes('animation:'));
// Outside the dialog and its new strictly scoped style, HTML is exactly production's HTML.
const normalize=doc=>{
 doc.getElementById('adminDetails').remove();
 doc.getElementById('admin-compact-detail-layout')?.remove();
 doc.getElementById('admin-light-blue-theme')?.remove();
 [...doc.scripts].filter(s=>s.textContent.includes('let allOrders =')).forEach(s=>s.remove());
 return doc.documentElement.outerHTML.replace(/>\s+</g,'><');
};
assert.equal(normalize(d),normalize(old.window.document),'Public homepage, customer form, header, list and other styles must stay unchanged');
assert.equal(cp.execFileSync('git',['diff','28e8a69619837aad7dbfd72fdeb49ec111fe838a','--','api','visitor-tracking.js',':(exclude)api/orders.js',':(exclude)api/registration-config.js'],{encoding:'utf8'}),'');
w.close();old.window.close();console.log('Compact dialog PASS: unchanged public scripts/DOM, scoped layout, sticky toolbar/navigation/close, four/two-column grids, early status/editor, readable dense fields, no clipping or new animation.');
