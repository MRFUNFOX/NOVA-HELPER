// Узоры для «Моих напоминаний»: симметричные ромбы в духе вики (выбор владельца 31.12.2026).
// Рисуются кодом в цвет краски, картинок нет; в код напоминания попадает только номер.
// Сетка идёт от центра кольца минут: оно само — часть узора. Рисунки — game-icons.net, CC BY 3.0 (указано в «О программе»).
import ICONS from './patternIcons.json';

type C = [number, number, number];
type X = CanvasRenderingContext2D;
/** Узор: главный рисунок в ромбе, мелкий между ромбами, размер главного */
const PAT: Record<string, { name: string; a: string; b: string; s: number }> = {
  'p-star': { name: 'Звезда', a: 'star', b: 'star', s: 52 },
  'p-crown': { name: 'Черепа в короне', a: 'crowned-skull', b: 'skull-crossed-bones', s: 48 },
  'p-bones': { name: 'Черепа с костями', a: 'skull-crossed-bones', b: 'bullets', s: 50 },
  'p-cash': { name: 'Пачки денег', a: 'money-stack', b: 'coins', s: 48 },
  'p-gold': { name: 'Золото', a: 'gold-bar', b: 'cut-diamond', s: 50 },
  'p-ak': { name: 'Автоматы', a: 'ak47', b: 'bullets', s: 54 },
  'p-pistol': { name: 'Пистолеты', a: 'colt-m1911', b: 'machine-gun-magazine', s: 45 },
  'p-police': { name: 'Полицейские машины', a: 'police-car', b: 'car-wheel', s: 46 },
  'p-race': { name: 'Гоночные машины', a: 'race-car', b: 'speedometer', s: 52 },
  'p-truck': { name: 'Грузовики', a: 'truck', b: 'car-wheel', s: 50 },
  'p-dump': { name: 'Самосвалы', a: 'mine-truck', b: 'car-wheel', s: 50 },
  'p-gang': { name: 'Банда', a: 'balaclava', b: 'revolver', s: 46 },
  'p-cop': { name: 'Полиция', a: 'police-officer-head', b: 'police-car', s: 48 },
};
export const PATTERNS = Object.keys(PAT);
export const isPattern = (id: string) => id in PAT;
export const patternName = (id: string) => PAT[id]?.name ?? '';

export const PW = 520, PH = 124;
const RING = 456, STEP = 88, HOLE = 56;
/** Видимость ромбов от кольца влево: два ярких, дальше гаснут под названием */
const VIS = [1, 1, 0.95, 0.26, 0.07];

const starPts = (R: number, r: number) => Array.from({ length: 10 }, (_, i): [number, number] => { const q = i % 2 ? r : R, a = -Math.PI / 2 + (i * Math.PI) / 5; return [256 + q * Math.cos(a), 272 + q * Math.sin(a)]; });
const STAR = starPts(244, 104);
const paths = new Map<string, Path2D>();
function path(n: string): Path2D {
  let p = paths.get(n);
  if (!p) paths.set(n, (p = new Path2D(n === 'star' ? `M${STAR.map((q) => q.join(' ')).join('L')}Z` : (ICONS as Record<string, string>)[n])));
  return p;
}

const mix = (a: C, b: C, k: number): C => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const css = (c: C, a = 1) => `rgb(${c.map(Math.round).join(' ')} / ${a})`;
/** Тон краски: 0 — почти чёрный, 0,5 — сама краска, 1 — почти белый */
const sh = (c: C, k: number): C => (k < 0.5 ? mix([9, 9, 11], c, k * 2) : mix(c, [255, 250, 238], (k - 0.5) * 2));
const poly = (x: X, p: number[][]) => { x.beginPath(); for (const q of p) x.lineTo(q[0]!, q[1]!); x.closePath(); };
const dot = (x: X, X0: number, Y: number, r: number, f: string) => { poly(x, [[X0, Y - r], [X0 + r, Y], [X0, Y + r], [X0 - r, Y]]); x.fillStyle = f; x.fill(); };
const rhomb = (X0: number, i: number) => [[X0 - STEP / 2 + i * 0.7, PH / 2], [X0, i], [X0 + STEP / 2 - i * 0.7, PH / 2], [X0, PH - i]];

