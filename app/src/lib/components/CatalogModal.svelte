<script lang="ts">
  import { untrack } from 'svelte';
  // Каталог NOVA для учёта: все вещи вики с картинками — вкладки, поиск, выбор цвета (17.12.2026)
  import { catalog, lost, missing } from '../catalog.svelte';
  import { GROUPS, find, things, type Group, type Thing } from '../catalogPick';

  let { onpick, onclose, query = '' }: { onpick: (t: Thing, color?: string) => void; onclose: () => void; query?: string } = $props();

  void catalog.load();
  let group = $state<Group | 'all'>('all');
  let q = $state(untrack(() => query));
  let limit = $state(48);
  let sel = $state<Thing | null>(null);
  let color = $state(0);
  const list = $derived(catalog.data ? things(catalog.data) : []);
  const shown = $derived(find(list, q, group, limit));
  const counts = $derived(catalog.data ? `${catalog.data.items.length.toLocaleString('ru-RU')} вещей · ${catalog.data.vehicles.length.toLocaleString('ru-RU')} машин` : '');
  $effect(() => { void q; void group; limit = 48; });

  function choose(t: Thing) {
    if (sel?.r === t.r && !t.colors) return pick();
    sel = t;
    color = 0;
  }
  function pick() {
    if (!sel) return;
    onpick(sel, sel.colors?.[color]);
  }
  const ok = (u: string | undefined) => !!u && !missing[u];
  // Окно каталога выносим в корень страницы: в игре окно калькулятора обрезает всё, что шире него
  function portal(node: HTMLElement) { document.body.appendChild(node); return { destroy: () => node.remove() }; }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onclose(); } }} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="back" use:portal onclick={onclose}>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="box" role="dialog" aria-label="Каталог NOVA" tabindex="-1" onclick={(e) => e.stopPropagation()}>
    <div class="head"><b>Каталог NOVA</b><span class="chip">{counts}</span><span class="grow"></span>
      <button class="x" aria-label="Закрыть" onclick={onclose}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button></div>
    <div class="tabs">{#each GROUPS as g (g.id)}<button class="chip" class:on={group === g.id} onclick={() => (group = g.id)}>{g.label}</button>{/each}</div>
    <!-- svelte-ignore a11y_autofocus -->
    <input class="search" type="text" placeholder="Поиск по каталогу: «алмаз», «zonda», «куртка»" bind:value={q} autofocus aria-label="Поиск по каталогу" />
    {#if !catalog.data}
      <p class="empty">Каталог ещё загружается — он приходит вместе с вики. Откройте раздел «Вики» один раз с интернетом.</p>
    {:else if !shown.length}
      <p class="empty">Ничего не нашлось. Закройте каталог и впишите название как есть.</p>
    {:else}
      <div class="grid">
        {#each shown as t (t.r)}
          <button class="card" class:sel={sel?.r === t.r} onclick={() => choose(t)} ondblclick={() => { sel = t; pick(); }}>
            {#if ok(t.img)}<img src={t.img} alt="" loading="lazy" onerror={() => lost(t.img)} />{:else}<span class="noimg"></span>{/if}
            <b>{t.n}</b><small>{t.sub}{t.colors ? ` · ${t.colors.length} цв.` : ''}</small>
          </button>
        {/each}
      </div>
      {#if shown.length >= limit}<button class="more" onclick={() => (limit += 48)}>Показать ещё</button>{/if}
    {/if}
    {#if sel}
      <div class="foot">
        {#if sel.colors}
          <div class="colors" role="radiogroup" aria-label="Цвет">
            {#each sel.colors as c, i (c)}
              <button class="cl" class:on={color === i} role="radio" aria-checked={color === i} aria-label="Цвет {i + 1}" onclick={() => (color = i)}>{#if ok(c)}<img src={c} alt="" onerror={() => lost(c)} />{/if}</button>
            {/each}
          </div>
        {/if}
        <span class="grow sn">{sel.n}{sel.colors ? ` · цвет ${color + 1} из ${sel.colors.length}` : ''}</span>
        <button class="go" onclick={pick}>Выбрать</button>
      </div>
    {/if}
  </div>
</div>

<style>
  .back { position: fixed; inset: 0; z-index: 60; background: rgba(0, 0, 0, 0.6); display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); place-items: center; padding: 20px; box-sizing: border-box; }
  /* Высота окна ограничена экраном: список прокручивается внутри, а не вылезает за край (так было в игре) */
  .box { width: min(860px, 100%); max-height: min(760px, 100%); min-height: 0; box-sizing: border-box; display: flex; flex-direction: column; gap: 12px; background: #161618; border-radius: 22px; padding: 18px 20px; box-shadow: 0 24px 70px rgba(0, 0, 0, 0.7), 0 0 0 1px #2a2a2e; }
  .head { display: flex; align-items: center; gap: 10px; } .head b { font-size: 17px; }
  .grow { flex: 1; min-width: 0; }
  .chip { display: inline-flex; align-items: center; border: 0; border-radius: 999px; background: #1f1f22; padding: 6px 11px; color: rgba(255, 255, 255, 0.75); font-size: 12.5px; font-weight: 600; white-space: nowrap; cursor: pointer; }
  .chip.on { background: var(--accent); color: #1a1400; }
  .x { width: 34px; height: 34px; border: 0; border-radius: 50%; background: #232327; color: var(--text-dim); display: grid; place-items: center; cursor: pointer; }
  .tabs { display: flex; gap: 6px; flex-wrap: wrap; }
  /* Сжимается только список предметов — шапка, вкладки, поиск и низ всегда полной высоты */
  .head, .tabs, .search, .more, .foot { flex-shrink: 0; }
  .search { height: 44px; border-radius: 999px; border: 1px solid var(--border-strong); background: #111214; color: var(--text); padding: 0 18px; font: inherit; font-size: 14px; }
  .search:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; overflow: auto; min-height: 0; flex: 1; padding: 2px; }
  .card { background: #111214; border: 0; border-radius: 16px; padding: 10px; color: var(--text); text-align: center; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 4px; font: inherit; }
  .card:hover { background: #1b1b1e; } .card.sel { outline: 2px solid var(--accent); }
  .card img, .noimg { width: 100%; height: 84px; object-fit: contain; }
  .card b { font-size: 12.5px; line-height: 1.25; } .card small { color: var(--text-muted); font-size: 11px; line-height: 1.25; }
  .more { align-self: center; border: 0; border-radius: 999px; background: #232327; color: var(--text); padding: 9px 16px; font: inherit; font-weight: 700; cursor: pointer; }
  .empty { color: var(--text-muted); text-align: center; padding: 30px 0; }
  .foot { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; border-top: 1px solid #26262a; padding-top: 12px; }
  .colors { display: flex; gap: 6px; flex-wrap: wrap; max-width: 100%; }
  .cl { width: 42px; height: 42px; border-radius: 50%; border: 0; background: #202024; padding: 3px; cursor: pointer; }
  .cl img { width: 100%; height: 100%; object-fit: contain; } .cl.on { outline: 2px solid var(--accent); }
  .sn { font-weight: 700; font-size: 14px; }
  .go { border: 0; border-radius: 999px; background: var(--accent); color: #1a1400; padding: 10px 18px; font: inherit; font-weight: 800; cursor: pointer; }
</style>
