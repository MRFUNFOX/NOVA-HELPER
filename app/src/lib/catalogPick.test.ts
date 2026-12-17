import { describe, expect, it } from 'vitest';
import { find, things } from './catalogPick';
import type { WikiCatalog } from './catalog.svelte';

const data = {
  items: [
    { i: 1, n: 'Медь', c: 'Прочее', r: 'Обычный', w: 0.05, img: 'https://x/102.png' },
    { i: 2, n: 'Куртка The West Pace', c: 'Верхняя одежда', r: 'Обычный', w: 1, g: 'м', img: 'https://x/401_0.png', v: ['male/11/401_0.png', 'male/11/401_1.png'] },
    { i: 3, n: 'Куртка The West Pace', c: 'Верхняя одежда', r: 'Обычный', w: 1, g: 'м', img: 'https://x/401_0.png' },
    { i: 4, n: 'Медная проволока', c: 'Прочее', r: 'Обычный', w: 0.1 },
  ],
  vehicles: [{ i: 9, m: 'arrivederci', n: 'Pegassi Zonda Arrivederci', img: 'https://x/a.png', t: 'Легковые', p: 20000000, src: '' }],
  catalogs: { tuning: { name: 'Тюнинг', cats: {}, rows: [{ id: 7, name: 'Кит Zonda', image: 'https://x/k.png', category: 'Обвесы', price: { amount: 5000, currency: 'cash' } }] } },
  changelog: [],
} as unknown as WikiCatalog;

describe('каталог для учёта', () => {
  const list = things(data);
  it('собирает предметы, одежду с цветами, транспорт и справочники; дубли одежды — один раз', () => {
    expect(list.map((t) => t.r)).toEqual(['items/1', 'items/2', 'items/4', 'vehicles/9', 'catalog/tuning/7']);
    expect(list[1]).toMatchObject({ group: 'clothes', sub: 'Верхняя одежда · мужская' });
    expect(list[1]!.colors).toHaveLength(2);
    expect(list[1]!.colors![1]).toMatch(/^https:\/\/.+401_1\.png$/);
    expect(list[3]).toMatchObject({ group: 'vehicles', price: 20000000 });
    expect(list[4]).toMatchObject({ group: 'tuning', price: 5000, sub: 'Тюнинг · Обвесы' });
  });
  it('поиск: начало названия выше, по модели машины, по группе', () => {
    expect(find(list, 'мед').map((t) => t.n)).toEqual(['Медь', 'Медная проволока']);
    expect(find(list, 'zonda').map((t) => t.r).sort()).toEqual(['catalog/tuning/7', 'vehicles/9']);
    expect(find(list, 'arriv')[0]!.r).toBe('vehicles/9');
    expect(find(list, 'zonda', 'tuning').map((t) => t.r)).toEqual(['catalog/tuning/7']);
    expect(find(list, '', 'clothes')).toHaveLength(1);
  });
});
