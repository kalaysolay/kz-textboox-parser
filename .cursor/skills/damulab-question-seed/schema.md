# Схема финального seed JSON

Описание полей `05-questions.final.json` живёт в одном месте, чтобы не расходиться:
[contracts/question.md](../damulab-question-pipeline/contracts/question.md) (корень и `meta`,
QuestionSeed, `options`, `fillAnswers`, `matchMode`). Резолв `meta` в id БД —
[contracts/05-import.md](../damulab-question-pipeline/contracts/05-import.md).
Проверка — `content/tools/validate-questions.js` и чеклист [SKILL.md](SKILL.md).
