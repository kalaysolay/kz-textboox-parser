import test from 'node:test';
import assert from 'node:assert/strict';
import {startWithReplacement} from '../public/generation-replacement-ui.js';

const conflict=()=>Object.assign(Error('exists'),{code:'lesson_exists',details:{title:'Урок',replacementToken:'token',hasLesson:true}});
test('cancelling regeneration makes no second request',async()=>{
 let calls=0;const result=await startWithReplacement({api:async()=>{calls++;throw conflict();},order:{bookId:'new'},confirm:()=>false});
 assert.equal(result,null);assert.equal(calls,1);
});
test('confirmation resubmits the selected order with the server token',async()=>{
 const calls=[];const order={bookId:'new-v3',topicId:'current',aiOverride:{runtime:'opencode',model:'fixture'}};
 const result=await startWithReplacement({api:async(url,options)=>{calls.push(JSON.parse(options.body));if(calls.length===1)throw conflict();return {id:'new-job'};},order,confirm:message=>{assert.match(message,/сохранены в архиве/);return true;}});
 assert.equal(result.id,'new-job');assert.deepEqual(calls,[order,{...order,replacementToken:'token'}]);
});
