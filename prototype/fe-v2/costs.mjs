// Standard text-token prices verified 2026-11-03. No cache discount assumed in examples.
// https://developers.openai.com/api/docs/models/gpt-5.4-mini
export const PRICES={input:0.75,cached:0.075,output:4.50};
export function costUSD({input_tokens=0,output_tokens=0,input_tokens_details={}}){
 const cached=input_tokens_details.cached_tokens||0;
 if(![input_tokens,output_tokens,cached].every(x=>Number.isSafeInteger(x)&&x>=0)||cached>input_tokens)throw Error('usage_invalid');
 return ((input_tokens-cached)*PRICES.input+cached*PRICES.cached+output_tokens*PRICES.output)/1e6;
}
export function createMeter(){
 const entries=[];return {record(stage,usage){entries.push({stage,usage:usage?structuredClone(usage):null,estimatedUSD:usage?costUSD(usage):null});},summary(){return {stageCalls:entries.length,pricedCalls:entries.filter(x=>x.usage).length,providerReportedTokenCostUSD:entries.reduce((n,x)=>n+(x.estimatedUSD||0),0),isInvoice:false,entries:structuredClone(entries)};}};
}
export function examples(){return [
 {name:'4 turnos breves',turns:4,inputPerTurn:5000,outputPerTurn:700},
 {name:'8 turnos habituales',turns:8,inputPerTurn:8000,outputPerTurn:1100},
 {name:'12 turnos exigentes',turns:12,inputPerTurn:16000,outputPerTurn:1800},
 ].map(x=>({...x,note:'Entrada y salida sumadas entre planificación, redacción y revisión, no por llamada.',estimatedUSD:costUSD({input_tokens:x.turns*x.inputPerTurn,output_tokens:x.turns*x.outputPerTurn})}));}
