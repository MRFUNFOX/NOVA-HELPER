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
/** Собрать близкие точки в кружки. cell — размер ячейки в точках мира */
export function groups(pins: Pin[], cell: number): Group[] {
  const m = new Map<string, Group>();
  for (const p of pins) {
    const k = `${Math.floor(p.x / cell)}:${Math.floor(p.y / cell)}`;
    const g = m.get(k);
    if (g) g.pins.push(p); else m.set(k, { x: 0, y: 0, pins: [p] });
  }
  const mid = (g: Group) => { g.x = g.pins.reduce((n, p) => n + p.x, 0) / g.pins.length; g.y = g.pins.reduce((n, p) => n + p.y, 0) / g.pins.length; };
  for (const g of m.values()) mid(g);
  // Соседние ячейки могли дать кружки внахлёст — мелкий вливается в крупный
  const out: Group[] = [];
  for (const g of [...m.values()].sort((a, b) => b.pins.length - a.pins.length)) {
    const near = out.find((o) => Math.hypot(o.x - g.x, o.y - g.y) < cell * (o.pins.length + g.pins.length < 4 ? 0.45 : 0.95));
    if (near) { near.pins.push(...g.pins); mid(near); } else out.push(g);
  }
  return out;
}
/** Все точки группы — одно здание (подъезд): приближать дальше незачем */
export const sameSpot = (g: Group) => g.pins.every((p) => Math.abs(p.x - g.pins[0]!.x) < 14 && Math.abs(p.y - g.pins[0]!.y) < 14);
