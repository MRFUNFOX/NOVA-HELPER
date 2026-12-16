/*
 * Вики NOVA (wiki.nova-rp.com) → статьи для NOVA HELPER (решение владельца 10.12.2026: «брать всё, даже
 * картинки, сверять раз в сутки»; разрешение проекта есть).
 *
 * Сайт отдаёт статьи готовыми страницами (Nuxt): в странице есть JSON с данными статьи — заголовок,
 * раздел, подводка и HTML содержимого из блоков (`data-wiki-block`). Разбираем его в простые блоки
 * без HTML: программа рисует их сама, так никакой чужой разметки или скриптов в неё не попадает.
 * Картинки не копируем: в статье остаётся ссылка на картинку сайта (её грузит программа).
 * Читаем только страницы статей и карту сайта — то, что разрешает robots.txt.
 */
import * as cheerio from 'cheerio';
import type { AnyNode, Element } from 'domhandler';

export const WIKI = 'https://wiki.nova-rp.com';
/** Разделы сайта, которые не статьи (каталоги, карта, онлайн и т. п.) */
const NOT_ARTICLES = new Set(['items', 'vehicles', 'catalog', 'map', 'online', 'changelog', 'admin', 'api', 'favorites', 'search', 'auth']);
/** Откуда можно показывать картинки */
const IMG_HOSTS = ['files.nova-gamecloud.com', 'wiki.nova-rp.com'];
/** Вики перенесла картинки (замечено 16.12.2026): s3.grandroleplay.ru/grand-assets/… отдаёт 404, тот же файл —
 *  files.nova-gamecloud.com/nova-assets/…. Статьи из кеша сборщика (с прежней датой) ещё со старыми адресами. */
const OLD_IMG = 'https://s3.grandroleplay.ru/grand-assets/';
const NEW_IMG = 'https://files.nova-gamecloud.com/nova-assets/';

/** Кусок текста: жирный, курсив, ссылка */
export interface Run { t: string; b?: 1; i?: 1; href?: string }
/** Картинка внутри пункта списка; w — ширина на сайте (маленькие кнопки не растягиваем) */
export interface Pic { src: string; alt: string; w?: number }
export type Block =
  | { k: 'h2' | 'h3'; text: string }
  | { k: 'p'; runs: Run[] }
  /** pics — картинки внутри пунктов (по одному массиву на пункт; старые версии программы их просто не показывают) */
  | { k: 'list'; ordered?: 1; items: Run[][]; pics?: Pic[][] }
  | { k: 'step'; n: string; title: string; runs: Run[] }
  | { k: 'img'; src: string; alt: string; caption?: string }
  | { k: 'table'; head: string[]; rows: string[][] }
  | { k: 'faq'; items: { q: string; a: Run[] }[] }
  | { k: 'facts'; items: { k: string; v: string }[] }
  | { k: 'note'; tone: string; runs: Run[] }
  | { k: 'route'; items: string[] };

export interface WikiArticle {
  /** «jobs/lesorub» — как в адресе сайта */
  id: string;
  title: string;
  url: string;
  section: string;
  sectionName: string;
  lead: string;
  excerpt: string;
  cover?: string;
  updated: string;
  labels: string[];
  facts: { k: string; v: string }[];
  /** «Как работать» в шапке статей о работах */
  chips: string[];
  blocks: Block[];
}

/** Адреса статей из карты сайта: путь из двух частей, не каталоги */
export function articleUrls(sitemapXml: string): { url: string; lastmod: string }[] {
  const out: { url: string; lastmod: string }[] = [];
  for (const m of sitemapXml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = /<loc>([^<]+)<\/loc>/.exec(m[1]!)?.[1]?.trim();
    if (!loc) continue;
    let u: URL;
    try { u = new URL(loc); } catch { continue; }
    if (u.hostname !== 'wiki.nova-rp.com') continue;
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length !== 2 || NOT_ARTICLES.has(parts[0]!)) continue;
    out.push({ url: `${WIKI}/${parts.join('/')}`, lastmod: /<lastmod>([^<]+)<\/lastmod>/.exec(m[1]!)?.[1]?.trim() ?? '' });
  }
  return out;
}

