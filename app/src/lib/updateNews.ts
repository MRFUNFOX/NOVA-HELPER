/**
 * Плашка «Что нового» — один раз после обновления, там, куда игрок зайдёт первым:
 * в Центр или сразу в игру (окна делят localStorage, поэтому показ в одном гасит другой).
 * Новичкам не показываем: первый запуск сразу помечает её прочитанной.
 */
export const NEWS_ID = '0.9.24'; // 0.9.24 была новость про ИИ по вики (функцию убрали в 0.9.26) — старую плашку заново не показываем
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
