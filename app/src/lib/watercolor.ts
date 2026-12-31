// Проявление картинки акварелью: капли расплываются с рваным краем, по краю копится краска,
// под ней проступает изображение. Время — в секундах; всё считается от t, поэтому кадр всегда одинаковый.

export interface Drop { x: number; y: number; /** когда упала */ at: number; /** скорость, пикселей за секунду */ v: number }
export interface Wash {
  /** Нарисовать кадр: t — от начала появления, out — от начала исчезновения (меньше нуля — ещё не началось) */
  draw(t: number, out: number): void;
}

const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => { const c = clamp(x); return c * c * (3 - 2 * c); };

/** Плавный шум: значения в узлах сетки, между ними — плавный переход */
function noise(seed: number) {
  const h = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); };
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
function fbm(n: (x: number, y: number) => number, x: number, y: number) {
  return (n(x, y) * 8 + n(x * 2.1 + 5, y * 2.1) * 4 + n(x * 4.3, y * 4.3 + 9) * 2 + n(x * 8.7 + 3, y * 8.7) - 7.5) / 7.5;
}

/** src — уже готовая картинка размером с холст; карточка внутри холста отступает на pad и скруглена на r (в пикселях CSS) */
export function wash(canvas: HTMLCanvasElement, src: CanvasImageSource, o: { w: number; h: number; pad: number; r: number; scale: number; drops: Drop[]; /** цвет краски, RGB */ ink?: [number, number, number] }): Wash {
  const { pad, r, scale } = o;
  const [ir, ig, ib] = o.ink ?? [255, 201, 74];
  const W = Math.round(o.w * scale), H = Math.round(o.h * scale), N = W * H;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, W, H);
  const img = ctx.getImageData(0, 0, W, H).data;
  // Та же картинка, сильно размытая, — цвет мокрой краски до того, как проступят детали
  const tiny = document.createElement('canvas'); tiny.width = 18; tiny.height = 5;
  const tc = tiny.getContext('2d', { willReadFrequently: true })!; tc.drawImage(src, 0, 0, 18, 5);
  ctx.clearRect(0, 0, W, H); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(tiny, 0, 0, W, H);
  const wet = ctx.getImageData(0, 0, W, H).data;

  const n1 = noise(1), n2 = noise(2), n3 = noise(3);
  const arrive = new Float32Array(N), edge = new Float32Array(N), wob = new Float32Array(N), grain = new Float32Array(N), leave = new Float32Array(N);
  for (let j = 0, i = 0; j < H; j++) for (let k = 0; k < W; k++, i++) {
    const x = k / scale, y = j / scale;
    const big = fbm(n1, x / 62, y / 62), fine = fbm(n2, x / 17, y / 17);
    let a = 1e9;
    for (const d of o.drops) a = Math.min(a, d.at + Math.pow(Math.max(0, Math.hypot(x - d.x, (y - d.y) * 1.25) + big * 60 + fine * 7) / d.v, 1.35));
    arrive[i] = a;
    // Расстояние до края скруглённой карточки: внутри — плюс
    const qx = Math.abs(x - o.w / 2) - (o.w / 2 - pad - r), qy = Math.abs(y - o.h / 2) - (o.h / 2 - pad - r);
    edge[i] = r - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0);
    wob[i] = big * 10 + fine * 4.5;
    grain[i] = n3(x / 1.6, y / 1.6);
    leave[i] = clamp(0.5 + big * 0.7 + fine * 0.14);
  }
  const frame = ctx.createImageData(W, H), px = frame.data;
  return {
    draw(t, out) {
      // Край карточки сначала рваный, как у мокрого пятна, потом собирается в ровный
      const rag = 1 - smooth((t - 1.25) / 1.0) + (out > 0 ? smooth(out / 0.5) : 0);
      for (let i = 0, p = 0; i < N; i++, p += 4) {
        const age = t - arrive[i]!;
        let al = age <= 0 ? 0 : smooth(age / 0.07);
        if (al) al *= clamp((edge[i]! + wob[i]! * rag) * scale + 0.5);
        if (al && out > 0) al *= 1 - smooth((out * 1.55 - leave[i]!) / 0.42);
        if (!al) { px[p + 3] = 0; continue; }
        const dry = smooth((age - 0.10) / 0.95);
        const rim = Math.exp(-age * 5.5);                        // жидкая золотистая заливка
        const line = Math.exp(-age * 24);                        // у самой кромки краска скапливается
        const pig = (1 - dry) * (0.95 + 0.12 * grain[i]!);        // зерно бумаги
        for (let c = 0; c < 3; c++) {
          let v = wet[p + c]! * 1.55 * pig + img[p + c]! * dry;
          v += ((c === 0 ? ir : c === 1 ? ig : ib) - v) * rim * 0.74;   // золото — цвет программы
          v += ((c === 0 ? ir * 0.69 : c === 1 ? ig * 0.56 : ib * 0.11 + 4) - v) * line * 0.6;
          px[p + c] = v;
        }
        px[p + 3] = 255 * al * (1 - (1 - dry) * (0.30 - 0.26 * line + 0.08 * grain[i]!));
      }
      ctx.putImageData(frame, 0, 0);
    },
  };
}

