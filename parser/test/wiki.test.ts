import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { articleText, articleUrls, parseArticle, parseContent, safeImg } from '../src/wiki.js';
import { assemble } from '../src/wiki-cli.js';

const page = (f: string) => readFileSync(new URL(`../fixtures/wiki/${f}.html`, import.meta.url), 'utf8');

describe('вики NOVA', () => {
  it('статья о работе: шапка, шаги, картинки, таблицы', () => {
    const a = parseArticle(page('jobs_lesorub'), 'https://wiki.nova-rp.com/jobs/lesorub')!;
    expect(a.id).toBe('jobs/lesorub');
    expect(a.title).toBe('Лесоруб');
    expect(a.sectionName).toBe('Работы');
    expect(a.facts).toContainEqual({ k: 'Нужен уровень', v: '1' });
    expect(a.chips[0]).toBe('Устроиться на работу');
    const kinds = a.blocks.map((b) => b.k);
    expect(kinds).toContain('step');
    expect(kinds).toContain('table');
    expect(kinds).toContain('faq');
    const img = a.blocks.find((b) => b.k === 'img')!;
    expect(img.k === 'img' && img.src.startsWith('https://files.nova-gamecloud.com/nova-assets/')).toBe(true);
  });

  it('все образцы разбираются и не пустые', () => {
    for (const [f, url] of [['ekonomika_payday', 'ekonomika/payday'], ['kazino_ruletka', 'kazino/ruletka'], ['donat_promokody', 'donat/promokody'], ['bystryi-start_put-novicka', 'bystryi-start/put-novicka']]) {
      const a = parseArticle(page(f!), `https://wiki.nova-rp.com/${url}`);
      expect(a, f).toBeTruthy();
      expect(articleText(a!).length).toBeGreaterThan(500);
    }
  });

  it('в статью не попадают скрипты, чужие картинки и опасные ссылки', () => {
    const b = parseContent('<p>Текст <a href="javascript:alert(1)">тут</a> <b>жирно</b></p><script>alert(1)</script><img src="https://evil.example/x.png"><img src="https://files.nova-gamecloud.com/nova-assets/a.webp" alt="ok">');
    expect(JSON.stringify(b)).not.toContain('javascript');
    expect(JSON.stringify(b)).not.toContain('evil.example');
    expect(b).toContainEqual({ k: 'img', src: 'https://files.nova-gamecloud.com/nova-assets/a.webp', alt: 'ok' });
    expect(safeImg('http://s3.grandroleplay.ru/a.webp')).toBeUndefined();
    // Картинки переехали: старый адрес → новый, новый пропускаем, прочие хосты — нет
    expect(safeImg('https://s3.grandroleplay.ru/grand-assets/wiki/articles/2026/11/x.webp')).toBe('https://files.nova-gamecloud.com/nova-assets/wiki/articles/2026/11/x.webp');
    expect(safeImg('https://files.nova-gamecloud.com/nova-assets/wiki/a.webp')).toBe('https://files.nova-gamecloud.com/nova-assets/wiki/a.webp');
    expect(safeImg('https://s3.grandroleplay.ru/other/a.webp')).toBeUndefined();
    expect(safeImg('https://evil.example/a.webp')).toBeUndefined();
  });

  it('карта сайта: только статьи, без каталогов', () => {
    const xml = ['jobs/lesorub', 'items/ak-47', 'map', 'catalog/cars', 'donat/promokody'].map((p) => `<url><loc>https://wiki.nova-rp.com/${p}</loc><lastmod>2026-12-01</lastmod></url>`).join('');
    expect(articleUrls(`<urlset>${xml}</urlset>`).map((u) => u.url)).toEqual(['https://wiki.nova-rp.com/jobs/lesorub', 'https://wiki.nova-rp.com/donat/promokody']);
  });

  it('сборка: новые статьи заменяют старые, порядок как на сайте', () => {
    const s = (id: string, title: string) => ({ id, title } as never);
    const r = assemble([s('a', 'A1'), s('b', 'B1')], new Map([['b', s('b', 'B2')], ['c', s('c', 'C')]]), ['c', 'a', 'b']);
    expect(r.map((x: { title: string }) => x.title)).toEqual(['C', 'A1', 'B2']);
  });
});

describe('вики: текст', () => {
  it('абзацы внутри блока не слипаются', () => {
    const b = parseContent('<section data-wiki-block="callout"><blockquote class="is-info"><p><strong>Задания идут по порядку</strong></p><p>Квест проходит новый персонаж.</p></blockquote></section>');
    expect(b[0]).toEqual({ k: 'note', tone: 'info', runs: [{ t: 'Задания идут по порядку', b: 1 }, { t: ' Квест проходит новый персонаж.' }] });
  });
});

describe('вики: главная', () => {
  it('разделы с картинками, популярное, справочники', async () => {
    const { parseHome } = await import('../src/wiki.js');
    const h = parseHome(page('home'));
    expect(h.popular[0]).toEqual({ id: 'bystryi-start/put-novicka', title: 'Путь новичка' });
    expect(h.sections.length).toBeGreaterThanOrEqual(12);
    expect(h.sections[0]).toMatchObject({ id: 'bystryi-start', name: 'Быстрый старт', art: 'https://wiki.nova-rp.com/img/wiki/categories/bystryi-start.webp' });
    expect(h.resources.map((r) => r.title)).toEqual(['Карта мира', 'Предметы', 'Транспорт', 'Сервера']);
    expect(h.catalogs.length).toBe(8);
  });
});

