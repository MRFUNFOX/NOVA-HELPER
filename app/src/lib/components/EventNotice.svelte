<script lang="ts">
  // Напоминание о мероприятии поверх игры: карточка с картинкой и кольцом-таймером (выбор владельца 31.12.2026).
  // Кольцо — как минутная шкала: полное = 30 минут, 15 минут — половина.
  // Появляется акварелью под звук: первый удар — капля у названия, второй (0,78 с) — краска заливает всю карточку.
  import { eventArt } from '../eventArt';
  import { wash } from '../watercolor';
  import { INKS } from '../mine';
  import { drawPattern, isPattern } from '../patterns';
  /** onstart — первый кадр: отсюда запускается звук, чтобы удары совпали с картинкой. at — застывший момент (для съёмки) */
  let { id, name, mins, start, secs = 8, ink = 0, art, onstart, at }: { /** цвет краски и фон (обложка или узор) — у напоминаний игрока */ ink?: number; art?: string; id: string; name: string; mins: number; start: number; secs?: number; onstart?: () => void; at?: number } = $props();
  const CW = 520, CH = 124, PAD = 14, HIT = 0.78, OUT = 1.1;
  const S = 100, W = 8, R = (S - W) / 2 - 1, L = 2 * Math.PI * R;
  const color = $derived(INKS[ink] ?? INKS[0]!);
  const part = $derived(mins ? Math.min(1, mins / 30) : 1);
  const time = $derived(new Date(start).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }));

  let canvas: HTMLCanvasElement | undefined = $state();
  let t = $state(0);
  const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = (from: number, dur: number) => { const x = Math.min(1, Math.max(0, (t - from) / dur)); return 1 - Math.pow(1 - x, 3); };
  const gone = $derived(1 - Math.min(1, Math.max(0, (t - (secs - OUT)) / 0.45)));
  const title = $derived(ease(0.22, 0.75)), sub = $derived(ease(0.95, 0.7)), ring = $derived(ease(HIT + 0.14, 0.5)), fill = $derived(ease(HIT + 0.2, 1.1));

  /** Картинка вместе с затемнением под текст — сразу готовая карточка */
  function paint(img: HTMLImageElement, k: number) {
    const c = document.createElement('canvas'), w = CW + PAD * 2, h = CH + PAD * 2;
    c.width = w * k; c.height = h * k;
    const x = c.getContext('2d')!; x.scale(k, k); x.imageSmoothingQuality = 'high';
    const z = Math.max(w / img.naturalWidth, h / img.naturalHeight), iw = img.naturalWidth * z, ih = img.naturalHeight * z;
    x.drawImage(img, (w - iw) / 2, (h - ih) * 0.45, iw, ih);
    const g = x.createLinearGradient(PAD, 0, PAD + CW, 0);
    for (const [p, a] of [[0, 0.92], [0.46, 0.45], [0.6, 0.1], [0.84, 0.88], [1, 0.88]] as const) g.addColorStop(p, `rgb(8 8 10 / ${a})`);
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    return c;
  }

  /** То же с узором: он рисуется сразу в цвет краски, затемнение мягче — под названием узор и сам гаснет */
  function paintPattern(k: number) {
    const c = document.createElement('canvas'), w = CW + PAD * 2, h = CH + PAD * 2;
    c.width = w * k; c.height = h * k;
    const x = c.getContext('2d')!; x.scale(k, k); x.fillStyle = '#141416'; x.fillRect(0, 0, w, h);
    x.translate(PAD, PAD); drawPattern(x, art!, color.rgb, { long: name.length > 14 });
    const g = x.createLinearGradient(0, 0, CW, 0); g.addColorStop(0, 'rgb(8 8 10 / 0.6)'); g.addColorStop(0.42, 'rgb(8 8 10 / 0.3)'); g.addColorStop(0.56, 'rgb(8 8 10 / 0)');
    x.fillStyle = g; x.fillRect(-PAD, -PAD, w, h);
    return c;
  }

  $effect(() => {
    if (!canvas) return;
    const cv = canvas; let raf = 0, dead = false;
    const img = new Image(), pat = !!art && isPattern(art);
    if (!pat) img.src = eventArt(art ?? id);
    void (pat ? Promise.resolve() : img.decode()).catch(() => {}).then(() => {
      if (dead) return;
      const k = Math.min(1.5, Math.max(1, devicePixelRatio));
      const w = wash(cv, pat ? paintPattern(k) : img.naturalWidth ? paint(img, k) : cv, { w: CW + PAD * 2, h: CH + PAD * 2, pad: PAD, r: 22, scale: k, ink: color.rgb, drops: [
        { x: 96, y: 74, at: 0, v: 200 },
        { x: 478, y: 76, at: HIT, v: 330 }, { x: 300, y: 40, at: HIT + 0.03, v: 270 }, { x: 180, y: 128, at: HIT + 0.02, v: 270 }, { x: 392, y: 132, at: HIT + 0.10, v: 230 }, { x: 24, y: 24, at: HIT + 0.05, v: 230 },
      ] });
      const show = (v: number) => { t = v; w.draw(v, v - (secs - OUT)); };
      if (at !== undefined) { show(at); (window as unknown as { __at: (v: number) => void }).__at = show; return; }
      let zero = 0;
      const tick = (now: number) => {
        if (!zero) { zero = now; onstart?.(); }
        const v = (now - zero) / 1000;
        // Просили без анимаций — сразу готовая карточка
        show(calm ? Math.max(3, Math.min(v, secs - OUT)) : v);
        // Карточка полностью проявилась — до исчезновения перерисовывать нечего
        if (v > 3.2 && v < secs - OUT - 0.1) { const wait = (secs - OUT - 0.05 - v) * 1000; setTimeout(() => { if (!dead) raf = requestAnimationFrame(tick); }, wait); return; }
        if (v < secs) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => { dead = true; cancelAnimationFrame(raf); };
  });
</script>

<div class="n" role="status" style="--ink: {color.css}">
  <canvas bind:this={canvas} aria-hidden="true"></canvas>
  <div class="t">
    <b style="opacity: {title * gone}; filter: blur({(1 - title) * 9}px)">{name}</b>
    <small style="opacity: {sub * gone}; filter: blur({(1 - sub) * 6}px)">Начало в {time}</small>
  </div>
  <div class="ring" style="opacity: {ring * gone}; transform: scale({0.86 + 0.14 * ring})">
    <svg width={S} height={S} viewBox="0 0 {S} {S}" aria-hidden="true">
      <circle cx={S / 2} cy={S / 2} r={R} stroke-width={W} />
      <circle class="p" cx={S / 2} cy={S / 2} r={R} stroke-width={W} stroke-dasharray="{part * fill * L} {L}" transform="rotate(-90 {S / 2} {S / 2})" />
    </svg>
    <div class="num">{#if mins}<b>{mins}</b><span>мин</span>{:else}<b class="now">Старт</b>{/if}</div>
  </div>
</div>

<style>
  .n { position: relative; display: flex; align-items: center; justify-content: space-between; width: 520px; height: 124px; margin-top: 10px; isolation: isolate; color: #fff; font-family: var(--font, 'Manrope Variable', 'Segoe UI', sans-serif); line-height: 1.2; white-space: nowrap; }
  canvas { position: absolute; left: -14px; top: -14px; z-index: -1; width: 548px; height: 152px; filter: drop-shadow(0 5px 9px rgb(0 0 0 / 0.42)); }
  .t { min-width: 0; flex: 1; padding: 0 14px 0 24px; }
  .t b { display: block; font-size: 26px; font-weight: 800; letter-spacing: -0.02em; overflow: hidden; text-overflow: ellipsis; }
  small { display: block; margin-top: 5px; font-size: 14px; font-weight: 600; color: #dedede; }
  .ring { position: relative; flex-shrink: 0; width: 100px; height: 100px; margin-right: 14px; border-radius: 50%; background: rgb(10 10 12 / 0.72); }
  svg { position: absolute; inset: 0; }
  circle { fill: none; stroke: rgb(255 255 255 / 0.17); }
  circle.p { stroke: var(--ink); stroke-linecap: round; filter: drop-shadow(0 0 7px color-mix(in srgb, var(--ink) 45%, transparent)); }
  .num { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .num b { font-size: 40px; font-weight: 800; line-height: 0.88; letter-spacing: -0.04em; }
  .num span { margin-top: 5px; font-size: 12.5px; font-weight: 700; color: var(--ink); }
  .num b.now { font-size: 22px; letter-spacing: -0.02em; }
</style>
