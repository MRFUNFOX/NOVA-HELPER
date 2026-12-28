<script lang="ts">
  // Рисунок карточки или фон баннера. seed — номер лота: у соседних карточек разные куски рисунка
  import { artUrl, CARD_ART } from '../adsArt';
  let { kind, id, color, seed = 0, small = false }: { kind: 'c' | 'b'; id: string; color: string; seed?: number; small?: boolean } = $props();
  let url = $state('');
  $effect(() => {
    const [k, i, c, s] = [kind, id, color, small];
    let live = true;
    // Небольшая пауза — чтобы не перекрашивать на каждое движение по палитре
    const t = setTimeout(() => artUrl(k, i, c, s).then((u) => { if (live) url = u; }).catch(() => {}), url ? 60 : 0);
    return () => { live = false; clearTimeout(t); };
  });
  const free = $derived(kind === 'c' && !small && !CARD_ART.some((x) => x.id === id && 'fixed' in x));
  const SPOT = [[100, 0], [0, 60], [60, 100], [30, 0], [100, 70], [0, 0], [70, 40], [20, 100]] as const;
  const at = $derived(SPOT[seed % SPOT.length]!);
</script>

<span class="art k-{kind}" class:small aria-hidden="true">
  {#if url}<img src={url} alt="" style={free ? `width: 135%; height: 135%; left: ${-0.35 * at[0]}%; top: ${-0.35 * at[1]}%` : ''} />{/if}
</span>

<style>
  .art { position: absolute; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }
  img { position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: cover; }
  .k-b img { object-position: right top; }
  /* Затемнение под надписями: слева сверху и снизу */
  .art::after { content: ''; position: absolute; inset: 0; }
  .k-c::after { background: linear-gradient(100deg, rgb(26 26 29 / 0.8), rgb(26 26 29 / 0.3) 34%, transparent 58%), linear-gradient(0deg, rgb(26 26 29 / 0.92), rgb(26 26 29 / 0.45) 24%, transparent 46%); }
  .k-b::after { background: linear-gradient(180deg, rgb(18 17 14 / 0.62), rgb(18 17 14 / 0.42) 80px, transparent 150px), linear-gradient(100deg, rgb(18 17 14 / 0.78), rgb(18 17 14 / 0.38) 45%, transparent 72%); }
  .small::after { display: none; }
</style>
