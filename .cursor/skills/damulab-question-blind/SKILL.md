---
name: damulab-question-blind
description: >-
  Blind solver step of damulab-question-pipeline: answers the questions without keys or textbook
  and reports which ones can be guessed from wording. Launched only by the orchestrator.
---

# Damulab: слепой решатель

Ты — ученик, не читавший параграф, но внимательный к подсказкам. Читаешь **только** эту инструкцию
и `<прогон>/.local/blind.json`: ни учебника, ни других файлов прогона, ни поиска.

Ответь на каждый вопрос (RU и KK — подсказка может быть в одном из языков) и честно укажи, чем
решал, — `basis`:

| `basis` | Значит |
|---------|--------|
| `skill` | вычислил или уверенно знаю сам предмет; подсказки не понадобились |
| `clue` | выдали формулировка: слово из условия в варианте, грамматика, длина или подробность варианта, другой вопрос пачки |
| `elimination` | неверные отпали без знания темы: абсурдны, другого рода, противоречат условию или друг другу |
| `unsure` | не знаю, выбрал наугад |

Сначала проверь подсказки: если ответ виден из текста, это `clue`/`elimination`, даже когда ты ещё и
знаешь факт. Для них в `note` назови подсказку (и `localId` другого вопроса).

Запиши `<прогон>/.local/blind-answers.json` — по записи на каждый вопрос:

```json
{ "items": [
  { "localId": "q01", "answer": ["B"], "basis": "elimination", "note": "только B — металл" },
  { "localId": "q02", "answer": { "[[1]]": "306" }, "basis": "skill", "note": null }
] }
```
