/*
 * Недвижимость NOVA для раздела «Вики → Недвижимость»: `tsx src/houses-cli.ts --out ../houses-out`.
 * Раз в 30 минут (workflow houses.yml), один запрос на всех игроков. Адрес /api/ закрыт для программ в robots.txt —
 * берём по отдельному разрешению проекта NOVA (получено владельцем 25.12.2026).
 * Пишет один подписанный файл houses.signed.json. Историю не храним: ветка houses каждый раз перезаписывается.
 */
import { createPrivateKey, sign } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const URL_ = 'https://wiki.nova-rp.com/api/proxy/public/wiki/map-houses?format=columns';
const UA = 'NovaHelperWiki/1.0 (+https://github.com/MRFUNFOX/NOVA-HELPER)';
/** Только то, что показывает программа */
const NEED = ['id', 'x', 'y', 'owner', 'state_price', 'is_available', 'family', 'house_class', 'sale_price', 'sale_days', 'apartment_floor', 'is_garden', 'on_auction', 'auction_price', 'auction_bidder', 'image'] as const;
const MIN = 1000;

export interface HousesFile { schema: 1; refreshed_at: string; image_base: string; server?: { id?: number; name: string }; columns: Record<string, unknown[]> }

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

async function main() {
  const args = process.argv.slice(2);
  const out = args[args.indexOf('--out') + 1] ?? 'houses-out';
  const key = process.env.NOVA_SIGNING_KEY;
  if (!key) throw new Error('Ключ подписи не задан (NOVA_SIGNING_KEY)');
  const r = await fetch(URL_, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(60e3) });
  if (!r.ok) throw new Error(`Сайт ответил HTTP ${r.status}`);
  const manifest = JSON.stringify(clean(await r.json()));
  const signature = sign(null, Buffer.from(manifest), createPrivateKey(key)).toString('base64');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'houses.signed.json'), JSON.stringify({ manifest, signature }));
  console.log(`Готово: ${(manifest.length / 1024).toFixed(0)} КБ`);
}

if (process.argv[1]?.endsWith('houses-cli.ts')) main().catch((e) => { console.error(String(e?.message ?? e)); process.exit(1); });
