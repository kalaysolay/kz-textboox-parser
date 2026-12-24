import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isCorrect } from '../lib/blind.js';
import { validateRun } from '../validate-questions.js';

const tool = (name) => fileURLToPath(new URL(`../${name}.js`, import.meta.url));
const skills = fileURLToPath(new URL('../../../.cursor/skills/', import.meta.url));
const option = (label, text, correct = false) => ({ label, textRu: text, textKk: `${text} (kk)`.replace('(kk)', '— жауап'), correct });
const scq = (localId, extra = {}) => ({
  localId, type: 'SCQ', difficulty: 2, bodyRu: `Чем занимались мастера? (${localId})`, bodyKk: `Шеберлер немен айналысты? (${localId})`,
  explanationRu: 'секрет', explanationKk: 'құпия', source: 'стр. 9', needsIllustration: false, illustration: null,
  options: [option('A', 'Литьём бронзы', true), option('B', 'Выделкой кожи')], fillAnswers: [], sourceRuleIds: ['R1'], ...extra,
});
const RUN = 'kzhist-5-tema-20270101-0000';
const meta = { schemaVersion: 1, runId: RUN, subjectTitleRu: 'История', subjectTitleKk: 'Тарих', gradeNo: 5, topicTitleRu: 'Тема', topicTitleKk: 'Тақырып', topicSlug: 'tema', textbookRef: 'стр. 9' };

function setup(t, questions, slots) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kz-blind-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, RUN);
  fs.mkdirSync(dir);
  const write = (name, value) => { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), JSON.stringify(value)); };
  write('03-questions.draft.json', { runId: RUN, meta, questions });
  write('05-questions.final.json', { meta, questions });
  if (slots) write('02-matrix.json', { slots });
  const run = (name, ...args) => spawnSync(process.execPath, [tool(name), ...args], { encoding: 'utf8' });
  const codes = (level = 'error') => validateRun(dir, { corpus: [] }).filter((i) => i.level === level).map((i) => i.code);
  return { dir, write, run, codes, read: (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) };
}

test('blind view carries no key, explanation or rule references', (t) => {
  const { dir, run, read } = setup(t, [scq('q01')]);
  assert.equal(run('blind', 'view', dir).status, 0);
  const text = JSON.stringify(read('.local/blind.json'));
  for (const secret of ['correct', 'секрет', 'стр. 9', 'R1', 'fillAnswers', 'difficulty']) assert.ok(!text.includes(secret), secret);
});

test('a guessed question blocks the run until the wording changes and is re-checked', (t) => {
  const { dir, write, run, codes, read } = setup(t, [scq('q01')]);
  const solve = (basis, answer = ['A']) => {
    assert.equal(run('blind', 'view', dir).status, 0);
    write('.local/blind-answers.json', { items: [{ localId: 'q01', answer, basis, note: 'x' }] });
    return run('blind', 'check', dir).status;
  };
  assert.deepEqual(codes(), ['blind_missing']);
  assert.equal(solve('elimination'), 0);
  assert.equal(run('blind', 'view', dir).status, 0);
  assert.equal(run('blind', 'check', dir).status, 2, 'после view старые ответы не действуют');
  assert.equal(solve('clue'), 1);
  assert.deepEqual(codes(), ['guessable']);
  assert.equal(solve('skill'), 1, 'повторный прогон той же редакции замечание не снимает');

  const fixed = scq('q01', { options: [option('A', 'Литьём бронзы', true), option('B', 'Ковкой железа')] });
  write('03-questions.draft.json', { runId: RUN, meta, questions: [fixed] });
  write('05-questions.final.json', { meta, questions: [fixed] });
  assert.deepEqual(codes(), ['blind_missing']);
  assert.equal(solve('skill'), 0);
  assert.deepEqual(codes(), []);
  assert.equal(read('03b-blind.json').items.length, 2);
  assert.equal(solve('elimination'), 0);
  assert.equal(solve('любой'), 2);
});

test('key matching for MCQ and FILL_IN', () => {
  const mcq = { type: 'MCQ', options: [option('A', '1', true), option('B', '2'), option('C', '3', true)] };
  assert.ok(isCorrect(mcq, ['c', 'a']));
  assert.ok(!isCorrect(mcq, ['A']));
  const fill = (answer, matchMode) => ({ type: 'FILL_IN', fillAnswers: [{ placeholder: '[[1]]', answer, matchMode, tolerance: 0 }] });
  assert.ok(isCorrect(fill('53,4', 'NUMERIC_TOLERANCE'), { '[[1]]': '53.40' }));
  assert.ok(isCorrect(fill('Санька|Саня', 'REGEXP'), { '[[1]]': 'саня' }));
  assert.ok(!isCorrect(fill('Санька', 'NORMALIZED'), {}));
});

test('pack checks: leak, picture, affix, recall difficulty, answerFact', (t) => {
  const { codes } = setup(t, [
    scq('q01', { difficulty: 4 }),
    scq('q02', { bodyRu: 'После литьём бронзы занялись чем?', bodyKk: 'Суретте не бар?', needsIllustration: false }),
    scq('q03', { type: 'FILL_IN', bodyRu: 'Изделие из [[1]] (q03)', bodyKk: '[[1]]ның бұйымы (q03)', options: [], fillAnswers: [{ placeholder: '[[1]]', answer: 'золото', matchMode: 'NORMALIZED', tolerance: null }] }),
  ], [{ localId: 'q01', questionForm: 'recall', answerFact: 'бронза' }, { localId: 'q02', answerFact: 'Бронза' }, { localId: 'q03' }]);
  assert.ok(codes().includes('recall_difficulty'));
  const warnings = codes('warning');
  for (const code of ['cross_question_leak', 'refers_to_picture', 'fill_case_form', 'missing_answer_fact']) assert.ok(warnings.includes(code), code);
});

test('issue codes named in role skills exist in the review contract', () => {
  const contract = fs.readFileSync(path.join(skills, 'damulab-question-pipeline/contracts/04-review.md'), 'utf8');
  const known = new Set(contract.slice(contract.indexOf('Коды issue')).match(/`[a-z]+(_[a-z]+)+`/g));
  const notCodes = new Set(['`ready_for_import`', '`needs_rework`', '`trap_ideas`']);
  const used = fs.readFileSync(path.join(skills, 'damulab-question-reviewer/SKILL.md'), 'utf8')
    .match(/`(answer|scq|mcq|fill|tolerance|mixed|kk|ru|matrix|duplicate|question_form|out_of|illustration|explanation|blank|missing|bad|cross|weak|trivial|textbook|difficulty|open)_[a-z_]+`/g) ?? [];
  assert.ok(used.length > 8);
  assert.deepEqual([...new Set(used)].filter((c) => !known.has(c) && !notCodes.has(c)), []);
});
