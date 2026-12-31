import { describe, expect, it } from 'vitest';
import { decode, encode, nextMine, type Mine } from '../src/lib/mine';
const r = (o: Partial<Mine> = {}): Mine => ({ id: 'x', name: 'Сбор семьи', time: '20:00', leads: [15, 0], art: 'cayo', ink: 1, ...o });
const bare = ({ id: _, ...x }: Mine) => x;
const msk = (s: string) => Date.parse(`${s}+03:00`);
describe('свои напоминания', () => {
  it('код туда и обратно', () => {
    const l = [r(), r({ name: 'Каравaн 🚚 "7"', days: [1, 5] }), r({ date: '2027-01-02' })];
    expect(decode(encode(l))).toEqual(l.map(bare));
  });
  it('код находится внутри сообщения и с переносами', () => { const c = encode([r()]); expect(decode(`держите: ${c.slice(0, 20)}\n${c.slice(20)} — всем быть`)).toHaveLength(1); });
  it('Discord не портит: нет знаков разметки', () => expect(encode([r({ name: 'яяяя????>>>>' })])).not.toMatch(/[_*~`|]/));
  it('обрезанный или изменённый код не принимается', () => { const c = encode([r()]); expect(decode(c.slice(0, -3))).toBeNull(); expect(decode(c.replace('NOVA1.W', 'NOVA1.X'))).toBeNull(); expect(decode('привет')).toBeNull(); });
  it('ближайшее: по дням и один раз', () => {
    expect(nextMine(r({ days: [6] }), msk('2026-12-31T12:00:00'))).toBe(msk('2027-01-02T20:00:00'));
    expect(nextMine(r({ date: '2026-12-31' }), msk('2026-12-31T12:00:00'))).toBe(msk('2026-12-31T20:00:00'));
    expect(nextMine(r({ date: '2026-12-30' }), msk('2026-12-31T12:00:00'))).toBe(Infinity);
  });
});

it('узоры: идут после обложек и доезжают до друга по коду', async () => {
  const { ARTS, COVERS, decode, encode } = await import('../src/lib/mine');
  const { PATTERNS, isPattern } = await import('../src/lib/patterns');
  expect(COVERS.length).toBe(24);
  expect(ARTS.slice(24)).toEqual(PATTERNS);
  expect(new Set(ARTS).size).toBe(ARTS.length);
  for (const art of PATTERNS) {
    const back = decode(encode([{ id: '1', name: 'Сбор', time: '20:00', leads: [15], art, ink: 3 }]))!;
    expect(back[0]).toMatchObject({ art, ink: 3 });
    expect(isPattern(back[0]!.art)).toBe(true);
  }
});
