/*
 * Недвижимость NOVA для раздела «Вики → Недвижимость»: `tsx src/houses-cli.ts --out ../houses-out`.
 * Раз в 30 минут (workflow houses.yml), по запросу на сервер, один сборщик на всех игроков. Адрес /api/ закрыт для программ в robots.txt —
 * берём по отдельному разрешению проекта NOVA (получено владельцем 25.12.2026).
 * По одному подписанному файлу на сервер: houses-<id>.signed.json. Историю не храним: ветка houses каждый раз перезаписывается.
 */
import { createPrivateKey, sign } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const API = 'https://wiki.nova-rp.com/api/proxy';
const UA = 'NovaHelperWiki/1.0 (+https://github.com/MRFUNFOX/NOVA-HELPER)';
/** Только то, что показывает программа */
const NEED = ['id', 'x', 'y', 'owner', 'state_price', 'is_available', 'family', 'house_class', 'sale_price', 'sale_days', 'apartment_floor', 'is_garden', 'on_auction', 'auction_price', 'auction_bidder', 'image', 'days'] as const;
const MIN = 1000;

export interface Server { id: number; name: string }
/** Бизнесы для «Карты штата»: номер, владелец, свободен ли. Места, названия и цены одинаковы на всех серверах и встроены в программу */
export interface Biz { refreshed_at: string; id: number[]; owner: string[]; free: number[] }
export interface HousesFile { schema: 1; biz?: Biz; servers?: Server[]; refreshed_at: string; image_base: string; server?: { id?: number; name: string }; columns: Record<string, unknown[]> }

/** Проверить ответ сайта и оставить нужное. Ошибка — не публикуем, у игроков останется прошлый список */
export function clean(raw: any, min = MIN): HousesFile {
  const cols = raw?.columns;
  const n = Array.isArray(cols?.id) ? cols.id.length : 0;
  if (n < min) throw new Error(`Домов слишком мало (${n}) — сайт изменился или отдал не всё`);
  const columns: Record<string, unknown[]> = {};
  for (const k of NEED) {
    if (!Array.isArray(cols[k]) || cols[k].length !== n) throw new Error(`Нет столбца «${k}» — формат сайта изменился`);
    columns[k] = cols[k];
  }
  if (!/^https:\/\/cdn\.nova-gamecloud\.com\//.test(raw.image_base)) throw new Error(`Неизвестный адрес картинок: ${raw.image_base}`);
  if (Number.isNaN(Date.parse(raw.refreshed_at))) throw new Error('Нет времени обновления');
  return { schema: 1, refreshed_at: raw.refreshed_at, image_base: raw.image_base, server: raw.server?.name ? { id: raw.server.id, name: raw.server.name } : undefined, columns };
}

/** Владельцы бизнесов; чужой сервер или обрезанный ответ — ошибка */
export function cleanBiz(raw: any, server: number, min = 200): Biz {
  const l = Array.isArray(raw?.data) ? raw.data : [];
  if (raw?.server?.id !== server) throw new Error(`бизнесы: просили сервер ${server}, пришёл ${raw?.server?.id}`);
  if (l.length < min) throw new Error(`бизнесов слишком мало (${l.length})`);
  if (!l.every((b: any) => Number.isInteger(b?.id) && typeof b.is_available === 'boolean')) throw new Error('бизнесы: формат сайта изменился');
  if (Number.isNaN(Date.parse(raw.refreshed_at))) throw new Error('бизнесы: нет времени обновления');
  return { refreshed_at: raw.refreshed_at, id: l.map((b: any) => b.id), owner: l.map((b: any) => String(b.owner ?? '')), free: l.map((b: any) => Number(b.is_available)) };
}

/** Открытые серверы проекта */
export function openServers(raw: any): Server[] {
  const l = (Array.isArray(raw) ? raw : raw?.data ?? []).filter((s: any) => Number.isInteger(s?.id) && s.name && s.is_active && s.is_public && s.status === 'open');
  if (!l.length) throw new Error('Список серверов пуст');
  return l.map((s: any) => ({ id: s.id, name: String(s.name) }));
}

async function get(url: string): Promise<any> {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(60e3) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

async function main() {
  const args = process.argv.slice(2);
  const out = args[args.indexOf('--out') + 1] ?? 'houses-out';
  const key = process.env.NOVA_SIGNING_KEY;
  if (!key) throw new Error('Ключ подписи не задан (NOVA_SIGNING_KEY)');
  mkdirSync(out, { recursive: true });
  const servers = openServers(await get(`${API}/servers`));
  for (const srv of servers) {
    await new Promise((ok) => setTimeout(ok, 1500));
    const file = clean(await get(`${API}/public/wiki/map-houses?format=columns&server_id=${srv.id}`));
    // Сайт молча отдаёт сервер по умолчанию, если не понял номер, — чужой список не публикуем
    if (file.server?.id !== srv.id) throw new Error(`Просили ${srv.name}, пришёл ${file.server?.name}`);
    // Бизнесы — дополнение: не вышло — дома публикуем всё равно
    await new Promise((ok) => setTimeout(ok, 1500));
    try { file.biz = cleanBiz(await get(`${API}/public/wiki/map-businesses?server_id=${srv.id}`), srv.id); } catch (e: any) { console.warn(`${srv.name}: ${e?.message ?? e}`); }
    const manifest = JSON.stringify({ ...file, servers });
    const signature = sign(null, Buffer.from(manifest), createPrivateKey(key)).toString('base64');
    writeFileSync(join(out, `houses-${srv.id}.signed.json`), JSON.stringify({ manifest, signature }));
    console.log(`${srv.name}: ${(manifest.length / 1024).toFixed(0)} КБ, данные на ${file.refreshed_at}`);
  }
}

if (process.argv[1]?.endsWith('houses-cli.ts')) main().catch((e) => { console.error(String(e?.message ?? e)); process.exit(1); });
