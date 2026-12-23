// Адресная доработка после ревью: модель присылает только изменения, а
// неупомянутые блоки переносятся в новую редакцию без изменений.
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const KEYS=['replace','remove','insert','metadata','removeSources'];
const METADATA=['title','subject','summary','objectives','estimatedMinutes'];

export function applyRevision(base,patch){
 const errors=[],add=(message,blockId)=>errors.push({code:'revision_patch',message:'Правки.json: '+message,...(blockId?{blockId}:{})});
 if(!object(patch))return {errors:[{code:'revision_patch',message:'Правки.json: ожидается объект.'}]};
 for(const key of Object.keys(patch))if(!KEYS.includes(key))add('неизвестное поле '+key+'.');
 for(const key of ['replace','remove','insert','removeSources'])if(patch[key]!==undefined&&!Array.isArray(patch[key]))add(key+' должен быть массивом.');
 if(patch.metadata!==undefined&&!object(patch.metadata))add('metadata должен быть объектом.');
 if(errors.length)return {errors};
 const doc=structuredClone(base),changed=[],inserted=[],removed=[];
 const index=id=>doc.blocks.findIndex(b=>b.id===id);
 for(const block of patch.replace??[]){
  const at=object(block)?index(block.id):-1;
  if(at<0){add('replace ссылается на отсутствующий блок.',block?.id);continue;}
  if(changed.includes(block.id))add('блок заменяется дважды.',block.id);
  doc.blocks[at]=block;changed.push(block.id);
 }
 // Несколько вставок после одного блока сохраняют порядок из файла.
 const tail=new Map();
 for(const item of patch.insert??[]){
  const block=item?.block,after=item?.after??null;
  if(!object(block)||typeof block.id!=='string'||index(block.id)>=0){add('insert требует новый блок с уникальным id.',block?.id);continue;}
  if(item.after===undefined){add('insert требует поле after: id блока или null для начала урока.',block.id);continue;}
  const anchor=tail.get(after)??after,at=anchor===null?-1:index(anchor);
  if(anchor!==null&&at<0){add('insert.after ссылается на отсутствующий блок.',block.id);continue;}
  doc.blocks.splice(at+1,0,block);tail.set(after,block.id);inserted.push(block.id);
 }
 for(const id of patch.remove??[]){
  const at=index(id);
  if(at<0||changed.includes(id)){add('remove ссылается на отсутствующий или одновременно заменяемый блок.',id);continue;}
  doc.blocks.splice(at,1);removed.push(id);
 }
 for(const [key,value] of Object.entries(patch.metadata??{})){
  if(!METADATA.includes(key)){add('metadata.'+key+' изменять нельзя.');continue;}
  doc[key]=value;
 }
 for(const id of patch.removeSources??[]){
  const at=doc.sources.findIndex(s=>s.id===id);
  if(at<0||doc.sources[at].type==='textbook'){add('removeSources: источник не найден или это учебник.');continue;}
  doc.sources.splice(at,1);
 }
 if(errors.length)return {errors};
 doc.revision=(Number.isInteger(base.revision)?base.revision:0)+1;doc.status='draft';
 return {errors,doc,changed,inserted,removed};
}
