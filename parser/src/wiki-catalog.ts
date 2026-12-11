/*
 * Справочник вики NOVA для программы (решение владельца 11.12.2026: «весь справочник: карточки всех предметов,
 * машин, одежды, каталогов — нажал, посмотрел подробнее, поменял цвета»).
 * Из полного слепка wiki-raw/ (wiki-raw.ts) собирает один компактный файл: предметы, транспорт,
 * 8 каталогов (бронежилеты, рюкзаки, крафт, тату, тюнинг, питомцы, навыки, достижения) и список изменений.
 * Картинки не копируем — только ссылки (адреса на ww-cdn.grandrp.site сокращаем до хвоста).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Общий префикс картинок предметов, машин и каталогов */
export const CDN = 'https://ww-cdn.grandrp.site/images/';
const short = (u: unknown) => (typeof u === 'string' && u.startsWith(CDN) ? u.slice(CDN.length) : typeof u === 'string' && u.startsWith('https://') ? u : undefined);

/** Категории предметов, как в фильтре сайта. Одежда — по слоту, остальное — по типу предмета */
const SLOT: Record<number, string> = { 0: 'Головные уборы', 1: 'Верхняя одежда', 2: 'Майки', 3: 'Аксессуары', 5: 'Штаны', 6: 'Обувь', 7: 'Рюкзаки', 10: 'Очки', 11: 'Часы', 12: 'Маски', 14: 'Серьги', 15: 'Перчатки', 16: 'На плечо' };
const USE: [RegExp, string][] = [
  [/^(character|weapon_attachment)$/, 'Оружие'],
  [/^(real_armor|armor|use_armor_plate)$/, 'Броня'],
  [/^unique_wheels$/, 'Уникальный тюнинг'],
  [/^(pets|custom_pet)$/, 'Питомцы'],
  [/^(food|alcohol|flask)$|juice/, 'Еда и напитки'],
  [/medkit|^(med_kit|bandage|heal_sick|mushroom_heal)$|^adrenalin/, 'Медицина'],
  [/^(container|lottery|roulette)$|_case$/, 'Кейсы и лотереи'],
  [/^(unique_animation|animated_preview)$/, 'Анимации'],
  [/seed|plant|^(drugs|use_flowers)$/, 'Растения и семена'],
  [/^(utility|use_tent|use_fire2?|barricade|firework|inv_level)$|shovel/, 'Инструменты'],
];
export function itemCategory(useType: string | null, slot: number | null): string {
  if (useType === 'clothes') return SLOT[slot ?? -1] ?? 'Одежда';
  for (const [re, name] of USE) if (re.test(useType ?? '')) return name;
  return 'Прочее';
}
/** Редкость, как на сайте: Обычный, Редкий, Гоночный, Элитный, Легендарный */
export function rarity(code: unknown): string {
  const c = String(code ?? '');
  if (/legend/.test(c)) return 'Легендарный';
  if (/elite/.test(c)) return 'Элитный';
  if (/race/.test(c)) return 'Гоночный';
  if (/rare/.test(c) || c === '1') return 'Редкий'; // один предмет на сайте помечен кодом «1» — сайт пишет «Редкий»
  if (/epic/.test(c)) return 'Эпический';
  return 'Обычный';
}

export interface CItem { i: number; n: string; d?: string; c: string; r: string; w: number; g?: 'м' | 'ж'; img?: string; v?: string[]; mk?: CRef[]; us?: CRef[] }
export interface CRef { i: number | string; n: string; img?: string; r?: string; st?: string }
export interface CVehicle { i: number; m: string; n: string; img?: string; t?: string; cl?: string; p?: number; rent?: number; tank?: number; cons?: number; trunk?: number; kg?: number; show?: 1; el?: 1; td?: 1; src: string; wheels?: number; /** количество машин на сервере (лимитированные) */ cnt?: number; /** где машина на картинке: отступы в % [верх, право, низ, лево] */ bb?: [number, number, number, number] }
export interface CCatalog { name: string; cats: Record<string, string>; rows: Record<string, unknown>[] }
export interface CRelease { slug: string; at: string; summary?: string; entries: { t: string; s: string }[] }
export interface WikiCatalog { items: CItem[]; vehicles: CVehicle[]; catalogs: Record<string, CCatalog>; changelog: CRelease[] }

const TYPES: Record<string, string> = { car: 'Легковые', moto: 'Мотоциклы', air: 'Воздушный', water: 'Водный', truck: 'Грузовые', bicycle: 'Велосипеды' };
const CLASSES: Record<string, string> = { medium: 'Средний класс', premium: 'Премиум', sport: 'Спорт', hyper: 'Гипер' };
const KINDS: Record<string, string> = { armor: 'Бронежилеты', backpacks: 'Рюкзаки', crafts: 'Крафт', tattoos: 'Тату', tuning: 'Тюнинг', pets: 'Питомцы', skills: 'Навыки', achievements: 'Достижения' };

