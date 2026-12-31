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
export function wash(canvas: HTMLCanvasElement, src: CanvasImageSource, o: { w: number; h: number; pad: number; r: number; scale: number; drops: Drop[] }): Wash {
  const { pad, r, scale } = o;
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
          v += ((c === 0 ? 255 : c === 1 ? 201 : 74) - v) * rim * 0.74;   // золото — цвет программы
          v += ((c === 0 ? 176 : c === 1 ? 112 : 8) - v) * line * 0.6;
          px[p + c] = v;
        }
        px[p + 3] = 255 * al * (1 - (1 - dry) * (0.30 - 0.26 * line + 0.08 * grain[i]!));
      }
      ctx.putImageData(frame, 0, 0);
    },
  };
}
