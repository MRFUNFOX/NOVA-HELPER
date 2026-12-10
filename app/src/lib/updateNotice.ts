// Уведомление в игре о новой версии программы (утверждено 10.12.2026): одна строка сверху по центру
// «Вышло обновление хелпера · 0.9.14». Через минуту после входа в игру, не чаще раза в день —
// если игрок не обновился, напомним на следующий день. Работает в основном окне (Центре).
import { app } from './state.svelte';
import { backend } from './backend';

const KEY = 'nova.updNotice';
const today = () => new Date().toLocaleDateString('sv-SE'); // ГГГГ-ММ-ДД по местному времени

/** Можно ли показать сегодня уведомление об этой версии */
export function noticeDue(version: string, stored: string | null, day: string): boolean {
  return stored !== `${version}|${day}`;
}

let started = false;
export function inGameUpdateNotice() {
  if (started) return;
  started = true;
  let since = 0; // когда игрок вошёл в игру (0 — не в игре)
  const set = (inGame: boolean) => { since = inGame ? since || Date.now() : 0; };
  backend.gameState().then((g) => set(g.inGame)).catch(() => {});
  void backend.on('game-state', (g) => set(!!(g as { inGame?: boolean }).inGame));
  setInterval(() => {
    const u = app.appUpdate;
    if (!u || !since || Date.now() - since < 60_000 || app.appUpdateProgress !== null) return;
    let stored: string | null = null;
    try { stored = localStorage.getItem(KEY); } catch { /* без хранилища — покажем */ }
    if (!noticeDue(u.version, stored, today())) return;
    try { localStorage.setItem(KEY, `${u.version}|${today()}`); } catch { /* не страшно */ }
    void backend.notice('Вышло обновление хелпера', { badge: u.version, icon: 'download', secs: 8 }).catch(() => {});
  }, 15_000);
}
