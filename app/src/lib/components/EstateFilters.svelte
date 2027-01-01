<script lang="ts">
  // Фильтры домов и квартир на «Карте штата» — те же, что в каталоге «Недвижимость»
  import { filters as f, houses, statusOf } from '../houses.svelte';
  const time = $derived(houses.updated ? new Date(houses.updated).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '');
  const NAMES = { free: 'Свободные', taken: 'Занятые', family: 'Семейные', auction: 'Аукцион', sale: 'Продаются' } as const;
  const count = $derived.by(() => { const c = { free: 0, taken: 0, family: 0, auction: 0, sale: 0 }; for (const h of houses.list) c[statusOf(h)]++; return c; });
</script>

<div class="ef">
  {#if !houses.list.length}<p>{#if houses.status === 'error'}Дома не загрузились<button onclick={() => houses.start(true)}>Загрузить снова</button>{:else}Загружаем дома…{/if}</p>{:else}
  <div class="st" role="group" aria-label="Статус">{#each Object.entries(NAMES) as [k, t] (k)}{@const s = k as keyof typeof NAMES}<button class={s} class:on={f.status === s} aria-pressed={f.status === s} onclick={() => (f.status = f.status === s ? 'all' : s)}><i></i>{t}<em>{count[s].toLocaleString('ru-RU')}</em></button>{/each}</div>
  <select aria-label="Тип" class:set={f.kind !== 'all'} bind:value={f.kind}><option value="all">Любой тип</option><option value="house">Дома</option><option value="flat">Квартиры</option></select>
  <select aria-label="Класс" class:set={f.cls > 0} bind:value={f.cls}><option value={0}>Любой класс</option>{#each [1, 2, 3, 4] as n (n)}<option value={n}>Класс {n}</option>{/each}</select>
  <label class="gd"><input type="checkbox" bind:checked={f.garden} />С участком</label>
  {#if time}<small>Обновлено {time}</small>{/if}
  {/if}
</div>

<style>
  .ef { container: ef / inline-size; flex: none; display: flex; align-items: center; gap: 6px; width: 100%; font-variant-numeric: tabular-nums; }
  .st { display: flex; gap: 6px; } button, select, .gd { flex: none; height: 34px; display: flex; align-items: center; box-sizing: border-box; border-radius: 99px; border: 1px solid var(--border); background: var(--w-card); color: rgba(255, 255, 255, 0.85); font: inherit; font-size: 12.5px; font-weight: 500; white-space: nowrap; cursor: pointer; }
  button { gap: 7px; padding: 0 11px 0 10px; } button em { font-style: normal; color: rgba(255, 255, 255, 0.55); } button i { width: 8px; height: 8px; border-radius: 50%; background: var(--c); } button:hover, select:hover { color: #fff; }
  button.on { background: color-mix(in srgb, var(--c) 20%, #141415); border-color: var(--c); color: #fff; } button.on em { color: #fff; }
  p { display: flex; align-items: center; gap: 12px; margin: 0; height: 34px; font-size: 13px; color: rgba(255, 255, 255, 0.75); } small { margin-left: auto; padding-right: 4px; font-size: 12.5px; color: var(--w-mf); }
  .free { --c: #ffffff; } .taken { --c: #ff2b3d; } .family { --c: #a24dff; } .auction { --c: #ffc300; } .sale { --c: #0fe36b; }
  select { padding: 0 27px 0 12px; appearance: none; background: var(--w-card) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' fill='none' stroke='%2388878e' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m2 3.5 3 3 3-3'/%3E%3C/svg%3E") no-repeat right 11px center; } select option { background: #1c1c1f; color: #f2f1ee; } select.set { border-color: rgba(255, 195, 0, 0.55); color: #fff; }
  .gd { gap: 8px; padding: 0 13px 0 11px; } .gd input { width: 15px; height: 15px; margin: 0; accent-color: #ffc300; }
  /* В игре окно уже: без чисел и участка всё помещается в одну строку */
  @container ef (max-width: 940px) { button em, .gd, small { display: none; } button { padding: 0 11px; } }
  button:focus-visible, select:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
</style>
