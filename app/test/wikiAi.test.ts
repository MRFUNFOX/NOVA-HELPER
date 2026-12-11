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

describe('раздел для вопроса голосом', async () => {
  const { voiceScope } = await import('../src/lib/ai.svelte');
  it('слушает, что сказал игрок, и не залипает на прошлой кнопке', () => {
    expect(voiceScope('Вопрос по правилам. Что такое ПГО?', true)).toBe('project');
    expect(voiceScope('Что такое ПГО?', true)).toBe('project');
    expect(voiceScope('Это DM, если он косо посмотрел?', true)).toBe('project');
    expect(voiceScope('Где устроиться лесорубом?', true)).toBe('wiki');
    expect(voiceScope('Сколько стоит Sultan Classic?', true)).toBe('wiki');
    expect(voiceScope('По вики: что даёт навык выносливость', true)).toBe('wiki');
    expect(voiceScope('По законам: что будет за угон по уголовному кодексу', true)).toBe('laws');
    expect(voiceScope('По законам: что будет за угон', false)).toBe('project');
  });
});

describe('сленг и неточные слова', async () => {
  const { slangWords, slangGame } = await import('../src/lib/wikiSlang');
  const { voiceScope } = await import('../src/lib/ai.svelte');
  it('переводит сленг в слова вики', () => {
    expect(slangWords('сколько платят на лесорубке')).toMatch(/лесоруб/);
    expect(slangWords('где купить броник')).toMatch(/бронежилеты/);
    expect(slangWords('как поднять бабла')).toMatch(/заработок/);
    expect(slangWords('какая зп у таксиста')).toMatch(/зарплата/);
    expect(slangWords('где хату купить')).toMatch(/квартира/);
    expect(slangWords('сколько стоит мотик')).toMatch(/мотоциклы/);
    expect(slangWords('как вступить в фаму')).toMatch(/семья/);
  });
  it('голосом: игра — в вики, «можно ли» — в правила', () => {
    expect(slangGame('сколько платят на лесорубке')).toBe(true);
    expect(voiceScope('сколько платят на лесорубке', true)).toBe('wiki');
    expect(voiceScope('где купить броник', true)).toBe('wiki');
    expect(voiceScope('можно ли убить копа', true)).toBe('project');
    expect(voiceScope('можно ли грабить в зелёной зоне', true)).toBe('project');
  });
  it('«лесорубка» находит статью «Лесоруб»', async () => {
    const { wikiChunks } = await import('../src/lib/wikiAi');
    const blocks = [{ k: 'h2', text: 'Оплата' }, { k: 'p', runs: [{ t: 'За брус платят $40.' }] }];
    const arts = [{ id: 'l', title: 'Лесоруб', sectionName: 'Работы', lead: '', facts: [], blocks }, { id: 'e', title: 'Электрик', sectionName: 'Работы', lead: '', facts: [], blocks: [{ k: 'p', runs: [{ t: 'Чинить щитки.' }] }] }] as never;
    expect(wikiChunks('лесорубка', arts, null, 7000, 12, )[0]?.title).toMatch(/Лесоруб/);
    expect(wikiChunks('лесорубом устроиться', arts, null)[0]?.title).toMatch(/Лесоруб/);
  });
});
