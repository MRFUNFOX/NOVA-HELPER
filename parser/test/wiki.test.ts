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
    expect(img.k === 'img' && img.src.startsWith('https://s3.grandroleplay.ru/')).toBe(true);
  });

  it('все образцы разбираются и не пустые', () => {
    for (const [f, url] of [['ekonomika_payday', 'ekonomika/payday'], ['kazino_ruletka', 'kazino/ruletka'], ['donat_promokody', 'donat/promokody'], ['bystryi-start_put-novicka', 'bystryi-start/put-novicka']]) {
      const a = parseArticle(page(f!), `https://wiki.nova-rp.com/${url}`);
      expect(a, f).toBeTruthy();
      expect(articleText(a!).length).toBeGreaterThan(500);
    }
  });

  it('в статью не попадают скрипты, чужие картинки и опасные ссылки', () => {
    const b = parseContent('<p>Текст <a href="javascript:alert(1)">тут</a> <b>жирно</b></p><script>alert(1)</script><img src="https://evil.example/x.png"><img src="https://s3.grandroleplay.ru/a.webp" alt="ok">');
    expect(JSON.stringify(b)).not.toContain('javascript');
    expect(JSON.stringify(b)).not.toContain('evil.example');
    expect(b).toContainEqual({ k: 'img', src: 'https://s3.grandroleplay.ru/a.webp', alt: 'ok' });
    expect(safeImg('http://s3.grandroleplay.ru/a.webp')).toBeUndefined();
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
    const { groupOf, pageOf, shardOf } = await import('../src/wiki-raw.js');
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
