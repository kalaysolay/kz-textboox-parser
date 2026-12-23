# Контракт: заказ на прогон

Общие правила — [ядро](../contracts.md).

## 00-brief.json — заказ на прогон

Собирает оркестратор из реплики пользователя. Если поля нет — **спросить**, не угадывать.
Исключение: `illustrationPolicy` при молчании пользователя = `"none"`.

```json
{
  "schemaVersion": 1,
  "runId": "math-5-koordinatnyy-luch-20260804-1015",
  "createdAt": "2026-08-04T10:15:00+05:00",
  "subjectRu": "Математика",
  "subjectKk": "Математика",
  "gradeNo": 5,
  "topicRu": "Координатный луч. Изображение натуральных чисел и числа нуль на координатном луче",
  "topicKk": "Координаталық сәуле. Натурал сандарды және нөл санын координаталық сәулеге салу",
  "topicSlug": "koordinatnyy-luch",
  "topicCode": "1.2",
  "atomicSkillRu": null,
  "atomicSkillKk": null,
  "count": 12,
  "typeMix": { "SCQ": 7, "MCQ": 3, "FILL_IN": 2 },
  "difficultyMix": { "1": 1, "2": 2, "3": 6, "4": 2, "5": 1 },
  "illustrationPolicy": "none",
  "illustrationFor": [],
  "parsedTextbookPath": "parsed_outputs/математика/5 класс/math_aldamuratova_5grade_part1_parsed_v2.json",
  "methodistInstruction": null,
  "languageMode": "BOTH"
}
```

| Поле                 | Обяз. | Смысл                                                                             |
| -------------------- | ----- | --------------------------------------------------------------------------------- |
| `runId`              | да    | Совпадает с именем папки прогона                                                  |
| `subjectRu/Kk`       | да    | Предмет. Переезжает в `05` как `meta.subjectTitleRu/Kk` — ключ резолва предмета   |
| `gradeNo`            | да    | Класс числом; по нему резолвится `Grade` в БД                                     |
| `topicRu/Kk`         | да    | Название темы. В `05` это `meta.topicTitleRu/Kk` — запасной ключ резолва темы     |
| `topicSlug`          | да    | Латиница kebab-case, попадает в имя папки                                         |
| `topicCode`          | нет   | `topic_code` из учебника (`"1.2"`) — основной ключ резолва темы                   |
| `count`              | да    | Обычно 10–15                                                                      |
| `typeMix`            | да    | Сумма значений = `count`; допустимы только SCQ/MCQ/FILL_IN                        |
| `difficultyMix`      | нет   | `null` → дефолт ~20 % (1–2) / 50 % (3) / 30 % (4–5)                                |
| `illustrationPolicy` | да    | `none` (дефолт) / `explicit` / `all` / `visual-topics` — см. ниже                  |
| `parsedTextbookPath` | да    | Путь к parsed v2 JSON (относительно корня этого репо или абсолютный) — навигация |
| `pdfTextbookPath`    | нет   | Путь к PDF; если пуст — аналитик ищет по `source.file_name` в этом репо |
| `languageMode`       | да    | Пока всегда `BOTH`                                                                |

`illustrationPolicy`: `none` | `explicit` | `all` | `visual-topics`.

- `none` — матрица везде `needsIllustration: false`; роль illustrator не вызывается.
- иначе — матрица ставит флаги по политике; после `05` идёт роль illustrator → `06` +
  `illustrations/`. В `05` поле `illustration` остаётся `null` (ассеты живут только в `06`).
- **Импорт текста вопросов** в банк v1 по-прежнему без картинок. Импорт ассетов —
  отдельный будущий агент по `05`+`06` (см. [06-illustrations](06-illustrations.md)). Не путать: прогон с картинками
  **не** останавливается на `05`, а доводится до `06` со статусом готовности
  `ready_for_asset_import`.
