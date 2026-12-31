// Что команда выключила в «Мероприятиях». Макет: хранится только в этом окне, на сервер не уходит.
/** Время — миллисекунды. from нет — уже выключено, to нет — пока не включат. on — включено вопреки паузе с вики */
export interface Over { off?: true; from?: number; to?: number; why?: string; on?: true }
class EventsAdmin {
  wiki = $state(true);
  over = $state<Record<string, Over>>({});
  hidden = $state<string[]>([]);
  busy = $state(false);
  error = $state('');
  setWiki(v: boolean) { this.wiki = v; }
  hide(text: string) { this.hidden.push(text); }
  turnOff(id: string, o: Omit<Over, 'off' | 'on'>) { this.over[id] = { off: true, ...o }; }
  /** force — вики поставила паузу, а команда включает вопреки ей */
  turnOn(id: string, force: boolean) { if (force) this.over[id] = { on: true }; else delete this.over[id]; }
}
export const eventsAdmin = new EventsAdmin();
