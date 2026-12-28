/**
 * Рисунки карточек и фоны баннера «Объявлений» (выбраны владельцем 28.12.2026).
 * Нарисованы жёлтым NOVA; под другой цвет перекрашиваются здесь же, оттенки внутри рисунка сохраняются.
 * Готовая картинка — data:URL: так её пропускают правила безопасности программы и сохранение баннера в PNG.
 */
const FILES = import.meta.glob<string>('../assets/ads/*.webp', { eager: true, query: '?url', import: 'default' });
export const artFile = (name: string) => FILES[`../assets/ads/${name}.webp`];

export const GOLD = '#ffc300';

/** fixed — рисунок стоит на месте (есть центр); у остальных на каждой карточке свой кусок, чтобы не повторялись */
export const CARD_ART = [
  { id: 'a-gold', n: 'Золотые слои' },
  { id: 'a-waves', n: 'Бумажные волны' },
  { id: 'a-trails', n: 'Огни трассы', fixed: true },
  { id: 'a-name', n: 'Имя во весь рост' },
  { id: 'a-map', n: 'Карта улиц' },
  { id: 'a-night', n: 'Ночной город', fixed: true },
  { id: 'a-crystal', n: 'Кристалл' },
  { id: 'a-star', n: 'Звезда NOVA', fixed: true },
  { id: 'a-rays', n: 'Лучи', fixed: true },
  { id: 'a-blueprint', n: 'Чертёж', fixed: true },
  { id: 'a-hex3d', n: 'Соты 3D' },
  { id: 'a-engrave', n: 'Гравюра' },
  { id: 'a-topo', n: 'Горизонтали' },
] as const satisfies readonly { id: string; n: string; fixed?: true }[];

/** multi — многоцветный фон: свой цвет к нему не применяется */
export const BACK_ART = [
  { id: 'a-slabs', n: 'Плиты' },
  { id: 'a-map', n: 'Карта города' },
  { id: 'a-paint', n: 'Мазки краски' },
  { id: 'a-color', n: 'Цветные волны', multi: true },
  { id: 'a-hills', n: 'Горы' },
  { id: 'a-waves', n: 'Бумажные волны' },
  { id: 'a-star', n: 'Звезда NOVA' },
  { id: 'a-crystal', n: 'Кристалл' },
  { id: 'a-hex3d', n: 'Соты 3D' },
  { id: 'a-dots', n: 'Облако точек' },
  { id: 'a-tris', n: 'Облако граней' },
  { id: 'a-engrave', n: 'Гравюра' },
  { id: 'a-topo', n: 'Горизонтали' },
  { id: 'a-flow', n: 'Потоки' },
] as const satisfies readonly { id: string; n: string; multi?: true }[];

/** Готовые темы: рисунок карточек + фон + цвета */
export const THEMES = [
  { n: 'Золото', motif: 'a-gold', texture: 'a-slabs', c: GOLD, b: GOLD },
  { n: 'Город', motif: 'a-map', texture: 'a-map', c: GOLD, b: GOLD },
  { n: 'Трасса', motif: 'a-trails', texture: 'a-paint', c: '#ff4d5e', b: '#ff4d5e' },
  { n: 'Неон', motif: 'a-waves', texture: 'a-color', c: '#b07cff', b: '#b07cff' },
  { n: 'Лёд', motif: 'a-crystal', texture: 'a-crystal', c: '#3ea6ff', b: '#3ea6ff' },
  { n: 'Закат', motif: 'a-night', texture: 'a-hills', c: '#ff8a3d', b: '#ff8a3d' },
  { n: 'Улей', motif: 'a-hex3d', texture: 'a-hex3d', c: '#2ee59d', b: '#2ee59d' },
  { n: 'Постер', motif: 'a-name', texture: 'a-star', c: GOLD, b: GOLD },
  { n: 'Графит', motif: 'a-engrave', texture: 'a-waves', c: '#e8e8ec', b: '#e8e8ec' },
] as const;

