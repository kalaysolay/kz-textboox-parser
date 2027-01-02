// Окно «Публикация»: первый клик открывает его, второй подтверждает.
// Пароль уходит только локальному серверу и сразу стирается из формы.
const names={test:'Тест',prod:'Прод'};
export async function openPublishDialog({lesson,api,escape:e,onPublished}){
 const url=id=>`/api/lessons/${encodeURIComponent(lesson.id)}/publication/${id}`;
 const dialog=document.createElement('dialog');dialog.className='confirm-dialog publish-dialog';dialog.setAttribute('aria-labelledby','publish-title');
 dialog.innerHTML=`<p class="eyebrow">ПУБЛИКАЦИЯ В DAMULAB</p><h2 id="publish-title">${e(lesson.title?.ru)}</h2><p class="confirm-message">${e(String(lesson.subject?.ru??"").replace(/^./,c=>c.toUpperCase()))}, ${e(lesson.grade)} класс. После подтверждения урок станет доступен ученикам выбранной среды.</p><div data-targets></div><p class="inline-error" data-error role="alert" hidden></p><div class="confirm-actions"><button type="button" class="secondary-button" data-cancel>Отмена</button><button type="button" class="primary-button" data-confirm disabled>Опубликовать</button></div>`;
 document.body.append(dialog);
 const confirm=dialog.querySelector('[data-confirm]'),cancel=dialog.querySelector('[data-cancel]'),errorBox=dialog.querySelector('[data-error]');
 let rows=[],busy=false,published=false;
 const showError=message=>{errorBox.textContent=message??'';errorBox.hidden=!message;};
 const close=()=>{if(!busy)dialog.close();};
 cancel.onclick=close;dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 const closed=new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
 const selected=()=>rows.filter(r=>r.checked);
 // Урок, который станет новой версией: загруженный ранее либо выбранный из той же темы.
 const replaced=r=>r.state?.existing??r.state?.candidates?.find(c=>String(c.lectureId)===r.choice);
 const ready=r=>r.result||r.state?.connected&&r.state.valid&&r.state.reviewReady&&r.state.topicId&&(replaced(r)?!replaced(r).archived:!r.state.candidates?.length||r.choice==='new');
 function refresh(){
  const todo=selected().filter(r=>!r.result);
  confirm.disabled=busy||!todo.length||!todo.every(ready);
  confirm.textContent=busy?'Публикуем…':todo.some(replaced)?'Перезаписать и опубликовать':'Опубликовать';
  confirm.className=todo.some(replaced)?'danger-button':'primary-button';
  confirm.hidden=published&&!todo.length;cancel.textContent=published?'Закрыть':'Отмена';cancel.disabled=busy;
  for(const r of rows)for(const el of r.element.querySelectorAll('input,select,button'))el.disabled=busy||r.working||!!r.result;
 }
 function body(r){
  if(!r.checked)return '';
  if(r.result)return `<p class="publish-ok">${r.result.unchanged?'Эта редакция уже была опубликована, повторно не отправляли.':'Опубликовано, сервер подтвердил.'} <a href="${e(r.result.previewUrl)}" target="_blank" rel="noopener noreferrer">Открыть в Damulab</a></p>`;
  if(r.working)return '<p class="field-help">Проверяем…</p>';
  const s=r.state;
  if(!s)return `<p class="inline-error">${e(r.error??'Не удалось проверить урок.')}</p><button type="button" class="secondary-button" data-retry>Повторить</button>`;
  if(!s.valid)return '<p class="inline-error">В уроке есть технические ошибки. Откройте вкладку «Проверки».</p>';
  if(!s.reviewReady)return '<p class="inline-error">У этой редакции нет действующего независимого ревью, публиковать её нельзя.</p>';
  if(!s.connected)return `<form data-login>${s.message?`<p class="field-help">${e(s.message)}</p>`:''}<label class="field">Адрес<input name="baseUrl" type="url" value="${e(r.address)}" required></label><label class="field">Email администратора<input name="email" type="email" autocomplete="username" required></label><label class="field">Пароль<input name="password" type="password" autocomplete="current-password" required></label>${r.error?`<p class="inline-error">${e(r.error)}</p>`:''}<button class="secondary-button">Войти</button><p class="field-help">Вход нужен один раз после запуска Мастерской. Пароль в файлы не записывается.</p></form>`;
  if(!s.subject||!s.grade)return `<p class="inline-error">В Damulab нет ${s.subject?`${e(lesson.grade)} класса`:`предмета «${e(lesson.subject?.ru)}»`}. Добавьте его в админке и повторите.</p><button type="button" class="secondary-button" data-retry>Повторить</button>`;
  const old=replaced(r),version=c=>c.versionNo?`версия ${e(c.versionNo)}, `:'';
  const options=!s.candidates?.length?'':`<fieldset class="publish-choice"><legend>В этой теме уже есть ${s.candidates.length===1?'урок':'уроки'}. Что сделать?</legend>${s.candidates.map(c=>`<label><input type="radio" name="choice-${r.id}" value="${e(c.lectureId)}" ${r.choice===String(c.lectureId)?'checked':''}><span>Заменить «${e(c.title)}» (${version(c)}${c.published?'опубликован':'черновик'})</span></label>`).join('')}<label><input type="radio" name="choice-${r.id}" value="new" ${r.choice==='new'?'checked':''}><span>Создать отдельный урок рядом</span></label></fieldset>`;
  const lost=old?[old.attachmentCount?`прикреплённых файлов (${e(old.attachmentCount)})`:'',old.controlMode==='MANUAL'?'вопросов, подобранных вручную':''].filter(Boolean):[];
  const warning=!old?'':old.archived?`<p class="inline-error">Этот урок в Damulab лежит в архиве, обновить его нельзя. <a href="${e(old.previewUrl)}" target="_blank" rel="noopener noreferrer">Посмотреть</a></p>`:`<div class="publish-warning" role="alert"><strong>${s.existing?`Такой урок уже есть${old.published?' и опубликован':' (черновик)'}.`:`Урок «${e(old.title)}» будет заменён.`}</strong> ${old.sameRevision?'Там та же редакция.':s.matching&&old.versionNo?`Ученики увидят новую версию ${e(old.versionNo+1)} вместо прежней. Версия ${e(old.versionNo)} останется в базе сайта.`:'Публикация перезапишет его текущей редакцией.'}${lost.length?` В новой версии не будет ${lost.join(' и ')}.`:''}${old.changedOutside?' Серверную версию меняли не из этой Мастерской, в новую версию эти изменения не попадут.':''} <a href="${e(old.previewUrl)}" target="_blank" rel="noopener noreferrer">Посмотреть, что там сейчас</a><br>Публиковать?</div>`;
  return `<label class="field">Тема в Damulab<select data-topic><option value="">Выберите тему</option>${s.topics.map(t=>`<option value="${e(t.id)}" ${t.id===s.topicId?'selected':''}>${e(t.title)}</option>`).join('')}</select></label>${s.topics.length?s.topicId?'':'<p class="field-help">Тема с таким названием не нашлась, выберите её из списка.</p>':'<p class="inline-error">У этого предмета и класса в Damulab нет тем. Создайте тему в админке.</p>'}${options}${warning}${s.matching||old?'':'<p class="field-help">Этот сайт ещё не умеет искать уроки, созданные вручную. Проверьте сами, что такого урока в теме нет.</p>'}`;
 }
 function draw(r){
  r.element.innerHTML=`<label class="publish-check"><input type="checkbox" data-check ${r.checked?'checked':''}><span><strong>${names[r.id]}</strong> <small>${e(r.address)}</small></span></label><div>${body(r)}</div>`;
  r.element.querySelector('[data-check]').onchange=event=>{r.checked=event.target.checked;showError();if(r.checked&&!r.state)void check(r);else draw(r);};
  const retry=r.element.querySelector('[data-retry]');if(retry)retry.onclick=()=>check(r);
  const topic=r.element.querySelector('[data-topic]');if(topic)topic.onchange=()=>{const id=Number(topic.value)||null;if(id)void check(r,id);else{r.state.topicId=null;r.state.candidates=[];draw(r);}};
  for(const option of r.element.querySelectorAll('.publish-choice input'))option.onchange=()=>{r.choice=option.value;draw(r);};
  const form=r.element.querySelector('[data-login]');
  if(form)form.onsubmit=async event=>{
   event.preventDefault();const data=Object.fromEntries(new FormData(form));form.elements.password.value='';
   r.address=data.baseUrl;r.error=null;r.working=true;draw(r);
   try{const status=await api(`/api/publication/${r.id}/connect`,{method:'POST',body:JSON.stringify(data)});r.address=status.origin;}catch(error){r.error=error.message;r.working=false;draw(r);return;}finally{data.password='';}
   await check(r);
  };
  refresh();
 }
 async function check(r,topicId=r.state?.topicId){
  r.working=true;r.error=null;draw(r);
  try{r.state=await api(url(r.id)+(topicId?`?topicId=${encodeURIComponent(topicId)}`:''));
   // Единственный урок с тем же названием — почти наверняка тот же самый.
   const same=r.state.candidates?.filter(c=>c.sameTitle)??[];r.choice=same.length===1?String(same[0].lectureId):null;
  }catch(error){r.state=null;r.error=error.message;}
  r.working=false;draw(r);
 }
 confirm.onclick=async()=>{
  if(busy)return;busy=true;showError();refresh();
  // Сначала тест, потом прод: при сбое на тесте до прода дело не доходит.
  for(const r of selected().filter(r=>!r.result)){
   try{r.result=await api(url(r.id),{method:'POST',body:JSON.stringify({topicId:r.state.topicId,lessonSha256:r.state.lessonSha256,overwriteRevision:replaced(r)?.revision,replaceLectureId:r.state.existing?undefined:replaced(r)?.lectureId,createSeparate:r.choice==='new'})});published=true;draw(r);}
   catch(error){
    const rest=selected().filter(x=>!x.result&&x!==r);
    showError(`${names[r.id]}: ${error.message}${rest.length?` ${rest.map(x=>names[x.id]).join(', ')}: не публиковали.`:''}`);
    // Показываем свежее состояние: урок мог появиться или измениться на сервере.
    busy=false;await check(r);break;
   }
  }
  busy=false;refresh();
  if(published)await Promise.resolve(onPublished?.()).catch(()=>{});
 };
 dialog.showModal();
 try{
  const {targets}=await api('/api/publication');const box=dialog.querySelector('[data-targets]');
  rows=targets.map(t=>{const element=document.createElement('section');element.className='publish-target';box.append(element);return{id:t.id,address:t.address,checked:t.id==='test',state:null,choice:null,result:null,working:false,error:null,element};});
  rows.forEach(draw);await Promise.all(selected().map(check));
 }catch(error){showError(error.message);}
 return closed;
}
