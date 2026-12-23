import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {LessonPipeline} from '../pipeline.mjs';
import {prepareParsedSource} from '../parsed-source.mjs';
import {progressSnapshot} from '../generation-progress.mjs';
import {renderProgress} from '../public/generation-progress-ui.js';
import {hasOpenReviewIssues} from '../review.mjs';
import {sourceTextView} from '../fast-pipeline.mjs';
import {applyRevision} from '../lesson-revision.mjs';
import {validateLesson} from '../core.mjs';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';

const pair=x=>({ru:x,kk:x}),sha=b=>createHash('sha256').update(b).digest('hex');
async function fixture(t,{externalSources=0,rejectFirst=false,interruptReview=false,missingText=false,omitReviewHash=false,minorEdit=false}={}){
 const repo=await fs.mkdtemp(path.join(os.tmpdir(),'studio-fast-')),root=path.join(repo,'lessons'),parsed=path.join(repo,'book.json');await fs.mkdir(root);
 const doc={metadata:{title:'Учебник',grade:5},source:{},topics_with_pages:[{id:'s10',page_start:36,page_end:37,topic_title:'Колесницы',full_text:missingText?'':'Колесницы использовали для передвижения и военных действий. Почему использовали колесницы?'}],example_tasks_v2:{textbook_tasks:[{task_id:'T42',topic_ref:'s10',page:36,question_text:'Для чего использовали колесницы?'},{task_id:'other',topic_ref:'other',page:36,question_text:'Чужой вопрос'}],structural_examples_for_generation:[{topic_ref:'s10',template:'Придуманный шаблон'}]}};
 await fs.writeFile(parsed,JSON.stringify(doc));let reviews=0,preparations=0;const calls=[];
 const pipeline=new LessonPipeline({repo,lessonsRoot:root,prepareSource:async()=>{preparations++;return {pdfPath:'original.pdf',pdfSha256:'a'.repeat(64),pages:[{bookPage:36,pdfPage:36,text:doc.topics_with_pages[0].full_text||'Содержимое из подготовленного PDF',pngPath:'page.png'}]};},runStage:async({job,key,dir,prompt})=>{
  calls.push(key);assert.match(prompt,/Дополнительные внешние источники — только казахстанские ресурсы/);assert.match(prompt,/evidenceNote/);assert.match(prompt,/зарубежный или непроверенный источник — major/);assert.equal(job.aiConfig.model,'fixture-model');assert.doesNotMatch(prompt,/Прочитай и выполняй скилл/);
  if(key==='author'||key==='review')assert.match(prompt,/каждый абзац — отдельный block/iu);
  const pack=JSON.parse(await fs.readFile(path.join(dir,'01-Источник учебника.json'),'utf8'));let data,file;
  if(key==='research'){data=[];file='Дополнительные источники.json';}
  if(key==='author'&&job.attempt){assert.match(prompt,/адресную доработку/);assert.doesNotMatch(prompt,/Шаблон структуры/);file='Правки.json';data={replace:[{id:'q',type:'question',origin:'adaptation',sourceRefs:['textbook'],sourceTaskId:'T42',sourcePages:[36],answerBasis:'Колесницы использовали для передвижения',content:pair('Для чего использовали колесницы?'),answer:pair('Колесницы служили для передвижения и военных действий.')}]};}
  else if(key==='author'){file=job.title+'.lesson.json';data={schemaVersion:2,id:job.lessonId,revision:job.attempt+1,status:'draft',grade:5,subject:pair('История'),title:pair(job.title),summary:pair('Описание'),objectives:pair(['Цель']),estimatedMinutes:5,sources:[pack.source],assets:[],blocks:[{id:'q',type:'question',origin:'adaptation',sourceRefs:['textbook'],sourceTaskId:pack.textbookTasks[0]?.id??null,sourcePages:[36],answerBasis:'Колесницы использовали для передвижения',content:pair('Для чего использовали колесницы?'),answer:pair('Для передвижения и военных действий.')}]};}
  if(key==='review'){reviews++;const before=await fs.readFile(path.join(dir,job.title+'.lesson.json'));if(minorEdit){const edited=JSON.parse(before);edited.summary=pair('Уточнённое описание');await fs.writeFile(path.join(dir,job.title+'.lesson.json'),JSON.stringify(edited));}if(interruptReview&&reviews===1)throw Object.assign(Error('temporary'),{status:503,code:'ai_limit'});file='04-Ревью.json';data={lessonSha256:sha(await fs.readFile(path.join(dir,job.title+'.lesson.json'))),verdict:rejectFirst&&reviews===1?'needs_rework':'ready_for_preview',issues:rejectFirst&&reviews===1?[{severity:'major',status:'open',blockId:'q',message:'Ответ не подтверждён учебником'}]:[],questionChecks:[{blockId:'q',sourceTaskId:'T42',answerSupported:true}],factChecks:[{supported:true}]};}
  if(key==='review'&&omitReviewHash)delete data.lessonSha256;
  if(key==='review'&&minorEdit)data.lessonSha256=prompt.match(/[a-f0-9]{64}/)[0];
  await fs.writeFile(path.join(dir,file),JSON.stringify(data));
 }});
 await pipeline.initialize();pipeline.config=async()=>({runtime:'codex',model:'fixture-model',executable:'codex',configSource:'file'});pipeline.available=async()=>({available:true,version:'fixture'});pipeline.books=async()=>[{id:'book',grade:5,subjectRu:'история',subjectKk:'Тарих',parsedTextbookPath:parsed,pdfTextbookPath:missingText?'original.pdf':null,topics:[{id:'topic',sourceId:'s10',title:'Колесницы',pageStart:36,pageEnd:37,textAvailable:!missingText}]}];
 t.after(async()=>{await pipeline.close();await Promise.allSettled([...pipeline.writes.values()]);await fs.rm(repo,{recursive:true,force:true});});
 const start=()=>pipeline.start({bookId:'book',topicId:'topic',externalSources});
 const settled=async()=>{for(let i=0;i<500;i++){if(!pipeline.running)return pipeline.list()[0];await new Promise(r=>setTimeout(r,5));}throw Error('did not settle');};
 return{repo,parsed,pipeline,calls,start,settled,get preparations(){return preparations;}};
}

