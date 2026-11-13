export async function startWithReplacement({api,order,confirm=message=>window.confirm(message)}){
 try{return await api('/api/generation',{method:'POST',body:JSON.stringify(order)});}
 catch(error){
  if(error.code!=='lesson_exists'||!error.details?.replacementToken)throw error;
  const {title,replacementToken,hasLesson}=error.details;
  if(!await confirm(`Сгенерировать «${title}» заново?\n\n${hasLesson?'Существующий урок':'Прежний заказ'} и все его файлы будут убраны из библиотеки и сохранены в архиве. Новый урок будет создан с выбранными сейчас учебником и настройками. Начнётся новый запрос к модели.`))return null;
  return api('/api/generation',{method:'POST',body:JSON.stringify({...order,replacementToken})});
 }
}
