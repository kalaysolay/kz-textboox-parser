# Контракты артефактов прогона: общее ядро

Единый источник истины для всех ролей пайплайна и для подготовки импорта через
админку. Java-слоя seed (`kz.damulab.seed`, Gradle `validateSeed` / `seedImport`) в
приложении Damulab **нет**. Контракт разложен по файлам: это ядро читают все, остальное —
только те роли, кому нужно. Если меняешь поле — правь соответствующий файл и скиллы ролей.

| Файл | Что в нём | Кто читает |
| ---- | --------- | ---------- |
| [00-brief](contracts/00-brief.md) | заказ на прогон, `illustrationPolicy` | orchestrator |
| [01-source-slice](contracts/01-source-slice.md) | срез учебника, маркировка правил, `sliceStatus` | analyst |
| [02-matrix](contracts/02-matrix.md) | план слотов | matrix |
| [question](contracts/question.md) | `03`, `meta`, QuestionSeed, `matchMode`, поля `05` | generator, reviewer, seed |
| [04-review](contracts/04-review.md) | вердикты, патчи, сборка `05` | reviewer |
| [05-import](contracts/05-import.md) | загрузка `05` в банк | loader |
| [06-illustrations](contracts/06-illustrations.md) | манифест картинок, asset-import | illustrator |

## Предмет

| Префикс прогона | Предмет | Файл правил |
| --------------- | ------- | ----------- |
| `math` | математика | [subjects/math.md](subjects/math.md) |
| `kzhist` | история Казахстана | [subjects/history.md](subjects/history.md) |
| `worldhist` | всемирная история | [subjects/history.md](subjects/history.md) |
| `ruslit` | русская литература | [subjects/literature.md](subjects/literature.md) |
| `kazlang` | казахский язык | нет |
| `saka` | алтын сака | как по предмету задания |

Роль читает только файл своего предмета (префикс — начало `runId`); нет файла — общие правила.
Новый предмет: добавь строку сюда и, если нужно, файл.

Проверку контракта делает ревьюер по чеклисту плюс обязательный скрипт
`content/tools/validate-questions.js` (**вне** Spring): перед `ready_for_import` ошибок 0.

`schemaVersion` = `1` у всех артефактов, кроме `04-review.json` — у него `2` (патчи).

Общие запреты: типы вопросов v1 — только **SCQ, MCQ, FILL_IN** (`MATCHING` не используется,
ревьюер отклоняет такой слот); **никаких id БД** (`subjectId`, `topicIds`, `gradeIds`,
`atomicSkillId`, `gradeId`, `topicId`) в артефактах `00`–`06`.

## Папка прогона

```text
content/runs/{префикс}-{grade}-{topicSlug}-{YYYYMMDD-HHMM}/
  00-brief.json               заказ на прогон
  01-source-slice.json        срез учебника (analyst)
  02-matrix.json              матрица слотов (matrix)
  03-questions.draft.json     черновик (generator)
  03b-blind.json              слепая проверка (blind.js check) — коммитим
  04-review.json              разбор ревьюера: вердикты и патчи
  05-questions.final.json     принятый контент БЕЗ id БД (собирает assemble-final.js) — коммитим
  .local/                     опционально, машинозависимое, в .gitignore
    06-import-payload.json    заготовка QuestionImportRequest с id текущей БД (вручную)
  logs/
    analyst.md matrix.md generator.md reviewer.md orchestrator.md
```

Имя прогона — латиница kebab-case: `math-5-koordinatnyy-luch-20260804-1015`.
