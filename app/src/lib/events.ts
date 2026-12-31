// Мероприятия NOVA: расписание по Москве и подсчёт «когда ближайшее».
// Встроенное расписание (events.json) — запас: свежее программа получает сама, его собирает из «Изменений проекта» вики
// parser/src/events-cli.ts. upTo — до какой записи вики учтены изменения. МСК = UTC+3 круглый год, день недели считаем по МСК.

import data from './events.json';

/** МСК, «ГГГГ-ММ-ДДTЧЧ:ММ». why — пояснение команды, team — выключено в «Управлении», иначе пауза с вики */
export interface Pause { from: string; to: string; why?: string; team?: boolean }

export interface GameEvent {
  id: string;
  name: string;
  /** Кто участвует или что происходит — одной строкой */
  about: string;
  /** Начало, «ЧЧ:ММ» по МСК */
  times: string[];
  /** Дни недели, пн = 1 … вс = 7. Нет — каждый день */
  days?: number[];
  /** Когда не проводится: начала внутри не показываем и не напоминаем */
  pauses?: Pause[];
  /** Важная приписка (регистрация и т. п.) */
  note?: string;
}

/** За сколько минут можно напомнить */
export const LEADS = [30, 15, 10, 5] as const;

/** Запись вики о расписании, которую робот не смог разобрать: показываем дословно */
export interface EventsNotice { at: string; text: string }
export interface Schedule { upTo: string; events: GameEvent[]; notices?: EventsNotice[] }

/** Встроенное расписание. Действующее — events.list (events.svelte.ts) */
export const BUILTIN: Schedule = data;

/** Без точного времени: начинают сами игроки. Напомнить нельзя, но в списке они есть. from/to — МСК */
export const FREE_EVENTS: { id: string; name: string; from?: string; to?: string; about: string }[] = [
  { id: 'prison', name: 'Нападение на тюрьму', from: '07:00', to: '02:00', about: 'начинает банда' },
  { id: 'base', name: 'Военная база', from: '12:00', to: '22:00', about: 'начинает банда' },
  { id: 'informant', name: 'Информатор', about: 'своё расписание' },
  { id: 'race', name: 'Гонки', about: 'своё расписание' },
];

const MIN = 60_000, DAY = 86_400_000, MSK = 3 * 3_600_000;
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** Полночь по МСК того дня, в который попадает момент `at` (в обычном времени) */
export const mskMidnight = (at: number) => Math.floor((at + MSK) / DAY) * DAY - MSK;
/** День недели по МСК, пн = 1 */
export const mskDay = (at: number) => ((Math.floor((at + MSK) / DAY) + 3) % 7) + 1;
export const onDay = (e: GameEvent, at: number) => !e.days || e.days.includes(mskDay(at));

/** Все начала мероприятия в сутках МСК, куда попадает `at` */
export function startsOn(e: GameEvent, at: number): number[] {
  if (!onDay(e, at)) return [];
  const zero = mskMidnight(at);
  return e.times.map((t) => zero + mins(t) * MIN).filter((t) => !pausedAt(e, t));
}

const mskMs = (t: string) => Date.parse(`${t}:00+03:00`);
/** Пауза, на которую попадает момент; из нескольких — та, что кончится позже */
export function pauseAt(e: GameEvent, at: number, whose: (p: Pause) => boolean = () => true): (Pause & { end: number }) | null {
  const hit = (e.pauses ?? []).filter((p) => whose(p) && at >= mskMs(p.from) && at < mskMs(p.to)).map((p) => ({ ...p, end: mskMs(p.to) }));
  return hit.sort((a, b) => b.end - a.end)[0] ?? null;
}
/** До какого момента мероприятие на паузе; не на паузе — 0 */
export const pausedAt = (e: GameEvent, at: number): number => pauseAt(e, at)?.end ?? 0;

/** Ближайшее начало строго после `now` */
export function nextStart(e: GameEvent, now: number): number {
  // С запасом: длинная пауза закрывает много дней подряд
  for (let d = 0; d < 60; d++) {
    const hit = startsOn(e, now + d * DAY).find((t) => t > now);
    if (hit) return hit;
  }
  return Infinity;
}

/** Момент для «ЧЧ:ММ МСК» сегодня — чтобы показать его по часам игрока */
export const mskAt = (t: string, now: number) => mskMidnight(now) + mins(t) * MIN;
