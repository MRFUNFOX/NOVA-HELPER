/**
 * Блокнот: заметки и напоминания игрока (идея владельца 03.12.2026 — «как Notes на Android» + напоминания).
 *
 * Всё хранится только на компьютере игрока (localStorage) и общее для всех окон программы:
 * заметку, написанную в меню поверх игры, сразу видно в большом окне, и наоборот (событие storage).
 *
 * Заметка — текст или список с галочками; цвет; «сверху» — важные первыми; «поверх игры» — висит окном.
 * Напоминание — через N минут, на время или каждый день; в игре — плашка поверх игры со звуком.
 */

import type { IconName } from './components/Icon.svelte';

export type NoteColor = 'none' | 'yellow' | 'green' | 'blue' | 'purple' | 'red' | 'orange';

export const NOTE_COLORS: { id: NoteColor; label: string; hex: string; paper: string }[] = [
  { id: 'none', label: 'Без цвета', hex: '#3a3c42', paper: '#2a2b30' },
  { id: 'yellow', label: 'Жёлтый', hex: '#ffc300', paper: '#ffe17a' },
  { id: 'orange', label: 'Оранжевый', hex: '#ff8f3d', paper: '#ffbf85' },
  { id: 'red', label: 'Красный', hex: '#ff6b6b', paper: '#ffa3a3' },
  { id: 'purple', label: 'Фиолетовый', hex: '#b48cff', paper: '#d2bdff' },
  { id: 'blue', label: 'Синий', hex: '#5fb0ff', paper: '#a6d4ff' },
  { id: 'green', label: 'Зелёный', hex: '#4fd18b', paper: '#a3e9bf' },
];
export const colorHex = (c: NoteColor) => NOTE_COLORS.find((x) => x.id === c)?.hex ?? '#3a3c42';
/** Цвет «бумаги» для вида «Стикеры» */
export const paperHex = (c: NoteColor) => NOTE_COLORS.find((x) => x.id === c)?.paper ?? '#2a2b30';

/** Темы заметок — по жизни в NOVA (03.12.2026: «ближе к нашей тематике»). Тема задаёт цвет и значок. */
export type NoteTag = 'personal' | 'cars' | 'house' | 'money' | 'org' | 'people';
export const TAGS: { id: NoteTag; label: string; icon: IconName; color: NoteColor }[] = [
  { id: 'personal', label: 'Личное', icon: 'note', color: 'yellow' },
  { id: 'cars', label: 'Машины', icon: 'car', color: 'blue' },
  { id: 'house', label: 'Недвижимость', icon: 'home', color: 'purple' },
  { id: 'money', label: 'Деньги', icon: 'coin', color: 'green' },
  { id: 'org', label: 'Семья и фракция', icon: 'users', color: 'red' },
  { id: 'people', label: 'Контакты', icon: 'idcard', color: 'orange' },
];
export const tagOf = (n: { tag?: NoteTag }) => TAGS.find((t) => t.id === n.tag) ?? TAGS[0]!;

/** Форматы, которые игрок ставит сам: выделил текст → меню (03.12.2026: «небольшое меню, где можно выбрать
 *  форматирование» — номера машин и телефонов на NOVA бывают разные, угадывать их ненадёжно).
 *  В тексте заметки хранится как ⟦plate|NV 4821⟧. Деньги ($…) и ники Имя_Фамилия подсвечиваются и сами. */
export type Fmt = 'plate' | 'phone' | 'money' | 'nick';
export const FORMATS: { id: Fmt; label: string; icon: IconName }[] = [
  { id: 'plate', label: 'Номер', icon: 'car' },
  { id: 'phone', label: 'Телефон', icon: 'phone' },
  { id: 'money', label: 'Сумма', icon: 'coin' },
  { id: 'nick', label: 'Ник', icon: 'idcard' },
];
export type Piece = { t: 'text' | Fmt; v: string; marked?: boolean };
const SMART = /⟦(plate|phone|money|nick)\|([^⟧]*)⟧|(\$\s?\d[\d\s.,]*\d|\$\d)|(\b[A-Z][a-z]+_[A-Z][a-z]+\b)/g;
export function pieces(s: string): Piece[] {
  const out: Piece[] = [];
  let last = 0;
  for (const m of s.matchAll(SMART)) {
    if (m.index! > last) out.push({ t: 'text', v: s.slice(last, m.index) });
    if (m[1]) out.push({ t: m[1] as Fmt, v: m[2]!, marked: true });
    else out.push({ t: m[3] ? 'money' : 'nick', v: m[0].trim() });
    last = m.index! + m[0].length;
  }
  if (last < s.length) out.push({ t: 'text', v: s.slice(last) });
  return out;
}
/** Текст без разметки — для поиска и превью */
export const plain = (s: string) => s.replace(/⟦\w+\|([^⟧]*)⟧/g, '$1');

export interface CheckItem { id: string; text: string; done: boolean }

