#!/usr/bin/env node
/**
 * Детерминированный валидатор пачек вопросов (05-questions.final.json или черновика 03).
 *
 *   node content/tools/validate-questions.js <run-dir> [...]
 *   node content/tools/validate-questions.js --all
 *   node content/tools/validate-questions.js <run-dir> --draft   # проверить 03 до ревью
 *
 * Ошибки (ERROR) блокируют ready_for_import: код выхода 1. Предупреждения — на разбор человеку.
 * Зависимостей нет. Арифметика точная (BigInt-дроби), без float.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderScene } from './render-illustration-svg.js';
import { BLIND_SINCE, blindFindings, runStamp } from './lib/blind.js';

const RUNS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../runs');
const FORBIDDEN_KEYS = ['subjectId', 'topicIds', 'gradeIds', 'atomicSkillId', 'gradeId', 'topicId'];
const PLACEHOLDER = /\[\[(\d+)\]\]/g;
// С этой даты (по имени прогона) вопрос с рисунком обязан нести figure
const FIGURE_SINCE = '20261224';

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

// ───────────────────────── точные дроби ─────────────────────────

const gcd = (a, b) => (b ? gcd(b, a % b) : a < 0n ? -a : a);
function rat(n, d = 1n) {
  if (d === 0n) return null;
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}
export const sameValue = (a, b) => a.n === b.n && a.d === b.d;
const cmp = (a, b) => { const x = a.n * b.d - b.n * a.d; return x > 0n ? 1 : x < 0n ? -1 : 0; };
function decimal(text) {
  const [int, frac = ''] = text.split(/[.,]/);
  return rat(BigInt(int + frac), 10n ** BigInt(frac.length));
}

/** LaTeX / простой текст → список токенов; null, если встретилось что-то не числовое. */
function tokenize(source) {
  let s = source
    .replace(/\$/g, '')
    .replace(/\{,\}/g, ',')
    .replace(/\\left|\\right/g, '')
    .replace(/\\[,;: !]|~|\u00a0|\u2009|\u202f/g, ' ')
    .replace(/\\[dt]?frac/g, ' F ')
    .replace(/\\(cdot|times)|[·×∙⋅*]/g, ' * ')
    .replace(/\\div|[÷:]/g, ' / ')
    .replace(/\\(leqslant|leq|le)(?![a-z])|≤|<=/g, ' L ')
    .replace(/\\(geqslant|geq|ge)(?![a-z])|≥|>=/g, ' G ')
    .replace(/\\(neq|ne)(?![a-z])|≠/g, ' N ')
    .replace(/\\lt(?![a-z])/g, ' < ')
    .replace(/\\gt(?![a-z])/g, ' > ')
    .replace(/[−–]/g, '-')
    .trim()
    .replace(/[.;?]+$/, '');
  s = s.replace(/(\d) (?=\d{3}(?!\d))/g, '$1');
  const tokens = [];
  const re = /\s*(?:(\d+(?:[.,]\d+)?)|([F()+\-*/{}<>=LGN]))/y;
  let pos = 0;
  while (pos < s.length) {
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m) return /^\s*$/.test(s.slice(pos)) ? tokens : null;
    tokens.push(m[1] !== undefined ? { num: m[1] } : { op: m[2] });
    pos = re.lastIndex;
  }
  return tokens;
}

