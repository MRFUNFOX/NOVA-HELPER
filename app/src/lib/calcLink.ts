// Старые записи «Учёта» без предмета: после обновления со складом их предлагают привязать к каталогу (один раз).
import type { Entry, Profile } from './calc';

export const LINK_KEY = 'nova.calcLinkAsk';
/** Старая запись, которую есть смысл привязать: с деньгами, с текстом, без предмета */
// Категории, где предметов не бывает (зарплата, аренда, бензин…) — такие записи не предлагаем
const NO_ITEMS = new Set(['Работа', 'Бизнес', 'Казино', 'Аренда', 'Штраф', 'Бензин']);
export const linkable = (e: Entry) => e.k !== 'mov' && !e.it && !!e.note?.trim() && !NO_ITEMS.has(e.cat);
export const toLink = (ps: Profile[]) => ps.flatMap((p) => p.entries.filter(linkable).map((e) => ({ prof: p, e })));
export function askedLink(): boolean { try { return localStorage.getItem(LINK_KEY) === 'done'; } catch { return true; } }
export function doneLink() { try { localStorage.setItem(LINK_KEY, 'done'); } catch { /* приватный режим */ } }
/** «Позже» — до следующего запуска программы */
export const linkSession = { later: false, shown: false };
