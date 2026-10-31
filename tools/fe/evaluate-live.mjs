// Opt-in, billable evaluation of the LOCAL candidate against real OpenAI and
// read-only Findixi queries. Does not deploy or save conversation history.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { openSession } from '../../netlify/functions/_shared/experience-session.js';

if(process.env.FE_LIVE_EVAL_APPROVED!=='YES'){
 console.error('NOT RUN: requires explicit authorization for real OpenAI usage and FE_LIVE_EVAL_APPROVED=YES.');
 process.exitCode=2;
}else{
 const required=['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','FE_EVAL_ACCESS_TOKEN'];
 if(!process.env.OPENAI_KEY&&!process.env.OPENAI_API_KEY)required.push('OPENAI_API_KEY');
 const missing=required.filter(k=>!process.env[k]);
 if(missing.length){console.error('NOT RUN: missing environment variable names: '+missing.join(', '));process.exitCode=2;}
 else{
  globalThis.Netlify={env:{get:key=>process.env[key]}};
  globalThis.__feLiveCreateClient=createClient;
  let source=fs.readFileSync(new URL('../../netlify/functions/experience-pilot.mts',import.meta.url),'utf8');
  source=source.replace("import { createClient } from '@supabase/supabase-js';",'const createClient=globalThis.__feLiveCreateClient;').replace(/from '(\.\/[^']+)'/g,(_,path)=>`from '${new URL('../../netlify/functions/'+path,import.meta.url).href}'`);
  const {default:handler}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const authClient=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await authClient.auth.getUser(process.env.FE_EVAL_ACCESS_TOKEN);
  if(error||!data.user){console.error('NOT RUN: the existing Findixi access token could not be verified.');process.exitCode=2;}
  else{
   const cases=[
    {name:'family-roof-refinement',turns:[
     {question:'Lugares turísticos en Ponce con mis dos hijos de 5 y 9 años y gastar poco',constraints:{menores:2,presupuesto_preferencia:'economico'},notFree:true},
     {question:'Mejor bajo techo',constraints:{menores:2,presupuesto_preferencia:'economico',ambiente:'interior'}},
     {question:'También puede ser pagando, máximo 20 dólares por persona',constraints:{presupuesto_max:20,presupuesto_base:'persona',ambiente:'interior'}},
     {question:'No quiero museos',exclude:'museo'},
    ]},
    {name:'budget-clarification',turns:[
     {question:'Quiero visitar lugares en Ponce, tengo 50 dólares de presupuesto',constraints:{presupuesto_max:50},clarification:/por persona|grupo|total/i},
     {question:'Para todo el grupo',constraints:{presupuesto_base:'total'},clarification:/adultos|menores|cu[aá]nt[oa]s/i},
     {question:'Somos dos adultos y dos menores',constraints:{adultos:2,menores:2,presupuesto_max:50,presupuesto_base:'total'}},
    ]},
    {name:'negative-and-destination-change',turns:[
     {question:'Dónde comer en Ponce, sin sushi',location:'Ponce',exclude:'sushi'},
     {question:'No quiero Ponce, prefiero San Juan; sí puede ser sushi',location:'San Juan'},
    ]},
    {name:'location-is-required',turns:[{question:'Lugares cerca de mí',clarification:/ubicaci[oó]n|municipio|pueblo/i}]},
   ];
   const report={mode:'LIVE_LOCAL_HANDLER_REAL_OPENAI_READ_ONLY_DATABASE',startedAt:new Date().toISOString(),model:process.env.FE_OPENAI_MODEL||'gpt-4.1-mini',cases:[]};
   let failures=0;
   for(const scenario of cases){
    let session=null;const results={name:scenario.name,turns:[],passed:true};
    for(const turn of scenario.turns){
     const started=Date.now();
     try{
      const response=await handler(new Request('https://test.findixi.com/.netlify/functions/experience-pilot',{method:'POST',headers:{authorization:'Bearer '+process.env.FE_EVAL_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({question:turn.question,session})}),{site:{id:'f935bb3d-8904-43cc-b67d-448fde9f7b5b'}});
      const body=await response.json();
      const record={question:turn.question,status:response.status,message:body.message||body.error,ids:body.cards?.map(c=>c.id)||[],elapsedMs:Date.now()-started};results.turns.push(record);
      assert.equal(response.status,200,body.error||'endpoint_failed');assert.ok(body.session,'missing_context');session=body.session;
      const state=openSession(session,data.user.id,process.env.SUPABASE_SERVICE_ROLE_KEY);
      for(const [key,value] of Object.entries(turn.constraints||{}))assert.deepEqual(state.constraints[key],value,'constraint_'+key);
      if(turn.location)assert.equal(body.searchMunicipio,turn.location,'destination');
      if(turn.notFree)assert.notEqual(state.constraints.solo_gratis,true,'cheap_is_not_free');
      if(turn.exclude)assert.ok(state.constraints.excluir_terminos?.some(s=>s.toLowerCase().includes(turn.exclude)),'missing_exclusion');
      if(turn.clarification){assert.deepEqual(body.cards,[]);assert.match(body.message,turn.clarification);}
     }catch(error){results.passed=false;failures++;results.failure=String(error.code||error.name||'evaluation_failed');break;}
    }
    report.cases.push(results);
   }
   report.failures=failures;report.completedAt=new Date().toISOString();
   const target=new URL('../../evidence/live-evaluation.json',import.meta.url);fs.mkdirSync(new URL('../../evidence/',import.meta.url),{recursive:true});fs.writeFileSync(target,JSON.stringify(report,null,2)+'\n');
   console.log(`Live evaluation: ${report.cases.length-failures}/${report.cases.length} scenarios passed. Evidence: evidence/live-evaluation.json. Tokens and credentials omitted.`);
   process.exitCode=failures?1:0;
  }
 }
}
