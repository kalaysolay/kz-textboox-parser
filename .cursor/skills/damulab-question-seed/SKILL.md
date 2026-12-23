---
name: damulab-question-seed
description: >-
  Defines the final export format for a bilingual (RU/KK) Damulab question pack —
  05-questions.final.json with SCQ/MCQ/FILL_IN questions, full answer keys and no database ids.
  Use when writing or fixing the final seed JSON, checking that a pack matches the Damulab import
  contract, оформить финальный JSON пачки, проверить формат seed-вопросов, or preparing import
  JSON for Damulab. For running the whole generation pipeline use damulab-question-pipeline.
---

# Damulab: финальный формат пачки вопросов

Этот скилл — **контракт экспорта** для работы вне пайплайна: оформить или проверить готовый
JSON, чтобы его принял импорт Damulab. Роли пайплайна его не читают.

Сам прогон (brief → аналитик → матрица → генератор → ревьюер) описан в
[damulab-question-pipeline](../damulab-question-pipeline/SKILL.md).
Загрузка в БД — в [damulab-question-loader](../damulab-question-loader/SKILL.md).

- Куда пишем: `content/runs/{прогон}/05-questions.final.json`. В прогоне пайплайна файл не
  набирают руками — его собирает `content/tools/assemble-final.js` из `03` + `04`.
- Поля, `meta`, `matchMode`: [contracts/question.md](../damulab-question-pipeline/contracts/question.md)
- Общие правила: [contracts.md](../damulab-question-pipeline/contracts.md)
- Текст промпта для разовой генерации вне пайплайна:
  [content/prompts/question-seed-generation.md](../../../content/prompts/question-seed-generation.md)

Не писать сразу в БД. Id (`subjectId`, `topicIds`, `gradeIds`, `atomicSkillId`) в файле быть
**не должно** — их подставляет человек (или внешний скрипт вне приложения) при импорте.

## Что обязан обеспечить файл

Жёсткие требования импорта (`QuestionBankService`) — без них строка упадёт:

- `bodyRu`, `bodyKk`, `source` — непустые;
- `difficulty` в диапазоне 1..5;
- у каждого варианта заполнены **и** `textRu`, **и** `textKk`; минимум 2 варианта;
- SCQ — ровно один `correct`, MCQ — минимум один;
- FILL_IN — у каждого ключа есть `placeholder`, `answer`, `matchMode`;
  при `NUMERIC_TOLERANCE` обязателен неотрицательный `tolerance`.

Сервер не проверяет остальное (паритет плейсхолдеров и языков, `matchMode` для чисел,
`mixed_script`, дубли) — это делают правила из question.md и обязательный
`node content/tools/validate-questions.js content/runs/<прогон>` (0 ошибок).

`MATCHING` в системе поддержан, но в пайплайне **не используется**: для предметного среза по
учебнику он даёт слабую проверку понимания и усложняет ревью. MCQ «все верны» — почти всегда
ошибка.

## Чего не делать

- Не класть пути/base64 картинок в `05` (`illustration` остаётся `null`, маркеры `{{IMG:...}}`
  запрещены).
- Не копировать длинные абзацы учебника дословно — переформулировать в задание.
- Не подсказывать ответ в тексте задания.
- Не импортировать в БД и не коммитить, пока пользователь не попросит.