test('parsed JSON without PDF reaches author and reviewer in exactly two model calls',async t=>{
 const f=await fixture(t);await f.start();const j=await f.settled();assert.equal(j.status,'completed');assert.deepEqual(f.calls,['author','review']);assert.equal(f.preparations,0);assert.deepEqual(j.stagePlan.map(s=>s.key),['source','author','review']);
 const raw=f.pipeline.jobs.get(j.id),pack=JSON.parse(await fs.readFile(path.join(raw.dir,'01-Источник учебника.json'),'utf8'));
 assert.deepEqual(pack.textbookTasks.map(q=>q.id),['T42']);assert.equal(pack.source.sha256,sha(await fs.readFile(f.parsed)));assert.equal(pack.inputMode,'parsed_json');assert.ok(j.totalDurationMs>=0);
 const journal=(await fs.readFile(path.join(raw.dir,'Журнал.jsonl'),'utf8')).split('\n').filter(Boolean).map(JSON.parse);assert.ok(journal.some(e=>e.event==='source_loaded'&&e.mode==='parsed_json'));assert.ok(journal.filter(e=>e.event==='stage_completed').every(e=>e.durationMs>=0));
});

test('research is called only when an additional source is requested',async t=>{
 const f=await fixture(t,{externalSources:1});await f.start();assert.equal((await f.settled()).status,'completed');assert.deepEqual(f.calls,['research','author','review']);
});

test('resume accepts saved wrapped research without another search or loss of metadata',async t=>{
 const f=await fixture(t,{externalSources:1}),execute=f.pipeline.execute;
 f.pipeline.execute=async args=>{await execute(args);if(args.key==='research')await fs.writeFile(path.join(args.dir,'Дополнительные источники.json'),JSON.stringify({sources:[{id:'a'},{id:'b'}]}));};
 await f.start();let j=await f.settled();assert.equal(j.errorCode,'research_budget');assert.deepEqual(f.calls,['research']);
 const state=f.pipeline.jobs.get(j.id),file=path.join(state.dir,'Дополнительные источники.json'),bytes=JSON.stringify({schemaVersion:2,sources:[{id:'a'}],note:'Замечания исследователя'});await fs.writeFile(file,bytes);
 await f.pipeline.resume(j.id);j=await f.settled();assert.equal(j.status,'completed');assert.deepEqual(f.calls,['research','author','review']);assert.equal(await fs.readFile(file,'utf8'),bytes);
 assert.match(await fs.readFile(path.join(state.dir,'Журнал.jsonl'),'utf8'),/research_reused/);
 assert.equal(j.completed.find(s=>s.stage==='research').sha256,sha(Buffer.from(bytes)));
});