function evalTokens(tokens) {
  let i = 0;
  const peek = () => tokens[i]?.op;
  const take = (op) => (tokens[i]?.op === op ? (i++, true) : false);
  function primary() {
    const t = tokens[i];
    if (!t) return null;
    if (t.num !== undefined) {
      i++;
      let v = decimal(t.num);
      if (peek() === 'F' && !/[.,]/.test(t.num)) { // смешанное число 2\frac{1}{3}
        const f = primary();
        v = f && rat(v.n * f.d + f.n * v.d, v.d * f.d);
      }
      return v;
    }
    if (take('F')) {
      const num = group();
      const den = group();
      return num && den ? rat(num.n * den.d, num.d * den.n) : null;
    }
    if (take('(')) { const v = expr(); return take(')') ? v : null; }
    if (peek() === '{') return group();
    if (take('-')) { const v = primary(); return v && rat(-v.n, v.d); }
    return null;
  }
  function group() {
    if (!take('{')) return null;
    const v = expr();
    return take('}') ? v : null;
  }
  function term() {
    let v = primary();
    while (v && (peek() === '*' || peek() === '/')) {
      const op = tokens[i++].op;
      const r = primary();
      v = r && (op === '*' ? rat(v.n * r.n, v.d * r.d) : rat(v.n * r.d, v.d * r.n));
    }
    return v;
  }
  function expr() {
    let v = term();
    while (v && (peek() === '+' || peek() === '-')) {
      const op = tokens[i++].op;
      const r = term();
      v = r && rat(v.n * r.d + (op === '+' ? r.n : -r.n) * v.d, v.d * r.d);
    }
    return v;
  }
  const v = expr();
  return v && i === tokens.length ? v : null;
}

/** Значение числового выражения или null. */
export function evaluate(text) {
  const tokens = tokenize(String(text));
  return tokens?.length ? evalTokens(tokens) : null;
}

const RELATIONS = { '=': (c) => c === 0, '<': (c) => c < 0, '>': (c) => c > 0, L: (c) => c <= 0, G: (c) => c >= 0, N: (c) => c !== 0 };

/** Истинность числового (не)равенства (в т.ч. цепочки); null — не проверяется. */
export function relationTruth(text) {
  const tokens = tokenize(String(text));
  if (!tokens) return null;
  const parts = [[]];
  const ops = [];
  for (const t of tokens) {
    if (RELATIONS[t.op]) { ops.push(t.op); parts.push([]); } else parts.at(-1).push(t);
  }
  if (!ops.length) return null;
  const values = parts.map((p) => (p.length ? evalTokens(p) : null));
  if (values.some((v) => !v)) return null;
  return ops.every((op, i) => RELATIONS[op](cmp(values[i], values[i + 1])));
}

// ───────────────────────── тексты ─────────────────────────

const mathSegments = (text) => [...String(text).matchAll(/(?<!\\)\$([^$]+)\$/g)].map((m) => m[1]);

