import {openResumeAI} from './generation-resume-ui.js';
import {startWithReplacement} from './generation-replacement-ui.js';
import {fetchGenerationFeed} from './generation-feed.js';
import {renderProgress} from './generation-progress-ui.js';
import {aiSelectionLabel,aiRuntimeStatus} from './ai-runtime-ui.js';
import {aiOverrideControls,bindAIPresets,generationRequest,selectedAIAvailable,generationStartBlocker,sourceChoice} from './generation-ai-ui.js';

export async function openGeneration({api,escape:e,toast,onLesson,onChanged,selection,confirm=message=>window.confirm(message)}){
 const dialog=document.createElement('dialog');dialog.className='generation-dialog';dialog.setAttribute('aria-label','Генерация урока');document.body.append(dialog);dialog.showModal();let timer,clockTimer,loading=false,jobs=[],receivedAt=0,jobsSignature='',aiOptions=[],aiPresets=[],submittedJobId=null,submitting=false,updateStart=()=>{};
 const names=['Учебник','Дополнения','План','Автор RU/KK','Независимое ревью'];let nextCursor=null;
 async function load(initial=false,refresh=false,before){
  if(loading)return;loading=true;
  try{
   const [status,catalog]=await Promise.all([fetchGenerationFeed(api,jobs,{history:initial||refresh||!!before,before}),initial?api('/api/generation/catalog'):null]);
   const data={...status,...catalog};if(!dialog.isConnected)return;
   jobs=data.jobs;receivedAt=Date.now();if('nextCursor' in data)nextCursor=data.nextCursor;
   if(initial){aiOptions=data.aiOptions??[];aiPresets=data.aiPresets??[];dialog.innerHTML=`<button class="secondary-button" id="generation-close">Закрыть</button><h2>Новый урок по учебнику</h2><p>Готовый раздел JSON → автор → независимый редактор. При сбое можно продолжить с последнего подтверждённого результата.</p><p>По умолчанию: ${e(aiRuntimeStatus(data.runtime))}</p><form id="generation-order">${aiOverrideControls(data.runtime,e,aiPresets)}<label class="field">Учебник<select name="bookId" required>${data.books.map(b=>`<option value="${e(b.id)}">${e(b.grade)} класс · ${e(b.subjectRu)} · ${e(b.sourceFileName||b.title)}${b.status==='source_missing'?' — PDF не найден':''}</option>`).join('')}</select></label><p class="field-help" id="generation-book-info"></p><label class="field">Тема из учебника<select name="topicId"></select></label><p class="field-help" id="generation-topic-info"></p><label class="field">Название урока<input name="topicRu" required minlength="3" maxlength="130"><span class="field-help">Выберите тему выше или укажите свою. Название можно уточнить; обе языковые версии подготовит автор.</span></label><label class="field">Название на казахском, если известно<input name="topicKk" maxlength="200"></label><label class="field" id="generation-subject-field" hidden>Предмет на казахском<input name="subjectKk" maxlength="100"></label><fieldset><legend>Настройки агентов</legend><label class="field">Объём лекции<select name="length"><option value="compact">Короткая — около 450 слов, максимум 650</option><option value="standard">Обычная — около 700 слов, максимум 950</option><option value="detailed">Подробная — около 1000 слов, максимум 1300</option></select></label><p class="field-help">На каждом языке отдельно. Простая тема может быть короче. Без повторов, воды и необязательных отступлений.</p><label class="field">Поиск внешнего источника<select name="externalSources"><option value="0">Не искать — только учебник (быстрее)</option><option value="1">Искать: максимум 1 казахстанский источник (+1–2 минуты)</option></select></label><p class="field-help">Значение по умолчанию зависит от предмета. Объём и ваш выбор источников по предмету сохраняются для следующих запусков в этом браузере. Переопределение CLI и модели выше действует только на этот заказ.</p></fieldset><p id="generation-order-error" class="generation-order-error" role="alert" hidden></p><p id="generation-current" class="field-help" role="status" aria-live="polite"></p><button class="primary-button" id="generation-start" ${!data.runtime.available||!data.books.length?'disabled':''}>Начать генерацию</button><p class="field-help">CLI и модель по умолчанию берутся из ai.config.json; переопределение выше действует только на этот заказ. Доступ и лимиты определяет аккаунт выбранного поставщика. Изображения не генерируются. Новые файлы появятся в lessons по классу и предмету. Если каталог с тем же названием уже есть, появится предупреждение; перезаписи и новой версии автоматически не будет.</p></form><p id="generation-connection" class="field-help" role="status"></p><div id="generation-jobs"></div>`;
    const form=dialog.querySelector('#generation-order'),bookInfo=dialog.querySelector('#generation-book-info'),topicInfo=dialog.querySelector('#generation-topic-info');
    try{const saved=JSON.parse(localStorage.getItem('generation-agent-settings')||'{}');if(['compact','standard','detailed'].includes(saved.length))form.elements.namedItem('length').value=saved.length;}catch{}
    const savedSettings=()=>{try{return JSON.parse(localStorage.getItem('generation-agent-settings')||'{}')||{};}catch{return {};}};
    const saveSettings=patch=>{try{localStorage.setItem('generation-agent-settings',JSON.stringify({...savedSettings(),...patch}));}catch{}};
    form.elements.namedItem('length').addEventListener('change',()=>saveSettings({length:form.elements.namedItem('length').value}));
    form.elements.externalSources.addEventListener('change',()=>saveSettings({sourcesBySubject:{...savedSettings().sourcesBySubject,[book()?.subjectRu]:form.elements.externalSources.value}}));
    const book=()=>data.books.find(b=>b.id===form.elements.bookId.value);
    let selectedRuntime=form.elements.aiRuntime.value;
    const editedModels={[selectedRuntime]:{model:form.elements.aiModel.value,effort:form.elements.aiReasoningEffort.value}};
    const aiReady=()=>selectedAIAvailable(data.runtime,data.aiOptions,form.elements.aiOverrideEnabled.checked,form.elements.aiRuntime.value);
    const startHelp=document.createElement('p');startHelp.id='generation-start-help';startHelp.className='generation-order-error';startHelp.setAttribute('role','status');dialog.querySelector('#generation-start').before(startHelp);
    updateStart=()=>{const b=book(),topic=b?.topics?.find(t=>t.id===form.elements.topicId.value),runtime=form.elements.aiOverrideEnabled.checked?form.elements.aiRuntime.value:data.runtime.runtime,reason=generationStartBlocker({aiAvailable:aiReady(),runtime,book:b,topic});const button=dialog.querySelector('#generation-start');const current=jobs.find(j=>j.id===submittedJobId)||jobs.find(j=>j.bookId===form.elements.bookId.value&&j.topicId===form.elements.topicId.value);
     const active=jobs.find(j=>['running','queued'].includes(j.status));
     button.disabled=submitting||!!active||!!reason;
     button.textContent=submitting?'Запускаем…':active?(active.id===current?.id?'Генерация выполняется':'Пайплайн занят'):current?.status==='completed'?'Создать новую версию':'Начать генерацию';
     button.title=active?'Дождитесь завершения или остановите текущую генерацию':reason;
     startHelp.textContent=reason;startHelp.hidden=!reason;
     const status=dialog.querySelector('#generation-current');
     status.textContent=current?(current.status==='completed'?'Генерация завершена. ':['running','queued'].includes(current.status)?'Генерация запущена. ':'Генерация остановлена или требует внимания. ')+(current.message??''):active?'Выполняется генерация: '+active.title:'';
    };
    function syncAI(){
     const enabled=form.elements.aiOverrideEnabled.checked,runtime=form.elements.aiRuntime.value;
     dialog.querySelector('#generation-ai-fields').disabled=!enabled;
     dialog.querySelector('#generation-ai-effort').hidden=runtime!=='codex';
     form.elements.aiReasoningEffort.disabled=!enabled||runtime!=='codex';
     form.elements.aiModel.placeholder=runtime==='opencode'?'provider/model или provider/model#variant':'Точный ID модели Codex';
     dialog.querySelector('#generation-model-help').textContent=runtime==='opencode'?'У OpenCode поставщик входит в ID модели, например opencode/glm-5.3-flash-free#high.':'Укажите точный ID модели, доступной вашему Codex CLI.';
     const option=data.aiOptions?.find(o=>o.runtime===runtime);
     dialog.querySelector('#generation-ai-status').textContent=enabled?(option?.available?'CLI найден: '+option.version+'. Доступ к модели проверится при запросе.':option?'Этот CLI не найден. Проверьте установку и обновите окно.':'Наличие CLI проверится перед запуском.'):'Используется конфигурация по умолчанию.';
     updateStart();
    }
    form.elements.aiOverrideEnabled.addEventListener('change',syncAI);
    form.elements.aiRuntime.addEventListener('change',()=>{
     editedModels[selectedRuntime]={model:form.elements.aiModel.value,effort:form.elements.aiReasoningEffort.value};selectedRuntime=form.elements.aiRuntime.value;
     form.elements.aiModel.value=editedModels[selectedRuntime]?.model??'';form.elements.aiReasoningEffort.value=editedModels[selectedRuntime]?.effort??'';syncAI();
    });
    function selectBook(){
     submittedJobId=null;const selected=book();form.elements.externalSources.value=sourceChoice(selected,savedSettings());form.elements.topicRu.value='';form.elements.topicKk.value='';topicInfo.textContent='Для прямой генерации выберите тему из списка. Свободная тема требует поиска подходящего материала.';
     form.elements.topicId.innerHTML='<option value="">Своя тема</option>'+(selected?.topics??[]).map(t=>`<option value="${e(t.id)}">${e(t.title)} · с. ${e(t.pageStart)}${t.pageEnd?`–${e(t.pageEnd)}`:''}</option>`).join('');
     const subjectField=dialog.querySelector('#generation-subject-field');subjectField.hidden=!!selected?.subjectKk;form.elements.subjectKk.required=!selected?.subjectKk;form.elements.subjectKk.value=selected?.subjectKk??'';
     bookInfo.textContent=selected?`${selected.grade} класс · ${selected.subjectRu} / ${selected.subjectKk||'название на казахском нужно указать'} · тем: ${selected.topics?.length??0}. ${selected.warnings?.join(' ')||'Готовый текст выбранного раздела используется напрямую.'}`:'Нет разобранных учебников.';
     updateStart();
    }
    form.elements.bookId.addEventListener('change',selectBook);
    form.elements.topicId.addEventListener('change',()=>{
     submittedJobId=null;const topic=book()?.topics?.find(t=>t.id===form.elements.topicId.value);
     form.elements.topicRu.value=topic?.title??'';form.elements.topicKk.value=topic?.titleKk??'';
     updateStart();
     topicInfo.textContent=topic?`Страницы учебника: ${topic.pageStart}${topic.pageEnd?`–${topic.pageEnd}`:''}${topic.pageEndEstimated?' (конец диапазона оценён в разборе)':''}. ${topic.textAvailable?'Готовый текст JSON будет использован напрямую.':'Готового текста нет; потребуется подготовка страниц PDF.'}`:'Для прямой генерации выберите тему из списка. Свободная тема требует поиска подходящего материала.';
    });
    bindAIPresets({form,presets:aiPresets,onChange:syncAI});
    if(selection)form.elements.bookId.value=selection.bookId;selectBook();if(selection){form.elements.topicId.value=selection.topicId;form.elements.topicId.dispatchEvent(new Event('change'));}syncAI();
    dialog.querySelector('#generation-close').addEventListener('click',()=>dialog.close());
    form.querySelector(':scope > p.field-help:last-child').textContent='CLI и модель закрепляются за заказом. При совпадении названия можно подтвердить генерацию заново: прежний пакет сохранится в архиве. Новый запуск использует выбранный сейчас учебник и настройки.';
    dialog.querySelector('#generation-order').addEventListener('submit',async event=>{event.preventDefault();const button=dialog.querySelector('#generation-start'),errorBox=dialog.querySelector('#generation-order-error');if(submitting||button.disabled)return;submitting=true;errorBox.hidden=true;updateStart();try{const created=await startWithReplacement({api,confirm,order:generationRequest(Object.fromEntries(new FormData(event.currentTarget)))});if(created){submittedJobId=created.id;jobs=[created,...jobs.filter(j=>j.id!==created.id)];updateStart();toast(`Заказ создан. ${aiSelectionLabel(created.ai)}.`);await load(false,true);dialog.querySelector('#generation-jobs')?.scrollIntoView({block:'start',behavior:'smooth'});await onChanged?.();}}catch(error){errorBox.textContent=error.message;errorBox.hidden=false;errorBox.scrollIntoView({block:'nearest'});}finally{submitting=false;updateStart();}});
   }
   dialog.querySelector('#generation-connection').textContent='Активные заказы обновляются каждые 4 секунды. История загружается отдельно по 20 записей.';
   const panel=dialog.querySelector('#generation-jobs');
   let more=dialog.querySelector('#generation-more');if(!more){more=document.createElement('button');more.id='generation-more';more.className='secondary-button';more.textContent='Показать ещё 20 заказов';more.addEventListener('click',()=>load(false,false,nextCursor));panel.after(more);}more.hidden=!nextCursor;
   const displayedJobs=selection?jobs.filter(j=>j.id===submittedJobId||(j.bookId===dialog.querySelector('[name=bookId]').value&&j.topicId===dialog.querySelector('[name=topicId]').value)):jobs;
   panel.hidden=false;if(selection)more.hidden=true;
   updateStart();
   const signature=JSON.stringify(displayedJobs.map(({stageDurationMs,totalDurationMs,idleMs,quiet,...job})=>job));
   if(signature!==jobsSignature){jobsSignature=signature;panel.innerHTML=displayedJobs.map(j=>`<article class="generation-job"><h3>${e(j.title)}</h3><p>${e(aiSelectionLabel(j.ai??{runtime:'codex',configSource:'legacy'}))}</p><p>${e(j.message)}</p><div class="generation-job-progress" data-job-id="${e(j.id)}">${renderProgress(j,e)}</div><ol>${(j.stagePlan?.map(s=>s.label)??names).map((name,i)=>`<li>${i<j.stage?'✓ ':i===j.stage&&j.status==='running'?'… ':''}${name}</li>`).join('')}</ol>${j.status==='running'?`<button data-stop="${j.id}" class="secondary-button">Остановить</button>`:j.status==='completed'?`<button data-open="${e(j.lessonId)}" class="primary-button">Открыть урок</button>`:`<button data-resume="${j.id}" class="secondary-button">Продолжить</button>`}${j.status!=='completed'?`<button data-resume-ai="${j.id}" class="secondary-button">Продолжить с другими настройками ИИ</button>`:''}${j.aiHistory?.length?`<details><summary>История смены ИИ (${j.aiHistory.length})</summary><ul>${j.aiHistory.map(h=>`<li>${e(h.changedAt)} · ${e(h.stage??'')} · ${e(aiSelectionLabel(h.from))} → ${e(aiSelectionLabel(h.to))}</li>`).join('')}</ul></details>`:''}</article>`).join('');
   panel.querySelectorAll('[data-resume],[data-stop]').forEach(button=>button.addEventListener('click',async()=>{try{await api(`/api/generation/${button.dataset.resume??button.dataset.stop}/${button.dataset.resume?'resume':'stop'}`,{method:'POST',body:'{}'});await load(false,true);}catch(error){toast(error.message,true);}}));
   panel.querySelectorAll('[data-resume-ai]').forEach(button=>button.addEventListener('click',()=>{const job=jobs.find(j=>j.id===button.dataset.resumeAi);if(job)openResumeAI({api,escape:e,job,options:aiOptions,presets:aiPresets,onResumed:()=>load(false,true)});}));
   for(const job of jobs.filter(j=>j.status!=='running')){
    const article=panel.querySelector(`[data-job-id="${job.id}"]`)?.closest('article');if(!article)continue;
    const button=document.createElement('button');button.type='button';button.className='secondary-button';button.textContent='Удалить запись';
    button.addEventListener('click',async()=>{if(!await confirm(`Убрать «${job.title}» и прежний заказ из списка? Все файлы сохранятся в архиве. После этого можно создать урок заново.`,{kind:'discard'}))return;button.disabled=true;try{await api(`/api/generation/${job.id}/discard`,{method:'POST',body:JSON.stringify({confirmed:true})});await load(false,true);await onChanged?.();toast('Запись удалена из списка; файлы сохранены в архиве.');}catch(error){toast(error.message,true);button.disabled=false;}});article.append(button);
   }
   panel.querySelectorAll('[data-open]').forEach(button=>button.addEventListener('click',()=>{dialog.close();onLesson(button.dataset.open);}));}
   for(const node of panel.querySelectorAll('.generation-job-progress')){const job=jobs.find(j=>j.id===node.dataset.jobId);if(job)node.innerHTML=renderProgress(job,e);}
  }catch(error){const connection=dialog.querySelector('#generation-connection');if(connection)connection.textContent='Не удалось обновить статус. Показаны последние полученные данные; связь восстановится автоматически.';else{toast(error.message,true);dialog.close();}}finally{loading=false;}
 }
 dialog.addEventListener('close',()=>{clearInterval(timer);clearInterval(clockTimer);dialog.remove();},{once:true});await load(true);if(dialog.isConnected){timer=setInterval(()=>load(),4000);clockTimer=setInterval(()=>{for(const node of dialog.querySelectorAll('.generation-job-progress')){const job=jobs.find(j=>j.id===node.dataset.jobId);if(job?.status==='running')node.innerHTML=renderProgress(job,e,Math.max(0,Date.now()-receivedAt));}},1000);}
}
