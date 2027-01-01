import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {readinessOverview} from '../readiness-overview.mjs';

test('readiness groups by grade and subject, counts each topic once and separates review, failures and unlinked lessons',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'readiness-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const topics=['a','b','c','d'].map(id=>({id,title:id}));
 const book=(id,grade,subjectRu,file)=>({id,grade,subjectRu,title:id,part:null,authors:[],sourceFileName:id+'.pdf',parsedTextbookPath:'/repo/parsed_outputs/'+file,topics});
 const books=[book('m1',5,'математика','математика/5 класс/one.json'),book('m2',5,'математика','математика/5 класс/two.json'),book('h6',6,'история казахстана','история/6 класс/h.json')];
 const entries=[],pack=async(name,{file,topic,review,mapping,id=name,grade=5,subject='Математика'})=>{
  const dir=path.join(root,name);await fs.mkdir(path.join(dir,'.local/damulab'),{recursive:true});
  await fs.writeFile(path.join(dir,'00-Заказ.json'),JSON.stringify({parsedTextbookPath:file,textbookTopic:topic?{id:topic}:undefined}));
  if(review)await fs.writeFile(path.join(dir,'04-Ревью.json'),JSON.stringify(review));
  if(mapping)await fs.writeFile(path.join(dir,'.local/damulab/x.json'),JSON.stringify(mapping));
  entries.push({file:path.join(dir,'x.lesson.json'),hash:'hash',doc:{id,grade,subject:{ru:subject}}});return dir;
 };
 const one='D:\\repo\\parsed_outputs\\математика\\5 класс\\one.json',ready={verdict:'ready_for_preview',lessonSha256:'hash'};
 await pack('ready',{file:one,topic:'a',review:ready,mapping:{origin:'https://damulab.kz',lectureId:1,status:'published'}});
 await pack('ready-copy',{file:one,topic:'a'});
 await pack('stale',{file:one,topic:'b',review:{...ready,lessonSha256:'old'},mapping:{origin:'http://127.0.0.1:18091',lectureId:2,status:'published'}});
 await pack('free',{file:one});
 const failed=path.join(root,'failed');await fs.mkdir(failed);await fs.writeFile(path.join(failed,'00-Заказ.json'),JSON.stringify({parsedTextbookPath:one,textbookTopic:{id:'c'}}));
 const {grades}=await readinessOverview({books,entries:[...entries,{file:path.join(root,'broken'),doc:null}],jobs:[
  {id:'1',status:'needs_attention',dir:failed},{id:'2',status:'interrupted',bookId:'m1',topicId:'b'},{id:'3',status:'running',bookId:'h6',topicId:'d'},{id:'4',status:'completed',bookId:'h6',topicId:'a'}]});
 assert.deepEqual(grades.map(g=>[g.grade,g.subjects.map(s=>s.subject)]),[[5,['математика']],[6,['история казахстана']]]);
 const {books:own,...math}=grades[0].subjects[0];
 assert.deepEqual(math,{subject:'математика',unlinked:1,total:8,generated:2,ready:1,needsReview:1,missing:6,active:0,failed:1,uploaded:1,published:1});
 assert.deepEqual(own.map(b=>[b.id,b.generated,b.total]),[['m1',2,4],['m2',0,4]]);
 assert.equal(grades[1].generated,0);assert.equal(grades[1].active,1);
});
