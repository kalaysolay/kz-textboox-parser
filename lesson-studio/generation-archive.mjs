import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';

const fail=(code,message)=>Object.assign(new Error(message),{status:409,code});
export async function replacementState(pipeline,dir){
 const root=await fs.realpath(pipeline.root),real=await fs.realpath(dir);
 const relative=path.relative(root,real);
 if(!relative||relative.startsWith('..')||path.isAbsolute(relative)||path.resolve(dir)!==real||relative.split(path.sep).length!==3)throw fail('archive_path','Каталог урока находится за пределами разрешённого пакета.');
 const entries=[];
 async function walk(folder){for(const e of (await fs.readdir(folder,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
  if(e.isSymbolicLink())throw fail('archive_path','В пакете есть символическая ссылка. Перегенерация остановлена.');
  const file=path.join(folder,e.name);
  if(e.isDirectory())await walk(file);else if(e.isFile())entries.push([path.relative(real,file),createHash('sha256').update(await fs.readFile(file)).digest('hex')]);
 }}
 await walk(real);
 const jobs=[...pipeline.jobs.values()].filter(j=>path.resolve(j.dir)===real);
 if(jobs.some(j=>j.status==='running'||pipeline.running?.job===j))throw fail('pipeline_busy','Сначала остановите генерацию этого урока.');
 const token=createHash('sha256').update(JSON.stringify([real,entries,jobs.map(j=>[j.id,j.status,j.stage])])).digest('hex');
 return {token,title:path.basename(real),hasLesson:entries.some(([name])=>name.endsWith('.lesson.json')),jobs,dir:real};
}

export async function archiveGeneration(pipeline,dir,token){
 const state=await replacementState(pipeline,dir);
 if(token!==state.token)throw fail('replacement_changed','Старая запись изменилась. Подтвердите перегенерацию ещё раз.');
 for(const job of state.jobs)await Promise.all([pipeline.writes.get(job.id),pipeline.events.get(job.id)]);
 if((await replacementState(pipeline,dir)).token!==token)throw fail('replacement_changed','Старая запись изменилась. Подтвердите перегенерацию ещё раз.');
 const archive=path.join(pipeline.root,'.local/generation-archive',Date.now()+'-'+randomBytes(6).toString('hex'));
 await fs.mkdir(path.join(archive,'jobs'),{recursive:true});
 const moved=[];
 try{
  await fs.writeFile(path.join(archive,'manifest.json'),JSON.stringify({archivedAt:new Date().toISOString(),originalDir:state.dir,title:state.title,jobs:state.jobs.map(j=>j.id)},null,2));
  const dest=path.join(archive,'package');await fs.rename(state.dir,dest);moved.push([state.dir,dest]);
  for(const job of state.jobs){const file=path.join(pipeline.jobsDir,job.id+'.json'),target=path.join(archive,'jobs',job.id+'.json');await fs.rename(file,target);moved.push([file,target]);}
 }catch(error){for(const[from,to]of moved.reverse())await fs.rename(to,from);throw error;}
 for(const job of state.jobs){job.archived=true;pipeline.jobs.delete(job.id);}
 return {archived:true,title:state.title,archivePath:archive,removedJobIds:state.jobs.map(j=>j.id)};
}
