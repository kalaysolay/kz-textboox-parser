export function trackedJobIds(jobs){return jobs.filter(j=>['running','queued'].includes(j.status)).map(j=>j.id);}
export function mergeJobs(previous,incoming,missing=[]){
 const jobs=new Map(previous.filter(j=>!missing.includes(j.id)).map(j=>[j.id,j]));
 for(const job of incoming)jobs.set(job.id,{...jobs.get(job.id),...job});
 return [...jobs.values()].sort((a,b)=>(b.createdAt??'').localeCompare(a.createdAt??'')||b.id.localeCompare(a.id));
}
export async function fetchGenerationFeed(api,jobs,{history=false,before}={}){
 const ids=trackedJobIds(jobs);
 const [status,page]=await Promise.all([
  api('/api/generation'+(ids.length?'?ids='+encodeURIComponent(ids.join(',')):'')),
  history?api('/api/generation/history?limit=20'+(before?'&before='+encodeURIComponent(before):'')):null
 ]);
 const missing=ids.filter(id=>!status.jobs.some(j=>j.id===id));
 const base=page&&!before?page.jobs:mergeJobs(jobs,page?.jobs??[]);
 return {jobs:mergeJobs(base,status.jobs,missing),...(page?{nextCursor:page.nextCursor}:{})};
}
