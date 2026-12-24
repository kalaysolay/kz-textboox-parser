---
name: damulab-question-loader
description: >-
  Guides importing finished Damulab question packs (05-questions.final.json) into the question
  bank via the existing admin UI/API — not via Gradle or Spring seed tasks. Use when the user
  asks to import or load generated questions, залить вопросы в базу, импортировать пачку,
  or asks how to map subject/topic/grade titles to database ids before admin import.
---

# Damulab: загрузка пачек вопросов (без Java seed)

Отдельный шаг, **не часть генерации**. Часто в другой день и на другой машине:
можно нагенерировать темы на одном ноуте, а залить через админку на другом.

Платформа Damulab **не** валидирует и **не** импортирует seed-пачки из `content/runs/`
этого репозитория через Gradle/Spring. Пакета `kz.damulab.seed`, задач `validateSeed` / `seedImport` и профиля
`seed-import` в приложении нет. Прогоны лежат здесь (`content/runs/`); загрузка — внешний шаг в админке Damulab.

Контент в `05-questions.final.json` не знает про id БД — тема описана названием, кодом из
учебника и номером класса. Связывание с базой — ответственность **человека в админке**
(или будущего внешнего скрипта **вне** основного приложения). Новый Java-код в Damulab
для этого не пишем.

Резолв полей `meta` и payload импорта:
[contracts/05-import.md](../damulab-question-pipeline/contracts/05-import.md); поля вопроса —
[contracts/question.md](../damulab-question-pipeline/contracts/question.md).

## Как загрузить пачку

1. Убедись, что в `04-review.json` стоит `verdict: ready_for_import`, а
   `05-questions.final.json` собран (`content/tools/assemble-final.js`; у старых прогонов с
   `04` `schemaVersion: 1` он уже лежит в папке — не пересобирай).
2. **Обязательно** перед импортом: `node content/tools/validate-questions.js content/runs/<прогон>`
   должен дать 0 ошибок. Пачки из [_import-index.json](../../../content/runs/_import-index.json)
   (`superseded`) не импортируй.
3. В админке найди `subjectId`, `gradeId` и `topicId` для `meta.subjectTitleRu` /
   `meta.gradeNo` / `meta.topicCode` (или `topicTitleRu`). Тему **не создавай** из пачки —
   если темы нет, сначала оглавление (`POST /api/admin/topics/import` или ручное заведение).
4. Вопросы с `needsIllustration: true` (валидатор: `needs_manual_image`) или со ссылкой на рисунок в
   условии **не включай** в payload, пока пользователь не подтвердит, что прикрепит картинку вручную
   (`illustrations/` этого прогона). Назови пропущенные и итог «N из M».
5. Собери payload `QuestionImportRequest`: у каждой строки — `subjectId`, `topicIds`,
   `gradeIds` плюс поля вопроса из `05` (`type`, `difficulty`, `bodyRu`/`bodyKk`, `source`,
   `options` / `fillAnswers`, …). Статус строк обычно `NEEDS_REVIEW`.
6. Импорт через существующий UI или API:
   - страница `/admin/questions/import` (вставить JSON payload);
   - либо `POST /api/admin/question-imports` (роль ADMIN, с CSRF как у остальной админки);
   - Excel: `/admin/questions/import/excel` или `POST /api/admin/question-imports/excel`.
7. Проверь в банке, что вопросы пришли в `needs_review` и выглядят корректно.

Опционально сохрани машинозависимый payload в
`content/runs/<прогон>/.local/06-import-payload.json` (папка в `.gitignore`) — это удобная
заготовка для админки, не артефакт пайплайна и не результат Spring-задачи.

## Что остаётся без DB id

`05-questions.final.json` коммитится как есть: только названия и коды в `meta`.
Резолв id — на стороне человека/админки при импорте. Валидатор контракта — скрипт
`content/tools/validate-questions.js` этого репо; он и авто-резолв id **не** живут в Spring.

## Картинки (`06`)

Этот скилл грузит **только текст** из `05`. Файлы из `06-illustrations.json` /
`illustrations/` на сайт не заливает — для этого будет отдельный asset-import агент
(контракт уже в [contracts/06-illustrations.md](../damulab-question-pipeline/contracts/06-illustrations.md)). Пока ручки
ассетов в банке нет, прогон с картинками остаётся локально в статусе
`ready_for_asset_import`.

## Границы роли

- Не править содержание вопросов при загрузке. Проблема в контенте — вернуть ревьюеру.
- Не создавать темы и предметы «по пути». Не найдено — стоп по этой теме.
- Не добавлять Java/Gradle seed в Damulab.
- Не импортировать SVG/PNG из `illustrations/` через этот скилл.
- Статус загрузки не идёт в `content/runs/_coverage.md` — он у каждой машины свой.

Если всплыл системный косяк — 1–3 пункта в
[content/pipeline-gaps.md](../../../content/pipeline-gaps.md).
