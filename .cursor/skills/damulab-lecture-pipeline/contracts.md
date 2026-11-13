# Контракты лекционного пайплайна v2

Канонический документ описан в [Формат урока.md](../../../lessons/Формат%20урока.md).
Это единственный действующий формат новых уроков. Старые прогоны v1 Markdown
остаются читаемыми исходными артефактами; автоматически не объявляй их v2.

Каталог: `lessons/<N> класс/<предмет>/<человекочитаемая тема>/`.

- `00-Заказ.json`: schemaVersion 2, id, topicRu/Kk, gradeNo, subjectRu/Kk,
  parsedTextbookPath, pdfTextbookPath, languageMode BOTH, targetLength,
  mediaPolicy, enrichmentPolicy, createdAt.
- `01-Источник учебника.json`: библиография, SHA-256 PDF, проверенная карта страниц,
  keyIdeas с ID/страницами/свидетельствами, примеры, термины, gaps и sourceStatus.
  Визуальная сверка PNG и качество OCR описываются раздельно.
- `Дополнительные источники.json`: реально прочитанные веб-источники с краткими
  свидетельствами; не включай непроверенные URL и выдуманные цитаты.
- `02-План.json`: цели и термины RU/KK, разделы и типы блоков, опорные idea IDs и
  source IDs, авторские примеры и задания, ограничения и целевой объём.
- `<название>.lesson.json`: schemaVersion 2 из общего формата.
- `04-Ревью.json`: reviewer, reviewedAt, lessonSha256, verdict
  ready_for_preview|needs_rework, items с blockId, status accepted|fixed|rejected,
  issues с severity blocker|major|minor, summary и limitations.
- `Проверка.json`: фактический результат программного валидатора, хеш урока и время.
- `Журнал.jsonl`: одна запись JSON на действие с timestamp, role, action,
  артефактом/результатом; без секретов. `logs/` — короткие записки ролей.

Фактический blocker требует needs_rework. Исправление смысла делает автор,
после чего проверяется новый хеш. Нельзя пометить ready прежний текст с blocker.
Обновление в редакторе увеличивает revision, устанавливает draft и делает старый
хеш ревью неактуальным. Не храни RU/KK чередующимися абзацами в одном поле.
