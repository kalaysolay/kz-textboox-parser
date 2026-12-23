import {aiSelectionFields,aiPresetControls,bindAIPresets,generationRequest} from './generation-ai-ui.js';
import {aiSelectionLabel} from './ai-runtime-ui.js';

export function openResumeAI({api,escape:e,job,options=[],presets=[],onResumed}){
 const dialog=document.createElement('dialog');dialog.className='generation-dialog';dialog.setAttribute('aria-label','Настройки ИИ для продолжения');
 const base=job.ai??{runtime:'codex'},running=job.status==='running';
 dialog.innerHTML=`<h2>Продолжить с другими настройками ИИ</h2><p>${e(job.title)}</p><p>Сейчас: ${e(aiSelectionLabel(base))}</p><p>Готовые этапы сохранятся. ${running?'Текущий процесс будет остановлен, незавершённый этап начнётся заново.':'Продолжение начнётся с незавершённого этапа.'} Новый выбор действует на оставшиеся этапы этого заказа. Файл ai.config.json не меняется.</p><form><fieldset>${aiPresetControls(presets,base,e)}${aiSelectionFields(base,e,'resume-ai')}</fieldset><p class="generation-order-error" role="alert" hidden></p><button type="submit" class="primary-button">${running?'Остановить и продолжить с выбранным ИИ':'Продолжить с выбранным ИИ'}</button><button type="button" class="secondary-button" data-cancel>Отмена</button></form>`;
 document.body.append(dialog);dialog.showModal();
 const form=dialog.querySelector('form'),submit=form.querySelector('[type="submit"]'),cancel=form.querySelector('[data-cancel]'),errorBox=form.querySelector('[role="alert"]');
 let busy=false,runtime=form.elements.aiRuntime.value;
 const drafts={[runtime]:{model:form.elements.aiModel.value,effort:form.elements.aiReasoningEffort.value}};
 function sync(){
  const selected=form.elements.aiRuntime.value,option=options.find(o=>o.runtime===selected);
  form.elements.aiReasoningEffort.disabled=busy||selected!=='codex';
  dialog.querySelector('#resume-ai-ai-effort').hidden=selected!=='codex';
  form.elements.aiModel.placeholder=selected==='opencode'?'provider/model или provider/model#variant':'Точный ID модели Codex';
  dialog.querySelector('#resume-ai-model-help').textContent=selected==='opencode'?'Поставщик и вариант входят в ID модели, например opencode/glm-5.3-flash-free#high.':'Укажите точный ID модели, доступной вашему Codex CLI.';
  dialog.querySelector('#resume-ai-ai-status').textContent=option?.available?'CLI найден: '+option.version+'. Доступ к модели проверится при запросе.':'Наличие CLI проверится перед продолжением.';
  submit.disabled=busy;
 }
 form.elements.aiRuntime.addEventListener('change',()=>{
  drafts[runtime]={model:form.elements.aiModel.value,effort:form.elements.aiReasoningEffort.value};runtime=form.elements.aiRuntime.value;
  form.elements.aiModel.value=drafts[runtime]?.model??'';form.elements.aiReasoningEffort.value=drafts[runtime]?.effort??'';sync();
 });
 cancel.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(busy)return;
  const request=generationRequest({...Object.fromEntries(new FormData(form)),aiOverrideEnabled:'on'});
  busy=true;form.querySelector('fieldset').disabled=true;cancel.disabled=true;errorBox.hidden=true;sync();
  try{await api(`/api/generation/${job.id}/resume`,{method:'POST',body:JSON.stringify(request)});dialog.close();await onResumed();}
  catch(error){errorBox.textContent=error.message;errorBox.hidden=false;errorBox.scrollIntoView({block:'nearest'});}
  finally{busy=false;form.querySelector('fieldset').disabled=false;cancel.disabled=false;sync();}
 });
 bindAIPresets({form,presets,onChange:sync});
 sync();return dialog;
}
