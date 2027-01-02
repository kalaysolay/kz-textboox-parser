import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createLessonServer} from '../server.mjs';
import {fakeDamulab} from './helpers/fake-damulab.mjs';

const pair=s=>({ru:s,kk:s}),id='chariot-grade5';
async function fixture(t,{reviewed=true,site:options}={}){
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-publication-')),dir=path.join(temp,'lessons/5 класс/всемирная история/Колесница');
 await fs.mkdir(dir,{recursive:true});
 const doc={schemaVersion:2,id,revision:1,status:'draft',grade:5,subject:pair('всемирная история'),title:pair('Урок о колеснице'),summary:pair('Описание'),objectives:pair(['Узнать']),estimatedMinutes:5,sources:[{id:'author',type:'authored',title:'Автор',usage:pair('Пример')}],assets:[],blocks:[{id:'p1',type:'paragraph',origin:'authored',sourceRefs:['author'],content:pair('Пример $1+1=2$')}]};
 const write=async()=>{const raw=JSON.stringify(doc);await fs.writeFile(path.join(dir,'Урок.lesson.json'),raw);if(reviewed)await fs.writeFile(path.join(dir,'04-Ревью.json'),JSON.stringify({verdict:'ready_for_preview',lessonSha256:createHash('sha256').update(raw).digest('hex')}));};
 await write();await fs.writeFile(path.join(dir,'00-Заказ.json'),'\uFEFF'+JSON.stringify({textbookTopic:{titleRu:'§10. Как появление колесницы изменило мир'}}));
 const publicationFile=path.join(temp,'publication.json'),site=await fakeDamulab(options);
 const server=await createLessonServer({lessonsRoot:path.join(temp,'lessons'),publicationFile,pipeline:{initialize:async()=>{},close:async()=>{}}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
 const api=async(url,body)=>{const res=await fetch(base+url,body===undefined?{}:{method:'POST',body:JSON.stringify(body)});return{status:res.status,body:await res.json()};};
 t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));await site.close();await fs.rm(temp,{recursive:true,force:true});});
 const route=`/api/lessons/${id}/publication/test`;
 return{site,api,route,dir,publicationFile,login:(password='secret',target='test',baseUrl=site.origin)=>api(`/api/publication/${target}/connect`,{baseUrl,email:'admin@example.org',password}),
  state:async()=>(await api(route)).body,publish:s=>api(route,{topicId:s.topicId,lessonSha256:s.lessonSha256,overwriteRevision:s.existing?.revision}),revise:async()=>{doc.revision++;doc.blocks[0].content=pair('Новая редакция');await write();}};
}

test('новый урок: вход, тема по заказу и публикация одним запросом',async t=>{
 const f=await fixture(t);
 assert.equal((await f.api('/api/publication')).body.targets[0].address,'http://localhost:8080');
 assert.equal((await f.state()).connected,false);
 assert.equal((await f.login('wrong')).body.error.code,'login_failed');
 assert.equal((await f.login()).status,200);
 const state=await f.state();assert.equal(state.topicId,9);assert.equal(state.existing,null);assert.equal(f.site.writes(),0);
 const done=await f.publish(state);assert.equal(done.status,200);assert.equal(done.body.status,'published');assert.equal(f.site.lectures.get(id).status,'published');
 const saved=await fs.readFile(f.publicationFile,'utf8');assert.ok(saved.includes(f.site.origin));assert.doesNotMatch(saved,/secret|admin@/);
 const list=(await f.api('/api/publication')).body.targets;assert.deepEqual(list.map(x=>x.connected),[true,false]);
});

test('существующий урок перезаписывается только после подтверждения показанной версии',async t=>{
 const f=await fixture(t);await f.login();await f.publish(await f.state());await f.revise();
 const state=await f.state();assert.equal(state.existing.published,true);assert.equal(state.existing.changedOutside,false);
 const writes=f.site.writes();
 assert.equal((await f.publish({...state,existing:null})).body.error.code,'overwrite_required');assert.equal(f.site.writes(),writes);
 // Правка в админке после показа предупреждения требует нового подтверждения.
 f.site.lectures.get(id).contentRu+='<p>Правка в админке</p>';
 assert.equal((await f.publish(state)).body.error.code,'overwrite_required');assert.equal(f.site.writes(),writes);
 const fresh=await f.state();assert.equal(fresh.existing.changedOutside,true);
 assert.equal((await f.publish(fresh)).body.status,'published');
 assert.match(f.site.lectures.get(id).contentRu,/Новая редакция/);assert.doesNotMatch(f.site.lectures.get(id).contentRu,/Правка в админке/);
 const backups=await Promise.all((await fs.readdir(path.join(f.dir,'.local/remote-revisions'))).map(n=>fs.readFile(path.join(f.dir,'.local/remote-revisions',n),'utf8')));
 assert.ok(backups.some(b=>b.includes('Правка в админке')));
 const same=await f.state();assert.equal(same.existing.sameRevision,true);const before=f.site.writes();
 assert.equal((await f.publish(same)).body.unchanged,true);assert.equal(f.site.writes(),before);
});

