<script lang="ts">
  // Карта зон: зелёные зоны, людные места (красные), гетто, субмарина.
  // Границы сняты с официальных карт форума: «Карта зеленых зон» (правила зелёных зон) и «Карта игровых зон»
  // (правила похищений и ограблений), совмещены с чёрной картой по береговой линии.
  import { untrack } from 'svelte';
  import { LAND, OVERVIEW, WORLD, tileUrl, tilesFor } from '../housemap';
  import island from '../../assets/island.webp';
  import data from '../zones.json';

  type Kind = 'green' | 'red' | 'ghetto' | 'sub';
  const KINDS: { id: Kind; name: string; color: string; brief: string; rules: string[] }[] = [
    { id: 'green', name: 'Зелёная зона', color: '#0fe36b', brief: 'Криминал запрещён', rules: ['Нельзя стрелять, грабить и похищать', 'Нельзя провоцировать и выталкивать людей из зоны'] },
    { id: 'red', name: 'Людное место', color: '#ff2b3d', brief: 'Нельзя грабить и похищать', rules: ['Грабить и похищать людей нельзя', 'Исключение — ограбление банкомата, магазина или дома'] },
    { id: 'ghetto', name: 'Гетто', color: '#338ced', brief: 'Опасный район', rules: ['Банды и криминальные семьи могут убить без разговора', 'С 22:00 до 07:00 МСК — «Война в гетто»: стреляют без причины'] },
    { id: 'sub', name: 'Субмарина', color: '#ffc300', brief: 'Место мероприятия', rules: ['Во время мероприятия стрелять можно только внутри зоны'] },
  ];
  /** Снизу вверх: маленькие зелёные зоны лежат внутри красных */
  const ORDER: Kind[] = ['red', 'ghetto', 'sub', 'green'];
  const zones = ORDER.flatMap((kind) => (data as Record<Kind, number[][][]>)[kind].map((pts) => {
    const path = new Path2D(); pts.forEach(([x, y], i) => (i ? path.lineTo(x!, y!) : path.moveTo(x!, y!))); path.closePath();
    return { kind, path };
  }));
  const of = (k: Kind) => KINDS.find((x) => x.id === k)!;

  let on = $state<Record<Kind, boolean>>({ green: true, red: true, ghetto: true, sub: true });
  let el: HTMLElement | undefined = $state();
  let base: HTMLCanvasElement | undefined = $state();
  let top: HTMLCanvasElement | undefined = $state();
  let w = $state(0), h = $state(0);
  let cx = $state(LAND.x + LAND.w / 2), cy = $state(LAND.y + LAND.h / 2), scale = $state(0);
  const fit = $derived(w && h ? Math.min(w / LAND.w, h / LAND.h) * 0.98 : 0);
  let hot = $state.raw<(typeof zones)[number] | null>(null);
  let tip = $state<{ x: number; y: number; kind: Kind | null } | null>(null);

  const cache = new Map<string, HTMLImageElement>();
  let raf = 0, movedAt = 0, rest: ReturnType<typeof setTimeout> | undefined;
  function pic(url: string, now = true) {
    let i = cache.get(url);
    if (!i && !now) return null;
    if (!i) { i = new Image(); i.decoding = 'async'; i.onload = ask; i.src = url; cache.set(url, i); }
    return i.complete && i.naturalWidth ? i : null;
  }
  function ask() { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }
  $effect(() => { void w; void h; void cx; void cy; void scale; movedAt = performance.now(); clearTimeout(rest); rest = setTimeout(ask, 170); ask(); });
  $effect(() => { void hot; void JSON.stringify(on); ask(); });
  $effect(() => () => { cancelAnimationFrame(raf); clearTimeout(rest); });
  function draw() {
    if (!base || !top || !w || !scale) return;
    const dpr = window.devicePixelRatio || 1;
    for (const c of [base, top]) if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = base.getContext('2d')!, t = top.getContext('2d')!;
    const sx = (x: number) => (x - cx) * scale + w / 2, sy = (y: number) => (y - cy) * scale + h / 2;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.fillStyle = '#1f1f1f'; g.fillRect(0, 0, w, h);
    const calm = performance.now() - movedAt > 150;
    const o = pic(OVERVIEW); if (o) g.drawImage(o, sx(0), sy(0), WORLD * scale, WORLD * scale);
    for (const q of tilesFor(cx, cy, w, h, scale, dpr)) { const i = pic(tileUrl(q.z, q.x, q.y), calm); if (i) g.drawImage(i, q.left, q.top, q.size + 0.6, q.size + 0.6); }
    const land = pic(island);
    if (land) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.06; g.drawImage(land, sx(0), sy(0), WORLD * scale, WORLD * scale); }
    t.setTransform(1, 0, 0, 1, 0, 0); t.clearRect(0, 0, top.width, top.height);
    t.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * sx(0), dpr * sy(0));
    t.lineJoin = 'round';
    // Вблизи большая зона занимает весь экран — заливка легче, чтобы читались улицы
    const soft = Math.max(0.5, Math.min(1, 1 - Math.log2(scale / fit) * 0.2));
    for (const z of zones) {
      if (!on[z.kind]) continue;
      const c = of(z.kind).color, lit = hot === z;
      // Зелёная зона внутри красной остаётся зелёной, а не бурой
      if (z.kind === 'green') { t.globalCompositeOperation = 'destination-out'; t.fillStyle = '#000'; t.fill(z.path); t.globalCompositeOperation = 'source-over'; }
      t.globalAlpha = (z.kind === 'green' ? 0.42 : 0.26 * soft) + (lit ? 0.12 * soft : 0); t.fillStyle = c; t.fill(z.path);
      t.globalAlpha = lit ? 1 : 0.85; t.strokeStyle = c; t.lineWidth = (lit ? 2.4 : 1.4) / scale; t.stroke(z.path);
    }
    t.globalAlpha = 1;
  }

  function keep() { cx = Math.max(LAND.x, Math.min(LAND.x + LAND.w, cx)); cy = Math.max(LAND.y, Math.min(LAND.y + LAND.h, cy)); }
  function zoomAt(px: number, py: number, k: number) {
    const s = Math.max(fit * 0.9, Math.min(1.1, scale * k)), x = (px - w / 2) / scale + cx, y = (py - h / 2) / scale + cy;
    cx = x - (px - w / 2) / s; cy = y - (py - h / 2) / s; scale = s; tip = null; keep();
  }
  function home() { cx = LAND.x + LAND.w / 2; cy = LAND.y + LAND.h / 2; scale = fit; }
  function wheel(e: WheelEvent) { e.preventDefault(); const b = el!.getBoundingClientRect(); zoomAt(e.clientX - b.left, e.clientY - b.top, Math.exp(-Math.max(-160, Math.min(160, e.deltaY)) * 0.0022)); }
  $effect(() => { el?.addEventListener('wheel', wheel, { passive: false }); return () => el?.removeEventListener('wheel', wheel); });
  // Первый показ и смена размера окна: весь остров, пока карту не приблизили
  let was = 0;
  $effect(() => { if (fit) untrack(() => { if (!scale || Math.abs(scale - was) < 1e-9) scale = fit; was = fit; }); });

  const probe = document.createElement('canvas').getContext('2d')!;
  let drag: { x: number; y: number; cx: number; cy: number } | null = null;
  function move(e: PointerEvent) {
    if (drag) { cx = drag.cx - (e.clientX - drag.x) / scale; cy = drag.cy - (e.clientY - drag.y) / scale; tip = null; keep(); return; }
    const b = el!.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top, x = (px - w / 2) / scale + cx, y = (py - h / 2) / scale + cy;
    hot = [...zones].reverse().find((z) => on[z.kind] && probe.isPointInPath(z.path, x, y)) ?? null;
    tip = hot ? { x: Math.max(120, Math.min(w - 120, px)), y: py, kind: hot.kind } : null;
  }
  function key(e: KeyboardEvent) {
    const d = 90 / scale;
    if (e.key === '+' || e.key === '=') zoomAt(w / 2, h / 2, 1.5); else if (e.key === '-') zoomAt(w / 2, h / 2, 1 / 1.5);
    else if (e.key === 'ArrowLeft') cx -= d; else if (e.key === 'ArrowRight') cx += d; else if (e.key === 'ArrowUp') cy -= d; else if (e.key === 'ArrowDown') cy += d; else return;
    e.preventDefault(); keep();
  }
