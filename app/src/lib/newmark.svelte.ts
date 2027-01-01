// Метка NEW у новых разделов: горит, пока игрок ни разу не открыл раздел, но не дольше двух недель с выхода.
// Чтобы пометить новое — добавьте сюда id раздела и дату выпуска.
const KEY = 'nova.newSeen';
const DAYS = 14;
export const NEW_SINCE: Record<string, string> = { calc: '2026-12-17', ads: '2026-12-19', houses: '2026-12-25', events: '2026-12-31', zones: '2027-01-01' };

function load(): Record<string, true> {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
const seen = $state<{ v: Record<string, true> }>({ v: load() });
// Центр и окна в игре — разные окна: узнаём, что раздел открыли в другом
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY) seen.v = load(); });

export function isNew(id: string): boolean {
  const d = NEW_SINCE[id];
  return !!d && !seen.v[id] && Date.now() - Date.parse(d) < DAYS * 86400e3;
}
export function markSeen(id: string) {
  if (!NEW_SINCE[id] || seen.v[id]) return;
  seen.v = { ...seen.v, [id]: true };
  try { localStorage.setItem(KEY, JSON.stringify(seen.v)); } catch { /* приватный режим */ }
}
