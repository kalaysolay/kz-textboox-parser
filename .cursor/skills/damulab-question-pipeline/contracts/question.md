# Контракт: вопрос, `03` и `05`

Общие правила — [ядро](../contracts.md). Здесь всё, что нужно, чтобы написать или проверить вопрос.

## 03-questions.draft.json — черновик (generator)

```json
{
  "schemaVersion": 1,
  "runId": "math-5-koordinatnyy-luch-20260804-1015",
  "meta": { "...": "блок meta из раздела 05-questions.final.json ниже" },
  "questions": [ "...QuestionSeed..." ],
  "matrixDeviations": [
    {
      "localId": "q05",
      "field": "type",
      "planned": "MCQ",
      "actual": "SCQ",
      "reason": "В slice нет материала на несколько верных вариантов без подсказки"
    }
  ]
}
```

Генератор не меняет слоты матрицы молча: любое отклонение — запись в `matrixDeviations`.

### QuestionSeed — общий формат вопроса (03 и 05)

```json
{
  "localId": "q01",
  "type": "SCQ",
  "difficulty": 2,
  "bodyRu": "На координатном луче единичный отрезок равен 1 клетке. Какое число соответствует точке B, если она правее начала на 7 клеток?",
  "bodyKk": "Координаталық сәуледе бірлік кесінді 1 торкөзге тең. Егер B нүктесі бас нүктеден оңға қарай 7 торкөз қашықтықта болса, оған қандай сан сәйкес келеді?",
  "explanationRu": "Координата точки — число единичных отрезков от начала O.",
  "explanationKk": "Нүктенің координатасы — O бас нүктесінен санағандағы бірлік кесінділер саны.",
  "source": "Алдамуратова, 5 кл, ч.1, стр. 9-13",
  "needsIllustration": false,
  "illustration": null,
  "figure": null,
  "options": [
    { "label": "A", "textRu": "6", "textKk": "6", "correct": false },
    { "label": "B", "textRu": "7", "textKk": "7", "correct": true },
    { "label": "C", "textRu": "8", "textKk": "8", "correct": false },
    { "label": "D", "textRu": "0", "textKk": "0", "correct": false }
  ],
  "fillAnswers": [],
  "sourceRuleIds": ["R004"],
  "questionForm": "compute"
}
```

| Поле                                | Тип                              | Правило                                                     |
| ----------------------------------- | -------------------------------- | ----------------------------------------------------------- |
| `localId`                           | `q01`…                           | уникален в пачке, совпадает со слотом матрицы               |
| `type`                              | `SCQ` \| `MCQ` \| `FILL_IN`      | `MATCHING` запрещён                                         |
| `difficulty`                        | 1..5                             | оценивается по заданию, не копируется на всю пачку          |
| `bodyRu` / `bodyKk`                 | string                           | оба непустые, один смысл и одна сложность                   |
| `explanationRu` / `explanationKk`   | string \| null                   | либо оба заполнены, либо оба `null`                         |
| `source`                            | string                           | непустой; обычно `meta.textbookRef`                         |
| `needsIllustration`                 | boolean                          | при политике `none` всегда `false`                          |
| `illustration`                      | object \| null                   | в `03`/`05` всегда `null` (картинки живут только в `06`)    |
| `figure`                            | object \| null                   | при `needsIllustration: true` обязателен: scene-spec рендерера (`kind` + параметры, [tools/README](../../../../content/tools/README.md)) со всем, что нужно для решения по рисунку; иначе `null` |
| `options`                           | array                            | только SCQ/MCQ; для FILL_IN — `[]`                          |
| `fillAnswers`                       | array                            | только FILL_IN; для SCQ/MCQ — `[]`                          |
| `sourceRuleIds`                     | array of string                  | непустой: из какого правила/примера slice сделан вопрос     |
| `questionForm`                      | string, необязательно            | копия из слота `02`; валидатор берёт форму из `02`           |

`[[n]]` нельзя ставить внутри `{…}` формулы (`\frac{[[1]]}{7}` покажется буквально, `blank_inside_formula`): пиши в формуле `*`, а пропуск — вне `$…$`.

**FILL_IN: один ключ на два языка.** Ключ — начальная форма (имя, название, термин, число), которая
вставляется в `bodyRu` и `bodyKk` без изменения: предложения строй так, чтобы пропуск не требовал
падежа, числа или окончания; аффикс к пропуску не приклеивать (кроме числа через дефис: `[[1]]-ші`).
Допустимы только равноправные написания начальной формы (`Санька|Саня`, `ё/е`) — `REGEXP`, оба
подходят в обоих языках; падежные формы вариантами не перечисляются. Не получается — не FILL_IN
(`matrixDeviations`).

Без `textKk` импорт вернёт `choice_option_text_required`.
В KK-полях нет слов, где смешаны кириллица и латиница (`mixed_script`).

