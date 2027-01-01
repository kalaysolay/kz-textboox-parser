import fs from 'node:fs/promises';
import path from 'node:path';
import {hasOpenReviewIssues} from './review.mjs';

const read=async file=>{try{return JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,''));}catch{return null;}};
const subjectKey=value=>String(value??'').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('ru');
// Заказы хранят абсолютные пути Windows, иногда с другим разделителем.
// Учебник узнаём по части пути внутри parsed_outputs.
const bookKey=file=>{const parts=String(file??'').normalize('NFC').split(/[\\/]+/),at=parts.lastIndexOf('parsed_outputs');return parts.slice(at+1).join('/').toLocaleLowerCase('ru');};
const expectedHash=review=>review?.lessonSha256??review?.sha256??review?.sourceSha256??review?.documentSha256??review?.targetSha256??review?.lesson?.sha256;
const local=origin=>{try{return ['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname);}catch{return true;}};

// Загрузка на локальный стенд — проба, в показатель «В Damulab» она не входит.
async function uploadState(dir){
 const folder=path.join(dir,'.local','damulab'),state={uploaded:false,published:false};
 for(const name of await fs.readdir(folder).catch(()=>[])){
  if(!name.endsWith('.json'))continue;
  const mapping=await read(path.join(folder,name));if(!mapping?.lectureId||local(mapping.origin))continue;
  state.uploaded=true;if(mapping.status==='published')state.published=true;
 }return state;
}

// 100% — все темы учебников предмета в этом классе. Тема засчитывается один раз,
// сколько бы версий урока у неё ни было. Урок связан с темой по учебнику и ID темы,
// как в «Лекциях по учебнику»; уроки без такой связи считаются отдельно (unlinked).
export async function readinessOverview({books,entries,jobs=[]}){
 const tiles=new Map(),topics=new Map(),byBook=new Map(books.map(b=>[bookKey(b.parsedTextbookPath),b])),byId=new Map(books.map(b=>[b.id,b]));
 const tile=(grade,subject)=>{const key=`${grade}/${subjectKey(subject)}`;if(!tiles.has(key))tiles.set(key,{grade,subject:subjectKey(subject),unlinked:0,books:[]});return tiles.get(key);};
 for(const book of books){
  const rows=book.topics.map(()=>({lesson:false,ready:false,uploaded:false,published:false,active:false,failed:false}));
  book.topics.forEach((topic,i)=>topics.set(book.id+'/'+topic.id,rows[i]));
  tile(book.grade,book.subjectRu).books.push({id:book.id,title:book.title,part:book.part??null,authors:book.authors??[],fileName:book.sourceFileName??'',rows});
 }
 const jobByLesson=new Map();for(const job of jobs)if(job.lessonId)jobByLesson.set(job.lessonId,job);
 const link=(brief,job)=>{const book=byBook.get(bookKey(brief?.parsedTextbookPath))??byId.get(job?.bookId);return {book,row:book&&topics.get(book.id+'/'+(brief?.textbookTopic?.id??job?.topicId))};};
 await Promise.all(entries.filter(e=>e.doc).map(async entry=>{
  const dir=path.dirname(entry.file),[brief,review,upload]=await Promise.all([read(path.join(dir,'00-Заказ.json')),read(path.join(dir,'04-Ревью.json')),uploadState(dir)]);
  const {book,row}=link(brief,jobByLesson.get(entry.doc.id));
  if(!row){tile(book?.grade??entry.doc.grade,book?.subjectRu??entry.doc.subject?.ru).unlinked++;return;}
  row.lesson=true;
  if(expectedHash(review)===entry.hash&&review?.verdict==='ready_for_preview'&&!hasOpenReviewIssues(review))row.ready=true;
  if(upload.uploaded)row.uploaded=true;if(upload.published)row.published=true;
 }));
 await Promise.all(jobs.filter(job=>job.status!=='completed').map(async job=>{
  const {row}=link(job.dir?await read(path.join(job.dir,'00-Заказ.json')):null,job);if(!row)return;
  if(['running','queued'].includes(job.status))row.active=true;else row.failed=true;
 }));
 const count=rows=>({total:rows.length,generated:rows.filter(r=>r.lesson).length,ready:rows.filter(r=>r.ready).length,needsReview:rows.filter(r=>r.lesson&&!r.ready).length,missing:rows.filter(r=>!r.lesson).length,
  active:rows.filter(r=>r.active).length,failed:rows.filter(r=>r.failed&&!r.lesson&&!r.active).length,uploaded:rows.filter(r=>r.uploaded).length,published:rows.filter(r=>r.published).length});
 const grades=new Map();
 for(const item of tiles.values()){
  const rows=item.books.flatMap(b=>b.rows),grade=grades.get(item.grade)??{grade:item.grade??null,rows:[],subjects:[]};
  grade.rows.push(...rows);grade.subjects.push({subject:item.subject,unlinked:item.unlinked,...count(rows),books:item.books.map(({rows:own,...book})=>({...book,...count(own)}))});
  grades.set(item.grade,grade);
 }
 return {grades:[...grades.values()].sort((a,b)=>(a.grade??99)-(b.grade??99)).map(({rows,subjects,grade})=>({grade,...count(rows),subjects:subjects.sort((a,b)=>a.subject.localeCompare(b.subject,'ru'))}))};
}
