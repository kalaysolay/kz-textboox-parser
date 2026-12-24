import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { damageReasons, evaluate, mixedWords, relationTruth, validateRun } from '../validate-questions.js';

const cli = fileURLToPath(new URL('../validate-questions.js', import.meta.url));
const option = (label, text, correct = false) => ({ label, textRu: text, textKk: text, correct });
const question = (extra = {}) => ({
  localId: 'q01', type: 'SCQ', difficulty: 2, bodyRu: 'Какое неравенство верно?', bodyKk: 'Қай теңсіздік дұрыс?',
  explanationRu: null, explanationKk: null, source: 'стр. 1', needsIllustration: false, illustration: null,
  options: [option('A', '5,73 > 5,69', true), option('B', '5,73 < 5,69')], fillAnswers: [], sourceRuleIds: ['R1'], ...extra,
});

function makeRuns(t, runs) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kz-validate-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [run, questions] of Object.entries(runs)) {
    fs.mkdirSync(path.join(root, run));
    const meta = { schemaVersion: 1, runId: run, subjectTitleRu: 'Математика', subjectTitleKk: 'Математика', gradeNo: 5, topicTitleRu: 'Тема', topicTitleKk: 'Тақырып', topicSlug: 'tema', textbookRef: 'стр. 1' };
    fs.writeFileSync(path.join(root, run, '05-questions.final.json'), JSON.stringify({ meta, questions }));
  }
  return (run) => path.join(root, run);
}
const codes = (issues, level = 'error') => issues.filter((i) => i.level === level).map((i) => i.code);

test('exact decimal and LaTeX arithmetic', () => {
  assert.equal(relationTruth('$0,1 + 0,2 = 0,3$'), true);
  assert.equal(relationTruth('5,73 < 5,790'), true);
  assert.equal(relationTruth('$3\\dfrac{1}{20} = 3{,}05$'), true);
  assert.equal(relationTruth('$60 : \\frac{4}{5} = 75$'), true);
  assert.equal(relationTruth('$38\\,576 > 38\\,567$'), true);
  assert.equal(relationTruth('$40 > 18 > 25$'), false);
  assert.equal(relationTruth('$x + 1 = 2$'), null);
  assert.deepEqual(evaluate('5,200'), evaluate('5,2'));
  assert.equal(evaluate('1, 2, 3'), null);
});

test('damaged text and mixed alphabets', () => {
  for (const text of ['При переводе ,004$ в дробь', 'десятичной ,75True', '$\\\\dfrac{1}{2}$', 'число $5 и всё']) {
    assert.ok(damageReasons(text).length, text);
  }
  assert.deepEqual(damageReasons('Дроби $0,5$, $1{,}5$ и числа 1, 2.'), []);
  assert.deepEqual(mixedWords('Сaн және Sтөрт, ABCD-ның, $x$'), ['Сaн']);
});

test('second correct option is found, a purpose stem keeps true distractors', (t) => {
  const run = makeRuns(t, {
    'a-20260101-0000': [question({ options: [option('A', '5,73 > 5,69', true), option('B', '5,73 < 5,790')] })],
    'b-20260102-0000': [question({ bodyRu: 'Замените дробь 5,2000 равной ей более короткой записью.', options: [option('A', '5,2', true), option('B', '5,200')] })],
    'c-20260103-0000': [question({ bodyRu: 'Какое равенство верно находит треть от 6?', options: [option('A', '$6 : 3 = 2$', true), option('B', '$6 \\cdot 3 = 18$')] })],
  });
  assert.deepEqual(codes(validateRun(run('a-20260101-0000'))), ['second_correct_option']);
  assert.deepEqual(codes(validateRun(run('b-20260102-0000'))), ['second_correct_option']);
  assert.deepEqual(codes(validateRun(run('c-20260103-0000'))), []);
});

