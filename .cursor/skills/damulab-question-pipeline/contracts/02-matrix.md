# Контракт: матрица слотов

Общие правила — [ядро](../contracts.md).

## 02-matrix.json — план слотов (matrix designer)

```json
{
  "schemaVersion": 1,
  "runId": "math-5-koordinatnyy-luch-20260804-1015",
  "typeMixPlanned": { "SCQ": 7, "MCQ": 3, "FILL_IN": 2 },
  "difficultyMixPlanned": { "1": 1, "2": 2, "3": 6, "4": 2, "5": 1 },
  "slots": [
    {
      "localId": "q01",
      "type": "SCQ",
      "difficulty": 2,
      "skillFocus": "Чтение координаты точки на луче",
      "stemIdea": "Дан луч с единичным отрезком; какое число соответствует точке B",
      "trapIdeas": [
        "Отсчёт от 1, а не от 0",
        "Путаница единичного отрезка и деления"
      ],
      "answerFact": "координата точки B — число делений от O",
      "needsIllustration": false,
      "illustrationReason": null,
      "sourceRuleIds": ["R004"],
      "sourceExampleRefs": ["p9#1"],
      "questionForm": "compute"
    }
  ],
  "sourceQuality": {
    "sliceStatus": "ready",
    "unverifiedRuleIds": []
  },
  "notes": "Слоты q10-q12 — FILL_IN на подсчёт координаты, чтобы не дублировать SCQ."
}
```

Правила:

- количество слотов = `brief.count`; распределение типов **точно** равно `brief.typeMix`;
- `sourceRuleIds` не пустой — каждый слот привязан к правилу из slice с `role: "primary"`.
  Правило с `role: "prerequisite"` в `sourceRuleIds` слота ставить нельзя;
- реконструированное правило (`RC_*`) — **полноценная опора для слота**. Матрица не
  придумывает обходных путей и не отказывается работать: она копирует `sliceStatus` слайса
  в `sourceQuality.sliceStatus` и перечисляет все использованные `RC_*` в
  `sourceQuality.unverifiedRuleIds`. Дальше эта пометка едет в `05` как
  `meta.sourceReliability`;
- если слот сделан от примера — дополнительно `sourceExampleRefs: ["p9#1"]`
  (`p{exactPage}#{номер задания}`), но правило всё равно указывается;
- `answerFact` — обязателен: что является верным ответом; не повторяется между слотами и не виден из
  чужих `stemIdea`/`trapIdeas`;
- `recall` — `difficulty` не выше 2;
- `needsIllustration` строго по `brief.illustrationPolicy`; при `none` — везде `false`;
  при `visual-topics` — `true` только если без рисунка stem неполный (луч, множества, угол,
  диаграмма, развёртка и т.п.), причина в `illustrationReason`;
- `localId` сквозные `q01`, `q02`, … и совпадают с `03`/`05`;
- слоты-замены (`replaces`, `topUpRound`) дописывает только `content/tools/topup.js`.

`questionForm` — `recall` | `compute` | `predict` | `explain` | `apply` | `verify` | `restore` |
`compare` | `word_problem` | `inverse`; не больше `max(2, ceil(count / 8))` слотов на форму
(история и литература — `max(3, ceil(count / 4))`).

`sourceQuality.sliceStatus` копируется из slice, `unverifiedRuleIds` — список `RC_*`-правил,
на которых стоят слоты (пустой массив, если таких нет).
