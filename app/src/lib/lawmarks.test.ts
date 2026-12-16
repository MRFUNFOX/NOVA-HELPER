import { describe, expect, it } from 'vitest';
import { lawMarks, realTime } from './lawmarks';

describe('пометки статей', () => {
  it('звёзды и вид статьи убираются из текста', () => {
    expect(lawMarks({ text: '*** (ФЕДЕРАЛЬНЫЙ) Убийство — 1 год лишения свободы.' })).toEqual({ stars: 3, jur: 'Федеральная', text: 'Убийство — 1 год лишения свободы.' });
    expect(lawMarks({ text: '* (РЕГИОНАЛЬНЫЙ) Побои' })).toMatchObject({ stars: 1, jur: 'Региональная', text: 'Побои' });
    expect(lawMarks({ text: '***** (ФИНАНСОВЫЙ) Взятка' })).toMatchObject({ stars: 5, jur: 'Финансовая' });
  });
  it('без пометки — 0 звёзд, вид статьи всё равно отдельно', () => {
    expect(lawMarks({ text: '(РЕГИОНАЛЬНЫЙ) Причинение смерти по неосторожности' })).toMatchObject({ stars: 0, jur: 'Региональная', text: 'Причинение смерти по неосторожности' });
    expect(lawMarks({ text: 'Обычный текст (ФЕДЕРАЛЬНЫЙ)' })).toMatchObject({ stars: 0, jur: null });
  });
  it('звёзды из базы (★ у других серверов) важнее', () => {
    expect(lawMarks({ text: 'Кража', wanted: [1, 2] })).toMatchObject({ stars: 2 });
  });
  it('правила проекта не трогаем', () => {
    expect(lawMarks({ text: '*** текст' }, false)).toMatchObject({ stars: 0, text: '*** текст' });
  });
});

describe('реальное время срока', () => {
  it('по комментариям УК', () => {
    expect(realTime('До 4 месяцев лишения свободы')).toBe('до 12 мин');
    expect(realTime('1 год лишения свободы')).toBe('30 мин');
    expect(realTime('8 месяцев лишения свободы')).toBe('24 мин');
    expect(realTime('От 1 до 2 лет лишения свободы')).toBe('30–50 мин');
    expect(realTime('От 5 до 10 месяцев лишения свободы')).toBe('15–30 мин');
    expect(realTime('От 4 месяцев лишения свободы')).toBe('от 12 мин');
    expect(realTime('От 4 до 6 лет лишения свободы')).toBe('50 мин — больше нельзя');
    expect(realTime('1 год и 10 месяцев лишения свободы')).toBe('50 мин — больше нельзя');
    expect(realTime('1 год лишения свободы, а также изъятие документа')).toBe('30 мин');
  });
  it('не срок — ничего', () => {
    expect(realTime('Штраф 5000$')).toBeNull();
    expect(realTime('Лишение свободы')).toBeNull();
  });
});
