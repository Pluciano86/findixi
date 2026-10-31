// Supported replacement for the former GPT-4.1 mini default, pinned for evals.
// https://developers.openai.com/api/docs/models/gpt-5.4-mini
export const DEFAULT_FE_MODEL='gpt-5.4-mini-2026-03-17';
export const isFeMigrationModel=model=>['gpt-5.4-mini','gpt-5.4-mini-2026-03-17'].includes(model);
export function modelRequestOptions(model){
 // Explicitly preserve a low-latency extraction workload. Do not send sampling
 // or reasoning parameters to legacy models configured by an existing caller.
 return isFeMigrationModel(model)?{reasoning:{effort:'none'}}:{};
}