test('typing an exact unique textbook title also selects the direct JSON path',async t=>{
 const f=await fixture(t);await f.pipeline.start({bookId:'book',topicRu:'Колесницы',externalSources:0});
 const job=await f.settled();assert.equal(job.pipelineVersion,2);assert.equal(job.status,'completed');assert.deepEqual(f.calls,['author','review']);
});

test('content rejection returns to a separate author and reviewer, never replans or reparses',async t=>{
 const f=await fixture(t,{rejectFirst:true});await f.start();assert.equal((await f.settled()).status,'completed');assert.deepEqual(f.calls,['author','review','author','review']);assert.equal(f.preparations,0);
});

test('interrupted review resumes without model author or source preparation repeated',async t=>{
 const f=await fixture(t,{interruptReview:true});await f.start();let j=await f.settled();assert.equal(j.status,'needs_attention');
 assert.doesNotMatch(j.currentAction,/ожидается/);assert.match(j.currentAction,/ошибкой/);
 const state=f.pipeline.jobs.get(j.id),view=await fs.readFile(path.join(state.dir,'01-Текст учебника.txt'),'utf8');assert.match(view,/Колесницы использовали/);
 await f.pipeline.resume(j.id);j=await f.settled();assert.equal(j.status,'completed');assert.deepEqual(f.calls,['author','review','review']);assert.equal(f.preparations,0);
});

test('text view keeps the complete section readable without long JSON string truncation',()=>{
 const text=('История Қазақстан 960 год. '.repeat(500))+'\n'+'я'.repeat(500);
 const view=sourceTextView({text});assert.equal(view.replace(/\s/gu,''),text.replace(/\s/gu,''));
 assert.ok(view.split('\n').every(line=>line.trimEnd().length<=160));
});

test('missing full text uses local PDF preparation without an AI parser or planner',async t=>{
 const f=await fixture(t,{missingText:true});await f.start();assert.equal((await f.settled()).status,'completed');assert.equal(f.preparations,1);assert.deepEqual(f.calls,['author','review']);
});

test('incomplete parsed sections are not silently used as complete source material',async t=>{
 const f=await fixture(t);const d=JSON.parse(await fs.readFile(f.parsed,'utf8'));d.topics_with_pages[0].full_text_status={truncated:true};await fs.writeFile(f.parsed,JSON.stringify(d));
 assert.equal(await prepareParsedSource({brief:{textbookTopic:{sourceId:'s10'},parsedTextbookPath:f.parsed},dir:f.repo}),null);
});

test('total generation time is distinct from current stage and freezes on pause',()=>{
 const now=Date.parse('2026-10-29T00:03:00Z'),job={status:'running',activeDurationMs:60000,runStartedAt:'2026-10-29T00:01:00Z',stageStartedAt:'2026-10-29T00:02:00Z'};
 const p=progressSnapshot(job,null,now);assert.equal(p.totalDurationMs,180000);assert.equal(p.stageDurationMs,60000);
 const html=renderProgress({...job,...p},String);assert.match(html,/Генерация всего/);assert.match(html,/3 мин 0 с/);assert.match(html,/Текущий этап/);
 job.status='interrupted';assert.equal(progressSnapshot(job,null,now+60000).totalDurationMs,60000);
});

test('a ready label cannot override the editor explicitly finding unsupported facts or answers',()=>{
 assert.equal(hasOpenReviewIssues({verdict:'ready_for_preview',issues:[],factChecks:[{supported:false}]}),true);
 assert.equal(hasOpenReviewIssues({verdict:'ready_for_preview',issues:[],questionChecks:[{blockId:'q',answerSupported:false}]}),true);
 assert.equal(hasOpenReviewIssues({verdict:'ready_for_preview',issues:[],questionChecks:[{answerSupported:true}]}),false);
});