type Raw = Record<string, unknown>;
const num = (x: unknown) => (typeof x === 'number' && x > 0 ? x : undefined);
const ref = (x: Raw): CRef => ({ i: x.id as number, n: String(x.name ?? ''), img: short(x.image), r: x.rarity ? rarity(x.rarity) : undefined, st: (x.station as string) || undefined });

export function toItem(x: Raw): CItem {
  const variants = ((x.variants as Raw[] | null) ?? []).map((v) => short(v.url)).filter((u): u is string => !!u);
  const crafts = (x.crafts ?? {}) as { made_by?: Raw[]; used_in?: Raw[] };
  const name = String(x.name ?? '');
  const desc = String(x.description ?? '');
  return {
    i: x.id as number, n: name, d: desc && desc !== name ? desc : undefined,
    c: itemCategory(x.use_type as string | null, x.slot as number | null), r: rarity(x.rarity), w: Number(x.weight ?? 0),
    g: x.gender === 0 ? 'м' : x.gender === 1 ? 'ж' : undefined,
    img: short(x.image), v: variants.length > 1 ? variants : undefined,
    mk: crafts.made_by?.length ? crafts.made_by.map(ref) : undefined,
    us: crafts.used_in?.length ? crafts.used_in.map(ref) : undefined,
  };
}

export function toVehicle(x: Raw): CVehicle {
  const tuning = (x.tuning ?? {}) as { wheels?: number; wheels_blocked?: boolean };
  return {
    i: x.id as number, m: String(x.model ?? ''), n: String(x.name ?? ''), img: short(x.image),
    t: TYPES[x.type as string], cl: CLASSES[x.class as string], p: num(x.showroom_price) ?? num(x.price), rent: num(x.sharing_price),
    tank: num(x.tank_size), cons: num(x.consumption), trunk: num(x.truck_size), kg: num(x.weight_limit),
    show: x.in_showroom ? 1 : undefined, el: x.is_electro ? 1 : undefined, td: x.test_drive_only ? 1 : undefined,
    src: x.source === 'gta' ? 'GTA' : 'Проект', wheels: tuning.wheels_blocked ? undefined : num(tuning.wheels), cnt: num(x.count),
  };
}

/** Картинки внутри строк каталога — тоже коротко, остальное как есть (у каждого каталога свои поля) */
function shrinkRow(v: unknown): unknown {
  if (typeof v === 'string') return short(v) ?? v;
  if (Array.isArray(v)) return v.map(shrinkRow);
  if (v && typeof v === 'object') {
    const o: Raw = {};
    for (const [k, x] of Object.entries(v)) if (x != null && k !== 'article') o[k] = shrinkRow(x);
    return o;
  }
  return v;
}

const pages = (dir: string): Raw[] => {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json')).flatMap((f) => Object.values(JSON.parse(readFileSync(join(dir, f), 'utf8')) as Record<string, Raw>));
};
const firstData = (p: Raw, prefix: string): Raw | undefined => {
  const d = p.data as Raw;
  const k = Object.keys(d).find((x) => x.startsWith(prefix));
  return k ? (d[k] as Raw) : undefined;
};

/** wiki-raw/ → справочник */
export function buildCatalog(rawDir: string): WikiCatalog {
  const items = pages(join(rawDir, 'item')).map((p) => firstData(p, 'wiki-item-')).filter((x): x is Raw => !!x).map(toItem).sort((a, b) => a.i - b.i);
  const vehicles = pages(join(rawDir, 'vehicle')).map((p) => firstData(p, 'wiki-vehicle-')).filter((x): x is Raw => !!x).map(toVehicle).sort((a, b) => a.i - b.i);
  const catalogs: Record<string, CCatalog> = {};
  for (const p of pages(join(rawDir, 'catalogIndex'))) {
    const kind = String(p.url).split('/').pop()!;
    const d = firstData(p, 'wiki-catalog-');
    if (!d || !Array.isArray(d.data)) continue;
    const cats = ((d.meta as Raw | undefined)?.categories ?? {}) as Record<string, string>;
    catalogs[kind] = { name: KINDS[kind] ?? String(p.title ?? kind), cats, rows: (d.data as Raw[]).map((r) => shrinkRow(r) as Raw) };
  }
  const changelog: CRelease[] = [];
  for (const p of pages(join(rawDir, 'top'))) {
    const feed = firstData(p, 'wiki-changelog-feed');
    for (const r of ((feed?.data as Raw[] | undefined) ?? [])) {
      changelog.push({ slug: String(r.slug), at: String(r.published_at ?? ''), summary: (r.summary as string) || undefined, entries: ((r.entries as Raw[]) ?? []).map((e) => ({ t: String(e.type), s: String(e.content) })) });
    }
  }
  changelog.sort((a, b) => b.at.localeCompare(a.at));
  return { items, vehicles, catalogs, changelog };
}