/** Признаки «съеденных» интерполяцией чисел и прочей порчи текста. */
export function damageReasons(text) {
  const reasons = [];
  if ((text.match(/(?<!\\)\$/g)?.length ?? 0) % 2) reasons.push('непарный $');
  if (/(^|[\s(«"$])[,.]\d/.test(text)) reasons.push('число начинается с запятой (потеряна целая часть)');
  if (/(?<![A-Za-z])(True|False)(?![A-Za-z])/.test(text)) reasons.push('True/False в тексте');
  if (/\\\\(d?frac|cdot|times|div|sqrt)/.test(text)) reasons.push('двойной обратный слэш перед LaTeX-командой');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]|\t(imes|ext|frac)/.test(text)) reasons.push('управляющий или битый символ');
  if (/\?{3,}/.test(text)) reasons.push('??? вместо букв (кодировка)');
  return reasons;
}

/** Слова, где смешаны кириллица и латиница. Sтөрт (индекс при обозначении) допустимо. */
export function mixedWords(text) {
  const plain = String(text).replace(/(?<!\\)\$[^$]*\$/g, ' ').replace(/\\[a-zA-Z]+/g, ' ');
  return (plain.match(/[\p{L}\p{M}]+/gu) ?? []).filter(
    (w) => /\p{Script=Cyrillic}/u.test(w) && /\p{Script=Latin}/u.test(w) && !/^[A-Z]\p{Script=Cyrillic}+$/u.test(w));
}

const strictKey = (text) => String(text).normalize('NFKC').toLowerCase()
  .replace(/\$|\\[,;!]/g, '').replace(/\\[dt]frac/g, '\\frac').replace(/\s+/g, '').replace(/[.?!:]+$/, '');

export function questionKeys(q) {
  const answers = [
    ...(q.options ?? []).map((o) => `${o.correct ? '+' : '-'}${strictKey(o.textRu)}`),
    ...(q.fillAnswers ?? []).map((a) => `=${strictKey(a.answer)}`),
  ].sort();
  const body = strictKey(q.bodyRu);
  const figure = q.figure ? `|${JSON.stringify(q.figure)}` : '';
  return { body, full: `${body}|${answers.join('|')}${figure}` };
}

/** Есть ли пропуск [[n]] внутри {…} формулы (\frac{[[1]]}{7}): он покажется буквально. */
function blankInsideBraces(segment) {
  let depth = 0;
  for (const [token] of segment.matchAll(/\\.|\[\[\d+\]\]|[{}]/g)) {
    if (token === '{') depth++;
    else if (token === '}') depth--;
    else if (token.startsWith('[[') && depth > 0) return true;
  }
  return false;
}

/** Ответ словами, по которому видно утечку: верный вариант или ключ FILL_IN (короткие и числа не считаются). */
function answerTexts(q) {
  return [...(q.options ?? []).filter((o) => o.correct).map((o) => o.textRu), ...(q.fillAnswers ?? []).map((a) => a.answer)]
    .map((t) => words(t)).filter((t) => t.replace(/[\d ]/g, '').length >= 6);
}
const words = (text) => String(text ?? '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Лимит слотов на одну форму. У истории и литературы форм всего 6, при 12 слотах запаса не было. */
export function formLimit(runId, count) {
  return /^(kzhist|worldhist|ruslit)-/.test(runId) ? Math.max(3, Math.ceil(count / 4)) : Math.max(2, Math.ceil(count / 8));
}

/** Проверки между вопросами, по матрице и по форме записи. Предупреждения, кроме recall у новых прогонов. */
function checkPack(questions, matrix, isNew, report) {
  const warn = (id, code, message) => report('warning', id, code, message);
  const shown = questions.map((q) => [q.localId, ` ${words([q.bodyRu, ...(q.options ?? []).map((o) => o.textRu)].join(' . '))} `]);
  const pictured = questions.filter((q) => q.needsIllustration).map((q) => q.localId);
  if (pictured.length) warn('-', 'needs_manual_image', `в текстовый импорт только с картинкой вручную (${pictured.length} из ${questions.length}): ${pictured.join(', ')}`);
  for (const q of questions) {
    if (isNew && q.type === 'MCQ' && (q.options ?? []).filter((o) => !o.correct).length < 2) {
      warn(q.localId, 'mcq_single_distractor', 'в MCQ меньше двух неверных вариантов');
    }
    const answers = answerTexts(q);
    const where = shown.filter(([id, text]) => id !== q.localId && answers.some((a) => text.includes(` ${a} `))).map(([id]) => id);
    if (where.length) warn(q.localId, 'cross_question_leak', `ответ виден в тексте ${where.join(', ')}`);
    if (!q.needsIllustration && /на рисунке|по рисунку|на схеме|на диаграмме|суретте|суретке/i.test(`${q.bodyRu} ${q.bodyKk}`)) {
      warn(q.localId, 'refers_to_picture', 'условие ссылается на рисунок, а needsIllustration: false');
    }
    if (q.type === 'FILL_IN' && /\]\]-?[а-яәіңғүұқөһ]/i.test(`${q.bodyRu}\n${q.bodyKk}`)) {
      warn(q.localId, 'fill_case_form', 'окончание приклеено к пропуску: ключ должен вставляться без изменения формы');
    }
  }
  const facts = new Map();
  const bodies = new Map(questions.map((q) => [q.localId, q]));
  for (const slot of matrix?.slots ?? []) {
    const q = bodies.get(slot.localId);
    if (!q) continue;
    if (slot.questionForm === 'recall' && q.difficulty > 2) {
      report(isNew ? 'error' : 'warning', q.localId, 'recall_difficulty', `recall не бывает сложнее 2 (difficulty ${q.difficulty})`);
    }
    const fact = words(slot.answerFact);
    if (!fact) { if (isNew) warn(q.localId, 'missing_answer_fact', 'у слота нет answerFact'); continue; }
    if (facts.has(fact)) warn(q.localId, 'cross_question_leak', `тот же answerFact, что у ${facts.get(fact)}`);
    else facts.set(fact, q.localId);
  }
}

// ───────────────────────── индекс прогонов ─────────────────────────

/** content/runs/_import-index.json: какие прогоны заменены другими и не импортируются. */
export function loadSuperseded(runsDir) {
  const file = path.join(runsDir, '_import-index.json');
  return fs.existsSync(file) ? readJson(file).superseded ?? {} : {};
}

const stamp = (run) => run.match(/\d{8}-\d{4}$/)?.[0] ?? run;

export function loadCorpus(runsDir) {
  const corpus = [];
  if (!fs.existsSync(runsDir)) return corpus;
  const superseded = loadSuperseded(runsDir);
  for (const run of fs.readdirSync(runsDir)) {
    const file = path.join(runsDir, run, '05-questions.final.json');
    if (superseded[run] || !fs.existsSync(file)) continue;
    try {
      for (const q of readJson(file).questions) corpus.push({ run, localId: q.localId, ...questionKeys(q) });
    } catch { /* битый файл сообщит его собственная проверка */ }
  }
  return corpus;
}

// ───────────────────────── проверки ─────────────────────────

function checkStructure(q, meta, report) {
  const err = (code, msg) => report('error', q.localId, code, msg);
  for (const field of ['bodyRu', 'bodyKk', 'source']) {
    if (typeof q[field] !== 'string' || !q[field].trim()) err('missing_field', `пустое поле ${field}`);
  }
  if (!['SCQ', 'MCQ', 'FILL_IN'].includes(q.type)) err('bad_type', `тип ${q.type}`);
  if (!Number.isInteger(q.difficulty) || q.difficulty < 1 || q.difficulty > 5) err('bad_difficulty', `difficulty ${q.difficulty}`);
  if (!q.sourceRuleIds?.length) err('missing_field', 'пустой sourceRuleIds');
  if (!q.explanationRu !== !q.explanationKk) err('kk_parity', 'объяснение заполнено только на одном языке');
  if (q.illustration != null) err('illustration_not_allowed', 'illustration должно быть null');
  if (meta.illustrationPolicy === 'none' && q.needsIllustration) err('illustration_not_allowed', 'needsIllustration при политике none');
  if (q.figure != null) {
    if (!q.needsIllustration) err('bad_figure', 'figure при needsIllustration: false');
    try { renderScene(q.figure); } catch (e) { err('bad_figure', e.message); }
  } else if (q.needsIllustration && (String(meta.runId).match(/(\d{8})-\d{4}$/)?.[1] ?? '') >= FIGURE_SINCE) {
    err('missing_figure', 'needsIllustration без figure');
  }
  for (const field of ['bodyRu', 'bodyKk']) {
    if (mathSegments(q[field] ?? '').some(blankInsideBraces)) err('blank_inside_formula', `${field}: [[n]] внутри {…} формулы`);
  }
  const options = q.options ?? [];
  const answers = q.fillAnswers ?? [];
  if (q.type === 'FILL_IN') {
    if (options.length) err('bad_options', 'у FILL_IN options должен быть пустым');
    if (!answers.length) err('fill_placeholder_mismatch', 'нет fillAnswers');
    const keys = answers.map((a) => a.placeholder).sort().join();
    for (const field of ['bodyRu', 'bodyKk']) {
      const found = [...new Set(String(q[field]).match(PLACEHOLDER) ?? [])].sort().join();
      if (found !== keys) err('fill_placeholder_mismatch', `${field}: [${found}] ≠ fillAnswers [${keys}]`);
    }
    for (const a of answers) {
      if (!['EXACT', 'NORMALIZED', 'NUMERIC_TOLERANCE', 'REGEXP'].includes(a.matchMode)) err('tolerance_misuse', `matchMode ${a.matchMode}`);
      const numeric = /^[+-]?\d+([.,]\d+)?$/.test(String(a.answer).trim());
      if (a.matchMode === 'NUMERIC_TOLERANCE') {
        if (!numeric) err('fill_numeric_answer_invalid', `ключ «${a.answer}» не число`);
        if (typeof a.tolerance !== 'number' || a.tolerance < 0) err('tolerance_misuse', `tolerance ${a.tolerance}`);
      } else {
        if (a.tolerance != null) err('tolerance_misuse', `tolerance задан при ${a.matchMode}`);
        if (/^[+-]?\d+[.,]\d+$/.test(String(a.answer).trim())) err('fill_numeric_mode_required', `дробный ключ «${a.answer}» при ${a.matchMode}`);
      }
    }
  } else {
    if (answers.length) err('bad_options', 'у SCQ/MCQ fillAnswers должен быть пустым');
    if (options.length < 2) err('bad_options', 'меньше двух вариантов');
    if (new Set(options.map((o) => o.label)).size !== options.length) err('bad_options', 'повтор label');
    if (options.some((o) => !String(o.textRu ?? '').trim() || !String(o.textKk ?? '').trim())) err('kk_parity', 'вариант без textRu/textKk');
    if (options.some((o) => typeof o.correct !== 'boolean')) err('bad_options', 'correct не boolean');
    const correct = options.filter((o) => o.correct).length;
    if (q.type === 'SCQ' && correct !== 1) err('scq_multiple_correct', `SCQ: верных вариантов ${correct}`);
    if (q.type === 'MCQ' && correct < 1) err('mcq_no_correct', 'MCQ без верного варианта');
    for (const field of ['textRu', 'textKk']) {
      const texts = options.map((o) => strictKey(o[field] ?? ''));
      if (new Set(texts).size !== texts.length) err('duplicate_option', `одинаковые варианты (${field})`);
    }
  }
}

function checkTexts(q, report) {
  const fields = [['bodyRu', q.bodyRu], ['bodyKk', q.bodyKk], ['explanationRu', q.explanationRu], ['explanationKk', q.explanationKk]];
  for (const o of q.options ?? []) fields.push([`option ${o.label} textRu`, o.textRu], [`option ${o.label} textKk`, o.textKk]);
  for (const [name, text] of fields) {
    if (!text) continue;
    for (const reason of damageReasons(text)) report('error', q.localId, 'damaged_text', `${name}: ${reason}`);
    const mixed = mixedWords(text);
    if (mixed.length) report('error', q.localId, 'mixed_script', `${name}: ${mixed.join(', ')}`);
    if (mathSegments(text).some((seg) => /[а-яёәіңғүұқөһ]{4,}/i.test(seg.replace(/\\(text|mathrm)\{[^}]*\}/g, '')))) {
      report('warning', q.localId, 'text_inside_math', `${name}: слова внутри $...$ (возможно, потеряны числа)`);
    }
    if (name.startsWith('explanation')) checkExplanation(q, name, text, report);
  }
}