/** Данные страницы Nuxt (__NUXT_DATA__): плоский массив со ссылками по номерам → обычный объект */
export function nuxtData(html: string): Record<string, unknown> | undefined {
  const m = /<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) return undefined;
  const flat = JSON.parse(m[1]!) as unknown[];
  const seen = new Map<number, unknown>();
  const WRAP = new Set(['Reactive', 'ShallowReactive', 'Ref', 'ShallowRef', 'NuxtError']);
  const un = (i: number): unknown => {
    if (seen.has(i)) return seen.get(i);
    const v = flat[i];
    if (Array.isArray(v)) {
      if (typeof v[0] === 'string' && (WRAP.has(v[0]) || ['Date', 'Set', 'Map', 'EmptyRef', 'EmptyShallowRef'].includes(v[0]))) {
        const tag = v[0];
        const r = tag === 'Date' ? v[1] : tag === 'Set' ? v.slice(1).map((x) => un(x as number))
          : tag === 'Map' ? Object.fromEntries(v.slice(1).reduce<[unknown, unknown][]>((a, _x, k, arr) => (k % 2 ? a : [...a, [un(arr[k] as number), un(arr[k + 1] as number)]]), []))
          : tag.startsWith('Empty') ? null : un(v[1] as number);
        seen.set(i, r);
        return r;
      }
      const arr: unknown[] = [];
      seen.set(i, arr);
      for (const x of v) arr.push(un(x as number));
      return arr;
    }
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {};
      seen.set(i, o);
      for (const [k, x] of Object.entries(v)) o[k] = typeof x === 'number' ? un(x) : x;
      return o;
    }
    seen.set(i, v);
    return v;
  };
  return un(0) as Record<string, unknown>;
}

