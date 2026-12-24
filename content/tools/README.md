# content/tools

Утилиты мультиагентного пайплайна генерации вопросов Damulab.
Живут **в этом репозитории** рядом с PDF и parsed JSON — не в приложении платформы.
Импорт готовых пачек в банк вопросов — внешний шаг через админку Damulab
(скилл `damulab-question-loader`). Импорт картинок из `06` — будущий asset-import агент.

Зависимости для парсера и PNG-экспорта иллюстраций (Node >=22.13):

```text
pnpm --dir content/tools install --frozen-lockfile
```

## read-textbook-pages.js

CLI для аналитика и парсера лекций. Основной запуск парсинга и журнал изменений:
[PARSER_GUIDE.md](../../PARSER_GUIDE.md).

Читает диапазон **печатных** страниц (как в `topics_with_pages`) и кладёт в `--out`
`manifest.json` и `index.json`. Поля `pngPath`/`textPath` — абсолютные ссылки
на общий кэш `ocr/cache/<SHA-256-PDF>/`. PNG/TXT больше не копируются в каждый run.
`allReadable` — материал доступен, а не проверен на точность.

Запускать из **корня этого репо**:

```text
node content/tools/read-textbook-pages.js --pdf "<полный путь PDF>" --pages 45-50 --pdf-offset 0 --ocr --lang rus --out "ocr/jobs/topic/pages"

node content/tools/read-textbook-pages.js --parsed ... --detect-offset --out tmp-offset
```

Корень репо определяется автоматически. Явный `--pdf` приоритетен;
без него точное `source.file_name` из `--parsed` ищется в `sources/`.

Текст извлекается PDF.js; водяной знак не считается текстом урока.
Непригодные страницы распознаются локально Tesseract (`--ocr --lang rus|kaz+rus`).
Для PNG нужен `pdftoppm` (Poppler). Старые OCR-кэши поддерживаются как
непроверенные подсказки. `.cjs` оставлен как совместимая обёртка ESM.

`pdfPage = bookPage + pdfOffset`. Offset без проверки больше не равен 0
автоматически: сохранённая карта, `--pdf-offset` или `--page-numbering pdf`.
Из `--detect-offset` читай PNG по manifest. Если первые пять страниц без номеров,
выбери более поздний диапазон физических страниц.

## Инструменты парсера 1.0.0

| CLI | Задача |
|---|---|
| `parser-doctor.js` | проверить Node, зависимости, Poppler, языковые модели |
| `prepare-textbook.js` | текст/OCR/PNG один раз, индекс, локальные метрики |
| `select-textbook.js` | ограниченная выборка блоков, страницы физические, nextCursor |
| `assemble-textbook.js` | скопировать текст по ссылкам агента в итоговый v3 |
| `validate-textbook.js` | проверить структуру, ссылки, статусы и счётчики |
| `textbook-nav.js` | оглавление, граф, `topic.json` одной темы |

У всех CLI есть `--help`. Контракт плана: [parser-contract.md](../parser-contract.md).
`textbook-nav.js --topic` принимает ID, код (`§33`), узел графа (`t25`) и часть названия,
если совпадение одно.

`read-textbook-pages.js` не требует нативного `@napi-rs/canvas`: если `node_modules` поставлены под
другую ОС (Windows → Linux), предупреждение о нём безвредно. PNG всё равно требует `pdftoppm`.

Автотесты: `node --test content/tools/tests/textbook.test.js`.
Менеджер зависимостей — pnpm, lockfile — `pnpm-lock.yaml`.

## topup.js

`node content/tools/topup.js <run>` — если принятых в `04` меньше `brief.count`, дописывает в `02`
слоты-замены (новые `localId`, `replaces`, `topUpRound`) и пишет задание в `.local/topup.json`.
Не больше двух раундов. Коды: 0 — добор не нужен, 1 — есть незакрытые слоты, 3 — раунды кончились.

## validate-questions.js

Детерминированная проверка пачки вопросов (без зависимостей). Обязательна перед `ready_for_import`.

```text
node content/tools/validate-questions.js content/runs/<run>   # одна пачка (05)
node content/tools/validate-questions.js --all                # все пачки
node content/tools/validate-questions.js content/runs/<run> --draft   # черновик 03
```

**Ошибки** (код выхода 1): схема и ключи SCQ/MCQ/FILL_IN, id БД, паритет RU/KK, потерянные числа
и битый LaTeX, смешение алфавитов, дословные дубли, ложный ключ или второй верный вариант там,
где это вычислимо. **Предупреждения**: повтор условия, лимит `questionForm`, ложные записи в
объяснениях. Заменённые пачки перечислены в `content/runs/_import-index.json`.

Арифметика точная (BigInt-дроби), но проверяется только машиночитаемое: (не)равенства в
вариантах, «Вычислите: $…$», «равна N», пропуски внутри формул. Ошибки также: `[[n]]` внутри `{…}` формулы, `figure`
непригоден для рендерера или отсутствует при `needsIllustration` (прогоны с 2026-12-24), `06.scene` расходится с `figure`. Текстовые задачи, геометрия
и вопросы «какое равенство показывает способ» на второй верный вариант не проверяются.

