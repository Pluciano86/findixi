import {norm,dateValid} from './contracts.mjs';
import {puertoRicoDate,currentWeekend} from '../../netlify/functions/_shared/experience-events.js';
export const initialState=()=>({destination:null,visitTime:null,companions:null,adults:null,children:null,budget:null,basis:null,roof:null,cheap:false,exclude:[],kinds:[],from:null,to:null,history:[],offered:[],referents:[],turn:0});
export function transition(previous,plan,question,now){
 if(plan.operation==='inspect')return {...structuredClone(previous),turn:previous.turn+1};
 const state=plan.reset?initialState():structuredClone(previous);const q=norm(question);
 for(const key of plan.clear)state[key]=initialState()[key];
 for(const [k,v] of Object.entries(plan.patch))if(v!==null)state[k]=v;
 for(const key of ['adults','children'])if(state[key]!==null&&(!Number.isInteger(state[key])||state[key]<0||state[key]>50))throw Error('invalid_group');
 if(state.visitTime!==null&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(state.visitTime))throw Error('invalid_time');
 if(state.budget!==null&&(state.budget<0||state.budget>100000))throw Error('invalid_budget');
 // Recover decisive explicit evidence without guessing the rest of the household.
 if(/\b(?:pareja|hijas|hijos|familia)\b/.test(q))state.companions=question.slice(0,200);
 if(/\b(?:no quiero|sin) museos?\b/.test(q))state.exclude=[...new Set([...state.exclude,'museo'])];
 if(/\bsi quiero museos?\b/.test(q))state.exclude=state.exclude.filter(x=>norm(x)!=='museo');
 if(/\b(?:bajo techo|en interior)\b/.test(q)&&!/no (?:hace falta|necesito).*techo/.test(q))state.roof=true;
 if(/no (?:hace falta|necesito).*techo|puede ser al aire libre/.test(q))state.roof=null;
 if(/barato|economico|gastar poco/.test(q))state.cheap=true; // never means free
 if(plan.patch.budget!==null&&!/por persona|cada uno|para todos|todo el grupo|en total/.test(q))state.basis=previous.budget===plan.patch.budget?previous.basis:null;
 const today=puertoRicoDate(now),weekend=currentWeekend(question,today);
 if(weekend){state.from=weekend.desde;state.to=weekend.hasta;}
 else if(/\bhoy\b/.test(q)){state.from=today;state.to=today;}
 else if(/\bmanana\b/.test(q)){const d=new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);state.from=d.toISOString().slice(0,10);state.to=state.from;}
 else if(!/\b(?:fecha|lunes|martes|miercoles|jueves|viernes|sabado|domingo|semana|weekend|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b|\d{4} \d{2} \d{2}/.test(q)&&!plan.reset){state.from=previous.from;state.to=previous.to;}
 if(!dateValid(state.from)||!dateValid(state.to)||state.from&&state.to&&state.from>state.to)throw Error('invalid_window');
 state.turn=previous.turn+1;return state;
}
export function decisiveQuestion(state){
 if(!state.destination)return '¿En qué municipio quieres pasar ese rato?';
 if(norm(state.destination)!=='ponce')return 'Este prototipo solo consulta Ponce. ¿Quieres probar allí?';
 if(state.budget!==null&&!state.basis)return '¿Ese presupuesto es por persona o para todo el grupo?';
 if(state.budget!==null&&state.basis==='total'&&state.adults===null&&state.children===null)return '¿Cuántos adultos y menores van?';
 return null;
}
