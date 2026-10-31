// Evaluation-only adapter. No Supabase connection and no real account access.
export function publicSnapshotClient(tables){
 const allowed=new Set(['Municipios','Area','categoriaEventos','LugaresTuristicos','fe_user_memory']);
 return {auth:{getUser:async token=>token==='synthetic-evaluation'?{data:{user:{id:'synthetic-evaluation-user'}}}:{data:{},error:{message:'not_authenticated'}}},from(table){
  if(!allowed.has(table))throw new Error('evaluation_source_not_allowed');
  const filters=[];let range=null,single=false;
  const q={select(){return q;},eq(k,v){filters.push(r=>r[k]===v);return q;},in(k,values){filters.push(r=>values.includes(r[k]));return q;},order(){return q;},range(a,b){range=[a,b];return q;},maybeSingle(){single=true;return q;},then(resolve,reject){
   let data=table==='fe_user_memory'?[]:(tables[table]||[]).filter(r=>filters.every(fn=>fn(r)));
   if(range)data=data.slice(range[0],range[1]+1);
   return Promise.resolve({data:single?data[0]||null:data,error:null}).then(resolve,reject);
  }};
  return q;
 }};
}
