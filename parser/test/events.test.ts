import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { build, FOREVER, readLine, type Base, type Team } from '../src/events-cli.js';

const base = JSON.parse(readFileSync(new URL('../../app/src/lib/events.json', import.meta.url), 'utf8')) as Base;
const AT = '2027-01-10T04:00:00+03:00';
const now = new Date('2027-01-10T12:00:00Z');
const run = (...lines: string[]) => build(base, [{ at: AT, lines }], now);
const ev = (s: ReturnType<typeof run>, id: string) => s.events.find((e) => e.id === id);

describe('расписание из «Изменений проекта»', () => {
  it('фразы, которыми вики уже писала', () => {
    expect(readLine('Захват завода РП-тикетов — 16:35 и 20:55 (2 раза в день, раньше только в 17:00).', AT)).toEqual([{ id: 'tickets', times: ['16:35', '20:55'] }]);
    expect(readLine('Изменено расписание аирдропа (МСК): 11:00, 15:40, 19:20 и 23:00 вместо 11:00, 15:00, 20:40 и 23:00.', AT)).toEqual([{ id: 'airdrop', times: ['11:00', '15:40', '19:20', '23:00'] }]);
    expect(readLine('Изменено расписание Подпольного цеха (МСК): 12:05, 13:35, 15:15 и 17:35. Убран запуск в 19:15.', AT)).toEqual([{ id: 'ceh', times: ['12:05', '13:35', '15:15', '17:35'] }]);
    expect(readLine('Ограбление банка (пн, ср, сб) и захват авианосца (вт, чт, пт, вс) — 21:55 (было 21:40).', AT)).toEqual([{ id: 'bank', days: [1, 3, 6], times: ['21:55'] }, { id: 'carrier', days: [2, 4, 5, 7], times: ['21:55'] }]);
    expect(readLine('В «Контроле штата» нападать на территории можно только по вторникам, четвергам и субботам с 17:00 до 21:30.', AT)).toEqual([{ id: 'control', days: [2, 4, 6], times: ['17:00'], until: '21:30' }]);
  });
  it('пауза через Новый год', () => {
    const p = ['2026-12-31T04:00', '2027-01-03T04:00'];
    expect(readLine('С 04:00 31 декабря до 04:00 3 января (МСК) приостановлены захват территорий банд, захват бизнесов и нападения в «Контроле штата». Остальные мероприятия проходят по расписанию. Очки рейтинга за них в этот период не начисляются.', '2026-12-31T04:00:00+03:00'))
      .toEqual([{ id: 'business', pause: p }, { id: 'control', pause: p }]);
  });
  it('рейтинг, регистрация и обычные изменения расписание не трогают', () => {
    expect(readLine('Рейтинговые «Войны за ресурсы» проходят по понедельникам, средам, пятницам и воскресеньям в 13:15, 14:05 и 17:15.', AT)).toEqual([]);
    expect(readLine('Регистрация на ограбление банка открыта с 21:25 до 21:55.', AT)).toEqual([]);
    expect(readLine('Ящик аирдропа приземляется через 5 минут после начала мероприятия.', AT)).toEqual([]);
    expect(readLine('Ежедневные обновляются в 04:00 МСК.', AT)).toEqual([]);
    expect(run('Грядки сохраняются после рестарта в 04:00.').events).toEqual(build(base, [], now).events);
  });
  it('список «время — мероприятие» заменяет прежнее время целиком', () => {
    const s = run('Расписание на каждый день:', '10:00 — Аирдроп', '18:00 — Аирдроп и Морской бой');
    expect(ev(s, 'airdrop')!.times).toEqual(['10:00', '18:00']);
    expect(ev(s, 'sea')!.times).toEqual(['18:00']);
    expect(s.notices).toEqual([]);
  });
  it('непонятое не применяется, а показывается', () => {
    for (const t of ['Морской бой перенесли на вечер.', '19:00 — Битва за причал', 'Аирдроп теперь чаще: добавили запуск в 21:00.', 'С 04:00 5 января до 04:00 7 января (МСК) приостановлены все мероприятия, кроме аирдропа.']) {
      const s = run(t);
      expect(s.notices.map((n) => n.text), t).toEqual([t]);
      expect(s.events, t).toEqual(build(base, [], now).events);
    }
  });
  it('прошедшая пауза снимается, старые записи уходят через неделю', () => {
    expect(ev(run(), 'business')!.pauses).toBeUndefined();
    expect(build(base, [], new Date('2027-01-02T12:00:00Z')).events.filter((e) => e.pauses)).toHaveLength(2);
    expect(build(base, [{ at: AT, lines: ['Морской бой перенесли.'] }], new Date('2027-01-20T12:00:00Z')).notices).toEqual([]);
  });
  it('учтённые раньше записи второй раз не применяются', () => {
    expect(build(base, [{ at: '2026-12-14T04:00:00+03:00', lines: ['Морской бой — 17:40.'] }], now).events.find((e) => e.id === 'sea')!.times).toEqual(['18:25']);
  });
  it('выключения команды', () => {
    const t = (over: Team['over'], more: Partial<Team> = {}): Team => ({ rev: 1, freeze: null, over, hidden: [], ...more });
    const at = (team: Team, when = now, lines: string[] = []) => build(base, [{ at: AT, lines }], when, team).events;
    const sea = (e: ReturnType<typeof at>) => e.find((x) => x.id === 'sea')!.pauses;
    const H = 3600e3;
    expect(sea(at(t({ sea: { off: true } })))).toEqual([{ from: '2026-01-01T00:00', to: FOREVER, team: true }]);
    expect(sea(at(t({ sea: { off: true, from: now.getTime() + H, to: now.getTime() + 2 * H, why: 'Ремонт' } })))).toEqual([{ from: '2027-01-10T16:00', to: '2027-01-10T17:00', why: 'Ремонт', team: true }]);
    expect(sea(at(t({ sea: { off: true, to: now.getTime() - H } })))).toBeUndefined();
    // Пауза с вики и своя живут вместе; снятая вручную пауза не мешает следующей
    const ny = new Date('2027-01-01T12:00:00Z'), end = Date.parse('2027-01-03T04:00:00+03:00');
    const biz = (team: Team) => at(team, ny).find((x) => x.id === 'business')!.pauses;
    expect(biz(t({ business: { off: true } }))).toHaveLength(2);
    expect(biz(t({ business: { on: end } }))).toBeUndefined();
    expect(biz(t({ business: { on: end - H } }))).toHaveLength(1);
    // Робот остановлен — записи после этого не применяются; скрытая запись игрокам не видна
    const line = ['Морской бой — 19:00.'];
    expect(at(t({}), now, line).find((x) => x.id === 'sea')!.times).toEqual(['19:00']);
    expect(at(t({}, { freeze: '2027-01-09T00:00:00Z' }), now, line).find((x) => x.id === 'sea')!.times).toEqual(['18:25']);
    expect(build(base, [{ at: AT, lines: ['Морской бой перенесли.'] }], now, t({}, { hidden: ['Морской бой перенесли.'] })).notices).toEqual([]);
  });
  it('убрали из расписания', () => expect(ev(run('«Морской бой» убрали из расписания.'), 'sea')).toBeUndefined());
});
