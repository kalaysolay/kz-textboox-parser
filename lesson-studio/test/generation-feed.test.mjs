import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchGenerationFeed,trackedJobIds} from '../public/generation-feed.js';
import {LessonPipeline} from '../pipeline.mjs';

test('poll selects active and tracked final jobs before computing summaries, regardless of history size',()=>{
 const p=new LessonPipeline({repo:'.',lessonsRoot:'.'});let summaries=0;p.publicJob=j=>{summaries++;return j;};
 for(let i=0;i<1000;i++)p.jobs.set(String(i),{id:String(i),createdAt:String(i).padStart(4,'0'),status:'completed'});
 p.jobs.set('active',{id:'active',createdAt:'9999',status:'running'});
 assert.deepEqual(p.list({summary:true,active:true,ids:['999']}).map(j=>j.id),['active','999']);assert.equal(summaries,2);
 summaries=0;assert.equal(p.list({summary:true,limit:21}).length,21);assert.equal(summaries,21);
 assert.equal(p.list({summary:true,limit:20,before:'981'})[0].id,'980');
});

test('poll never reloads history and delivers the final status once',async()=>{
 const calls=[],old={id:'old',status:'completed'},active={id:'a'.repeat(24),status:'running'};
 const result=await fetchGenerationFeed(async url=>{calls.push(url);return {jobs:[{...active,status:'completed'}]};},[old,active]);
 assert.equal(calls.length,1);assert.ok(calls[0].includes('?ids='+active.id));assert.equal(result.jobs.length,2);assert.deepEqual(trackedJobIds(result.jobs),[]);
 calls.length=0;await fetchGenerationFeed(async url=>{calls.push(url);return {jobs:[]};},result.jobs);assert.deepEqual(calls,['/api/generation']);
});

test('history pages merge without losing active jobs; vanished tracked jobs are removed',async()=>{
 const active={id:'a',status:'running'},old={id:'old',status:'completed'};
 const result=await fetchGenerationFeed(async url=>url.includes('history')?{jobs:[old],nextCursor:'old'}:{jobs:[active]},[],{history:true});
 assert.equal(result.jobs.length,2);assert.equal(result.nextCursor,'old');
 const next=await fetchGenerationFeed(async url=>url.includes('history')?{jobs:[{id:'older',status:'completed'}],nextCursor:null}:{jobs:[]},result.jobs,{history:true,before:'old'});
 assert.deepEqual(next.jobs.map(j=>j.id),['older','old']);assert.equal(next.nextCursor,null);
});
