<script lang="ts">
  // Переключатель сервера в один клик: «Законы» в Центре и в меню в игре, Настройки.
  // Самый первый выбор — большой экран ServerPick.
  import { app } from '../state.svelte';
  import { SERVERS } from '../servers';

  let { small = false }: { small?: boolean } = $props();
</script>

<div class="sw" class:small role="radiogroup" aria-label="Сервер">
  {#each SERVERS as s (s.id)}
    <button role="radio" aria-checked={app.server === s.id} class:on={app.server === s.id} style:--c={s.color} title="Законы {s.name}" onclick={() => app.setServer(s.id)}>
      <img src={s.logo} alt="" draggable="false" /><span>{s.name}</span>
    </button>
  {/each}
</div>

<style>
  .sw { display: inline-flex; gap: 4px; padding: 4px; border-radius: 12px; background: rgba(255, 255, 255, 0.05); }
  button { display: inline-flex; align-items: center; justify-content: center; gap: 9px; height: 36px; padding: 0 14px 0 10px; border: 0; border-radius: 9px; background: transparent; color: var(--text-dim); font: inherit; font-size: 13.5px; font-weight: 700; white-space: nowrap; cursor: pointer; transition: background 0.15s, color 0.15s; }
  img { height: 20px; width: 20px; object-fit: contain; opacity: 0.55; filter: saturate(0.5); transition: opacity 0.15s, filter 0.15s; }
  button:hover { color: var(--text); background: rgba(255, 255, 255, 0.05); }
  button:hover img, .on img { opacity: 1; filter: none; }
  .on, .on:hover { color: #fff; background: color-mix(in srgb, var(--c) 17%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 55%, transparent); }
  button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  /* Узкая колонка в меню в игре: три поровну */
  .small { display: flex; border-radius: 10px; padding: 3px; gap: 3px; }
  .small button { flex: 1 1 auto; min-width: 0; height: 30px; padding: 0 4px; gap: 5px; font-size: 11.5px; border-radius: 7px; }
  .small img { width: 14px; height: 14px; }
</style>
