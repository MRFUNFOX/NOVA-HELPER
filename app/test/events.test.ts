import { describe, expect, it } from 'vitest';
import { BUILTIN, mskDay, nextStart, pauseAt, pausedAt, startsOn } from '../src/lib/events';
const EVENTS = BUILTIN.events;
const ev = (id: string) => EVENTS.find((e) => e.id === id)!;
const msk = (s: string) => Date.parse(`${s}+03:00`);
describe('расписание мероприятий', () => {
  it('день недели — по Москве', () => { expect(mskDay(msk('2026-12-31T00:10:00'))).toBe(4); expect(mskDay(msk('2027-01-03T23:59:00'))).toBe(7); });
  it('ближайшее начало сегодня', () => expect(nextStart(ev('ceh'), msk('2026-12-31T13:36:00'))).toBe(msk('2026-12-31T15:15:00')));
  it('в саму минуту начала — уже следующее', () => expect(nextStart(ev('sub'), msk('2026-12-31T23:35:00'))).toBe(msk('2027-01-01T23:35:00')));
  it('банк только пн, ср, сб', () => { expect(startsOn(ev('bank'), msk('2026-12-31T12:00:00'))).toEqual([]); expect(nextStart(ev('bank'), msk('2026-12-31T12:00:00'))).toBe(msk('2027-01-02T21:55:00')); });
  it('праздничная пауза: бизнес с 3 января, «Контроль штата» с 5-го, остальные как обычно', () => {
    const now = msk('2026-12-31T12:00:00');
    expect(nextStart(ev('business'), now)).toBe(msk('2027-01-03T22:30:00'));
    expect(nextStart(ev('control'), now)).toBe(msk('2027-01-05T17:00:00'));
    expect(startsOn(ev('business'), now)).toEqual([]);
    expect(pausedAt(ev('business'), now)).toBe(msk('2027-01-03T04:00:00'));
    expect(pausedAt(ev('business'), msk('2027-01-03T04:00:00'))).toBe(0);
    expect(EVENTS.filter((e) => e.pauses).map((e) => e.id)).toEqual(['business', 'control']);
    expect(nextStart(ev('sub'), now)).toBe(msk('2026-12-31T23:35:00'));
  });
  it('после вечерних — ночная война за ресурсы', () => expect(nextStart(ev('resources'), msk('2026-12-31T23:50:00'))).toBe(msk('2027-01-01T00:00:00')));
  it('пауза без срока и две паузы сразу', () => {
    const e = { ...ev('sub'), pauses: [{ from: '2026-01-01T00:00', to: '2099-01-01T00:00', why: 'Ремонт' }, { from: '2026-12-31T04:00', to: '2027-01-03T04:00' }] };
    expect(nextStart(e, msk('2026-12-31T12:00:00'))).toBe(Infinity);
    expect(pauseAt(e, msk('2026-12-31T12:00:00'))?.why).toBe('Ремонт');
  });
  it('запланированная пауза закрывает только свой промежуток', () => {
    const e = { ...ev('airdrop'), pauses: [{ from: '2026-12-31T15:00', to: '2026-12-31T19:30' }] };
    expect(pausedAt(e, msk('2026-12-31T12:00:00'))).toBe(0);
    expect(nextStart(e, msk('2026-12-31T12:00:00'))).toBe(msk('2026-12-31T23:00:00'));
  });
});
