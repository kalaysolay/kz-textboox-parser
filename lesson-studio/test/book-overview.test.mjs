import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {usageFromEvent,sumUsage} from '../generation-usage.mjs';
import {bookOverview,archivedVersion} from '../book-overview.mjs';
test('usage counts provider answers and preserves unknown usage',()=>{
 assert.equal(usageFromEvent('codex',{type:'turn.completed'}),null);
 assert.deepEqual(usageFromEvent('codex',{type:'turn.completed',usage:{input_tokens:100,output_tokens:20,cached_input_tokens:50}}),{input:100,output:20,cached:50});
 assert.deepEqual(usageFromEvent('opencode',{type:'step_finish',part:{tokens:{input:100,output:20,reasoning:5,cache:{read:30,write:10}}}}),{input:140,output:25,cached:30});
 const u=sumUsage([{usage:[{input:100,output:20},{input:40,output:5}]},{}]);assert.equal(u.input,140);assert.equal(u.output,25);assert.equal(u.partial,true);assert.equal(sumUsage([{}]).known,false);
});
test('overview includes unstarted topics, separates ready lesson from failed attempt and recovers legacy identity',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'book-overview-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const dir=path.join(root,'lesson');await fs.mkdir(dir);await fs.writeFile(path.join(dir,'00-Заказ.json'),JSON.stringify({parsedTextbookPath:'book.json',textbookTopic:{id:'one'}}));
 await fs.writeFile(path.join(dir,'04-Ревью.json'),JSON.stringify({lessonSha256:'hash',verdict:'ready_for_preview'}));
 const job={id:'a'.repeat(24),lessonId:'lesson',dir,createdAt:'2026',status:'failed',usage:[{input:12,output:3}]};
 const pipeline={root,jobs:new Map([[job.id,job]]),publicJob:j=>({...j,ai:{runtime:'codex'}})};
 const book={id:'book',parsedTextbookPath:'book.json',topics:[{id:'one',title:'Один'},{id:'two',title:'Два'}]};
 const data=await bookOverview(pipeline,book,[{file:path.join(dir,'x.lesson.json'),hash:'hash',doc:{id:'lesson',status:'draft',revision:1}}]);
 assert.equal(data.rows.length,2);assert.equal(data.rows[0].job.lesson.ready,true);assert.equal(data.rows[0].job.status,'failed');assert.equal(data.rows[1].job,null);assert.equal(data.usage.input,12);assert.equal(data.rows[0].job.dir,undefined);
 assert.equal(await archivedVersion(pipeline,'../../secret'),null);
 const archive=path.join(root,'.local/generation-archive/v1');await fs.mkdir(path.join(archive,'jobs'),{recursive:true});await fs.mkdir(path.join(archive,'package'));await fs.writeFile(path.join(archive,'manifest.json'),JSON.stringify({jobs:[job.id]}));await fs.writeFile(path.join(archive,'jobs',job.id+'.json'),JSON.stringify(job));await fs.writeFile(path.join(archive,'package','test.lesson.json'),JSON.stringify({id:'lesson',revision:1}));assert.equal((await archivedVersion(pipeline,job.id)).revision,1);
});
