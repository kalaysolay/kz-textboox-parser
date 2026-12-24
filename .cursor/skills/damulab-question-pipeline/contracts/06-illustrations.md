# Контракт: иллюстрации

Общие правила — [ядро](../contracts.md).

## 06-illustrations.json — манифест иллюстраций (illustrator)

Пишет роль [damulab-question-illustrator](../../damulab-question-illustrator/SKILL.md)
**после** принятого `05`. Файл `05` **не мутируется**: связь вопрос ↔ картинка только по
`runId` + `localId`.

Файлы картинок: `illustrations/qXX.svg` (канон) и опционально `illustrations/qXX.png`
(растр из того же SVG). Пути в манифесте — **относительные** от корня папки прогона.

```json
{
  "schemaVersion": 1,
  "runId": "math-5-koordinatnyy-luch-20260804-1015",
  "sourceFinal": "05-questions.final.json",
  "styleProfile": "aldamuratova-textbook-simple",
  "items": [
    {
      "localId": "q01",
      "status": "ready",
      "role": "stem",
      "sceneKind": "coordinate_ray",
      "purpose": "Показать точки A, B, C на луче; ответ в options, не на рисунке",
      "answerLeakCheck": "pass",
      "asset": {
        "path": "illustrations/q01.svg",
        "format": "svg",
        "width": 720,
        "height": 240,
        "raster": null
      },
      "scene": {
        "kind": "coordinate_ray",
        "originLabel": "O",
        "unitCount": 8,
        "points": [{ "id": "A", "value": 2 }, { "id": "B", "value": 5 }]
      },
      "notes": null
    }
  ]
}
```

| Поле | Тип | Правило |
|------|-----|---------|
| `schemaVersion` | number | сейчас `1` |
| `runId` | string | совпадает с папкой прогона и `05.meta.runId` |
| `sourceFinal` | string | обычно `"05-questions.final.json"` |
| `styleProfile` | string | сейчас `"aldamuratova-textbook-simple"` |
| `items[]` | array | ноль или больше; пустой массив — валидный no-op |

`items[]`:

| Поле | Тип | Правило |
|------|-----|---------|
| `localId` | `q01`… | есть в `05`; уникален в `items` |
| `status` | `ready` \| `skipped` \| `blocked` | импортёр ассетов берёт только `ready` |
| `role` | string | в v1 только `"stem"` |
| `sceneKind` | string | см. список ниже |
| `purpose` | string | зачем рисунок в stem (одна фраза) |
| `answerLeakCheck` | `pass` \| `fail` | при `fail` → `status: blocked`, файлов нет |
| `asset` | object \| null | обязателен при `ready`; `null` при `blocked`/`skipped` |
| `scene` | object \| null | scene-spec; обязателен при `ready` |
| `notes` | string \| null | опционально |

`asset` при `ready`:

| Поле | Тип | Правило |
|------|-----|---------|
| `path` | string | относительный путь к SVG, напр. `illustrations/q01.svg` |
| `format` | `"svg"` | канон всегда SVG |
| `width` / `height` | number | viewBox / пиксельный размер кадра |
| `raster` | object \| null | `{ "path": "illustrations/q01.png", "format": "png" }` или `null` |

Допустимые `sceneKind`:
`coordinate_ray`, `number_line_decimals`, `set_euler`, `set_venn`, `angle`,
`protractor`, `polygon`, `bar_chart`, `line_chart`, `pie_chart`, `table`, `circle`, `sector`,
`parallelepiped`, `net_parallelepiped`, `fraction_grid`.

Если у вопроса в `05` есть `figure`, `scene` обязан повторять его поля (`figure_mismatch`).

Правила отбора слотов:
- только `needsIllustration: true` в `02-matrix.json`;
- только `accepted` / `fixed` в `04-review.json` и присутствие в `05`;
- при `illustrationPolicy: none` файл `06` можно не создавать (оркестратор не зовёт роль);
  если создали — `items: []`.

Запрещено в `06` и на рисунке: id БД, base64, URL продакшена, токены; предложения RU/KK
на SVG; подсветка/подпись правильного ответа; лекционные типы (памятка, инфографика, декор).

Рендер: `content/tools/render-illustration-svg.js` (scene → SVG; `--png` → PNG через
`@resvg/resvg-js`).


---

## Потребитель `05`+`06`: будущий asset-import агент

Иллюстратор **не** заливает картинки на сайт. Отдельный агент (будущий скилл вроде
`damulab-question-asset-loader`, рядом с [damulab-question-loader](../../damulab-question-loader/SKILL.md))
читает прогон и грузит ассеты в банк/админку, когда появится ручка вроде
`POST /api/admin/question-assets`.

Контракт заточен под него:
- ключ связи — только `runId` + `localId` (как в `05`); без id БД в `06`;
- пути относительные от корня прогона; primary = `asset.path` (SVG), растр = `asset.raster`;
- импортёр берёт `items` со `status: "ready"`; `blocked`/`skipped` пропускает;
- `05` остаётся чистым текстом (`illustration: null`): вопросы и картинки можно грузить
  в разные дни — сначала вопросы (получили id в банке), потом ассеты по тому же `runId`/`localId`;
- итог прогона с картинками: локально `ready_for_asset_import`; вызов импорта — только
  по явной просьбе пользователя.

Скилл asset-import в этом репо **пока не реализован** — только этот крючок, чтобы не ломать `06`.
