#!/usr/bin/env node
// Канон — .cursor/skills, копия для Codex — .agents/skills. Окончания строк не сравниваются.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
let failed = false;
for (const skill of ['kz-textbook-parser']) {
  const source = `.cursor/skills/${skill}/SKILL.md`;
  const copy = `.agents/skills/${skill}/SKILL.md`;
  if (read(source) === read(copy)) console.log(`OK ${skill}`);
  else {
    console.error(`РАСХОЖДЕНИЕ: ${copy} != ${source}. Правьте канон и скопируйте его поверх копии.`);
    failed = true;
  }
}
process.exitCode = failed ? 1 : 0;
