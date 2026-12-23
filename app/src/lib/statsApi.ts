// Чтение статистики для «Управления» (вкладки «Обзор» и «Онлайн») со своего сборщика на mihail.ee.
// Сборщик сам спрашивает сервер команды, есть ли у вошедшего флаг «Статистика» или «Онлайн».
import { learn } from './learn.svelte';

const BASE = (() => {
  try { return new URLSearchParams(location.search).get('statsapi') || 'https://mihail.ee/stats'; } catch { return 'https://mihail.ee/stats'; }
})();

export interface Kpi { users: number; sessions: number; new: number; avgMin: number }
export interface Overview {
  days: number; kpi: Kpi; prev: Kpi;
  series: { d: string; users: number; new: number }[];
  features: { k: string; n: number }[]; errors: { k: string; n: number }[];
  versions: { v: string; n: number }[]; hours: number[];
}
export interface Region { cc: string; region: string; n: number; lat: number | null; lon: number | null }
export type SessState = 'game' | 'center' | 'left';
export interface Sess { id: string; who: string; started: string; sec: number; v: string; cc: string; region: string; isNew: boolean; state: SessState; feats: string[] }
export interface Online { now: number; game: number; regions: Region[]; avgMin: number; peak: { n: number; at: string | null }; sessions: Sess[] }

export class StatsError extends Error {}

async function get<T>(path: string): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${BASE}/${path}`, { headers: { Authorization: `Bearer ${learn.bearer ?? ''}` }, cache: 'no-store' });
  } catch { throw new StatsError('Нет связи с сервером статистики'); }
  if (r.status === 401) throw new StatsError('Вход в «Управление» устарел — войдите заново');
  if (r.status === 403) throw new StatsError('Нет доступа: Dev не выдал этот флаг');
  if (!r.ok) throw new StatsError('Сервер статистики сейчас не отвечает');
  return r.json() as Promise<T>;
}

export const statsApi = {
  overview: (days: 7 | 30 | 90) => get<Overview>(`overview?days=${days}`),
  online: () => get<Online>('online'),
};

/** Московское время: «23.12.2026 | 22:41:45» */
export function msk(iso: string, withDate = true) {
  const d = new Date(Date.parse(iso) + 3 * 3600e3);
  const p = (n: number) => String(n).padStart(2, '0');
  const time = `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
  return withDate ? `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} | ${time}` : time.slice(0, 5);
}

export function dur(sec: number) {
  if (sec < 60) return '—';
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} мин` : `${Math.floor(m / 60)} ч ${String(m % 60).padStart(2, '0')} мин`;
}

/** Флаг страны картинкой (эмодзи-флаги Windows не показывает). Грузятся по одному, по мере надобности. */
const flags = import.meta.glob('/node_modules/flag-icons/flags/4x3/*.svg', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>;
const cache = new Map<string, Promise<string | null>>();
export function flagUrl(cc: string): Promise<string | null> {
  const k = `/node_modules/flag-icons/flags/4x3/${(cc || 'xx').toLowerCase()}.svg`;
  if (!cache.has(k)) cache.set(k, flags[k] ? flags[k]() : Promise.resolve(null));
  return cache.get(k)!;
}