/** Большая сцена: новая картинка заливает прежнюю акварелью. Маска считается в малом размере и растягивается —
 *  мягкий край акварели от этого только выигрывает, а кадр стоит около двух миллисекунд */
export function curtain(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const top = document.createElement('canvas'), mask = document.createElement('canvas'), gold = document.createElement('canvas');
  const tc = top.getContext('2d')!, mc = mask.getContext('2d')!, gc = gold.getContext('2d')!;
  let W = 0, H = 0, w = 0, h = 0, arrive = new Float32Array(0), end = 0;
  let mi: ImageData, gi: ImageData;
  const cover = (c: CanvasRenderingContext2D, img: HTMLImageElement) => {
    const z = Math.max(W / img.naturalWidth, H / img.naturalHeight), iw = img.naturalWidth * z, ih = img.naturalHeight * z;
    c.drawImage(img, (W - iw) / 2, (H - ih) * 0.42, iw, ih);
  };
  return {
    /** Подготовить заливку; возвращает, сколько секунд она идёт */
    start(cssW: number, cssH: number, seed: number): number {
      const k = Math.min(1.25, devicePixelRatio || 1);
      W = Math.round(cssW * k); H = Math.round(cssH * k); w = Math.round(cssW / 3); h = Math.round(cssH / 3);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = top.width = W; canvas.height = top.height = H; }
      mask.width = gold.width = w; mask.height = gold.height = h;
      mi = mc.createImageData(w, h); gi = gc.createImageData(w, h);
      const n1 = noise(seed + 1), n2 = noise(seed + 2), rnd = (i: number) => { const v = Math.sin((seed + 1) * 91.7 + i * 47.3) * 9871.3; return v - Math.floor(v); };
      const drops = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ x: (i ? rnd(i) : 0.7) * w, y: (i ? rnd(i + 20) : 0.45) * h, at: i ? 0.12 + rnd(i + 40) * 0.6 : 0, v: w * (i ? 0.30 : 0.42) }));
      arrive = new Float32Array(w * h); end = 0;
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
        const big = fbm(n1, x / 46, y / 46), fine = fbm(n2, x / 13, y / 13);
        let a = 1e9;
        for (const d of drops) a = Math.min(a, d.at + Math.max(0, Math.hypot(x - d.x, y - d.y) + big * 48 + fine * 8) / d.v);
        arrive[i] = a; if (a > end) end = a;
      }
      return end + 0.7;
    },
    draw(t: number, prev: HTMLImageElement | null, next: HTMLImageElement) {
      ctx.globalCompositeOperation = 'source-over';
      if (t >= end + 0.7) { cover(ctx, next); return; }
      const m = mi.data, g = gi.data;
      for (let i = 0, p = 3; i < arrive.length; i++, p += 4) {
        const age = t - arrive[i]!;
        if (age <= 0) { m[p] = 0; g[p] = 0; continue; }
        m[p] = 255 * smooth(age / 0.09);
        const line = Math.exp(-age * 26), pool = Math.exp(-age * 6.5);
        g[p - 3] = 255 - 70 * line; g[p - 2] = 201 - 82 * line; g[p - 1] = 74 - 62 * line;
        g[p] = 255 * smooth(age / 0.09) * Math.min(1, pool * 0.62 + line * 0.4);
      }
      mc.putImageData(mi, 0, 0); gc.putImageData(gi, 0, 0);
      if (prev) cover(ctx, prev); else ctx.clearRect(0, 0, W, H);
      tc.globalCompositeOperation = 'source-over'; tc.clearRect(0, 0, W, H); tc.imageSmoothingQuality = 'high';
      tc.drawImage(mask, 0, 0, W, H); tc.globalCompositeOperation = 'source-in'; cover(tc, next);
      ctx.drawImage(top, 0, 0); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(gold, 0, 0, W, H);
    },
  };
}
