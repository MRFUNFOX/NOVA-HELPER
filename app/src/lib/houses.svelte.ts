// Недвижимость NOVA: дома и квартиры с карты wiki.nova-rp.com (разрешение проекта, 25.12.2026).
// Поиск — по номеру, нику владельца и названию семьи (решение владельца; на карте вики такой поиск тоже есть).
import { backend } from './backend';

/** Как часто список обновляется у сборщика и в программе */
export const EVERY = 30 * 60e3;
export interface House {
  id: number; image: string; cls: number; owner: string; free: boolean; family: string; garden: boolean; floor: number;
  /** На сколько дней оплачен (сверено владельцем в игре, 25.12.2026); undefined — в списке нет такого поля */
  days?: number;
  x: number; y: number; state: number; sale: number; saleDays: number; auction: boolean; bid: number; bidder: string;
}
export type Kind = 'all' | 'house' | 'flat';
export type Status = 'all' | 'free' | 'taken' | 'family' | 'auction' | 'sale';
export interface Filter { q: string; kind: Kind; status: Status; cls: number; garden: boolean; sort: 'id' | 'cheap' | 'rich' }
/** Кто владеет бизнесом на выбранном сервере (в одном файле с домами) */
export interface BizOwner { owner: string; free: boolean }
export interface RawHouses { biz?: { refreshed_at: string; id: number[]; owner: string[]; free: number[] }; refreshed_at: string; image_base: string; server?: { id?: number; name: string }; servers?: { id: number; name: string }[]; columns: Record<string, unknown[]> }

/** Сайт отдаёт таблицу по столбцам — собираем обычные записи */
export function decode(raw: RawHouses): House[] {
  const c = raw.columns;
  const num = (k: string, i: number) => Number(c[k]?.[i]) || 0;
  const str = (k: string, i: number) => String(c[k]?.[i] ?? '');
  return (c.id ?? []).map((id, i) => ({
    id: Number(id), image: c.image?.[i] ? raw.image_base + str('image', i) : '', cls: num('house_class', i) + 1,
    owner: str('owner', i), free: !!num('is_available', i), family: str('family', i), garden: !!num('is_garden', i), floor: num('apartment_floor', i),
    days: c.days ? num('days', i) : undefined, x: num('x', i), y: num('y', i), state: num('state_price', i), sale: num('sale_price', i), saleDays: num('sale_days', i),
    auction: !!num('on_auction', i), bid: num('auction_price', i), bidder: str('auction_bidder', i),
  }));
}
/** Что с домом сейчас — этим цветом написан статус на карточке. Торги и продажа важнее того, кому дом принадлежит */
export const statusOf = (h: House): Exclude<Status, 'all'> => (h.auction ? 'auction' : h.free ? 'free' : h.sale > 0 ? 'sale' : h.family ? 'family' : 'taken');
const STATUS = { free: ['Свободен', 'Свободна'], taken: ['Занят', 'Занята'], family: ['Семейный', 'Семейная'], auction: ['Аукцион', 'Аукцион'], sale: ['Продаётся', 'Продаётся'] } as const;
/** Квартира — «свободна», дом — «свободен» */
export const statusName = (h: House) => STATUS[statusOf(h)][h.floor ? 1 : 0];
export const money = (n: number) => '$' + n.toLocaleString('ru-RU').replace(/\s/g, ' ');

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/[_\s]+/g, ' ').trim();
/** Насколько дом подходит к запросу: 0 — нет, 3 — точное имя, 2 — имя начинается так, 1 — все слова встретились */
function byName(h: House, q: string): number {
  if (h.free) return 0;
  let best = 0;
  for (const n of [norm(h.owner), norm(h.family)]) {
    if (!n) continue;
    if (n === q) return 3;
    if (n.startsWith(q)) best = 2;
    else if (!best && q.split(' ').every((w) => n.includes(w))) best = 1;
  }
  return best;
}
/** «семья Stone» и «Stone» — один и тот же запрос */
const nameQuery = (s: string) => norm(s).replace(/^семь[яи] (?=.)/, '');

