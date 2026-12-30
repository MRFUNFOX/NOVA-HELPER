/*
 * Полный слепок вики NOVA (решение владельца 10.12.2026: «собери все данные оттуда и сделай базу данных,
 * от которой будем делать дизайн»). Разрешение проекта на копирование есть.
 *
 * `tsx src/wiki-raw.ts --out ../out [--budget-min 320]`
 * Берёт все страницы из карты сайта (статьи, предметы, транспорт, каталоги, карта, сервера, изменения),
 * из каждой — данные страницы (то, из чего сайт её рисует) и кладёт в wiki-raw/ ветки data.
 * Вежливо: 1 запрос в секунду. Первый сбор долгий (~13 тыс. страниц), поэтому есть лимит времени:
 * что не успели — доберём в следующий запуск. Дальше качаем только страницы с новой датой в карте сайта.
 * /api/ сайта не трогаем (запрещено в robots.txt) — только обычные страницы.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as cheerio from 'cheerio';
import { nuxtData, WIKI } from './wiki.js';

export type Group = 'home' | 'top' | 'article' | 'item' | 'vehicle' | 'catalog' | 'catalogIndex';
export interface RawPage {
  url: string; group: Group; lastmod: string; fetchedAt: string;
  title: string; description: string; image: string;
  /** Данные страницы из __NUXT_DATA__ (ключ → значение), без общих для всех страниц */
  data: Record<string, unknown>;
}
interface IndexEntry { lastmod: string; group: Group; shard: string; fetchedAt: string }

const UA = 'NovaHelperWiki/1.0 (+https://github.com/MRFUNFOX/NOVA-HELPER)';
const SHARDS: Record<Group, number> = { home: 1, top: 1, article: 4, item: 64, vehicle: 16, catalog: 32, catalogIndex: 1 };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function groupOf(url: string): Group | undefined {
  let u: URL;
  try { u = new URL(url); } catch { return undefined; }
  if (u.hostname !== 'wiki.nova-rp.com') return undefined;
  const p = u.pathname.split('/').filter(Boolean);
  if (['admin', 'api', 'favorites', 'search', 'auth'].includes(p[0] ?? '')) return undefined;
  if (!p.length) return 'home';
  if (p.length === 1) return 'top';
  if (p[0] === 'items') return 'item';
  if (p[0] === 'vehicles') return 'vehicle';
  if (p[0] === 'catalog') return p.length === 2 ? 'catalogIndex' : 'catalog';
  return p.length === 2 ? 'article' : undefined;
}

export function shardOf(url: string, group: Group): string {
  let h = 2166136261;
  for (const c of url) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return `${group}/${String(h % SHARDS[group]).padStart(2, '0')}.json`;
}

/** Ключи данных, одинаковые для всех страниц (меню, настройки сайта) — не повторяем их 13 тысяч раз */
const GLOBAL = /^(i-[a-z]+:|wiki-nav|wiki-menu|site-|layout|header|footer|nuxt|i18n|\$)/i;

/**
 * Страница записи каталога (catalog/armor/1270) несёт весь каталог целиком (сотни записей).
 * Оставляем только свою запись: весь список и так есть на странице каталога (catalog/armor).
 */
export function compact(page: RawPage): RawPage {
  if (page.group !== 'catalog') return page;
  const id = page.url.split('/').pop();
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(page.data)) {
    const list = (v as { data?: unknown })?.data;
    if (k.startsWith('wiki-catalog-') && Array.isArray(list)) {
      const entry = list.find((e) => String((e as { id?: unknown })?.id) === id);
      data[k] = { entry: entry ?? null, meta: (v as { meta?: unknown }).meta };
    } else data[k] = v;
  }
  return { ...page, data };
}

export function pageOf(html: string, url: string, lastmod: string, group: Group): RawPage | undefined {
  const root = nuxtData(html);
  const data = (root?.data ?? {}) as Record<string, unknown>;
  const kept: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) if (!GLOBAL.test(k) && v != null) kept[k] = v;
  // Общие данные сайта (структура разделов, сервера) — одинаковы на всех страницах, берём только с главных.
  // grand-id — вход на сайт, не нужен и не сохраняется.
  if (group === 'home' || group === 'top') {
    for (const [k, v] of Object.entries((root?.pinia ?? {}) as Record<string, unknown>)) if (k !== 'grand-id' && v != null) kept[`pinia:${k}`] = v;
  }
  const $ = cheerio.load(html);
  const meta = (p: string) => $(`meta[property="${p}"], meta[name="${p}"]`).attr('content') ?? '';
  const title = $('title').first().text().replace(/\s*—\s*NOVA RP Вики\s*$/, '').trim();
  if (!title && !Object.keys(kept).length) return undefined;
  return compact({ url, group, lastmod, fetchedAt: new Date().toISOString(), title, description: meta('og:description') || meta('description'), image: meta('og:image'), data: kept });
}