// Фразы, где ложная запись приведена намеренно (разбор ошибки) или это деление с остатком
const DISCUSSES_WRONG = /невер|ошиб|вместо|остат|—\s*нет|(?<![а-яё])(не|а не)(?![а-яё])|қате|дұрыс емес|қалдық|емес|жоқ|орнына/i;

function checkExplanation(q, name, text, report) {
  const wrong = new Set((q.options ?? []).filter((o) => !o.correct)
    .flatMap((o) => mathSegments(o.textRu)).map(strictKey));
  for (const sentence of String(text).split(/(?<=[.!?;])\s+/)) {
    if (DISCUSSES_WRONG.test(sentence)) continue;
    for (const seg of mathSegments(sentence)) {
      if (!wrong.has(strictKey(seg)) && relationTruth(seg) === false) {
        report('warning', q.localId, 'explanation_false_relation', `${name}: ложная запись $${seg}$`);
      }
    }
  }
}

const NEGATIVE_STEM = /неверн|не является верн|не верн|ошибочн|(содерж[а-яё]*|допущен[а-яё]*|есть|где|найд[а-яё]*|(?<![а-яё])с) ошибк|ошибк[а-яё]* (допущен[а-яё]*|есть)(?![а-яё])|ложн|неправильн(о|ое|ые|ая) (равенств|неравенств|запис|утвержд)/i;
const POSITIVE_STEM = /верн|истинн|правильн/i;
// Здесь критерий не «запись истинна», а «запись отвечает на вопрос»: верное, но постороннее равенство — законный дистрактор
const PURPOSE_STEM = /показыва|наход|свойств|способ|несократим|перев[оеё]д|соответств|по правилу|(?<![а-яё])для(?![а-яё])/i;
const FORM_STEM = /несократим|смешанн|неправильн|знаменател|числител|кратчайш|сам(ой|ую|ая) коротк|обыкновенн|процент|разряд|в виде/i;

