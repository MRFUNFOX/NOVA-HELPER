import { describe, it, expect } from 'vitest';
import { articleChunks, wikiChunks } from '../src/lib/wikiAi';

// Статья в виде, как её отдаёт база вики: заголовки h2 и абзацы
const art = (title: string, section: string, html: string) => {
  const blocks = [...html.matchAll(/<(h2|p)>(.*?)<\/\1>/g)].map(([, k, t]) => (k === 'h2' ? { k, text: t } : { k, runs: [{ t }] }));
  return { id: title, title, sectionName: section, lead: '', facts: [], blocks } as never;
};

describe('ответы ИИ по вики', () => {
  const arts = [
    art('Лесоруб', 'Работы', '<p>Работа на лесопилке.</p><h2>Как устроиться</h2><p>Езжайте на лесопилку у Палето-Бэй.</p><h2>Оплата</h2><p>За брус платят $40.</p>'),
    art('Как создать семью', 'Семьи', '<p>Семья — объединение игроков.</p><h2>Лицензия</h2><p>Купите лицензию в Капитолии.</p>'),
    art('Ballas', 'Криминальные организации', '<h2>Как вступить</h2><p>По собственному желанию в банду не вступить.</p>'),
    art('Vagos', 'Криминальные организации', '<h2>Как вступить</h2><p>По собственному желанию в банду не вступить.</p>'),
  ];
  it('статья режется по подзаголовкам', () => {
    const c = articleChunks(arts[0]);
    expect(c.map((x) => x.title)).toContain('Лесоруб › Оплата');
  });
  it('нужный кусок первым, одинаковые тексты — один раз', () => {
    expect(wikiChunks('сколько платят лесорубу', arts, null)[0]?.text).toMatch(/\$40/);
    const fam = wikiChunks('как вступить в семью', arts, null);
    expect(fam.filter((x) => /не вступить/.test(x.text))).toHaveLength(1);
    expect(fam.some((x) => x.title === 'Как создать семью')).toBe(true);
  });
});

describe('путь к метке в телефоне', async () => {
  const { gpsPath } = await import('../src/lib/wikiAi');
  it('находит путь в тексте', () => {
    expect(gpsPath('Ферм две, путь проложит телефон: K → GPS → «Работы» → «Фермер (1/2)».')).toEqual(['K', 'GPS', 'Работы', 'Фермер (1/2)']);
    expect(gpsPath('нет пути', 'K -> GPS -> Работы -> Коллектор')).toEqual(['K', 'GPS', 'Работы', 'Коллектор']);
    expect(gpsPath('Найдите на карте')).toBeNull();
  });
});
