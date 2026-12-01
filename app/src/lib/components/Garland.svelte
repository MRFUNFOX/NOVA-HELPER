<script lang="ts">
  /**
   * Праздничная гирлянда под верхней строкой окна (утверждено 01.12.2026: «можно обойтись чисто гирляндой»).
   * Видна с 1 декабря по 14 января, выключается в Настройках → Оформление. Мерцание — только при
   * премиум-эффектах (класс fx на <html>), иначе лампочки просто горят. Мышь проходит сквозь неё.
   */
  let width = $state(0);

  const SPAN = 96; // ширина одной дуги провода
  const SAG = 20; // насколько провисает
  const COLORS = ['#ff5a5a', '#ffc300', '#5ad17a', '#5aa7ff', '#ff8ad8'];

  const shape = $derived.by(() => {
    if (width < 40) return { wire: '', bulbs: [] as { x: number; y: number; c: string; tw: boolean; d: number }[] };
    const n = Math.max(2, Math.round(width / SPAN));
    const seg = width / n;
    let wire = 'M 0 2';
    const bulbs: { x: number; y: number; c: string; tw: boolean; d: number }[] = [];
    for (let i = 0; i < n; i++) {
      const x0 = i * seg;
      const x1 = x0 + seg;
      const cx = x0 + seg / 2;
      wire += ` Q ${cx} ${SAG + 2} ${x1} 2`;
      [0.25, 0.5, 0.75].forEach((t, j) => {
        const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1;
        const y = (1 - t) ** 2 * 2 + 2 * (1 - t) * t * (SAG + 2) + t * t * 2;
        bulbs.push({ x, y, c: COLORS[(i * 3 + j) % COLORS.length] ?? '#ffc300', tw: (i + j) % 3 === 0, d: ((i * 7 + j * 3) % 24) / 10 });
      });
    }
    return { wire, bulbs };
  });
</script>

<div class="garland" bind:clientWidth={width} aria-hidden="true">
  {#if width}
    <svg {width} height="34" viewBox="0 0 {width} 34">
      <path class="wire" d={shape.wire} />
      {#each shape.bulbs as b, i (i)}
        <g class="bulb" class:tw={b.tw} style="animation-delay: {b.d}s">
          <rect x={b.x - 1.6} y={b.y - 0.5} width="3.2" height="3" rx="0.6" fill="#4a4030" />
          <ellipse class="glow" cx={b.x} cy={b.y + 6} rx="5" ry="6" fill={b.c} />
          <ellipse cx={b.x} cy={b.y + 6} rx="3.1" ry="4.4" fill={b.c} />
          <ellipse cx={b.x - 0.9} cy={b.y + 4.6} rx="0.9" ry="1.4" fill="#fff" opacity="0.7" />
        </g>
      {/each}
    </svg>
  {/if}
</div>

<style>
  .garland { position: absolute; left: 0; right: 0; top: calc(var(--topbar) - 3px); height: 34px; pointer-events: none; z-index: 5; }
  svg { display: block; overflow: visible; }
  .wire { fill: none; stroke: #3a3226; stroke-width: 1.4; }
  .glow { filter: blur(4px); opacity: 0.75; }
  :global(:root.fx) .bulb.tw { animation: twinkle 2.4s ease-in-out infinite; }
  @keyframes twinkle { 50% { opacity: 0.45; } }
  @media (prefers-reduced-motion: reduce) { .bulb.tw { animation: none !important; } }
</style>
