import {MODEL,planSchema,reviewSchema,validate} from './contracts.mjs';
import {segmentsSchema,assembleSegments} from './segments.mjs';
import {plannerPrompt,writerPrompt,reviewerPrompt} from './prompts.mjs';
// Transport is required by injection. No environment, key discovery or network fallback.
export function createResponsesProvider({request}){
 if(typeof request!=='function')throw Error('approved_transport_required');
 async function run(stage,input,schema,instructions){
  const body={model:MODEL,store:false,reasoning:{effort:'none'},max_output_tokens:2200,instructions,input:JSON.stringify(input)};
  if(stage==='decide')Object.assign(body,{tools:[{type:'function',name:'findixi_turn',strict:true,description:'Planifica una lectura validada y sin SQL del catálogo o una conversación.',parameters:schema}],tool_choice:{type:'function',name:'findixi_turn'},parallel_tool_calls:false});
  else body.text={format:{type:'json_schema',name:stage,strict:true,schema}};
  const payload=await request(body);let value;
  try {
  if(payload?.status!=='completed'||!payload.usage)throw Error('provider_incomplete');
  if(stage==='decide'){
   const calls=payload.output?.filter(x=>x.type==='function_call')||[];
   if(calls.length!==1||calls[0].name!=='findixi_turn')throw Error('provider_tool_invalid');
   value=JSON.parse(calls[0].arguments);
  }else{
   const text=payload.output?.flatMap(x=>x.content||[]).filter(x=>x.type==='output_text').map(x=>x.text).join('');value=JSON.parse(text);
  }
  if(!validate(value,schema))throw Error('provider_schema_invalid');
  return {value,usage:payload.usage};
  }catch(error){if(payload?.usage)error.usage=payload.usage;throw error;}
 }
 return {mode:'openai',decide:x=>run('decide',x,planSchema,plannerPrompt),compose:async x=>{const r=await run('compose',x,segmentsSchema,writerPrompt);try{return {...r,value:assembleSegments(r.value)};}catch(e){e.usage=r.usage;throw e;}},review:x=>run('review',x,reviewSchema,reviewerPrompt)};
}
