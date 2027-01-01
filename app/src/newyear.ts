// Новогоднее поздравление прямо поверх игры, без окна и фона (утверждено владельцем 01.01.2027):
// по краям растёт иней, идёт снег, звезда хелпера крутится в центре и катится влево, а текст выезжает вправо из-под неё.
// Всё считается от времени t (секунды), поэтому кадр всегда одинаковый. Когда показывать — src-tauri/src/newyear.rs.
import cyr from './assets/fonts/montserrat-cyrillic-900-italic.woff2?url';
import starUrl from './assets/center-star.svg?url';
import frostUrl from './assets/newyear/frost.webp?url';
import { invoke, isTauri } from '@tauri-apps/api/core';

const TAU = Math.PI * 2;
/** Сколько длится; столько же знает newyear.rs */
const LEN = 12.5;
const TEXT = 'С Новым годом';

// Рисуем в условных точках: высота всегда 1080, ширина — по форме экрана
const [PW, PH] = (window as unknown as { __size?: [number, number] }).__size ?? [innerWidth * devicePixelRatio, innerHeight * devicePixelRatio];
const H = 1080, W = Math.round((H * PW) / Math.max(1, PH)), CX = W / 2, CY = 520;
const K = Math.min(1.34, Math.max(0.6, PH / H));
/** Иней начинает таять */
const OUT = 9.75;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ss = (a: number, b: number, v: number) => { const x = clamp((v - a) / (b - a)); return x * x * (3 - 2 * x); };
const smoother = (v: number) => { const x = clamp(v); return x * x * x * (x * (6 * x - 15) + 10); };
const eo = (v: number, p = 3) => 1 - Math.pow(1 - clamp(v), p);

let seed = 5;
const rnd = () => { seed = (Math.imul(seed ^ (seed >>> 15), 1 | seed) + 0x6d2b79f5) | 0; return ((seed ^ (seed >>> 14)) >>> 0) / 4294967296; };
function make(w: number, h: number, k = 1) {
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const x = c.getContext('2d')!; x.scale(k, k); x.imageSmoothingQuality = 'high';
  return { c, x, w, h };
}
const load = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i; };

// ─── Иней ───────────────────────────────────────────────────────────────────
// Картинка: R — толщина льда, G — когда здесь выросла ветка, B — расстояние от края экрана
const FRAG = `#version 300 es
precision highp float;uniform sampler2D F;uniform vec2 S;uniform float k,sx,t,grow,melt,warm,wr,haze;out vec4 o;
float hh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
float ice(vec2 u){vec2 c=textureLod(F,u,0.).rg;float T=c.g*1.3;return c.r*smoothstep(T-.005,T+.035,grow);}
void main(){vec2 p=vec2(gl_FragCoord.x/k,S.y-gl_FragCoord.y/k),u=p/S,e=1./S;vec3 c=textureLod(F,u,0.).rgb;float D=c.b*2.,T=c.g*1.3;
 if(D>1.95&&c.r<.01){o=vec4(0);return;}
 float nn=n(p/38.)*.6+n(p/11.)*.4;
 float m=melt<=0.?1.:smoothstep(melt-.16,melt+.05,1.45-D*.85+(nn-.5)*.35);
 float h=ice(u),hx=ice(u+vec2(e.x,0))-ice(u-vec2(e.x,0)),hy=ice(u+vec2(0,e.y))-ice(u-vec2(0,e.y));
 float bl=textureLod(F,u,2.6).r*smoothstep(T-.005,T+.1,grow);
 vec3 N=normalize(vec3(-hx*1.5,-hy*1.5,.85));float d=dot(N,normalize(vec3(-.45,-.75,.55)));
 vec2 q=vec2(sx,520.)-p;float r=length(q);float dw=max(0.,dot(N,normalize(vec3(q/max(r,1.)*.95,.34))));
 float ring=exp(-pow((r-wr)/190.,2.));
 float hz=pow(clamp(1.05-D,0.,1.),1.25)*smoothstep(0.,.5,haze*1.6-D)*(.84+.32*nn);
 float fresh=exp(-max(0.,grow-T)*9.)*step(T,grow)*step(grow,1.34);
 float a=hz*.44+h*(.40+.42*clamp(1.15-D*.6,0.,1.))+bl*.16;
 vec3 col=mix(vec3(.66,.77,.90),vec3(.95,.98,1.),clamp(h*.9+.25*d+.1,0.,1.))+d*.13-.03;
 col+=fresh*h*.35;a+=fresh*h*.25;
 float w=warm*(.55+1.5*ring)*pow(dw,1.25)*(h*1.6+bl*.9+hz*.35)*exp(-r/1900.)*1.5;
 col=mix(col,vec3(1.,.79,.30),clamp(w,0.,.88));a+=w*.26;
 vec2 ce=floor(p/7.);float z=hh(ce+7.),tw=pow(max(0.,sin(t*(1.1+2.*hh(ce))+z*90.)),24.);
 float sp=step(.988,z)*tw*smoothstep(3.2,0.,length(p-(ce+.5)*7.))*step(.3,bl+h);
 col=mix(col,mix(vec3(1),vec3(1.,.9,.6),warm*.5),sp);a+=sp;
 a=clamp(a*m,0.,.96);o=vec4(clamp(col,0.,1.)*a,a);}`;

