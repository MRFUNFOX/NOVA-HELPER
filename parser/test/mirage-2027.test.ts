import { describe, expect, it } from 'vitest';
import { parseStructure } from '../src/structure.js';
import { htmlToLines, type Line } from '../src/text.js';

// Кодексы Mirage с декабря 2026: пометки и наказание — отдельными строками, после «Наказание» точка, а не двоеточие
const L = (text: string): Line => ({ text, emphasized: false, images: [] }) as unknown as Line;
const parse = (...t: string[]) => parseStructure(t.map(L), { docId: 'server/mirage/1' });

describe('новый формат Mirage', () => {
  it('статья: вид, звёзды, наказание, примечание', () => {
    const [a] = parse('Статья 10.7. Повреждение имущества', '[Федеральная / Региональная]', '★★★ Умышленное уничтожение чужого имущества.', 'Наказание. Лишение свободы на срок от 2 до 3 лет.', 'Примечание 1. Если ущерб возмещён, суд это учитывает.');
    expect(a).toMatchObject({ kind: 'article', number: '10.7', jurisdiction: 'Федеральная / Региональная', wanted: [3, 3] });
    expect(a!.text).toBe('Повреждение имущества\nУмышленное уничтожение чужого имущества.');
    expect(a!.punishments.map((p) => p.raw)).toEqual(['Лишение свободы на срок от 2 до 3 лет.']);
    expect(a!.annotations).toEqual([{ type: 'note', text: 'Если ущерб возмещён, суд это учитывает.' }]);
  });
  it('дорожный кодекс: «Санкция. Штраф…»', () => {
    const [p] = parse('4.3 Водитель обязан уступить дорогу.', 'Санкция. Штраф от 3.750$ до 7.500$.');
    expect(p!.punishments[0]).toMatchObject({ raw: 'Штраф от 3.750$ до 7.500$.', kinds: ['fine'] });
  });
  it('обычный текст со словом «наказание» не трогаем', () => {
    const [p] = parse('5.1 Общие положения.', 'Наказание назначает суд.', 'Примечание суда обязательно.');
    expect(p!.punishments).toEqual([]);
    expect(p!.annotations).toEqual([]);
  });
  it('New Era: «— 4 года лишения свободы» отдельной строкой, звёзды в общей части — текст', () => {
    const [a, b] = parse('Статья 1.5. Категории преступлений.', '★★★ Преступлениями средней тяжести признаются деяния…', 'Статья 6.1. Умышленное причинение тяжкого вреда здоровью.', '— 4 года лишения свободы', '— и ещё одна строка списка');
    expect(a!.wanted).toBeUndefined();
    expect(b!.punishments.map((p) => p.raw)).toEqual(['4 года лишения свободы']);
    expect(b!.text).toBe('Умышленное причинение тяжкого вреда здоровью.\n— и ещё одна строка списка');
  });
});

describe('кривые данные на форуме', () => {
  it('картинка с неверным адресом не роняет тему', () => {
    const lines = htmlToLines('<div>Статья 1. Охота<br><img src="https://"><br>Текст</div>');
    expect(lines.map((l) => l.text).filter(Boolean)).toEqual(['Статья 1. Охота', 'Текст']);
  });
  it('«Наказание Штраф от…» без точки', () => {
    expect(parse('9.1 Отсутствие страховки.', 'Наказание Штраф от $10.000 до $20.000.')[0]!.punishments[0]!.kinds).toEqual(['fine']);
  });
});
