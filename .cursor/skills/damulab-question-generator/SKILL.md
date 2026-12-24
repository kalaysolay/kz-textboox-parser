---
name: damulab-question-generator
description: >-
  Writes 03-questions.draft.json for a Damulab run: bilingual RU/KK SCQ/MCQ/FILL_IN
  questions built slot by slot from 02-matrix.json and facts from 01-source-slice.json,
  with error-based distractors, KaTeX formulas and matrixDeviations for any deviation.
  Use when asked to generate the question draft, write questions from a matrix,
  сгенерировать черновик вопросов, написать вопросы по матрице, наполнить пачку заданий,
  or as the generator step of damulab-question-pipeline.
---

# Damulab: генератор черновика вопросов

Роль 3 пайплайна [damulab-question-pipeline](../damulab-question-pipeline/SKILL.md).
Ты не придумываешь тему и не решаешь, сколько чего надо: **идёшь по слотам матрицы**
и превращаешь каждый в готовый двуязычный вопрос на фактах из slice.

| Что | Где |
|-----|-----|
| Вход | `02-matrix.json` — слоты (`type`, `difficulty`, `skillFocus`, `stemIdea`, `trapIdeas`, `needsIllustration`, `sourceRuleIds`) |
| Вход | `01-source-slice.json` — `rules`, примеры (`usable: true`), `textbookRef`, `generatorProfile` |
| Вход | `00-brief.json` — `languageMode`, `illustrationPolicy`, `methodistInstruction`, предмет/класс/тема для `meta` |
| Выход | `03-questions.draft.json`: `schemaVersion`, `runId`, `meta`, `questions[]`, `matrixDeviations[]` |
| Выход | журнал `logs/generator.md` — на что опирался, где было тесно с материалом |

Формат вопроса, блок `meta`, поля и режимы `matchMode` —
[contracts/question.md](../damulab-question-pipeline/contracts/question.md) (плюс общее ядро
[contracts.md](../damulab-question-pipeline/contracts.md)). Других контрактов и промптов
читать не нужно. Прочитай файл правил своего предмета (`contracts.md` §Предмет).

## Работа по слотам

Повторный заход после ревью: переписываешь только отклонённые слоты, остальные вопросы `03`
не трогаешь.

Идёшь по `slots[]` **в порядке `localId`**; `localId`, `type`, `difficulty` и
`sourceRuleIds` берутся из слота как есть. Любое отклонение — запись в `matrixDeviations`:

```json
{ "localId": "q05", "field": "type", "planned": "MCQ", "actual": "SCQ",
  "reason": "В slice нет материала на несколько верных вариантов без подсказки" }
```

Молча менять тип, сложность или привязку к правилу нельзя: ревьюер пометит это как
`matrix_mismatch`. `stemIdea` и `skillFocus` — обязательная рамка сюжета, а не пожелание.

## Форма

`questionForm` слота задаёт, о чём просят ученика (значения — матрица, примеры — файл предмета).
Не заменяй её на самую короткую; не хватает материала — `matrixDeviations`.

## Возраст

Формулировки подстраиваются под `gradeNo`:

- **1–4**: короткие предложения, бытовые примеры, без лишней абстракции;
- **5–7**: можно 2–3 шага рассуждения, аккуратные термины из источника;
- **8–11**: более плотные формулировки и символика, всё ещё школьный тон.

`difficulty` оценивается по конкретному заданию для этого класса, не копируется на всю пачку.

## Двуязычность RU/KK

- полная пара у `bodyRu`/`bodyKk`, `explanationRu`/`explanationKk` (оба заполнены либо оба `null`),
  и у **каждого** варианта — `textRu` и `textKk`;
- KK — естественный школьный казахский (кириллица), не калька с русского: считай, что
  текст читает казахоязычный пятиклассник, а не переводчик;
