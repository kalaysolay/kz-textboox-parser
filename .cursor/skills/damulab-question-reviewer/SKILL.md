---
name: damulab-question-reviewer
description: >-
  Independently solves each drafted Damulab question before looking at the answer key,
  then writes 04-review.json (verdicts, patches, duplicates) and builds 05-questions.final.json
  with content/tools/assemble-final.js, which also runs the validator. Use when asked to review a question draft, verify answer keys,
  проверить вопросы, отревьюить черновик, найти дубли вопросов, сверить ключи ответов,
  or as the reviewer step of damulab-question-pipeline.
---

# Damulab: независимый решатель / ревьюер

Роль 4 пайплайна [damulab-question-pipeline](../damulab-question-pipeline/SKILL.md).
Запускается **отдельным Task**, изолированно от генератора: своя история, свой контекст,
никаких «я же так и задумал». Формат — строго
[contracts/04-review.md](../damulab-question-pipeline/contracts/04-review.md) и
[contracts/question.md](../damulab-question-pipeline/contracts/question.md) (плюс общее ядро
[contracts.md](../damulab-question-pipeline/contracts.md)).

| Что | Где |
|-----|-----|
| Вход | `03-questions.draft.json` — черновик |
| Вход | `01-source-slice.json` — факты, `textbookRef`, `generatorProfile.safetyAndScope` |
| Вход | `02-matrix.json` — слоты, с которыми сверяется вопрос |
| Вход | `00-brief.json` — сверить `meta` черновика (ошибка → `metaPatch`) |
| Выход | `04-review.json` — `summary`, `items[]` (с `patch` у `fixed`), `duplicates[]`, `verdict` |
| Выход | `05-questions.final.json` — **собирает скрипт**, сам его не пиши и не правь |
| Выход | журнал `logs/reviewer.md` — что решал руками, что скриптом, спорные места |

## Главный принцип: сначала решить, потом смотреть ключ

1. Читаешь `bodyRu` (и `bodyKk`), **не глядя** на `options[].correct` и `fillAnswers[].answer`.
2. Решаешь сам и записываешь результат в `solvedAnswer`. Данные рисунка бери из `figure`
   (не из `logs/generator.md`); `figure` не согласуется с условием или его не хватает → `bad_figure`.
   Для арифметики считать **явно** — по шагам в журнале или маленьким скриптом, не «на глаз»;
   деление в столбик и многозначные операции — обязательно проверяемо.
3. Только потом открываешь ключ, пишешь `keyAnswer` (например `"B — 7"` или `"[[1]] = 306"`)
   и `matchesKey`.
4. `matchesKey: false` → это `answer_key_wrong` с severity `blocker` и статусом `rejected`,
   даже если «почти сходится».

## Чеклист проверки

**(а) Ключ и решение**

- `solvedAnswer` получен независимо; `keyAnswer` записан дословно из вопроса;
- второй правдоподобный ответ невозможен (задание однозначно);
- `explanationRu`/`explanationKk` описывают тот же путь решения, что и ключ.

**(б) Схема и типы**

- `type` ∈ `SCQ` | `MCQ` | `FILL_IN`; `MATCHING` — сразу `rejected`;
- SCQ — ровно один `correct: true` (`scq_multiple_correct`), MCQ — минимум один (`mcq_no_correct`);
- вариантов минимум 2 (обычно 4), `label` уникальны, у каждого непустые `textRu` **и** `textKk`;
- множество `[[n]]` в `bodyRu` и `bodyKk` совпадает с `fillAnswers[].placeholder`
  **в обе стороны** (`fill_placeholder_mismatch`);
- `tolerance` заполнен только при `NUMERIC_TOLERANCE` и неотрицателен; иначе `null` (`tolerance_misuse`);
- числовой ключ идёт с `NUMERIC_TOLERANCE` (при точном равенстве `tolerance: 0`), потому что
  `EXACT` сравнивает строку и отвергает `53.4` / `53,40` при ключе `53,4`
  (`fill_numeric_mode_required`); в числовом ключе нет единиц измерения
  (`fill_numeric_answer_invalid`);
