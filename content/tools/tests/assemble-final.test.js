import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { applyPatch, assemble, diffFinal } from '../assemble-final.js';

const cli = fileURLToPath(new URL('../assemble-final.js', import.meta.url));
const option = (label, text, correct = false) => ({ label, textRu: text, textKk: text, correct });
const scq = (localId, extra = {}) => ({
  localId, type: 'SCQ', difficulty: 2, bodyRu: `Какое неравенство верно? (${localId})`, bodyKk: `Қай теңсіздік дұрыс? (${localId})`,
  explanationRu: null, explanationKk: null, source: 'стр. 1', needsIllustration: false, illustration: null,
  options: [option('A', '5,73 > 5,69', true), option('B', '5,73 < 5,69')], fillAnswers: [], sourceRuleIds: ['R1'], ...extra,
});
const fill = {
  ...scq('q03'), type: 'FILL_IN', bodyRu: 'Вычислите: $2 + 2 = [[1]]$', bodyKk: 'Есептеңіз: $2 + 2 = [[1]]$', options: [],
  fillAnswers: [{ placeholder: '[[1]]', answer: '4', matchMode: 'EXACT', tolerance: null }],
};
const item = (localId, status = 'accepted', extra = {}) => ({ localId, status, matchesKey: true, issues: [], fixApplied: null, ...extra });
const meta = (runId) => ({ schemaVersion: 1, runId, subjectTitleRu: 'Математика', subjectTitleKk: 'Математика', gradeNo: 5, topicTitleRu: 'Тема', topicTitleKk: 'Тақырып', topicSlug: 'tema', textbookRef: 'стр. 1', illustrationPolicy: 'none' });
const draft = { runId: 'r', meta: meta('r'), questions: [scq('q01'), scq('q02'), fill, scq('q04')] };
const review = (items, summary, extra = {}) => ({ schemaVersion: 2, runId: 'r', reviewedAt: '2026-01-01T00:00:00+05:00', items, summary, duplicates: [], verdict: 'ready_for_import', ...extra });
const good = review(
  [item('q01'), item('q02', 'fixed', { patch: { bodyKk: 'Қай теңсіздік тура? (q02)', optionsOrder: ['B', 'A'] } }),
    item('q03', 'fixed', { patch: { fillAnswers: [{ placeholder: '[[1]]', matchMode: 'NUMERIC_TOLERANCE', tolerance: 0 }] } }),
    item('q04', 'rejected', { matchesKey: false })],
  { total: 4, accepted: 1, fixed: 2, rejected: 1 },
);

test('patches are applied, rejected questions dropped, draft untouched', () => {
  const before = JSON.stringify(draft);
  const { data, errors } = assemble({ draft, review: good, slice: { sliceStatus: 'ready' } });
  assert.deepEqual(errors, []);
  assert.deepEqual(data.questions.map((q) => q.localId), ['q01', 'q02', 'q03']);
  assert.equal(data.questions[1].bodyKk, 'Қай теңсіздік тура? (q02)');
  assert.deepEqual(data.questions[1].options.map((o) => [o.label, o.textRu, o.correct]), [['A', '5,73 < 5,69', false], ['B', '5,73 > 5,69', true]]);
  assert.equal(data.questions[2].fillAnswers[0].matchMode, 'NUMERIC_TOLERANCE');
  assert.equal(data.questions[2].fillAnswers[0].answer, '4');
  assert.equal(data.meta.sourceReliability, 'verbatim');
  assert.equal(data.meta.generatedAt, good.reviewedAt);
  assert.equal(JSON.stringify(draft), before);
});

test('unverified source is carried into meta', () => {
  const { data } = assemble({ draft, review: good, matrix: { sourceQuality: { unverifiedRuleIds: ['RC_1'] } } });
  assert.equal(data.meta.sourceReliability, 'unverified_reconstruction');
});

test('a patch cannot change the key, type or add options', () => {
  for (const patch of [
    { type: 'MCQ' }, { localId: 'q09' }, { options: [{ label: 'A', correct: false }] },
    { options: [{ label: 'C', textRu: 'x' }] }, { optionsOrder: ['A', 'A'] },
    { fillAnswers: [{ placeholder: '[[1]]', answer: '5' }] },
  ]) {
    const errors = [];
    applyPatch(patch.fillAnswers ? fill : scq('q01'), patch, (e) => errors.push(e));
    assert.equal(errors.length, 1, JSON.stringify(patch));
  }
  const errors = [];
  applyPatch(fill, { fillAnswers: [{ placeholder: '[[1]]', answer: '4,0' }] }, (e) => errors.push(e));
  assert.deepEqual(errors, []);
});

test('inconsistent review is refused', () => {
  const bad = review([item('q01', 'fixed'), item('q02', 'accepted', { patch: { bodyRu: 'x' } }), item('q03')], { total: 4, accepted: 4, fixed: 0, rejected: 0 }, { verdict: 'needs_rework' });
  const text = assemble({ draft, review: bad }).errors.join('\n');
  for (const needle of ['q01: fixed без patch', 'q02: patch допустим', 'q04: нет записи', 'summary.accepted', 'needs_rework']) {
    assert.ok(text.includes(needle), needle);
  }
});

test('diffFinal ignores generatedAt and names changed questions', () => {
  const { data } = assemble({ draft, review: good });
  const other = structuredClone(data);
  other.meta.generatedAt = 'x';
  assert.deepEqual(diffFinal(data, other), []);
  other.questions[0].bodyRu = 'другое';
  assert.deepEqual(diffFinal(data, other), ['q01']);
});

test('CLI writes 05, validates it, and protects old runs', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kz-assemble-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'r');
  fs.mkdirSync(dir);
  const write = (name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
  const run = (...args) => spawnSync(process.execPath, [cli, dir, ...args], { encoding: 'utf8' });
  write('03-questions.draft.json', draft);
  write('04-review.json', { ...good, schemaVersion: 1 });
  assert.equal(run().status, 2);
  assert.ok(!fs.existsSync(path.join(dir, '05-questions.final.json')));
  write('04-review.json', good);
  const built = run();
  assert.equal(built.status, 0, built.stdout + built.stderr);
  assert.equal(run('--check').status, 0);
  const broken = structuredClone(good);
  broken.items[1].patch.bodyKk = 'Сaн (q02)';
  write('04-review.json', broken);
  const failed = run();
  assert.equal(failed.status, 1, failed.stdout + failed.stderr);
  assert.match(failed.stdout, /mixed_script/);
});
