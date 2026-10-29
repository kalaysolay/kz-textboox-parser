import fs from 'node:fs/promises';

export function researchSources(data,limit=1){
 const sources=Array.isArray(data)?data:data?.sources;
 if(!Array.isArray(sources))throw Object.assign(new Error('Не удалось прочитать список дополнительных источников: нужен массив [...] или объект с массивом sources.'),{status:422,code:'research_format'});
 if(sources.length>limit)throw Object.assign(new Error(`Найдено дополнительных источников: ${sources.length}, разрешено в заказе: ${limit}. Оставьте наиболее полезные в пределах лимита.`),{status:422,code:'research_budget'});
 return sources;
}

// A finished research result rejected only by the format/budget check can be
// checked again locally. Never reuse partial output from a failed model call.
export async function canReuseResearch(file,limit,errorCode){
 if(!['research_budget','research_format'].includes(errorCode))return false;
 try{researchSources(JSON.parse(await fs.readFile(file,'utf8')),limit);return true;}catch{return false;}
}
