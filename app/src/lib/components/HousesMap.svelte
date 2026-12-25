<script lang="ts">
  // Карта недвижимости: чёрная карта штата, каждый найденный дом — точка в цвет статуса, здание с квартирами — кольцо с числом.
  // Нужный дом выделяют расходящиеся круги.
  // Плитки грузятся с вики по мере просмотра; пока их нет — обзорная карта.
  import { untrack } from 'svelte';
  import { money, statusName, statusOf, type House } from '../houses.svelte';
  import { LAND, OVERVIEW, WORLD, spots, tileUrl, tilesFor, world, type Group, type Pin } from '../housemap';
  import island from '../../assets/island.webp';

  /** query — строка поиска: сменилась, значит показать найденное */
  let { list, focus = null, query = '', onhover, onleave }: { list: House[]; focus?: House | null; query?: string; onhover: (h: House, rect: DOMRect) => void; onleave: () => void } = $props();
  const COLOR = { free: '#ffffff', taken: '#ff2b3d', family: '#a24dff', auction: '#ffc300', sale: '#0fe36b' } as const;
  /** Кто поверх кого: редкое — сверху */
  const ORDER = ['auction', 'sale', 'free', 'family', 'taken'] as const;
  const LEVEL = { taken: 0, family: 1, free: 2, sale: 3, auction: 4 } as const;

  let el: HTMLElement | undefined = $state();
  let base: HTMLCanvasElement | undefined = $state();
  let top: HTMLCanvasElement | undefined = $state();
  let w = $state(0), h = $state(0);
  let cx = $state(LAND.x + LAND.w / 2), cy = $state(LAND.y + LAND.h / 2), scale = $state(0);
  const fit = $derived(w && h ? Math.min(w / LAND.w, h / LAND.h) : 0);
  const MAX = 1.1;
  const pins = $derived<Pin[]>(list.map((x) => ({ h: x, ...world(x) })));
  const gr = $derived(spots(pins).sort((a, b) => a.pins.length - b.pins.length || LEVEL[statusOf(a.pins[0]!.h)] - LEVEL[statusOf(b.pins[0]!.h)]));
  /** Точка дома: издалека мелкая, вблизи крупная */
  const radius = $derived(scale ? Math.max(1.9, Math.min(6.5, 5.2 + Math.log2(scale / 0.3) * 1.15)) : 2);
  const bigR = (n: number) => (radius < 2.1 ? radius + 1.8 : n < 100 ? 12 : 14.5);
  const selR = $derived(Math.max(4.2, radius + 1));
  /** Радиус того, от чего идут волны: точка, выбранный дом или кольцо здания */
  const waveR = (n: number) => (n === 0 ? selR : n === 1 ? radius : bigR(n) + 1.5);
  /** Волна: цвет — статус дома (у здания — самый заметный из найденных квартир), размер — чуть шире точки */
  function wave(p: Group) {
    const r = waveR(p.pins.length), m = r + 18;
    const s = p.pins.length ? p.pins.map((x) => statusOf(x.h)).reduce((a, b) => (LEVEL[b] > LEVEL[a] ? b : a)) : statusOf(sel!);
    return `--r:${r}px; --m:${m}px; --s:${r / m}; --c:${COLOR[s]}`;
  }
  /** Выбранный дом: из каталога или щелчком на карте */
  let sel = $state.raw<House | null>(null);
  $effect(() => { sel = focus; });
  /** Что выделять кругами: выбранный дом или найденное поиском, если его немного */
  const pulse = $derived<Group[]>(sel ? [{ ...world(sel), pins: [] }] : query && gr.length <= 12 ? gr : []);
  /** Дом, список квартир которого открыт */
  let block = $state<Group | null>(null);
  /** Здание под курсором: подсказка, что значит число в кольце */
  let tip = $state.raw<Group | null>(null);
  $effect(() => { void list; block = null; tip = null; });
  const NAMES = { free: 'Свободно', taken: 'Занято', family: 'Семейные', sale: 'Продаются', auction: 'На аукционе' } as const;
  const about = $derived.by(() => {
    if (!tip) return null;
    const x = sx(tip.x), y = sy(tip.y), gap = bigR(tip.pins.length) + 10, below = y < 170;
    return {
      title: tip.pins.every((p) => p.h.floor > 0) ? 'Квартиры в здании' : 'Дома и квартиры',
      rows: (['free', 'sale', 'auction', 'family', 'taken'] as const).map((s) => ({ s, n: tip!.pins.filter((p) => statusOf(p.h) === s).length })).filter((q) => q.n),
      left: Math.max(125, Math.min(w - 125, x)), top: below ? y + gap : y - gap, below,
    };
  });

  // ── Рисование ──
  const cache = new Map<string, HTMLImageElement>();
  let raf = 0;
  /** Пока карту двигают, новые плитки не просим: промежуточные уровни не нужны, а сайту вики — лишние запросы */
  let movedAt = 0;
  let rest: ReturnType<typeof setTimeout> | undefined;
  function pic(url: string, now = true) {
    let i = cache.get(url);
    if (!i && !now) return null;
    if (!i) {
      i = new Image(); i.decoding = 'async'; i.onload = ask; i.src = url; cache.set(url, i);
      if (cache.size > 500) cache.delete([...cache.keys()].find((k) => k !== OVERVIEW && k !== island)!);
    }
    return i.complete && i.naturalWidth ? i : null;
  }
  function ask() { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }
  $effect(() => { void w; void h; void cx; void cy; void scale; movedAt = performance.now(); clearTimeout(rest); rest = setTimeout(ask, 170); ask(); });
  $effect(() => { void gr; void sel; ask(); });
  $effect(() => () => { cancelAnimationFrame(raf); cancelAnimationFrame(anim); clearTimeout(rest); });
  const sx = (x: number) => (x - cx) * scale + w / 2, sy = (y: number) => (y - cy) * scale + h / 2;
  function draw() {
    if (!base || !top || !w || !scale) return;
    const dpr = window.devicePixelRatio || 1;
    for (const c of [base, top]) if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = base.getContext('2d')!, t = top.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); t.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.fillStyle = '#1f1f1f'; g.fillRect(0, 0, w, h);
    const calm = performance.now() - movedAt > 150;
    const o = pic(OVERVIEW); if (o) g.drawImage(o, sx(0), sy(0), WORLD * scale, WORLD * scale);
    for (const q of tilesFor(cx, cy, w, h, scale, dpr)) { const i = pic(tileUrl(q.z, q.x, q.y), calm); if (i) g.drawImage(i, q.left, q.top, q.size + 0.6, q.size + 0.6); }
    // Суша чуть светлее моря — остров читается сразу
    const land = pic(island);
    if (land) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.028 + 0.047 * Math.max(0, Math.min(1, 1 - Math.log2(scale / fit) / 3)); g.drawImage(land, sx(0), sy(0), WORLD * scale, WORLD * scale); }

    t.clearRect(0, 0, w, h);
    t.textAlign = 'center'; t.textBaseline = 'middle';
    const R = radius;
    for (const x of gr) {
      const px = sx(x.x), py = sy(x.y), n = x.pins.length;
      if (px < -20 || py < -20 || px > w + 20 || py > h + 20) continue;
      if (n === 1) { const s = statusOf(x.pins[0]!.h); dot(t, px, py, COLOR[s], LEVEL[s] > 2 ? R + 1 : R); continue; }
      const r = bigR(n);
      t.beginPath(); t.arc(px, py, r, 0, 7); t.fillStyle = '#121213'; t.fill();
      // Кольцо — доли статусов квартир
      let a = -Math.PI / 2;
      for (const s of ORDER) {
        const k = x.pins.filter((p) => statusOf(p.h) === s).length / n;
        if (!k) continue;
        t.beginPath(); t.arc(px, py, r > 8 ? r : r * 0.65, a, a + k * Math.PI * 2); t.strokeStyle = COLOR[s]; t.lineWidth = r > 8 ? 3 : r * 0.7; t.stroke(); a += k * Math.PI * 2;
      }
      if (r > 8) { t.fillStyle = '#fff'; t.font = `700 ${n < 100 ? 11.5 : 11}px Geologica, sans-serif`; t.fillText(String(n), px, py + 0.5); }
    }
    // Выбран дом — соседи тише, иначе он теряется среди точек того же цвета
    if (sel) { t.globalCompositeOperation = 'destination-in'; t.fillStyle = 'rgba(0,0,0,0.42)'; t.fillRect(0, 0, w, h); t.globalCompositeOperation = 'source-over'; }
    if (sel) { const p = world(sel); dot(t, sx(p.x), sy(p.y), COLOR[statusOf(sel)], selR); }
  }
  function dot(t: CanvasRenderingContext2D, x: number, y: number, color: string, r: number) {
    // Тонкая полупрозрачная обводка: разделяет соседние точки, но сама в глаза не бросается
    t.beginPath(); t.arc(x, y, r + (r < 3 ? 0.6 : 1), 0, 7); t.fillStyle = 'rgba(12,12,13,0.6)'; t.fill();
    t.beginPath(); t.arc(x, y, r, 0, 7); t.fillStyle = color; t.fill();
  }

  // ── Движение и приближение ──
  const limit = (s: number) => Math.max(fit * 0.9, Math.min(MAX, s));
  function keep() { cx = Math.max(LAND.x, Math.min(LAND.x + LAND.w, cx)); cy = Math.max(LAND.y, Math.min(LAND.y + LAND.h, cy)); }
  let anim = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function fly(x: number, y: number, s: number) {
    cancelAnimationFrame(anim); onleave(); tip = null;
    s = limit(s);
    if (still) { cx = x; cy = y; scale = s; keep(); return; }
    const a = { cx, cy, l: Math.log(scale) }, l = Math.log(s), t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 380), e = 1 - (1 - k) ** 3;
      // Точка назначения едет к центру вместе с приближением, а не после него
      scale = Math.exp(a.l + (l - a.l) * e); const m = Math.abs(l - a.l) < 0.02 ? e : (1 / Math.exp(a.l) - 1 / scale) / (1 / Math.exp(a.l) - 1 / s);
      cx = a.cx + (x - a.cx) * m; cy = a.cy + (y - a.cy) * m;
      if (k < 1) anim = requestAnimationFrame(step); else { cx = x; cy = y; scale = s; keep(); }
    };
    anim = requestAnimationFrame(step);
  }
  function zoomAt(px: number, py: number, k: number) {
    cancelAnimationFrame(anim); onleave(); block = null; tip = null;
    const s = limit(scale * k), x = (px - w / 2) / scale + cx, y = (py - h / 2) / scale + cy;
    cx = x - (px - w / 2) / s; cy = y - (py - h / 2) / s; scale = s; keep();
  }
  function home() { block = null; fly(LAND.x + LAND.w / 2, LAND.y + LAND.h / 2, fit); }
  function wheel(e: WheelEvent) { e.preventDefault(); const b = el!.getBoundingClientRect(); zoomAt(e.clientX - b.left, e.clientY - b.top, Math.exp(-Math.max(-160, Math.min(160, e.deltaY)) * 0.0022)); }
  $effect(() => { el?.addEventListener('wheel', wheel, { passive: false }); return () => el?.removeEventListener('wheel', wheel); });
  // Первый показ: весь остров или выбранный в каталоге дом
  $effect(() => { if (fit && !untrack(() => scale)) { scale = fit; } });
  $effect(() => { const f = focus; if (f && fit) untrack(() => { if (!scale) scale = fit; const p = world(f); fly(p.x, p.y, 0.32); }); });

  // Искали — показать все найденные дома разом
  let asked = untrack(() => query);
  $effect(() => {
    if (query === asked) return;
    asked = query;
    untrack(() => { if (query && pins.length && pins.length < 400) near(pins, 0.32); else if (!query) home(); });
  });
  /** Подъехать так, чтобы все точки были видны */
  function near(p: Pin[], most: number) {
    const xs = p.map((q) => q.x), ys = p.map((q) => q.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    fly((x0 + x1) / 2, (y0 + y1) / 2, Math.min(most, (w * 0.75) / Math.max(20, x1 - x0), (h * 0.75) / Math.max(20, y1 - y0)));
  }

  let drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  let over = $state(false);
  function hit(e: PointerEvent | MouseEvent): Group | null {
    const b = el!.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top;
    let best: Group | null = null, bd = 1e9;
    for (const g of gr) { const d = Math.hypot(sx(g.x) - px, sy(g.y) - py), r = Math.max(7, (g.pins.length === 1 ? radius : bigR(g.pins.length)) + 4); if (d < r && d < bd) { best = g; bd = d; } }
    return best;
  }
  let hot: House | null = null;
  function move(e: PointerEvent) {
    if (drag) {
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      if (!drag.moved) { drag.moved = true; onleave(); hot = null; block = null; tip = null; }
      cx = drag.cx - (e.clientX - drag.x) / scale; cy = drag.cy - (e.clientY - drag.y) / scale; keep(); return;
    }
    const g = hit(e); over = !!g;
    tip = g && g.pins.length > 1 ? g : null;
    const x = g?.pins.length === 1 ? g.pins[0]!.h : null;
    if (x === hot) return;
    hot = x;
    if (x && g) { const b = el!.getBoundingClientRect(); onhover(x, new DOMRect(b.left + sx(g.x) - 12, b.top + sy(g.y) - 12, 24, 24)); } else onleave();
  }
  function down(e: PointerEvent) { if (e.button) return; cancelAnimationFrame(anim); drag = { x: e.clientX, y: e.clientY, cx, cy, moved: false }; top!.setPointerCapture(e.pointerId); }
  function up(e: PointerEvent) {
    const d = drag; drag = null;
    if (!d || d.moved) return;
    const g = hit(e);
    if (!g) { block = null; sel = null; return; }
    if (g.pins.length === 1) { block = null; sel = g.pins[0]!.h; return; }
    tip = null;
    block = { ...g, pins: [...g.pins].sort((a, b) => a.h.id - b.h.id) };
  }
  function key(e: KeyboardEvent) {
    const d = 90 / scale;
    if (e.key === '+' || e.key === '=') zoomAt(w / 2, h / 2, 1.5); else if (e.key === '-') zoomAt(w / 2, h / 2, 1 / 1.5);
    else if (e.key === 'ArrowLeft') cx -= d; else if (e.key === 'ArrowRight') cx += d; else if (e.key === 'ArrowUp') cy -= d; else if (e.key === 'ArrowDown') cy += d; else return;
    e.preventDefault(); keep();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div class="hm" bind:this={el} bind:clientWidth={w} bind:clientHeight={h} role="application" aria-label="Карта: {list.length} домов и квартир" tabindex="0" onkeydown={key}>
  <canvas class="base" bind:this={base}></canvas>
  <canvas class="top" class:over bind:this={top} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={() => (drag = null)} onpointerleave={() => { hot = null; over = false; tip = null; onleave(); }}></canvas>
  {#each pulse as p, i (`${p.x}:${p.y}`)}<span class="pls" style="transform:translate({sx(p.x)}px, {sy(p.y)}px); --d:{(i % 4) * -0.35}s; {wave(p)}" aria-hidden="true"><i></i><i></i></span>{/each}
  {#if tip && about}
    <div class="tip" class:below={about.below} style="left:{about.left}px; top:{about.top}px">
      <b>{about.title}<em>{tip.pins.length}</em></b>
      {#each about.rows as q (q.s)}<span><i style:background={COLOR[q.s]}></i>{NAMES[q.s]}<em>{q.n}</em></span>{/each}
      <small>Нажмите, чтобы открыть список</small>
    </div>
  {/if}
  <div class="ctl">
    <button aria-label="Приблизить" title="Приблизить" onclick={() => zoomAt(w / 2, h / 2, 1.7)}>+</button>
    <button aria-label="Отдалить" title="Отдалить" onclick={() => zoomAt(w / 2, h / 2, 1 / 1.7)}>−</button>
    <button aria-label="Весь остров" title="Весь остров" onclick={home}><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" /></svg></button>
  </div>
  {#if block}
    <div class="blk">
      <header><b>Квартиры в здании</b><span>{block.pins.length}</span><button aria-label="Закрыть" onclick={() => (block = null)}>×</button></header>
      <ul>{#each block.pins as p (p.h.id)}<li><button onpointerenter={(e) => onhover(p.h, e.currentTarget.getBoundingClientRect())} onpointerleave={onleave} onfocus={(e) => onhover(p.h, e.currentTarget.getBoundingClientRect())} onblur={onleave}><i style:background={COLOR[statusOf(p.h)]}></i><b>#{p.h.id}</b><span>{statusName(p.h)}</span><em>{money(p.h.state)}</em></button></li>{/each}</ul>
    </div>
  {/if}
</div>

<style>
  .hm { position: relative; flex: 1; min-height: 0; margin-bottom: 18px; border-radius: 18px; overflow: hidden; background: #1f1f1f; outline: 0; }
  .hm:focus-visible { box-shadow: 0 0 0 2px var(--accent); }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  .base { filter: brightness(1.02) contrast(1.22); }
  .top { cursor: grab; touch-action: none; } .top:active { cursor: grabbing; } .top.over { cursor: pointer; }
  /* Расходящиеся круги вокруг нужного дома */
  /* Сплошные волны из-под точки; вырез в середине, чтобы сама точка всегда была видна */
  .pls { position: absolute; left: calc(var(--m) * -1); top: calc(var(--m) * -1); width: calc(var(--m) * 2); height: calc(var(--m) * 2); pointer-events: none; -webkit-mask: radial-gradient(circle, transparent calc(var(--r) - 0.5px), #000 var(--r)); mask: radial-gradient(circle, transparent calc(var(--r) - 0.5px), #000 var(--r)); }
  .pls i { position: absolute; inset: 0; border-radius: 50%; background: var(--c); opacity: 0; transform: scale(var(--s)); animation: wave 2s infinite; animation-delay: var(--d); }
  .pls i:nth-child(2) { animation-delay: calc(var(--d) - 1s); }
  @keyframes wave { 0% { opacity: 0.95; transform: scale(var(--s)); animation-timing-function: cubic-bezier(0.25, 0.46, 0.45, 0.94); } 72%, 100% { opacity: 0; transform: scale(1); } }
  @media (prefers-reduced-motion: reduce) { .pls i { animation: none; opacity: 0.45; transform: scale(0.8); } .pls i + i { display: none; } }
  .tip { position: absolute; z-index: 2; width: 238px; box-sizing: border-box; transform: translate(-50%, -100%); padding: 11px 14px 12px; display: grid; gap: 6px; border-radius: 14px; background: rgba(22, 22, 24, 0.97); border: 1px solid rgba(255, 255, 255, 0.1); color: #fff; font-size: 13px; font-variant-numeric: tabular-nums; pointer-events: none; } .tip.below { transform: translate(-50%, 0); }
  .tip b, .tip span { display: flex; align-items: center; gap: 8px; } .tip b { font-size: 13.5px; } .tip em { margin-left: auto; font-style: normal; font-weight: 600; } .tip i { width: 8px; height: 8px; border-radius: 50%; flex: none; } .tip small { margin-top: 2px; color: var(--w-mf); font-size: 12px; }
  .ctl { position: absolute; right: 14px; bottom: 14px; display: flex; flex-direction: column; border-radius: 12px; overflow: hidden; background: rgba(18, 18, 19, 0.95); border: 1px solid rgba(255, 255, 255, 0.1); }
  .ctl button { width: 38px; height: 38px; display: grid; place-items: center; border: 0; background: none; color: #fff; font: inherit; font-size: 20px; cursor: pointer; } .ctl button:hover { background: rgba(255, 255, 255, 0.08); } .ctl button + button { border-top: 1px solid rgba(255, 255, 255, 0.08); }
  .blk { position: absolute; left: 14px; top: 14px; bottom: 14px; width: 262px; display: flex; flex-direction: column; border-radius: 16px; background: rgba(22, 22, 24, 0.97); border: 1px solid rgba(255, 255, 255, 0.1); }
  .blk header { display: flex; align-items: center; gap: 8px; padding: 12px 10px 10px 16px; font-size: 14px; } .blk header span { color: var(--w-mf); font-size: 12.5px; } .blk header button { margin-left: auto; width: 30px; height: 30px; border: 0; border-radius: 8px; background: none; color: #fff; font-size: 20px; line-height: 1; cursor: pointer; }
  .blk ul { flex: 1; min-height: 0; overflow-y: auto; margin: 0; padding: 0 6px 8px; list-style: none; }
  .blk li button { width: 100%; height: 34px; display: flex; align-items: center; gap: 8px; padding: 0 10px; border: 0; border-radius: 9px; background: none; color: #fff; font: inherit; font-size: 13px; text-align: left; cursor: default; } .blk li button:hover { background: rgba(255, 255, 255, 0.07); }
  .blk i { width: 8px; height: 8px; border-radius: 50%; flex: none; } .blk li span { color: var(--w-mf); } .blk em { margin-left: auto; font-style: normal; font-weight: 600; }
</style>
