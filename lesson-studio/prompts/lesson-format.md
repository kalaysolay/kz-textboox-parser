## Формат урока (программная проверка отклоняет отклонения)

Документ: schemaVersion=2; id из задания; revision — целое от 1; status="draft"; grade — целое 1–12; title, subject, summary — {ru,kk}, непустые строки; objectives — {ru:[…],kk:[…]} одинаковой длины; estimatedMinutes — число 1–180; sources — непустой массив; assets=[]; blocks — непустой массив.

Источник: {id (уникальный), type: textbook|web|authored, title, usage:{ru,kk}}. textbook: ещё path, sha256, pages — бери из шаблона без изменений. web: ещё url (http/https), accessedAt, evidenceNote (строка или {ru,kk}) — копируй объект из «Дополнительные источники.json» целиком.

Каждый блок: id (латиница в нижнем регистре, цифры, дефис; уникален), type, origin: textbook|adaptation|authored|external, sourceRefs — непустой массив существующих id источников. Остальные поля зависят от type:

| type | обязательные поля |
|---|---|
| heading | content:{ru,kk}; level: 2 или 3 (число) |
| paragraph | content:{ru,kk} |
| callout | content:{ru,kk}; tone: definition, example, warning или summary |
| list | items:{ru:[…],kk:[…]} одинаковой длины; ordered: true или false |
| question | content:{ru,kk}; answer:{ru,kk}; id не длиннее 128; плюс sourceTaskId, sourcePages, answerBasis |
| table | headers:{ru:[…],kk:[…]} одной длины; rows:{ru:[[…]],kk:[[…]]} — равное число строк, в каждой столько ячеек-строк, сколько заголовков |
| formula | latex (без $); display: true или false |

Другие типы не используй (image и video не нужны: изображения не генерируются).

- Числа, записанные цифрами, в RU и KK одного блока должны совпадать — отдельно в content, answer, items, headers, rows. Не пиши число цифрами в одном языке и словами или римскими в другом.
- Формулы внутри текста — только парами `$…$`; одиночный `$` запрещён. Внутри content нет HTML и Markdown.

Пример блоков:

```json
[
 {"id":"h-causes","type":"heading","level":2,"origin":"adaptation","sourceRefs":["textbook"],"content":{"ru":"Причины","kk":"Себептері"}},
 {"id":"def-state","type":"callout","tone":"definition","origin":"textbook","sourceRefs":["textbook"],"content":{"ru":"Государство — это …","kk":"Мемлекет — бұл …"}},
 {"id":"list-steps","type":"list","ordered":false,"origin":"adaptation","sourceRefs":["textbook"],"items":{"ru":["Первое","Второе"],"kk":["Бірінші","Екінші"]}}
]
```

## Читаемость

Это читаемый учебный текст, а не сплошное полотно. Каждый абзац — отдельный block с type="paragraph"; не склеивай несколько смысловых абзацев и не имитируй их переносами строк внутри content. Один абзац раскрывает одну мысль и обычно содержит 2–5 предложений. Крупные смысловые части разделяй heading, перечисления оформляй list, а определения, примеры, предупреждения и выводы — подходящим callout. Не помещай всю теорию в один-два длинных paragraph.
