# AGENTS.md — карта репозитория

Школьные учебники Казахстана и всё, что из них делается для Damulab. Документация — на русском.

## Четыре части

| Часть | Вход | Что читать | Куда пишется результат |
|---|---|---|---|
| Парсер учебников | `sources/<предмет>/<класс>/*.pdf` | [PARSER_GUIDE.md](PARSER_GUIDE.md), скилл `kz-textbook-parser`, `content/tools/` | `parsed_outputs/<предмет>/<класс>/`; кэш и прогресс — `ocr/` (локально). Реестр — [SOURCE_REGISTRY.md](SOURCE_REGISTRY.md) |
| Генерация вопросов | `parsed_outputs/` + страницы PDF | скилл `damulab-question-pipeline` | `content/runs/<прогон>/` (`00`…`06`, `illustrations/`); покрытие — `content/runs/_coverage.md` |
| Лекции | учебник из `parsed_outputs/` | быстрый пайплайн Мастерской: `lesson-studio/fast-pipeline.mjs`, [GENERATION.md](lesson-studio/GENERATION.md), `lesson-studio/prompts/` | `lessons/<класс> класс/<предмет>/<урок>/` |
| Мастерская (приложение) | `lessons/` | [lesson-studio/README.md](lesson-studio/README.md); запуск `start-workshop.bat` или `pnpm --dir lesson-studio start` → http://127.0.0.1:4317 | правки уроков там же; состояние — `.local/` |

## Проверки

```text
node content/tools/validate-questions.js <папка прогона>   # или --all
node content/tools/assemble-final.js <папка прогона>      # собрать 05 из 03 + 04 (руками 05 не править)
node content/tools/validate-textbook.js --parsed <json>
node lesson-studio/check-lessons.mjs
node scripts/check-skill-mirror.mjs
pnpm --dir content/tools test
pnpm --dir lesson-studio test
```

## Скиллы: где источник истины

- Канон — `.cursor/skills/`. Правьте только там.
- `.agents/skills/` — вход для Codex. `damulab-lecture-pipeline` — ссылка на канон.
  `kz-textbook-parser` — полная копия: после правки скопируйте файл и запустите
  `node scripts/check-skill-mirror.mjs`. Не проверено, читает ли Cursor `.agents/skills`,
  поэтому обе папки остаются.
- Выбранный раздел учебника Мастерская генерирует по `lesson-studio/prompts/`; скиллы
  `damulab-lecture-*` используются для свободной темы.

## Окончания строк

В индексе git — LF, в рабочей копии на Windows — вперемешку с CRLF (`core.autocrlf=true`).
Из Linux/WSL смотрите статус так: `git -c core.autocrlf=true status`; добавляйте через
`git -c core.autocrlf=input add`. Не перенормализуйте файлы массово. В `lessons/` ревью
привязано к SHA-256 байтов `.lesson.json`: смена окончаний строк его обнуляет.

## Что не коммитить

- `ocr/`, `*.traineddata` (`rus`/`kaz.traineddata` должны лежать в корне локально, их ждёт OCR);
- рендеры страниц (`content/runs/**/pages/`);
- одноразовые скрипты, дампы, пробы — кладите в `.work/`, а не в `content/runs/`;
- `.local/`, журналы ролей `logs/`, `node_modules/`, `content/stats.xlsx`;
- копии PDF под другим именем: перед добавлением источника сверьте SHA-256.

Commit и push — только по просьбе пользователя.
