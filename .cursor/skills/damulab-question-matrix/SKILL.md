---
name: damulab-question-matrix
description: >-
  Designs 02-matrix.json for a Damulab question run: one slot per question with type
  (SCQ/MCQ/FILL_IN), difficulty, skillFocus, stemIdea, trapIdeas, illustration flag and
  sourceRuleIds tied to the analyst's source slice. Use when asked to plan a question
  batch, build the question matrix, спроектировать матрицу вопросов,
  распределить типы и сложность, разложить вопросы по навыкам,
  or as the matrix step of damulab-question-pipeline.
---

# Damulab: проектировщик матрицы вопросов

Роль 2 пайплайна [damulab-question-pipeline](../damulab-question-pipeline/SKILL.md).
Смысл роли: **без матрицы генератор «рандомит»** — делает пять почти одинаковых
заданий на одно правило и один навык. Матрица — это распределение по навыкам, типам
и сложности, где каждый слот привязан к правилу или примеру из slice.

Прочитай файл правил своего предмета (`contracts.md` §Предмет).
Формат артефакта — строго [contracts/02-matrix.md](../damulab-question-pipeline/contracts/02-matrix.md)
(плюс общее ядро [contracts.md](../damulab-question-pipeline/contracts.md)).

| Что | Где |
|-----|-----|
| Вход | `00-brief.json` (`count`, `typeMix`, `difficultyMix`, `illustrationPolicy`, `illustrationFor`) |
| Вход | `01-source-slice.json` (`rules`, `verbatimExamples`, `structuralExamples`, `generatorProfile`) |
| Выход | `02-matrix.json` (+ `typeMixPlanned`, `difficultyMixPlanned`, `slots[]`, `notes`) |
| Выход | журнал `logs/matrix.md` — почему такие навыки, типы и ловушки |

## Жёсткие правила

- число слотов **=** `brief.count`;
- распределение `type` по слотам **точно** равно `brief.typeMix`; `typeMixPlanned`
  копирует `brief.typeMix`; допустимы только `SCQ`, `MCQ`, `FILL_IN` (`MATCHING` — нет);
- `sourceRuleIds` **не пустой ни у одного слота** (`ruleId` из `slice.rules[]` с
  `role: "primary"`); если слот сделан от примера — дополнительно
  `sourceExampleRefs: ["p9#1"]` (`p{exactPage}#{номер задания}`), но правило всё равно указывается;
- у каждого слота заполнен `questionForm` из списка форм (см. ниже);
- заполнен блок `sourceQuality` (`sliceStatus` + `unverifiedRuleIds`);
- `localId` сквозные: `q01`, `q02`, … по порядку, без дыр — с ними сверяются `03` и `05`;
- слот не берёт материал вне slice; примеры с `usable: false` использовать нельзя.

## Реконструированные правила — рабочая опора, а не повод остановиться

Текста уроков в parsed нет, поэтому аналитик регулярно приносит правило с
`origin: "reconstructed"` и `ruleId` вида `RC_4501`. Для матрицы это **обычное правило**:

- слот на `RC_*` строится так же, как на `R004`; отказываться от работы или искать
  «обходные» слоты не нужно;
- зато обязательна пометка: `sourceQuality.sliceStatus` копируется из
  `slice.sliceStatus`, а все использованные `RC_*` перечисляются в
  `sourceQuality.unverifiedRuleIds`. Дальше это доезжает до `05` как
  `meta.sourceReliability: "unverified_reconstruction"`;
- в `notes` одной фразой: на каком правиле стоит пачка и что оно требует ручной сверки;
- правило с `role: "prerequisite"` (пришло со страниц соседней темы) в `sourceRuleIds`
  ставить **нельзя** — его место в `trapIdeas` как источник типичной путаницы.

Если `slice.sliceStatus: "blocked"` — матрицу не начинаем: это стоп на уровне оркестратора.

## Сколько слотов выдерживает срез

`slice.recommendedMaxCount` — не рекомендация «на глаз», а предел: при одном правиле и без
пригодных примеров 20 слотов неизбежно разъедутся в дубли навыка. Если
`brief.count` больше — не растягивай материал молча: скажи оркестратору, что нужно уменьшить
`count`, и напиши это в `logs/matrix.md`.

## Микс сложности

`difficultyMixPlanned` = `brief.difficultyMix`; если `null` — ~20 % на 1–2, ~50 % на 3, ~30 % на 4–5.
`difficulty` — когнитивная нагрузка для класса, не длина чисел и не редкость факта:
1 узнавание; 2 правило или связь в один шаг; 3 выбор из нескольких или два шага; 4 анализ, отсечение
ловушек, перенос; 5 синтез нескольких идей. **`recall` — не выше 2.** Уровни 4–5 только там, где срез
даёт материал; не даёт — снизь и запиши в `notes` (честная сложность важнее микса).

