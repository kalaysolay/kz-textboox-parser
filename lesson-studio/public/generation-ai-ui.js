export function aiSelectionFields(defaults,e,prefix="generation"){
 const runtime=defaults.runtime??'codex',effort=defaults.reasoningEffort??'';
 return `<label class="field">Исполнитель<select name="aiRuntime"><option value="codex" ${runtime==='codex'?'selected':''}>Codex / ChatGPT</option><option value="opencode" ${runtime==='opencode'?'selected':''}>OpenCode</option></select></label><label class="field">ID модели<input name="aiModel" value="${e(defaults.model??'')}" required maxlength="250" autocomplete="off"><span class="field-help" id="${prefix}-model-help"></span></label><label class="field" id="${prefix}-ai-effort">Уровень рассуждений<select name="aiReasoningEffort">${['','none','minimal','low','medium','high','xhigh','max','ultra'].map(v=>`<option value="${v}" ${effort===v?'selected':''}>${v||'Настройка CLI по умолчанию'}</option>`).join('')}</select></label><p class="field-help" id="${prefix}-ai-status"></p>`;
}

export function aiOverrideControls(defaults,e,presets=[]){
 return `<fieldset><legend>CLI и модель</legend>${aiPresetControls(presets,defaults,e)}<label><input type="checkbox" name="aiOverrideEnabled"> Переопределить для этого урока</label><p class="field-help">Без переопределения используются настройки ai.config.json. Файл конфигурации не изменяется.</p><fieldset id="generation-ai-fields" disabled>${aiSelectionFields(defaults,e)}</fieldset></fieldset>`;
}

export function generationRequest(values){
 const {aiOverrideEnabled,aiRuntime,aiModel,aiReasoningEffort,aiPreset,...order}=values;
 if(aiOverrideEnabled)order.aiOverride={runtime:aiRuntime,model:String(aiModel??'').trim(),...(aiRuntime==='codex'?{reasoningEffort:aiReasoningEffort||null}:{})};
 return order;
}

export function selectedAIAvailable(defaults,options,enabled,runtime){
 if(!enabled)return !!defaults.available;
 return options?.find(o=>o.runtime===runtime)?.available??(runtime===defaults.runtime?!!defaults.available:true);
}

export function generationStartBlocker({aiAvailable,runtime,book,topic}){
 if(!aiAvailable)return `${runtime==='codex'?'Codex':'OpenCode'} CLI не найден сервером мастерской. Если он уже установлен, перезапустите мастерскую и откройте это окно заново либо выберите другой доступный исполнитель.`;
 if(!book)return 'Выберите доступный учебник.';
 if(book.status==='source_missing')return 'Исходный PDF учебника не найден и готового текста нет. Выберите другой учебник или восстановите исходный файл.';
 if(book.status==='parsed_available'&&!topic?.textAvailable)return 'Для этого учебника выберите тему с готовым текстом: исходный PDF недоступен.';
 return '';
}

export function aiPresetControls(presets,defaults,e){
 if(!presets.length)return '';
 const match=p=>p.runtime===defaults.runtime&&p.model===defaults.model&&(p.reasoningEffort??'')===(defaults.reasoningEffort??'');
 return '<label class="field">Предустановка провайдера и модели<select name="aiPreset"><option value="">Свой вариант / настройки по умолчанию</option>'+presets.map(p=>'<option value="'+e(p.id)+'" '+(match(p)?'selected':'')+'>'+e(p.label+' · '+(p.runtime==='codex'?'Codex':p.model.split('/')[0])+' · '+p.model+(p.reasoningEffort?' · '+p.reasoningEffort:''))+'</option>').join('')+'</select></label>';
}
export function bindAIPresets({form,presets,onChange=()=>{}}){
 const select=form.elements.aiPreset;if(!select)return;
 const sync=()=>{select.value=presets.find(p=>p.runtime===form.elements.aiRuntime.value&&p.model===form.elements.aiModel.value&&(p.reasoningEffort??'')===(form.elements.aiRuntime.value==='codex'?form.elements.aiReasoningEffort.value:''))?.id??'';};
 select.addEventListener('change',()=>{
  const p=presets.find(p=>p.id===select.value);if(!p)return;
  // Сначала запускаем существующее переключение CLI, затем подставляем модель выбранного набора.
  form.elements.aiRuntime.value=p.runtime;form.elements.aiRuntime.dispatchEvent(new Event('change'));
  form.elements.aiModel.value=p.model;form.elements.aiReasoningEffort.value=p.reasoningEffort??'';
  if(form.elements.aiOverrideEnabled){form.elements.aiOverrideEnabled.checked=true;form.elements.aiOverrideEnabled.dispatchEvent(new Event('change'));}
  sync();onChange();
 });
 for(const name of ['aiRuntime','aiModel','aiReasoningEffort'])for(const event of ['input','change'])form.elements[name].addEventListener(event,sync);
}
// Личный выбор по предмету важнее умолчания каталога.
export function sourceChoice(book,saved={}){
 const own=String(saved.sourcesBySubject?.[book?.subjectRu]??'');
 return ['0','1'].includes(own)?own:String(book?.externalSourcesDefault??0);
}