test('server binds a review to actual bytes without asking the model to compute a hash',async t=>{
 const f=await fixture(t,{omitReviewHash:true}),execute=f.pipeline.execute;f.pipeline.execute=async args=>{await execute(args);if(args.key==='review'){const file=path.join(args.dir,'04-Ревью.json'),data=JSON.parse(await fs.readFile(file,'utf8'));data.lessonSha256='stale-model-value';await fs.writeFile(file,JSON.stringify(data));}};await f.start();const j=await f.settled();assert.equal(j.status,'completed');
 const state=f.pipeline.jobs.get(j.id),report=JSON.parse(await fs.readFile(path.join(state.dir,'04-Ревью.json'),'utf8'));
 assert.equal(report.hashBoundBy,'lesson-studio');assert.equal(report.lessonSha256,sha(await fs.readFile(path.join(state.dir,state.title+'.lesson.json'))));
 assert.match(await fs.readFile(path.join(state.dir,'Журнал.jsonl'),'utf8'),/review_bound/);
});

test('minor reviewer edits are bound to the final file while keeping the reviewed input hash',async t=>{
 const f=await fixture(t,{minorEdit:true});await f.start();const j=await f.settled();assert.equal(j.status,'completed');
 const state=f.pipeline.jobs.get(j.id),report=JSON.parse(await fs.readFile(path.join(state.dir,'04-Ревью.json'),'utf8'));
 assert.notEqual(report.reviewInputSha256,report.lessonSha256);assert.equal(report.lessonSha256,sha(await fs.readFile(path.join(state.dir,state.title+'.lesson.json'))));assert.deepEqual(f.calls,['author','review']);
});

test('review interrupted after editing resumes with a fresh review of the changed bytes',async t=>{
 const f=await fixture(t,{interruptReview:true,minorEdit:true});await f.start();let j=await f.settled();
 const state=f.pipeline.jobs.get(j.id),file=path.join(state.dir,state.title+'.lesson.json');
 assert.equal(j.status,'needs_attention');assert.notEqual(state.completed.find(s=>s.stage==='author').sha256,sha(await fs.readFile(file)));
 const execute=f.pipeline.execute;
 f.pipeline.execute=async args=>{
  if(args.key==='review'){
   assert.equal(args.job.completed.some(s=>s.stage==='author'),false);
   const check=JSON.parse(await fs.readFile(path.join(args.dir,'Проверка.json'),'utf8'));
   assert.equal(check.lessonSha256,sha(await fs.readFile(file)));
  }
  return execute(args);
 };
 await f.pipeline.resume(j.id,{aiOverride:{model:'fixture-model'}});j=await f.settled();
 assert.equal(j.status,'completed');assert.deepEqual(f.calls,['author','review','review']);
 assert.match(await fs.readFile(path.join(state.dir,'Журнал.jsonl'),'utf8'),/stage_invalidated/);
});

test('rejected review with edits can be retried without accepting its contradictory ready verdict',async t=>{
 const f=await fixture(t,{minorEdit:true}),execute=f.pipeline.execute;let reject=true;
 f.pipeline.execute=async args=>{
  await execute(args);
  if(args.key==='review'&&reject){
   const file=path.join(args.dir,'04-Ревью.json'),report=JSON.parse(await fs.readFile(file,'utf8'));
   report.factChecks=[{supported:false,notes:'Утверждение уже удалено'}];await fs.writeFile(file,JSON.stringify(report));
  }
 };
 await f.start();let j=await f.settled();assert.equal(j.errorCode,'review_rejected');assert.equal(j.status,'needs_attention');
 reject=false;await f.pipeline.resume(j.id);j=await f.settled();assert.equal(j.status,'completed');
 assert.deepEqual(f.calls,['author','review','author','review','review']);
});

