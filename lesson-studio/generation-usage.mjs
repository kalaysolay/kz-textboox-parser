// Сохраняем usage каждого ответа, включая повторные попытки.
export function usageFromEvent(runtime,event){
 const u=runtime==='codex'&&event.type==='turn.completed'?event.usage:null;
 if(u&&Number.isFinite(u.input_tokens)&&Number.isFinite(u.output_tokens))return {input:u.input_tokens,output:u.output_tokens,cached:u.cached_input_tokens??0};
 const t=runtime==='opencode'&&event.type==='step_finish'?event.part?.tokens:null;
 if(t&&Number.isFinite(t.input)&&Number.isFinite(t.output))return {input:t.input+(t.cache?.read??0)+(t.cache?.write??0),output:t.output+(t.reasoning??0),cached:t.cache?.read??0};
 return null;
}
export function sumUsage(jobs){const records=jobs.flatMap(j=>j.usage??[]);return {known:records.length>0,partial:jobs.some(j=>!j.usage?.length),input:records.reduce((n,u)=>n+u.input,0),output:records.reduce((n,u)=>n+u.output,0),cached:records.reduce((n,u)=>n+(u.cached??0),0)};}
