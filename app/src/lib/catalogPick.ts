/**
 * Выбор вещи из справочника вики для учёта (17.12.2026, решение владельца: «один массивный каталог» —
 * предметы, одежда, транспорт, тюнинг… с картинками; у одежды — выбор цвета).
 */
import { img, type WikiCatalog } from './catalog.svelte';

export type Group = 'items' | 'clothes' | 'vehicles' | 'tuning' | 'armor' | 'backpacks' | 'pets' | 'tattoos';
export const GROUPS: { id: Group | 'all'; label: string }[] = [
  { id: 'all', label: 'Всё' }, { id: 'items', label: 'Предметы' }, { id: 'clothes', label: 'Одежда' }, { id: 'vehicles', label: 'Транспорт' },
  { id: 'tuning', label: 'Тюнинг' }, { id: 'armor', label: 'Броня' }, { id: 'backpacks', label: 'Рюкзаки' }, { id: 'pets', label: 'Питомцы' }, { id: 'tattoos', label: 'Тату' },
];
const CLOTHES = new Set(['Головные уборы', 'Верхняя одежда', 'Майки', 'Аксессуары', 'Штаны', 'Обувь', 'Рюкзаки', 'Очки', 'Часы', 'Маски', 'Серьги', 'Перчатки', 'На плечо']);

/** Вещь каталога: `r` — адрес в вики (items/123, vehicles/45, catalog/tuning/7) */
export interface Thing {
  r: string;
  n: string;
  /** Подпись: «Транспорт · легковые», «Верхняя одежда» */
  sub: string;
  img: string;
  group: Group;
  /** Картинки цветов (одежда) */
  colors?: string[];
  price?: number;
  /** Для поиска: название в нижнем регистре, ё → е */
  key: string;
}

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');
let cache: { data: WikiCatalog; list: Thing[] } | null = null;

/** Плоский список всех вещей (один раз на загруженный справочник) */
export function things(data: WikiCatalog): Thing[] {
  if (cache?.data === data) return cache.list;
  const list: Thing[] = [];
  const seen = new Set<string>();
  for (const i of data.items) {
    // Одинаковая одежда у мужчин и женщин — одна строка с пометкой
    const k = `${i.n}|${i.c}|${i.g ?? ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const clothes = CLOTHES.has(i.c);
    list.push({ r: `items/${i.i}`, n: i.n, sub: i.g ? `${i.c} · ${i.g === 'м' ? 'мужская' : 'женская'}` : i.c, img: img(i.img), group: clothes ? 'clothes' : 'items', ...(i.v && i.v.length > 1 ? { colors: i.v.map(img) } : {}), key: norm(i.n) });
  }
  for (const v of data.vehicles) list.push({ r: `vehicles/${v.i}`, n: v.n, sub: `Транспорт · ${(v.t ?? v.m).toLowerCase()}`, img: img(v.img), group: 'vehicles', ...(v.p ? { price: v.p } : {}), key: norm(`${v.n} ${v.m}`) });
  for (const g of ['tuning', 'armor', 'backpacks', 'pets', 'tattoos'] as const) {
    const c = data.catalogs[g];
    for (const r of c?.rows ?? []) {
      if (!r.name) continue;
      const price = typeof r.price === 'object' && r.price?.currency !== 'donate' ? Number(r.price?.amount) || undefined : undefined;
      list.push({ r: `catalog/${g}/${r.id}`, n: String(r.name), sub: [c!.name, r.category].filter(Boolean).join(' · '), img: img(r.image), group: g, ...(price ? { price } : {}), key: norm(String(r.name)) });
    }
  }
  cache = { data, list };
  return list;
}

/** Поиск: сначала названия, которые начинаются с запроса, потом со словом с начала, потом остальные */
export function find(list: Thing[], q: string, group: Group | 'all' = 'all', limit = 60): Thing[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  const pool = group === 'all' ? list : list.filter((t) => t.group === group);
  if (!words.length) return pool.slice(0, limit);
  const scored: [number, Thing][] = [];
  for (const t of pool) {
    if (!words.every((w) => t.key.includes(w))) continue;
    const s = t.key.startsWith(words[0]!) ? 3 : t.key.split(/[\s-]+/).some((p) => p.startsWith(words[0]!)) ? 2 : 1;
    scored.push([s * 1000 - Math.min(t.key.length, 999), t]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map((x) => x[1]);
}

/** Выбранная вещь в записи учёта */
export interface Picked { r: string; n: string; img?: string; q: number }
