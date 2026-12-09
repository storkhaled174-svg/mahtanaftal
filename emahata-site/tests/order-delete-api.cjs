const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const id='NFT-2026-AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA';
let exists=true,queries=[];
const sql=async(parts,...values)=>{
 const text=parts.join('?');queries.push({text,values});
 assert.match(text,/^DELETE FROM mhatati_orders WHERE id = \? RETURNING id$/);
 assert.deepEqual(values,[id]);
 if(!exists)return[];exists=false;return[{id}];
};
const sandbox={module:{exports:{}},process:{env:{ADMIN_PASSWORD:'synthetic-only',DATABASE_URL:'mock-only'}},require:name=>name==='@neondatabase/serverless'?{neon:()=>sql}:require(name)};
vm.runInNewContext(fs.readFileSync('api/orders.js','utf8'),sandbox);
async function request(body,authorization='Bearer synthetic-only'){
 let status,data;const headers={};
 await sandbox.module.exports({method:'DELETE',headers:{authorization},body},{setHeader(k,v){headers[k]=v;},status(n){status=n;return this;},json(value){data=value;}});
 return{status,data,headers};
}
(async()=>{
 assert.equal((await request({id},'')).status,401);assert.equal(queries.length,0);
 assert.equal((await request({id:'invalid'})).status,400);assert.equal(queries.length,0);
 const deleted=await request({id});assert.equal(deleted.status,200);assert.equal(deleted.data.ok,true);assert.equal(exists,false);assert.equal(queries.length,1);assert.equal(deleted.headers['Cache-Control'],'no-store');
 assert.equal((await request({id})).status,404);
 console.log('Delete API PASS: authenticated parameterized permanent row deletion, invalid ID rejection, missing row and no-store contract.');
})().catch(error=>{console.error(error);process.exitCode=1;});