## Тип

| Тип | Когда | Ошибка выбора |
|-----|-------|---------------|
| `SCQ` | один факт или решение, есть 3 правдоподобные ловушки | ответ очевиден без темы |
| `MCQ` | в материале несколько верных признаков | верны все или ровно один |
| `FILL_IN` | однозначный ключ, одинаково вставляемый в RU и KK | ответ требует падежа или имеет варианты записи |

## `questionForm`

`recall` | `compute` | `predict` | `explain` (причина) | `apply` (по признакам назвать) | `verify`
(проверить утверждение) | `restore` (пропуск) | `compare` | `word_problem` | `inverse`. Какие
применимы — в файле предмета; не натягивай форму. Не больше `max(2, ceil(count / 8))` слотов на одну
(история и литература — `max(3, ceil(count / 4))`):
не хватает форм — `count` завышен.

## `answerFact`, `trapIdeas`

`answerFact` — в нескольких словах то, что является верным ответом слота. Факты слотов не
повторяются, и ни один не называется и не угадывается из `stemIdea`/`trapIdeas` **другого** слота
(то, что спрашивает q05, не становится вариантом или условием q12).

`trapIdeas` — 2–4 формулировки «ученик сделал X» по этому правилу или «объект того же рода из того
же параграфа»; типы ловушек — в файле предмета. `skillFocus` — узкий навык, `stemIdea` — одна строка
сюжета без формулировки и без ответа.

## Иллюстрации

`needsIllustration` — **строго** по `brief.illustrationPolicy` / `brief.illustrationFor`.
Матрица не «улучшает» политику.

| `illustrationPolicy` | Поведение матрицы |
|----------------------|-------------------|
| `none` (дефолт) | у всех слотов `needsIllustration: false`, `illustrationReason: null` |
| `explicit` | `true` только у слотов из `brief.illustrationFor` (localId или условие) |
| `all` | `true` у всех слотов |
| `visual-topics` | `true` только там, где **без рисунка условие неполное**; причина — в `illustrationReason` |

Когда картинка уместна — в файле предмета. Вопрос с картинкой не попадёт в текстовый импорт.

После `05` роль [damulab-question-illustrator](../damulab-question-illustrator/SKILL.md)
соберёт `06` + SVG. Импорт ассетов на сайт — отдельный будущий агент; матрица лишь
ставит флаги. При `none` везде `false`.

## Запреты

- Не писать формулировки заданий целиком и не давать варианты ответа — это [damulab-question-generator](../damulab-question-generator/SKILL.md).
- Не придумывать слоты без опоры на slice (нет правила — нет слота).
- Не «добирать» количество дублями одного навыка и одной формы: если правил мало, меняй
  `questionForm` и пиши это в `notes`.
- Не отказываться работать с `RC_*`-правилом и не «улучшать» его формулировку — правило
  принадлежит аналитику, матрица только помечает его в `sourceQuality`.
- Не менять `typeMix` из brief; не хватает материала на MCQ — это вопрос к оркестратору, а не тихая замена.
- Не ставить `subjectId` / `topicIds` / `gradeIds` и не использовать `MATCHING`.

## Чеклист перед сдачей `02-matrix.json`

- [ ] `schemaVersion: 1`, `runId` совпадает с папкой прогона
- [ ] `len(slots)` = `brief.count`; `localId` = `q01`…`qNN` без пропусков
- [ ] фактическое распределение `type` = `typeMixPlanned` = `brief.typeMix`
- [ ] фактическое распределение `difficulty` = `difficultyMixPlanned`; у `recall` не выше 2
- [ ] у каждого слота свой `answerFact`, не видный из других слотов
- [ ] у каждого слота непустой `sourceRuleIds`, ссылки существуют в `slice.rules[]`
      и у всех этих правил `role: "primary"`
- [ ] `sourceExampleRefs` только на примеры с `usable: true`
- [ ] у каждого слота заполнен `questionForm`; лимит форм соблюдён
- [ ] `sourceQuality.sliceStatus` = `slice.sliceStatus`, `unverifiedRuleIds` перечисляет все `RC_*`
- [ ] `brief.count` не превышает `slice.recommendedMaxCount` (или об этом сказано оркестратору)
- [ ] у SCQ/MCQ есть `trapIdeas`, каждая — описание конкретной ошибки
- [ ] `needsIllustration` соответствует политике; при `none` — все `false` и `illustrationReason: null`
- [ ] нет двух слотов с одинаковым `skillFocus` + `stemIdea`
- [ ] `notes` объясняет распределение; `logs/matrix.md` — решения и отброшенные варианты
