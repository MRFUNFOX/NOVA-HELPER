/*
 * Сбор вики NOVA для NOVA HELPER: `tsx src/wiki-cli.ts --out ../out [--accept-shrink]`.
 * Раз в сутки (workflow wiki-db.yml). Скачивает заново только статьи, у которых на сайте
 * поменялась дата (lastmod в карте сайта); остальные берёт из прошлой базы.
 * Пишет в <out>/wiki/: wiki.<hash>.json (все статьи одним файлом) и manifest.signed.json (подпись).
 */
import { createHash, createPrivateKey, sign } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { appendFileSync } from 'node:fs';
import { buildCatalog, CDN } from './wiki-catalog.js';
import { vehicleBoxes } from './wiki-boxes.js';
import { articleText, articleUrls, parseArticle, parseHome, WIKI, type WikiArticle, type WikiHome } from './wiki.js';

/** Версия разборщика: если поменялся разбор статей, все статьи перечитываются один раз */
// 3 — картинки переехали на files.nova-gamecloud.com (16.12.2026)
const PV = 3;
interface Stored extends WikiArticle { lastmod: string; pv?: number }
export interface WikiDb { schema: 1; version: string; generatedAt: string; home?: WikiHome; articles: Stored[] }
export interface WikiManifest { schema: 1; version: string; generatedAt: string; path: string; sha256: string; size: number; count: number;
  /** Справочник: предметы, транспорт, каталоги, изменения (из полного слепка wiki-raw/) */
  catalog?: { path: string; sha256: string; size: number } }

const UA = 'NovaHelperWiki/1.0 (+https://github.com/MRFUNFOX/NOVA-HELPER)';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/xml' } }).catch((e: Error) => e);
    if (!(r instanceof Error) && r.ok) return r.text();
    if (attempt >= 2) throw new Error(`${url}: ${r instanceof Error ? r.message : `HTTP ${r.status}`}`);
    await sleep(3000 * (attempt + 1));
  }
}

/** Порядок статей: как разделы и статьи идут в карте сайта, для стабильного файла */
export function assemble(prev: Stored[], fresh: Map<string, Stored>, order: string[]): Stored[] {
  const byId = new Map(prev.map((a) => [a.id, a]));
  return order.map((id) => fresh.get(id) ?? byId.get(id)).filter((a): a is Stored => !!a);
}

