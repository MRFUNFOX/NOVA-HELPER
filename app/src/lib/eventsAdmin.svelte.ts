// Что команда выключила в «Мероприятиях». Хранит наш хостинг (stats-server/events.php), менять может только Dev.
// Игроки получают изменения не отсюда: робот на GitHub вписывает их в подписанное расписание.
import { learn } from './learn.svelte';

const URL_EV = (() => {
  try { return new URLSearchParams(location.search).get('eventsapi') || 'https://mihail.ee/stats/events.php'; } catch { return 'https://mihail.ee/stats/events.php'; }
})();

/** Время — миллисекунды. from нет — уже выключено, to нет — пока не включат. on — до этого момента пауза с вики снята */
export interface Over { off?: true; from?: number; to?: number; why?: string; on?: number }
interface State { rev: number; freeze: string | null; over: Record<string, Over>; hidden: string[]; started?: boolean }

class EventsAdmin {
  private s = $state<State | null>(null);
  private busy = $state(false);
  error = $state('');
  /** Сохранено, но робот не запустился сразу */
  slow = $state(false);
  get wiki() { return !this.s?.freeze; }
  get over() { return this.s?.over ?? {}; }
  get hidden() { return this.s?.hidden ?? []; }
  /** Пока не знаем, что на сервере, менять нельзя */
  get locked() { return this.busy || !this.s; }

  private async call(body?: unknown): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true; this.error = '';
    try {
      const r = await fetch(URL_EV, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: body ? { Authorization: `Bearer ${learn.bearer ?? ''}`, 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
      const v = (await r.json().catch(() => null)) as (State & { error?: string }) | null;
      if (r.ok && v && Number.isInteger(v.rev)) { this.s = v; this.slow = v.started === false; return true; }
      this.error = r.status === 401 ? 'Вход в «Управление» устарел. Войдите заново.' : r.status === 403 ? 'Менять мероприятия может только Dev.' : v?.error === 'time' ? 'Проверьте дату и время: срок уже прошёл или начало позже конца.' : 'Сервер не ответил, ничего не изменилось.';
    } catch { this.error = 'Нет связи с сервером, ничего не изменилось.'; } finally { this.busy = false; }
    return false;
  }
  load() { return this.call(); }
  setWiki(v: boolean) { return this.call({ op: 'wiki', value: v }); }
  hide(text: string) { return this.call({ op: 'hide', text }); }
  turnOff(id: string, o: Pick<Over, 'from' | 'to' | 'why'>) { return this.call({ op: 'off', id, ...o }); }
  /** until — конец паузы с вики, если её снимают вручную */
  turnOn(id: string, until?: number) { return this.call({ op: 'on', id, until }); }
}
export const eventsAdmin = new EventsAdmin();
