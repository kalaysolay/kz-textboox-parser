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

Прочитай файл правил своего предмета (`contracts.md` §Предмет) и проверяй по нему.

## Порядок: решить, потом смотреть ключ

1. `node content/tools/blind.js view <прогон> --draft` и решай по `.local/blind.json` (ключей в нём нет), не
   открывая `03`. Запиши `solvedAnswer`; данные рисунка — из `figure` (нет или не сходится →
   `bad_figure`).
2. Открой `03`, запиши `keyAnswer` и `matchesKey`. `false` → `answer_key_wrong`, `blocker`, `rejected`.

**Добор** («только новые»): `view <прогон> --new`; `items[]` допиши только для новых вопросов,
прежние не меняй; дубли и утечки новых сверь со всеми; обнови `summary`, `verdict`, `reviewedAt`.

## Проходы по пачке (каждый отдельно, не совмещая)

1. **Учебник.** Факт условия, верного варианта и объяснения найди на странице: сначала срез; нет
   дословно, цитата, имя, рамка или `RC_*` — открой PNG страницы (manifest в `<прогон>/pages`).
   Расхождение или нет факта → `textbook_mismatch`; опечатку учебника не переносить.
2. **Варианты.** Каждый неверный отдельно: (а) не подтверждается нигде на страницах темы; (б) знающий
   его не защитит, в том числе житейски; (в) не пересекается с другим вариантом и не входит в него;
   (г) не выдаёт себя (отрицание верного, нелепость); (д) относится к объекту, времени и эпизоду стема.
   Итог — `optionCheck: {"A": "с. 91: почему неверен", …}`. Провал (а)–(в) — `weak_distractor`,
   `blocker`: переписать патчем или `rejected`; (г), (д) — `major`.
3. **RU.** Перечитай все вопросы только по-русски: падежи и согласование, связки («хотя»,
   «поэтому»), однозначность (`ru_wording`).
4. **KK.** Отдельно только по-казахски: окончания и падежи (`kk_case_form`), естественность и верное
   слово, не калька (`kk_calque`, `kk_wording`), смешение алфавитов (`mixed_script`, особенно
   `i`/`і`). Потом сверь смысл и сложность с RU (`kk_parity`).
5. **Утечки.** Для каждого `answerFact` просмотри тела и варианты остальных вопросов, включая
   неверные: назван, перефразирован или угадывается → `cross_question_leak`; два вопроса об одном —
   тоже. Правь тот, где подсказка; не чинится патчем — `rejected`.

## Методика

- слот: `type`, `difficulty`, `sourceRuleIds`, `questionForm` (`matrix_mismatch`; объяснённое в
  `matrixDeviations` — не issue); лимит форм — матрица (`question_form_repeated`);
- сложность честная, `recall` ≤ 2 (`difficulty_mismatch`); мелочь вместо темы → `trivial_fact`;
- подсказка в условии (`answer_leak_in_body`); вариант другого рода, абсурдный или выделяется
  длиной/подробностью (`weak_distractor`, `major`: переписать);
- одно решение; объяснение показывает путь к ключу; в границах темы (`out_of_scope`); лексика по
  `gradeNo`; не копия абзацев; без персональных данных;
- `illustration: null`, нет `{{IMG:…}}`, `needsIllustration` как в слоте (`illustration_not_allowed`);
- схему, плейсхолдеры, `matchMode`/`tolerance` проверяет валидатор при сборке; FILL_IN проверь на
  правило одного ключа (`question.md`): ключ вставляется в оба предложения без изменения формы
  (`fill_case_form`);
- реконструированное правило — не повод отклонять; отметь в журнале, что нужна сверка.

## Находки слепой проверки

Если есть `03b-blind.json` с `correct` и `basis` `clue` — это `guessable` (`major`):
патчем убрать подсказку из условия или переписать неверные варианты (`fixed`) либо `rejected`.
Оставить `accepted` нельзя; после повторного `guessable` — только `rejected`.
`elimination` не блокирует: перепиши варианты, только если они и для ученика явно абсурдны. Затем пересобери `05`
и верни оркестратору: изменённые вопросы проверяются вслепую заново.

## Дедупликация

Нормализация `bodyRu`: NFKC → нижний регистр → все символы, кроме букв и цифр, в пробел →
схлопнуть пробелы. Сравнивать:

1. внутри пачки (вопросы между собой);
2. против уже принятых прогонов — `content/runs/**/05-questions.final.json`.

Совпадение нормализованного тела (или отличие только числами при том же навыке и
той же формулировке) → `duplicate_body`, статус `rejected`, запись в блок `duplicates`
файла `04` с `localId`, `conflictsWith` (`путь/файл#localId`) и `normalizedBody`.

## Коды issue и severity

Коды — из [04-review.md](../damulab-question-pipeline/contracts/04-review.md). Severity:
`blocker` | `major` | `minor`.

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
- `verdict` = `needs_rework`, если принятых меньше 70 % заказа (`brief.count`) **или** остался
  нерешённый `blocker` (см. 04-review.md); иначе `ready_for_import`. Замены добирает оркестратор;
- **вопросы в `04` повторно не переписывай**: только вердикты и патчи изменённых полей.

## Сборка `05` и обязательный валидатор

После записи `04` запусти:

```text
node content/tools/assemble-final.js content/runs/<прогон>
```

Скрипт собирает `05` (только `accepted` и `fixed`, патчи поверх `03`, `meta` из `03`; id БД
там быть не должно) и сразу запускает `validate-questions.js`. `verdict: ready_for_import` —
только при **0 ошибок**. Единственное ожидаемое до слепой проверки исключение — `blind_missing`
(её запускает оркестратор после тебя, ты `blind.js check` не запускаешь). Остальные ошибки исправляй патчем в `04` по таблице «Что чинить, а что
отклонять» (смена чисел или ключа — это `rejected`), обнови `summary` и собери снова;
`05` руками не редактируй. Предупреждения разбери и отметь в `logs/reviewer.md`. Запускай
**после** самостоятельного решения: вывод скрипта раскрывает ключи. Скрипт не заменяет
ревью — текстовые задачи и геометрию он не решает.

Если `verdict: needs_rework`, скрипт `05` не соберёт — оркестратор добирает замены.

## Системные косяки → `pipeline-gaps.md`

Если ошибка **повторяющаяся** (одна и та же дыра у нескольких вопросов или второй
прогон подряд) — допиши 1–3 пункта в раздел «Открытые gaps» файла
[content/pipeline-gaps.md](../../../content/pipeline-gaps.md): роль, симптом со ссылкой
на прогон, гипотеза, предлагаемый фикс, приоритет `P0`|`P1`|`P2`.
Разовые баги конкретного вопроса живут **только** в `04-review.json`.

## Чеклист перед сдачей

- [ ] по каждому вопросу `items[]` с `solvedAnswer` (получен без ключа), `keyAnswer`, `matchesKey`
- [ ] пройдены отдельно: учебник, RU, KK, утечки; методика
- [ ] дедуп внутри пачки и против `content/runs/**/05-questions.final.json`
- [ ] `summary` сходится; `optionCheck` у принятых; `verdict`; `patch` только у `fixed`
- [ ] `assemble-final.js`: нет ошибок, кроме `blind_missing`
- [ ] `logs/reviewer.md`; системные косяки — в `content/pipeline-gaps.md`