/** Один рисунок «чеканкой»: тень, тёмный контур, свет сверху, блик по кромке */
function icon(x: X, c: C, n: string, X0: number, Y: number, s: number, a: number, hot: boolean, flip: boolean) {
  const p = path(n), k = s / 512, z = Math.min(1.6, 58 / s);
  x.save(); x.translate(X0, Y); x.scale(flip ? -k : k, k); x.translate(-256, -256); x.globalAlpha = a; x.lineJoin = 'round';
  if (hot) { x.save(); x.shadowColor = css(c, 0.5); x.shadowBlur = s * 0.42; x.fillStyle = css(sh(c, 0.3)); x.fill(p); x.restore(); }
  x.save(); x.translate(8, 14); x.strokeStyle = 'rgb(0 0 0 / 0.5)'; x.lineWidth = 30 * z; x.stroke(p); x.restore();
  x.strokeStyle = css(sh(c, 0.045)); x.lineWidth = 32 * z; x.stroke(p);
  x.strokeStyle = css(sh(c, hot ? 0.2 : 0.13)); x.lineWidth = 14 * z; x.stroke(p);
  const g = x.createLinearGradient(130, 10, 350, 505), base = hot ? c : mix(c, [150, 148, 142], 0.34);
  (hot ? [0.88, 0.62, 0.47, 0.27] : [0.424, 0.3, 0.2, 0.107]).forEach((t, i) => g.addColorStop([0, 0.32, 0.68, 1][i]!, css(sh(base, t))));
  x.fillStyle = g; x.fill(p);
  // Звезда гранёная: тёмная половина у каждого луча
  if (n === 'star') for (let i = 0; i < 10; i += 2) { poly(x, [[256, 272], STAR[i]!, STAR[i + 1]!]); x.fillStyle = css(sh(c, 0.12), 0.5); x.fill(); }
  x.save(); x.clip(p); x.translate(4, 8); x.strokeStyle = css(sh(c, hot ? 0.94 : 0.62), hot ? 0.85 : 0.5); x.lineWidth = 7 * z; x.stroke(p); x.restore();
  x.restore();
}

/** Нарисовать узор на месте карточки 520×124. ring — вырез под кольцо минут; без него ромб есть и там.
 *  long — длинное название: второй ромб гаснет, чтобы текст читался. cell — только один ромб (у кольца), для выбора */
