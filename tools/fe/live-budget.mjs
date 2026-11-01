import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
// A local gate around every real provider request. Prices verified 2026-10-31:
// https://developers.openai.com/api/docs/models/gpt-5.4-mini
const INPUT_NANODOLLARS=750,OUTPUT_NANODOLLARS=4500;
const MODELS=new Set(['gpt-5.4-mini','gpt-5.4-mini-2026-03-17']);
// Never retain provider bodies, raw error messages, request headers or inputs.
const safeErrorNames=new Set(['Error','TypeError','SyntaxError','TimeoutError','AbortError','RangeError']);
const safeCauseCodes=new Set(['ENOTFOUND','EAI_AGAIN','ECONNRESET','ECONNREFUSED','ENETUNREACH','EHOSTUNREACH','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_SOCKET','ERR_TLS_CERT_ALTNAME_INVALID','CERT_HAS_EXPIRED','DEPTH_ZERO_SELF_SIGNED_CERT','UNABLE_TO_VERIFY_LEAF_SIGNATURE']);
function safeFailure(error){
 const codes=[error?.code,error?.cause?.code,...(Array.isArray(error?.cause?.errors)?error.cause.errors.slice(0,4).map(e=>e?.code):[])].filter(c=>safeCauseCodes.has(c));
 return {errorType:safeErrorNames.has(error?.name)?error.name:'OtherError',causeCodes:[...new Set(codes)]};
}
function safeResponse(response){
 const requestId=response.headers?.get('x-request-id');
 return {httpStatus:response.status,...(/^req_[a-zA-Z0-9]{6,100}$/.test(requestId||'')?{providerRequestId:requestId}:{})};
}

