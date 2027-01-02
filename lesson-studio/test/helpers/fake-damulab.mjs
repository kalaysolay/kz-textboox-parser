import http from 'node:http';
import {createHash} from 'node:crypto';

// Имитация административного API Damulab для проверок публикации. Повторяет
// контракт, на который опирается клиент; настоящий сервер не заменяет.
export async function fakeDamulab({port=0,password='secret',lectureMatching=true,topics=[{id:9,subjectId:1,gradeId:5,titleRu:'Как появление колесницы изменило мир.'},{id:10,subjectId:1,gradeId:5,titleRu:'Другая тема'}]}={}){
 const lectures=new Map(),requests=[];let nextId=42,valid=true;
 const revision=l=>createHash('sha256').update(JSON.stringify(l)).digest('hex');
 const view=l=>({lecture:l,revision:revision(l),assetUrls:{}});
 const server=http.createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);const body=chunks.length?JSON.parse(Buffer.concat(chunks)):null;
  requests.push(`${req.method} ${req.url}`);
  const send=(status,data,headers={})=>{res.writeHead(status,{'content-type':'application/json',...headers});res.end(JSON.stringify(data));};
  if(req.url==='/api/auth/login'){if(body.password!==password)return send(401,{error:'bad_credentials'});valid=true;return send(200,{ok:true},{'set-cookie':'SESSION=s1; HttpOnly'});}
  if(!valid||req.headers.cookie!=='SESSION=s1'){res.writeHead(302,{location:'/login'});return res.end();}
  if(req.url==='/admin/lectures/new'){res.writeHead(200,{'content-type':'text/html'});return res.end('<input name="_csrf" value="token">');}
  if(req.method==='POST'&&req.headers['x-csrf-token']!=='token')return send(403,{error:'csrf'});
  if(req.url.endsWith('/capabilities'))return send(200,{kind:'damulab.lesson-studio',syncVersion:'1.0',lessonSchemaVersion:2,rendererVersion:'2.0.1',conditionalWrites:true,...(lectureMatching?{lectureMatching}:{})});
  if(req.url==='/api/admin/subjects')return send(200,[{id:1,titleRu:'Всемирная история'}]);
  if(req.url==='/api/admin/grades')return send(200,[{id:5,gradeNo:5}]);
  if(req.url.startsWith('/api/admin/topics'))return send(200,topics);
  if(req.url.includes('/studio/lookup')){const l=lectures.get(new URL(req.url,'http://x').searchParams.get('externalId'));return l?send(200,view(l)):send(404,{error:'lecture_not_found'});}
  if(lectureMatching&&req.url.includes('/studio/matches')){const q=new URL(req.url,'http://x').searchParams;return send(200,[...lectures.values()].filter(l=>l.topicId===Number(q.get('topicId'))).map(l=>({...view(l),sameTitle:l.titleRu===q.get('titleRu')})));}
  if(req.url.endsWith('/studio/sync')){
   const l=body.lesson,chosen=body.lectureId&&[...lectures].find(([,x])=>x.id===body.lectureId),old=lectures.get(l.externalId)??chosen?.[1];
   if(lectureMatching&&!old&&!body.createSeparate&&[...lectures.values()].some(x=>x.topicId===l.metadata.topicId&&x.titleRu===l.metadata.title.ru))return send(409,{error:'lecture_sync_exists'});
   if((old?revision(old):null)!==(body.expectedRevision??null))return send(409,{error:'lecture_sync_conflict'});
   if(chosen)lectures.delete(chosen[0]);
   const next={id:old?.id??nextId++,versionNo:(old?.versionNo??0)+1,attachmentCount:0,status:old?.status??'draft',publishedAt:null,topicId:l.metadata.topicId,titleRu:l.metadata.title.ru,titleKk:l.metadata.title.kk,contentRu:l.content.ruHtml,contentKk:l.content.kkHtml,controlMode:l.completionControl.mode.toLowerCase(),autoCheckpointCount:l.completionControl.questionCount};
   lectures.set(l.externalId,next);return send(200,view(next));
  }
  if(req.url.endsWith('/studio/publish')){const l=lectures.get(body.externalId);if(!l||revision(l)!==body.expectedRevision)return send(409,{error:'lecture_sync_conflict'});Object.assign(l,{status:'published',publishedAt:new Date().toISOString()});return send(200,view(l));}
  send(404,{error:'not_found'});
 });
 await new Promise(r=>server.listen(port,'127.0.0.1',r));
 return{origin:`http://127.0.0.1:${server.address().port}`,lectures,requests,expire:()=>{valid=false;},writes:()=>requests.filter(r=>r.startsWith('POST')&&r.includes('/studio/')).length,
  close:()=>{server.closeAllConnections();return new Promise(r=>server.close(r));}};
}
