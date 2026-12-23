/**
 * Анонимная статистика для будущих улучшений. Отправляется, только если игрок разрешил.
 * Что уходит: название события и пара чисел или слов (см. вызовы track и stat в state.svelte.ts
 * и Pins.svelte). Ники, ключи,
 * тексты вопросов помощнику и IP не отправляются.
 */
import { backend } from './backend';
import { app } from './state.svelte';

/** Разрешил ли игрок статистику. В окнах поверх игры настройки могут быть ещё не прочитаны — спрашиваем сами */
let allowed: Promise<boolean> | null = null;
function permitted(): Promise<boolean> {
  if (app.settings) return Promise.resolve(app.settings.analytics === true);
  allowed ??= backend.getSettings().then((s) => s.analytics === true).catch(() => false);
  return allowed;
}

export function track(name: string, props?: Record<string, string | number>) {
  void permitted().then((ok) => {
    if (ok) backend.stat(name, props).catch(() => { /* статистика не важнее работы программы */ });
  });
}

/**
 * Какими разделами пользуются (02.12.2026: владелец хочет видеть, чем игроки пользуются чаще всего).
 * Событие «feature» уходит раз в день на каждый раздел, которым игрок пользовался, — в Aptabase это один
 * список «раздел → сколько игроков». Раз в день, а не на каждое нажатие: бесплатный лимит — 20 000 событий
 * в месяц. Окна программы делят отметку через localStorage, поэтому из меню в игре не придёт второй раз.
 */
export type Feature =
  | 'Правила' | 'Законы' | 'Поиск' | 'Что изменилось' | 'Скупщики' | 'Калькулятор' | 'ИИ-помощник'
  | 'Вопрос голосом в игре' | 'Меню в игре' | 'Окна поверх игры' | 'Настройки'
  | 'Обновления' | 'Плагины' | 'Управление' | 'Вики';
const USED = 'nova.usedToday';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
export function used(name: Feature) {
  let st: { day: string; names: string[] } = { day: '', names: [] };
  try { st = JSON.parse(localStorage.getItem(USED) || 'null') ?? st; } catch { /* без памяти — отправим, не страшно */ }
  const day = today();
  if (st.day !== day) st = { day, names: [] };
  if (st.names.includes(name)) return;
  st.names.push(name);
  try { localStorage.setItem(USED, JSON.stringify(st)); } catch { /* без памяти */ }
  track('feature', { name });
}

/**
 * Ошибки: событие «error» с видом ошибки, окном и коротким текстом. Пути с именем пользователя Windows
 * вырезаются. Одна и та же ошибка — один раз за запуск, всего не больше 15 за запуск окна.
 */
let where = 'Окно программы';
const sent = new Set<string>();
const clean = (m: string) => m
  .replace(/[a-z]:\\users\\[^\\\s]+/gi, 'C:\\Users\\…')
  .replace(/\/(home|Users)\/[^/\s]+/g, '/$1/…')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 160);
export function reportError(kind: string, message: unknown) {
  const msg = clean(String((message as Error)?.message ?? message ?? ''));
  const key = `${kind}|${msg}`;
  if (sent.has(key) || sent.size >= 15) return;
  sent.add(key);
  track('error', { kind, where, message: msg });
}

/** Сбои программы в этом окне (неперехваченные ошибки). `place` — как окно называется в статистике */
export function trackErrors(place = 'Окно программы') {
  where = place;
  // «ResizeObserver loop …» — безвредное предупреждение браузера (наблюдатель размера не успел за один кадр), не сбой
  window.addEventListener('error', (e) => { if (!/^ResizeObserver loop/.test(e.message ?? '')) reportError('Сбой программы', e.message || e.error); });
  window.addEventListener('unhandledrejection', (e) => reportError('Сбой программы', e.reason));
}

/** Поиск, который ничего не нашёл — по одному разу на запрос за запуск */
const empty = new Set<string>();
export function trackEmptySearch(section: string, query: string) {
  const q = query.trim().toLowerCase().slice(0, 60);
  if (q.length < 2 || empty.has(q)) return;
  empty.add(q);
  track('search_empty', { section, query: q });
}

/** Причина ошибки помощника — коротким словом, без текста ошибки */
export function errorKind(e: string) {
  if (/лимит/i.test(e)) return 'limit';
  if (/стран|Forbidden|недоступен/i.test(e)) return 'country';
  if (/долго не отвечает/i.test(e)) return 'timeout';
  if (/интернет|связаться/i.test(e)) return 'network';
  if (/Ключ не подходит/i.test(e)) return 'bad_key';
  return 'other';
}
