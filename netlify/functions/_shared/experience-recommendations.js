import { recommendationFacts } from './experience-grounding.js';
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
export async function describePlan({groups,location,question}){
 const paragraphs=groups.map(group=>{
  if(!group.cards.length)return `Para ${group.label.toLowerCase()}, no encontré opciones que pueda confirmar con esa búsqueda.`;
  const choices=group.cards.slice(0,2).map(card=>{
   const evidence=(group.evidence||[]).find(r=>r.id===card.id||r.nombre===card.nombre)||{};
   const row={...evidence,experience:evidence.caracteristicas||{}};
   const facts=recommendationFacts(row,card,question).slice(0,2).join(' ');
   return `${card.nombre} en ${card.municipio}: ${facts}`;
  });
  return `${group.label}:\n${choices.join('\n')}`;
 });
 return `Estas son las opciones${location?' en '+location:''}:\n\n`+paragraphs.join('\n\n');
}