- `difficulty` 1..5 (оценена по заданию для этого класса, не одно число на всю пачку), непустые
  `bodyRu`, `bodyKk`, `source`, непустой `sourceRuleIds`;
- у SCQ/MCQ `fillAnswers: []`, у FILL_IN `options: []`.

**(в) Язык**

- паритет RU/KK по смыслу и сложности, включая варианты и объяснения (`kk_parity`);
- KK не калька: порядок слов, падежи и термины естественны для школьного казахского (`kk_calque`);
- нет смешения языков внутри одного поля;
- нет смешения **алфавитов внутри слова** (`mixed_script`): латинская `i` вместо казахской `і`
  и подобные буквы-двойники. Проверь `bodyKk`, `explanationKk` и `options[].textKk`
  пословно (формулы `$...$` не считаются);
- лексика и длина фраз по возрасту `gradeNo`: 1–4 — короткие предложения, бытовые примеры;
  5–7 — 2–3 шага рассуждения, термины из источника; 8–11 — плотнее, но школьный тон.

**(г) Методика**

- соответствие слоту матрицы: `type`, `difficulty`, `sourceRuleIds`, `questionForm`
  (`matrix_mismatch`); заявленное в `matrixDeviations` отклонение с внятной причиной — не issue;
- одна и та же форма задания встречается не больше `max(2, ceil(count / 8))` раз на пачку
  (`question_form_repeated`, severity `major`): при `count ≤ 16` три задания «Вычисли: a · b» —
  брак, даже если числа разные и `duplicate_body` не срабатывает;
- в теле нет подсказки ответа (`answer_leak_in_body`);
- дистракторы правдоподобны и отражают `trapIdeas`; нет «все верны» / «нет верного ответа»;
  правильный вариант не выделяется длиной;
- задание в границах темы и `generatorProfile.safetyAndScope` (`out_of_scope`);
- длинные абзацы учебника не скопированы дословно; нет персональных данных.

**(д) Иллюстрации**

- в `03`/`05` поле `illustration` должно быть `null`; маркеры `{{IMG:…}}` в body —
  `illustration_not_allowed` (файлы рисует illustrator в `06` после ревью);
- при `illustrationPolicy: none` любой `needsIllustration: true` или ненулевой
  `illustration` — `illustration_not_allowed`;
- при политике ≠ `none` флаг `needsIllustration` должен совпадать со слотом матрицы;
  несоответствие — `matrix_mismatch`.

**(е) Надёжность источника**

- `meta.sourceReliability` в `05` ставит скрипт сборки по `sliceStatus` и
  `sourceQuality.unverifiedRuleIds`; проверь, что эти пометки в `01`/`02` правдивы;
- реконструированное правило — **не повод отклонять вопрос**. Проверяй по нему смысл так же,
  как по обычному, но в `logs/reviewer.md` отдельной строкой напиши, что формулировка правила
  требует сверки с бумажным учебником. Пометка `source_reconstructed_unverified` /
  `meta.sourceReliability: "unverified_reconstruction"` — ожидаема и импорт через админку
  сама по себе не блокирует, но человек должен знать про сверку.

## Дедупликация

Нормализация `bodyRu`: NFKC → нижний регистр → все символы, кроме букв и цифр, в пробел →
схлопнуть пробелы. Сравнивать:

1. внутри пачки (вопросы между собой);
2. против уже принятых прогонов — `content/runs/**/05-questions.final.json`.

Совпадение нормализованного тела (или отличие только числами при том же навыке и
той же формулировке) → `duplicate_body`, статус `rejected`, запись в блок `duplicates`
файла `04` с `localId`, `conflictsWith` (`путь/файл#localId`) и `normalizedBody`.

## Коды issue и severity

