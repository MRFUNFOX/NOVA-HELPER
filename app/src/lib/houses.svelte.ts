// Недвижимость NOVA: дома и квартиры с карты wiki.nova-rp.com (разрешение проекта, 25.12.2026).
// Поиск — только по номеру: искать «все дома игрока» намеренно нельзя.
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
export interface RawHouses { refreshed_at: string; image_base: string; server?: { id?: number; name: string }; servers?: { id: number; name: string }[]; columns: Record<string, unknown[]> }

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
/** Обзорная карта сайта: 2048×2048, одна на все дома */
export const MAP = 'https://wiki.nova-rp.com/img/wiki/map/overview-atlas.webp';
/** Место в игре → точка на обзорной карте (формула карты сайта, уменьшенная в 16 раз) */
export const mapPoint = (h: { x: number; y: number }) => ({ x: (h.x * 1.9553 + 15382.28) / 16, y: (20634.8 - h.y * 1.9553) / 16 });
/** Что с домом сейчас — этим цветом написан статус на карточке. Торги и продажа важнее того, кому дом принадлежит */
export const statusOf = (h: House): Exclude<Status, 'all'> => (h.auction ? 'auction' : h.free ? 'free' : h.sale > 0 ? 'sale' : h.family ? 'family' : 'taken');
const STATUS = { free: ['Свободен', 'Свободна'], taken: ['Занят', 'Занята'], family: ['Семейный', 'Семейная'], auction: ['Аукцион', 'Аукцион'], sale: ['Продаётся', 'Продаётся'] } as const;
/** Квартира — «свободна», дом — «свободен» */
export const statusName = (h: House) => STATUS[statusOf(h)][h.floor ? 1 : 0];
export const money = (n: number) => '$' + n.toLocaleString('ru-RU').replace(/\s/g, ' ');

export function pick(all: House[], f: Filter): House[] {
  const q = f.q.replace(/\D/g, '');
  const out = all.filter((h) =>
    (!q || String(h.id).startsWith(q)) && (f.kind === 'all' || (f.kind === 'flat') === h.floor > 0)
    && (f.status === 'all' || statusOf(h) === f.status) && (!f.cls || h.cls === f.cls) && (!f.garden || h.garden));
  // Точный номер — первым: «79» выше, чем «790»
  return out.sort((a, b) => (f.sort === 'cheap' ? a.state - b.state : f.sort === 'rich' ? b.state - a.state : 0) || (q ? String(a.id).length - String(b.id).length : 0) || a.id - b.id);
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
  status = $state<'idle' | 'loading' | 'error'>('idle');
  #at = 0;
  setServer(id: number) {
    if (id === this.server) return;
    this.server = id;
    try { localStorage.setItem(SERVER, String(id)); } catch { /* нет хранилища */ }
    this.list = [];
    this.updated = '';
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
      this.#at = Date.now();
      this.status = 'idle';
    } catch { if (server === this.server) this.status = 'error'; }
  }
}
export const houses = new Houses();
