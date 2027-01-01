// Что показать о месте на «Карте штата»: статьи вики по виду места и зелёная зона по правилам.
import type { Article, Block, Run } from './wiki.svelte';

const SHOP = 'ekonomika/magaziny-247-bary-i-lavki', ROB = 'meropriiatiia/meropriiatie-ograblenie-magazinov-i-bankomatov', TUNE = 'transport/sto-i-tiuning', MONEY = 'ekonomika/nalicnye-i-bank';
const GOS = 'gosudarstvennye-organizacii/', GANG = 'kriminalnye-organizacii/', CAPT = 'kriminalnye-organizacii/zaxvat-territorii-band-kapt', RAID = 'kriminal/reid-bazy-bandy';
/** Вид места → статьи вики, первая — главная: её вступление показано в карточке. Нет статьи о месте — не выдумываем */
export const GUIDES: Record<string, string[]> = {
  'Больница': [GOS + 'emergency-medical-service', 'personaz/smert-ozidanie-medika-i-bolnica'], 'Правительство': [GOS + 'government'], 'FIB': [GOS + 'federal-investigation-bureau'],
  'LSPD': [GOS + 'los-santos-police-department'], 'SAHP': [GOS + 'san-andreas-highway-patrol'], 'Исправительная колония': ['meropriiatiia/meropriiatie-zaxvatzashhita-tiurmy'], 'LifeInvader': [GOS + 'lifeinvader', 'obshhenie/obieiavleniia'],
  'The Ballas Gang': [GANG + 'east-side-ballas', CAPT, RAID], 'The Families': [GANG + 'the-families', CAPT, RAID], 'Los Santos Vagos': [GANG + 'los-santos-vagos', CAPT, RAID], 'Bloods Street Gang': [GANG + 'bloods-street-gang', CAPT, RAID], 'Marabunta Grande': [GANG + 'marabunta-grande', CAPT, RAID],
  'Банкомат': [MONEY, 'kriminal/ograblenie-bankomata'], 'Банк': [MONEY, 'ekonomika/perevody-i-platezi'], 'Центральный банк': [MONEY, 'kriminal/ograblenie-centralnogo-banka'],
  'Магазин 24/7': [SHOP, 'kriminal/ograblenie-magazina-247'], 'Магазин одежды': ['personaz/magazin-odezdy-i-iuvelirnyi'], 'Ювелирный магазин': ['personaz/magazin-odezdy-i-iuvelirnyi'], 'Оружейный магазин': [ROB],
  'Зоомагазин': ['personaz/pitomcy'], 'Торговый рынок': ['ekonomika/personalnaia-torgovaia-lavka'], 'Риэлторское агентство': ['nedvizimost/doma-rieltor', 'nedvizimost/doma-arenda'], 'Бизнес-центр': ['ekonomika/birza-akcii'],
  'СТО': [TUNE], 'Чип-тюнинг': [TUNE], 'Виниловый центр': [TUNE], 'Автомойка': [TUNE], 'Парковка': ['transport/parkovki-i-parkovshhiki'], 'Автоярмарка': ['transport/avtorynok'], 'Автосвалка': ['transport/avtosvalka'], 'Автосалон': ['transport/avtosalon'],
  'Такси': ['jobs/taksist'], 'Каршеринг': ['transport/karsering'], 'Ферма': ['jobs/fermer-2'], 'Нефтяная вышка': ['jobs/neftianik', 'jobs/razvozcik-topliva'], 'Электростанция': ['jobs/elektrik'], 'Лесопилка': ['jobs/lesorub'],
  'База дальнобойщиков': ['jobs/dalnoboishhik'], 'Автобусный парк': ['jobs/voditel-avtobusa'], 'Почта': ['jobs/dostavshhik'], 'Пожарная станция': ['jobs/pozarnyi'], 'Водолаз': ['jobs/batiskaf'], 'Завод RP-билетов': ['meropriiatiia/meropriiatie-zaxvat-zavoda-rp-tiketov'],
  'Барбершоп': ['personaz/parikmaxerskie'], 'Тату-салон': ['personaz/tatu-studiia'], 'Бар': [SHOP], 'Казино': ['kazino/obzor-kazino', 'kazino/koleso-udaci'], 'Арена': ['osnovy-igry/arena'],
};
/** Статья обо всех бизнесах: покупка, склад, налоги, особенности видов */
export const BIZ = 'ekonomika/biznesy';

