import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {researchSources,canReuseResearch} from '../research-artifact.mjs';

test('research accepts plain and wrapped lists without changing sources or metadata',()=>{
 const source={id:'kz',url:'https://example.kz/article',evidenceNote:'Издатель проверен'},sources=[source],wrapped={schemaVersion:2,sources,note:'Ограничения для редактора'};
 assert.equal(researchSources(sources,1),sources);assert.equal(researchSources(wrapped,1),sources);
 assert.equal(wrapped.note,'Ограничения для редактора');assert.equal(researchSources({sources:[]},0).length,0);
});

test('format and source count failures have distinct actionable messages; lists are never truncated',()=>{
 for(const data of [null,{},'text',{sources:{}},{sources:null}])assert.throws(()=>researchSources(data,1),e=>e.code==='research_format');
 const data={sources:[{id:'a'},{id:'b'}]};assert.throws(()=>researchSources(data,1),e=>e.code==='research_budget'&&e.message.includes('2')&&e.message.includes('1'));assert.equal(data.sources.length,2);
 assert.throws(()=>researchSources([{id:'a'}],0),e=>e.code==='research_budget');
});

test('only a valid artifact from a format/count failure is reused, preserving original bytes',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'studio-research-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=path.join(dir,'research.json'),bytes=JSON.stringify({sources:[{id:'kz'}],note:'Сохранить'});
 await fs.writeFile(file,bytes);assert.equal(await canReuseResearch(file,1,'research_budget'),true);assert.equal(await canReuseResearch(file,1,'research_format'),true);
 assert.equal(await canReuseResearch(file,1,'ai_limit'),false);assert.equal(await canReuseResearch(file,0,'research_budget'),false);assert.equal(await fs.readFile(file,'utf8'),bytes);
 await fs.writeFile(file,'{"sources":');assert.equal(await canReuseResearch(file,1,'research_format'),false);
});
