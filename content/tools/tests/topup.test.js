import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { planTopUp } from '../topup.js';
import { assemble } from '../assemble-final.js';
import { blindHash } from '../lib/blind.js';
import { formLimit, validateRun } from '../validate-questions.js';

const tool = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));
const RUN = 'ruslit-6-tema-20261225-1000';
const option = (label, text, correct = false) => ({ label, textRu: text, textKk: text, correct });
const question = (localId, body) => ({
  localId, type: 'SCQ', difficulty: 2, bodyRu: body, bodyKk: body, explanationRu: null, explanationKk: null, source: 'стр. 1',
  needsIllustration: false, illustration: null, options: [option('A', `да ${localId}`, true), option('B', `нет ${localId}`)],
  fillAnswers: [], sourceRuleIds: ['R1'],
});
const item = (localId, status = 'accepted', extra = {}) => ({
  localId, status, matchesKey: true, issues: status === 'rejected' ? [{ code: 'weak_distractor', severity: 'blocker', message: 'B защищается' }] : [],
  optionCheck: { B: 'с. 1' }, ...extra,
});
const slot = (localId, extra = {}) => ({ localId, type: 'SCQ', difficulty: 2, questionForm: 'explain', sourceRuleIds: ['R1'], stemIdea: 's', trapIdeas: ['t'], answerFact: `факт ${localId}`, ...extra });
const ids = ['q01', 'q02', 'q03', 'q04'];
const meta = { schemaVersion: 1, runId: RUN, subjectTitleRu: 'Литература', subjectTitleKk: 'Әдебиет', gradeNo: 6, topicTitleRu: 'Тема', topicTitleKk: 'Тақырып', topicSlug: 'tema', textbookRef: 'стр. 1', illustrationPolicy: 'none' };
const brief = { count: 4 };
const draft = () => ({ runId: RUN, meta, questions: ids.map((id) => question(id, `Вопрос ${id}?`)) });
const review = (items) => {
  const n = (s) => items.filter((i) => i.status === s).length;
  return { schemaVersion: 2, runId: RUN, items, summary: { total: items.length, accepted: n('accepted'), fixed: n('fixed'), rejected: n('rejected') }, verdict: 'ready_for_import' };
};
const first = () => review(ids.map((id, i) => item(id, i < 2 ? 'accepted' : 'rejected')));
const matrix = () => ({ slots: ids.map((id) => slot(id)) });

test('plan: new ids for rejected, pending until reviewed, two rounds at most', () => {
  const m = matrix();
  const d = draft();
  const r = first();
  const plan = planTopUp({ brief, matrix: m, draft: d, review: r });
  assert.equal(plan.status, 'added');
  assert.deepEqual(plan.added.map((s) => [s.localId, s.replaces, s.topUpRound, s.answerFact, s.type]), [['q05', 'q03', 1, '', 'SCQ'], ['q06', 'q04', 1, '', 'SCQ']]);
  m.slots.push(...plan.added);
  assert.deepEqual(planTopUp({ brief, matrix: m, draft: d, review: r }).pending, ['q05', 'q06']);
  d.questions.push(question('q05', 'Новый пять?'), question('q06', 'Новый шесть?'));
  r.items.push(item('q05'), item('q06', 'rejected'));
  const second = planTopUp({ brief, matrix: m, draft: d, review: r });
  assert.deepEqual(second.added.map((s) => [s.localId, s.replaces, s.topUpRound]), [['q07', 'q06', 2]]);
  m.slots.push(...second.added);
  d.questions.push(question('q07', 'Новый семь?'));
  r.items.push(item('q07', 'rejected'));
  const third = planTopUp({ brief, matrix: m, draft: d, review: r });
  assert.equal(third.status, 'exhausted');
  assert.equal(third.shortfall, 1);
});