export interface Note {
  id: string;
  title: string;
  /** Обычная заметка — text; список — items */
  kind: 'text' | 'list';
  text: string;
  items: CheckItem[];
  color: NoteColor;
  /** Тема (цвет и значок берутся из неё) */
  tag?: NoteTag;
  /** Закреплена сверху списка */
  top: boolean;
  /** Висит окном поверх игры */
  overGame: boolean;
  updated: number;
}

export type ReminderKind = 'in' | 'at' | 'daily';

export interface Reminder {
  id: string;
  text: string;
  kind: ReminderKind;
  /** «Через N минут» */
  minutes?: number;
  /** «На время» и «каждый день»: ЧЧ:ММ */
  time?: string;
  /** Время указано по Москве (игровые события NOVA — по МСК) */
  msk?: boolean;
  /** Когда сработает, мс */
  next: number;
  /** С какого момента идёт отсчёт — для полоски «сколько осталось» */
  start?: number;
  on: boolean;
  /** Разовое уже сработало */
  fired?: boolean;
}

/** Готовые напоминания под частые игровые таймеры (по логу изменений NOVA, не по памятке администратора) */
export const TEMPLATES: { label: string; icon: IconName; text: string; kind: ReminderKind; minutes?: number; time?: string; msk?: boolean }[] = [
  { label: 'Инвестиции', icon: 'coin', text: 'Забрать инвестиции', kind: 'in', minutes: 180 },
  { label: 'Ограбление магазина', icon: 'mask', text: 'Магазин снова можно ограбить', kind: 'in', minutes: 60 },
  { label: 'Самореанимация', icon: 'shield', text: 'Самореанимация снова доступна', kind: 'in', minutes: 60 },
  { label: 'Задания пропуска', icon: 'calendar', text: 'Новые ежедневные задания пропуска', kind: 'daily', time: '04:00', msk: true },
  { label: 'Мероприятие семьи', icon: 'users', text: 'Мероприятие семьи', kind: 'at', time: '20:00', msk: true },
];

const NOTES = 'nova.notes';
const REMINDERS = 'nova.reminders';
/** Сработавшие и ещё не закрытые — их показывает окно плашки (общий ключ для всех окон) */
export const RINGING = 'nova.ringing';
export type Ringing = Reminder & { missedAt?: number };

const read = <T,>(key: string, fallback: T): T => {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
};
const write = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* не страшно */ } };
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** Смещение Москвы от UTC — +3 круглый год */
const MSK = 3 * 60;

/** Ближайший момент ЧЧ:ММ (по местному времени или по Москве), не раньше from */
export function nextAt(time: string, msk = false, from = Date.now()): number {
  const [h, m] = time.split(':').map(Number) as [number, number];
  const d = new Date(from);
  let t: number;
  if (msk) {
    // Полночь по Москве сегодня + ЧЧ:ММ, переведённые в UTC
    const mskNow = new Date(from + MSK * 60e3);
    t = Date.UTC(mskNow.getUTCFullYear(), mskNow.getUTCMonth(), mskNow.getUTCDate(), h, m) - MSK * 60e3;
  } else {
    t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
  }
  while (t <= from) t += 24 * 3600e3;
  return t;
}

/** «через 2 ч 15 мин», «через 40 с» */
export function leftText(ms: number): string {
  if (ms <= 0) return 'сейчас';
  const s = Math.round(ms / 1000);
  if (s < 60) return `через ${s} с`;
  const min = Math.round(s / 60);
  if (min < 60) return `через ${min} мин`;
  const h = Math.floor(min / 60), mm = min % 60;
  return `через ${h} ч${mm ? ` ${mm} мин` : ''}`;
}

/** Местное время срабатывания: «в 21:00», «завтра в 02:00» */
export function whenText(at: number, now = Date.now()): string {
  const d = new Date(at);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(new Date(now))) / 864e5);
  return diff === 0 ? `в ${hm}` : diff === 1 ? `завтра в ${hm}` : `${d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} в ${hm}`;
}

/** «сегодня, 22:40», «вчера», «2 декабря» */
export function agoText(at: number, now = Date.now()): string {
  const d = new Date(at), n = new Date(now);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(n) - day(d)) / 864e5);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return diff === 0 ? `сегодня, ${hm}` : diff === 1 ? `вчера, ${hm}` : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

class Notebook {
  notes = $state<Note[]>(read(NOTES, []));
  reminders = $state<Reminder[]>(read(REMINDERS, []));
  now = $state(Date.now());
  /** Сработавшие напоминания, которые сейчас показаны */
  ringing = $state<Ringing[]>(read(RINGING, []));
  /** Главное окно: что делать, когда сработало (показать окно плашки) */
  onRing: ((list: Ringing[]) => void) | null = null;

  sorted = $derived([...this.notes].sort((a, b) => Number(b.top) - Number(a.top) || b.updated - a.updated));
  upcoming = $derived([...this.reminders].sort((a, b) => Number(b.on && !b.fired) - Number(a.on && !a.fired) || a.next - b.next));

  private started = false;

