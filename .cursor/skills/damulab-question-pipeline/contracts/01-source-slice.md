# Контракт: срез учебника

Общие правила — [ядро](../contracts.md).

## 01-source-slice.json — срез учебника (analyst)

```json
{
  "schemaVersion": 1,
  "runId": "math-5-koordinatnyy-luch-20260804-1015",
  "textbook": {
    "path": "parsed_outputs/математика/5 класс/math_aldamuratova_5grade_part1_parsed_v2.json",
    "pdfPath": "sources/математика/5 класс/Математика Алдамуратова Т. учебник для 5 класса Часть 1.pdf",
    "titleRu": "Математика. Учебник для учащихся 5 класса общеобразовательной школы",
    "authorsShort": "Алдамуратова",
    "grade": 5,
    "part": 1,
    "publisher": "Атамура",
    "year": 2017
  },
  "unit": {
    "lessonNo": 3,
    "section": "I",
    "sectionTitle": "Натуральные числа и нуль",
    "topicCode": "1.2",
    "topicTitle": "Координатный луч. Изображение натуральных чисел и числа нуль на координатном луче",
    "pageStart": 9,
    "pageEnd": 13,
    "supplementary": false
  },
  "textbookRef": "Алдамуратова, 5 кл, ч.1, стр. 9-13",
  "rules": [
    {
      "ruleId": "PDF_p9_1",
      "name": "Координатный луч",
      "statement": "Координатный луч — луч с началом O, единичным отрезком и направлением слева направо; каждой точке соответствует число.",
      "formula": null,
      "sourcePages": [9, 10],
      "origin": "verbatim_from_pdf",
      "binding": "page_in_range",
      "role": "primary",
      "confidence": "high_verbatim",
      "needsManualCheck": false,
      "evidence": "pdf/png pages 9-10 (pdfOffset=0); перекрёстно rules[].rule_id=R004"
    }
  ],
  "verbatimExamples": [
    {
      "exactPage": 9,
      "text": "1. Начертите луч с началом в точке О, направленный слева направо.",
      "taskType": "geometry",
      "confidence": "medium_ocr",
      "usable": true,
      "note": null
    }
  ],
  "structuralExamples": [
    {
      "taskType": "geometry",
      "template": "Начерти координатный луч с единичным отрезком 1 см. Отметь точки A(3), B(8). Сравни числа 3 и 8.",
      "expectedSkill": "Координатный луч, сравнение чисел"
    }
  ],
  "generatorProfile": {
    "audience": "Учащиеся 5 класса общеобразовательных школ Республики Казахстан",
    "taskMixRecommended": { "calculation": 0.4, "word_problem": 0.25, "geometry": 0.1 },
    "formatRules": ["Три уровня сложности: А (базовый), В (продвинутый), С (творческий)"],
    "safetyAndScope": ["Только программа 5 класса части 1"]
  },
  "blockStructureNotes": "Правило даётся на стр. 9-10, дальше 4 страницы упражнений; рисунки 1.1-1.4 — координатные лучи.",
  "sliceStatus": "ready",
  "recommendedMaxCount": null,
  "gaps": ["verbatim-примеры обрываются на первой строке задания (OCR)"],
  "ocrConfidence": "medium"
}
```

Соответствие полям источников:

| Поле slice                | Источник                                                                 |
| ------------------------- | ------------------------------------------------------------------------ |
| `textbook.path`           | `brief.parsedTextbookPath`                                               |
| `textbook.pdfPath`        | PDF по `source.file_name` в `sources/<предмет>/<класс>/`                 |
| `textbook.*` (мета)       | parsed `metadata`                                                        |
| `unit.*`                  | элемент `topics_with_pages[]`                                            |
| `rules[]`                 | **страницы PDF** (дословно); parsed `rules[]` / `KF_*` — перекрёстная сверка |
| `verbatimExamples[]`      | задания со страниц PDF; parsed `verbatim_examples` — запасной/сверка     |
| `structuralExamples[]`    | parsed `structural_examples_for_generation[]` по смыслу + задания с PDF  |
| `generatorProfile`        | `generator_profile_kz_moem`                                              |
| `ocrConfidence`           | качество чтения страниц (PNG/OCR/текстовый слой)                         |

**Parsed не содержит текста уроков** — только навигацию (темы, страницы, выборочные
`rules[]`, ~3 строки примеров, профиль генератора). Первоисточник формулировок —
PDF; читать диапазон через `content/tools/read-textbook-pages.js` (см. скилл аналитика).

`usable: false` — обрывок, из которого нельзя восстановить задание; генератор его не берёт.

### Маркировка правил

| Поле               | Значения                                                                                   | Смысл                                                        |
| ------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `origin`           | `verbatim_from_pdf` \| `verbatim_extracted` \| `verbatim_assembled` \| `verbatim_from_examples` \| `reconstructed` | откуда взят текст правила |
| `binding`          | `explicit_link` \| `page_in_range` \| `reference_page` \| `title_match` \| `neighbour_page` | почему правило отнесено к этой теме                          |
| `role`             | `primary` \| `prerequisite`                                                                | правило темы или предпосылка из соседней темы                |
| `confidence`       | `high_verbatim` \| `medium_assembled` \| `medium_ocr` \| `low_reconstructed`                | насколько текст близок к учебнику                            |
| `needsManualCheck` | boolean                                                                                    | `true` у любой реконструкции: нужна сверка с бумажным учебником |
| `evidence`         | строка                                                                                     | ссылка на PDF/PNG страницы или на место в parsed             |

Предпочтительный `origin` — `verbatim_from_pdf`. `ruleId` с PDF: `PDF_p{стр}_{n}`;
реконструкция — `RC_*`. Parsed-id (`R004`, склейка `KF_*`) допустим, если текст
сверен со страницей.

### `sliceStatus` — итог среза

| Значение           | Когда                                                                    | Что делает оркестратор                        |
| ------------------ | ------------------------------------------------------------------------ | --------------------------------------------- |
| `ready`            | есть хотя бы одно `primary`-правило с verbatim-происхождением (предпочтительно с PDF) | обычный ход |
| `ready_unverified` | все `primary`-правила реконструированы (или есть `needsManualCheck: true`) | идём дальше, но пачка помечается как непроверенная |
| `blocked`          | страницы PDF нечитаемы / PDF не найден, **или** нет ни правил, ни пригодных примеров | стоп по теме |

`recommendedMaxCount` — сколько вопросов срез реально выдерживает (`null` = без ограничения,
`8` при одном правиле или менее трёх пригодных примеров, `6` при реконструкции без примеров).
