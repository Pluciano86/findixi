import {emptyPlan,norm} from './contracts.mjs';
// DEMONSTRATION ONLY: deterministic director, not an OpenAI emulator or an NLU benchmark.
// Same decide/compose/review boundary as the future real provider, with zero network.
export function createFixtureProvider(){return {mode:'fixtures',
 async decide({question,state}){
  const p=emptyPlan(),q=norm(question);p.operation='search';
  if(/\b(?:nueva busqueda|otro plan independiente)\b/.test(q))p.reset=true;
  if(/\bponce\b/.test(q))p.patch.destination='Ponce';else if(/san juan/.test(q))p.patch.destination='San Juan';
  if(/\bgracias\b/.test(q)&&q.split(' ').length<6){p.operation='chat';return {value:p,usage:null};}
  if(/\b(?:no tengo preferencia|sin preferencia|me da igual)\b/.test(q))p.patch.kinds=[];
  else if(/eventos?/.test(q)||/comida|comer|restaurantes?/.test(q))p.patch.kinds=[...(/eventos?/.test(q)?['event']:[]),...(/comida|comer|restaurantes?/.test(q)?['food']:[])];
  else if(/lugares|turisticos|paseo/.test(q))p.patch.kinds=['place'];
  const budget=q.match(/(?:presupuesto(?: de)?|tengo|maximo)\s+(\d+(?:\.\d+)?)/);if(budget)p.patch.budget=Number(budget[1]);
  if(/por persona|cada uno/.test(q))p.patch.basis='person';if(/todo el grupo|en total/.test(q))p.patch.basis='total';
  if(/sin limite/.test(q))p.clear.push('budget','basis');
  const counts=q.match(/(\d+) adultos? y (\d+) (?:menores|ninos|hijos)/);if(counts){p.patch.adults=Number(counts[1]);p.patch.children=Number(counts[2]);}
  const time=question.match(/a las (\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.?\s*m\.?|p\.?\s*m\.?)?/i);if(time){let h=Number(time[1]);const meridian=norm(time[3]);if(meridian){if(h===12)h=0;if(meridian.startsWith('p'))h+=12;}if(h<24&&(meridian||h>12))p.patch.visitTime=String(h).padStart(2,'0')+':'+(time[2]||'00');}
  const iso=question.match(/\d{4}-\d{2}-\d{2}/);if(iso){p.patch.from=iso[0];p.patch.to=iso[0];}
  // Detail references are tied to actual offered IDs, never a retained category.
  const ref=/\b(?:alguno|alguna|ellos|ellas|ese|esa)\b/.test(q),detail=/hacen|sirven?|preparan|venden|menu|horario|abierto|abre|cuesta|precio|bajo techo/.test(q);
  if(ref&&detail&&state.offered.length){
   p.operation='inspect';p.detail=/hacen|sirven?|preparan|venden|menu/.test(q)?'menu':/horario|abierto|abre/.test(q)?'hours':/cuesta|precio/.test(q)?'entry':'roof';
   p.product=q.match(/\b(?:hacen|sirven?|preparan|venden)\s+(.+)$/)?.[1]||null;
  }
  return {value:p,usage:null};
 },
 async compose({question,state,evidence,records,notFound,request}){
  const claims=[],cardIds=[];let message='';
  const add=(f,text)=>{claims.push({evidenceId:f.id,text,stance:f.status==='known'?'assert':'unknown'});return text;};
  const detail=evidence.some(f=>!['identity','topic','eventDate'].includes(f.field));
  if(/no tengo preferencia|sin preferencia/.test(norm(question))&&state.offered.length){return {value:{message:'Perfecto, dejamos esas ideas como punto de partida y afinamos el momento. ¿A qué hora les gustaría empezar?',claims:[],cardIds:[]},usage:null};}
  if(detail){
   const main=evidence.filter(f=>f.field!=='availability');
   message=main.slice(0,3).map(f=>add(f,f.status==='unknown'?`No tengo confirmado ${request?.product?'el '+request.product:'ese dato'} en ${f.name}.`:`${f.name}: ${f.text}`)).join(' ');
   if(main.some(f=>f.field==='menu'&&f.status==='known')){const f=evidence.find(f=>f.field==='availability');if(f)message+=' '+add(f,'La disponibilidad actual no está confirmada.');}
   if(!message)message='No tengo opciones anteriores vigentes para comprobar ese detalle.';
  }else if(notFound)message='No tengo opciones confirmadas que cumplan todos esos requisitos. ¿Qué requisito puedes ajustar?';
  else if(!records.length)message='¡Con gusto! Podemos seguir afinando ese plan cuando quieras.';
  else{
   const first=records.slice(0,2);cardIds.push(...first.map(r=>r.id));
   const lines=first.map(r=>{
    const identity=evidence.find(f=>f.recordId===r.id&&f.field==='identity');
    const date=evidence.find(f=>f.recordId===r.id&&f.field==='eventDate');
    const name=add(identity,r.name);
    if(date)return name+' — '+add(date,date.text);
    const topic=evidence.find(f=>f.recordId===r.id&&f.field==='topic');return name+(topic?' ('+add(topic,topic.text)+')':'');
   });
   message=(/no tengo preferencia|sin preferencia/.test(norm(question))?'Entonces lo dejaría sencillo: ':'Podemos empezar por ')+lines.join(' y luego considerar ')+'. ¿A qué hora les gustaría empezar?';
  }
  return {value:{message,claims,cardIds},usage:null};
 },
 async review({draft,evidence}){
  // Deliberately limited offline checker. This does not establish semantic quality of live models.
  const accepted=draft.claims.every(c=>{const f=evidence.find(f=>f.id===c.evidenceId);return f&&draft.message.includes(c.text)&&(f.status==='unknown'?/no .*confirmad/i.test(c.text):c.text===f.name||c.text.includes(f.text));});
  return {value:{accepted,allAssertionsCovered:accepted,checkedEvidenceIds:draft.claims.map(c=>c.evidenceId),reason:'Offline fixture contract check; not an independent real-model grounding evaluation.'},usage:null};
 }
};}
