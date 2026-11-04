import fs from 'node:fs';import {createHash} from 'node:crypto';
export const originalHashes={budget:'6e37ffb71d348630478f07956e23737fe8a525ab83f14241e9f6d3fef0aade01',result:'a2505eb5c21fbe1038611c21f6619510d8bcd98fbad8d19e1d81c09730c0f3e9'};
export const firstQuestion='¿Qué puedo hacer el próximo weekend en Ponce, con mi pareja e hijas?';
export const hash=x=>createHash('sha256').update(x).digest('hex');
// One diagnostic retry of a TERMINAL rejected turn, never replay an uncertain request.
export function continuationPlan({budgetBytes,resultBytes,started=false,locked=false}){
 const no=reason=>({ready:false,reason});
 if(started||locked)return no('continuation_already_started_or_locked');
 if(hash(budgetBytes)!==originalHashes.budget||hash(resultBytes)!==originalHashes.result)return no('original_outcome_changed_inspect_first');
 const b=JSON.parse(budgetBytes),r=JSON.parse(resultBytes);
 if(b.pending!==null||b.generations!==2||b.counts!==2||b.limitUSD!==2||r.stopped!=='draft_unverified'||r.conversations?.length!==1||r.conversations[0].turns.length!==1||r.conversations[0].turns[0].question!==firstQuestion)return no('outcome_not_known_terminal');
 const nextMax=3,remainingGenerations=45-b.generations,remainingCounts=45-b.counts;
 const maxAdded=nextMax*(12000*750+2200*4500+12000*750);
 const upper=b.reserved+maxAdded+300000000;
 if(remainingGenerations<nextMax||remainingCounts<nextMax||upper>2e9)return no('accumulated_budget_or_call_limit');
 return {ready:true,scope:'ONE_TERMINAL_SYNTHETIC_TURN_DIAGNOSTIC_RETRY',limitUSD:2,existingReservedUSD:b.reserved/1e9,maxAdditionalGenerations:3,maxAdditionalCounts:3,maxAdditionalTurnAttempts:1,conservativeAfterUSD:(b.reserved+maxAdded)/1e9,withUncertainCountHoldUSD:upper/1e9};
}
export function beginContinuation({budgetPath,resultPath,ticketPath}){
 const plan=continuationPlan({budgetBytes:fs.readFileSync(budgetPath),resultBytes:fs.readFileSync(resultPath),started:fs.existsSync(ticketPath),locked:fs.existsSync(budgetPath+'.lock')});
 if(!plan.ready)throw Error(plan.reason);
 // Exclusive durable ticket BEFORE any provider request. A crash does not reopen it.
 fs.writeFileSync(ticketPath,JSON.stringify({version:1,state:'started',originalHashes,plan},null,2)+'\n',{flag:'wx',mode:0o600});return plan;
}
export async function runOneContinuation({engine,onResult}){
 const {initialState}=await import('./state.mjs');
 const result=await engine.turn(initialState(),firstQuestion);
 await onResult(result);return result; // never loops/retries, even on draft_unverified
}
