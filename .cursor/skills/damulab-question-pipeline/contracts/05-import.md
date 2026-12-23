# Контракт: загрузка пачки в банк

Общие правила — [ядро](../contracts.md).

Как это читается загрузчиком:

| Поле `meta`          | Резолв в БД                                                        |
| -------------------- | ------------------------------------------------------------------ |
| `subjectTitleRu`     | `Subject` по нормализованному `titleRu`                            |
| `gradeNo`            | `Grade` по номеру класса                                           |
| `topicCode`          | `Topic.code` (сравнение по slug-нормализации: `1.2` ≡ `1-2`)       |
| `topicTitleRu`       | запасной резолв темы внутри найденных subject + grade              |
| `atomicSkillTitleRu` | `AtomicSkill` внутри найденной темы, если задан                    |
| `textbookRef`        | подставляется в `source` вопроса, если у вопроса он пуст           |


---

## Импорт вопросов в банк (вне пайплайна генерации)

`05-questions.final.json` **не** содержит id БД. Резолв `subjectTitleRu` / `gradeNo` /
`topicCode` → id и вызов импорта — через админку (`/admin/questions/import` или
`POST /api/admin/question-imports`), см. [damulab-question-loader](../../damulab-question-loader/SKILL.md).
Поля `05` — [question](question.md). Это импорт **текста** вопросов. Картинки из `06` сюда не входят.

Опциональная заготовка под текущую машину (не коммитить). Не путать с артефактом пайплайна
`06-illustrations.json` в корне прогона:

### .local/06-import-payload.json

Ровно то, что принимает `QuestionImportRequest` / админ-импорт, уже с id **этой** БД.
Готовится вручную (или внешним скриптом вне Spring), не Gradle-задачей приложения.

```json
{
  "questions": [
    {
      "subjectId": 3,
      "topicIds": [42],
      "gradeIds": [5],
      "atomicSkillId": null,
      "type": "SCQ",
      "difficulty": 2,
      "bodyRu": "...",
      "bodyKk": "...",
      "source": "Алдамуратова, 5 кл, ч.1, стр. 9-13",
      "explanationRu": "...",
      "explanationKk": "...",
      "status": "NEEDS_REVIEW",
      "options": [ { "label": "A", "textRu": "6", "textKk": "6", "correct": false } ],
      "matchingPairs": [],
      "fillAnswers": []
    }
  ]
}
```

| Поле `meta` в `05`   | Что подставить при сборке payload                                  |
| -------------------- | ------------------------------------------------------------------ |
| `subjectTitleRu`     | `subjectId` предмета с таким `titleRu`                             |
| `gradeNo`            | `gradeIds` класса с таким номером                                  |
| `topicCode` / title  | `topicIds` темы внутри предмета и класса                           |
| `atomicSkillTitleRu` | `atomicSkillId`, если навык есть                                   |
| `textbookRef`        | в `source` вопроса, если у вопроса он пуст                         |

Тема не найдена или неоднозначна — **стоп по этой теме**. Темы автоматически не
создаются: недостающие заводятся руками или через `POST /api/admin/topics/import`.
