import { describe, expect, it } from 'vitest';
import { artFile, BACK_ART, bigName, CARD_ART, GOLD, hex, recolor, THEMES } from './adsArt';

const one = (from: string, to: string) => { const p = new Uint8ClampedArray([...hex(from), 255]); recolor(p, to); return [p[0], p[1], p[2]]; };
describe('рисунки объявлений', () => {
  it('жёлтый становится выбранным цветом, серое не меняется', () => {
    for (const c of ['#ff4d5e', '#3ea6ff', '#2ee59d', '#e8e8ec', GOLD]) one(GOLD, c).forEach((v, i) => expect(Math.abs(v! - hex(c)[i]!)).toBeLessThan(6));
    expect(one('#808080', '#ff4d5e')).toEqual([128, 128, 128]);
  });
  it('у каждого рисунка есть файл и маленькая копия', () => {
    for (const [k, l] of [['c', CARD_ART], ['b', BACK_ART]] as const) for (const x of l) if (x.id !== 'a-name') for (const s of ['', '-s']) expect(artFile(`${k}-${x.id.slice(2)}${s}`), `${k} ${x.id}${s}`).toBeTruthy();
  });
  it('темы ссылаются на существующие рисунки', () => {
    for (const t of THEMES) { expect(CARD_ART.some((x) => x.id === t.motif)).toBe(true); expect(BACK_ART.some((x) => x.id === t.texture)).toBe(true); }
  });
  it('имя делится на две строки', () => {
    expect(bigName('Pfister 918 Spyder')).toEqual(['918', 'Spyder']);
    expect(bigName('Jugular')).toEqual(['Jugular', 'Jugular']);
    expect(bigName('Рюкзак 3-го уровня. Рюкзак не снимаемый!')).toEqual(['Рюкзак', '3-го уровня']);
    expect(bigName('')).toEqual(['NOVA', 'NOVA']);
  });
});
