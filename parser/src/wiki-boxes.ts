/**
 * Где на картинке машины сама машина. Картинки NOVA — 780×340 с прозрачным фоном
 * (на деле это WebP с расширением .png),
 * машина занимает только середину. Считаем рамку по непрозрачным пикселям, чтобы
 * программа могла обрезать пустое место (CSS object-view-box) и показать машину крупно,
 * не вылезая за края. Результат кешируется: качаем только новые картинки.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

/** Отступы от краёв картинки в процентах: [сверху, справа, снизу, слева]. */
export type Box = [number, number, number, number];

const MARGIN = 1.5; // % запаса, чтобы не резать тень и антенны

export function alphaBox(png: { width: number; height: number; data: Buffer | Uint8Array }): Box | null {
  const { width: w, height: h, data } = png;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if ((data[(y * w + x) * 4 + 3] ?? 0) > 12) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const pct = (v: number, of: number) => Math.max(0, Math.round((v / of * 100 - MARGIN) * 10) / 10);
  return [pct(y0, h), pct(w - 1 - x1, w), pct(h - 1 - y1, h), pct(x0, w)];
}

/** Рамка по файлу картинки (PNG или WebP). */
export async function boxOf(buf: Buffer): Promise<Box | null> {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return alphaBox({ width: info.width, height: info.height, data });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Рамки для списка картинок (пути относительно CDN). Кеш — JSON { путь: Box | null }. */
export async function vehicleBoxes(paths: string[], cdn: string, cachePath: string): Promise<Record<string, Box | null>> {
  const cache: Record<string, Box | null> = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
  const todo = [...new Set(paths)].filter((p) => !(p in cache));
  let n = 0;
  for (const p of todo) {
    try {
      const res = await fetch(cdn + p);
      if (res.ok) cache[p] = await boxOf(Buffer.from(await res.arrayBuffer()));
      else if (res.status === 404) cache[p] = null;
    } catch (e) {
      console.warn(`  рамка ${p}: ${(e as Error).message}`);
    }
    if (++n % 100 === 0) console.log(`  рамки машин: ${n}/${todo.length}`);
    await sleep(300);
  }
  writeFileSync(cachePath, JSON.stringify(cache));
  return cache;
}
