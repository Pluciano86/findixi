// Prepared only; execution requires the user-run hidden-entry launcher.
import fs from 'node:fs';import {fileURLToPath} from 'node:url';
import {continuationPlan} from './final-review-plan.mjs';
import {runOneContinuation,firstQuestion} from './segments-retry.mjs';
import {createBudgetedRequest,fileStore} from './budgeted-request.mjs';import {createResponsesProvider} from './responses-provider.mjs';import {createEngine} from './engine.mjs';import {createCatalog,snapshotRecords,syntheticRecords} from './catalog.mjs';import {createSyntheticDiagnostics} from './diagnostics.mjs';
const snapshotPath=new URL('../../evidence/approved-places-readonly-20261031.json',import.meta.url);
const path=n=>fileURLToPath(new URL('./runtime/'+n,import.meta.url));
const input=()=>{fs.accessSync(snapshotPath,fs.constants.R_OK);return ({budgetBytes:fs.readFileSync(path('budget.json')),resultBytes:fs.readFileSync(path('segments-result.json')),started:['final-review-ticket.json','final-review-result.json','final-review-diagnostics.jsonl'].some(n=>fs.existsSync(path(n))),locked:fs.existsSync(path('budget.json.lock'))});};
if(process.argv[2]==='--preflight'){try{console.log(JSON.stringify(continuationPlan(input())));}catch{console.log(JSON.stringify({ready:false,reason:'missing_or_invalid_original_results'}));}process.exit(0);}
if(process.argv[2]!=='--approved-hidden-stdin'||process.argv.length!==3||process.stdin.isTTY)throw Error('hidden_launcher_required');
let key='';for await(const chunk of process.stdin){key+=chunk;if(key.length>1000)process.exit(2);}key=key.trim();if(!/^sk-[A-Za-z0-9_-]{20,}$/.test(key))process.exit(2);
let store;
try{
 // Lock the existing ledger, then recheck the immutable anchors before marking a retry.
 const plan=continuationPlan(input());if(!plan.ready)throw Error('continuation_not_ready');
 store=fileStore(path('budget.json'));
 // beginContinuation sees our lock; perform the same anchor check under that lock.
 const underLock=continuationPlan({...input(),locked:false});if(!underLock.ready)throw Error('continuation_not_ready');
 fs.writeFileSync(path('final-review-ticket.json'),JSON.stringify({version:1,state:'started',plan:underLock},null,2)+'\n',{flag:'wx',mode:0o600});
 const budget=createBudgetedRequest({authorized:true,key,store,limitUSD:2});const base=budget.summary();let dispatched=0;
 const request=body=>{if(dispatched>=3)throw Error('budget_limit');dispatched++;return budget.request(body);};
 const diagnose=createSyntheticDiagnostics({questions:[firstQuestion],secrets:[key],write:e=>fs.appendFileSync(path('final-review-diagnostics.jsonl'),JSON.stringify(e)+'\n',{mode:0o600})});
 const snapshot=JSON.parse(fs.readFileSync(snapshotPath));
 const engine=createEngine({provider:createResponsesProvider({request}),catalog:createCatalog(async()=>[...snapshotRecords(snapshot),...structuredClone(syntheticRecords)]),diagnose,clock:()=>new Date('2026-11-03T16:00:00Z')});
 const result=await runOneContinuation({engine,onResult:r=>{
  const b=budget.summary();const safe=JSON.stringify({scope:'ONE_FINAL_REVIEW_TURN_NOT_FULL_SUITE',result:r,budget:{limitUSD:2,reservedUpperUSD:b.reserved/1e9,originalReservedUSD:base.reserved/1e9,generations:b.generations,counts:b.counts,pending:b.pending,generationTokenCostUSD:b.entries.filter(x=>x.kind==='generation').reduce((n,x)=>n+x.estimatedUSD,0),isInvoice:false},qualitativeReviewPending:true},null,2).split(key).join('[SECRET]').replace(/sk-[A-Za-z0-9_-]{20,}/g,'[SECRET]');
  fs.writeFileSync(path('final-review-result.json'),safe+'\n',{flag:'wx',mode:0o600});
 }});
 const b=budget.summary();console.log(JSON.stringify({oneTurnOnly:true,status:result.error||'completed',generations:b.generations,pending:b.pending,reservedUpperUSD:b.reserved/1e9,qualitativeReviewPending:true}));process.exitCode=result.error?1:0;
}catch{console.log('Continuación detenida. No repetir: revisar ticket, resultado y ledger sanitizados.');process.exitCode=3;}finally{key='';store?.close();}