/** Виды мест, которые правила зелёных зон называют зелёными → пункт правил */
const P: Record<string, string[]> = {
  '2.1': ['Правительство', 'LSPD', 'SAHP', 'FIB', 'Больница'],
  '2.2': ['Лесопилка', 'Электростанция', 'Ферма', 'Нефтяная вышка', 'Такси', 'База дальнобойщиков', 'Автобусный парк', 'Пожарная станция', 'Почта'],
  '2.3': ['Автосалон', 'Продажа водного транспорта гос-ву', 'Продажа воздушного транспорта гос-ву', 'СТО', 'Чип-тюнинг', 'Автомойка', 'Магазин 24/7', 'Магазин одежды', 'Оружейный магазин', 'Ювелирный магазин', 'Парковка', 'АЗС', 'Бар', 'Барбершоп', 'Тату-салон', 'Садовая лавка'],
  '2.4': ['LifeInvader', 'Исправительная колония', 'Центр лицензирования', 'Торговый рынок', 'Стадион', 'Автоярмарка', 'Казино', 'Риэлторское агентство', 'Банк', 'Центральный банк', 'Банкомат', 'Амфитеатр', 'Виниловый центр'],
};
export const GREEN = new Map(Object.entries(P).flatMap(([n, l]) => l.map((t) => [t, n] as const)));

const plain = (r: Run[]) => r.map((x) => x.t).join('').trim();
/** Как вид места назван в таблице «Типы бизнесов» */
const ROW: Record<string, string> = { 'Ферма': 'Ферма (зерно)', 'СТО': 'Тюнинг (СТО)', 'Прокат авто': 'Аренда транспорта', 'Магазин 24/7': 'Магазин', 'Бар': 'Клуб или бар', 'Садовая лавка': 'Магазин соков' };
/** Что статья «Бизнесы» говорит именно об этом виде: что настраивает владелец и особенности. Берётся из статьи, поэтому обновляется вместе с вики */
export function bizNotes(art: Article | undefined, type: string): { sets: string; notes: string[] } {
  const out = { sets: '', notes: [] as string[] }, row = ROW[type] ?? type;
  let here = false;
  for (const b of (art?.blocks ?? []) as Block[]) {
    if (b.k === 'h2' || b.k === 'h3') here = b.k === 'h3' && b.text.trim() === type;
    else if (b.k === 'table' && /владелец/i.test(b.head[1] ?? '')) out.sets = b.rows.find((r) => r[0]?.trim() === row)?.[1] ?? '';
    else if (here && b.k === 'list') out.notes.push(...b.items.map(plain));
    else if (here && b.k === 'p') out.notes.push(plain(b.runs));
  }
  return out;
}

export interface Row { k: string; v: string }
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** Тот же текст вики — строками «название → число» для карточки; что не раскладывается, остаётся заметками */
export function bizRows({ sets, notes }: { sets: string; notes: string[] }): { rows: Row[]; notes: string[] } {
  const rows: Row[] = [], rest: string[] = [], other: string[] = [];
  for (const part of sets.split(/, (?=\S)/).filter(Boolean)) {
    const m = /^(.+?): (.+)$/.exec(part) ?? /^(.+?) (до \d.*)$/.exec(part), got = /^Получает (.+)$/.exec(part);
    if (m) rows.push({ k: cap(m[1]!.replace(/^Цена бензина$/, 'Бензин')), v: m[2]! });
    else if (got) rows.push({ k: 'Доля владельца', v: got[1]! });
    else other.push(part);
  }
  for (const t of notes) {
    const prem = /^Премиальн\S+ топливо стоит ([\d\s]+\$ за литр)/.exec(t), base = /^Базовые цены: (.+?)\.?$/.exec(t);
    if (prem) rows.splice(1, 0, { k: 'Премиум', v: prem[1]! });
    if (base) for (const x of base[1]!.split(/, (?=\S)/)) { const [k, v] = x.split(' — '); if (k && v) rows.push({ k: cap(k), v }); }
    else rest.push(t);
  }
  if (other.length) rows.push({ k: 'Владелец задаёт', v: other.join(', ').toLowerCase().replace('dj', 'DJ') });
  return { rows, notes: rest };
}
