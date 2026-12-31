// Свои напоминания игрока и коды, которыми ими делятся.
// Время хранится по Москве: у каждого, кто вставил код, оно само пересчитается на его часы.
import { mskMidnight, nextStart } from './events';
import { PATTERNS, isPattern, patternUrl } from './patterns';
import { eventArt } from './eventArt';

export interface Mine {
  id: string;
  name: string;
  /** Начало, «ЧЧ:ММ» по МСК */
  time: string;
  /** Дни недели по МСК, пн = 1. Нет ни дней, ни даты — каждый день */
  days?: number[];
  /** Один раз: «ГГГГ-ММ-ДД» по МСК */
  date?: string;
  /** За сколько минут; 0 — в момент начала. Пусто — выключено */
  leads: number[];
  /** Фон (id узора или обложки) и цвет краски (номер в INKS) */
  art: string;
  ink: number;
}

export const MINE_LEADS = [30, 15, 10, 5, 0] as const;
export const NAME_MAX = 40;
/** Больше не создать и не вставить: список должен оставаться обозримым */
export const MINE_MAX = 50;

export const INKS: { name: string; css: string; rgb: [number, number, number] }[] = [
  { name: 'Золото', css: '#ffc300', rgb: [255, 201, 74] },
  { name: 'Алая', css: '#ff4a55', rgb: [255, 88, 92] },
  { name: 'Синяя', css: '#4da3ff', rgb: [92, 166, 255] },
  { name: 'Зелёная', css: '#35d67f', rgb: [78, 214, 138] },
  { name: 'Лиловая', css: '#b07bff', rgb: [182, 132, 255] },
];

/** Обложки и узоры на выбор; порядок не менять, новое — только в конец: номер попадает в код */
export const COVERS = ['airdrop', 'ceh', 'cayo', 'foundry', 'parts', 'tickets', 'dealers', 'armory', 'sea', 'lab', 'cash', 'trucks', 'bank', 'carrier', 'business', 'sub', 'resources', 'control', 'prison', 'informant', 'race', 'shops', 'press', 'treasure'];
export const ARTS = [...COVERS, ...PATTERNS];
/** Фон картинкой: узор рисуется в цвет краски */
export const bgOf = (r: { art: string; ink: number }) => (isPattern(r.art) ? patternUrl(r.art, (INKS[r.ink] ?? INKS[0]!).rgb) : eventArt(r.art));

const DAY = 86_400_000;
const p2 = (n: number) => String(n).padStart(2, '0');
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const hhmm = (m: number) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
const iso = (at: number, utc: boolean) => { const d = new Date(at); return utc ? d.toISOString().slice(0, 10) : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const wrap = (d: number) => ((d - 1 + 7) % 7) + 1;

type When = Pick<Mine, 'time' | 'days' | 'date'>;
/** Сдвиг времени на diff минут вместе с днём недели и датой */
function shift(w: When, diff: number): When {
  const m = mins(w.time) + diff, d = Math.floor(m / 1440);
  return {
    time: hhmm(m - d * 1440),
    ...(w.days?.length ? { days: w.days.map((x) => wrap(x + d)).sort((a, b) => a - b) } : {}),
    ...(w.date ? { date: iso(Date.parse(`${w.date}T00:00:00Z`) + d * DAY, true) } : {}),
  };
}
/** Разница «Москва минус часы игрока», минуты */
const offset = (now: number) => 180 + new Date(now).getTimezoneOffset();
export const toMsk = (w: When, now: number) => shift(w, offset(now));
export const toLocal = (w: When, now: number) => shift(w, -offset(now));

/** Ближайшее начало после now; прошло и больше не повторится — Infinity */
export function nextMine(r: When, now: number): number {
  if (r.date) { const at = Date.parse(`${r.date}T${r.time}:00+03:00`); return at > now ? at : Infinity; }
  return nextStart({ id: '', name: '', about: '', times: [r.time], days: r.days?.length ? r.days : undefined }, now);
}
export const todayMsk = (now: number) => iso(mskMidnight(now) + DAY / 2, true);
export const todayLocal = (now: number) => iso(now, false);

// ── Коды ── NOVA1.<данные>.<проверка>. Знаки только такие, которые Discord не съедает как разметку (без _ и *)
const CODE = /NOVA1\.([A-Za-z0-9+/]+)\.([0-9a-z]{4})(?![0-9a-z])/;
function sum(s: string): string { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return (h % 36 ** 4).toString(36).padStart(4, '0'); }
const mask = (d: number[] = []) => d.reduce((a, x) => a | (1 << (x - 1)), 0);

export function encode(list: Mine[]): string {
  const data = list.map((r) => [r.name, mins(r.time), r.date ? r.date : mask(r.days), r.leads, Math.max(0, ARTS.indexOf(r.art)), r.ink]);
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const b = btoa(String.fromCharCode(...bytes)).replace(/=+$/, '');
  return `NOVA1.${b}.${sum(b)}`;
}

/** Прочитать код из любого текста вокруг. Чужие данные: проверяем каждое поле, лишнее не берём. null — кода нет или он повреждён */
export function decode(text: string): Omit<Mine, 'id'>[] | null {
  if (text.length > 20_000) return null;
  const m = CODE.exec(text.replace(/[\s\u200b-\u200d\ufeff]/g, ''));
  if (!m || sum(m[1]!) !== m[2]) return null;
  try {
    const raw: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(m[1]!), (c) => c.charCodeAt(0))));
    if (!Array.isArray(raw) || !raw.length || raw.length > MINE_MAX) return null;
    return raw.map((r) => {
      const [name, t, when, leads, art, ink] = r as unknown[];
      const n = typeof name === 'string' ? clean(name) : '';
      if (!n || !Number.isInteger(t) || (t as number) < 0 || (t as number) > 1439) throw 0;
      const once = typeof when === 'string';
      if (once ? !/^20\d\d-\d\d-\d\d$/.test(when) || Number.isNaN(Date.parse(when)) : !Number.isInteger(when) || (when as number) < 0 || (when as number) > 127) throw 0;
      const days = once ? [] : [1, 2, 3, 4, 5, 6, 7].filter((d) => (when as number) & (1 << (d - 1)));
      return {
        name: n, time: hhmm(t as number),
        ...(once ? { date: when as string } : days.length && days.length < 7 ? { days } : {}),
        leads: MINE_LEADS.filter((l) => Array.isArray(leads) && leads.includes(l)),
        art: ARTS[art as number] ?? ARTS[0]!, ink: INKS[ink as number] ? (ink as number) : 0,
      };
    });
  } catch { return null; }
}
/** Название без переносов и управляющих знаков, не длиннее предела */
export const clean = (s: string) => s.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, NAME_MAX);
export const same = (a: Omit<Mine, 'id'>, b: Omit<Mine, 'id'>) => a.name === b.name && a.time === b.time && a.date === b.date && String(a.days ?? '') === String(b.days ?? '');