function checkMath(q, report) {
  const body = String(q.bodyRu);
  const options = q.options ?? [];
  const err = (code, msg) => report('error', q.localId, code, msg);
  const warn = (code, msg) => report('warning', q.localId, code, msg);

  // 1. Варианты-(не)равенства
  const truths = options.map((o) => relationTruth(o.textRu));
  // Полярность задаёт сам вопрос, а не вводная («Айгуль допустила ошибку… Какое равенство верно?»)
  const asked = body.replace(/\$[^$]*\$/g, ' ').split(/[.?!:]+/).filter((s) => NEGATIVE_STEM.test(s) || POSITIVE_STEM.test(s)).pop() ?? '';
  const negative = NEGATIVE_STEM.test(asked);
  const positive = !negative && POSITIVE_STEM.test(asked);
  options.forEach((o, i) => {
    if (truths[i] === null) return;
    if (positive || negative) {
      const expected = negative ? !truths[i] : truths[i];
      if (expected && !o.correct && !(positive && PURPOSE_STEM.test(body))) err('second_correct_option', `${o.label} «${o.textRu}» тоже подходит, но помечен неверным`);
      if (!expected && o.correct) err('answer_key_wrong', `${o.label} «${o.textRu}» помечен верным, но не подходит`);
    } else if (o.correct && !truths[i]) warn('answer_key_suspect', `верный вариант ${o.label} «${o.textRu}» — ложная запись`);
  });
  for (const o of options) {
    const kk = relationTruth(o.textKk);
    const ru = relationTruth(o.textRu);
    if (kk !== null && ru !== null && kk !== ru) err('kk_parity', `вариант ${o.label}: RU и KK разной истинности`);
  }

  const values = options.map((o) => evaluate(o.textRu));
  const allNumeric = options.length > 0 && values.every(Boolean);

  // 2. «Вычислите: $выражение$» с числовыми вариантами
  const compute = body.match(/^(?:Вычислите|Вычисли|Найдите значение(?: выражения)?|Найди значение(?: выражения)?)\s*:?\s*\$([^$=]+)\$\s*[.?=]?\s*(?:Ответ:\s*)?(\[\[1\]\])?\.?$/i);
  if (compute) {
    const value = evaluate(compute[1]);
    if (value && allNumeric) {
      options.forEach((o, i) => {
        if (sameValue(values[i], value) && !o.correct) err('second_correct_option', `${o.label} «${o.textRu}» равен значению выражения`);
        if (!sameValue(values[i], value) && o.correct) err('answer_key_wrong', `${o.label} «${o.textRu}» не равен значению выражения`);
      });
    }
    if (value && compute[2]) {
      for (const a of q.fillAnswers ?? []) {
        const given = evaluate(a.answer);
        if (given && !sameValue(given, value)) err('answer_key_wrong', `ключ ${a.answer} не равен значению выражения`);
      }
    }
  }

  // 3. «Какая запись равна N» — все варианты, равные N, должны быть верными
  if (allNumeric && /равн(а|о|ой|ую|ый|ое|ые)(?![а-яё])/i.test(body) && !negative) {
    const numbers = body.replace(/\$/g, ' ').match(/(?<![\p{L}\d])\d+(?:[.,]\d+)?/gu) ?? [];
    if (numbers.length === 1 && !/\\[dt]?frac/.test(body)) {
      const target = decimal(numbers[0]);
      options.forEach((o, i) => {
        if (!o.correct && sameValue(values[i], target)) {
          if (!FORM_STEM.test(body)) err('second_correct_option', `${o.label} «${o.textRu}» численно равен ${numbers[0]}`);
        }
      });
    }
  }

  // 4. Равные по значению варианты с разной пометкой (кроме вопросов о форме записи)
  if (allNumeric && !FORM_STEM.test(body) && !/запис|прост|сократ/i.test(body)) {
    options.forEach((o, i) => options.forEach((p, j) => {
      if (o.correct && !p.correct && sameValue(values[i], values[j])) {
        warn('equal_option_values', `${o.label} «${o.textRu}» и ${p.label} «${p.textRu}» равны по значению`);
      }
    }));
  }

  // 5. FILL_IN: подставляем ключ в записи с пропуском
  if (q.type === 'FILL_IN') {
    const answers = new Map((q.fillAnswers ?? []).map((a) => [a.placeholder, a.answer]));
    for (const field of ['bodyRu', 'bodyKk']) {
      for (const seg of mathSegments(q[field] ?? '')) {
        if (!seg.match(PLACEHOLDER)) continue;
        const filled = seg.replace(PLACEHOLDER, (m) => (answers.has(m) ? `{${answers.get(m)}}` : m));
        if (relationTruth(filled) === false) err('answer_key_wrong', `${field}: с ключом получается ложная запись $${filled}$`);
      }
    }
  }
}

