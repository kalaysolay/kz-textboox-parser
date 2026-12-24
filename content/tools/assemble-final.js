#!/usr/bin/env node
/**
 * Сборка 05-questions.final.json из 03-questions.draft.json и 04-review.json.
 * Ревьюер пишет только вердикты и патчи — готовые вопросы повторно не набираются.
 *
 *   node content/tools/assemble-final.js <run-dir>          # записать 05 и проверить валидатором
 *   node content/tools/assemble-final.js <run-dir> --check  # ничего не писать, сравнить с имеющимся 05
 *
 * Коды выхода: 0 — собрано без ошибок; 1 — валидатор нашёл ошибки (05 записан)
 * или --check нашёл расхождения; 2 — сборка отклонена, 05 не записан.
 * Формат патчей: .cursor/skills/damulab-question-pipeline/contracts/04-review.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { evaluate, readJson, sameValue, validateRun } from './validate-questions.js';
import { BLIND_SINCE, runStamp } from './lib/blind.js';
import { MAX_ROUNDS } from './topup.js';

const STATUSES = ['accepted', 'fixed', 'rejected'];
const TEXT_FIELDS = ['bodyRu', 'bodyKk', 'explanationRu', 'explanationKk', 'source', 'difficulty', 'needsIllustration', 'figure', 'sourceRuleIds'];
const LIST_FIELDS = ['options', 'optionsOrder', 'fillAnswers'];
const META_LOCKED = ['runId', 'schemaVersion', 'sourceReliability', 'generatedAt'];

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function sameAnswer(a, b) {
  if (String(a) === String(b)) return true;
  const x = evaluate(a);
  const y = evaluate(b);
  return Boolean(x && y && sameValue(x, y));
}

/** Патчит элементы списка по ключу (label / placeholder). Добавлять и удалять нельзя. */
function patchList(list, patches, key, allowed, locked, fail) {
  if (!Array.isArray(patches)) { fail(`${key}: патч должен быть массивом`); return list; }
  const result = list.map((item) => ({ ...item }));
  for (const patch of patches) {
    const target = result.find((item) => item[key] === patch?.[key]);
    if (!target) { fail(`нет элемента ${key}=${patch?.[key]} в черновике`); continue; }
    for (const [field, value] of Object.entries(patch)) {
      if (field === key) continue;
      if (field in locked) {
        if (!locked[field](target[field], value)) fail(`${key}=${patch[key]}: поле ${field} менять нельзя — это новый вопрос (rejected)`);
      } else if (!allowed.includes(field)) {
        fail(`${key}=${patch[key]}: неизвестное поле патча «${field}»`);
        continue;
      }
      target[field] = value;
    }
  }
  return result;
}

export function applyPatch(question, patch, fail) {
  const result = { ...question };
  for (const [field, value] of Object.entries(patch)) {
    if (TEXT_FIELDS.includes(field)) result[field] = value;
    else if (!LIST_FIELDS.includes(field)) fail(`поле «${field}» нельзя патчить`);
  }
  if ('options' in patch) {
    result.options = patchList(question.options ?? [], patch.options, 'label', ['textRu', 'textKk'],
      { correct: (a, b) => a === b }, fail);
  }
  if ('fillAnswers' in patch) {
    result.fillAnswers = patchList(question.fillAnswers ?? [], patch.fillAnswers, 'placeholder', ['matchMode', 'tolerance'],
      { answer: sameAnswer }, fail);
  }
  if ('optionsOrder' in patch) {
    const options = result.options ?? [];
    const order = patch.optionsOrder;
    const labels = options.map((o) => o.label);
    if (!Array.isArray(order) || !isDeepStrictEqual([...order].sort(), [...labels].sort())) {
      fail(`optionsOrder должен быть перестановкой меток ${labels.join(',')}`);
    } else {
      result.options = order.map((label, i) => ({ ...options.find((o) => o.label === label), label: labels[i] }));
    }
  }
  return result;
}

