import {norm,dateValid} from './contracts.mjs';
import {knownEntryPrice} from '../../netlify/functions/_shared/experience-search.js';
import {approvedPlace,placeEvidence} from '../../netlify/functions/_shared/experience-places.js';
const cleanURL=x=>{try{const u=new URL(x);return u.protocol==='https:'?u.href:null;}catch{return null;}};
const timely=(date,now)=>dateValid(date)&&date!==null&&new Date(date+'T00:00:00Z')<=now&&now-new Date(date+'T12:00:00Z')<=30*86400000;
export function snapshotRecords(snapshot,now=new Date()){
 return snapshot.rows.filter(p=>p.municipio==='Ponce'&&approvedPlace(p)).map(p=>{
  const safe=placeEvidence(p);return {id:'place:'+p.id,kind:'place',name:p.nombre,town:p.municipio,active:true,fixture:false,photo:null,profile:'https://test.findixi.com/perfilLugar.html?id='+p.id,source:{label:'Findixi · instantánea de LugaresTuristicos / '+p.verification_status,url:'https://test.findixi.com/perfilLugar.html?id='+p.id,observedAt:p.fecha_consulta||null,fetchedAt:snapshot.fetchedAt},values:{identity:p.nombre+' está registrado en '+p.municipio+'.',hours:safe.horario||null,entry:safe.precioEntrada||null,roof:null,menu:null,eventDate:null,topic:null},entryNumber:timely(p.fecha_consulta||null,now)?knownEntryPrice(safe,'lugar'):null};
 });
}
export const syntheticRecords=[
 {id:'demo:food-a',kind:'food',name:'Restaurante Brisa (ficticio)',town:'Ponce',active:true,fixture:true,photo:null,profile:null,source:{label:'Fixture sintético, no es un comercio real',url:null,observedAt:'2026-11-03',fetchedAt:'2026-11-03'},values:{identity:'Restaurante Brisa (ficticio) está registrado en Ponce.',hours:null,entry:null,roof:true,menu:['Pasta con vegetales'],eventDate:null,topic:'cocina criolla'},entryNumber:null},
 {id:'demo:food-b',kind:'food',name:'Pizzería Esquina (ficticia)',town:'Ponce',active:true,fixture:true,photo:null,profile:null,source:{label:'Fixture sintético, no es un comercio real',url:null,observedAt:'2026-11-03',fetchedAt:'2026-11-03'},values:{identity:'Pizzería Esquina (ficticia) está registrada en Ponce.',hours:null,entry:null,roof:null,menu:null,eventDate:null,topic:'pizza'},entryNumber:null},
 {id:'demo:event',kind:'event',name:'Encuentro del sábado (ficticio)',town:'Ponce',active:true,fixture:true,photo:null,profile:null,source:{label:'Fixture sintético, no es un evento real',url:null,observedAt:'2026-11-03',fetchedAt:'2026-11-03'},occurrences:[{id:'occ-7',date:'2026-11-07',venue:'Sala A (ficticia)',town:'Ponce'},{id:'occ-14',date:'2026-11-14',venue:'Sala B (ficticia)',town:'Ponce'},{id:'occ-sj',date:'2026-11-07',venue:'Sala C (ficticia)',town:'San Juan'}],values:{identity:'Encuentro del sábado (ficticio) está registrado en Ponce.',eventDate:'2026-11-07',hours:null,entry:null,roof:null,menu:null,topic:null},entryNumber:null},

];
const unknown={hours:'No tengo el horario confirmado.',entry:'No tengo la entrada o el precio confirmados.',roof:'No tengo confirmado que sea bajo techo.',menu:'No tengo confirmado ese plato en su menú.',eventDate:'No tengo fecha confirmada.',availability:'La disponibilidad actual no está confirmada.'};
export function evidenceFor(records,{detail=null,product=null,now=new Date()}={}){
 const facts=[];
 for(const r of records){
  const fields=detail?[detail,'availability']:['identity','topic',...(r.kind==='event'?['eventDate']:[])];
  for(const field of [...new Set(fields)]){
   if(!Object.hasOwn(unknown,field)&&!['identity','topic'].includes(field))throw Error('unsupported_detail');
   let value=r.values[field]??null;
   // Regular hours/prices older than 30 days are not current confirmation.
   if(['hours','entry','menu'].includes(field)&&!timely(r.source.observedAt,now))value=null;
   if(field==='menu'&&product&&value)value=value.filter(x=>(' '+norm(x)+' ').includes(' '+norm(product)+' '));
   if(field==='menu'&&Array.isArray(value)&&!value.length)value=null;
   if(field==='availability')value=null;
   if(field==='topic'&&value===null)continue;
   if(field==='eventDate'&&r.occurrences?.length){for(const o of r.occurrences)facts.push({id:r.id+'#occurrence:'+o.id,recordId:r.id,name:r.name,field:'eventDate',status:'known',value:o.date,text:o.date+(o.venue?' en '+o.venue:' · sede sin confirmar')+' ('+o.town+')',occurrence:structuredClone(o),source:structuredClone(o.source||r.source),fixture:r.fixture});continue;}
   facts.push({id:r.id+'#'+field,recordId:r.id,name:r.name,field,status:value===null?'unknown':'known',value,text:value===null?unknown[field]:field==='identity'?value:field==='menu'?'El menú registrado incluye '+value.join(', ')+'.':field==='roof'?value?'Tiene registrado espacio bajo techo.':'Tiene registrado espacio exterior.':String(value),source:structuredClone(r.source),fixture:r.fixture});
  }
 }
 return facts;
}
export function createCatalog(load){
 return {
  async execute(plan,state,now){
   const records=await load();if(!Array.isArray(records)||records.length>500)throw Error('catalog_limit');
   let rows=records.filter(r=>r.active===true&&(norm(r.town)===norm(state.destination)||r.kind==='event'&&r.occurrences?.some(o=>norm(o.town)===norm(state.destination))));
   rows=rows.map(r=>r.kind!=='event'?r:{...r,occurrences:(r.occurrences||[]).filter(o=>o.date!==null&&dateValid(o.date)&&norm(o.town)===norm(state.destination)&&o.date>=(state.from||now.toISOString().slice(0,10))&&(!state.to||o.date<=state.to))});
   rows=rows.filter(r=>r.kind!=='event'||r.occurrences.length>0);
   if(plan.operation==='inspect'){
    const ids=plan.targetIds.length?plan.targetIds:state.offered;
    if(ids.some(id=>!state.offered.includes(id)))throw Error('unoffered_reference');
    rows=rows.filter(r=>ids.includes(r.id));
    if(plan.detail==='menu')rows=rows.filter(r=>r.kind==='food');
   }else{
    rows=rows.filter(r=>(!state.kinds.length||state.kinds.includes(r.kind))&&!state.exclude.some(x=>norm(r.name+' '+(r.values.topic||'')).includes(norm(x))));
    if(state.roof!==null)rows=rows.filter(r=>r.values.roof===state.roof);
    if(state.budget!==null)rows=rows.filter(r=>r.entryNumber!==null&&r.entryNumber<=state.budget&&(state.basis==='person'||r.entryNumber===0));
    // Occurrences were filtered independently above, never the event as a whole.
    // Diversify records, without a category menu or repeated copies of one venue.
    const score=r=>(r.fixture?0:2)+(r.values.topic?1:0);rows.sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id));
    const preferred=[];for(const kind of ['place','food','event']){const r=rows.find(r=>r.kind===kind);if(r)preferred.push(r);}
    rows=[...preferred,...rows.filter(r=>!preferred.includes(r))];
   }
   const seen=new Set();rows=rows.filter(r=>{const k=norm(r.name)+':'+norm(r.town);if(seen.has(k))return false;seen.add(k);return true;}).slice(0,plan.operation==='inspect'?8:3);
   return {records:rows,facts:evidenceFor(rows,{detail:plan.operation==='inspect'?(plan.detail||'hours'):null,product:plan.product,now}),notFound:rows.length===0};
  }
 };
}
// Dependency-injected read-only seam. No client, credentials, RPC or writes are created here.
// Enabled only by a future approved local bootstrap, never by the fixture web server.
export function createSupabaseCatalog(db){
 return createCatalog(async()=>{
  const {data,error}=await db.from('LugaresTuristicos').select('id,nombre,municipio,activo,cerradoTemporalmente,estado_operativo,fuente_aprobada,verification_status,certeza_admision,certeza_horario,precioEntrada,gratis,horario,fecha_consulta').eq('municipio','Ponce').eq('activo',true).limit(500);
  if(error||!Array.isArray(data))throw Error('catalog_unavailable');
  if(data.length===500)throw Error('catalog_truncated');
  return snapshotRecords({rows:data,fetchedAt:new Date().toISOString()});
 });
}
export function publicCard(r){return {id:r.id,name:r.name,town:r.town,fixture:r.fixture,photo:cleanURL(r.photo),profile:cleanURL(r.profile),source:r.source,occurrences:r.occurrences||[]};}
