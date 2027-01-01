/**
 * Закреплённые пункты поверх игры: что храним о каждом окне и как собираем его из пункта правил.
 * Текст пункта собирает главное окно, раскладку (место, ширину, фон, шрифт, замок) — слой окон.
 */
import type { RuleNode } from '@shared/types';
import type { Entry } from './search';
import type { BuyerPinData } from './prices';
import type { Period } from './calc';
import { nodeBadge, tameCaps } from './search';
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
  /** Откуда пункт, мелкой строкой сверху: «Семьи › Общие правила семейных неофиц. орг.», «Об оружии › Гл. V …» */
  path?: string;
  /** Раздел или статья рядом с номером: «Порядок создания неофициальной организации», «Использование и хранение…» */
  title?: string;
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
  /** Окно временно скрыто (не рисуется поверх игры), но остаётся в списке «Мои окна» — вернуть можно глазом или общей кнопкой */
  hidden?: boolean;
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

/** Цепочка предков пункта в документе (без самого пункта) */
function ancestors(nodes: RuleNode[], id: string, trail: RuleNode[] = []): RuleNode[] | undefined {
  for (const n of nodes) {
    if (n.id === id) return trail;
    const r = ancestors(n.children, id, [...trail, n]);
    if (r) return r;
  }
  return undefined;
}

const firstLine = (t: string) => tameCaps((t.split('\n')[0] ?? '').replace(/\s*:\s*$/, '').trim());

/** Длинные слова в названиях — сокращённо, чтобы строка пути влезала в окно */
export function abbr(s: string, max = 26): string {
  if (s.length <= max) return s;
  return s
    .replace(/неофициальн[а-яё]*/gi, (w) => (w[0] === 'Н' ? 'Неофиц.' : 'неофиц.'))
    .replace(/государственн[а-яё]*/gi, (w) => (w[0] === 'Г' ? 'Гос.' : 'гос.'))
    .replace(/организаци[а-яё]*/gi, (w) => (w[0] === 'О' ? 'Орг.' : 'орг.'))
    .replace(/специальн[а-яё]*\s+средств[а-яё]*/gi, (w) => (w[0] === 'С' ? 'Спецсредства' : 'спецсредства'));
}

/** Ведомства: полное название (и с сокращением в скобках) → сокращение, как говорят игроки */
const ORGS: [RegExp, string][] = ([
  ['National Guard', 'NG'], ['Los Santos Police Department', 'LSPD'], ['San Andreas Highway Patrol', 'SAHP'],
  ['Federal Investigation Bureau', 'FIB'], ['Emergency Medical Service', 'EMS'], ['United States Secret Service', 'USSS'],
] as const).map(([name, short]) => [new RegExp(`(?:${short}\\s+)?${name}(?:\\s*[[(]${short}[\\])])?`, 'gi'), short]);
const KODEKS: [RegExp, string][] = [
  [/^Уголовный кодекс/i, 'УК'], [/^Административный кодекс/i, 'АК'], [/^Процессуальный кодекс/i, 'ПК'],
  [/^Дорожный кодекс/i, 'ДК'], [/^Трудовой кодекс/i, 'ТК'], [/^Этический кодекс/i, 'ЭК'],
];
const SEP = ' › ';

/**
 * Путь закреплённого пункта от полного к самому короткому. Окно берёт первый, который влезает в строку
 * (владелец, 01.01.2027: длинную цепочку сокращать, а не обрезать): ведомства — LSPD, NG; без «Закон»;
 * затем без названий глав («Гл. I»); затем кодексы — УК, АК; в правилах — без раздела меню.
 */
export function pathSteps(path: string): string[] {
  const steps = [path];
  let parts = path.split(SEP);
  const next = (f: (s: string, i: number) => string) => {
    parts = parts.map(f);
    const v = parts.join(SEP);
    if (v !== steps.at(-1)) steps.push(v);
  };
  next((s) => {
    for (const [re, short] of ORGS) s = s.replace(re, short);
    s = s.replace(/^(?:Конституционный )?Закон (?=об? )/i, '').replace(/\s+штата\s+(?:San[\s-]*Andreas|Сан-Андреас)/gi, '');
    return abbr(s.charAt(0).toUpperCase() + s.slice(1), 0);
  });
  next((s, i) => (i ? s.replace(/^((?:Гл\.|Ст\.|Часть|Раздел)\s+[\dIVXLC.]+)\s.*$/, '$1') : s));
  next((s) => KODEKS.reduce((t, [re, short]) => t.replace(re, short), s));
  if (parts.length > 1 && !/^(?:Гл\.|Ст\.|Часть|Раздел)\s/.test(parts.at(-1)!)) { parts = parts.slice(-1); steps.push(parts[0]!); }
  return steps;
}

/** `doc` — короткое название документа (shortTitle из state), `group` — раздел меню («Семьи», «Кодексы») */
export function pinFrom(e: Entry, doc: string, group = ''): Pin {
  const law = e.doc.scope === 'server';
  const marks = lawMarks(e.node, law);
  const up = ancestors(e.doc.children, e.node.id) ?? [];
  // Статья с частями: её первая строка — название, оно уходит в заголовок окна
  const titledArticle = e.node.kind === 'article' && e.node.children.length > 0 && !e.node.text.includes('\n');
  const article = [...up].reverse().find((n) => n.kind === 'article');
  const chapter = [...up].reverse().find((n) => n.kind === 'chapter' || n.kind === 'section');
  const heading = [...up].reverse().find((n) => n.kind === 'heading' || n.kind === 'section' || n.kind === 'chapter');
  let title = '';
  const path: string[] = [];
  if (law) {
    // «Законы» не пишем: законы и так отличаются от правил жёлтым номером
    path.push(abbr(doc, 30));
    if (chapter) path.push(abbr(`${chapter.label === 'Статья' ? 'Ст.' : chapter.kind === 'chapter' ? 'Гл.' : (chapter.label ?? 'Раздел')} ${chapter.number ?? ''} ${firstLine(chapter.text)}`.replace(/\s+/g, ' ').trim(), 30));
    title = titledArticle ? firstLine(e.node.text) : article ? firstLine(article.text) : '';
  } else {
    // «Общие правила › Общие правила проекта» — группа повторяет начало названия, её не пишем
    if (group && !doc.toLowerCase().startsWith(group.toLowerCase())) path.push(group);
    path.push(abbr(doc));
    title = heading ? firstLine(heading.text) : '';
  }
  const own = titledArticle ? '' : marks.text.trim();
  const text = [own, ...childLines(e.node, law)].filter(Boolean).join('\n');
  const withStars = law && e.node.punishments.length > 0 && docHasStars(e.doc);
  return {
    key: `${e.doc.id}#${e.node.id}`,
    docId: e.doc.id,
    nodeId: e.node.id,
    badge: badgeOf(e),
    doc,
    path: path.join(' › '),
    ...(title ? { title } : {}),
    law,
    text,
    punish: e.node.punishments.map((p) => p.raw),
    ...(withStars ? { stars: marks.stars } : {}),
    ...(marks.jur ? { jur: marks.jur } : {}),
  };
}

/** Тексты закреплённых пунктов поменялись? (раскладку не сравниваем) */
export function sameContent(a: Pin, b: Pin) {
  return a.badge === b.badge && a.doc === b.doc && a.path === b.path && a.title === b.title && a.text === b.text && a.punish.join('|') === b.punish.join('|') && a.stars === b.stars && a.jur === b.jur;
}
