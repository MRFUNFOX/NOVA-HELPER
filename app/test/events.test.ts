import { describe, expect, it } from 'vitest';
import { EVENTS, mskDay, nextStart, startsOn } from '../src/lib/events';
const ev = (id: string) => EVENTS.find((e) => e.id === id)!;
const msk = (s: string) => Date.parse(`${s}+03:00`);
describe('расписание мероприятий', () => {
  it('день недели — по Москве', () => { expect(mskDay(msk('2026-12-31T00:10:00'))).toBe(4); expect(mskDay(msk('2027-01-03T23:59:00'))).toBe(7); });
  it('ближайшее начало сегодня', () => expect(nextStart(ev('ceh'), msk('2026-12-31T13:36:00'))).toBe(msk('2026-12-31T15:15:00')));
  it('в саму минуту начала — уже следующее', () => expect(nextStart(ev('sub'), msk('2026-12-31T23:35:00'))).toBe(msk('2027-01-01T23:35:00')));
  it('банк только пн, ср, сб', () => { expect(startsOn(ev('bank'), msk('2026-12-31T12:00:00'))).toEqual([]); expect(nextStart(ev('bank'), msk('2026-12-31T12:00:00'))).toBe(msk('2027-01-02T21:55:00')); });
  it('после вечерних — ночная война за ресурсы', () => expect(nextStart(ev('resources'), msk('2026-12-31T23:50:00'))).toBe(msk('2027-01-01T00:00:00')));
});
