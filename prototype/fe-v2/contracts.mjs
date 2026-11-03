// Isolated V2 contracts. No imports from the deployed conversation router.
export const MODEL='gpt-5.4-mini-2026-03-17';
export const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
const str={type:['string','null']},num={type:['number','null']};
export const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const strings={type:'array',items:{type:'string'},maxItems:8};
export const planSchema=object({operation:{type:'string',enum:['discover','search','inspect','chat']},reset:{type:'boolean'},patch:object({destination:str,visitTime:str,companions:str,adults:num,children:num,budget:num,basis:{type:['string','null'],enum:['person','total',null]},roof:{type:['boolean','null']},cheap:{type:['boolean','null']},exclude:{...strings,type:['array','null']},kinds:{type:['array','null'],items:{type:'string',enum:['place','food','event']},maxItems:3},from:str,to:str}),clear:{...strings,items:{type:'string',enum:['visitTime','companions','adults','children','budget','basis','roof','cheap','exclude','kinds','from','to']}},targetIds:strings,detail:{type:['string','null'],enum:['menu','hours','entry','roof','eventDate',null]},product:str});
export const draftSchema=object({message:{type:'string',maxLength:700},claims:{type:'array',maxItems:8,items:object({evidenceId:{type:'string'},text:{type:'string'},stance:{type:'string',enum:['assert','unknown']}})},cardIds:{...strings,maxItems:3}});
export const reviewSchema=object({accepted:{type:'boolean'},allAssertionsCovered:{type:'boolean'},checkedEvidenceIds:strings,reason:{type:'string'}});
export function validate(v,s){
 if(s.enum&&!s.enum.includes(v))return false;
 const types=Array.isArray(s.type)?s.type:[s.type];const type=v===null?'null':Array.isArray(v)?'array':typeof v;
 if(!types.includes(type)||type==='number'&&!Number.isFinite(v))return false;
 if(type==='string'&&v.length>(s.maxLength??300))return false;
 if(type==='array'&&(v.length>(s.maxItems??8)||v.some(x=>!validate(x,s.items))))return false;
 if(type==='object'&&(!v||Object.keys(v).some(k=>!Object.hasOwn(s.properties,k))||s.required.some(k=>!Object.hasOwn(v,k))||Object.entries(s.properties).some(([k,p])=>!validate(v[k],p))))return false;
 return true;
}
export function emptyPlan(){return {operation:'discover',reset:false,patch:Object.fromEntries(Object.keys(planSchema.properties.patch.properties).map(k=>[k,null])),clear:[],targetIds:[],detail:null,product:null};}
export const dateValid=x=>x===null||typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
