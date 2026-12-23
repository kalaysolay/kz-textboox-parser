import fs from 'node:fs/promises';
import path from 'node:path';
import {hasOpenReviewIssues} from './review.mjs';
import {sumUsage} from './generation-usage.mjs';
const read=async file=>{try{return JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT'||e instanceof SyntaxError)return null;throw e;}};
export async function bookOverview(pipeline,book,entries){
 const candidates=[...pipeline.jobs.values()].map(job=>({job,dir:job.dir,archived:false}));
 const archive=path.join(pipeline.root,'.local/generation-archive');let dirs=[];
 try{dirs=await fs.readdir(archive);}catch(e){if(e.code!=='ENOENT')throw e;}
 for(const dir of dirs){const base=path.join(archive,dir),manifest=await read(path.join(base,'manifest.json'));
 for(const id of manifest?.jobs??[]){const job=await read(path.join(base,'jobs',id+'.json'));if(job)candidates.push({job,dir:path.join(base,'package'),archived:true});}}
 const rows=book.topics.map(topic=>({...topic,versions:[]}));
 for(const {job,dir,archived} of candidates){
 const brief=await read(path.join(dir,'00-Заказ.json'));
 // Старые заказы связываем по пути учебника и ID темы, не по названию.
 if(job.bookId!==book.id&&brief?.parsedTextbookPath!==book.parsedTextbookPath)continue;
 const row=rows.find(t=>t.id===(job.topicId??brief?.textbookTopic?.id));if(!row)continue;
 const entry=!archived?entries.find(e=>e.doc?.id===job.lessonId):null;
 const review=entry?await read(path.join(path.dirname(entry.file),'04-Ревью.json')):null;
 const expected=review?.lessonSha256??review?.sha256??review?.sourceSha256??review?.documentSha256??review?.targetSha256??review?.lesson?.sha256;
 const ready=!!entry&&expected===entry.hash&&review?.verdict==='ready_for_preview'&&!hasOpenReviewIssues(review);
 const publicJob=pipeline.publicJob(job);
 const summary=Object.fromEntries(['id','lessonId','title','createdAt','status','stage','message','ai','usage'].filter(k=>publicJob[k]!==undefined).map(k=>[k,publicJob[k]]));
 row.versions.push({...summary,archived,lesson:entry?{id:entry.doc.id,ready,status:entry.doc.status,revision:entry.doc.revision}:null});}
 for(const row of rows){row.versions.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));row.usage=sumUsage(row.versions);row.job=row.versions.find(v=>!v.archived)??null;}
 return {rows,usage:sumUsage(rows.flatMap(r=>r.versions))};}

export async function archivedVersion(pipeline,id){
 if(!/^[a-f0-9]{24}$/.test(id))return null;
 const root=path.join(pipeline.root,'.local/generation-archive');let dirs=[];
 try{dirs=await fs.readdir(root,{withFileTypes:true});}catch(e){if(e.code==='ENOENT')return null;throw e;}
 for(const dir of dirs){if(!dir.isDirectory()||dir.isSymbolicLink())continue;
 const base=path.join(root,dir.name);const manifest=await read(path.join(base,'manifest.json'));if(!manifest?.jobs?.includes(id))continue;
 const job=await read(path.join(base,'jobs',id+'.json'));if(!job)return null;
 const pack=path.join(base,'package');for(const file of await fs.readdir(pack,{withFileTypes:true})){if(!file.isFile()||file.isSymbolicLink()||!file.name.endsWith('.lesson.json'))continue;const doc=await read(path.join(pack,file.name));if(doc?.id===job.lessonId)return doc;}
 }return null;
}