test('changed review candidate never bypasses changed source protection or missing lesson protection',async t=>{
 const f=await fixture(t,{interruptReview:true,minorEdit:true});await f.start();const j=await f.settled(),state=f.pipeline.jobs.get(j.id);
 const source=path.join(state.dir,'01-Источник учебника.json'),bytes=await fs.readFile(source);
 await fs.appendFile(source,' ');
 await assert.rejects(f.pipeline.resume(j.id),e=>e.code==='stage_changed');
 assert.equal(state.completed.some(s=>s.stage==='author'),true);
 await fs.writeFile(source,bytes);await fs.unlink(path.join(state.dir,state.title+'.lesson.json'));
 await assert.rejects(f.pipeline.resume(j.id),e=>e.code==='stage_changed');assert.deepEqual(f.calls,['author','review']);
});

test('fixed checks can be closed explicitly but explanatory notes alone never close a failed check',()=>{
 for(const status of ['fixed','closed','accepted'])assert.equal(hasOpenReviewIssues({factChecks:[{supported:false,status}],questionChecks:[{answerSupported:false,status}]}),false);
 assert.equal(hasOpenReviewIssues({factChecks:[{supported:false,notes:'Удалено из урока'}]}),true);
});

const callout=text=>({id:'note',type:'callout',tone:'summary',origin:'adaptation',sourceRefs:['textbook'],content:pair(text)});

test('revision changes only the patched blocks, keeps the rest identical and re-reviews the whole lesson',async t=>{
 const f=await fixture(t,{rejectFirst:true}),execute=f.pipeline.execute,prompts=[];let before;
 f.pipeline.execute=async args=>{
  prompts.push([args.key,args.prompt]);await execute(args);
  const file=path.join(args.dir,args.job.title+'.lesson.json');
  if(args.key==='author'&&!args.job.attempt){const doc=JSON.parse(await fs.readFile(file,'utf8'));doc.blocks.unshift(callout('Вывод'));await fs.writeFile(file,JSON.stringify(doc));before=doc;}
  // Прямую правку урока автором сервер не принимает: источник истины — Правки.json.
  if(args.key==='author'&&args.job.attempt)await fs.writeFile(file,'{}');
 };
 await f.start();const j=await f.settled();assert.equal(j.status,'completed');
 const state=f.pipeline.jobs.get(j.id),doc=JSON.parse(await fs.readFile(path.join(state.dir,state.title+'.lesson.json'),'utf8'));
 assert.equal(doc.revision,2);assert.deepEqual(doc.blocks[0],before.blocks[0]);assert.notDeepEqual(doc.blocks[1],before.blocks[1]);
 assert.deepEqual(doc.title,before.title);assert.deepEqual(doc.sources,before.sources);
 assert.deepEqual(f.calls,['author','review','author','review']);assert.match(prompts.at(-1)[1],/изменённые или новые блоки: q\./);assert.doesNotMatch(prompts.at(-1)[1],/Исправь адресные замечания/);
 assert.match(await fs.readFile(path.join(state.dir,'Журнал.jsonl'),'utf8'),/revision_applied/);
});

test('an invalid patch leaves the reviewed lesson untouched and asks to fix only the patch',async t=>{
 const f=await fixture(t,{rejectFirst:true}),execute=f.pipeline.execute,seen=[];let reviewed;
 f.pipeline.execute=async args=>{
  await execute(args);
  if(args.key!=='author'||!args.job.attempt)return;
  const file=path.join(args.dir,args.job.title+'.lesson.json'),patch=path.join(args.dir,'Правки.json');seen.push(args.prompt);
  if(seen.length===1){reviewed=JSON.parse(await fs.readFile(file,'utf8'));await fs.writeFile(patch,JSON.stringify({replace:[{...callout('Текст'),id:'q',tone:'note'}]}));}
  else assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),reviewed);
 };
 await f.start();const j=await f.settled();assert.equal(j.status,'completed');assert.equal(seen.length,2);
 assert.doesNotMatch(seen[0],/не прошёл техническую проверку/);assert.match(seen[1],/Техническая проверка\.json[^]*Правки\.json/);
});

test('a technical retry of the first draft tells the author what to fix',async t=>{
 const f=await fixture(t),execute=f.pipeline.execute,prompts=[];
 f.pipeline.execute=async args=>{await execute(args);if(args.key==='author'){prompts.push(args.prompt);if(prompts.length===1)await fs.writeFile(path.join(args.dir,args.job.title+'.lesson.json'),'broken');}};
 await f.start();assert.equal((await f.settled()).status,'completed');assert.match(prompts[1],/Техническая проверка\.json/);
});