/** Проверка одного прогона. Возвращает массив { level, id, code, message }. */
export function validateRun(runDir, { corpus, draft = false } = {}) {
  const dir = path.resolve(runDir);
  const run = path.basename(dir);
  const runsDir = path.dirname(dir);
  const issues = [];
  const report = (level, id, code, message) => issues.push({ level, id, code, message });
  const file = path.join(dir, draft ? '03-questions.draft.json' : '05-questions.final.json');
  let data;
  try { data = readJson(file); } catch (e) {
    report('error', '-', 'unreadable', `${path.basename(file)}: ${e.message}`);
    return issues;
  }
  const meta = data.meta ?? {};
  const questions = data.questions;
  if (!Array.isArray(questions) || !questions.length) { report('error', '-', 'bad_structure', 'нет questions[]'); return issues; }
  for (const field of ['schemaVersion', 'runId', 'subjectTitleRu', 'subjectTitleKk', 'gradeNo', 'topicTitleRu', 'topicTitleKk', 'topicSlug', 'textbookRef']) {
    if (meta[field] === undefined || meta[field] === '') report('error', 'meta', 'missing_field', `meta.${field}`);
  }
  if (meta.runId && meta.runId !== run) report('error', 'meta', 'bad_structure', `meta.runId «${meta.runId}» ≠ имя папки`);
  JSON.stringify(data, (key, value) => {
    if (FORBIDDEN_KEYS.includes(key)) report('error', '-', 'forbidden_key', `id БД в файле: ${key}`);
    return value;
  });

  const ids = new Set();
  for (const q of questions) {
    if (!/^q\d{2,}$/.test(q.localId ?? '') || ids.has(q.localId)) report('error', q.localId, 'bad_structure', 'localId пустой, неверный или повторяется');
    ids.add(q.localId);
    checkStructure(q, meta, report);
    checkTexts(q, report);
    checkMath(q, report);
  }

  // Дубли: внутри пачки и против более ранних прогонов
  const superseded = loadSuperseded(runsDir);
  if (superseded[run]) report('warning', '-', 'superseded_run', `пачка заменена прогоном ${superseded[run]} — не импортировать`);
  const others = superseded[run] ? [] : (corpus ?? loadCorpus(runsDir))
    .filter((c) => c.run !== run && stamp(c.run) <= stamp(run));
  const seen = [];
  for (const q of questions) {
    const keys = questionKeys(q);
    const hits = [...seen, ...others].filter((c) => c.body === keys.body);
    const exact = hits.find((c) => c.full === keys.full);
    const where = (c) => (c.run ? `${c.run}#${c.localId}` : c.localId);
    if (exact) report('error', q.localId, 'duplicate_question', `дословный дубль ${where(exact)}`);
    else if (hits.length) report('warning', q.localId, 'duplicate_stem', `то же условие, что у ${hits.map(where).join(', ')}`);
    seen.push({ localId: q.localId, ...keys });
  }

  const matrixFile = path.join(dir, '02-matrix.json');
  const matrix = fs.existsSync(matrixFile) ? readJson(matrixFile) : null;
  const isNew = runStamp(run) >= BLIND_SINCE;
  checkPack(questions, matrix, isNew, report);
  const briefFile = path.join(dir, '00-brief.json');
  const ordered = !draft && fs.existsSync(briefFile) ? readJson(briefFile).count : null;
  if (questions.length < ordered) report('warning', '-', 'count_shortfall', `${questions.length} вопросов из заказанных ${ordered}`);
  if (matrix) {
    const forms = {};
    // Заменённые слоты и сами замены не расширяют заказ
    const replaced = new Set((matrix.slots ?? []).map((s) => s.replaces));
    for (const slot of matrix.slots ?? []) {
      if (ids.has(slot.localId) && !replaced.has(slot.localId) && slot.questionForm) (forms[slot.questionForm] ??= []).push(slot.localId);
    }
    const limit = formLimit(run, (matrix.slots ?? []).filter((s) => !s.replaces).length);
    for (const [form, list] of Object.entries(forms)) {
      if (list.length > limit) report('warning', '-', 'question_form_repeated', `${form}: ${list.length} вопросов (лимит ${limit}): ${list.join(', ')}`);
    }
  }

  const reviewFile = path.join(dir, '04-review.json');
  if (!draft && fs.existsSync(reviewFile)) {
    const review = readJson(reviewFile);
    const status = new Map((review.items ?? []).map((i) => [i.localId, i.status]));
    for (const id of ids) {
      if (!['accepted', 'fixed'].includes(status.get(id))) report('error', id, 'review_mismatch', `в 05 вопрос со статусом «${status.get(id) ?? 'нет в 04'}»`);
    }
  }
  const blindFile = path.join(dir, '03b-blind.json');
  if (!draft && (isNew || fs.existsSync(blindFile))) {
    const record = fs.existsSync(blindFile) ? readJson(blindFile) : null;
    for (const f of blindFindings(questions, record)) report(f.level ?? 'error', f.id, f.code, f.message);
  }
  const figuresFile = path.join(dir, '06-illustrations.json');
  if (!draft && fs.existsSync(figuresFile)) {
    // labelDx/labelDy и поля холста — оформление; всё из figure должно дойти до сцены как есть
    const bare = (v) => JSON.parse(JSON.stringify(v ?? null, (k, x) => (k === 'labelDx' || k === 'labelDy' ? undefined : x)));
    const items = new Map((readJson(figuresFile).items ?? []).map((i) => [i.localId, i]));
    for (const q of questions) {
      const item = items.get(q.localId);
      if (!q.figure || item?.status !== 'ready') continue;
      const changed = Object.keys(q.figure).filter((k) => !isDeepStrictEqual(bare(q.figure[k]), bare(item.scene?.[k])));
      if (changed.length) report('error', q.localId, 'figure_mismatch', `06.scene расходится с figure: ${changed.join(', ')}`);
    }
  }
  return issues;
}

