<script lang="ts">
  /**
   * Знак NOVA HELPER: гранёная путеводная звезда (nova — «новая звезда») в жёлтой квадратной рамке, на тёмной
   * плитке со светом сверху. Утверждено 02.12.2026: «Квадрат лучше», градиент «1 красивый» (свет сверху).
   *
   * Чёткость (03.12.2026: «Чёткий, но не пиксельный»):
   * - геометрия считается в пикселях ЭКРАНА, а не CSS: при масштабе Windows 125% знак 24 px — это 30 точек,
   *   и рамка 2 px превращалась в 2,5 точки — край размывался. Теперь толщина рамки — целое число точек;
   * - сам знак сдвигается на долю пикселя так, чтобы встать ровно в сетку экрана (отступы вокруг
   *   при 125% дают половинки точек);
   * - звезда всегда гранёная, как в утверждённом знаке, края — обычное сглаживание, без «лесенки».
   * Иконки Windows — design/logo/gen.py, src-tauri/icons.
   */
  let { size = 28 }: { size?: number } = $props();
  const uid = $props.id();

  const LONG = ['#FFD84A', '#D08F00'];
  const SHORT = ['#B88000', '#8A5F00'];

  let dpr = $state(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);

  const g = $derived.by(() => {
    const D = Math.max(8, Math.round(size * dpr)); // размер в точках экрана
    const b = Math.max(1, Math.round(D * 0.08)); // толщина рамки — целые точки
    const inner = D - 2 * b;
    const c = D / 2;
    const half = inner / 2;
    const R = half * 0.94;
    const R2 = R * 0.64;
    const w = R * 0.36;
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
      const [light, dark] = k % 2 ? SHORT : LONG;
      facets.push({ d: `M${o} L${P(ang - 22.5, w)} L${tip} Z`, fill: light! });
      facets.push({ d: `M${o} L${tip} L${P(ang + 22.5, w)} Z`, fill: dark! });
    }
    return { D, css: D / dpr, b, inner, facets };
  });

  /** Встать в сетку экрана: сдвиг на долю пикселя, чтобы левый верхний угол попал ровно в точку */
  function snap(node: SVGSVGElement) {
    let raf = 0;
    const fit = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        dpr = window.devicePixelRatio || 1;
        node.style.transform = '';
        const r = node.getBoundingClientRect();
        const dx = (Math.round(r.left * dpr) - r.left * dpr) / dpr;
        const dy = (Math.round(r.top * dpr) - r.top * dpr) / dpr;
        if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) node.style.transform = `translate(${dx}px, ${dy}px)`;
      });
    };
    fit();
    // Сменили масштаб или монитор, раскрыли/свернули меню — встать заново
    addEventListener('resize', fit);
    const ro = new ResizeObserver(fit);
    if (node.parentElement) ro.observe(node.parentElement);
    return { destroy() { cancelAnimationFrame(raf); removeEventListener('resize', fit); ro.disconnect(); } };
  }
</script>

<svg class="logo" use:snap width={g.css} height={g.css} viewBox="0 0 {g.D} {g.D}" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="{uid}-bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#30323a" />
      <stop offset="1" stop-color="#111215" />
    </linearGradient>
  </defs>
  <rect width={g.D} height={g.D} fill="#FFC300" />
  <rect x={g.b} y={g.b} width={g.inner} height={g.inner} fill="url(#{uid}-bg)" />
  {#each g.facets as f, i (i)}<path d={f.d} fill={f.fill} />{/each}
</svg>

<style>
  .logo { display: block; flex-shrink: 0; }
</style>
