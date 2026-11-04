// Private stdin from the user-run hidden prompt only. Never reads environment keys.
import fs from 'node:fs';import {fileURLToPath} from 'node:url';
import {createBudgetedRequest,fileStore} from './budgeted-request.mjs';import {createResponsesProvider} from './responses-provider.mjs';import {createCatalog,snapshotRecords,syntheticRecords} from './catalog.mjs';import {runEvaluation,scenarios} from './evaluate.mjs';import {createSyntheticDiagnostics} from './diagnostics.mjs';
export function preflight(){
 const path=fileURLToPath(new URL('./runtime/budget.json',import.meta.url));
 if(fs.existsSync(path)||fs.existsSync(path+'.lock'))return {ready:false,reason:'Existing V2 run or lock: inspect sanitized outcomes first, never reset or repeat.',path};
 return {ready:true,scope:'NEW_FE_V2_15_SYNTHETIC_TURNS',limitUSD:2,maxTurns:15,maxGenerations:45,maxCounts:45,conservativeMaxUSD:1.2555,withUncertainCountHoldUSD:1.5555};
}
if(process.argv[2]==='--preflight'){console.log(JSON.stringify(preflight()));process.exit(0);}
if(process.argv[2]!=='--approved-hidden-stdin'||process.argv.length!==3||process.stdin.isTTY)throw Error('hidden_launcher_required');
const plan=preflight();if(!plan.ready){console.log(JSON.stringify({ready:false,reason:plan.reason}));process.exit(3);}
let key='';for await(const chunk of process.stdin){key+=chunk;if(key.length>1000)process.exit(2);}key=key.trim();if(!/^sk-[A-Za-z0-9_-]{20,}$/.test(key))process.exit(2);
fs.mkdirSync(new URL('./runtime/',import.meta.url),{recursive:true,mode:0o700});
const store=fileStore(fileURLToPath(new URL('./runtime/budget.json',import.meta.url)));
let budget;
try{
 budget=createBudgetedRequest({authorized:true,key,store,limitUSD:2});
 const snapshot=JSON.parse(fs.readFileSync(new URL('../../evidence/approved-places-readonly-20261031.json',import.meta.url)));
 const diagnose=createSyntheticDiagnostics({questions:scenarios.flatMap(s=>s.questions),secrets:[key],write:event=>fs.appendFileSync(new URL('./runtime/draft-diagnostics.jsonl',import.meta.url),JSON.stringify(event)+'\n',{mode:0o600})});
 const report=await runEvaluation({diagnose,provider:createResponsesProvider({request:budget.request}),catalog:createCatalog(async()=>[...snapshotRecords(snapshot),...structuredClone(syntheticRecords)]),stopOnError:true,onTurn:({scenario,turns,result})=>{
  console.log(JSON.stringify({scenario,turn:turns,status:result.error||'completed',generations:budget.summary().generations,reservedUpperUSD:budget.summary().reserved/1e9}));
 }});
 const summary=budget.summary();const generationTokenCostUSD=summary.entries.filter(e=>e.kind==='generation').reduce((n,e)=>n+e.estimatedUSD,0);
 const safe=JSON.stringify({...report,financial:{limitUSD:2,reservedUpperUSD:summary.reserved/1e9,generationTokenCostUSD,isInvoice:false,pending:summary.pending},qualitativeReviewPending:true},null,2).replaceAll(key,'[REDACTED]').replace(/sk-[A-Za-z0-9_-]{20,}/g,'[REDACTED]');
 fs.writeFileSync(new URL('./runtime/result.json',import.meta.url),safe+'\n',{mode:0o600});
 console.log(JSON.stringify({passed:report.passed,completed:report.completed!==false,generations:summary.generations,pending:summary.pending,reservedUpperUSD:summary.reserved/1e9,generationTokenCostUSD,isInvoice:false,qualitativeReviewPending:true}));
 process.exitCode=report.passed?0:1;
}catch{console.log('Prueba detenida. Revisar ledger sanitizado antes de cualquier reintento.');process.exitCode=3;}finally{key='';store.close();}
