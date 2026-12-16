<script lang="ts">
  // Звёзды статьи УК: закрашено столько, сколько звёздочек у статьи, всего пять
  let { n, size = 15 }: { n: number; size?: number } = $props();
</script>

<span class="stars" role="img" aria-label="{n} из 5 звёзд">
  {#each [0, 1, 2, 3, 4] as i (i)}
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path class:on={i < n} d="M12 2.8l2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.8 6.3 20l1.4-6.3L2.9 9.4l6.4-.7z" /></svg>
  {/each}
</span>

<style>
  .stars { display: inline-flex; gap: 1px; vertical-align: middle; }
  path { fill: var(--border-strong); }
  path.on { fill: var(--accent); }
</style>
