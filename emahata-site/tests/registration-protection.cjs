const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {JSDOM}=require('jsdom');
const protection=require('../lib/registration-protection');
const env={TURNSTILE_SITE_KEY:'synthetic-site',TURNSTILE_SECRET_KEY:'synthetic-only',TURNSTILE_HOSTNAMES:'preview.example.test',DATABASE_URL:'postgres://synthetic.invalid/test'};
const req={headers:{'x-vercel-forwarded-for':'192.0.2.1'}};
const response=result=>async()=>({ok:true,json:async()=>result});
const valid={success:true,action:'registration',hostname:'preview.example.test'};
(async()=>{
 assert.equal((await protection.verify(req,{turnstileToken:'x'},{env:{},request:response(valid)})).status,503);
 for(const token of [null,{},'', 'x'.repeat(2049)])assert.equal((await protection.verify(req,{turnstileToken:token},{env,request:response(valid)})).status,403);
 for(const result of [{...valid,success:false},{...valid,action:'other'},{...valid,hostname:'attacker.test'}])assert.equal((await protection.verify(req,{turnstileToken:'x'},{env,request:response(result)})).status,403);
 assert.equal((await protection.verify({headers:{'cf-connecting-ip':'192.0.2.1'}},{turnstileToken:'x'},{env,request:response(valid)})).status,503);
 assert.equal((await protection.verify(req,{turnstileToken:'x'},{env,request:async()=>{throw new Error('offline');}})).status,503);
 let posted;
 const verified=await protection.verify(req,{turnstileToken:'x'},{env,request:async(url,opts)=>{assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');posted=JSON.parse(opts.body);return {ok:true,json:async()=>valid};}});
 assert.equal(posted.remoteip,'192.0.2.1');assert.match(verified.ipHash,/^[a-f0-9]{64}$/);assert.ok(!verified.ipHash.includes('192.0.2'));
 const db=new PGlite();
 try {
  await db.exec('CREATE TABLE mhatati_orders (id text PRIMARY KEY, data jsonb NOT NULL, order_sequence serial, created_at timestamptz NOT NULL DEFAULT now())');
  const queries=[];
  const sql={transaction:async(fn,options)=>{
   assert.equal(options.isolationLevel,'ReadCommitted');
   const statements=fn((strings,...params)=>({text:strings.reduce((s,v,i)=>s+(i?'$'+i:'')+v,''),params}));
   assert.match(statements[0].text,/pg_advisory_xact_lock/);
   queries.push(...statements);
   return db.transaction(async tx=>{const result=[];for(const s of statements)result.push((await tx.query(s.text,s.params)).rows);return result;});
  }};
  const make=i=>({id:`NFT-2026-${String(i).padStart(8,'0')}-AAAA-AAAA-AAAA-AAAAAAAAAAAA`,orderNumber:`NFT-2026-${String(i).padStart(8,'0')}-AAAA-AAAA-AAAA-AAAAAAAAAAAA`,date:'2026-12-27T12:00:00.000Z',fullName:'طلب تجريبي',phone1:'055000000'+i,phone2:'0660000002',wilaya:'الجزائر',baladiya:'باب الزوار',brand:'Iris',size:'205/55 R16',quantity:'2',nid:'29876543210987654'+i,dahabia:'62807040',expiry:'12/30',registrationIpHash:verified.ipHash,status:'جديد'});
  const first=make(1);
  assert.equal((await protection.save(sql,first)).inserted_id,first.id);
  assert.equal((await protection.save(sql,{...make(2),nid:first.nid})).duplicate,true);
  assert.equal((await protection.save(sql,{...make(2),phone1:first.phone1})).duplicate,true);
  for(let i=2;i<=5;i++)assert.ok((await protection.save(sql,make(i))).inserted_id);
  assert.equal((await protection.save(sql,make(6))).limited,true);
  assert.equal((await protection.save(sql,first)).previous.id,first.id,'Same ID survives at the limit for receipt retry');
  assert.ok((await protection.save(sql,{...make(6),registrationIpHash:'other-network'})).inserted_id);
  const parallel=await Promise.all([protection.save(sql,make(7)),protection.save(sql,make(8))]);
  assert.ok(parallel.every(r=>r.limited));
  const before=(await db.query('SELECT count(*)::int AS n FROM mhatati_orders')).rows[0].n;
  let verifier=async()=>verified;
  const moduleStub={exports:{}};
  vm.runInNewContext(fs.readFileSync('api/orders.js','utf8'),{module:moduleStub,process:{env},console,URL,require:name=>name==='@neondatabase/serverless'?{neon:()=>sql}:name==='../lib/registration-protection'?{verify:(...args)=>verifier(...args),save:protection.save}:name==='../lib/order-share'?{sharePath:()=>null}:require(name)});
  async function post(body){const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(body){this.body=body;return this;}};await moduleStub.exports({...req,method:'POST',body},res);return res;}
  verifier=async()=>({status:403,code:'BOT_CHECK_FAILED'});
  assert.equal((await post({...make(7),turnstileToken:'bad'})).code,403);
  assert.equal((await post('{invalid')).code,400);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM mhatati_orders')).rows[0].n,before);
  verifier=async()=>verified;
  const blocked=await post({...make(7),turnstileToken:'new'});assert.equal(blocked.code,429);assert.equal(blocked.headers['Retry-After'],'900');
  assert.equal((await post({...first,turnstileToken:'fresh',registrationIpHash:'spoofed'})).code,200);
  assert.equal((await post({...first,fullName:'اسم مختلف',turnstileToken:'fresh'})).code,409);
  await db.exec("UPDATE mhatati_orders SET created_at = now() - interval '25 hours'");
  const accepted=await post({...make(9),nid:first.nid,turnstileToken:'fresh',registrationIpHash:'spoofed',customStatus:'spoofed'});
  assert.equal(accepted.code,201);
  const stored=(await db.query('SELECT data FROM mhatati_orders WHERE id=$1',[make(9).id])).rows[0].data;
  assert.equal(stored.registrationIpHash,verified.ipHash);assert.ok(!('turnstileToken' in stored));assert.ok(!('customStatus' in stored));
  assert.ok(queries.every(s=>!s.text.includes(first.nid)),'All customer values are parameterized');
 } finally {await db.close();}
 // Exercise the actual client widget wrapper without any external network or records.
 for(const mode of ['success','config-failure','script-failure']) {
  const dom=new JSDOM(fs.readFileSync('index.html','utf8'),{runScripts:'outside-only',url:'https://preview.example.test'}),w=dom.window;
  let callbacks,resets=0,fetches=0;
  w.fetch=async()=>{fetches++;return {ok:mode!=='config-failure',json:async()=>({siteKey:'synthetic'})};};
  const append=w.document.head.appendChild.bind(w.document.head);
  w.document.head.appendChild=node=>{append(node);queueMicrotask(()=>mode==='script-failure'?node.onerror():node.onload());return node;};
  w.turnstile={render:(container,opts)=>{callbacks=opts;return 'widget';},reset:()=>{resets++;queueMicrotask(()=>callbacks.callback('fresh-token-'+resets));}};
  w.eval(fs.readFileSync('registration-protection.js','utf8'));
  if(mode==='success'){
   assert.equal(await w.RegistrationProtection.getToken(),'fresh-token-1');
   assert.equal(callbacks.action,'registration');assert.equal(callbacks['response-field'],false);
   w.RegistrationProtection.reset();await new Promise(r=>setImmediate(r));assert.equal(await w.RegistrationProtection.getToken(),'fresh-token-2');
   callbacks['expired-callback']();await new Promise(r=>setImmediate(r));assert.equal(await w.RegistrationProtection.getToken(),'fresh-token-3');
   assert.equal(fetches,1);
  } else {
   await assert.rejects(w.RegistrationProtection.getToken(),/اختبار الحماية/);
   await assert.rejects(w.RegistrationProtection.getToken(),/اختبار الحماية/);
   assert.equal(fetches,2,'Loading failure is retryable, never bypassed');
  }
  dom.window.close();
 }
 console.log('Protection PASS: Siteverify fail-closed/host/action/IP, real PostgreSQL policy SQL, limits/duplicates/expiry/idempotency/token stripping, widget load/retry/refresh.');
})().catch(error=>{console.error(error);process.exitCode=1;});
