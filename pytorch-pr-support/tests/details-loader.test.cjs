const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const name='pr-100-199-000.0123456789abcdef.js';
function fixture(){
  const context={window:{}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../details-loader.js'),'utf8'),context);
  const rows=[{pr_number:101,title:'first',ci_status:''},{pr_number:102,title:'second',ci_status:'是'}];
  const payload={schema_version:2,records:rows.map(r=>({...r,detail_chunk:name})),detail_chunks:{[name]:{url:`details/${name}`,record_count:2}}};
  return {create:context.window.createDashboardDetailsLoader,payload,rows};
}
test('loading is lazy, shared by concurrent clicks and cached',async()=>{
  const f=fixture();let calls=0;
  const get=f.create(f.payload,async()=>{calls++;return f.rows.map(r=>({...r,ci_analysis:{cases:['preserved']}}));});
  assert.equal(calls,0);
  const [a,b]=await Promise.all([get(101),get(102)]);
  assert.equal(calls,1);assert.deepEqual(a.ci_analysis.cases,['preserved']);assert.equal(b.title,'second');
  assert.equal(await get(101),a);assert.equal(calls,1);
});
test('failed network can retry without poisoning cache',async()=>{
  const f=fixture();let calls=0;
  const get=f.create(f.payload,async()=>{if(++calls===1)throw Error('offline');return f.rows;});
  await assert.rejects(get(101),/offline/);assert.equal((await get(101)).title,'first');assert.equal(calls,2);
});
test('incomplete, duplicate or inconsistent chunks never render as missing tests',async()=>{
  for(const modify of [r=>r.slice(0,1),r=>[r[0],r[0]],r=>[{...r[0],title:'stale'},r[1]]]){
    const f=fixture();await assert.rejects(f.create(f.payload,async()=>modify(f.rows))(101));
  }
});
test('unsafe detail URLs refused before script loading',async()=>{
  const f=fixture();let calls=0;f.payload.detail_chunks[name].url='https://other.example/steal.js';
  await assert.rejects(f.create(f.payload,async()=>{calls++;})(101));assert.equal(calls,0);
});
test('legacy complete records need no network',async()=>{
  const f=fixture();let calls=0;
  const get=f.create({records:f.rows},async()=>{calls++;});
  assert.equal((await get(101)).title,'first');assert.equal(calls,0);
});