const manual=(titleRu,extra={})=>({id:7,versionNo:3,attachmentCount:2,status:'published',publishedAt:'2026-12-01T00:00:00Z',topicId:9,titleRu,titleKk:titleRu,contentRu:'<p>Ручной текст</p>',contentKk:'<p>Қолмен</p>',controlMode:'manual',autoCheckpointCount:0,...extra});
test('урок, созданный в админке вручную, заменяется новой версией, а не дублируется',async t=>{
 const f=await fixture(t);f.site.lectures.set('manual-7',manual('Урок о колеснице'));await f.login();
 const state=await f.state(),[found]=state.candidates;assert.equal(state.existing,null);assert.equal(found.sameTitle,true);assert.equal(found.attachmentCount,2);
 assert.equal((await f.publish(state)).body.error.code,'overwrite_required');assert.equal(f.site.writes(),0);
 const send=body=>f.api(f.route,{topicId:state.topicId,lessonSha256:state.lessonSha256,...body});
 assert.equal((await send({replaceLectureId:7,overwriteRevision:'0'.repeat(64)})).body.error.code,'overwrite_required');assert.equal(f.site.writes(),0);
 const done=await send({replaceLectureId:7,overwriteRevision:found.revision});assert.equal(done.body.lectureId,7);assert.equal(done.body.status,'published');
 assert.equal(f.site.lectures.size,1);assert.equal(f.site.lectures.get(id).versionNo,4);
 assert.match(await fs.readFile(path.join(f.dir,'.local/remote-revisions',(await fs.readdir(path.join(f.dir,'.local/remote-revisions')))[0]),'utf8'),/Ручной текст/);
 assert.equal((await f.state()).existing.sameRevision,true);
});

test('отдельный урок рядом создаётся только по явному выбору',async t=>{
 const f=await fixture(t);f.site.lectures.set('manual-7',manual('Совсем другой урок'));await f.login();
 const state=await f.state();assert.equal(state.candidates[0].sameTitle,false);
 assert.equal((await f.publish(state)).body.error.code,'overwrite_required');
 assert.equal((await f.api(f.route+'?topicId=10')).body.candidates.length,0);
 const done=await f.api(f.route,{topicId:9,lessonSha256:state.lessonSha256,createSeparate:true});
 assert.equal(done.status,200);assert.equal(f.site.lectures.size,2);assert.match(f.site.lectures.get('manual-7').contentRu,/Ручной/);
});

test('сайт без поиска дублей остаётся совместимым',async t=>{
 const f=await fixture(t,{site:{lectureMatching:false}});await f.login();const state=await f.state();
 assert.equal(state.matching,false);assert.deepEqual(state.candidates,[]);assert.equal((await f.publish(state)).body.status,'published');
});

test('перезапись сохраняет итоговый тест, настроенный на сервере',async t=>{
 const f=await fixture(t);await f.login();await f.publish(await f.state());await f.revise();
 Object.assign(f.site.lectures.get(id),{controlMode:'auto',autoCheckpointCount:7});
 assert.equal((await f.publish(await f.state())).status,200);
 assert.equal(f.site.lectures.get(id).controlMode,'auto');assert.equal(f.site.lectures.get(id).autoCheckpointCount,7);
});

test('без действующего ревью публикация не начинается',async t=>{
 const f=await fixture(t,{reviewed:false});await f.login();const state=await f.state();assert.equal(state.reviewReady,false);
 assert.equal((await f.publish(state)).body.error.code,'publication_not_ready');assert.equal(f.site.writes(),0);
});

test('просроченный сеанс возвращает форму входа, адреса сред не смешиваются',async t=>{
 const f=await fixture(t);await f.login();f.site.expire();
 const state=await f.state();assert.equal(state.connected,false);assert.match(state.message,/Подключитесь/);
 assert.equal((await f.login('secret','prod')).body.error.code,'prod_local');
 assert.equal((await f.login('secret','test','https://damulab.kz')).body.error.code,'same_target');
 assert.equal((await f.login()).status,200);assert.equal((await f.state()).connected,true);
});