  /** Запустить часы (главное окно); остальные окна только видят изменения */
  start(ring = false) {
    if (this.started) return;
    this.started = true;
    addEventListener('storage', (e) => {
      if (e.key === NOTES) this.notes = read(NOTES, []);
      if (e.key === REMINDERS) this.reminders = read(REMINDERS, []);
      if (e.key === RINGING) this.ringing = read(RINGING, []);
    });
    if (ring) this.catchUp();
    setInterval(() => { this.now = Date.now(); if (ring) this.check(); }, 1000);
  }

  // ── Заметки ──
  add(kind: 'text' | 'list'): Note {
    const n: Note = { id: uid(), title: '', kind, text: '', items: kind === 'list' ? [{ id: uid(), text: '', done: false }] : [], color: 'none', top: false, overGame: false, updated: Date.now() };
    this.notes = [n, ...this.notes];
    this.saveNotes();
    return n;
  }
  update(id: string, patch: Partial<Note>) {
    this.notes = this.notes.map((n) => (n.id === id ? { ...n, ...patch, updated: Date.now() } : n));
    this.saveNotes();
  }
  remove(id: string) { this.notes = this.notes.filter((n) => n.id !== id); this.saveNotes(); }
  /** Пустую заметку не храним */
  dropIfEmpty(id: string) {
    const n = this.notes.find((x) => x.id === id);
    if (n && !n.title.trim() && !n.text.trim() && !n.items.some((i) => i.text.trim())) this.remove(id);
  }
  newItem(): CheckItem { return { id: uid(), text: '', done: false }; }
  private saveNotes() { write(NOTES, this.notes); }

  // ── Напоминания ──
  addReminder(r: { text: string; kind: ReminderKind; minutes?: number; time?: string; msk?: boolean }) {
    const next = r.kind === 'in' ? Date.now() + (r.minutes ?? 30) * 60e3 : nextAt(r.time ?? '20:00', r.msk);
    this.reminders = [{ id: uid(), on: true, ...r, next, start: Date.now() }, ...this.reminders];
    this.saveReminders();
  }
  toggle(id: string) {
    this.reminders = this.reminders.map((r) => {
      if (r.id !== id) return r;
      const on = !r.on || !!r.fired;
      return { ...r, on, fired: false, next: on ? this.restart(r) : r.next, start: on ? Date.now() : r.start };
    });
    this.saveReminders();
  }
  removeReminder(id: string) { this.reminders = this.reminders.filter((r) => r.id !== id); this.saveReminders(); }
  /** Отложить сработавшее на 10 минут */
  snooze(id: string, min = 10) {
    this.reminders = this.reminders.map((r) => (r.id === id ? { ...r, on: true, fired: false, next: Date.now() + min * 60e3, start: Date.now() } : r));
    this.ringing = this.ringing.filter((r) => r.id !== id);
    this.saveReminders();
    write(RINGING, this.ringing);
  }
  dismiss(id: string) { this.ringing = this.ringing.filter((r) => r.id !== id); write(RINGING, this.ringing); }

  private restart(r: Reminder) {
    return r.kind === 'in' ? Date.now() + (r.minutes ?? 30) * 60e3 : nextAt(r.time ?? '20:00', r.msk);
  }

  /** Будильник от программы (главное окно в трее «спит», его таймеры опаздывают) */
  tick() { this.now = Date.now(); this.check(); }

  private check() {
    const now = Date.now();
    const due = this.reminders.filter((r) => r.on && !r.fired && r.next <= now);
    if (!due.length) return;
    this.reminders = this.reminders.map((r) => {
      if (!due.includes(r)) return r;
      return r.kind === 'daily' ? { ...r, next: nextAt(r.time ?? '20:00', r.msk, now + 60e3), start: now } : { ...r, fired: true };
    });
    this.ring(due);
    this.saveReminders();
  }

  private ring(list: Ringing[]) {
    const ids = new Set(list.map((r) => r.id));
    this.ringing = [...this.ringing.filter((r) => !ids.has(r.id)), ...list].slice(-4);
    write(RINGING, this.ringing);
    this.onRing?.(list);
  }

  /** Запуск программы: что сработало, пока она была выключена — показать «Пропущено» (решение владельца 03.12.2026) */
  private catchUp() {
    const now = Date.now();
    const missed = this.reminders.filter((r) => r.on && !r.fired && r.next < now - 60e3);
    if (!missed.length) { if (this.ringing.length) this.onRing?.([]); return; }
    this.reminders = this.reminders.map((r) => (!missed.includes(r) ? r : r.kind === 'daily' ? { ...r, next: nextAt(r.time ?? '20:00', r.msk, now), start: now } : { ...r, fired: true }));
    this.saveReminders();
    // Показать чуть позже: главное окно должно успеть подписать onRing
    setTimeout(() => this.ring(missed.map((r) => ({ ...r, missedAt: r.next }))), 1500);
  }
  private saveReminders() { write(REMINDERS, this.reminders); }
}

export const notebook = new Notebook();
