/**
 * Пометки статей УК (16.12.2026, просьба владельца): звёздочки перед статьёй «***» — сколько звёзд,
 * «(ФЕДЕРАЛЬНЫЙ)» — к какому виду статья относится. В тексте их не показываем — рисуем отдельно.
 * И реальное время срока: по «Комментариям законодателя» УК Horizon 1 месяц = 3 мин, 1 год = 30 мин,
 * федеральная тюрьма — не дольше 50 мин.
 */
import type { RuleNode } from '@shared/types';

export interface LawMarks {
  /** 0 — пометки нет */
  stars: number;
  /** «Федеральная», «Региональная», «Финансовая» … или null */
  jur: string | null;
  /** Текст без пометок */
  text: string;
}

const STARS = /^\s*(\*{1,5})(?!\*)\s*/;
const JUR = /^\(\s*([А-ЯЁ][А-ЯЁ-]{3,24})\s*\)\s*/;

/** «ФЕДЕРАЛЬНЫЙ» → «Федеральная» (о статье) */
function jurName(w: string): string {
  const s = w.toLowerCase();
  const fem = s.replace(/(ый|ий|ой)$/, (m) => (m === 'ий' ? 'яя' : 'ая'));
  return fem.charAt(0).toUpperCase() + fem.slice(1);
}

/** Пометки только у статей законов; пункты правил не трогаем */
export function lawMarks(node: Pick<RuleNode, 'text' | 'wanted' | 'jurisdiction'>, law = true): LawMarks {
  let text = node.text;
  let stars = node.wanted?.[1] ?? 0;
  let jur = node.jurisdiction ?? null;
  if (!law) return { stars: 0, jur: null, text };
  const m = STARS.exec(text);
  if (m) {
    stars ||= m[1]!.length;
    text = text.slice(m[0].length);
  }
  const j = JUR.exec(text);
  if (j && (m || stars || /^\(\s*(ФЕДЕРАЛЬН|РЕГИОНАЛЬН|ФИНАНСОВ)/.test(text))) {
    jur ??= jurName(j[1]!);
    text = text.slice(j[0].length);
  }
  return { stars, jur, text };
}

export const PRISON_MAX_MIN = 50;
const MONTH = 3;
const YEAR = 30;

/** Срок в месяцах и годах → минуты: «1 год 10 месяцев» → 60 */
function minutes(s: string): number | null {
  let total = 0;
  let found = false;
  for (const m of s.matchAll(/(\d+)\s*(год|года|лет|месяц\p{L}*)/gu)) {
    found = true;
    total += Number(m[1]) * (m[2]!.startsWith('месяц') ? MONTH : YEAR);
  }
  return found ? total : null;
}

/**
 * Реальное время для наказания «… лишения свободы»: «(до 12 мин)», «(30–50 мин)», «(50 мин — больше нельзя)».
 * Только для Horizon: у Mirage и New Era своих правил перевода нет (New Era пишет минуты прямо в статье).
 * null — наказание не о сроке.
 */
export function realTime(raw: string): string | null {
  const t = raw.toLowerCase();
  if (!/лишени\p{L}* свободы/u.test(t)) return null;
  const head = t.split(/лишени/u)[0]!;
  const cap = (n: number) => Math.min(n, PRISON_MAX_MIN);
  const range = /^\s*от\s+(.+?)\s+до\s+(.+)$/u.exec(head);
  if (range) {
    let a = minutes(range[1]!);
    const b = minutes(range[2]!);
    if (b === null) return null;
    // «от 1 до 2 лет»: единица у второго числа
    if (a === null) a = minutes(`${range[1]} ${/мес/u.test(range[2]!) ? 'месяцев' : 'лет'}`);
    if (a === null) return null;
    if (a >= PRISON_MAX_MIN) return `${PRISON_MAX_MIN} мин — больше нельзя`;
    return `${a}–${cap(b)} мин`;
  }
  const n = minutes(head);
  if (n === null) return null;
  if (n > PRISON_MAX_MIN) return `${PRISON_MAX_MIN} мин — больше нельзя`;
  if (/^\s*до\s/u.test(head)) return `до ${n} мин`;
  if (/^\s*от\s/u.test(head)) return `от ${n} мин`;
  return `${n} мин`;
}

const hasStarsCache = new WeakMap<object, boolean>();
/** Документ с пометками-звёздочками (УК): тогда у статей без пометки пишем «Без звёзд» */
export function docHasStars(doc: { children: RuleNode[] }): boolean {
  let v = hasStarsCache.get(doc);
  if (v === undefined) {
    const walk = (ns: RuleNode[]): boolean => ns.some((n) => STARS.test(n.text) || (n.wanted?.[1] ?? 0) > 0 || walk(n.children));
    v = walk(doc.children);
    hasStarsCache.set(doc, v);
  }
  return v;
}