const BLOCK = new Set(['p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'ul', 'ol', 'dd', 'dt', 'tr', 'blockquote']);
const clean = (s: string) => s.replace(/ /g, ' ').replace(/[ \t\r\n]+/g, ' ').trim();

function safeHref(href: string | undefined): string | undefined {
  if (!href) return undefined;
  try {
    const u = new URL(href, WIKI);
    return u.protocol === 'https:' ? u.toString() : undefined;
  } catch { return undefined; }
}

export function safeImg(src: string | undefined): string | undefined {
  if (!src) return undefined;
  try {
    const u = new URL(src, WIKI);
    if (u.protocol !== 'https:') return undefined;
    const s = u.toString();
    if (s.startsWith(OLD_IMG)) return NEW_IMG + s.slice(OLD_IMG.length);
    return IMG_HOSTS.includes(u.hostname) ? s : undefined;
  } catch { return undefined; }
}

/** Текст элемента кусками: жирный, курсив, ссылки; переносы строк — пробел */
function runs($: cheerio.CheerioAPI, el: AnyNode): Run[] {
  const out: Run[] = [];
  const walk = (n: AnyNode, b: boolean, i: boolean, href?: string) => {
    if (n.type === 'text') {
      const t = (n as unknown as { data: string }).data.replace(/ /g, ' ').replace(/[ \t\r\n]+/g, ' ');
      if (!t) return;
      const last = out[out.length - 1];
      if (last && !!last.b === b && !!last.i === i && last.href === href) last.t += t;
      else out.push({ t, ...(b ? { b: 1 as const } : {}), ...(i ? { i: 1 as const } : {}), ...(href ? { href } : {}) });
      return;
    }
    if (n.type !== 'tag') return;
    const e = n as Element;
    const tag = e.tagName.toLowerCase();
    if (tag === 'br') { walk({ type: 'text', data: ' ' } as unknown as AnyNode, b, i, href); return; }
    if (tag === 'img' || tag === 'script' || tag === 'style') return;
    const nb = b || tag === 'strong' || tag === 'b';
    const ni = i || tag === 'em' || tag === 'i';
    const nh = tag === 'a' ? safeHref($(e).attr('href')) : href;
    for (const c of e.children) walk(c, nb, ni, nh);
    // Абзацы внутри блока («<p><b>Заголовок</b></p><p>Текст</p>») — через пробел, а не слитно
    if (BLOCK.has(tag)) walk({ type: 'text', data: ' ' } as unknown as AnyNode, false, false);
  };
  walk(el, false, false);
  for (let k = 1; k < out.length; k++) if (/\s$/.test(out[k - 1]!.t)) out[k]!.t = out[k]!.t.replace(/^\s+/, '');
  for (const r of out) r.t = r.t.replace(/\s{2,}/g, ' ');
  if (out.length) { out[0]!.t = out[0]!.t.replace(/^\s+/, ''); out[out.length - 1]!.t = out[out.length - 1]!.t.replace(/\s+$/, ''); }
  return out.filter((r) => r.t);
}

/** Содержимое статьи (HTML из блоков сайта) → наши блоки */
export function parseContent(html: string): Block[] {
  const $ = cheerio.load(`<div id="root">${html}</div>`);
  const blocks: Block[] = [];
  const img = (e: Element, caption?: string) => {
    const src = safeImg($(e).attr('src'));
    if (src) blocks.push({ k: 'img', src, alt: clean($(e).attr('alt') ?? ''), ...(caption ? { caption } : {}) });
  };
  const pic = (e: Element): Pic | undefined => {
    const src = safeImg($(e).attr('src'));
    const w = Number($(e).attr('width')) || 0;
    return src ? { src, alt: clean($(e).attr('alt') ?? ''), ...(w ? { w } : {}) } : undefined;
  };
  const generic = (e: Element) => {
    const tag = e.tagName.toLowerCase();
    const $e = $(e);
    if (tag === 'h1' || tag === 'h2') { const t = clean($e.text()); if (t) blocks.push({ k: 'h2', text: t }); return; }
    if (tag === 'h3' || tag === 'h4') { const t = clean($e.text()); if (t) blocks.push({ k: 'h3', text: t }); return; }
    if (tag === 'img') { img(e); return; }
    if (tag === 'p') {
      $e.find('img').each((_, x) => img(x));
      const r = runs($, e);
      if (r.length) blocks.push({ k: 'p', runs: r });
      return;
    }
    if (tag === 'ul' || tag === 'ol') {
      // На сайте картинки бывают прямо в пунктах (кнопки меню) и даже между пунктами
      const items: Run[][] = [];
      const pics: Pic[][] = [];
      const before: Element[] = [];
      for (const c of $e.children().toArray()) {
        const t = c.tagName.toLowerCase();
        const found = t === 'img' ? [c] : $(c).find('img').toArray();
        const ps = found.map(pic).filter((x): x is Pic => !!x);
        if (t === 'li') {
          const r = runs($, c);
          if (r.length) { items.push(r); pics.push(ps); } else if (pics.length) pics[pics.length - 1]!.push(...ps); else before.push(...found);
        } else if (pics.length) pics[pics.length - 1]!.push(...ps);
        else before.push(...found);
      }
      before.forEach((x) => img(x));
      if (items.length) blocks.push({ k: 'list', ...(tag === 'ol' ? { ordered: 1 as const } : {}), items, ...(pics.some((x) => x.length) ? { pics } : {}) });
      return;
    }
    if (tag === 'table') {
      const cell = (c: Element) => clean($(c).text());
      const head = $e.find('thead tr').first().children('th,td').toArray().map(cell);
      const rows = $e.find('tbody tr').toArray().map((tr) => $(tr).children('th,td').toArray().map(cell));
      if (!head.length && rows.length) head.push(...rows.shift()!);
      if (head.length || rows.length) blocks.push({ k: 'table', head, rows });
      return;
    }
    if (tag === 'blockquote') { blocks.push({ k: 'note', tone: 'info', runs: runs($, e) }); return; }
    if (tag === 'details') {
      blocks.push({ k: 'faq', items: [{ q: clean($e.children('summary').text()), a: runs($, $e.clone().children('summary').remove().end()[0]!) }] });
      return;
    }
    if (tag === 'dl') {
      const items = $e.find('dt').toArray().map((dt) => ({ k: clean($(dt).text()), v: clean($(dt).next('dd').text()) }));
      if (items.length) blocks.push({ k: 'facts', items });
      return;
    }
    // Обёртки без своего смысла — разбираем содержимое
    for (const c of e.children) if (c.type === 'tag') generic(c as Element);
  };

  for (const node of $('#root').children().toArray()) {
    const $n = $(node);
    const kind = $n.attr('data-wiki-block');
    switch (kind) {
      case 'heading': { const h = $n.find('h1,h2,h3,h4').first(); const t = clean(h.text()); if (t) blocks.push({ k: /h[34]/i.test(h.prop('tagName') ?? '') ? 'h3' : 'h2', text: t }); break; }
      case 'step': {
        const body = $n.find('.wb-step__body').first();
        const title = clean(body.children('h3,h4').first().text());
        const ps = body.clone();
        ps.children('h3,h4').remove();
        blocks.push({ k: 'step', n: clean($n.find('.wb-step__num').first().text()), title, runs: runs($, ps[0]!) });
        body.find('img').each((_, x) => img(x));
        break;
      }
      case 'image': $n.find('img').each((_, x) => img(x, clean($n.find('.wb-caption').text()) || undefined)); break;
      case 'callout': {
        const q = $n.find('blockquote').first();
        const tone = (q.attr('class') ?? '').match(/is-(\w+)/)?.[1] ?? 'info';
        blocks.push({ k: 'note', tone, runs: runs($, q[0] ?? node) });
        break;
      }
      case 'faq': {
        const items = $n.find('details').toArray().map((d) => {
          const $d = $(d);
          const q = clean($d.children('summary').text());
          const a = $d.clone();
          a.children('summary').remove();
          return { q, a: runs($, a[0]!) };
        }).filter((x) => x.q);
        if (items.length) blocks.push({ k: 'faq', items });
        break;
      }
      case 'facts': {
        const items = $n.find('dt').toArray().map((dt) => ({ k: clean($(dt).text()), v: clean($(dt).next('dd').text()) }));
        if (items.length) blocks.push({ k: 'facts', items });
        break;
      }
      case 'route': { const items = $n.find('li').toArray().map((li) => clean($(li).text())).filter(Boolean); if (items.length) blocks.push({ k: 'route', items }); break; }
      default: generic(node as Element);
    }
  }
  // Пустые абзацы и подряд идущие одинаковые картинки не нужны
  return blocks.filter((b, i) => !(b.k === 'p' && !b.runs.length) && !(b.k === 'img' && blocks[i - 1]?.k === 'img' && (blocks[i - 1] as { src: string }).src === b.src));
}

/** Страница статьи → статья (или undefined, если это не статья) */
export function parseArticle(html: string, url: string): WikiArticle | undefined {
  const data = nuxtData(html)?.data as Record<string, Record<string, unknown>> | undefined;
  const a = data && Object.entries(data).find(([k]) => k.startsWith('wiki-article-page'))?.[1];
  if (!a || typeof a.content !== 'string' || typeof a.title !== 'string') return undefined;
  const cat = (a.category ?? {}) as { slug?: string; name?: string };
  const path = new URL(url).pathname.split('/').filter(Boolean);
  // Шапка статьи (факты, метки, «Как работать») есть только в разметке страницы
  const $ = cheerio.load(html);
  const hero = $('#wiki-article-cover');
  const facts = hero.find('.article-fact').toArray().map((f) => ({ k: clean($(f).find('dt').text()), v: clean($(f).find('dd').text()) })).filter((f) => f.k && f.v && !/^Просмотр/i.test(f.k)); // число просмотров устаревает за день
  const labels = hero.find('.article-label').toArray().map((l) => clean($(l).text())).filter(Boolean);
  const chips = hero.find('.article-chip').toArray().map((c) => { const $c = $(c).clone(); $c.find('.article-chip__num').remove(); return clean($c.text()); }).filter(Boolean);
  return {
    id: path.join('/'),
    title: clean(a.title),
    url: `${WIKI}/${path.join('/')}`,
    section: cat.slug ?? path[0] ?? '',
    sectionName: clean(cat.name ?? ''),
    lead: clean(String(a.lead ?? '')),
    excerpt: clean(String(a.excerpt ?? '')),
    cover: safeImg(String(a.cover ?? '')),
    updated: String(a.updated_at ?? ''),
    labels,
    facts,
    chips,
    blocks: parseContent(a.content),
  };
}

/** Текст статьи одной строкой — для поиска и проверки, что статья не пустая */
export function articleText(a: WikiArticle): string {
  const r = (x: Run[]) => x.map((y) => y.t).join('');
  const parts = [a.title, a.lead, ...a.facts.map((f) => `${f.k} ${f.v}`), ...a.chips];
  for (const b of a.blocks) {
    if (b.k === 'h2' || b.k === 'h3') parts.push(b.text);
    else if (b.k === 'p' || b.k === 'note') parts.push(r(b.runs));
    else if (b.k === 'list') parts.push(...b.items.map(r));
    else if (b.k === 'step') parts.push(b.title, r(b.runs));
    else if (b.k === 'table') parts.push(b.head.join(' '), ...b.rows.map((x) => x.join(' ')));
    else if (b.k === 'faq') parts.push(...b.items.map((x) => `${x.q} ${r(x.a)}`));
    else if (b.k === 'facts') parts.push(...b.items.map((x) => `${x.k} ${x.v}`));
    else if (b.k === 'route') parts.push(b.items.join(' → '));
    else if (b.k === 'img' && b.caption) parts.push(b.caption);
  }
  return parts.filter(Boolean).join('\n');
}

/** Главная вики: «Популярное», справочники (карта, предметы…), каталоги и разделы с картинками */
export interface WikiHome {
  popular: { id: string; title: string }[];
  resources: { url: string; title: string; text: string; chip: string; art?: string }[];
  catalogs: { url: string; title: string; text: string; icon?: string; bg?: string }[];
  sections: { id: string; name: string; text: string; art?: string }[];
}

export function parseHome(html: string): WikiHome {
  const $ = cheerio.load(html);
  const abs = (href: string | undefined) => { try { return new URL(href ?? '', WIKI).toString(); } catch { return WIKI; } };
  const idOf = (href: string | undefined) => (href ?? '').split('/').filter(Boolean).join('/');
  const popular = $('.home-hero__popular a').toArray().map((a) => ({ id: idOf($(a).attr('href')), title: clean($(a).text()) })).filter((p) => p.id.includes('/'));
  const resources = $('.resources a.resource').toArray().map((a) => {
    const $a = $(a);
    return { url: abs($a.attr('href')), title: clean($a.find('.resource__title').text()), text: clean($a.find('.resource__text').text()), chip: clean($a.children('.chip').first().text()).replace(/^Проверяем онлайн.*$/, 'Онлайн серверов'), art: safeImg($a.find('.resource__art, .map-preview__image').first().attr('src')) };
  }).filter((r) => r.title);
  const catalogs = $('.catalog-links a.catalog-link').toArray().map((a) => {
    const $a = $(a);
    return { url: abs($a.attr('href')), title: clean($a.find('.catalog-link__title').text()), text: clean($a.find('.catalog-link__text').text()), icon: safeImg($a.find('.catalog-link__icon').attr('src')), bg: safeImg($a.find('.catalog-link__bg').attr('src')) };
  }).filter((c) => c.title);
  const sections = $('a.showcase').toArray().map((a) => {
    const $a = $(a);
    return { id: idOf($a.attr('href')).split('/')[0] ?? '', name: clean($a.find('.showcase__title').text()), text: clean($a.find('.showcase__text').text()), art: safeImg($a.find('.showcase__art').attr('src')) };
  }).filter((s) => s.id && s.name);
  return { popular, resources, catalogs, sections };
}
