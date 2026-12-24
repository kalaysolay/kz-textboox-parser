#!/usr/bin/env node
/**
 * Слепая проверка пачки: решатель видит вопросы без ключей.
 *
 *   node content/tools/blind.js view <run-dir>   # .local/blind.json из 03 (+ патчи 04, если есть)
 *   node content/tools/blind.js view <run-dir> --draft  # только 03: для ревьюера, пока 04 нет или устарел
 *   node content/tools/blind.js view <run-dir> --new    # только вопросы 03 без записи в 04 (добор)
 *   node content/tools/blind.js check <run-dir>  # .local/blind-answers.json → 03b-blind.json
 *
 * check: 0 — подсказок нет; 1 — есть guessable; 2 — ответы не приняты.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { assemble } from './assemble-final.js';
import { readJson } from './validate-questions.js';
import { BASES, FLAG_BASES, blindHash, blindItem, isCorrect } from './lib/blind.js';

/** Вопросы в той редакции, в которой они пойдут в 05. */
function candidates(dir, draftOnly = false, newOnly = false) {
  const draft = readJson(path.join(dir, '03-questions.draft.json'));
  const review = path.join(dir, '04-review.json');
  if (newOnly && fs.existsSync(review)) {
    const seen = new Set(readJson(review).items.map((i) => i.localId));
    return { ...draft, questions: draft.questions.filter((q) => !seen.has(q.localId)) };
  }
  if (draftOnly || !fs.existsSync(review)) return draft;
  return { ...draft, questions: assemble({ draft, review: readJson(review), lenient: true }).data.questions };
}

export function view(dir, draftOnly = false, newOnly = false) {
  const { runId, questions } = candidates(dir, draftOnly, newOnly);
  fs.mkdirSync(path.join(dir, '.local'), { recursive: true });
  const data = { runId, questions: questions.map((q) => ({ ...blindItem(q), hash: blindHash(q) })) };
  fs.writeFileSync(path.join(dir, '.local', 'blind.json'), `${JSON.stringify(data, null, 1)}\n`);
  // Ответы на прежнюю редакцию нельзя зачесть новой
  const answers = path.join(dir, '.local', 'blind-answers.json');
  if (fs.existsSync(answers)) fs.writeFileSync(answers, '{ "items": [] }\n');
  return data;
}

export function check(dir) {
  const { runId, questions } = candidates(dir);
  const shown = new Map(readJson(path.join(dir, '.local', 'blind.json')).questions.map((q) => [q.localId, q.hash]));
  const answers = new Map((readJson(path.join(dir, '.local', 'blind-answers.json')).items ?? []).map((i) => [i.localId, i]));
  const errors = [];
  const items = [];
  for (const q of questions) {
    const hash = blindHash(q);
    const given = answers.get(q.localId);
    if (shown.get(q.localId) !== hash) errors.push(`${q.localId}: вопрос изменён после view`);
    else if (!given) errors.push(`${q.localId}: нет ответа`);
    else if (!BASES.includes(given.basis)) errors.push(`${q.localId}: basis «${given.basis}» (нужно ${BASES.join('/')})`);
    else items.push({ localId: q.localId, hash, correct: isCorrect(q, given.answer), basis: given.basis, note: given.note ?? null });
  }
  if (errors.length) return { errors, flagged: [] };
  const file = path.join(dir, '03b-blind.json');
  const flag = (i) => i.correct && FLAG_BASES.includes(i.basis);
  const old = fs.existsSync(file) ? readJson(file).items : [];
  // Замечание к редакции не снимается повторным прогоном: иначе его можно «перебросить»
  const merged = [...old];
  for (const item of items) {
    const at = merged.findIndex((o) => o.localId === item.localId && o.hash === item.hash);
    if (at < 0) merged.push(item);
    else if (!flag(merged[at])) merged[at] = item;
  }
  fs.writeFileSync(file, `${JSON.stringify({ schemaVersion: 1, runId, items: merged }, null, 2)}\n`);
  const current = new Set(items.map((i) => `${i.localId} ${i.hash}`));
  return { errors, flagged: merged.filter((i) => current.has(`${i.localId} ${i.hash}`) && flag(i)) };
}

function main(argv) {
  const [command, target] = argv.filter((a) => !a.startsWith('--'));
  if (!['view', 'check'].includes(command) || !target) {
    console.error('Использование: node content/tools/blind.js view|check <run-dir>');
    return 2;
  }
  const dir = path.resolve(target);
  try {
    if (command === 'view') {
      console.log(`.local/blind.json: ${view(dir, argv.includes('--draft'), argv.includes('--new')).questions.length} вопросов без ключей`);
      return 0;
    }
    const { errors, flagged } = check(dir);
    for (const e of errors) console.error(`ERROR ${e}`);
    if (errors.length) return 2;
    for (const i of flagged) console.log(`guessable ${i.localId} (${i.basis}): ${i.note ?? ''}`);
    console.log(`Слепая проверка: подсказок ${flagged.length}`);
    return flagged.length ? 1 : 0;
  } catch (e) {
    console.error(`Не прочитан артефакт: ${e.message}`);
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