type Ice = (u: Record<string, number>) => void;
/** Нет WebGL или картинка не загрузилась — поздравление идёт без инея */
async function makeIce(cv: HTMLCanvasElement): Promise<Ice | null> {
  cv.width = Math.round(W * K); cv.height = Math.round(H * K);
  const gl = cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, depth: false, preserveDrawingBuffer: import.meta.env.DEV });
  if (!gl) return null;
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? ''); return s; };
  const pr = gl.createProgram()!;
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}'));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr); gl.useProgram(pr);
  const img = await load(frostUrl);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, img);
  gl.generateMipmap(gl.TEXTURE_2D);
  for (const [n, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, n, v);
  gl.viewport(0, 0, cv.width, cv.height);
  gl.uniform2f(gl.getUniformLocation(pr, 'S'), W, H);
  const at: Record<string, WebGLUniformLocation | null> = {};
  for (const n of ['k', 'sx', 't', 'grow', 'melt', 'warm', 'wr', 'haze']) at[n] = gl.getUniformLocation(pr, n);
  return (u) => { for (const n in u) gl.uniform1f(at[n]!, u[n]!); gl.drawArrays(gl.TRIANGLES, 0, 3); };
}

// ─── Снег: далёкий, средний и крупный размытый у самого «объектива» ─────────
const flakes = Array.from({ length: 430 }, (_, i) => {
  const z = i < 290 ? 0 : i < 412 ? 1 : 2;
  return { z, x: rnd(), y: rnd(), r: z === 0 ? 1.4 + rnd() * 1.9 : z === 1 ? 3.2 + rnd() * 3.6 : 16 + rnd() * 26, v: z === 0 ? 46 + rnd() * 36 : z === 1 ? 95 + rnd() * 60 : 210 + rnd() * 110, a: z === 0 ? 0.5 + rnd() * 0.4 : z === 1 ? 0.5 + rnd() * 0.35 : 0.07 + rnd() * 0.08, f: rnd() * TAU, w: 8 + rnd() * 22, q: 0.5 + rnd() * 0.9 };
});
function blob(stops: [number, string][], size = 64) {
  const { c, x } = make(size, size), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [p, s] of stops) g.addColorStop(p, s);
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  return c;
}
const near = blob([[0, 'rgba(255,255,255,1)'], [0.45, 'rgba(250,253,255,.75)'], [1, 'rgba(235,244,255,0)']]);
const far = blob([[0, 'rgba(255,255,255,1)'], [0.78, 'rgba(250,253,255,.8)'], [1, 'rgba(235,244,255,0)']]);
const gold = blob([[0, 'rgba(255,214,110,.9)'], [0.25, 'rgba(255,195,0,.28)'], [0.6, 'rgba(255,180,0,.07)'], [1, 'rgba(255,170,0,0)']], 256);

// ─── Звезда и текст: одна связка, по центру экрана ──────────────────────────
const SIZE = 212, GAP = 14, FONT = 132, BAND = 320, BOX = 460;
/** Звезда поехала влево; поехала обратно */
const IN = 3.45, IN_LEN = 1.45, BACK = 8.75, BACK_LEN = 1.15;
const slide = (t: number) => (t < BACK ? smoother(Math.pow(clamp((t - IN) / IN_LEN), 0.82)) : 1 - smoother((t - BACK) / BACK_LEN));
const turn = (t: number) => -TAU * 1.25 * eo((t - 2.1) / 1.5) - TAU * 0.75 * slide(t) + (t > BACK ? TAU * 1.5 * Math.pow(clamp((t - BACK - 0.5) / 1.35), 2.6) : 0);
const speed = (f: (t: number) => number, t: number) => (f(t + 0.008) - f(t - 0.008)) / 0.016;

