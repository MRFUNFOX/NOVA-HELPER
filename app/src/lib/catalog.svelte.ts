// Справочник вики NOVA: предметы, транспорт, 8 каталогов и изменения (решение владельца 11.12.2026:
// «весь справочник — карточки всех предметов, машин, одежды; нажал, посмотрел подробнее, поменял цвета»).
// Файл собирает GitHub раз в сутки из полного слепка вики, программа скачивает его вместе со статьями.
import { backend } from './backend';

export const CDN = 'https://ww-cdn.grandrp.site/images/';
/** Ссылка на картинку: хвосты адресов ww-cdn в файле сокращены */
/** Обрезка пустого места вокруг машины (рамка из базы), чтобы она была крупной и не вылезала за края */
export const crop = (bb?: number[]) => (bb ? `inset(${bb[0]}% ${bb[1]}% ${bb[2]}% ${bb[3]}%)` : undefined);
/** Картинки, которых нет на сервере NOVA (у части тюнинга сайт ссылается на несуществующий файл) — вместо пустой рамки рисуем значок */
export const missing: Record<string, true> = $state({});
export const lost = (src: string | undefined) => { if (src) missing[src] = true; };
/** Заглушки сайта для вещей без картинки (те же файлы, что показывает wiki.nova-rp.com) */
const PH_BASE = 'https://wiki.nova-rp.com/img/wiki/placeholders/';
export const PH = { item: `${PH_BASE}item.webp`, tuning: `${PH_BASE}tuning.webp`, car: `${PH_BASE}car.webp`, moto: `${PH_BASE}motorcycle.webp`, clothes: `${PH_BASE}clothes-missing.webp` };
const CLOTHES = new Set(['Головные уборы', 'Верхняя одежда', 'Майки', 'Аксессуары', 'Штаны', 'Обувь', 'Рюкзаки', 'Очки', 'Часы', 'Маски', 'Серьги', 'Перчатки', 'На плечо']);
export const phItem = (category: string) => (CLOTHES.has(category) ? PH.clothes : PH.item);
export const phVehicle = (type: string | undefined) => (type === 'Мотоциклы' ? PH.moto : PH.car);
export const img = (u: string | undefined | null) => (!u ? '' : u.startsWith('https://') ? u : CDN + u);

export interface CRef { i: number | string; n: string; img?: string; r?: string; st?: string }
export interface CItem { i: number; n: string; d?: string; c: string; r: string; w: number; g?: 'м' | 'ж'; img?: string; v?: string[]; mk?: CRef[]; us?: CRef[] }
export interface CVehicle { i: number; m: string; n: string; img?: string; t?: string; cl?: string; p?: number; rent?: number; tank?: number; cons?: number; trunk?: number; kg?: number; show?: 1; el?: 1; td?: 1; src: string; wheels?: number; cnt?: number; bb?: [number, number, number, number] }
export type Row = Record<string, any>; // строки каталогов: у каждого каталога свои поля (см. KINDS)
export interface CCatalog { name: string; cats: Record<string, string>; rows: Row[] }
export interface CRelease { slug: string; at: string; summary?: string; entries: { t: string; s: string }[] }
export interface WikiCatalog { items: CItem[]; vehicles: CVehicle[]; catalogs: Record<string, CCatalog>; changelog: CRelease[] }

/** Порядок каталогов как в «Справочниках» сайта */
export const KINDS = ['armor', 'tuning', 'backpacks', 'pets', 'crafts', 'skills', 'tattoos', 'achievements'] as const;

/** Цвета редкости (полоска сверху карточки и точка в плашке) */
// Цвета редкости — как на wiki.nova-rp.com
export const RARITY: Record<string, string> = { Обычный: '#6b7280', Редкий: '#3b82f6', Эпический: '#a855f7', Элитный: '#a855f7', Гоночный: '#f97316', Легендарный: '#ffc300' };
const RAR_CODE: Record<string, string> = { common: 'Обычный', rare: 'Редкий', epic: 'Эпический', legendary: 'Легендарный', elite: 'Элитный' };
/** Редкость из строки каталога (там английские коды: common, rare, legendary…) */
export const rar = (code: unknown) => (typeof code === 'string' ? RAR_CODE[code] ?? (RARITY[code] ? code : '') : '');

