import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {loadAIConfig,loadAIPresets,parseAIConfig,publicAISelection} from '../ai-config.mjs';

test('config reloads from its fixed location and missing file preserves Codex defaults',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'studio-config-')),configFile=path.join(dir,'ai.config.json');t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const env={LESSON_STUDIO_CODEX_EXE:'C:/tools/codex.exe'};
 assert.deepEqual(await loadAIConfig({configFile,env}),{runtime:'codex',model:null,configSource:'cli-default',executable:env.LESSON_STUDIO_CODEX_EXE});
 await fs.writeFile(configFile,'\uFEFF'+JSON.stringify({runtime:'codex',model:'gpt-5.6-sol',reasoningEffort:'high'}));
 const first=await loadAIConfig({configFile,env});assert.equal(first.reasoningEffort,'high');assert.equal(first.executable,path.resolve(env.LESSON_STUDIO_CODEX_EXE));
 await fs.writeFile(configFile,JSON.stringify({runtime:'opencode',model:'opencode/deepseek-v4-pro',executable:'./tools with spaces/opencode.exe'}));
 const next=await loadAIConfig({configFile,env});assert.equal(next.runtime,'opencode');assert.equal(next.executable,path.join(dir,'tools with spaces','opencode.exe'));
 assert.equal(first.runtime,'codex');assert.equal(publicAISelection(next).executable,undefined);
});

test('invalid config and unsupported combinations fail without echoing secrets',()=>{
 for(const input of [null,[],{}, {runtime:'chatgpt',model:'x'}, {runtime:'codex',model:''}, {runtime:'codex',model:'display name high'}, {runtime:'opencode',model:'deepseek-v4-pro'}, {runtime:'opencode',model:'PROVIDER_ID/MODEL_ID'}, {runtime:'opencode',model:'a/b',reasoningEffort:'high'}, {runtime:'codex',model:'x',reasoningEffort:'invented'}, {runtime:'codex',model:'x',apiKey:'SECRET'}, {runtime:'codex',model:'x',executable:'codex --model something'}, {runtime:'codex',model:'x',executable:null}, {runtime:'codex',model:'x',executable:'\0'}]) {
  assert.throws(()=>parseAIConfig(input),error=>error.code==='ai_config_invalid'&&!error.message.includes('SECRET'));
 }
 assert.equal(parseAIConfig({runtime:'opencode',model:'openai/gpt-5.6-sol#high'}).model,'openai/gpt-5.6-sol#high');
});

test('malformed JSON is not silently treated as absent config',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'studio-config-bad-')),configFile=path.join(dir,'ai.config.json');t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 await fs.writeFile(configFile,'{"apiKey":"SECRET",}');
 await assert.rejects(loadAIConfig({configFile}),error=>error.code==='ai_config_invalid'&&!error.message.includes('SECRET'));
});

test('configured presets validate IDs and models without exposing executable or credentials',()=>{
 const preset={id:'deepseek',label:'DeepSeek',runtime:'opencode',model:'opencode/deepseek-v4.1-flash-free#high'};
 const base={runtime:'codex',model:'gpt-5.6-sol',presets:[preset]};
 const parsed=parseAIConfig(base);assert.deepEqual(parsed.presets,[preset]);assert.equal(parsed.presets[0].executable,undefined);assert.equal(publicAISelection(parsed).presets,undefined);
 for(const presets of [[preset,preset],[{...preset,executable:'other'}],[{...preset,apiKey:'SECRET'}],[{...preset,model:'invalid'}],[{...preset,id:'../bad'}],[{...preset,reasoningEffort:'high'}],{},Array(51).fill(preset)])assert.throws(()=>parseAIConfig({...base,presets}),e=>e.code==='ai_config_invalid'&&!e.message.includes('SECRET'));
});

test('separate preset catalog reloads without changing CLI defaults and inline config takes precedence',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'studio-presets-')),configFile=path.join(dir,'ai.config.json');t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const base={runtime:'codex',model:'gpt-5.6-sol'};await fs.writeFile(configFile,JSON.stringify(base));assert.deepEqual(await loadAIPresets({configFile}),[]);
 const preset={id:'deepseek',label:'DeepSeek',runtime:'opencode',model:'opencode/deepseek-v4.1-flash-free#high'};
 await fs.writeFile(path.join(dir,'ai.presets.json'),JSON.stringify({presets:[preset]}));assert.deepEqual(await loadAIPresets({configFile}),[preset]);assert.equal((await loadAIConfig({configFile})).presets,undefined);
 await fs.writeFile(configFile,JSON.stringify({...base,presets:[]}));assert.deepEqual(await loadAIPresets({configFile}),[]);
 await fs.writeFile(configFile,JSON.stringify(base));await fs.writeFile(path.join(dir,'ai.presets.json'),'broken');await assert.rejects(loadAIPresets({configFile}),e=>e.code==='ai_config_invalid');
});
