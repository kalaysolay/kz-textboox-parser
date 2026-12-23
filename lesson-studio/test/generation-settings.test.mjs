import test from 'node:test';
import assert from 'node:assert/strict';
import {generationSettings,defaultExternalSources,lessonBudget} from '../generation-settings.mjs';
import {sourceChoice} from '../public/generation-ai-ui.js';

test('default is compact without external search; invalid settings are rejected',()=>{
 assert.deepEqual(generationSettings(),{length:'compact',externalSources:0,label:'Короткая',targetWords:450,maxWords:650});
 assert.equal(generationSettings({externalSources:'0'}).externalSources,0);
 for(const input of [{length:'unknown'},{externalSources:3},{externalSources:-1}])assert.throws(()=>generationSettings(input),e=>e.status===422);
});

test('word budgets are separate for RU and KK and count lists, tables and answers',()=>{
 const doc={blocks:[{content:{ru:'слово '.repeat(649),kk:'қысқа мәтін'}},{items:{ru:['ещё слово'],kk:['бір']}},{rows:{ru:[['ячейка']],kk:[['екі']]}},{answer:{ru:'ответ',kk:'жауап'}}],sources:[{type:'textbook'},{type:'authored'},{type:'web'}]};
 const result=lessonBudget(doc,generationSettings({externalSources:1}));
 assert.equal(result.words.ru,653);assert.equal(result.words.kk,5);
 assert.equal(result.externalSources,1);assert.deepEqual(result.errors.map(e=>e.code),['lesson_length']);
 doc.sources.push({type:'web'});assert.equal(lessonBudget(doc,generationSettings({externalSources:1})).errors.at(-1).code,'external_sources');
});

test('visible title, summary and objectives count toward the budget, bibliography does not',()=>{
 const doc={title:{ru:'Название урока',kk:'Сабақ'},summary:{ru:'Краткое описание',kk:'Қысқа сипаттама'},objectives:{ru:['Первая цель','Вторая цель'],kk:['Бір мақсат']},blocks:[{content:{ru:'слово '.repeat(644),kk:'мәтін'}}],sources:[{type:'textbook',title:'Библиография '.repeat(100)}]};
 const result=lessonBudget(doc,generationSettings({externalSources:1}));
 assert.deepEqual(result.words,{ru:652,kk:6});
 assert.deepEqual(result.errors.map(e=>e.code),['lesson_length']);
});

test('external search default depends on the subject and an explicit choice wins',()=>{
 assert.equal(defaultExternalSources('история казахстана'),1);assert.equal(defaultExternalSources('всемирная история'),1);assert.equal(defaultExternalSources('математика'),0);assert.equal(defaultExternalSources(undefined),0);
 assert.equal(generationSettings({},1).externalSources,1);assert.equal(generationSettings({externalSources:'0'},1).externalSources,0);
 const book={subjectRu:'история казахстана',externalSourcesDefault:1};
 assert.equal(sourceChoice(book),'1');assert.equal(sourceChoice(book,{sourcesBySubject:{'история казахстана':'0'}}),'0');
 assert.equal(sourceChoice(book,{externalSources:'0'}),'1');assert.equal(sourceChoice(undefined),'0');
});