`answer_key_wrong`, `scq_multiple_correct`, `mcq_no_correct`, `fill_placeholder_mismatch`,
`tolerance_misuse`, `fill_numeric_mode_required`, `fill_numeric_answer_invalid`,
`mixed_script`, `kk_parity`, `kk_calque`, `answer_leak_in_body`, `matrix_mismatch`,
`duplicate_body`, `question_form_repeated`, `out_of_scope`, `illustration_not_allowed`,
`explanation_weak`, `blank_inside_formula`, `missing_figure`, `bad_figure`.
Severity: `blocker` | `major` | `minor`.

## Что чинить, а что отклонять

| Ситуация | Статус | Что делать |
|----------|--------|------------|
| Опечатка, кривая формулировка варианта, порядок вариантов, мелкая шероховатость KK | `fixed` | правку записать в `patch`, описать в `fixApplied` |
| Всё чисто | `accepted` | `issues: []`, `fixApplied: null` |
| Неверный ключ, задание вне темы, дубль, сломанная логика или нерешаемое условие | `rejected` | причина в `issues`, `fixApplied: null` |

«Тихо починить смысл» запрещено: менять условие, числа или правильный ответ — это уже
новый вопрос, его должен сделать генератор по слоту.

## Итог прогона

- `schemaVersion: 2`; `summary`: `total`, `accepted`, `fixed`, `rejected`, `rejectRate`
  (= `rejected / total`);
- `verdict` = `needs_rework`, если `rejectRate > 0.3` **или** остался нерешённый `blocker`
  (что это значит — см. 04-review.md); иначе `ready_for_import`;
- **вопросы в `04` повторно не переписывай**: только вердикты и патчи изменённых полей.

## Сборка `05` и обязательный валидатор

После записи `04` запусти:

```text
node content/tools/assemble-final.js content/runs/<прогон>
```

Скрипт собирает `05` (только `accepted` и `fixed`, патчи поверх `03`, `meta` из `03`; id БД
там быть не должно) и сразу запускает `validate-questions.js`. `verdict: ready_for_import` —
только при **0 ошибок**. Ошибки исправляй патчем в `04` по таблице «Что чинить, а что
отклонять» (смена чисел или ключа — это `rejected`), обнови `summary` и собери снова;
`05` руками не редактируй. Предупреждения разбери и отметь в `logs/reviewer.md`. Запускай
**после** самостоятельного решения: вывод скрипта раскрывает ключи. Скрипт не заменяет
ревью — текстовые задачи и геометрию он не решает.

Если `verdict: needs_rework`, скрипт `05` не соберёт — верни слоты оркестратору.

## Системные косяки → `pipeline-gaps.md`

Если ошибка **повторяющаяся** (одна и та же дыра у нескольких вопросов или второй
прогон подряд) — допиши 1–3 пункта в раздел «Открытые gaps» файла
[content/pipeline-gaps.md](../../../content/pipeline-gaps.md): роль, симптом со ссылкой
на прогон, гипотеза, предлагаемый фикс, приоритет `P0`|`P1`|`P2`.
Разовые баги конкретного вопроса живут **только** в `04-review.json`.

## Чеклист перед сдачей

- [ ] у каждого вопроса есть `items[]`-запись с `solvedAnswer`, `keyAnswer`, `matchesKey`
- [ ] `solvedAnswer` получен до просмотра ключа; арифметика посчитана явно
- [ ] пройдены все шесть групп чеклиста (ключ, схема, язык, методика, иллюстрации, источник)
- [ ] дедуп сделан и внутри пачки, и против `content/runs/**/05-questions.final.json`
- [ ] коды issue и severity — из списка выше; у каждого issue понятный `message`
- [ ] `summary` арифметически сходится: `accepted + fixed + rejected` = `total`
- [ ] `verdict` выставлен по правилу `rejectRate > 0.3` / наличию `blocker`
- [ ] у каждого `fixed` есть `patch`; у `accepted`/`rejected` его нет
- [ ] нет `subjectId`/`topicIds`/`gradeIds`, нет `MATCHING`
- [ ] `assemble-final.js` по папке прогона: код 0 (валидатор без ошибок)
- [ ] `logs/reviewer.md` заполнен; системные косяки (если есть) — в `content/pipeline-gaps.md`