test('structure, FILL_IN keys and duplicates', (t) => {
  const fill = question({
    localId: 'q02', type: 'FILL_IN', bodyRu: 'Вычисли: $2,5 + 1 = [[1]]$.', bodyKk: 'Есепте: $2,5 + 1 = [[1]]$.', options: [],
    fillAnswers: [{ placeholder: '[[1]]', answer: '3,6', matchMode: 'NORMALIZED', tolerance: null }],
  });
  const run = makeRuns(t, {
    'a-20260101-0000': [question()],
    'b-20260102-0000': [question(), fill, question({ localId: 'q03', bodyRu: 'Другое', options: [option('A', '1', true), option('B', '2', true)] })],
  });
  assert.deepEqual(codes(validateRun(run('b-20260102-0000'))).sort(),
    ['answer_key_wrong', 'answer_key_wrong', 'duplicate_question', 'fill_numeric_mode_required', 'scq_multiple_correct']);
  assert.deepEqual(codes(validateRun(run('a-20260101-0000'))), [], 'дубль засчитывается только более позднему прогону');
});

test('superseded runs are excluded from duplicate search', (t) => {
  const run = makeRuns(t, { 'a-20260101-0000': [question()], 'b-20260102-0000': [question()] });
  fs.writeFileSync(path.join(path.dirname(run('a-20260101-0000')), '_import-index.json'),
    JSON.stringify({ superseded: { 'a-20260101-0000': 'b-20260102-0000' } }));
  assert.deepEqual(codes(validateRun(run('b-20260102-0000'))), []);
  assert.deepEqual(codes(validateRun(run('a-20260101-0000')), 'warning'), ['superseded_run']);
});

test('CLI exit code reflects errors', (t) => {
  const run = makeRuns(t, {
    'ok-20260101-0000': [question()],
    'bad-20260102-0000': [question({ bodyRu: 'Переведите ,004$ в дробь' })],
  });
  assert.equal(spawnSync(process.execPath, [cli, run('ok-20260101-0000')]).status, 0);
  assert.equal(spawnSync(process.execPath, [cli, run('bad-20260102-0000')]).status, 1);
});

test('слово «ошибка» во вводной не переворачивает смысл вопроса', (t) => {
  const run = makeRuns(t, {
    a: [question({ bodyRu: 'Айгуль допустила ошибку: $2+2=5$. Какое равенство верно?', options: [option('A', '2+2=4', true), option('B', '2+2=6')] })],
    b: [question({ bodyRu: 'В каком равенстве допущена ошибка?', options: [option('A', '2+2=5', true), option('B', '2+2=4')] })],
  });
  for (const name of ['a', 'b']) {
    const found = codes(validateRun(run(name)).issues ?? validateRun(run(name)));
    assert.ok(!found.includes('answer_key_wrong') && !found.includes('second_correct_option'), `${name}: ${found}`);
  }
});

test('figure обязателен и проверяется рендерером; пропуск внутри {} — ошибка', (t) => {
  const pic = (figure) => question({ needsIllustration: true, ...(figure && { figure }) });
  const run = makeRuns(t, {
    'a-20261224-0000': [pic()],
    'b-20261224-0000': [pic({ kind: 'fraction_grid', cols: 4, shaded: 9 })],
    'c-20261224-0000': [pic({ kind: 'fraction_grid', cols: 4, shaded: 1 })],
    'd-20260101-0000': [pic()],
    'e-20261224-0000': [question({ type: 'FILL_IN', bodyRu: '$8=\\frac{[[1]]}{7}$', bodyKk: '$8{,}0=[[1]]$', options: [], fillAnswers: [{ placeholder: '[[1]]', answer: '56', matchMode: 'NUMERIC_TOLERANCE', tolerance: 0 }] })],
  });
  const found = (name) => codes(validateRun(run(name), { corpus: [] }));
  assert.deepEqual(found('a-20261224-0000'), ['missing_figure']);
  assert.deepEqual(found('b-20261224-0000'), ['bad_figure']);
  assert.deepEqual(found('c-20261224-0000'), []);
  assert.deepEqual(found('d-20260101-0000'), []);
  assert.ok(found('e-20261224-0000').includes('blank_inside_formula'));
  assert.equal(found('e-20261224-0000').filter((c) => c === 'blank_inside_formula').length, 1);
  fs.writeFileSync(path.join(run('c-20261224-0000'), '06-illustrations.json'),
    JSON.stringify({ items: [{ localId: 'q01', status: 'ready', scene: { kind: 'fraction_grid', cols: 4, shaded: 2 } }] }));
  assert.deepEqual(found('c-20261224-0000'), ['figure_mismatch']);
});
