# Контракт: разбор ревьюера и сборка финала

Общие правила — [ядро](../contracts.md), поля вопроса — [question](question.md).

## 04-review.json — разбор ревьюера

```json
{
  "schemaVersion": 2,
  "runId": "math-5-koordinatnyy-luch-20260804-1015",
  "reviewedAt": "2026-08-04T11:02:00+05:00",
  "summary": { "total": 12, "accepted": 10, "fixed": 1, "rejected": 1, "rejectRate": 0.08 },
  "items": [
    {
      "localId": "q01",
      "status": "accepted",
      "solvedAnswer": "7",
      "keyAnswer": "B — 7",
      "matchesKey": true,
      "optionCheck": { "A": "с. 10: …", "C": "отсчёт от 1", "D": "это начало O" },
      "issues": [],
      "fixApplied": null
    },
    {
      "localId": "q05",
      "status": "fixed",
      "solvedAnswer": "4",
      "keyAnswer": "B — 4",
      "matchesKey": true,
      "issues": [
        { "code": "kk_calque", "severity": "minor", "message": "Калька в bodyKk и варианте C" }
      ],
      "fixApplied": "bodyKk переформулирован, вариант C по-казахски",
      "patch": { "bodyKk": "...", "options": [ { "label": "C", "textKk": "..." } ] }
    },
    {
      "localId": "q11",
      "status": "rejected",
      "solvedAnswer": "12",
      "keyAnswer": "[[1]] = 21",
      "matchesKey": false,
      "issues": [
        { "code": "answer_key_wrong", "severity": "blocker", "message": "Ключ не сходится с решением" }
      ],
      "fixApplied": null
    }
  ],
  "duplicates": [
    {
      "localId": "q07",
      "conflictsWith": "content/runs/math-5-sravnenie-20260801-0930/05-questions.final.json#q03",
      "normalizedBody": "na koordinatnom luche ..."
    }
  ],
  "verdict": "ready_for_import"
}
```

- `status`: `accepted` | `fixed` | `rejected`. Провальный слот — `rejected` с причиной,
  а не «тихая починка смысла».
- `optionCheck` — у `accepted`/`fixed` с вариантами: метка каждого неверного (по `03`) → почему он
  неверен. С прогонов 2026-12-24 12:00 без него `05` не собирается.
- `verdict`: `ready_for_import` | `needs_rework`. `needs_rework`, если принятых меньше 70 % заказа
  или остался хотя бы один `blocker`. Отказы, заменённые добором, не в счёт; `summary` считает все.
  «Остался `blocker`» — это нерешённый blocker у вопроса, который шёл бы в `05`
  (`accepted`); blocker у `rejected` (вопрос выброшен) и у `fixed` (исправлен патчем)
  вердикт не портит.
- В `05-questions.final.json` попадают только `accepted` и `fixed`.
- `items[]` — ровно по одной записи на каждый вопрос `03`; `summary` сходится с `items[]`.

### `patch` — только у `fixed`

Объект с **одними изменёнными полями**; всё остальное скрипт берёт из `03` дословно.
У `accepted` / `rejected` патча нет. `fixed` без патча не собирается; `issues` уже
снятых замечаний у `accepted` не оставляй (accepted с `blocker` не собирается).

| Поле патча | Значение |
| ---------- | -------- |
| `bodyRu`, `bodyKk`, `explanationRu`, `explanationKk`, `source` | новая строка целиком (или `null` у объяснений) |
| `difficulty`, `needsIllustration`, `figure`, `sourceRuleIds` | новое значение |
| `options` | `[{ "label": "C", "textRu": "...", "textKk": "..." }]` — только изменённые варианты и поля |
| `optionsOrder` | новый порядок старых меток, `["B","A","C","D"]`; метки после перестановки снова идут по порядку, `correct` едет вместе с вариантом |
| `fillAnswers` | `[{ "placeholder": "[[1]]", "matchMode": "NUMERIC_TOLERANCE", "tolerance": 0 }]` |

`type`, `localId`, `correct`, значение `answer` (кроме равной числовой записи) и число
вариантов патчем не меняются: это новый вопрос → `rejected`. Метки в патче — из черновика.
Правка `meta` (опечатка в названии темы и т. п.) — корневое поле `metaPatch`
(`runId`, `schemaVersion`, `generatedAt`, `sourceReliability` скрипт ставит сам).

### Сборка `05`

```text
node content/tools/assemble-final.js content/runs/<прогон>
```

Берёт вопросы и `meta` из `03`, применяет патчи, выбрасывает `rejected`, ставит
`generatedAt = reviewedAt` и `meta.sourceReliability` по `01`/`02`, затем запускает
`validate-questions.js`. Код `0` — готово; `1` — `05` записан, но валидатор нашёл ошибки;
`2` — сборка отклонена (в т. ч. `verdict: needs_rework`), `05` не записан. Ошибки чинятся
правкой `04` и повторной сборкой; **`05` руками не редактируют**. `--check` ничего не пишет,
а сравнивает сборку с имеющимся `05` (для старых прогонов с `schemaVersion: 1`).

Коды issue (список открытый, но эти — базовые):
`answer_key_wrong`, `scq_multiple_correct`, `mcq_no_correct`, `fill_placeholder_mismatch`,
`tolerance_misuse`, `fill_numeric_mode_required`, `fill_numeric_answer_invalid`, `fill_case_form`,
`mixed_script`, `kk_parity`, `kk_calque`, `kk_case_form`, `kk_wording`, `ru_wording`,
`textbook_mismatch`, `cross_question_leak`, `guessable`, `answer_leak_in_body`, `weak_distractor`,
`trivial_fact`, `difficulty_mismatch`, `matrix_mismatch`, `duplicate_body`,
`question_form_repeated`, `out_of_scope`, `illustration_not_allowed`, `explanation_weak`,
`blank_inside_formula`, `missing_figure`, `bad_figure`.

`guessable` берётся из `03b-blind.json` (`blind.js check`). Прогоны с 2026-12-24 12:00 без записи
о нынешней редакции вопроса (`blind_missing`) или с подсказкой в ней валидатор не пропускает;
`blind_missing` — не issue ревьюера.
