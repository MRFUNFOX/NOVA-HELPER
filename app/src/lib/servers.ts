/**
 * Серверы NOVA RP для раздела «Законы» и помощника. Список фиксированный (решение владельца 24.11.2026):
 * новый сервер добавляем вручную, после проверки, как разобрались его законы.
 *
 * Логотипы — оригиналы с официального сайта NOVA, прислал владелец 03.12.2026 (src/assets/servers).
 * Порядок — как на странице серверов NOVA: New Era, Mirage, Horizon.
 * id — как у сборщика правил (slugify названия раздела форума «Сервер | …»).
 */
import horizon from '../assets/servers/horizon.svg';
import mirage from '../assets/servers/mirage.svg';
import newEra from '../assets/servers/new-era.svg';

export interface Server {
  id: string;
  name: string;
  /** Подпись под названием */
  tag: string;
  /** Цвет сервера — из его логотипа */
  color: string;
  logo: string;
}

export const SERVERS: Server[] = [
  { id: 'new-era', name: 'New Era', tag: 'Мир новых возможностей', color: '#4FC9FF', logo: newEra },
  { id: 'mirage', name: 'Mirage', tag: 'Там, где мечты становятся реальностью', color: '#FF9A3D', logo: mirage },
  { id: 'horizon', name: 'Horizon', tag: 'Открой для себя новые горизонты', color: '#20D587', logo: horizon },
];

/** Серверы с отдельной базой законов (04.12.2026): программа скачивает её, только если выбран этот сервер.
 *  Законы Horizon — в основной базе (её читают и старые версии программы). */
export const SPLIT_SERVERS = ['mirage', 'new-era'];
export const serverDb = (id: string) => (SPLIT_SERVERS.includes(id) ? id : undefined);

export const serverById = (id: string | null | undefined) => SERVERS.find((s) => s.id === id);

/** Ключ localStorage: выбор общий для всех окон программы (большое окно, меню в игре) */
export const SERVER_KEY = 'nova.server';

/** Документ относится к серверу? Документы законов: serverId или id вида server/<id>/<тема> */
export function docServer(d: { serverId?: string; id?: string; docId?: string }): string | undefined {
  if (d.serverId) return d.serverId;
  const id = d.id ?? d.docId ?? '';
  return id.startsWith('server/') ? id.split('/')[1] : undefined;
}