const plain = (text) => String(text ?? '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Слоты-замены (topup.js): законность цепочки и отсутствие повторов. */
function checkReplacements(draft, items, matrix, errors) {
  const slots = matrix?.slots ?? [];
  const facts = new Map(slots.map((s) => [s.localId, plain(s.answerFact)]));
  const isActive = (id) => ['accepted', 'fixed'].includes(items.get(id)?.status);
  const taken = new Set();
  for (const slot of slots.filter((s) => s.replaces)) {
    const fail = (message) => errors.push(`${slot.localId}: ${message}`);
    if (items.get(slot.replaces)?.status !== 'rejected') fail(`replaces ${slot.replaces}, а он не rejected`);
    if (taken.has(slot.replaces)) fail(`вторая замена для ${slot.replaces}`);
    taken.add(slot.replaces);
    if (!(slot.topUpRound >= 1 && slot.topUpRound <= MAX_ROUNDS)) fail(`topUpRound ${slot.topUpRound} (раундов не больше ${MAX_ROUNDS})`);
    const q = draft.questions?.find((x) => x.localId === slot.localId);
    if (!q) { fail('слот-замена без вопроса в 03'); continue; }
    const twin = draft.questions.find((x) => x !== q && plain(x.bodyRu) === plain(q.bodyRu));
    if (twin && isActive(q.localId)) fail(`повторяет условие ${twin.localId}`);
    if (!isActive(q.localId)) continue;
    const fact = facts.get(q.localId);
    if (!fact) fail('у слота-замены пустой answerFact');
    const same = slots.find((s) => s.localId !== q.localId && isActive(s.localId) && facts.get(s.localId) === fact);
    if (fact && same) fail(`тот же answerFact, что у ${same.localId}`);
  }
}

/** Прогоны с BLIND_SINCE: ревьюер обосновал каждый неверный вариант. */
function checkOptions(q, item, errors) {
  const missing = (q.options ?? []).filter((o) => !o.correct && !String(item.optionCheck?.[o.label] ?? '').trim()).map((o) => o.label);
  if (missing.length) errors.push(`${q.localId}: нет optionCheck для неверных вариантов ${missing.join(', ')}`);
}

/**
 * Чистая сборка. lenient (для --check старых прогонов) не требует патчей у fixed.
 * Возвращает { data, errors, unpatched, shortfall, count }.
 */
export function assemble({ draft, review, slice, matrix, brief, lenient = false }) {
  const errors = [];
  const unpatched = [];
  const questions = [];
  const items = new Map();
  for (const item of review.items ?? []) {
    if (items.has(item.localId)) errors.push(`${item.localId}: две записи в items[]`);
    items.set(item.localId, item);
  }
  if (!Array.isArray(draft.questions) || !draft.questions.length) errors.push('в 03 нет questions[]');
  if (draft.runId && review.runId && draft.runId !== review.runId) errors.push(`runId 04 «${review.runId}» ≠ runId 03 «${draft.runId}»`);
  const count = { total: 0, accepted: 0, fixed: 0, rejected: 0 };
  const draftIds = new Set();
  for (const q of draft.questions ?? []) {
    draftIds.add(q.localId);
    count.total++;
    const item = items.get(q.localId);
    if (!item) { errors.push(`${q.localId}: нет записи в items[]`); continue; }
    if (!STATUSES.includes(item.status)) { errors.push(`${q.localId}: статус «${item.status}»`); continue; }
    count[item.status]++;
    const patch = item.patch ?? null;
    const hasPatch = isObject(patch) && Object.keys(patch).length > 0;
    if (patch !== null && !isObject(patch)) errors.push(`${q.localId}: patch должен быть объектом`);
    if (item.status !== 'fixed' && hasPatch) errors.push(`${q.localId}: patch допустим только при status "fixed"`);
    if (item.status === 'accepted' && item.matchesKey === false) errors.push(`${q.localId}: accepted при matchesKey: false`);
    if (item.status === 'fixed' && item.matchesKey === false) errors.push(`${q.localId}: fixed при matchesKey: false — ключ не чинят, это rejected`);
    if (item.status === 'accepted' && item.issues?.some((i) => i.severity === 'blocker')) errors.push(`${q.localId}: accepted с issue уровня blocker`);
    if (item.status === 'rejected') continue;
    if (!lenient && runStamp(draft.runId) >= BLIND_SINCE) checkOptions(q, item, errors);
    if (item.status === 'fixed' && !hasPatch) {
      unpatched.push(q.localId);
      if (!lenient) errors.push(`${q.localId}: fixed без patch`);
    }
    questions.push(item.status === 'fixed' && hasPatch
      ? applyPatch(q, patch, (msg) => errors.push(`${q.localId}: ${msg}`))
      : q);
  }
  for (const id of items.keys()) if (!draftIds.has(id)) errors.push(`${id}: есть в items[], нет в черновике`);

  if (!lenient) checkReplacements(draft, items, matrix, errors);
  // Заменённые доборами отказы не в счёт: порог — по нехватке от заказа
  const ordered = brief?.count ?? count.total - (matrix?.slots ?? []).filter((s) => s.replaces).length;
  const shortfall = Math.max(0, ordered - questions.length);
  if (!lenient && questions.length > ordered) errors.push(`принято ${questions.length} при заказе ${ordered}`);
  for (const key of Object.keys(count)) {
    if (review.summary?.[key] !== count[key]) errors.push(`summary.${key} = ${review.summary?.[key]}, по items[] — ${count[key]}`);
  }
  if (!['ready_for_import', 'needs_rework'].includes(review.verdict)) errors.push(`verdict «${review.verdict}»`);
  if (review.verdict === 'ready_for_import' && shortfall > ordered * 0.3) errors.push('verdict ready_for_import при нехватке > 30 % заказа (content/tools/topup.js)');
  if (review.verdict === 'needs_rework' && !lenient) errors.push('verdict needs_rework: 05 не собирается: добор (content/tools/topup.js)');

  const metaPatch = review.metaPatch ?? {};
  for (const key of Object.keys(metaPatch)) if (META_LOCKED.includes(key)) errors.push(`metaPatch.${key} менять нельзя`);
  const meta = { ...draft.meta, ...metaPatch };
  if (review.reviewedAt) meta.generatedAt = review.reviewedAt;
  if (slice || matrix) {
    const unverified = slice?.sliceStatus === 'ready_unverified' || matrix?.sourceQuality?.unverifiedRuleIds?.length > 0;
    meta.sourceReliability = unverified ? 'unverified_reconstruction' : 'verbatim';
  }
  return { data: { meta, questions }, errors, unpatched, shortfall, count: ordered };
}

/** Расхождения собранного и имеющегося 05 (generatedAt не считается). */
export function diffFinal(built, existing) {
  const diffs = [];
  const strip = ({ generatedAt, ...meta } = {}) => meta;
  if (!isDeepStrictEqual(strip(built.meta), strip(existing.meta))) diffs.push('meta');
  const map = (data) => new Map((data.questions ?? []).map((q) => [q.localId, q]));
  const a = map(built);
  const b = map(existing);
  for (const id of new Set([...a.keys(), ...b.keys()])) if (!isDeepStrictEqual(a.get(id), b.get(id))) diffs.push(id);
  if (!diffs.length && !isDeepStrictEqual([...a.keys()], [...b.keys()])) diffs.push('order');
  return diffs;
}

function main(argv) {
  const check = argv.includes('--check');
  const dirs = argv.filter((a) => !a.startsWith('--'));
  if (dirs.length !== 1) {
    console.error('Использование: node content/tools/assemble-final.js <run-dir> [--check]');
    return 2;
  }
  const dir = path.resolve(dirs[0]);
  const file = (name) => path.join(dir, name);
  const optional = (name) => (fs.existsSync(file(name)) ? readJson(file(name)) : null);
  let input;
  try {
    input = {
      draft: readJson(file('03-questions.draft.json')),
      review: readJson(file('04-review.json')),
      slice: optional('01-source-slice.json'),
      matrix: optional('02-matrix.json'),
      brief: optional('00-brief.json'),
    };
  } catch (e) {
    console.error(`Не прочитан артефакт: ${e.message}`);
    return 2;
  }
  // Старые 04 не содержат патчей, а их 05 местами правили вручную: не перезаписываем.
  if (!check && input.review.schemaVersion !== 2) {
    console.error(`04-review.json: нужен schemaVersion 2 (сейчас ${input.review.schemaVersion}). Старые прогоны только сравниваются: --check`);
    return 2;
  }
  const { data, errors, unpatched, shortfall, count } = assemble({ ...input, lenient: check });
  if (errors.length) {
    for (const e of errors) console.error(`ERROR ${e}`);
    if (!check) {
      console.error(`05 не записан.${fs.existsSync(file('05-questions.final.json')) ? ' Имеющийся 05 устарел — не импортировать.' : ''}`);
      return 2;
    }
  }
  const target = file('05-questions.final.json');
  if (check) {
    if (!fs.existsSync(target)) { console.error('Нет 05 для сравнения'); return 2; }
    const diffs = diffFinal(data, readJson(target));
    if (unpatched.length) console.log(`fixed без патча: ${unpatched.join(', ')}`);
    console.log(diffs.length ? `Расхождения: ${diffs.join(', ')}` : 'Совпадает с имеющимся 05');
    return diffs.length || errors.length ? 1 : 0;
  }
  fs.writeFileSync(`${target}.tmp`, `${JSON.stringify(data, null, 2)}\n`);
  fs.renameSync(`${target}.tmp`, target);
  console.log(`Записан 05-questions.final.json: ${data.questions.length} вопросов`);
  if (shortfall) console.log(`Не хватает ${shortfall} из ${count}: content/tools/topup.js`);
  const issues = validateRun(dir);
  for (const i of issues) console.log(`  ${i.level === 'error' ? 'ERROR' : 'WARN '} ${i.id} ${i.code}: ${i.message}`);
  const failed = issues.filter((i) => i.level === 'error').length;
  console.log(`validate-questions: ошибок ${failed}, предупреждений ${issues.length - failed}`);
  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