export const money = (n: number | undefined | null) => (n == null ? '' : '$' + Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' '));
export const kg = (n: number) => `${String(n).replace('.', ',')} кг`;
export const priceText = (p: Row | null | undefined) => {
  if (!p || p.amount == null) return '';
  const v = p.currency === 'donate' ? `${Number(p.amount).toLocaleString('ru-RU')} NC` : money(p.amount);
  return v;
};

class Catalog {
  data = $state.raw<WikiCatalog | null>(null);
  #loaded = false;

  /** Загрузить с диска (после того как вики проверила обновления) */
  async load(force = false) {
    if (this.#loaded && !force) return;
    this.#loaded = true;
    try {
      const json = await backend.wikiCatalogLoad();
      if (json) this.data = JSON.parse(json) as WikiCatalog;
    } catch { /* файла ещё нет — появится после сверки */ }
  }

  item(id: number) { return this.data?.items.find((x) => x.i === id); }
  vehicle(id: number) { return this.data?.vehicles.find((x) => x.i === id); }
  entry(kind: string, id: string) { return this.data?.catalogs[kind]?.rows.find((r) => String(r.id) === id); }
}

export const catalog = new Catalog();

/** У скупщика товар называется иначе, чем в справочнике */
const ITEM_ALIAS: Record<string, string> = { Шкура: 'Шкура животного' };
const itemImgCache = new Map<string, string>();
/** Картинка предмета из справочника вики по названию (для Скупщиков); '' — нет такой */
export function itemImage(name: string): string {
  const d = catalog.data;
  if (!d) return '';
  const hit = itemImgCache.get(name);
  if (hit !== undefined) return hit;
  const want = norm(ITEM_ALIAS[name] ?? name);
  const it = d.items.find((x) => norm(x.n) === want && x.img);
  const url = it ? img(it.img) : '';
  itemImgCache.set(name, url);
  return url;
}

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');
/** Поиск по названиям предметов, машин и записей каталогов — для общего поиска вики.
 *  Сначала названия, которые начинаются с запроса, потом остальные; одинаковая одежда — один раз */
export function searchCatalog(q: string, limit = 24): { route: string; name: string; sub: string; image: string }[] {
  const d = catalog.data;
  const words = norm(q).split(/\s+/).filter((w) => w.length > 1);
  if (!d || !words.length) return [];
  type Hit = { route: string; name: string; sub: string; image: string; score: number };
  const out: Hit[] = [];
  const seen = new Set<string>();
  const score = (...names: string[]) => {
    let best = -1;
    for (const n0 of names) {
      const n = norm(n0);
      if (!words.every((w) => n.includes(w))) continue;
      const s = n === words.join(' ') ? 3 : n.startsWith(words[0]!) || n.split(/[\s-]/).some((t) => t.startsWith(words[0]!)) ? 2 : 1;
      best = Math.max(best, s);
    }
    return best;
  };
  for (const i of d.items) {
    const s = score(i.n);
    if (s < 0 || seen.has(i.n + i.c)) continue;
    seen.add(i.n + i.c);
    out.push({ route: `items/${i.i}`, name: i.n, sub: `Предметы · ${i.c}`, image: img(i.img), score: s + 0.2 });
  }
  for (const v of d.vehicles) { const s = score(v.n, v.m); if (s >= 0) out.push({ route: `vehicles/${v.i}`, name: v.n, sub: `Транспорт · ${v.t ?? v.m}`, image: img(v.img), score: s }); }
  for (const k of KINDS) for (const r of d.catalogs[k]?.rows ?? []) { const s = score(String(r.name ?? '')); if (s >= 0) out.push({ route: `catalog/${k}/${r.id}`, name: r.name, sub: d.catalogs[k]!.name, image: img(r.image), score: s + 0.1 }); }
  return out.sort((a, b) => b.score - a.score).slice(0, limit).map(({ score: _, ...h }) => h);
}
