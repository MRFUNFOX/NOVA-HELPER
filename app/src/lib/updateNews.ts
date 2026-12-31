/**
 * Плашка «Что нового» — один раз после обновления, там, куда игрок зайдёт первым:
 * в Центр или сразу в игру (окна делят localStorage, поэтому показ в одном гасит другой).
 * Новичкам не показываем: первый запуск сразу помечает её прочитанной.
 */
export const NEWS_ID = '0.9.72'; // раздел «Мероприятия» (до этого — 0.9.62 «Недвижимость», 0.9.52 правила и законы, 0.9.48 «Объявления», 0.9.39 «Учёт», 0.9.24 вики)
const KEY = 'nova.newsSeen';

export function newsSeen(): boolean {
  try {
    return localStorage.getItem(KEY) === NEWS_ID;
  } catch {
    return true;
  }
}

export function markNewsSeen() {
  try {
    localStorage.setItem(KEY, NEWS_ID);
  } catch {
    /* хранилище недоступно — покажем ещё раз, не страшно */
  }
}