test('patch operations keep order, protect the textbook and reject unknown targets',()=>{
 const block=id=>({id}),base={revision:1,status:'draft',title:pair('Т'),sources:[{id:'textbook',type:'textbook'},{id:'web',type:'web'}],blocks:[block('a'),block('b'),block('c')]};
 const ok=applyRevision(base,{insert:[{after:'a',block:block('x')},{after:'a',block:block('y')},{after:null,block:block('z')}],remove:['c'],metadata:{title:pair('Новое')},removeSources:['web']});
 assert.deepEqual(ok.doc.blocks.map(b=>b.id),['z','a','x','y','b']);assert.equal(ok.doc.revision,2);assert.deepEqual(ok.doc.sources.map(s=>s.id),['textbook']);assert.equal(base.blocks.length,3);
 assert.deepEqual(applyRevision(base,{}).doc.blocks,base.blocks);
 for(const patch of [[],{blocks:[]},{replace:[block('q')]},{remove:['q']},{insert:[{after:'q',block:block('n')}]},{insert:[{block:block('a')}]},{metadata:{id:'other'}},{removeSources:['textbook']}])assert.ok(applyRevision(base,patch).errors.length,JSON.stringify(patch));
});

test('the documented block format is accepted by the validator it describes',async()=>{
 const format=await fs.readFile(new URL('../prompts/lesson-format.md',import.meta.url),'utf8');
 const blocks=JSON.parse(format.match(/```json\r?\n([^]*?)```/)[1]);
 const doc={schemaVersion:2,id:'example',revision:1,status:'draft',grade:5,title:pair('Т'),subject:pair('История'),summary:pair('О'),objectives:pair(['Ц']),estimatedMinutes:5,sources:[{id:'textbook',type:'textbook',title:'У',path:'book.json',sha256:'a'.repeat(64),pages:[1],usage:pair('М')}],assets:[],blocks};
 assert.deepEqual(validateLesson(doc).errors,[]);
});

for(const runtime of ['codex','opencode'])test(`${runtime}: token usage of every fast stage is stored, including a failed one and its resume`,async t=>{
 const f=await fixture(t),execute=f.pipeline.execute;let fail=true;
 f.pipeline.config=async()=>({runtime,model:'fixture-model',executable:runtime,configSource:'file'});
 f.pipeline.spawnRuntime=()=>{
  const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),exitCode:null,killed:false,kill(){}});
  const emit=event=>child.stdout.write(JSON.stringify(event)+'\n');
  child.stdin.on('finish',()=>{void(async()=>{
   const job=f.pipeline.running.job,key=job.currentStage;
   emit(runtime==='codex'?{type:'turn.completed',usage:{input_tokens:100,cached_input_tokens:40,output_tokens:7}}:{type:'step_finish',part:{tokens:{input:60,output:5,reasoning:2,cache:{read:40,write:0}}}});
   if(key==='review'&&fail){fail=false;emit({type:'error',error:{status:429}});}else await execute({job,key,dir:job.dir,prompt:'Дополнительные внешние источники — только казахстанские ресурсы evidenceNote зарубежный или непроверенный источник — major каждый абзац — отдельный block'});
   child.stdout.end();child.exitCode=0;child.emit('close',0);
  })().catch(error=>child.emit('error',error));});
  return child;
 };
 f.pipeline.execute=f.pipeline.runStage.bind(f.pipeline);
 await f.start();let j=await f.settled();assert.equal(j.errorCode,'ai_limit');assert.deepEqual(j.usage.map(u=>u.stage),['author','review']);
 await f.pipeline.resume(j.id);j=await f.settled();assert.equal(j.status,'completed');
 assert.deepEqual(j.usage.map(u=>u.stage),['author','review','review']);
 assert.ok(j.usage.every(u=>u.input===100&&u.output===7&&u.cached===40&&u.runtime===runtime&&u.model==='fixture-model'));
 await Promise.allSettled([...f.pipeline.writes.values()]);
 assert.equal(JSON.parse(await fs.readFile(path.join(f.pipeline.jobsDir,j.id+'.json'),'utf8')).usage.length,3);
});
