import {createHash} from 'node:crypto';
export const originalHashes={budget:'d167bb52adb7e2e73834bf2a7632a6b2e7ecad77f2c2ad0963416a16376327da',result:'fb7efe2b479fcb590d7c3ec00a56f541bf86ac4ca6c1a181e8a2dd63348abb4c'};
export const hash=x=>createHash('sha256').update(x).digest('hex');
// One diagnostic retry of a TERMINAL rejected turn, never replay an uncertain request.
export function continuationPlan({budgetBytes,resultBytes,started=false,locked=false}){
 const no=reason=>({ready:false,reason});
 if(started||locked)return no('continuation_already_started_or_locked');
 if(hash(budgetBytes)!==originalHashes.budget||hash(resultBytes)!==originalHashes.result)return no('original_outcome_changed_inspect_first');
 const b=JSON.parse(budgetBytes),r=JSON.parse(resultBytes);
 if(b.pending!==null||b.generations!==7||b.counts!==7||b.limitUSD!==2||r.scope!=='ONE_SEGMENTS_CORRECTION_TURN_NOT_FULL_SUITE'||r.result?.error!=='draft_unverified'||r.result?.metrics?.stageCalls!==3||r.budget?.pending!==null)return no('outcome_not_known_terminal');
 const nextMax=3,remainingGenerations=45-b.generations,remainingCounts=45-b.counts;
 const maxAdded=nextMax*(12000*750+2200*4500+12000*750);
 const upper=b.reserved+maxAdded+300000000;
 if(remainingGenerations<nextMax||remainingCounts<nextMax||upper>2e9)return no('accumulated_budget_or_call_limit');
 return {ready:true,scope:'ONE_FINAL_REVIEW_SYNTHETIC_TURN',limitUSD:2,existingReservedUSD:b.reserved/1e9,maxAdditionalGenerations:3,maxAdditionalCounts:3,maxAdditionalTurnAttempts:1,conservativeAfterUSD:(b.reserved+maxAdded)/1e9,withUncertainCountHoldUSD:upper/1e9};
}
