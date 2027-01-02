import fs from 'node:fs/promises';
import path from 'node:path';
import {DamulabClient,baseUrl} from './damulab-client.mjs';

// Адреса по умолчанию. После успешного входа используется адрес, который ввёл
// пользователь: он хранится в .local/publication.json. Пароли туда не пишутся.
const DEFAULTS={test:'http://localhost:8080',prod:'https://damulab.kz'};
const isLocal=origin=>['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname);
const fail=(status,code,message)=>Object.assign(new Error(message),{status,code});

// У теста и прода отдельные сеансы: вход в одну среду не трогает другую, и
// cookies одной среды не могут уйти на адрес другой.
export class PublicationTargets{
 constructor({file,clientOptions}){this.file=file;this.clients={test:new DamulabClient(clientOptions),prod:new DamulabClient(clientOptions)};}
 client(target){return this.clients[target];}
 async addresses(){
  let saved={};try{saved=JSON.parse(await fs.readFile(this.file,'utf8'));}catch{}
  const result={};for(const key of Object.keys(DEFAULTS)){try{result[key]=baseUrl(saved[key]);}catch{result[key]=DEFAULTS[key];}}
  return result;
 }
 async list(){const addresses=await this.addresses();return{targets:Object.keys(DEFAULTS).map(id=>({id,address:this.clients[id].status().origin??addresses[id],connected:this.clients[id].status().connected}))};}
 async connect(target,credentials){
  const address=baseUrl(credentials.baseUrl),addresses=await this.addresses(),other=target==='test'?'prod':'test';
  if(target==='prod'&&isLocal(address))throw fail(400,'prod_local','Для «Прод» нужен адрес рабочего сайта, а не localhost.');
  if(address===(this.clients[other].status().origin??addresses[other]))throw fail(400,'same_target','Тест и прод не могут указывать на один адрес.');
  const status=await this.clients[target].connect({...credentials,baseUrl:address});
  await fs.mkdir(path.dirname(this.file),{recursive:true});
  await fs.writeFile(this.file,JSON.stringify({...addresses,[target]:address},null,2)+'\n');
  return status;
 }
 disconnect(target){return this.clients[target].disconnect();}
 close(){for(const client of Object.values(this.clients))client.disconnect({force:true});}
}
