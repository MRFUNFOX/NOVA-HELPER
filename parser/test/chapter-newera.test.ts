import { describe, expect, it } from 'vitest';
import { htmlToLines } from '../src/text.js';
import { parseStructure } from '../src/structure.js';

describe('законы New Era: «Глава I» и название главы на разных строках', () => {
  it('склеиваются в одну главу, статьи внутри неё', () => {
    const html = '<b>Глава I</b><br><b>Понятие преступления и покушение на преступление</b><br>'
      + '1.1 Преступлением признается виновно совершенное общественно опасное деяние.<br>'
      + '1.2 Не является преступлением действие, не представляющее общественной опасности.<br>'
      + '<b>Глава II</b><br><b>Соучастие в преступлении</b><br>'
      + '2.1 Соучастием признается умышленное совместное участие двух или более лиц.<br>';
    const roots = parseStructure(htmlToLines(html), { docId: 'uk-ne', title: 'Уголовный кодекс' });
    expect(roots.map((r) => [r.kind, r.number, r.text])).toEqual([
      ['chapter', 'I', 'Понятие преступления и покушение на преступление'],
      ['chapter', 'II', 'Соучастие в преступлении'],
    ]);
    expect(roots[0]!.children.map((c) => c.number)).toEqual(['1.1', '1.2']);
    expect(roots[1]!.children.map((c) => c.number)).toEqual(['2.1']);
  });
  it('глава с названием в той же строке не меняется', () => {
    const roots = parseStructure(htmlToLines('<b>Глава 3. Наказания</b><br>3.1 Видами наказаний являются штраф и лишение свободы.<br>'), { docId: 'x' });
    expect(roots[0]).toMatchObject({ kind: 'chapter', number: '3', text: 'Наказания' });
  });
});
