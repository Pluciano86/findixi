import { recommendationFacts, groundedNarrative } from './experience-grounding.js';
// Only server-rendered catalog evidence is returned; generated prose cannot add facts.
export async function describeRecommendations({apiKey,model,question,selected,cards,fallback,followup=false,eventSearch=null,landmark=null,catalogFallback=null,fetchImpl=fetch}) {
 if(!cards.length)return fallback;
 const entries=selected.map((row,i)=>({nombre:row.nombre,municipio:row.municipio,hechos:recommendationFacts({...row,distancia_referencia:landmark?.nombre||row.distancia_referencia},cards[i],question,followup)}));
 return await groundedNarrative({entries,question,apiKey,model,followup,eventSearch,catalogFallback,fetchImpl})||fallback;
}
