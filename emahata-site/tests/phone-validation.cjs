const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const html=require('./helpers/public-baseline.cjs')(fs.readFileSync('index.html','utf8'));
const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://preview.example.test'}),w=dom.window,d=w.document;
w.eval(fs.readFileSync('phone-validation.js','utf8'));
w.eval(fs.readFileSync('form-submission.js','utf8'));
let requests=0;w.fetch=async()=>{requests++;throw new Error('Unexpected network');};
const invalid=['','0','051234567','05123456789','+213551234567','05 1234567','05-1234567','05abcdefgh','٠٥١٢٣٤٥٦٧٨','０５１２３４５６７８',' 0512345678','0512345678 ',...['00','01','02','03','04','08','09','15','25','99'].map(p=>p+'12345678')];
const valid=['0500000000','0599999999','0600000000','0699999999','0700000000','0799999999'];
for(const id of ['phone1','phone2']) {
 const input=d.getElementById(id),error=d.getElementById(id+'Error');
 assert.equal(input.inputMode,'numeric');assert.equal(input.maxLength,10);assert.equal(input.minLength,10);
 assert.equal(input.pattern,'^(05|06|07)[0-9]{8}$');assert.equal(input.getAttribute('aria-describedby'),error.id);
 assert.equal(d.querySelector(`label[for="${id}"]`).control,input);
 for(const value of invalid) {
  d.getElementById(id==='phone1'?'phone2':'phone1').value='0550000001';
  input.value=value;input.dispatchEvent(new w.Event('input'));
  assert.equal(input.getAttribute('aria-invalid'),'true',value);
  assert.equal(error.hidden,false);assert.match(input.validationMessage,/05 أو 06 أو 07/);
  assert.equal(w.validateRegistrationPhones(),false);
  const before=requests;
  d.getElementById('naftalForm').dispatchEvent(new w.Event('submit',{cancelable:true}));
  assert.equal(requests,before,'Invalid phones must stop all requests');
 }
 for(const value of valid) {
  input.value=value;input.dispatchEvent(new w.Event('input'));
  assert.equal(input.validationMessage,'');assert.equal(input.validity.valid,true);
  assert.equal(error.hidden,true);assert.equal(input.getAttribute('aria-invalid'),'false');
 }
 input.value='0212345678';input.dispatchEvent(new w.Event('invalid'));
 assert.equal(error.hidden,false,'Native invalid must show inline error even before submit fires');
 d.getElementById('naftalForm').reset();assert.equal(error.hidden,true);assert.equal(input.validity.customError,false);
}
// Server: reject bypasses with a field-specific Arabic error before any SQL;
// accept all allowed prefixes through the existing idempotent registration API.
let sqlCalls=0;
const moduleStub={exports:{}};
vm.runInNewContext(fs.readFileSync('api/orders.js','utf8'),{module:moduleStub,process:{env:{DATABASE_URL:'postgres://test.invalid/test'}},console,require:name=>name==='../lib/registration-protection'?{verify:async()=>({ipHash:'test'}),save:async sql=>({inserted_id:(await sql`INSERT test`)[0].id})}:name==='@neondatabase/serverless'?{neon:()=>async()=>{sqlCalls++;return [{id:'test'}];}}:name==='../lib/order-share'?{sharePath:()=>null}:require(name)});
const base={fullName:'طلب تجريبي',phone1:'0550000001',phone2:'0660000002',wilaya:'الجزائر',baladiya:'باب الزوار',brand:'Iris',size:'205/55 R16',quantity:'2',nid:'298765432109876543',dahabia:'62807040',expiry:'12/30',orderNumber:'NFT-2026-AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA'};
async function request(body) {
 const res={setHeader(){},status(n){this.code=n;return this;},json(b){this.body=b;}};
 await moduleStub.exports({method:'POST',headers:{},body},res);return res;
}
(async()=>{
 for(const field of ['phone1','phone2']) {
  for(const value of [...invalid,null,1234567890,{},['0550000001']]) {
   const before=sqlCalls,r=await request({...base,[field]:value});
   assert.equal(r.code,400,JSON.stringify(value));assert.equal(r.body.field,field);assert.match(r.body.error,/10 أرقام/);assert.equal(sqlCalls,before);
  }
  for(const value of valid)assert.equal((await request({...base,[field]:value})).code,201);
 }
 // Public markup stays unchanged apart from the requested phone controls.
 // Administration changes are covered by admin-isolation.cjs.
 const cp=require('node:child_process');
 const baseline=cp.execFileSync('git',['show','a835e82fa88f80d85a0cbb6c4b85b2d20aaba053:emahata-site/index.html'],{encoding:'utf8'});
 const expected=new JSDOM(baseline),current=new JSDOM(html);
 for(const id of ['phone1','phone2'])current.window.document.getElementById(id).parentElement.replaceWith(expected.window.document.getElementById(id).parentElement.cloneNode(true));
 current.window.document.querySelector('script[src="phone-validation.js"]').remove();
 for (const dom of [expected,current]) {
  dom.window.document.querySelectorAll('#adminModal,#adminDetails,#adminPasswordDialog,style#admin-isolated-performance,style#admin-monochrome-details,style#admin-compact-detail-layout,style#admin-light-blue-theme').forEach(el=>el.remove());
  [...dom.window.document.scripts].filter(el=>el.textContent.includes('let allOrders =')).forEach(el=>el.remove());
 }
 const normalized=dom=>dom.window.document.documentElement.outerHTML.replace(/\s+/g,' ').trim();
 assert.equal(normalized(current),normalized(expected),'Navigation and all other public markup unchanged');
 expected.window.close();current.window.close();w.close();
 console.log('Phones PASS: both fields, all prefixes, ASCII only, 10 digits, inline error/correction/reset, zero requests/SQL on rejection, accepted server writes, all other markup identical.');
})().catch(e=>{console.error(e);process.exitCode=1;});
