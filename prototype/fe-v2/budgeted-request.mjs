import fs from 'node:fs';import {MODEL} from './contracts.mjs';import {costUSD} from './costs.mjs';
const SCOPE='FE_V2_SYNTHETIC_15_TURNS',nano=1e9;
// Separate from all V1 ledgers. No secrets, prompts or provider error bodies persisted.
export function fileStore(path){const lock=path+'.lock';const fd=fs.openSync(lock,'wx',0o600);fs.closeSync(fd);let closed=false;return {close(){if(!closed){fs.unlinkSync(lock);closed=true;}},load:()=>fs.existsSync(path)?JSON.parse(fs.readFileSync(path,'utf8')):null,save(value){const tmp=path+'.tmp';fs.writeFileSync(tmp,JSON.stringify(value,null,2)+'\n',{mode:0o600});fs.renameSync(tmp,path);}};}
export function createBudgetedRequest({authorized=false,key,store,fetchImpl=fetch,limitUSD=2}){
 if(authorized!==true||typeof key!=='string'||!key||!store||limitUSD<=0||limitUSD>2)throw Error('explicit_new_authorization_required');
 let ledger=store.load()||{version:1,scope:SCOPE,limitUSD,reserved:0,generations:0,counts:0,pending:null,entries:[]};
 if(ledger.version!==1||ledger.scope!==SCOPE||ledger.limitUSD!==limitUSD||!Number.isSafeInteger(ledger.reserved)||ledger.reserved<0||ledger.reserved>limitUSD*nano||!Array.isArray(ledger.entries)||!Number.isSafeInteger(ledger.generations)||ledger.generations<0||ledger.generations>45||!Number.isSafeInteger(ledger.counts)||ledger.counts<0||ledger.counts>45||![null,'count','generation'].includes(ledger.pending))throw Error('ledger_invalid');
 let busy=false;const persist=()=>store.save(ledger),hold=n=>{if(ledger.reserved+n>limitUSD*nano)throw Error('budget_limit');ledger.reserved+=n;persist();};
 persist();
 const request=async body=>{
  if(busy||ledger.pending)throw Error('request_uncertain');
  const allowed=new Set(['model','store','reasoning','max_output_tokens','instructions','input','tools','tool_choice','parallel_tool_calls','text']);
  if(!body||Object.keys(body).some(k=>!allowed.has(k))||body.model!==MODEL||body.store!==false||body.reasoning?.effort!=='none'||!Number.isSafeInteger(body.max_output_tokens)||body.max_output_tokens<1||body.max_output_tokens>2200||typeof body.input!=='string'||JSON.stringify(body).length>60000||body.tools?.some(t=>t.name!=='findixi_turn'||t.type!=='function'||t.strict!==true))throw Error('request_denied');
  if(ledger.generations>=45||ledger.counts>=45)throw Error('budget_limit');
  const headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};busy=true;
  try{
   // Full-model input ceiling reserved BEFORE count. An uncertain count retains it.
   const fullCountHold=300000000;hold(fullCountHold);ledger.pending='count';ledger.counts++;persist();
   const countBody=Object.fromEntries(Object.entries(body).filter(([k])=>k!=='max_output_tokens'&&k!=='store'));
   const cr=await fetchImpl('https://api.openai.com/v1/responses/input_tokens',{method:'POST',headers,body:JSON.stringify(countBody),signal:AbortSignal.timeout(15000)});
   if(!cr.ok)throw Error('request_uncertain');const count=await cr.json();
   if(count.object!=='response.input_tokens'||!Number.isSafeInteger(count.input_tokens)||count.input_tokens<0||count.input_tokens>400000)throw Error('request_uncertain');
   const countCost=count.input_tokens*750;ledger.reserved+=countCost-fullCountHold;ledger.entries.push({kind:'count',tokens:count.input_tokens,reservedUSD:countCost/nano,note:'Conservative allowance, not a statement that counting is billed.'});ledger.pending=null;persist();
   if(count.input_tokens>12000)throw Error('input_limit');
   const generationHold=countCost+body.max_output_tokens*4500;hold(generationHold);ledger.pending='generation';ledger.generations++;persist();
   const r=await fetchImpl('https://api.openai.com/v1/responses',{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
   if(!r.ok)throw Error('request_uncertain');const payload=await r.json();
   const usage=payload.usage;const dollars=costUSD(usage||{});
   if(!usage||!Number.isSafeInteger(usage.input_tokens)||usage.input_tokens>count.input_tokens||!Number.isSafeInteger(usage.output_tokens)||usage.output_tokens>body.max_output_tokens)throw Error('request_uncertain');
   ledger.reserved+=Math.ceil(dollars*nano)-generationHold;ledger.pending=null;ledger.entries.push({kind:'generation',usage,estimatedUSD:dollars});persist();return payload;
  }catch(error){
   if(ledger.pending){ledger.entries.push({kind:'uncertain',stage:ledger.pending});persist();throw Error('request_uncertain');}
   throw Error(['budget_limit','input_limit'].includes(error.message)?error.message:'request_failed');
  }finally{busy=false;}
 };
 return {request,summary:()=>structuredClone(ledger)};
}