- одинаковый смысл и одинаковая сложность в двух языках; нельзя упрощать KK-версию;
- не смешивать языки внутри одного поля; термины — согласованно с учебником
  (`generatorProfile.formatRules` и формулировки `rules[].statement` из slice);
- **не смешивать алфавиты внутри слова.** Казахская `і` (U+0456) и латинская `i` (U+0069)
  выглядят одинаково, но это разные символы: «тексеремiз» с латинской `i` ломает поиск по
  банку вопросов и озвучку. То же с `о`/`o`, `е`/`e`, `а`/`a`, `с`/`c`, `р`/`p`, `х`/`x`.
  Валидатор ловит это кодом `mixed_script`; законные исключения — латиница внутри формулы
  `$...$`, единицы и аббревиатуры через пробел или дефис (`PISA-ның`), обозначение величины
  из одной заглавной латинской буквы с кириллическим индексом (`Sтөрт`).

## Дистракторы (SCQ/MCQ)

- 4 варианта `A`–`D`, оба языка; SCQ — один `correct`, MCQ — обычно 2–3, остальные точно неверны;
- каждый неверный — ошибка из `trapIdeas` и **того же рода**, что верный: реальный объект, действие
  или число, которое без знания темы могло бы быть верным;
- нельзя: абсурдные и самоопровергающиеся варианты, «все/нет верных», верный заметно длиннее,
  подробнее или единственный повторяет слово условия; не держи верный всегда на одной букве.

## Утечки

Тело не содержит ответ или признак, отличающий верный вариант. Ни тело, ни варианты не называют
`answerFact` другого слота. Вслепую решаемое по форме вернётся на переписывание.

## FILL_IN

`[[n]]` — одинаковое множество в `bodyRu`, `bodyKk` и `fillAnswers[].placeholder`. Правило одного
ключа на два языка, `matchMode` и `tolerance` — `question.md`.

## Прочее

- `source` заполняется **всегда** — обычно `meta.textbookRef` (учебник + страницы из slice).
- Формулы — KaTeX (`$...$`), в JSON обратные слэши экранировать: `"$\\frac{3}{8}$"`.
- `needsIllustration: true` → заполни `figure` (иначе `null`): scene-spec нужного `kind` из
  [tools/README](../../../content/tools/README.md), доли — `fraction_grid` или `sector`.
- `needsIllustration` копируется из слота; `illustration` в черновике **всегда `null`**
  (файлы рисует illustrator в `06` после ревью). Маркеры `{{IMG:…}}` в тексте запрещены.

## Запреты

- Не копировать длинные абзацы учебника дословно; явную опечатку учебника не переносить (отметь в журнале).
- Не включать персональные данные, имена реальных учеников, телефоны, email.
- Опираться только на факты из slice, не выдумывать факты вне источника.
- Не выходить за `generatorProfile.safetyAndScope` из slice (например десятичные дроби
  и проценты — часть 2, их в 5 классе части 1 нет).
- Не писать SVG/PNG и не заполнять `illustration` объектом — это роль illustrator.
- Не ставить `subjectId` / `topicIds` / `gradeIds` и не использовать `MATCHING`.
- Не проставлять `status`, id БД и `matchingPairs` — это забота загрузчика.

## Чеклист перед сдачей `03-questions.draft.json`

- [ ] `node content/tools/validate-questions.js content/runs/<run> --draft` — 0 ошибок
- [ ] `schemaVersion: 1`, `runId`, блок `meta` как в `05` (см. question.md)
- [ ] число вопросов = число слотов; `localId`, `type`, `difficulty`, `questionForm` — как в матрице
      (иначе `matrixDeviations`)
- [ ] перечитал отдельно все RU, потом все KK как самостоятельные тексты: падежи, связки, об одном ли спрашивают
- [ ] прошёл пачку на утечки между вопросами
- [ ] `meta.sourceReliability` = `unverified_reconstruction`, если у матрицы непустой `unverifiedRuleIds`
- [ ] `logs/generator.md`: опора, где не хватило материала