export const isArt = (id: string) => id.startsWith('a-');

type Rgb = [number, number, number];
export const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

function toHsl(r: number, g: number, b: number): Rgb {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 510;
  if (!d) return [0, 0, l];
  const s = d / (l > 0.5 ? 510 - mx - mn : mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
const ch = (p: number, q: number, t: number) => {
  t = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
  return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
};

/** Перекраска: жёлтый становится выбранным цветом, оранжевый — соседним с ним, серое не трогаем */
export function recolor(px: Uint8ClampedArray, color: string): void {
  const [gh] = toHsl(...hex(GOLD));
  const [th, ts, tl] = toHsl(...hex(color));
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i]!, g = px[i + 1]!, b = px[i + 2]!;
    const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    if (chroma < 0.012) continue;
    const [h, s0, l0] = toHsl(r, g, b);
    if (Math.abs(h - gh) > 0.14) continue; // холодный серый карточки — не рисунок
    const s = s0 * ts, l = Math.min(1, Math.max(0, l0 + chroma * (tl - 0.5))), hh = (h - gh + th + 2) % 1;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    px[i] = ch(p, q, hh + 1 / 3) * 255; px[i + 1] = ch(p, q, hh) * 255; px[i + 2] = ch(p, q, hh - 1 / 3) * 255;
  }
}

/** Серые рисунки (бумажные волны): лёгкий оттенок выбранного цвета. Жёлтый — исходный, серый */
export function tintGrey(px: Uint8ClampedArray, color: string): void {
  const c = hex(color), m = (c[0] + c[1] + c[2]) / 3;
  for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) px[i + k] = px[i + k]! * (0.55 + (0.6 * c[k]!) / m);
}
const GREY = ['c-waves', 'b-waves'];

const done = new Map<string, Promise<string>>();
async function build(name: string, color: string): Promise<string> {
  const im = new Image();
  im.src = artFile(name)!;
  await im.decode();
  const cv = document.createElement('canvas');
  cv.width = im.naturalWidth; cv.height = im.naturalHeight;
  const x = cv.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(im, 0, 0);
  if (color !== GOLD) {
    const d = x.getImageData(0, 0, cv.width, cv.height);
    if (GREY.some((g) => name.startsWith(g))) tintGrey(d.data, color); else recolor(d.data, color);
    x.putImageData(d, 0, 0);
  }
  return cv.toDataURL('image/webp', 0.9);
}
/** Картинка рисунка: kind c — карточка, b — фон; small — для плиток выбора */
export function artUrl(kind: 'c' | 'b', id: string, color: string, small = false): Promise<string> {
  const multi = kind === 'b' && BACK_ART.some((x) => x.id === id && 'multi' in x);
  const name = `${kind}-${id.slice(2)}${small ? '-s' : ''}`;
  if (!artFile(name)) return Promise.resolve('');
  const col = multi ? GOLD : color.toLowerCase();
  const key = `${name}|${col}`;
  let p = done.get(key);
  if (!p) {
    p = build(name, col);
    p.catch(() => done.delete(key));
    done.set(key, p);
    // Крупных держим немного: при подборе своего цвета их набегает много
    const big = [...done.keys()].filter((k) => !k.includes('-s|'));
    if (big.length > 12) done.delete(big[0]!);
  }
  return p;
}

/** «Имя во весь рост»: две строки из названия. Pfister 918 Spyder → 918 / Spyder, Jugular → Jugular / Jugular */
export function bigName(name: string): [string, string] {
  let w = (name.split(/[.(,]/)[0] ?? '').trim().split(/\s+/).filter(Boolean);
  if (w.length >= 3 && /^[a-z]/i.test(w[0]!) && /\d/.test(w[1]!) && !/\d/.test(w[0]!)) w = w.slice(1); // марку перед номером модели убираем
  if (!w.length) return ['NOVA', 'NOVA'];
  if (w.length === 1) return [w[0]!, w[0]!];
  return [w[0]!, w.slice(1, 3).join(' ')];
}
