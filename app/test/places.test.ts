import { describe, expect, it } from 'vitest';
import spots from '../src/lib/places.json';
import { GREEN, GUIDES, bizNotes, bizRows } from '../src/lib/places';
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
  it('цены из текста статьи раскладывает по строкам, остальное оставляет заметками', () => {
    const fuel = bizRows({ sets: 'Цена бензина: 10–50 $ за литр, канистра: 1 200–1 500 $', notes: ['Премиальное топливо стоит 125 $ за литр (бак 80 л — 10 000 $).', 'Прочее.'] });
    expect(fuel.rows).toEqual([{ k: 'Бензин', v: '10–50 $ за литр' }, { k: 'Премиум', v: '125 $ за литр' }, { k: 'Канистра', v: '1 200–1 500 $' }]); expect(fuel.notes).toHaveLength(2);
    const gun = bizRows({ sets: 'Скидка или наценка до 50 %', notes: ['Базовые цены: бронежилет — 5 000 $, винтовочные — 60 $.'] });
    expect(gun).toEqual({ rows: [{ k: 'Скидка или наценка', v: 'до 50 %' }, { k: 'Бронежилет', v: '5 000 $' }, { k: 'Винтовочные', v: '60 $' }], notes: [] });
    expect(bizRows({ sets: 'Плата за вход, DJ-пульт', notes: [] }).rows).toEqual([{ k: 'Владелец задаёт', v: 'плата за вход, DJ-пульт' }]); expect(bizRows({ sets: '', notes: [] }).rows).toEqual([]);
  });
});
