import { describe, expect, it } from 'vitest';
import { clearFilters, decode, filters, pick, reveal, statusOf, type Filter } from '../src/lib/houses.svelte';
import { spots, tilesFor, world } from '../src/lib/housemap';
const list = decode({ refreshed_at: '', image_base: 'https://x/', columns: {
  id: [790, 79, 666, 5], image: ['a.png', 'b.png', null, 'd.png'], house_class: [0, 2, 3, 1], owner: ['A B', null, 'C D', 'E F'], is_available: [0, 1, 0, 0],
  is_garden: [1, 0, 1, 0], apartment_floor: [0, 0, 12, 0], state_price: [100, 300, 200, 50], on_auction: [0, 0, 0, 1], sale_price: [0, 0, 900, 0], x: [0, 0, 0, 0], y: [0, 0, 0, 0] } });
const f: Filter = { q: '', kind: 'all', status: 'all', cls: 0, garden: false, sort: 'id' };
const ids = (p: Partial<Filter>) => pick(list, { ...f, ...p }).map((h) => h.id);
describe('недвижимость', () => {
  it('статус и класс', () => { expect(list.map(statusOf)).toEqual(['taken', 'free', 'sale', 'auction']); expect(list[1]!.cls).toBe(3); expect(list[2]!.image).toBe(''); });
  it('номер: точный — первым, решётка не мешает', () => { expect(ids({ q: '#79' })).toEqual([79, 790]); });
  it('ищет по нику и семье', () => {
    const l = [{ ...list[0]!, owner: 'Alex_Stone' }, { ...list[2]!, owner: 'Mia Lane', family: 'Stone' }, { ...list[1]!, owner: 'Stone' }];
    const s = (q: string) => pick(l, { ...f, q }).map((h) => h.id);
    expect(s('stone')).toEqual([666, 790]); // точное название семьи выше; свободный дом не находится
    expect(s('alex stone')).toEqual([790]); expect(s('Stone alex')).toEqual([790]); expect(s('Семья Stone')).toEqual([666, 790]);
    expect(s('s')).toHaveLength(3); expect(s('никого')).toEqual([]);
  });
  it('семейный дом: торги важнее семьи', () => { const h = list[0]!; expect(statusOf({ ...h, family: 'X' })).toBe('family'); expect(statusOf({ ...h, family: 'X', auction: true })).toBe('auction'); expect(statusOf({ ...h, family: 'X', sale: 5 })).toBe('sale'); });
  it('фильтры и порядок', () => { expect(ids({ kind: 'flat' })).toEqual([666]); expect(ids({ status: 'free' })).toEqual([79]); expect(ids({ garden: true, sort: 'rich' })).toEqual([666, 790]); });
  it('точка на карте', () => { const p = world({ x: -277.8, y: -936.5 }); expect(Math.round(p.x / 16)).toBe(927); expect(Math.round(p.y / 16)).toBe(1404); });
  it('плитки закрывают окно целиком', () => { const t = tilesFor(16000, 16000, 300, 200, 0.22); expect(Math.min(...t.map((q) => q.left))).toBeLessThanOrEqual(0); expect(Math.max(...t.map((q) => q.left + q.size))).toBeGreaterThanOrEqual(300); expect(Math.max(...t.map((q) => q.top + q.size))).toBeGreaterThanOrEqual(200); });
  it('каждый дом — своя точка, квартиры здания — одна', () => { const d = { ...list[0]!, floor: 0 }, k = { ...list[0]!, floor: 3 }; const g = spots([{ h: d, x: 100, y: 100 }, { h: d, x: 101, y: 100 }, { h: k, x: 500, y: 500 }, { h: k, x: 503, y: 508 }, { h: k, x: 900, y: 500 }]); expect(g.map((x) => x.pins.length)).toEqual([1, 1, 2, 1]); });
  it('переход к дому снимает фильтры, только если они его прячут', () => {
    const flat = list.find((h) => h.floor > 0)!;
    filters.sort = 'rich'; filters.kind = 'flat'; reveal(flat); expect(filters.kind).toBe('flat');
    filters.kind = 'house'; reveal(flat); expect(filters).toMatchObject({ kind: 'all', status: 'all', cls: 0, garden: false, sort: 'rich' });
    filters.sort = 'id'; clearFilters();
  });
});
