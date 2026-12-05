const fs=require('node:fs'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8');
const flush=()=>new Promise(r=>setImmediate(r));
function setup({mirror='reject', qrFails=false, databaseFails=false, hold=false}={}) {
 const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://preview.example.test'}),w=dom.window,d=w.document;
 const values={fullName:'طلب تجريبي',phone:'0550000001',phone2:'0660000002',nid:'298765432109876543',dahabiaInput:'62807040',expiry:'12/30'};
 Object.entries(values).forEach(([id,v])=>{(d.getElementById(id)||d.querySelector(`[name="${id}"]`)).value=v;});
 d.getElementById('brandSelect').value='Iris';d.getElementById('quantitySelect').value='2';
 const size=d.querySelector('[name="size"]');size.innerHTML='<option value="205/55 R16">205/55 R16</option>';
 for(const id of ['wilaya','baladiya'])d.getElementById(id).innerHTML='<option value="16">الجزائر</option>';
 const form=d.getElementById('naftalForm');form.reportValidity=()=>true;
 const modal=d.getElementById('orderSuccessDialog');modal.showModal=()=>modal.setAttribute('open','');
 const calls=[];let release;
 w.fetch=async(url,opts)=>{
  if(url==='/api/maintenance-status')return {ok:true};
  calls.push({url,opts});
  if(url.startsWith('https://formcarry')) {
   if(mirror==='reject')throw new Error('CORS/network');
   if(mirror==='hang')return new Promise(()=>{});
   return {ok:false,status:429};
  }
  if(hold)await new Promise(r=>{release=r;});
  if(databaseFails){databaseFails=false;throw new Error('Lost response');}
  return {ok:true,json:async()=>({id:JSON.parse(opts.body).orderNumber,sharePath:null})};
 };
 w.OrderQR={mount:async()=>{if(qrFails)throw new Error('QR failed');}};
 w.eval(fs.readFileSync('form-submission.js','utf8'));
 const submit=()=>form.dispatchEvent(new w.Event('submit',{cancelable:true}));
 return {dom,w,d,calls,modal,submit,release:()=>release()};
}
(async()=>{
 for(const mirror of ['reject','hang','429']) {
  const t=setup({mirror,qrFails:true});t.submit();await flush();await flush();
  assert.ok(t.modal.hasAttribute('open'),'Receipt must open even if secondary delivery fails or hangs');
  assert.equal(t.d.getElementById('submissionError').hidden,true);
  assert.equal(t.calls.filter(c=>c.url==='/api/orders').length,1);
  assert.equal(t.calls.filter(c=>c.url.startsWith('https://formcarry')).length,1);
  assert.equal(t.d.getElementById('successTireBrand').textContent,'Iris');
  assert.equal(t.d.getElementById('successCustomerPhone').textContent,'0550000001');
  assert.match(t.d.getElementById('successQR').textContent,/احتفظ/);
  t.dom.window.close();
 }
 const t=setup({hold:true});t.submit();t.submit();await flush();
 assert.equal(t.calls.length,1,'Double tap must issue just one database write');
 t.release();await flush();t.dom.window.close();
 const r=setup({databaseFails:true});r.submit();await flush();
 assert.ok(!r.modal.hasAttribute('open'));assert.equal(r.d.getElementById('submissionError').hidden,false);
 assert.equal(r.d.getElementById('fullName').value,'طلب تجريبي');
 assert.equal(r.calls.length,1,'Never mirror an unconfirmed order');
 r.submit();await flush();
 assert.equal(JSON.parse(r.calls[0].opts.body).orderNumber,JSON.parse(r.calls[1].opts.body).orderNumber,'Lost-response retry uses identical ID');
 assert.deepEqual(JSON.parse(r.calls[0].opts.body),JSON.parse(r.calls[1].opts.body));
 assert.ok(r.modal.hasAttribute('open'));r.dom.window.close();
 console.log('Single authoritative save PASS: double tap, failed/hanging/quota mirror, failed QR, lost-response retry, real summary and preserved form.');
})().catch(e=>{console.error(e);process.exitCode=1;});
