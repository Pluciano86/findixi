import {object,validate,draftSchema} from './contracts.mjs';
const citation=object({evidenceId:{type:'string'},stance:{type:'string',enum:['assert','unknown']}});
export const segmentsSchema=object({segments:{type:'array',maxItems:8,items:object({text:{type:'string',maxLength:300},evidence:{type:'array',maxItems:8,items:citation}})},cardIds:{type:'array',maxItems:3,items:{type:'string'}}});
// One authored text, one deterministic join. No matching, rewriting or fuzzy repair.
export function assembleSegments(value){
 if(!validate(value,segmentsSchema)||!value.segments.length||value.segments.some(s=>!s.text.trim()||new Set(s.evidence.map(e=>e.evidenceId)).size!==s.evidence.length))throw Error('segments_invalid');
 const message=value.segments.map(s=>s.text).join(' ');
 const claims=value.segments.flatMap(s=>s.evidence.map(e=>({...e,text:s.text})));
 const draft={message,claims,cardIds:[...value.cardIds]};
 if(!validate(draft,draftSchema))throw Error('segments_limits_invalid');
 return draft;
}
