/**
 * Плашка «Что нового» — один раз после обновления, там, куда игрок зайдёт первым:
 * в Центр или сразу в игру (окна делят localStorage, поэтому показ в одном гасит другой).
 * Новичкам не показываем: первый запуск сразу помечает её прочитанной.
 */
export const NEWS_ID = '0.9.39'; // «Учёт» с каталогом и складом (до этого — 0.9.24 про вики)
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