export function pick(all: House[], f: Filter): House[] {
  const text = nameQuery(f.q);
  const number = /^[#№\s\d]*$/.test(text);
  const q = number ? text.replace(/\D/g, '') : '';
  // Одна буква подошла бы почти всем — ждём вторую
  const rank = new Map<number, number>();
  if (!number && text.length > 1) for (const h of all) { const r = byName(h, text); if (r) rank.set(h.id, r); }
  const named = !number && text.length > 1;
  const out = all.filter((h) =>
    (!q || String(h.id).startsWith(q)) && (!named || rank.has(h.id)) && (f.kind === 'all' || (f.kind === 'flat') === h.floor > 0)
    && (f.status === 'all' || statusOf(h) === f.status) && (!f.cls || h.cls === f.cls) && (!f.garden || h.garden));
  // Точный номер — первым: «79» выше, чем «790»
  return out.sort((a, b) => (named ? rank.get(b.id)! - rank.get(a.id)! : 0) || (f.sort === 'cheap' ? a.state - b.state : f.sort === 'rich' ? b.state - a.state : 0) || (q ? String(a.id).length - String(b.id).length : 0) || a.id - b.id);
}

/** Сервер по умолчанию — Horizon: по нему в программе законы и ИИ */
const HORIZON = 6;
const SERVER = 'nova.housesServer';
function saved(): number { try { return Number(localStorage.getItem(SERVER)) || HORIZON; } catch { return HORIZON; } }

class Houses {
  server = $state(saved());
  servers = $state.raw<{ id: number; name: string }[]>([{ id: HORIZON, name: 'Horizon' }]);
  list = $state.raw<House[]>([]);
  updated = $state('');
  biz = $state.raw<Map<number, BizOwner>>(new Map());
  bizUpdated = $state('');
  status = $state<'idle' | 'loading' | 'error'>('idle');
  #at = 0;
  setServer(id: number) {
    if (id === this.server) return;
    this.server = id;
    try { localStorage.setItem(SERVER, String(id)); } catch { /* нет хранилища */ }
    this.list = [];
    this.updated = '';
    this.biz = new Map();
    this.bizUpdated = '';
    void this.start(true);
  }

  /** Загрузить список; пока раздел открыт — раз в 30 минут. Не вышло — остаётся прежний, время обновления видно в разделе */
  async start(force = false) {
    const server = this.server;
    if ((this.status === 'loading' && !force) || (!force && this.list.length && Date.now() - this.#at < EVERY)) return;
    this.status = 'loading';
    try {
      const raw = JSON.parse(await backend.housesLoad(server)) as RawHouses;
      if (server !== this.server) return; // пока грузили, выбрали другой сервер
      if (raw.servers?.length) this.servers = raw.servers;
      this.list = decode(raw);
      this.updated = raw.refreshed_at;
      const b = raw.biz;
      this.biz = new Map((b?.id ?? []).map((id, i) => [id, { owner: b!.owner[i] ?? '', free: !!b!.free[i] }]));
      this.bizUpdated = b?.refreshed_at ?? '';
      this.#at = Date.now();
      this.status = 'idle';
    } catch { if (server === this.server) this.status = 'error'; }
  }
}
export const houses = new Houses();

/** Фильтры общие у каталога и карты: выбрал «Аукцион» в одном — то же видно в другом. Поиск у каждого свой */
export type Filters = Omit<Filter, 'q'>;
const CLEAR: Filters = { kind: 'all', status: 'all', cls: 0, garden: false, sort: 'id' };
export const filters = $state<Filters>({ ...CLEAR });
export function clearFilters() { Object.assign(filters, CLEAR, { sort: filters.sort }); }
/** Запрос каталога: остаётся, когда вернулись с карты */
export const catalog = $state({ q: '' });
/** Переходят к этому дому — фильтры не должны его прятать */
export function reveal(h: House) { if (!pick([h], { ...filters, q: '' }).length) clearFilters(); }