async function get(url: string): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/xml' } }).catch((e: Error) => e);
    if (!(r instanceof Error) && r.ok) return r.text();
    const status = r instanceof Error ? 0 : r.status;
    if (status === 404 || attempt >= 3) throw new Error(`${url}: ${r instanceof Error ? r.message : `HTTP ${status}`}`);
    await sleep(status === 429 ? 60_000 : 5000 * (attempt + 1));
  }
}

/**
 * Скачивать ли страницу. Без даты в карте сайта (главная, «Изменения проекта» и ещё 4) — всегда:
 * узнать, изменилась ли она, больше неоткуда. До 30.12.2026 такие не обновлялись вовсе, и изменения застряли на 5 декабря.
 */
export const needsFetch = (known: { lastmod: string } | undefined, lastmod: string) => !known || !lastmod || known.lastmod !== lastmod;

const readJson = <T>(p: string, d: T): T => (existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : d);

async function main() {
  const args = process.argv.slice(2);
  const out = join(args[args.indexOf('--out') + 1] ?? 'out', 'wiki-raw');
  const budget = Number(args[args.indexOf('--budget-min') + 1] ?? 320) * 60_000;
  const t0 = Date.now();
  mkdirSync(out, { recursive: true });

  const index = readJson<Record<string, IndexEntry>>(join(out, 'index.json'), {});
  const xml = await get(`${WIKI}/sitemap.xml`);
  const urls: { url: string; lastmod: string; group: Group }[] = [];
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = /<loc>([^<]+)<\/loc>/.exec(m[1]!)?.[1]?.trim();
    const group = loc && groupOf(loc);
    if (loc && group) urls.push({ url: loc.replace(/\/$/, '') || WIKI, lastmod: /<lastmod>([^<]+)<\/lastmod>/.exec(m[1]!)?.[1]?.trim() ?? '', group });
  }
  if (urls.length < 100) throw new Error(`В карте сайта всего ${urls.length} страниц — сайт изменился или недоступен`);

  // Сначала то, чего ещё нет, потом изменившееся; статьи и каталоги — раньше длинного списка предметов
  const order: Group[] = ['home', 'top', 'article', 'catalogIndex', 'catalog', 'vehicle', 'item'];
  const todo = urls
    .filter((u) => needsFetch(index[u.url], u.lastmod))
    .sort((a, b) => Number(!!index[a.url]) - Number(!!index[b.url]) || order.indexOf(a.group) - order.indexOf(b.group));
  console.log(`Страниц в карте сайта: ${urls.length}, нужно скачать: ${todo.length}`);

  const shards = new Map<string, Record<string, RawPage>>();
  const shard = (name: string) => {
    if (!shards.has(name)) shards.set(name, readJson<Record<string, RawPage>>(join(out, name), {}));
    return shards.get(name)!;
  };
  let done = 0, failed = 0;
  for (const u of todo) {
    if (Date.now() - t0 > budget) { console.log(`Лимит времени: остальное (${todo.length - done - failed}) — в следующий запуск`); break; }
    try {
      await sleep(1000);
      const page = pageOf(await get(u.url), u.url, u.lastmod, u.group);
      if (!page) { failed++; continue; }
      const name = shardOf(u.url, u.group);
      shard(name)[u.url] = page;
      index[u.url] = { lastmod: u.lastmod, group: u.group, shard: name, fetchedAt: page.fetchedAt };
      if (++done % 500 === 0) console.log(`  скачано ${done}…`);
    } catch (e) {
      failed++;
      console.warn('  ' + String((e as Error).message));
    }
  }

  // Страницы, которых больше нет в карте сайта, убираем
  // Старые записи каталогов с полным списком внутри — переписать один раз в сжатом виде
  for (const e of Object.values(index)) if (e.group === 'catalog') shard(e.shard);
  const live = new Set(urls.map((u) => u.url));
  for (const [url, e] of Object.entries(index)) if (!live.has(url)) { delete shard(e.shard)[url]; delete index[url]; }

  for (const [name, pages] of shards) {
    mkdirSync(join(out, name.split('/')[0]!), { recursive: true });
    for (const [u, pg] of Object.entries(pages)) pages[u] = compact(pg);
    writeFileSync(join(out, name), JSON.stringify(pages));
  }
  writeFileSync(join(out, 'index.json'), JSON.stringify(index));
  const counts: Record<string, number> = {};
  for (const e of Object.values(index)) counts[e.group] = (counts[e.group] ?? 0) + 1;
  const left = urls.filter((u) => !index[u.url]).length;
  writeFileSync(join(out, 'summary.json'), JSON.stringify({ updatedAt: new Date().toISOString(), inSitemap: urls.length, collected: Object.keys(index).length, left, counts }, null, 1));
  console.log(`Готово: скачано ${done}, ошибок ${failed}. Всего в базе ${Object.keys(index).length} из ${urls.length}.`, counts);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${done > 0 || shards.size > 0}\n`);
}

if (process.argv[1]?.endsWith('wiki-raw.ts')) {
  main().catch((e) => { console.error(String(e?.message ?? e)); process.exit(1); });
}