describe('вики: полный слепок', () => {
  it('группы страниц и данные страницы', async () => {
    const { groupOf, needsFetch, pageOf, shardOf } = await import('../src/wiki-raw.js');
    expect(needsFetch(undefined, 'a')).toBe(true);
    expect(needsFetch({ lastmod: 'a' }, 'a')).toBe(false);
    expect(needsFetch({ lastmod: 'a' }, 'b')).toBe(true);
    expect(needsFetch({ lastmod: '' }, '')).toBe(true); // без даты — «Изменения проекта» обновляются каждый раз
    expect(groupOf('https://wiki.nova-rp.com/')).toBe('home');
    expect(groupOf('https://wiki.nova-rp.com/items')).toBe('top');
    expect(groupOf('https://wiki.nova-rp.com/items/ak-47')).toBe('item');
    expect(groupOf('https://wiki.nova-rp.com/vehicles/t20')).toBe('vehicle');
    expect(groupOf('https://wiki.nova-rp.com/catalog/armor')).toBe('catalogIndex');
    expect(groupOf('https://wiki.nova-rp.com/catalog/armor/x')).toBe('catalog');
    expect(groupOf('https://wiki.nova-rp.com/jobs/lesorub')).toBe('article');
    expect(groupOf('https://wiki.nova-rp.com/api/x')).toBeUndefined();
    expect(shardOf('https://wiki.nova-rp.com/items/ak-47', 'item')).toMatch(/^item\/\d\d\.json$/);
    const p = pageOf(page('jobs_lesorub'), 'https://wiki.nova-rp.com/jobs/lesorub', '2026-12-08', 'article')!;
    expect(p.title).toBe('Лесоруб');
    expect(Object.keys(p.data).some((k) => k.startsWith('wiki-article-page'))).toBe(true);
  });
});

describe('вики: справочник', () => {
  it('категории, редкость, предмет с расцветками, машина', async () => {
    const { itemCategory, rarity, toItem, toVehicle } = await import('../src/wiki-catalog.js');
    expect(itemCategory('clothes', 1)).toBe('Верхняя одежда');
    expect(itemCategory('character', 4)).toBe('Оружие');
    expect(itemCategory('summer2026_gold_juice', null)).toBe('Еда и напитки');
    expect(itemCategory('None', null)).toBe('Прочее');
    expect([rarity(null), rarity('b-rare'), rarity('legend'), rarity('b-elite'), rarity('b-race')]).toEqual(['Обычный', 'Редкий', 'Легендарный', 'Элитный', 'Гоночный']);
    const it = toItem({ id: 10, name: 'Мужская верхняя одежда', description: 'Верхняя одежда', rarity: null, weight: 0.3, use_type: 'clothes', slot: 1, gender: 0, image: 'https://ww-cdn.grandrp.site/images/male/11/9_0.png', variants: [{ index: 0, url: 'https://ww-cdn.grandrp.site/images/male/11/9_0.png' }, { index: 1, url: 'https://ww-cdn.grandrp.site/images/male/11/9_1.png' }], crafts: { made_by: [], used_in: [] } });
    expect(it).toEqual({ i: 10, n: 'Мужская верхняя одежда', d: 'Верхняя одежда', c: 'Верхняя одежда', r: 'Обычный', w: 0.3, g: 'м', img: 'male/11/9_0.png', v: ['male/11/9_0.png', 'male/11/9_1.png'] });
    const v = toVehicle({ id: 1, model: 'issi4', name: 'Apocalypse Issi', image: 'https://ww-cdn.grandrp.site/images/allveh/issi4.png', type: 'car', class: 'medium', price: 6000, showroom_price: 6000, sharing_price: 990, tank_size: 70, consumption: 1, truck_size: 5, weight_limit: 30, in_showroom: true, source: 'gta', tuning: { wheels: 89, wheels_blocked: false } });
    expect(v).toMatchObject({ t: 'Легковые', cl: 'Средний класс', p: 6000, rent: 990, show: 1, wheels: 89, src: 'GTA' });
  });
});

describe('рамка машины на картинке', () => {
  it('находит непрозрачную область и даёт отступы в процентах с запасом', async () => {
    const { alphaBox } = await import('../src/wiki-boxes.js');
    const w = 100, h = 50, data = new Uint8Array(w * h * 4);
    for (let y = 10; y < 40; y++) for (let x = 20; x < 70; x++) data[(y * w + x) * 4 + 3] = 255;
    expect(alphaBox({ width: w, height: h, data })).toEqual([18.5, 28.5, 18.5, 18.5]);
    expect(alphaBox({ width: w, height: h, data: new Uint8Array(w * h * 4) })).toBeNull();
  });
});

describe('картинки в пунктах списка', () => {
  it('не теряет картинки внутри li и между пунктами', async () => {
    const { parseContent } = await import('../src/wiki.js');
    // Старый адрес картинок на входе — на выходе новый (вики перенесла картинки, 16.12.2026)
    const S = 'https://s3.grandroleplay.ru/grand-assets/wiki/articles/';
    const N = 'https://files.nova-gamecloud.com/nova-assets/wiki/articles/';
    const b = parseContent(`<ol><li><b>Продать</b> — аптечку.<img src="${S}a.webp" alt="Кнопка" width="200"></li><img src="${S}b.webp" alt="Меню"><li>Без картинки</li></ol>`);
    expect(b).toEqual([{ k: 'list', ordered: 1, items: [[{ t: 'Продать', b: 1 }, { t: ' — аптечку.' }], [{ t: 'Без картинки' }]], pics: [[{ src: `${N}a.webp`, alt: 'Кнопка', w: 200 }, { src: `${N}b.webp`, alt: 'Меню' }], []] }]);
  });
});
