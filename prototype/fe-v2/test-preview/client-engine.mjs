import {createEngine} from '../engine.mjs';
import {createCatalog,syntheticRecords} from '../catalog.mjs';
import {createFixtureProvider} from '../fixture-provider.mjs';
import {initialState} from '../state.mjs';

const day='2026-11-03';
// Demonstration stand-ins; no dump or credentials from any live account.
const places=[
 ['preview:1','Parque de Bombas','https://test.findixi.com/listadoLugares.html'],
 ['preview:2','Museo Castillo Serrallés','https://test.findixi.com/listadoLugares.html']
].map(([id,name,profile])=>({
 id,name,town:'Ponce',kind:'place',active:true,fixture:false,profile,photo:null,entryNumber:null,
 source:{label:'Ejemplo de identidad pública; horario sin confirmar',observedAt:null,url:profile},
 values:{identity:name+' está registrado en Ponce.'},
}));
const records=[...places,...syntheticRecords];
const provider=createFixtureProvider();
const normalReview=provider.review;
let simulate=false;
provider.review=async args=>simulate
 ? {value:{accepted:false,allAssertionsCovered:false,checkedEvidenceIds:args.draft.claims.map(c=>c.evidenceId),reason:'Simulación solicitada'},usage:null}
 : normalReview(args);
const engine=createEngine({catalog:createCatalog(async()=>structuredClone(records)),provider,clock:()=>new Date(day+'T16:00:00Z')});
let state=initialState();
export function resetPreview(){state=initialState();}
export async function previewTurn(question,{reject=false}={}){
 simulate=reject;
 try{const result=await engine.turn(state,question);state=result.state;return result;}
 finally{simulate=false;}
}