async function main() {
  const top = document.getElementById('top') as HTMLCanvasElement;
  top.width = Math.round(W * K); top.height = Math.round(H * K);
  const x = top.getContext('2d')!;
  const face = new FontFace('NY', `url(${cyr})`, { weight: '900', style: 'italic' });
  const [ice, star] = await Promise.all([
    makeIce(document.getElementById('ice') as HTMLCanvasElement).catch(() => null),
    load(starUrl),
    face.load().then((f) => document.fonts.add(f)),
  ]);

  // Звезда и её тень готовятся заранее: размывать каждый кадр дорого, а рядом идёт игра
  const S0 = 340, sharp = make(BOX, BOX, K), dark = make(BOX, BOX, K / 2);
  sharp.x.drawImage(star, (BOX - S0) / 2, (BOX - S0) / 2, S0, S0);
  dark.x.filter = `blur(${8 * K / 2}px) brightness(0)`; dark.x.globalAlpha = 0.75; dark.x.drawImage(star, (BOX - S0) / 2, (BOX - S0) / 2, S0, S0);

  const font = `italic 900 ${FONT}px NY`;
  const line = make(W, BAND, K), buf = make(W, BAND, K);
  line.x.font = font; line.x.letterSpacing = '-2.6px'; line.x.textBaseline = 'alphabetic';
  const tw = line.x.measureText(TEXT).width, x0 = (W - SIZE - GAP - tw) / 2, tx = x0 + SIZE + GAP, cap = FONT * 0.7, base = BAND / 2 + cap / 2;
  const starX = x0 + SIZE / 2, go = tx + tw - CX;
  const ink = line.x.createLinearGradient(0, base - cap, 0, base + 8);
  ink.addColorStop(0, '#ffffff'); ink.addColorStop(0.5, '#f5f9fd'); ink.addColorStop(1, '#c8dbef');
  line.x.shadowColor = 'rgba(4,8,14,.8)'; line.x.shadowBlur = 22 * K; line.x.shadowOffsetY = 5 * K;
  line.x.fillStyle = ink; line.x.fillText(TEXT, tx, base);

  const snow = (z: number, t: number, on: number) => {
    const wind = t > 2.6 ? 10.5 * ss(2.6, 3.6, t) * (z + 1) * (t - 2.6) : 0, span = W * 1.2;
    for (const f of flakes) {
      if (f.z !== z) continue;
      const X = ((f.x * span + t * 26 * (z + 1) + wind + Math.sin(t * f.q + f.f) * f.w) % span) - W * 0.1, Y = ((f.y * (H + 120) + t * f.v) % (H + 120)) - 60;
      // В середине, где текст и прицел, снега меньше
      const c = z === 2 ? 1 : 0.35 + 0.65 * clamp(Math.hypot((X - CX) / 700, (Y - CY) / 260) - 0.15);
      x.globalAlpha = f.a * on * c; x.drawImage(z === 2 ? far : near, X - f.r * 1.5, Y - f.r * 1.5, f.r * 3, f.r * 3);
    }
    x.globalAlpha = 1;
  };
  const flare = (X: number, a: number) => {
    x.save(); x.globalCompositeOperation = 'lighter'; x.translate(X, CY); x.globalAlpha = a;
    for (const [r, l] of [[0, 620], [Math.PI / 2, 230]] as const) {
      x.save(); x.rotate(r);
      const g = x.createLinearGradient(-l, 0, l, 0); g.addColorStop(0, 'rgba(255,195,60,0)'); g.addColorStop(0.5, 'rgba(255,250,232,1)'); g.addColorStop(1, 'rgba(255,195,60,0)');
      x.fillStyle = g; x.beginPath(); x.moveTo(-l, 0); x.quadraticCurveTo(0, -7, l, 0); x.quadraticCurveTo(0, 7, -l, 0); x.fill(); x.restore();
    }
    x.restore();
  };

  function draw(t: number) {
    const e = slide(t), pop = clamp((t - 2.1) / 0.75), end = clamp((t - 10) / 0.42);
    const alive = t >= 2.1 && t <= 10.6, sx = CX + (starX - CX) * e;
    ice?.({ k: K, sx: alive ? sx : CX, t, grow: t < 3.4 ? 1.34 * Math.pow(clamp((t - 0.1) / 3.3), 1.15) : 1.4, melt: t > OUT ? 1.9 * Math.pow((t - OUT) / 2.6, 0.9) + 0.02 : 0, warm: ss(2.4, 3.1, t) * (1 - ss(OUT, OUT + 1, t)) * (0.82 + 0.1 * Math.sin(t * 1.6)), wr: 1500 * eo((t - 2.75) / 2.2, 1.7), haze: clamp(t / 3.2) });

    x.setTransform(K, 0, 0, K, 0, 0); x.clearRect(0, 0, W, H);
    // Лёгкая тень под строкой, чтобы текст читался и на светлом
    const shade = ss(2.2, 3.6, t) * (1 - ss(OUT - 0.2, OUT + 0.7, t));
    if (shade > 0) {
      x.save(); x.globalAlpha = shade * 0.5; x.translate(CX, CY + 8); x.scale(1, 0.36);
      const g = x.createRadialGradient(0, 0, 0, 0, 0, 780); g.addColorStop(0, 'rgba(8,10,14,1)'); g.addColorStop(0.5, 'rgba(8,10,14,.6)'); g.addColorStop(1, 'rgba(8,10,14,0)');
      x.fillStyle = g; x.fillRect(-780, -780, 1560, 1560); x.restore();
    }
    const on = ss(0.3, 2.2, t) * (1 - ss(OUT + 1, OUT + 2.6, t));
    snow(0, t, on); snow(1, t, on);

    if (alive) {
      const size = (330 * (1 - e) + SIZE * e) * (pop > 0 ? 1 + 2.4 * Math.pow(pop - 1, 3) + 1.4 * Math.pow(pop - 1, 2) : 0) * (1 - end * end * end);
      const shine = Math.exp(-Math.max(0, t - 2.75) * 2.4) * ss(2.2, 2.75, t) + ss(9.95, 10.3, t) * (1 - ss(10.3, 10.6, t)), a = clamp(pop * 4);
      if (e > 0) {
        const off = (1 - e) * go, step = (speed(slide, t) * go) / 60, b = buf.x;
        b.globalCompositeOperation = 'source-over'; b.globalAlpha = 1; b.clearRect(0, 0, W, BAND);
        // Лёгкий смаз по ходу движения
        const n = Math.min(10, 1 + Math.round(Math.abs(step) / 3));
        for (let i = 0; i < n; i++) { b.globalAlpha = 1 / (i + 1); b.drawImage(line.c, -off - (n > 1 ? (i / (n - 1) - 0.5) * step * 0.9 : 0), 0, W, BAND); }
        // Текст выходит из-под звезды
        b.globalAlpha = 1; b.globalCompositeOperation = 'destination-in';
        const g = b.createLinearGradient(sx + 6, 0, sx + 96, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000'); b.fillStyle = g; b.fillRect(0, 0, W, BAND);
        x.drawImage(buf.c, 0, CY - BAND / 2, W, BAND);
      }
      x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = a * (0.26 + 0.5 * Math.min(1, shine));
      const gz = size * (1.35 + 1.3 * shine); x.drawImage(gold, sx - gz, CY - gz, gz * 2, gz * 2); x.restore();
      const va = speed(turn, t) / 60, n = Math.min(12, 1 + Math.round(Math.abs(va) * 9)), d = (size / S0) * BOX;
      if (d > 1) {
        x.save(); x.globalAlpha = a; x.translate(sx, CY + 6); x.rotate(turn(t)); x.drawImage(dark.c, -d / 2, -d / 2, d, d); x.restore();
        for (let i = 0; i < n; i++) { x.save(); x.globalAlpha = a / (i + 1); x.translate(sx, CY); x.rotate(turn(t) + (n > 1 ? (i / (n - 1) - 0.5) * va * 0.8 : 0)); x.drawImage(sharp.c, -d / 2, -d / 2, d, d); x.restore(); }
      }
      for (const [c, k] of [[2.75, 1], [6.4, 0.45], [10.3, 0.8]] as const) { const u = Math.sin(clamp((t - c + 0.3) / 0.8) * Math.PI) * k; if (u > 0) flare(sx, c > 10 ? u : u * a); }
    }
    snow(2, t, on);
  }

  draw(0);
  if (!isTauri()) {
    // В браузере (разработка): ?t=6 — застывший кадр, без него — проигрывание
    const at = new URLSearchParams(location.search).get('t');
    Object.assign(window, { __draw: draw });
    if (at !== null) { draw(+at); return; }
  } else if (!(await invoke<boolean>('newyear_ready'))) return;

  let zero = 0, last = 0;
  const tick = (now: number) => {
    if (!zero) { zero = now; if (isTauri()) void invoke('newyear_shown'); }
    // На быстрых экранах хватает половины кадров: рядом идёт игра
    if (now - last >= 12) { last = now; draw((now - zero) / 1000); }
    if (now - zero < LEN * 1000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
void main();