`options[]`: `label` (A/B/C/D, уникален), `textRu`, `textKk` (**оба** непустые), `correct`.
Минимум 2 варианта, обычно 4. SCQ — ровно один `correct: true`, MCQ — минимум один.

`fillAnswers[]`:

```json
{ "placeholder": "[[1]]", "answer": "53,4", "matchMode": "NUMERIC_TOLERANCE", "tolerance": 0 }
```

- `matchMode`: `EXACT` | `NORMALIZED` | `NUMERIC_TOLERANCE` | `REGEXP`;
- `tolerance` заполняется **только** при `NUMERIC_TOLERANCE` (неотрицательное число),
  во всех остальных режимах строго `null`;
- множество плейсхолдеров `[[n]]` в `bodyRu` и в `bodyKk` должно **совпадать**
  с множеством `placeholder` — без лишних и без пропущенных.

Как режимы работают на самом деле (`kz.damulab.testing.AnswerChecker`):

| `matchMode`         | Сравнение                                                | Ключ `53,4` примет                  |
| ------------------- | -------------------------------------------------------- | ----------------------------------- |
| `EXACT`             | посимвольно, только `trim()`                             | только `53,4`                       |
| `NORMALIZED`        | `trim` + запятая → точка + схлопывание пробелов + регистр | `53,4`, `53.4`; **не** `53,40`      |
| `NUMERIC_TOLERANCE` | `BigDecimal` по значению, `|ответ − ключ| ≤ tolerance`     | `53,4`, `53.4`, `53,40`, `+53.4`    |
| `REGEXP`            | регулярное выражение по всей строке, регистр не важен     | то, что описано в шаблоне           |

Отсюда правило выбора: **любой числовой ответ идёт с `NUMERIC_TOLERANCE`**, при точном
равенстве — с `tolerance: 0`. Погрешность больше нуля ставится только там, где она правда
нужна (округление, приближённое значение). Валидатор блокирует дробный числовой ключ при
`EXACT`/`NORMALIZED` кодом `fill_numeric_mode_required` и нечисловой ключ при
`NUMERIC_TOLERANCE` кодом `fill_numeric_answer_invalid` — `BigDecimal` не разберёт «5,1 кг»,
и верный ответ никогда не примется, поэтому единицы остаются в тексте задания.


---

## 05-questions.final.json — принятый контент (коммитим)

**Никаких id БД.** Файл одинаков на всех машинах; связывание с базой — работа загрузчика.
Его **не набирают руками**: `content/tools/assemble-final.js` собирает `05` из `03` и `04`
(см. [04-review](04-review.md)).

```json
{
  "meta": {
    "schemaVersion": 1,
    "runId": "math-5-koordinatnyy-luch-20260804-1015",
    "generatedAt": "2026-08-04T11:05:00+05:00",
    "subjectTitleRu": "Математика",
    "subjectTitleKk": "Математика",
    "gradeNo": 5,
    "topicCode": "1.2",
    "topicTitleRu": "Координатный луч. Изображение натуральных чисел и числа нуль на координатном луче",
    "topicTitleKk": "Координаталық сәуле. Натурал сандарды және нөл санын координаталық сәулеге салу",
    "topicSlug": "koordinatnyy-luch",
    "atomicSkillTitleRu": null,
    "textbookRef": "Алдамуратова, 5 кл, ч.1, стр. 9-13",
    "illustrationPolicy": "none",
    "sourceReliability": "verbatim"
  },
  "questions": [ "...QuestionSeed..." ]
}
```

Откуда берётся `meta` (заполняет генератор в `03`): `subjectTitleRu/Kk` ← `brief.subjectRu/Kk`,
`topicTitleRu/Kk` ← `brief.topicRu/Kk`, `atomicSkillTitleRu` ← `brief.atomicSkillRu`; `runId`,
`gradeNo`, `topicCode`, `topicSlug`, `illustrationPolicy` ← brief; `textbookRef` ← slice.
`generatedAt` и `sourceReliability` при сборке ставит скрипт.

`meta.sourceReliability` — доехавшая до финала пометка аналитика:

| Значение                     | Когда                                                              | Что делает валидатор                             |
| ---------------------------- | ------------------------------------------------------------------ | ------------------------------------------------ |
| `verbatim`                   | `sliceStatus: "ready"` — правило взято со страниц PDF (или сверено с ними) | молчит |
| `unverified_reconstruction`  | `sliceStatus: "ready_unverified"` — правило восстановлено аналитиком | предупреждение `source_reconstructed_unverified` (не блокирует импорт) |

Поле необязательное: у пачек, собранных до появления маркировки, его нет — это читается
как `verbatim`.

Запрещённые ключи (валидатор падает, если встретит их где угодно в файле):
`subjectId`, `topicIds`, `gradeIds`, `atomicSkillId`, `gradeId`, `topicId`.
