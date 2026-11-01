const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function recommendationChoices(rows,type,limit=3){
 const ordered=[...rows];
 const seen=new Set();const choices=[];
 for(const row of ordered){
  const key=type==='evento'?String(row.id):type==='comercio'&&row.tieneSucursales?norm(row.nombre):`${norm(row.nombre)}:${norm(row.municipio)}`;
  if(seen.has(key))continue;seen.add(key);
  choices.push({...row,occurrences:type==='evento'?rows.filter(r=>r.id===row.id):undefined,sucursales:type==='comercio'&&row.tieneSucursales?rows.filter(r=>norm(r.nombre)===norm(row.nombre)).map(r=>({nombre:r.nombreSucursal||null,municipio:r.municipio})):[]});
  if(choices.length===limit)break;
 }
 return choices;
}
export function compactPlanGroups(groups,{desde=null,hasta=null}={}){
 // Keep the server's ranking within each category; vary the first broad proposals.
 const ordered=groups.length>3?[...groups].sort((a,b)=>['turismo','comida','eventos','parques','playas','jangueo'].indexOf(a.category)-['turismo','comida','eventos','parques','playas','jangueo'].indexOf(b.category)):groups;
 const selected=new Map(groups.map(g=>[g,[]])),seen=new Set();let total=0;
 for(let round=0;total<3;round++){
  let found=false;
  for(const g of ordered){
   const card=g.cards?.[round];if(!card)continue;found=true;
   const type=card.tipo||({comida:'comercio',jangueo:'comercio',eventos:'evento',playas:'playa'}[g.category]||'lugar');
   if(type==='evento'&&((desde&&(!card.fecha||card.fecha<desde))||(hasta&&(!card.fecha||card.fecha>hasta))))continue;
   const key=type+':'+norm(card.nombre)+':'+norm(card.municipio);
   if(seen.has(key))continue;seen.add(key);selected.get(g).push(card);total++;if(total===3)break;
  }
  if(!found)break;
 }
 return groups.map(g=>({...g,cards:selected.get(g)})).filter(g=>g.cards.length);
}
export async function describePlan({groups,location,desde=null,hasta=null,missingEvents=false}){
 groups=compactPlanGroups(groups,{desde,hasta});
 const choices=groups.flatMap(g=>g.cards.map(card=>{
  const action=g.category==='eventos'?'':g.category==='comida'?'Comer en ':g.category==='jangueo'?'Pasar por ':'Visitar ';
  const detail=g.category==='eventos'&&card.fecha?new Intl.DateTimeFormat('es-PR',{day:'numeric',month:'short',timeZone:'America/Puerto_Rico'}).format(new Date(card.fecha+'T12:00:00Z')):card.cocina?.slice(0,2).join(', ');
  return `• ${action}${card.nombre}${detail?' — '+detail:''}${card.municipio&&card.municipio!==location?' en '+card.municipio:''}.`;
 })).slice(0,3);
 if(!choices.length)return `No tengo opciones confirmadas con esos filtros${location?' en '+location:''}. ¿Qué requisito prefieres ajustar?`;
 return `Para ese plan${location?' en '+location:''}, te propongo:${missingEvents?' No encontré eventos confirmados con esos filtros.':''}\n\n${choices.join('\n')}\n\n¿Con cuál arrancamos?`;
}
