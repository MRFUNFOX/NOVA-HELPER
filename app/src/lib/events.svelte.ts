// Что игрок выбрал в «Мероприятиях»: за сколько минут напоминать о каждом и нужен ли звук.
// Хранит программа (events.rs): по этому выбору она и напоминает, даже когда окно закрыто.
import { backend, type EventsSaved } from './backend';
import { BUILTIN, LEADS, type Schedule } from './events';

class Events {
  private s = $state<EventsSaved>({ on: {}, sound: true, volume: 70 });
  private plan = $state.raw<Schedule>(BUILTIN);
  constructor() {
    if (typeof window === 'undefined') return;
    // Свежее расписание с вики: программа проверяет его сама и сообщает, когда оно поменялось
    const take = (v: unknown) => { if (v) this.plan = v as Schedule; };
    void backend.eventsSchedule().then(take).catch(() => {});
    void backend.on('events-schedule', take).catch(() => {});
    void backend.eventsGet().then((v) => (this.s = v)).catch(() => {});
    // Поменяли в другом окне (Центр ↔ меню в игре)
    void backend.on('events-changed', (v) => (this.s = v as EventsSaved)).catch(() => {});
  }
  /** Действующее расписание */
  get list() { return this.plan.events; }
  get notices() { return this.plan.notices ?? []; }
  /** Дата последней учтённой записи вики */
  get upTo() { return this.plan.upTo; }
  get sound() { return this.s.sound && this.s.volume > 0; }
  get volume() { return this.s.volume; }
  leads(id: string): number[] { return this.s.on[id] ?? []; }
  toggle(id: string, m: number) {
    const cur = this.leads(id);
    this.s.on[id] = LEADS.filter((x) => (x === m ? !cur.includes(x) : cur.includes(x)));
    this.save();
  }
  toggleAll(id: string) { this.s.on[id] = this.leads(id).length ? [] : [...LEADS]; this.save(); }
  setSound(v: boolean) { this.s.sound = v; if (v && !this.s.volume) this.s.volume = 70; this.save(); }
  /** Ползунок двигают — только показываем; отпустили (done) — сохраняем и даём послушать */
  setVolume(v: number, done = false) {
    this.s.volume = v;
    if (v) this.s.sound = true;
    if (done) void this.save().then(() => (v ? backend.eventsSound() : undefined)).catch(() => {});
  }
  private save() { return backend.eventsSave($state.snapshot(this.s)).catch((e) => console.error('Мероприятия: не сохранилось', e)); }
}
export const events = new Events();
