import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
// Pure planning only: never changes a ledger, requests a secret, or sends HTTP.
export function planCountRetry(state) {
 const s=structuredClone(state);
 const cap=500000000,countHold=300000000,outputHold=2200*4500;
 if(s.version!==2||s.model!=='gpt-5.4-mini-2026-03-17'||s.limitUSD!==0.5||!Number.isSafeInteger(s.reserved)||s.reserved<0||s.reserved>cap)throw new Error('retry_ledger_invalid');
 const remaining=cap-s.reserved;
 const eligible=s.pending==='count'&&s.stopped==='evaluation_token_count_uncertain';
 const historical=(s.events||[]).reduce((n,e)=>n+Math.round(e.reservedUSD*1e9),0);
 if(!Number.isSafeInteger(historical))throw new Error('retry_history_invalid');
 const holdAccounted=eligible&&s.reserved-historical===countHold;
 const archived=holdAccounted?{...s,pending:null,stopped:null,closedUnknownAttempts:[...(s.closedUnknownAttempts||[]),{phase:'count',outcome:'unknown_closed_for_retry',heldNanodollars:countHold,generationCalls:s.calls,tokenCountCalls:s.counts,originalStopCode:s.stopped,charge:'unknown_not_reconciled'}]}:null;
 return {
  mode:'OFFLINE_READ_ONLY_RETRY_PLAN',eligibleCountOnly:eligible,unknownHoldAccounted:holdAccounted,
  preservedReservedUSD:s.reserved/1e9,remainingUSD:remaining/1e9,
  closureCandidate:archived,
  countRetry:{requiredReserveUSD:countHold/1e9,fits:remaining>=countHold},
  directGeneration:{documentedInputUpperTokens:400000,maxOutputTokens:2200,requiredReserveUSD:(countHold+outputHold)/1e9,fits:remaining>=countHold+outputHold},
  twoDirectGenerations:{requiredReserveUSD:2*(countHold+outputHold)/1e9,fits:remaining>=2*(countHold+outputHold),maximumAffordableTotalInputTokens:Math.max(0,Math.floor((remaining-2*outputHold)/750))},
  smallerTextBound:{accepted:false,reason:'UTF8 bounds literal text but not the complete model-specific Responses/tool serialization. A reconstructed envelope fingerprint is not a saved provider count receipt for the new request.'},
  ready:false,reason:!eligible?'not_an_eligible_count_only_failure':!holdAccounted?'unknown_hold_not_accounted':'no_verified_smaller_input_bound_within_remaining_cap',
 };
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const ledger=new URL('../../evidence/live-budget-ledger.json',import.meta.url);
 const {closureCandidate,...report}=planCountRetry(JSON.parse(fs.readFileSync(ledger,'utf8')));
 console.log(JSON.stringify(report,null,2));
}