## blind.js

Слепая проверка: `view <run>` пишет `.local/blind.json` (вопросы из `03` + патчи `04`, без ключей;
`--draft` — только `03`, `--new` — только без записи в `04`), решатель отвечает в `.local/blind-answers.json`, `check <run>` сверяет с ключами и пишет
`03b-blind.json`. Для прогонов с метки `20261224-1200` валидатор требует запись о каждой редакции
(`blind_missing`) и блокирует угаданные по подсказке (`guessable`). Также предупреждает:
`cross_question_leak`, `needs_manual_image`, `refers_to_picture`, `fill_case_form`, `recall_difficulty`.

## assemble-final.js

Собирает `05-questions.final.json` из `03` (черновик) и `04` (вердикты и патчи ревьюера,
`schemaVersion: 2`), затем запускает `validate-questions.js`. Без зависимостей.

```text
node content/tools/assemble-final.js content/runs/<run>          # собрать и проверить
node content/tools/assemble-final.js content/runs/<run> --check  # только сравнить с имеющимся 05
```

Старые прогоны (`04` `schemaVersion: 1`, без патчей) только сравниваются, не перезаписываются.
Тесты: `node --test content/tools/tests/assemble-final.test.js`.

## render-illustration-svg.js

CLI для роли `damulab-question-illustrator`.

Читает scene-spec JSON (`kind` + параметры) и пишет SVG; с `--png` дополнительно PNG
через `@resvg/resvg-js` (зависимости устанавливаются командой выше).

`kind`: `coordinate_ray`, `number_line_decimals`, `angle`, `set_venn`, `set_euler`,
`bar_chart`, `polygon`, `parallelepiped`, `net_parallelepiped`, `circle`, `sector`,
`pie_chart`, `table`, `line_chart`, `protractor`, `fraction_grid`.

### `circle`, `sector`, `pie_chart`, `table`, `line_chart`, `protractor`, `fraction_grid`

Проверка строгая: неизвестное поле, невозможная геометрия, подпись без свободного места или
выход за холст — ошибка, файл не пишется. Углы в градусах против часовой стрелки от оси x
(как в `angle`). Подписи до 24 символов. Общие поля: `width`, `height`, `caption`.
`labelDx`/`labelDy` у подписываемого объекта — ручное смещение (без проверки наложений).

| kind | Поля (`?` — необязательное) |
|------|------|
| `circle` | `cx? cy? radius? disk?`, `centerLabel?` (`O`), `showCenter?`; `points?: [{id, deg, t?, dot?, showLabel?}]` — `t` доля радиуса: `1` на окружности, `≤0.9` внутри, `≥1.1` снаружи; `segments?: [{from, to, label?, dashed?}]` — id точек или центра (радиус, диаметр, отрезок); `arcs?: [{from, to, label?}]` — против часовой |
| `sector` | `sectors: [{fromDeg, toDeg, shade?, label?}]` — без пересечений, `toDeg > fromDeg`; `points?: [{id, deg}]`; `centerLabel?` (по умолчанию `O`; для долей круга ставь `""`), `showCircle?`, `cx? cy? radius?` |
| `pie_chart` | `slices: [{label?, value}]` (2–6, по часовой от 12 ч); `total?` — сверка суммы; `showPercent?` (по умолчанию нет); `cx? cy? radius?` |
| `table` | `rows: [[строка \| число \| null]]`; `headerRow? headerCol? cellWidth? cellHeight?`, `highlight?: [{row, col}]` |
| `line_chart` | `categories: []`, `series: [{id?, values: []}]` (до 3, при нескольких `id` обязателен); `yMin? yMax? yStep? minorStep?`, `xLabel? yLabel?`, `showValues?` (без него значение обязано лежать на линии сетки) |
| `protractor` | `rays?: [{deg, label?}]` (`deg` 0…180), `vertexLabel?`, `scales?: both\|inner\|outer`, `radius?` (≥180). Градусную меру вывести нельзя |
| `fraction_grid` | полоса или сетка равных клеток: `cols` (1…24), `rows?` (1), `shaded` — число клеток слева направо, сверху вниз, или `[{row, col}]`; `cellWidth? cellHeight?` |

Утечку ответа рендерер не распознаёт: `label`, `showValues`, `showPercent`, `highlight`,
`shade` — на совести автора сцены.

Для `angle` кроме простого режима (`degrees` + `armALabel`/`armCLabel`) поддержаны
`rays[{label,deg}]`, `arcs[{fromDeg,toDeg,label?,radius?}]` и `points[{id,deg,t}]`.

```text
node content/tools/render-illustration-svg.js ^
  --scene content/runs/<run>/illustrations/_scenes/q01.json ^
  --out content/runs/<run>/illustrations/q01.svg

node content/tools/render-illustration-svg.js --scene ... --out .../q01.svg --png
```
