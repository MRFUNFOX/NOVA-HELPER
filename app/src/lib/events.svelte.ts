// Что игрок выбрал в «Мероприятиях»: за сколько минут напоминать о каждом и нужен ли звук.
import { LEADS } from './events';

const KEY = 'nova.events';
type Saved = { on: Record<string, number[]>; sound: boolean };
function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '') as Partial<Saved>;
    return { on: v.on && typeof v.on === 'object' ? v.on : {}, sound: v.sound !== false };
  } catch { return { on: {}, sound: true }; }
}

class Events {
  private s = $state<Saved>(load());
  constructor() { if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY) this.s = load(); }); }
  get sound() { return this.s.sound; }
  leads(id: string): number[] { return this.s.on[id] ?? []; }
  toggle(id: string, m: number) {
    const cur = this.leads(id);
    this.s.on[id] = LEADS.filter((x) => (x === m ? !cur.includes(x) : cur.includes(x)));
    this.save();
  }
  toggleAll(id: string) { this.s.on[id] = this.leads(id).length ? [] : [...LEADS]; this.save(); }
  setSound(v: boolean) { this.s.sound = v; this.save(); }
  private save() { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* приватный режим */ } }
}
export const events = new Events();
