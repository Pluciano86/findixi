// Explicitly approved OpenAI evaluation against a public catalog snapshot.
// Authentication and database transport are simulated and are NOT validated here.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {DEFAULT_FE_MODEL,isFeMigrationModel} from '../../netlify/functions/_shared/experience-model.js';
import {searchIntentSchema} from '../../netlify/functions/_shared/experience-intent.js';
import {emptyConstraints} from '../../netlify/functions/_shared/experience-search.js';
import {sealSession,openSession} from '../../netlify/functions/_shared/experience-session.js';
import {planCountRetry} from './plan-count-retry.mjs';
import {createLiveBudget} from './live-budget.mjs';
import {publicSnapshotClient} from './public-snapshot-client.mjs';

const verifyObservedFailures=process.argv.slice(2).includes('--verify-observed-failures');
if(process.argv.slice(2).some(a=>a!=='--verify-observed-failures'))throw new Error('unknown_evaluation_mode');
if(process.env.FE_LIVE_EVAL_APPROVED!=='YES'){
 console.error('NOT RUN: requires explicit authorization for real OpenAI usage and FE_LIVE_EVAL_APPROVED=YES.');process.exitCode=2;
}else if(!process.env.OPENAI_KEY&&!process.env.OPENAI_API_KEY){
 console.error('NOT RUN: an existing OpenAI key must be supplied securely to this process. Do not paste credentials in chat.');process.exitCode=2;
}else if(!isFeMigrationModel(process.env.FE_OPENAI_MODEL?.trim()||DEFAULT_FE_MODEL)){
 console.error('NOT RUN: the approved price guard supports only GPT-5.4 mini. A different model needs a new price check and approval.');process.exitCode=2;
}else{
 const catalogs=JSON.parse(fs.readFileSync(new URL('../../evidence/public-search-catalogs-20261031.json',import.meta.url),'utf8')).tables;
 const places=JSON.parse(fs.readFileSync(new URL('../../evidence/approved-places-readonly-20261031.json',import.meta.url),'utf8')).rows;
 const db=publicSnapshotClient({...catalogs,LugaresTuristicos:places});
 const signingSecret=randomBytes(32).toString('hex'); // ephemeral local HMAC material, not a service credential
 const env={SUPABASE_URL:'https://public-snapshot.invalid',SUPABASE_SERVICE_ROLE_KEY:signingSecret,OPENAI_KEY:process.env.OPENAI_KEY||process.env.OPENAI_API_KEY,FE_OPENAI_MODEL:process.env.FE_OPENAI_MODEL?.trim()||DEFAULT_FE_MODEL};
 const ledger=new URL('../../evidence/live-budget-ledger.json',import.meta.url);
 const lock=new URL('../../evidence/live-budget-ledger.lock',import.meta.url);
 const lockFd=fs.openSync(lock,'wx',0o600);
 process.on('exit',()=>{fs.closeSync(lockFd);fs.unlinkSync(lock);});
 const currentBudget=JSON.parse(fs.readFileSync(ledger,'utf8'));
 if(!verifyObservedFailures||!planCountRetry(currentBudget).ready)throw new Error('targeted_budget_preflight_failed');
 const budget=createLiveBudget({ledgerPath:ledger,limitUSD:2,maxCalls:20});
 globalThis.Netlify={env:{get:key=>env[key]}};
 globalThis.__fePublicSnapshotClient=()=>db;
 globalThis.fetch=budget.fetch;
 let source=fs.readFileSync(new URL('../../netlify/functions/experience-pilot.mts',import.meta.url),'utf8');
 source=source.replace("import { createClient } from '@supabase/supabase-js';",'const createClient=globalThis.__fePublicSnapshotClient;').replace(/from '(\.\/[^']+)'/g,(_,path)=>`from '${new URL('../../netlify/functions/'+path,import.meta.url).href}'`);
 const {default:handler}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const cases=[
  {name:'family-roof-refinement',turns:[
   {question:'Lugares turísticos en Ponce con mis dos hijos de 5 y 9 años y gastar poco',constraints:{menores:2,presupuesto_preferencia:'economico'},notFree:true},
   {question:'Mejor bajo techo',constraints:{menores:2,presupuesto_preferencia:'economico',ambiente:'interior'}},
   {question:'También puede ser pagando, máximo 20 dólares por persona',constraints:{presupuesto_max:20,presupuesto_base:'persona',ambiente:'interior'}},
   {question:'No quiero museos',exclude:'museo',noMuseumSuggestion:true},
  ]},
  {name:'budget-clarification',turns:[
   {question:'Quiero visitar lugares en Ponce, tengo 50 dólares de presupuesto',constraints:{presupuesto_max:50,presupuesto_base:null},clarification:/por persona/i},
   {question:'Para todo el grupo',constraints:{presupuesto_base:'total'},clarification:/adultos|menores|cu[aá]nt[oa]s/i},
   {question:'Somos dos adultos y dos menores',constraints:{adultos:2,menores:2,presupuesto_max:50,presupuesto_base:'total'}},
  ]},
  {name:'negative-and-destination-change',turns:[
   {question:'Lugares turísticos en Ponce, sin museos',location:'Ponce',exclude:'museo'},
   {question:'No quiero Ponce, prefiero San Juan; sí puede haber museos',location:'San Juan'},
  ]},
  {name:'location-is-required',turns:[{question:'Lugares cerca de mí',clarification:/ubicaci[oó]n|municipio|pueblo/i}]},
 ];
 const completedBaseline=new URL('../../evidence/live-evaluation-attempt-3.json',import.meta.url);
 if(!verifyObservedFailures&&fs.existsSync(completedBaseline))throw new Error('Baseline complete. Open verify-observed-failures.command for the two pending checks.');
 let evaluationCases=cases;
 if(verifyObservedFailures){
  const baseline=JSON.parse(fs.readFileSync(new URL('../../evidence/live-evaluation-attempt-3.json',import.meta.url),'utf8'));
  if(baseline.cases?.length!==4||baseline.failures!==0||!baseline.completedAt||baseline.unrunConversations?.length)throw new Error('missing_completed_baseline');
  const family=baseline.cases.find(c=>c.name==='family-roof-refinement');
  const beforeExclusion=family.turns[2];
  const priorIntent=Object.fromEntries(Object.entries(searchIntentSchema.properties).map(([k,v])=>[k,k==='restricciones'?emptyConstraints():v.type==='boolean'?false:v.type==='array'?[]:Array.isArray(v.type)?null:v.enum?.[0]||null]));
  Object.assign(priorIntent,{municipio:'Ponce',tipo_resultado:'lugar',tipo_consulta:'busqueda',categorias_plan:['turismo']});
  evaluationCases=[
   {...cases[1],turns:[cases[1].turns[0]]},
   {name:'family-roof-refinement',seed:{history:family.turns.slice(0,3).map(t=>t.question),intent:priorIntent,constraints:beforeExclusion.constraints,location:'Ponce',lastReply:beforeExclusion.message,contextIds:[],contextType:'lugar',contextResults:[]},turns:[{...cases[0].turns[3],constraints:{menores:2,presupuesto_max:20,presupuesto_base:'persona',ambiente:'interior',presupuesto_preferencia:'economico'},unknownRoof:true}]},
  ];
 }
 const report={mode:verifyObservedFailures?'REAL_OPENAI_PUBLIC_SNAPSHOT_SYNTHETIC_AUTH_SEEDED_CONTEXT_NOT_LIVE_DATABASE':'REAL_OPENAI_PUBLIC_SNAPSHOT_SYNTHETIC_AUTH_NOT_LIVE_DATABASE',startedAt:new Date().toISOString(),model:env.FE_OPENAI_MODEL,plannedConversations:evaluationCases.length,plannedTurns:evaluationCases.reduce((n,c)=>n+c.turns.length,0),baselineReport:verifyObservedFailures?'live-evaluation-attempt-3.json':null,maxGenerationCalls:20,scopeGenerationCeiling:currentBudget.continuationScope.generationCeiling,cases:[]};
 let failures=0;
 for(const scenario of evaluationCases){
  let session=scenario.seed?sealSession(scenario.seed,'synthetic-evaluation-user',signingSecret):null;const results={name:scenario.name,turns:[],passed:true};
  for(const turn of scenario.turns){
   const started=Date.now();
   try{
    const response=await handler(new Request('https://test.findixi.com/.netlify/functions/experience-pilot',{method:'POST',headers:{authorization:'Bearer synthetic-evaluation','Content-Type':'application/json'},body:JSON.stringify({question:turn.question,session})}),{site:{id:'f935bb3d-8904-43cc-b67d-448fde9f7b5b'}});
    const body=await response.json();console.log('Evaluation progress: '+scenario.name+', turn '+(results.turns.length+1)+'; generation calls '+budget.summary().generationCalls+'/20.');results.turns.push({question:turn.question,status:response.status,message:body.message||body.error,ids:body.cards?.map(c=>c.id)||[],elapsedMs:Date.now()-started});
    if(budget.summary().stopped)throw Object.assign(new Error('budget_guard_stopped'),{code:budget.summary().stopped});
    assert.equal(response.status,200,body.error||'endpoint_failed');assert.ok(body.session,'missing_context');session=body.session;
    const state=openSession(session,'synthetic-evaluation-user',signingSecret);
    // Only synthetic input and its effective search state; never tokens or secrets.
    Object.assign(results.turns.at(-1),{constraints:state.constraints,queryType:state.intent?.tipo_consulta,searchMunicipio:body.searchMunicipio});
    for(const [key,value] of Object.entries(turn.constraints||{}))assert.deepEqual(state.constraints[key],value,'constraint_'+key);
    if(turn.location)assert.equal(body.searchMunicipio,turn.location,'destination');
    if(turn.notFree)assert.notEqual(state.constraints.solo_gratis,true,'cheap_is_not_free');
    if(turn.exclude)assert.ok(state.constraints.excluir_terminos?.some(s=>s.toLowerCase().includes(turn.exclude)),'missing_exclusion');
    if(turn.noMuseumSuggestion)assert.doesNotMatch(body.message,/quieres ver museos|te (?:muestro|recomiendo).*museos/i,'excluded_category_suggestion');
    if(turn.unknownRoof){assert.deepEqual(body.cards,[],'unconfirmed_roof_must_not_produce_cards');assert.match(body.message,/interior|cubierto|techo/i,'unknown_roof_must_remain_explicit');}
    if(turn.clarification){assert.deepEqual(body.cards,[]);assert.match(body.message,turn.clarification);}
   }catch(error){results.passed=false;failures++;results.failure=String(error.code||error.name||'evaluation_failed');if(error.code==='ERR_ASSERTION')results.assertion={message:error.message,expected:error.expected,actual:error.actual,operator:error.operator};break;}
  }
  report.cases.push(results);
  if(!results.passed)break; // stop on first failure; never retry a paid call automatically
 }
 report.failures=failures;report.unrunConversations=evaluationCases.slice(report.cases.length).map(c=>c.name);report.budget=budget.summary();report.completedAt=new Date().toISOString();
 fs.writeFileSync(new URL(verifyObservedFailures?'../../evidence/live-regression-evaluation.json':'../../evidence/live-evaluation.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
 console.log(`Real OpenAI evaluation: ${report.cases.filter(c=>c.passed).length}/${evaluationCases.length} scenarios passed; ${report.budget.generationCalls}/20 generation calls; reserved upper cost $${report.budget.reservedUpperUSD.toFixed(6)} of $${report.budget.limitUSD.toFixed(2)}. No account data or credentials in the report.`);
 process.exitCode=failures||report.unrunConversations.length?1:0;
}
