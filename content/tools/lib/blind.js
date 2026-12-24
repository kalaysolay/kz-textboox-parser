/** Слепая проверка: что видит решатель и что из его ответов блокирует пачку. */
import { createHash } from 'node:crypto';

/** Прогоны с этой метки (по имени папки) без слепой проверки не проходят. */
export const BLIND_SINCE = '20261224-1200';
export const runStamp = (runId) => String(runId ?? '').match(/\d{8}-\d{4}$/)?.[0] ?? '';
/**
 * Блокирует только подсказка в самой формулировке. Отсев (elimination) — предупреждение: сильная модель
 * отсеивает неверные варианты эрудицией, которой у ученика нет.
 */
export const FLAG_BASES = ['clue'];
export const BASES = ['skill', 'unsure', 'elimination', ...FLAG_BASES];

/** Только то, что увидит ученик. Ключи, объяснения, source и ссылки на правила не копируются. */
export function blindItem(q) {
  return {
    localId: q.localId,
    type: q.type,
    bodyRu: q.bodyRu,
    bodyKk: q.bodyKk,
    ...(q.options?.length && { options: q.options.map(({ label, textRu, textKk }) => ({ label, textRu, textKk })) }),
    ...(q.figure && { figure: q.figure }),
  };
}

export function blindHash(q) {
  const { localId, ...seen } = blindItem(q);
  return createHash('sha256').update(JSON.stringify(seen)).digest('hex').slice(0, 16);
}

const normal = (v) => String(v ?? '').trim().toLowerCase().replace(/ё/g, 'е').replace(/,/g, '.').replace(/\s+/g, ' ');

export function isCorrect(q, answer) {
  if (q.type === 'FILL_IN') {
    return (q.fillAnswers ?? []).every((a) => {
      const given = answer?.[a.placeholder];
      if (given == null) return false;
      if (a.matchMode === 'REGEXP') {
        try { return new RegExp(`^(?:${a.answer})$`, 'iu').test(String(given).trim()); } catch { return false; }
      }
      if (a.matchMode === 'NUMERIC_TOLERANCE') {
        return Math.abs(Number(normal(given)) - Number(normal(a.answer))) <= (a.tolerance ?? 0);
      }
      return normal(given) === normal(a.answer);
    });
  }
  const key = (q.options ?? []).filter((o) => o.correct).map((o) => o.label).sort().join();
  return [answer].flat().map((x) => String(x).trim().toUpperCase()).sort().join() === key;
}

/** Замечания по пачке: вопрос не проверен в нынешнем виде или угадан без учебника. */
export function blindFindings(questions, record) {
  const found = [];
  for (const q of questions) {
    const hash = blindHash(q);
    const seen = (record?.items ?? []).filter((i) => i.localId === q.localId && i.hash === hash);
    if (!seen.length) found.push({ id: q.localId, code: 'blind_missing', message: 'нет слепой проверки этой редакции (content/tools/blind.js)' });
    const flagged = seen.find((i) => i.correct && FLAG_BASES.includes(i.basis));
    const weak = !flagged && seen.find((i) => i.correct && i.basis === 'elimination');
    if (weak) found.push({ id: q.localId, level: 'warning', code: 'blind_elimination', message: `решён отсевом: ${weak.note ?? ''}` });
    if (flagged) found.push({ id: q.localId, code: 'guessable', message: `угадан без учебника (${flagged.basis}): ${flagged.note ?? ''} — исправить патчем или rejected` });
  }
  return found;
}
