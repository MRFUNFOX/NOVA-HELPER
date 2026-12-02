<script lang="ts">
  /**
   * Знак NOVA HELPER: гранёная путеводная звезда (nova — «новая звезда») в жёлтой квадратной рамке, на тёмной
   * плитке со светом сверху. Утверждено 02.12.2026: «Квадрат лучше», градиент «1 красивый» (свет сверху).
   * Раньше (30.11) рамка была наклонной — на маленьких размерах наклонные края размывались.
   *
   * Чёткость: геометрия считается в настоящих пикселях под размер знака — рамка целой толщины ложится ровно
   * в пиксели. Мелкий знак (до 28 px) — звезда в два тона без граней: на 24 px грани сливаются в кашу.
   * Исходники и иконки Windows — design/logo (gen-logo.mjs), src-tauri/icons.
   */
  let { size = 28 }: { size?: number } = $props();
  const uid = $props.id();

  const LONG = ['#FFD84A', '#D08F00'];
  const SHORT = ['#B88000', '#8A5F00'];

  const g = $derived.by(() => {
    const N = size;
    const b = Math.max(1, Math.round(N * 0.08)); // толщина рамки — целые пиксели
    const inner = N - 2 * b;
    const c = N / 2;
    const half = inner / 2;
    const flat = N <= 28;
    const R = half * (flat ? 0.96 : 0.94);
    const R2 = R * (flat ? 0.66 : 0.64);
    const w = R * (flat ? 0.42 : 0.34);
    const P = (deg: number, r: number) => {
      const a = (deg * Math.PI) / 180;
      return `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
    };
    const o = `${c} ${c}`;
    const facets: { d: string; fill: string }[] = [];
    // короткие лучи под длинными
    for (const k of [1, 3, 5, 7, 0, 2, 4, 6]) {
      const ang = -90 + k * 45;
      const tip = P(ang, k % 2 ? R2 : R);
      const [light, dark] = flat ? (k % 2 ? ['#B88000', '#B88000'] : ['#FFC300', '#FFC300']) : k % 2 ? SHORT : LONG;
      facets.push({ d: `M${o} L${P(ang - 22.5, w)} L${tip} Z`, fill: light! });
      facets.push({ d: `M${o} L${tip} L${P(ang + 22.5, w)} Z`, fill: dark! });
    }
    return { N, b, inner, facets };
  });
</script>

<svg class="logo" width={g.N} height={g.N} viewBox="0 0 {g.N} {g.N}" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="{uid}-bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#30323a" />
      <stop offset="1" stop-color="#111215" />
    </linearGradient>
  </defs>
  <rect width={g.N} height={g.N} fill="#FFC300" />
  <rect x={g.b} y={g.b} width={g.inner} height={g.inner} fill="url(#{uid}-bg)" />
  {#each g.facets as f, i (i)}<path d={f.d} fill={f.fill} />{/each}
</svg>

<style>
  .logo { display: block; flex-shrink: 0; }
</style>