</script>

<div class="zs">
  <div class="side">
    <h1>Карта зон</h1>
    {#each KINDS as k (k.id)}
      <button class="kd" class:off={!on[k.id]} class:lit={tip?.kind === k.id} style:--c={k.color} aria-pressed={on[k.id]} onclick={() => (on[k.id] = !on[k.id])}>
        <span class="kh"><i></i><b>{k.name}</b><em class="sw"></em></span>
        {#each k.rules as r (r)}<span class="kr">{r}</span>{/each}
      </button>
    {/each}
    <p class="src">Границы — с официальных карт в правилах проекта. Банкоматы, АЗС и магазины тоже зелёные зоны, даже если на карте их нет.</p>
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div class="hm" bind:this={el} bind:clientWidth={w} bind:clientHeight={h} role="application" aria-label="Карта зон" tabindex="0" onkeydown={key}>
    <canvas class="base" bind:this={base}></canvas>
    <canvas class="top" bind:this={top} onpointerdown={(e) => { if (!e.button) { drag = { x: e.clientX, y: e.clientY, cx, cy }; top!.setPointerCapture(e.pointerId); } }} onpointermove={move} onpointerup={() => (drag = null)} onpointercancel={() => (drag = null)} onpointerleave={() => { hot = null; tip = null; }}></canvas>
    {#if tip?.kind}{@const k = of(tip.kind)}<div class="tip" class:below={tip.y < 90} style:left="{tip.x}px" style:top="{tip.y}px" style:--c={k.color}><b><i></i>{k.name}</b><span>{k.brief}</span></div>{/if}
    <div class="ctl">
      <button aria-label="Приблизить" title="Приблизить" onclick={() => zoomAt(w / 2, h / 2, 1.7)}>+</button>
      <button aria-label="Отдалить" title="Отдалить" onclick={() => zoomAt(w / 2, h / 2, 1 / 1.7)}>−</button>
      <button aria-label="Весь остров" title="Весь остров" onclick={home}><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" /></svg></button>
    </div>
  </div>
</div>

<style>
  .zs { flex: 1; min-height: 0; height: 100%; display: flex; gap: 14px; padding: 0 16px 16px; box-sizing: border-box; }
  .side { flex: 0 0 292px; display: flex; flex-direction: column; gap: 8px; overflow-y: auto; }
  h1 { margin: 0 4px 6px; font-size: 26px; font-weight: 700; line-height: 1.1; }
  .kd { display: grid; gap: 7px; padding: 13px 15px 14px; border: 1px solid transparent; border-radius: 16px; background: var(--w-card); color: #fff; font: inherit; text-align: left; cursor: pointer; transition: border-color 0.12s, opacity 0.12s; }
  .kd:hover, .kd.lit { border-color: color-mix(in srgb, var(--c) 55%, transparent); } .kd:focus-visible { outline: 2px solid var(--c); outline-offset: 2px; }
  .kd.off { opacity: 0.5; } .kd.off .kr { display: none; }
  .kh { display: flex; align-items: center; gap: 9px; } .kh b { font-size: 15px; font-weight: 700; } .kh i, .tip i { width: 12px; height: 12px; border-radius: 4px; background: var(--c); flex: none; }
  .sw { position: relative; margin-left: auto; width: 34px; height: 20px; border-radius: 99px; background: var(--c); transition: background 0.12s; } .sw::after { content: ''; position: absolute; top: 3px; left: 17px; width: 14px; height: 14px; border-radius: 50%; background: #121213; transition: left 0.12s; }
  .off .sw { background: #3a3a3d; } .off .sw::after { left: 3px; background: #a5a5aa; }
  .kr { font-size: 13px; line-height: 1.4; color: rgba(255, 255, 255, 0.72); }
  .src { margin: 4px 4px 0; font-size: 12px; line-height: 1.45; color: var(--w-mf); }
  .hm { position: relative; flex: 1; min-width: 0; border-radius: 18px; overflow: hidden; background: #1f1f1f; outline: 0; } .hm:focus-visible { box-shadow: 0 0 0 2px var(--accent); }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; } .base { filter: brightness(1.02) contrast(1.22); } .top { cursor: grab; touch-action: none; } .top:active { cursor: grabbing; }
  .tip { position: absolute; z-index: 2; pointer-events: none; transform: translate(-50%, calc(-100% - 16px)); display: grid; gap: 3px; padding: 10px 14px 11px; border-radius: 13px; background: rgba(22, 22, 24, 0.97); border: 1px solid rgba(255, 255, 255, 0.12); white-space: nowrap; } .tip.below { transform: translate(-50%, 20px); }
  .tip b { display: flex; align-items: center; gap: 8px; font-size: 14px; } .tip span { font-size: 12.5px; color: rgba(255, 255, 255, 0.72); }
  .ctl { position: absolute; right: 14px; bottom: 14px; display: flex; flex-direction: column; border-radius: 12px; overflow: hidden; background: rgba(18, 18, 19, 0.95); border: 1px solid rgba(255, 255, 255, 0.1); }
  .ctl button { width: 38px; height: 38px; display: grid; place-items: center; border: 0; background: none; color: #fff; font: inherit; font-size: 20px; cursor: pointer; } .ctl button:hover { background: rgba(255, 255, 255, 0.08); }
</style>
