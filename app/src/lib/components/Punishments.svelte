<script lang="ts">
  // Наказание за пункт: подпись с молотком и цветные плашки (красный — навсегда/ЧС, оранжевый — бан, жёлтый — остальное)
  import type { Punishment } from '@shared/types';
  import Icon from './Icon.svelte';
  import Stars from './Stars.svelte';
  import { variants } from '../punish';
  import { realTime } from '../lawmarks';
  import { app } from '../state.svelte';

  /** `stars` — звёзды статьи УК (0 — без звёзд); не задано — не показываем. `law` — срок и в реальном времени */
  /** `bare` — только плашки под текстом пункта, без подписи и рамки (страница правил и законов) */
  let { items, compact = false, stars, law = false, bare = false }: { items: Punishment[]; compact?: boolean; stars?: number; law?: boolean; bare?: boolean } = $props();
  const chips = $derived(items.flatMap((p) => variants(p)).map((c) => ({ ...c, real: law && app.server === 'horizon' ? realTime(c.text) : null })));
</script>

<div class="pun" class:compact class:bare>
  {#if !bare}<span class="lbl"><Icon name="gavel" size={compact ? 14 : 15} />Наказание</span>{/if}
  <span class="chips">
    {#each chips as c, i (i)}<span class="pair"><span class="chip {c.level} selectable">{c.text}</span>{#if c.real}<span class="real selectable">({c.real})</span>{/if}</span>{/each}
  </span>
  {#if stars !== undefined}
    <span class="want">{#if stars}Звёзды <Stars n={stars} size={compact ? 13 : 15} />{:else}Без звёзд{/if}</span>
  {/if}
</div>

<style>
  .pun {
    display: flex;
    align-items: flex-start;
    gap: 6px 12px;
    flex-wrap: wrap;
    margin-top: 12px;
    padding: 10px 12px;
    border-radius: var(--radius);
    background: var(--bg);
    border: 1px solid var(--border);
  }
  .pun.bare { margin-top: 8px; padding: 0; background: none; border: 0; gap: 6px 10px; }
  .bare .chips { flex: 0 1 auto; }
  .bare .chip { font-size: 12.5px; min-height: 24px; padding: 2px 9px; border-radius: 8px; }
  .bare .want { margin-left: 0; height: 24px; }
  .pun.compact { margin-top: 0; padding: 0; background: none; border: 0; gap: 6px 10px; }
  .lbl {
    display: inline-flex; align-items: center; gap: 6px;
    height: 26px;
    font-size: var(--fs-xs); font-weight: 700; color: var(--text-muted);
    flex-shrink: 0;
  }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; flex: 1; }
  .chip {
    display: inline-flex; align-items: center;
    min-height: 26px;
    padding: 3px 10px;
    border-radius: var(--radius-sm);
    font-size: var(--fs-sm); font-weight: 700; line-height: 1.35;
    background: var(--accent-tint); color: var(--accent);
    border: 1px solid var(--accent-line);
  }
  .pair { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
  .real { display: inline-flex; align-items: center; min-height: 26px; font-size: var(--fs-sm); font-weight: 600; color: var(--text-muted); }
  .compact .real { font-size: var(--fs-xs); min-height: 24px; }
  .want { display: inline-flex; align-items: center; gap: 6px; height: 26px; margin-left: auto; font-size: var(--fs-xs); font-weight: 700; color: var(--text-muted); flex-shrink: 0; }
  .compact .chip { font-size: var(--fs-xs); min-height: 24px; padding: 2px 8px; }
  .chip.ban { background: var(--orange-tint); color: var(--orange); border-color: color-mix(in srgb, var(--orange-line) 38%, transparent); }
  .chip.severe { background: var(--danger-tint); color: var(--danger); border-color: color-mix(in srgb, var(--danger-line) 40%, transparent); }
</style>
