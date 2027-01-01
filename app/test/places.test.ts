import { describe, expect, it } from 'vitest';
import spots from '../src/lib/places.json';
import { GREEN, GUIDES, bizNotes } from '../src/lib/places';
const types = new Set(Object.values(spots).flat().map((p) => p[2] as string));
describe('карточка места на «Карте штата»', () => {
  it('статьи и зелёные зоны записаны только за теми видами мест, что есть на карте', () => expect([...Object.keys(GUIDES), ...GREEN.keys()].filter((t) => !types.has(t))).toEqual([]));
  it('у 270 бизнесов свой номер и госцена', () => {
    const b = (Object.values(spots).flat() as unknown[][]).filter((p) => p[4]);
    expect(new Set(b.map((p) => p[4])).size).toBe(270); expect(b.every((p) => (p[5] as number) > 0)).toBe(true);
  });
  it('из статьи «Бизнесы» берёт только про нужный вид', () => {
    const art = { blocks: [{ k: 'table', head: ['Тип', 'Что настраивает владелец'], rows: [['АЗС', 'Цена'], ['Магазин', 'Цены']] }, { k: 'h3', text: 'АЗС' }, { k: 'list', items: [[{ t: 'раз' }]] }, { k: 'h3', text: 'Оружейный магазин' }, { k: 'list', items: [[{ t: 'два' }]] }, { k: 'h2', text: 'Налоги' }, { k: 'p', runs: [{ t: 'три' }] }] } as never;
    expect(bizNotes(art, 'АЗС')).toEqual({ sets: 'Цена', notes: ['раз'] }); expect(bizNotes(art, 'Оружейный магазин')).toEqual({ sets: '', notes: ['два'] }); expect(bizNotes(undefined, 'АЗС').notes).toEqual([]);
  });
});
