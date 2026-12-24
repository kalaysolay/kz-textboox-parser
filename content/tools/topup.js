#!/usr/bin/env node
/**
 * Добор вместо отклонённых вопросов: заводит в 02 слоты-замены, пока принятых меньше brief.count.
 *
 *   node content/tools/topup.js <run-dir>
 *
 * Коды выхода: 0 — добор не нужен; 1 — есть незакрытые слоты (.local/topup.json);
 * 2 — не прочитаны артефакты; 3 — раунды кончились, нехватку указать в отчёте.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readJson } from './validate-questions.js';

export const MAX_ROUNDS = 2;
const active = (item) => item?.status === 'accepted' || item?.status === 'fixed';

/** Чистый расчёт; matrix не меняется, новые слоты возвращаются в added. */
export function planTopUp({ brief, matrix, draft, review }) {
  const slots = matrix.slots ?? [];
  const items = new Map((review.items ?? []).map((i) => [i.localId, i]));
  const questions = new Map((draft.questions ?? []).map((q) => [q.localId, q]));
  const count = brief.count;
  const accepted = [...items.values()].filter(active).length;
  const result = { count, accepted, shortfall: Math.max(0, count - accepted), added: [], pending: [] };
  result.pending = slots.filter((s) => s.replaces && !(questions.has(s.localId) && items.has(s.localId))).map((s) => s.localId);
  if (result.pending.length) return { ...result, status: 'pending' };
  if (!result.shortfall) return { ...result, status: 'full' };
  result.round = Math.max(0, ...slots.map((s) => s.topUpRound ?? 0)) + 1;
  if (result.round > MAX_ROUNDS) return { ...result, status: 'exhausted' };
  const replaced = new Set(slots.map((s) => s.replaces));
  const free = [...items.values()].filter((i) => i.status === 'rejected' && !replaced.has(i.localId)).slice(0, result.shortfall);
  let last = Math.max(0, ...[...slots, ...questions.values()].map((x) => Number(String(x.localId).slice(1)) || 0));
  for (const item of free) {
    const old = slots.find((s) => s.localId === item.localId);
    if (!old) throw Error(`${item.localId}: нет слота в 02`);
    const { replaces, topUpRound, ...slot } = old;
    result.added.push({ ...slot, localId: `q${String(++last).padStart(2, '0')}`, stemIdea: '', trapIdeas: [], answerFact: '',
      replaces: item.localId, topUpRound: result.round });
  }
  return { ...result, status: result.added.length ? 'added' : 'exhausted' };
}

/** Что нужно генератору, без чтения 04: задания и уже занятые факты. */
function task({ matrix, draft, review }, slots) {
  const items = new Map((review.items ?? []).map((i) => [i.localId, i]));
  const facts = new Map((matrix.slots ?? []).map((s) => [s.localId, s.answerFact]));
  return {
    slots: slots.map((s) => ({
      localId: s.localId, replaces: s.replaces,
      rejectedBecause: (items.get(s.replaces)?.issues ?? []).map((i) => `${i.code}: ${i.message}`),
    })),
    taken: draft.questions.filter((q) => active(items.get(q.localId)))
      .map((q) => ({ localId: q.localId, answerFact: facts.get(q.localId), bodyRu: q.bodyRu })),
  };
}

export function topUp(dir) {
  const file = (name) => path.join(dir, name);
  const input = {
    brief: readJson(file('00-brief.json')),
    matrix: readJson(file('02-matrix.json')),
    draft: readJson(file('03-questions.draft.json')),
    review: readJson(file('04-review.json')),
  };
  const plan = planTopUp(input);
  if (plan.status === 'added') {
    const eol = fs.readFileSync(file('02-matrix.json'), 'utf8').includes('\r\n') ? '\r\n' : '\n';
    input.matrix.slots.push(...plan.added);
    fs.writeFileSync(file('02-matrix.json'), `${JSON.stringify(input.matrix, null, 2)}\n`.replace(/\n/g, eol));
  }
  if (plan.status === 'added' || plan.status === 'pending') {
    const slots = input.matrix.slots.filter((s) => plan.added.includes(s) || plan.pending.includes(s.localId));
    fs.mkdirSync(file('.local'), { recursive: true });
    fs.writeFileSync(file('.local/topup.json'), `${JSON.stringify(task(input, slots), null, 1)}\n`);
  }
  return plan;
}

function main([target]) {
  if (!target) { console.error('Использование: node content/tools/topup.js <run-dir>'); return 2; }
  let plan;
  try { plan = topUp(path.resolve(target)); } catch (e) { console.error(`Добор не выполнен: ${e.message}`); return 2; }
  const total = `принято ${plan.accepted} из ${plan.count}`;
  if (plan.status === 'full') { console.log(`Добор не нужен: ${total}`); return 0; }
  if (plan.status === 'exhausted') { console.log(`Нехватка ${plan.shortfall}: ${total}, раунды добора кончились`); return 3; }
  const ids = plan.status === 'added' ? plan.added.map((s) => s.localId) : plan.pending;
  console.log(`${plan.status === 'added' ? `Раунд ${plan.round}, новые слоты` : 'Незакрытые слоты (нет в 03 или 04)'}: ${ids.join(', ')}; ${total}. Задание: .local/topup.json`);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