function main(argv) {
  const draft = argv.includes('--draft');
  const quiet = argv.includes('--errors-only');
  const dirs = argv.includes('--all')
    ? fs.readdirSync(RUNS_DIR).map((n) => path.join(RUNS_DIR, n))
      .filter((d) => fs.existsSync(path.join(d, '05-questions.final.json')))
    : argv.filter((a) => !a.startsWith('--'));
  if (!dirs.length) {
    console.error('Использование: node content/tools/validate-questions.js <run-dir>... | --all [--draft] [--errors-only]');
    return 2;
  }
  const total = { error: 0, warning: 0 };
  const byCode = {};
  for (const dir of dirs) {
    const issues = validateRun(dir, { draft });
    for (const i of issues) { total[i.level]++; byCode[`${i.level} ${i.code}`] = (byCode[`${i.level} ${i.code}`] ?? 0) + 1; }
    const shown = issues.filter((i) => !quiet || i.level === 'error');
    if (shown.length) console.log(`\n${path.basename(path.resolve(dir))}`);
    for (const i of shown) console.log(`  ${i.level === 'error' ? 'ERROR' : 'WARN '} ${i.id} ${i.code}: ${i.message}`);
  }
  console.log(`\nПрогонов: ${dirs.length}; ошибок: ${total.error}; предупреждений: ${total.warning}`);
  for (const [code, n] of Object.entries(byCode).sort()) console.log(`  ${code}: ${n}`);
  return total.error ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
