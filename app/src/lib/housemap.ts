// Чёрная карта штата (плитки вики NOVA) — общая математика для карты и маленькой карты в окошке.
// Мир — 32768×32768 точек, как у карты сайта; плитка 256, уровни 0–7.
import type { House } from './houses.svelte';
export const WORLD = 32768;
export const TILE = 256;
export const ZMAX = 7;
/** Остров без пустого моря вокруг */
export const LAND = { x: 8500, y: 5400, w: 15200, h: 22800 };
export const tileUrl = (z: number, x: number, y: number) => `https://wiki.nova-rp.com/maptiles/20260817-atlas--atlas--${z}--${y}--${x}.webp`;
export const OVERVIEW = 'https://wiki.nova-rp.com/img/wiki/map/overview-atlas.webp';
export const world = (h: { x: number; y: number }) => ({ x: h.x * 1.9553 + 15382.28, y: 20634.8 - h.y * 1.9553 });

/** Плитки, которые закрывают окно w×h с центром в точке мира; scale — точек экрана на точку мира */
export function tilesFor(cx: number, cy: number, w: number, h: number, scale: number, dpr = 1) {
  const z = Math.max(0, Math.min(ZMAX, Math.ceil(ZMAX + Math.log2(scale * dpr) - 0.6)));
  const size = TILE * 2 ** (ZMAX - z), n = 2 ** z;
  const x0 = cx - w / 2 / scale, y0 = cy - h / 2 / scale;
  const out: { z: number; x: number; y: number; left: number; top: number; size: number }[] = [];
  for (let y = Math.max(0, Math.floor(y0 / size)); y <= Math.min(n - 1, Math.floor((y0 + h / scale) / size)); y++)
    for (let x = Math.max(0, Math.floor(x0 / size)); x <= Math.min(n - 1, Math.floor((x0 + w / scale) / size)); x++)
      out.push({ z, x, y, left: (x * size - x0) * scale, top: (y * size - y0) * scale, size: size * scale });
  return out;
}

export interface Pin { h: House; x: number; y: number }
export interface Group { x: number; y: number; pins: Pin[] }
/** Дома — по одному; квартиры одного здания (один подъезд — одна точка) — вместе */
export function spots(pins: Pin[], near = 14): Group[] {
  const out: Group[] = [], cells = new Map<string, Group[]>();
  for (const p of pins) {
    const cx = Math.floor(p.x / near), cy = Math.floor(p.y / near);
    let g: Group | undefined;
    // Дом с участком — всегда отдельная точка, даже если соседний вплотную
    if (p.h.floor) for (let dx = -1; dx <= 1 && !g; dx++) for (let dy = -1; dy <= 1 && !g; dy++) g = cells.get(`${cx + dx}:${cy + dy}`)?.find((o) => Math.abs(o.x - p.x) < near && Math.abs(o.y - p.y) < near);
    if (g) { g.pins.push(p); continue; }
    g = { x: p.x, y: p.y, pins: [p] };
    out.push(g);
    if (p.h.floor) { const k = `${cx}:${cy}`; const c = cells.get(k); if (c) c.push(g); else cells.set(k, [g]); }
  }
  return out;
}
