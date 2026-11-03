import test from 'node:test';import assert from 'node:assert/strict';import {createLocalServer} from '../server.mjs';import {initialState} from '../state.mjs';import {publicCard} from '../catalog.mjs';
async function withServer(run,engine){const s=await createLocalServer({engine,clock:()=>new Date('2026-11-03T16:00Z')});await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve);});const root='http://127.0.0.1:'+s.address().port;try{await run(root);}finally{s.closeAllConnections();await new Promise(resolve=>s.close(resolve));}}
test('local HTTP conversation, no client state/token/key exposure, guards and reset isolated from DB',()=>withServer(async root=>{
 const status=await fetch(root+'/api/status');assert.equal(status.status,200);const cookie=status.headers.get('set-cookie').split(';')[0];assert.match(status.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);assert.equal((await status.json()).mode,'fixtures');
 const headers={'Content-Type':'application/json',origin:root,cookie};
 let r=await fetch(root+'/api/turn',{method:'POST',headers,body:JSON.stringify({question:'Un plan en Ponce con mi pareja e hijas el próximo weekend',requestId:'test-turn-0001'})});let data=await r.json();assert.equal(r.status,200);assert.ok(data.verified);assert.ok(!data.state);assert.ok(data.message);assert.equal(data.metrics.providerReportedTokenCostUSD,0);
 r=await fetch(root+'/api/turn',{method:'POST',headers:{...headers,origin:'https://evil.example'},body:'{}'});assert.equal(r.status,403);
 r=await fetch(root+'/api/turn',{method:'POST',headers,body:JSON.stringify({question:'Hola',requestId:'test-turn-0002',state:{destination:'private'}})});assert.equal(r.status,400);
 r=await fetch(root+'/api/turn',{method:'POST',headers,body:'x'.repeat(5000)});assert.equal(r.status,413);
 r=await fetch(root+'/.env');assert.equal(r.status,404);
 r=await fetch(root+'/');assert.match(r.headers.get('content-security-policy'),/script-src 'self'/);assert.match(await r.text(),/sin OpenAI/);
 const other=await fetch(root+'/api/status');assert.equal((await other.json()).turn,0);
 r=await fetch(root+'/api/reset',{method:'POST',headers:{origin:root,cookie}});assert.equal(r.status,200);r=await fetch(root+'/api/status',{headers:{cookie}});assert.equal((await r.json()).turn,0);
}));
test('same request ID is idempotent; conflicting content or parallel new turn cannot duplicate model work',()=>{
 let calls=0,release;const gate=new Promise(resolve=>{release=resolve;});let started;const start=new Promise(resolve=>{started=resolve;});
 const engine={async turn(state){calls++;started();await gate;return {message:'fixture',cards:[],sources:[],state:{...state,turn:state.turn+1},mode:'fixtures'};}};
 return withServer(async root=>{
  const status=await fetch(root+'/api/status'),cookie=status.headers.get('set-cookie').split(';')[0],headers={'Content-Type':'application/json',origin:root,cookie};
  const send=(q,id)=>fetch(root+'/api/turn',{method:'POST',headers,body:JSON.stringify({question:q,requestId:id})});
  const first=send('Hola','same-id-0001');await start;const duplicate=send('Hola','same-id-0001');
  const conflict=await send('Otra cosa','same-id-0001');assert.equal(conflict.status,409);const concurrent=await send('Hola','other-id-0002');assert.equal(concurrent.status,409);release();
  assert.equal((await first).status,200);assert.equal((await duplicate).status,200);assert.equal(calls,1);
 },engine);
});
test('public cards reject executable links; photos remain optional',()=>{
 const card=publicCard({id:'x',name:'Test',town:'Ponce',photo:'javascript:alert(1)',profile:'data:text/html,bad',source:{}});assert.equal(card.photo,null);assert.equal(card.profile,null);
});