export function drawPattern(x: X, id: string, c: C, { ring = true, long = false, cell = false } = {}) {
  const o = PAT[id]; if (!o) return;
  const C0 = PH / 2, lo = cell ? 0 : -4, hi = cell ? 0 : 1, vis = (i: number) => (cell ? 1 : long && i < -1 ? [0.3, 0.1, 0.04][-i - 2] ?? 0 : VIS[Math.abs(i)] ?? 0);
  x.save(); x.beginPath(); x.rect(0, 0, PW, PH); x.clip();
  x.fillStyle = '#141416'; x.fillRect(0, 0, PW, PH);
  const glow = x.createRadialGradient(RING - STEP * 1.2, C0, 0, RING - STEP * 1.2, C0, 210);
  glow.addColorStop(0, css(c, 0.2)); glow.addColorStop(0.6, css(c, 0.08)); glow.addColorStop(1, css(c, 0)); x.fillStyle = glow; x.fillRect(0, 0, PW, PH);
  x.save();
  if (ring) { x.beginPath(); x.rect(0, 0, PW, PH); x.arc(RING, C0, HOLE, 0, Math.PI * 2); x.clip('evenodd'); }
  for (let i = lo; i <= hi; i++) {
    const X0 = RING + i * STEP, a = vis(i);
    x.save(); poly(x, rhomb(X0, 0)); x.clip();
    const f = x.createRadialGradient(X0, C0 - 8, 2, X0, C0, 58); f.addColorStop(0, css(sh(c, 0.3), a)); f.addColorStop(0.55, css(sh(c, 0.14), a)); f.addColorStop(1, css(sh(c, 0.05), a));
    x.fillStyle = f; x.fillRect(X0 - STEP / 2, 0, STEP, PH); x.restore();
    x.lineJoin = 'miter'; poly(x, rhomb(X0, 0)); x.strokeStyle = `rgb(0 0 0 / ${0.55 * a})`; x.lineWidth = 6; x.stroke();
    const e = x.createLinearGradient(0, 0, 0, PH); ([[0, 0.34], [0.28, 0.52], [0.5, 0.8], [0.72, 0.52], [1, 0.34]] as const).forEach(([p, v]) => e.addColorStop(p, css(sh(c, v), a)));
    x.strokeStyle = e; x.lineWidth = 1.9; x.stroke();
    poly(x, rhomb(X0, 8)); x.strokeStyle = css(sh(c, 0.5), 0.42 * a); x.lineWidth = 0.9; x.stroke();
  }
  const mid = cell ? 0 : -3, end = 1;
  for (let i = mid; i <= end; i++) {
    const X0 = RING + (i - 0.5) * STEP, a = Math.min(vis(i - 1), vis(i));
    for (const up of [false, true]) {
      x.save(); if (up) { x.translate(0, PH); x.scale(1, -1); }
      for (const [dx, y, v] of [[-6.5, 33, 0.42], [6.5, 33, 0.42], [0, 40.5, 0.55]] as const) { poly(x, [[X0 + dx - 4, y - 3.4], [X0 + dx + 4, y - 3.4], [X0 + dx, y + 3.4]]); x.fillStyle = css(sh(c, v), a * 0.8); x.fill(); }
      x.restore();
    }
    dot(x, X0, C0, 8.5, `rgb(10 10 12 / ${a})`); dot(x, X0, C0, 7, css(sh(c, 0.34), a)); dot(x, X0, C0, 4.6, `rgb(10 10 12 / ${a})`); dot(x, X0, C0, 3.4, css(sh(c, 0.86), a));
  }
  for (let i = lo; i <= hi; i++) for (const y of [0, PH]) { const X0 = RING + i * STEP, a = vis(i); dot(x, X0, y, 9, `rgb(10 10 12 / ${a})`); dot(x, X0, y, 7.4, css(sh(c, 0.4), a)); dot(x, X0, y, 4.2, css(sh(c, 0.86), a)); }
  // Соседние рисунки смотрят друг на друга
  for (let i = mid; i <= end; i++) { const a = Math.min(vis(i - 1), vis(i)) * 0.95; for (const y of [14, PH - 14]) icon(x, c, o.b, RING + (i - 0.5) * STEP, y, 19, a, false, i % 2 === 0); }
  for (let i = lo; i < (ring ? 0 : 1); i++) icon(x, c, o.a, RING + i * STEP, C0, o.s, vis(i), i > (long ? -2 : -3), i % 2 === 0);
  x.restore();
  if (ring) { x.beginPath(); x.arc(RING, C0, HOLE, 0, Math.PI * 2); x.strokeStyle = 'rgb(0 0 0 / 0.5)'; x.lineWidth = 5; x.stroke(); x.strokeStyle = css(sh(c, 0.55), 0.8); x.lineWidth = 1.3; x.stroke(); }
  x.restore();
}

const urls = new Map<string, string>();
/** Узор картинкой — для списков; cell — один ромб для выбора */
export function patternUrl(id: string, c: C, cell = false): string {
  const key = `${id}|${c}|${cell}`; let u = urls.get(key);
  if (!u) {
    const cv = document.createElement('canvas'); cv.width = (cell ? STEP : PW) * 1.5; cv.height = PH * 1.5;
    const x = cv.getContext('2d')!; x.scale(1.5, 1.5); if (cell) x.translate(STEP / 2 - RING, 0); drawPattern(x, id, c, { ring: false, cell });
    urls.set(key, (u = cv.toDataURL('image/webp', 0.9)));
  }
  return u;
}
