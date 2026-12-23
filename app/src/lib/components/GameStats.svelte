<script lang="ts">
  // Окно «Статистика» в игре: те же «Обзор» и «Онлайн», что в Центре → Управление
  import { learn } from '../learn.svelte';
  import StatsOverview from './StatsOverview.svelte';
  import StatsOnline from './StatsOnline.svelte';

  type Part = 'overview' | 'online';
  const parts = $derived(([['overview', 'Обзор'], ['online', 'Онлайн']] as [Part, string][]).filter(([p]) => learn.can(p === 'overview' ? 'stats' : 'online')));
  let part = $state<Part>('overview');
  $effect(() => { if (parts.length && !parts.some(([p]) => p === part)) part = parts[0]![0]; });
</script>

<div class="gs">
  {#if parts.length > 1}
    <div class="seg" role="tablist" aria-label="Статистика">
      {#each parts as [id, label] (id)}
        <button role="tab" class:on={part === id} aria-selected={part === id} onclick={() => (part = id)}>{label}</button>
      {/each}
    </div>
  {/if}
  <div class="body">
    {#if part === 'overview' && learn.can('stats')}<StatsOverview />{:else if part === 'online' && learn.can('online')}<StatsOnline />{/if}
  </div>
</div>

<style>
  .gs { padding: 16px 20px 20px; container-type: inline-size; }
  .seg { display: inline-flex; gap: 2px; padding: 3px; margin-bottom: 14px; border-radius: 10px; background: var(--surface-2, rgba(255,255,255,.05)); }
  .seg button { padding: 6px 16px; border: 0; border-radius: 8px; background: none; color: var(--text-2, #aaa); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
  .seg button:hover { color: var(--text, #fff); }
  .seg button.on { background: var(--accent, #ffc300); color: #111; }
  .body { container-type: inline-size; }
</style>
