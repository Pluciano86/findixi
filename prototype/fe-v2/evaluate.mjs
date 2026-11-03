import fs from 'node:fs';import {fileURLToPath} from 'node:url';import {createEngine} from './engine.mjs';import {initialState} from './state.mjs';import {createCatalog,snapshotRecords,syntheticRecords} from './catalog.mjs';import {createFixtureProvider} from './fixture-provider.mjs';import {examples} from './costs.mjs';
export const scenarios=[
 {id:'family-reference',questions:['¿Qué puedo hacer el próximo weekend en Ponce, con mi pareja e hijas?','No tengo preferencia ..','Eventos y comida','¿En alguno hacen mofongo?','¿Alguno sirve pasta con vegetales?']},
 {id:'constraints',questions:['Tengo 50 de presupuesto para salir en Ponce','Por persona','Mejor bajo techo','Sin museos','Sin límite, puede ser al aire libre, comida']},
 {id:'occurrences-and-unknown',questions:['Eventos en Ponce el próximo weekend','Mejor el 2026-11-14','¿Ese evento está abierto ahora?','Gracias','Nueva búsqueda: lugares en San Juan']},
];
export async function runEvaluation({provider,catalog}){
 const engine=createEngine({provider,catalog,clock:()=>new Date('2026-11-03T16:00:00Z')}),conversations=[];
 for(const scenario of scenarios){let state=initialState();const turns=[];for(const question of scenario.questions){const r=await engine.turn(state,question);state=r.state;turns.push({question,...r});}conversations.push({id:scenario.id,turns});}
 const a=conversations[0].turns,b=conversations[1].turns,c=conversations[2].turns;
 const checks={noEngineErrors:conversations.every(s=>s.turns.every(t=>!t.error)),familyNoInventedChildCount:a[0].state.children===null&&a[4].state.companions===a[0].state.companions,weekendRetained:a[1].state.from==='2026-11-06'&&a[1].state.to==='2026-11-08',mofongoIsUnknownMenu:a[3].sources.some(f=>f.field==='menu'&&f.status==='unknown')&&a[3].sources.every(f=>f.recordId!=='demo:event'),budgetBasisAsked:b[0].clarification===true&&b[0].state.basis===null,roofAndExclusionRetained:b[3].state.roof===true&&b[3].state.exclude.includes('museo'),releaseConstraints:b[4].state.budget===null&&b[4].state.roof===null,occurrenceDateAndVenue:c[1].cards.some(x=>x.occurrences?.some(o=>o.id==='occ-14')&&!x.occurrences.some(o=>o.id==='occ-7')),unknownHours:c[2].sources.some(f=>f.field==='hours'&&f.status==='unknown'),newDestinationNotSilentlyPonce:c[4].clarification===true&&c[4].state.destination==='San Juan'};
 return {mode:provider.mode,notice:provider.mode==='fixtures'?'FIXTURE_DIRECTOR_AND_STATIC_PUBLIC_SNAPSHOT; NOT REAL OPENAI, NOT LIVE DATABASE':'REAL_PROVIDER_WITH_STATIC_PUBLIC_AND_SYNTHETIC_CATALOG; NOT REAL DATABASE',checks,passed:Object.values(checks).every(Boolean),conversations,tokenCostUSD:conversations.flatMap(x=>x.turns).reduce((n,t)=>n+t.metrics.providerReportedTokenCostUSD,0),costExamples:examples()};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 if(process.argv.length>2)throw Error('fixture_evaluator_only');
 const snapshot=JSON.parse(fs.readFileSync(new URL('../../evidence/approved-places-readonly-20261031.json',import.meta.url)));
 const report=await runEvaluation({provider:createFixtureProvider(),catalog:createCatalog(async()=>[...snapshotRecords(snapshot),...structuredClone(syntheticRecords)])});
 fs.writeFileSync(new URL('./evidence/evaluation.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({mode:report.mode,conversations:3,turns:15,checks:report.checks,passed:report.passed,tokenCostUSD:report.tokenCostUSD}));if(!report.passed)process.exitCode=1;
}