export function createLiveBudget({fetchImpl=fetch,limitUSD=0.50,maxCalls=20,ledgerPath=null}={}){
 if(ledgerPath instanceof URL)ledgerPath=fileURLToPath(ledgerPath);
 const ceiling=Math.floor(limitUSD*1e9);
 let saved=ledgerPath&&fs.existsSync(ledgerPath)?JSON.parse(fs.readFileSync(ledgerPath,'utf8')):null;
 if(saved&&(saved.version!==2||saved.model!=='gpt-5.4-mini-2026-03-17'||saved.limitUSD!==limitUSD||!Number.isSafeInteger(saved.reserved)||saved.reserved<0||saved.reserved>ceiling))throw new Error('evaluation_ledger_invalid');
 if(saved?.continuationScope){if(saved.continuationScope.id!=='two-observed-corrections-total-2usd'||saved.limitUSD!==2||saved.continuationScope.generationCeiling>20)throw new Error('evaluation_scope_invalid');maxCalls=Math.min(maxCalls,saved.continuationScope.generationCeiling);}
 const events=saved?.events||[],diagnostics=saved?.diagnostics||[];
 let reserved=saved?.reserved||0,calls=saved?.calls||0,counts=saved?.counts||0,stopped=saved?.stopped||null,inFlight=false,pending=saved?.pending||null;
 if(pending&&!stopped)stopped='evaluation_previous_call_uncertain';
 const persist=()=>{if(!ledgerPath)return;const tmp=ledgerPath+'.tmp';fs.writeFileSync(tmp,JSON.stringify({...saved,version:2,model:'gpt-5.4-mini-2026-03-17',limitUSD,reserved,calls,counts,stopped,pending,events,diagnostics},null,2)+'\n',{mode:0o600});fs.renameSync(tmp,ledgerPath);};
 persist();
 const record=(kind,stage,fields={})=>{diagnostics.push({kind,stage,at:new Date().toISOString(),...fields});persist();};
 const stop=code=>{stopped=code;persist();throw Object.assign(new Error(code),{code});};
 const hold=amount=>{if(reserved+amount>ceiling)stop('evaluation_budget_limit');reserved+=amount;persist();};
 const summary=()=>({limitUSD,reservedUpperUSD:reserved/1e9,generationCalls:calls,tokenCountCalls:counts,stopped,pending,events,diagnostics});
 const guardedFetch=async(url,options={})=>{
  if(stopped)stop(stopped);
  if(inFlight)stop('parallel_evaluation_requests_denied');
  if(url!=='https://api.openai.com/v1/responses'||options.method!=='POST')stop('evaluation_endpoint_denied');
  let body;try{body=JSON.parse(options.body);}catch{stop('evaluation_payload_invalid');}
  const allowed=new Set(['model','store','max_output_tokens','input','instructions','tools','tool_choice','parallel_tool_calls','text','reasoning']);
  if(!body||typeof body!=='object'||Object.keys(body).some(k=>!allowed.has(k)))stop('evaluation_payload_denied');
  if(!body.reasoning||body.reasoning.effort!=='none'||Object.keys(body.reasoning).length!==1)stop('evaluation_reasoning_denied');
  if(!MODELS.has(body.model)||body.store!==false||!Number.isSafeInteger(body.max_output_tokens)||body.max_output_tokens<1||body.max_output_tokens>2200)stop('evaluation_model_or_limits_denied');
  if(body.conversation||body.previous_response_id||typeof body.input!=='string'||Buffer.byteLength(options.body)>50000)stop('evaluation_payload_denied');
  if(body.tools?.some(t=>t.type!=='function'||t.name!=='search_catalog'))stop('evaluation_tool_denied');
  if(saved?.continuationScope&&(!Array.isArray(body.tools)||body.tools.length!==1))stop('evaluation_targeted_request_denied');
  let input;try{input=JSON.parse(body.input);}catch{stop('evaluation_input_invalid');}
  if(input.preferencias_consentidas)stop('evaluation_private_preferences_denied');
  if(calls>=maxCalls)stop('evaluation_call_limit');
  // Hold $0.30 before counting: a full 400,000-token input at the
  // stated rate. A count timeout keeps this hold and stops the batch. We charge
  // successful counting conservatively as another input, without claiming that
  // this endpoint itself is billed. There is no automatic retry.
  const countHold=300000000;
  hold(countHold);pending='count';counts++;inFlight=true;persist();
  const countBody=Object.fromEntries(['model','input','instructions','tools','tool_choice','parallel_tool_calls','text','reasoning'].filter(k=>body[k]!==undefined).map(k=>[k,body[k]]));
  let counted;
  try{
   record('count','dispatch_attempted');
   const res=await fetchImpl('https://api.openai.com/v1/responses/input_tokens',{method:'POST',headers:options.headers,signal:AbortSignal.timeout(10000),body:JSON.stringify(countBody)});
   record('count','http_response',safeResponse(res));
   if(!res.ok)stop('evaluation_token_count_failed');
   counted=await res.json();
   if(counted.object!=='response.input_tokens'||!Number.isSafeInteger(counted.input_tokens)||counted.input_tokens<0||counted.input_tokens>400000)stop('evaluation_token_count_invalid');
  }catch(error){if(!stopped)stopped='evaluation_token_count_uncertain';inFlight=false;record('count','error',{stopCode:stopped,...safeFailure(error)});persist();throw Object.assign(new Error(stopped),{code:stopped});}
  const inputCost=counted.input_tokens*INPUT_NANODOLLARS;
  reserved+=inputCost-countHold;
  events.push({kind:'count',inputTokens:counted.input_tokens,reservedUSD:inputCost/1e9});pending=null;persist();
  if(stopped){inFlight=false;stop(stopped);}
  if(counted.input_tokens>8000){inFlight=false;stop('evaluation_input_token_limit');}
  const generationHold=inputCost+body.max_output_tokens*OUTPUT_NANODOLLARS;
  try{hold(generationHold);}catch(error){inFlight=false;throw error;}
  pending='generation';calls++;persist();
  try{
   record('generation','dispatch_attempted');
   const response=await fetchImpl(url,options);
   record('generation','http_response',safeResponse(response));
   if(!response.ok)stop('evaluation_generation_failed');
   const payload=await response.clone().json(),usage=payload.usage;
   if(!usage||!Number.isSafeInteger(usage.input_tokens)||!Number.isSafeInteger(usage.output_tokens)||usage.input_tokens<0||usage.input_tokens>counted.input_tokens||usage.output_tokens<0||usage.output_tokens>body.max_output_tokens||!MODELS.has(payload.model))stop('evaluation_usage_uncertain');
   const actual=usage.input_tokens*INPUT_NANODOLLARS+usage.output_tokens*OUTPUT_NANODOLLARS;
   reserved+=actual-generationHold;
   events.push({kind:'generation',model:payload.model||body.model,inputTokens:usage.input_tokens,outputTokens:usage.output_tokens,reservedUSD:actual/1e9});pending=null;persist();
   return response;
  }catch(error){if(!stopped)stopped='evaluation_generation_uncertain';record('generation','error',{stopCode:stopped,...safeFailure(error)});persist();throw Object.assign(new Error(stopped),{code:stopped});}
  finally{inFlight=false;}
 };
 return {fetch:guardedFetch,summary};
}