test('assemble: replacements merge, rejected stay in history, duplicates are refused', () => {
  const half = assemble({ draft: draft(), review: first(), matrix: matrix(), brief });
  assert.equal(half.shortfall, 2);
  assert.match(half.errors.join(), /нехватке > 30 %/);
  const d = draft();
  d.questions.push(question('q05', 'Новый пять?'), question('q06', 'Новый шесть?'));
  const m = matrix();
  m.slots.push(slot('q05', { replaces: 'q03', topUpRound: 1 }), slot('q06', { replaces: 'q04', topUpRound: 1 }));
  const r = review([...first().items, item('q05'), item('q06')]);
  const full = assemble({ draft: d, review: r, matrix: m, brief });
  assert.deepEqual(full.errors, []);
  assert.equal(full.shortfall, 0);
  assert.deepEqual(full.data.questions.map((q) => q.localId), ['q01', 'q02', 'q05', 'q06']);
  d.questions[4].bodyRu = 'вопрос q03';
  m.slots[5].answerFact = 'Факт q01';
  m.slots[5].replaces = 'q01';
  const text = assemble({ draft: d, review: r, matrix: m, brief }).errors.join('\n');
  for (const needle of ['повторяет условие q03', 'тот же answerFact, что у q01', 'а он не rejected']) assert.ok(text.includes(needle), needle);
});

test('new runs need optionCheck for every wrong option', () => {
  const r = first();
  delete r.items[0].optionCheck;
  assert.match(assemble({ draft: draft(), review: r, brief }).errors.join(), /q01: нет optionCheck.*B/);
});

test('form limit and shortfall warning', (t) => {
  assert.equal(formLimit(RUN, 12), 3);
  assert.equal(formLimit('math-5-x', 12), 2);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kz-topup-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, RUN);
  fs.mkdirSync(dir);
  const q = question('q01', 'Один?');
  fs.writeFileSync(path.join(dir, '00-brief.json'), JSON.stringify(brief));
  fs.writeFileSync(path.join(dir, '05-questions.final.json'), JSON.stringify({ meta, questions: [q] }));
  fs.writeFileSync(path.join(dir, '03b-blind.json'), JSON.stringify({ items: [{ localId: 'q01', hash: blindHash(q), correct: false, basis: 'unsure' }] }));
  assert.ok(validateRun(dir).some((i) => i.code === 'count_shortfall' && i.level === 'warning'));
});

test('CLI: reject, top up, review only new, blind, assemble the ordered count', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kz-topup-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, RUN);
  fs.mkdirSync(path.join(dir, '.local'), { recursive: true });
  const write = (name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
  const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
  const run = (name, ...args) => spawnSync(process.execPath, [tool(name), ...args], { encoding: 'utf8' });
  const d = draft();
  write('00-brief.json', brief);
  write('02-matrix.json', matrix());
  write('03-questions.draft.json', d);
  write('04-review.json', first());
  assert.equal(run('topup.js', dir).status, 1);
  assert.equal(run('topup.js', dir).status, 1);
  assert.equal(read('02-matrix.json').slots.length, 6);
  const task = read('.local/topup.json');
  assert.deepEqual(task.slots.map((s) => s.localId), ['q05', 'q06']);
  assert.match(task.slots[0].rejectedBecause[0], /защищается/);
  assert.deepEqual(task.taken.map((x) => x.localId), ['q01', 'q02']);
  d.questions.push(question('q05', 'Новый пять?'), question('q06', 'Новый шесть?'));
  write('03-questions.draft.json', d);
  assert.equal(run('blind.js', 'view', dir, '--new').status, 0);
  assert.deepEqual(read('.local/blind.json').questions.map((x) => x.localId), ['q05', 'q06']);
  const m = read('02-matrix.json');
  m.slots[4].answerFact = 'пятый';
  m.slots[5].answerFact = 'шестой';
  write('02-matrix.json', m);
  write('04-review.json', review([...first().items, item('q05'), item('q06')]));
  assert.equal(run('blind.js', 'view', dir).status, 0);
  write('.local/blind-answers.json', { items: read('.local/blind.json').questions.map((x) => ({ localId: x.localId, answer: ['B'], basis: 'unsure' })) });
  assert.equal(run('blind.js', 'check', dir).status, 0);
  assert.deepEqual(read('03b-blind.json').items.map((x) => x.localId), ['q01', 'q02', 'q05', 'q06']);
  const built = run('assemble-final.js', dir);
  assert.equal(built.status, 0, built.stdout + built.stderr);
  assert.equal(read('05-questions.final.json').questions.length, 4);
  assert.equal(run('topup.js', dir).status, 0);
});
