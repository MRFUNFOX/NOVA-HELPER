/**
 * Закреплённые пункты поверх игры: что храним о каждом окне и как собираем его из пункта правил.
 * Текст пункта собирает главное окно, раскладку (место, ширину, фон, шрифт, замок) — слой окон.
 */
import type { RuleNode } from '@shared/types';
import type { Entry } from './search';
import type { BuyerPinData } from './prices';
import type { Period } from './calc';
import { nodeBadge } from './search';
import { docHasStars, lawMarks } from './lawmarks';

export interface Pin {
  /** Уникальный ключ окна: документ + пункт */
  key: string;
  docId: string;
  nodeId: string;
  /** «4.1» или «ст. 6.2 ч. 1» */
  badge: string;
  /** Короткое название документа */
  doc: string;
  law: boolean;
  /** Текст пункта; подпункты — отдельными строками */
  text: string;
  punish: string[];
  /** Статья УК: звёзды (0 — без звёзд; нет — не показывать) и вид статьи */
  stars?: number;
  jur?: string;
  /** Окно скупщика (цены товара), калькулятора или закреплённый ответ помощника (вопрос голосом в игре) — вместо пункта правил */
  kind?: 'buyer' | 'calc' | 'answer';
  buyer?: BuyerPinData;
  calc?: CalcPinData;
  // ── раскладка ──
  x?: number;
  y?: number;
  /** Ширина, пиксели */
  w?: number;
  /** Непрозрачность фона, 0–100 */
  bg?: number;
  /** Размер шрифта, пиксели */
  font?: number;
  locked?: boolean;
}

/** Окно калькулятора: что показывать, из какого профиля и за какой период (данные окно берёт само) */
export interface CalcPinData {
  type: 'sum' | 'list' | 'cats' | 'chart';
  prof: string;
  period: Period;
}

export const PIN_LIMIT = 8;
/** Окон калькулятора — отдельно от правил и скупщиков */
export const CALC_LIMIT = 8;
export const CALC_W = 320;
export const calcPinKey = (d: CalcPinData) => `calc:${d.type}:${d.prof}:${d.type === 'list' ? '' : d.period}`;
/** Окон скупщика — отдельно от пунктов правил */
export const BUYER_LIMIT = 8;
/** Ширина окна скупщика по умолчанию (продукты — по содержимому) */
export const BUYER_W = 230;
export const PIN_W = { min: 220, max: 640, default: 330 };
export const PIN_FONT = { min: 11, max: 20, default: 14 };
export const PIN_BG_DEFAULT = 55;

function badgeOf(e: Entry): string {
  const law = e.doc.scope === 'server';
  return e.article ? `ст. ${e.article} ч. ${e.node.number}` : nodeBadge(e.node, law) || '§';
}

/** Подпункты одной строкой каждый: «а) …», «4.1.1 …» */
function childLines(n: RuleNode, law: boolean): string[] {
  return n.children
    .filter((c) => c.text.trim())
    .map((c) => {
      const b = nodeBadge(c, law);
      return b ? `${b} ${c.text.trim()}` : c.text.trim();
    });
}

/** Пункты, которые можно закрепить: с текстом, не целые разделы и главы */
export function pinnable(n: RuleNode): boolean {
  return !!n.text.trim() && n.kind !== 'section' && n.kind !== 'chapter' && !(n.kind === 'heading' && n.children.length > 0);
}

/** `doc` — короткое название документа (shortTitle из state) */
export function pinFrom(e: Entry, doc: string): Pin {
  const law = e.doc.scope === 'server';
  const marks = lawMarks(e.node, law);
  const text = [marks.text.trim(), ...childLines(e.node, law)].filter(Boolean).join('\n');
  const withStars = law && e.node.punishments.length > 0 && docHasStars(e.doc);
  return {
    key: `${e.doc.id}#${e.node.id}`,
    docId: e.doc.id,
    nodeId: e.node.id,
    badge: badgeOf(e),
    doc,
    law,
    text,
    punish: e.node.punishments.map((p) => p.raw),
    ...(withStars ? { stars: marks.stars } : {}),
    ...(marks.jur ? { jur: marks.jur } : {}),
  };
}

/** Тексты закреплённых пунктов поменялись? (раскладку не сравниваем) */
export function sameContent(a: Pin, b: Pin) {
  return a.badge === b.badge && a.doc === b.doc && a.text === b.text && a.punish.join('|') === b.punish.join('|') && a.stars === b.stars && a.jur === b.jur;
}