async function main() {
  const args = process.argv.slice(2);
  const out = args[args.indexOf('--out') + 1] ?? 'out';
  const acceptShrink = args.includes('--accept-shrink');
  const dir = join(out, 'wiki');
  mkdirSync(dir, { recursive: true });

  const prevManifest = existsSync(join(dir, 'manifest.json')) ? JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as WikiManifest : undefined;
  const prevDb: WikiDb | undefined = prevManifest && existsSync(join(out, prevManifest.path)) ? JSON.parse(readFileSync(join(out, prevManifest.path), 'utf8')) : undefined;
  const prev = new Map((prevDb?.articles ?? []).map((a) => [a.url, a]));

  const problems0: string[] = [];
  const urls = articleUrls(await get(`${WIKI}/sitemap.xml`));
  if (!urls.length) throw new Error('В карте сайта нет статей — сайт изменился или недоступен');

  // Главная: разделы с картинками, «Популярное», справочники. Не разобралась — берём прошлую
  let home = prevDb?.home;
  try { const h = parseHome(await get(`${WIKI}/`)); if (h.sections.length) home = h; else problems0.push('Главная вики не разобралась'); } catch (e) { problems0.push(String((e as Error).message)); }

  const fresh = new Map<string, Stored>();
  const order: string[] = [];
  const problems: string[] = [...problems0];
  let fetched = 0;
  for (const { url, lastmod } of urls) {
    const old = prev.get(url);
    if (old && old.lastmod === lastmod && lastmod && old.pv === PV) { order.push(old.id); continue; }
    try {
      await sleep(1000); // вежливо: не чаще раза в секунду
      const a = parseArticle(await get(url), url);
      fetched++;
      if (!a || articleText(a).length < 40) { problems.push(`${url}: статья не разобралась`); if (old) order.push(old.id); continue; }
      fresh.set(a.id, { ...a, lastmod, pv: PV });
      order.push(a.id);
    } catch (e) {
      problems.push(String((e as Error).message));
      if (old) order.push(old.id);
    }
  }
  const articles = assemble([...prev.values()], fresh, [...new Set(order)]);
  console.log(`Статей: ${articles.length} (скачано заново ${fetched}, ошибок ${problems.length})`);
  problems.forEach((p) => console.warn('  ' + p));

  const prevCount = prevDb?.articles.length ?? 0;
  if (!acceptShrink && prevCount && articles.length < prevCount * 0.8) {
    throw new Error(`Статей стало сильно меньше (${prevCount} → ${articles.length}). Не публикую. Если так и надо — запустите с accept_shrink.`);
  }

  // Справочник собирается из полного слепка (его кладёт wiki-raw.yml в ту же ветку data)
  let catalog = prevManifest?.catalog;
  const rawDir = join(out, 'wiki-raw');
  if (existsSync(join(rawDir, 'index.json'))) {
    const cat = buildCatalog(rawDir);
    // Рамки машин на картинках — чтобы показывать машину крупно (кеш рядом, качаем только новые)
    const boxes = await vehicleBoxes(cat.vehicles.flatMap((v) => (v.img ? [v.img] : [])), CDN, join(out, 'wiki', 'vehbox.json'));
    for (const v of cat.vehicles) { const b = v.img && boxes[v.img]; if (b) v.bb = b; }
    const body = JSON.stringify(cat);
    const sha = createHash('sha256').update(body).digest('hex');
    if (sha !== catalog?.sha256) {
      catalog = { path: `wiki/catalog.${sha.slice(0, 12)}.json`, sha256: sha, size: Buffer.byteLength(body) };
      writeFileSync(join(out, catalog.path), body);
      console.log(`Справочник: ${(catalog.size / 1048576).toFixed(1)} МБ`);
    }
  }

  const changed = !prevDb || fresh.size > 0 || articles.length !== prevCount || JSON.stringify(home) !== JSON.stringify(prevDb.home) || catalog?.sha256 !== prevManifest?.catalog?.sha256;
  if (!changed) { console.log('Изменений нет'); output('changed', 'false'); return; }

  const now = new Date();
  const version = now.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  const db: WikiDb = { schema: 1, version, generatedAt: now.toISOString(), home, articles };
  const body = JSON.stringify(db);
  const sha256 = createHash('sha256').update(body).digest('hex');
  const path = `wiki/wiki.${sha256.slice(0, 12)}.json`;
  writeFileSync(join(out, path), body);
  const manifest: WikiManifest = { schema: 1, version, generatedAt: db.generatedAt, path, sha256, size: Buffer.byteLength(body), count: articles.length, catalog };
  const manifestJson = JSON.stringify(manifest, null, 1);
  writeFileSync(join(dir, 'manifest.json'), manifestJson);
  const key = process.env.NOVA_SIGNING_KEY;
  if (!key) throw new Error('Ключ подписи не задан (NOVA_SIGNING_KEY)');
  const signature = sign(null, Buffer.from(manifestJson), createPrivateKey(key)).toString('base64');
  writeFileSync(join(dir, 'manifest.signed.json'), JSON.stringify({ manifest: manifestJson, signature }));
  // Старые файлы: держим текущий и прошлый (клиент мог начать скачивание минуту назад)
  const keep = new Set([path, prevManifest?.path, catalog?.path, prevManifest?.catalog?.path].filter(Boolean).map((p) => p!.split('/').pop()));
  for (const f of readdirSync(dir)) if ((f.startsWith('wiki.') || f.startsWith('catalog.')) && !keep.has(f)) rmSync(join(dir, f));
  console.log(`Опубликовано: ${path}, ${(manifest.size / 1024).toFixed(0)} КБ`);
  output('changed', 'true');
}

function output(k: string, v: string) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
}

if (process.argv[1]?.endsWith('wiki-cli.ts')) {
  main().catch((e) => { console.error(String(e?.message ?? e)); process.exit(1); });
}
