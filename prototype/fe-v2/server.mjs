import http from 'node:http';import fs from 'node:fs/promises';import {randomUUID} from 'node:crypto';import {fileURLToPath} from 'node:url';import path from 'node:path';
import {createEngine} from './engine.mjs';import {createFixtureProvider} from './fixture-provider.mjs';import {createCatalog,snapshotRecords,syntheticRecords} from './catalog.mjs';import {initialState} from './state.mjs';
const directory=fileURLToPath(new URL('./web/',import.meta.url));
export async function createLocalServer({clock=()=>new Date(),engine=null}={}){
 const snapshot=JSON.parse(await fs.readFile(new URL('../../evidence/approved-places-readonly-20261031.json',import.meta.url),'utf8'));
 const records=[...snapshotRecords(snapshot),...structuredClone(syntheticRecords)];
 engine??=createEngine({catalog:createCatalog(async()=>records),provider:createFixtureProvider(),clock});
 if(engine.mode==='openai')throw Error('fixture_server_only');
 const emptyCost=()=>({providerReportedTokenCostUSD:0,pricedCalls:0,inputTokens:0,outputTokens:0});
 const sessions=new Map(),limit=50,ttl=60*60*1000;
 const server=http.createServer(async(req,res)=>{
  const send=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(obj));};
  try{
   if(req.headers.host!==`127.0.0.1:${server.address().port}`)return send(403,{error:'host_denied'});
   const origin=`http://${req.headers.host}`;if(req.headers.origin&&req.headers.origin!==origin)return send(403,{error:'origin_denied'});
   for(const [id,s]of sessions)if(Date.now()-s.updated>ttl)sessions.delete(id);
   let id=req.headers.cookie?.match(/(?:^|; )fe_lab=([a-z0-9-]+)/)?.[1],s=sessions.get(id);
   if(!s){if(sessions.size>=limit)return send(429,{error:'session_limit'});id=randomUUID();s={state:initialState(),updated:Date.now(),requests:new Map(),cost:emptyCost(),busy:false};sessions.set(id,s);res.setHeader('Set-Cookie',`fe_lab=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600`);}
   s.updated=Date.now();
   if(req.method==='GET'&&req.url==='/api/status')return send(200,{mode:'fixtures',networkCalls:0,persistentMemory:false,turn:s.state.turn,catalog:{places:records.filter(r=>!r.fixture).length,synthetic:records.filter(r=>r.fixture).length},date:new Intl.DateTimeFormat('es-PR',{timeZone:'America/Puerto_Rico',dateStyle:'full'}).format(clock())});
   if(req.method==='POST'&&req.url==='/api/reset'){if(req.headers.origin!==origin)return send(403,{error:'origin_required'});if(s.busy)return send(409,{error:'turn_running'});s.state=initialState();s.cost=emptyCost();s.requests.clear();return send(200,{reset:true});}
   if(req.method==='POST'&&req.url==='/api/turn'){
    if(req.headers.origin!==origin||req.headers['content-type']!=='application/json')return send(403,{error:'origin_or_type_denied'});
    let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>4096)return send(413,{error:'body_too_large'});}
    let body;try{body=JSON.parse(raw);}catch{return send(400,{error:'invalid_json'});}
    if(typeof body.question!=='string'||!body.question.trim()||body.question.length>1000||typeof body.requestId!=='string'||!/^[-a-zA-Z0-9]{8,80}$/.test(body.requestId)||Object.keys(body).some(k=>!['question','requestId'].includes(k)))return send(400,{error:'invalid_input'});
    const existing=s.requests.get(body.requestId);if(existing){if(existing.question!==body.question)return send(409,{error:'request_id_conflict'});return send(200,await existing.promise);}
    if(s.busy)return send(409,{error:'turn_running'});if(s.state.turn>=20)return send(429,{error:'conversation_limit'});
    s.busy=true;
    const promise=engine.turn(s.state,body.question).then(result=>{s.state=result.state;const {state,...safe}=result;if(safe.metrics){s.cost.providerReportedTokenCostUSD+=safe.metrics.providerReportedTokenCostUSD;s.cost.pricedCalls+=safe.metrics.pricedCalls;for(const e of safe.metrics.entries||[]){s.cost.inputTokens+=e.usage?.input_tokens||0;s.cost.outputTokens+=e.usage?.output_tokens||0;}safe.metrics.conversationTotals=structuredClone(s.cost);}return safe;}).finally(()=>{s.busy=false;});
    s.requests.set(body.requestId,{question:body.question,promise});return send(200,await promise);
   }
   if(req.method!=='GET')return send(405,{error:'method_not_allowed'});
   const files={'/':'index.html','/app.mjs':'app.mjs','/style.css':'style.css'};if(!files[req.url])return send(404,{error:'not_found'});
   const name=files[req.url],data=await fs.readFile(path.join(directory,name));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"});res.end(data);
  }catch{return send(503,{error:'local_engine_unavailable'});}
 });
 server.requestTimeout=15000;return server;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const server=await createLocalServer();server.listen(4318,'127.0.0.1',()=>console.log('FE V2 · fixtures sin red ni gasto · http://127.0.0.1:4318'));
}
