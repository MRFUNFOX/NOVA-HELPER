// Мероприятия NOVA: расписание по Москве и подсчёт «когда ближайшее».
// Времена — из «Изменений проекта» вики: 22.12.2026 и 25.12.2026. МСК = UTC+3 круглый год, день недели считаем по МСК.

export interface GameEvent {
  id: string;
  name: string;
  /** Кто участвует или что происходит — одной строкой */
  about: string;
  /** Начало, «ЧЧ:ММ» по МСК */
  times: string[];
  /** Дни недели, пн = 1 … вс = 7. Нет — каждый день */
  days?: number[];
  /** Важная приписка (регистрация и т. п.) */
  note?: string;
}

/** За сколько минут можно напомнить */
export const LEADS = [30, 15, 10, 5] as const;

export const EVENTS: GameEvent[] = [
  { id: 'airdrop', name: 'Аирдроп', about: 'Фракции · ящик падает через 5 минут', times: ['11:00', '15:40', '19:20', '23:00'] },
  { id: 'ceh', name: 'Подпольный цех', about: 'Банды · амуниция на склад', times: ['12:05', '13:35', '15:15', '17:35'] },
  { id: 'cayo', name: 'Аванпосты Кайо-Перико', about: 'Банды · ящик за захват', times: ['14:25'] },
  { id: 'foundry', name: 'Литейный завод', about: 'Семьи · прибыль завода', times: ['14:55'] },
  { id: 'parts', name: 'Оставленные компоненты', about: '3 круга по 10 минут', times: ['16:05'] },
  { id: 'tickets', name: 'Завод РП-тикетов', about: 'Семьи · тикеты победителю', times: ['16:35', '20:55'] },
  { id: 'dealers', name: 'Вербовка дилеров', about: 'Банды и госструктуры', times: ['16:55'] },
  { id: 'armory', name: 'Оружейный завод', about: 'Семьи · набор амуниции', times: ['18:05', '19:45'] },
  { id: 'sea', name: 'Морской бой', about: 'Одна из трёх локаций', times: ['18:25'] },
  { id: 'lab', name: 'Теневая лаборатория', about: 'Семьи · 25 минут, ферма у Грейпсида', times: ['18:45'] },
  { id: 'cash', name: 'Ограбление инкассации', about: 'Госструктуры против криминала', times: ['20:05'] },
  { id: 'trucks', name: 'Война за грузовики', about: 'Банды · 3 фургона', times: ['21:15'] },
  { id: 'bank', name: 'Ограбление банка', about: 'Семьи против госструктур', times: ['21:55'], days: [1, 3, 6], note: 'Регистрация за 30 минут до начала' },
  { id: 'carrier', name: 'Захват авианосца', about: 'Семьи против госструктур', times: ['21:55'], days: [2, 4, 5, 7] },
  { id: 'business', name: 'Захват бизнеса', about: 'Семьи · деньги каждый день', times: ['22:30'] },
  { id: 'sub', name: 'Субмарина', about: 'Банды · три точки под водой', times: ['23:35'] },
  { id: 'resources', name: 'Война за ресурсы', about: 'Семьи · до 25 минут', times: ['00:00', '02:00', '05:00', '07:00', '09:00', '13:15', '14:05', '17:15'] },
  { id: 'control', name: 'Контроль штата', about: 'Семьи · нападать можно до 21:30 МСК', times: ['17:00'], days: [2, 4, 6] },
];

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
  return e.times.map((t) => zero + mins(t) * MIN);
}

/** Ближайшее начало строго после `now` */
export function nextStart(e: GameEvent, now: number): number {
  for (let d = 0; d < 8; d++) {
    const hit = startsOn(e, now + d * DAY).find((t) => t > now);
    if (hit) return hit;
  }
  return Infinity;
}

/** Момент для «ЧЧ:ММ МСК» сегодня — чтобы показать его по часам игрока */
export const mskAt = (t: string, now: number) => mskMidnight(now) + mins(t) * MIN;
