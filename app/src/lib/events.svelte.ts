// Что игрок выбрал в «Мероприятиях»: за сколько минут напоминать о каждом и нужен ли звук.
// Хранит программа (events.rs): по этому выбору она и напоминает, даже когда окно закрыто.
import { backend, type EventsSaved } from './backend';
import { LEADS } from './events';

class Events {
  private s = $state<EventsSaved>({ on: {}, sound: true });
  constructor() {
    if (typeof window === 'undefined') return;
    void backend.eventsGet().then((v) => (this.s = v)).catch(() => {});
    // Поменяли в другом окне (Центр ↔ меню в игре)
    void backend.on('events-changed', (v) => (this.s = v as EventsSaved)).catch(() => {});
  }
  get sound() { return this.s.sound; }
  leads(id: string): number[] { return this.s.on[id] ?? []; }
  toggle(id: string, m: number) {
    const cur = this.leads(id);
    this.s.on[id] = LEADS.filter((x) => (x === m ? !cur.includes(x) : cur.includes(x)));
    this.save();
  }
  toggleAll(id: string) { this.s.on[id] = this.leads(id).length ? [] : [...LEADS]; this.save(); }
  setSound(v: boolean) { this.s.sound = v; this.save(); }
  private save() { void backend.eventsSave($state.snapshot(this.s)).catch((e) => console.error('Мероприятия: не сохранилось', e)); }
}
export const events = new Events();
