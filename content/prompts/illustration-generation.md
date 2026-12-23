# Промпт: иллюстратор вопросов Damulab

Роль: [damulab-question-illustrator](../../.cursor/skills/damulab-question-illustrator/SKILL.md).
Контракт: [06-illustrations.md](../../.cursor/skills/damulab-question-pipeline/contracts/06-illustrations.md).

Шаблон ручного запуска. Правила отбора, стиля и anti-leak — только в скилле роли (здесь не
дублируются); внутри пайплайна этот файл не читается.

## USER

```text
Собери иллюстрации для прогона.

Папка прогона: {{RUN_DIR}}
illustrationPolicy: {{ILLUSTRATION_POLICY}}
Нужен PNG-растр: {{NEED_PNG: yes|no}}

Прочитай и выполняй скилл .cursor/skills/damulab-question-illustrator/SKILL.md.

Входы:
- {{RUN_DIR}}/02-matrix.json
- {{RUN_DIR}}/04-review.json
- {{RUN_DIR}}/05-questions.final.json

Для каждого подходящего localId:
1. выбери sceneKind и заполни scene;
2. проверь answerLeak;
3. запиши SVG через render-illustration-svg.js
   (добавь --png, если NEED_PNG=yes);
4. добавь item в 06-illustrations.json.

В конце — logs/illustrator.md: сколько слотов, какие kind, что заблокировано и почему.
```
