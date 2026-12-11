<script lang="ts">
  // Изменения проекта (страница «Изменения» вики): обновления по датам, в каждом — что добавили, исправили, изменили
  import { catalog } from '../../catalog.svelte';

  const TYPE: Record<string, { t: string; c: string }> = {
    added: { t: 'Добавлено', c: '#b5e61d' }, fixed: { t: 'Исправлено', c: '#3b82f6' }, changed: { t: 'Изменено', c: '#ffc300' },
  };
  let only = $state('');
  const list = $derived(catalog.data?.changelog ?? []);
  const date = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? iso : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }); };
</script>

<div class="head">
  <h1>Изменения</h1>
  <div class="seg" role="tablist">
    <button role="tab" aria-selected={!only} class:on={!only} onclick={() => (only = '')}>Все</button>
    {#each Object.entries(TYPE) as [k, x] (k)}<button role="tab" aria-selected={only === k} class:on={only === k} onclick={() => (only = k)}>{x.t}</button>{/each}
  </div>
</div>
{#each list as r (r.slug)}
  {@const rows = r.entries.filter((e) => !only || e.t === only)}
  {#if rows.length}
    <section class="rel">
      <h2>{date(r.at)}<small>{r.entries.length} изменений</small></h2>
      {#if r.summary}<p class="sum">{r.summary}</p>{/if}
      <ul>
        {#each rows as e, i (i)}
          <li><span class="t" style:color={TYPE[e.t]?.c} style:background={`color-mix(in srgb, ${TYPE[e.t]?.c ?? '#888'} 14%, transparent)`}>{TYPE[e.t]?.t ?? e.t}</span><span>{e.s}</span></li>
        {/each}
      </ul>
    </section>
  {/if}
{/each}
<p class="foot">Последние {list.length} обновлений со страницы «Изменения» вики NOVA.</p>

<style>
  .head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 10px; margin: 4px 4px 0; }
  h1 { margin: 0; font-size: 28px; font-weight: 700; }
  .seg { display: flex; gap: 2px; padding: 4px; border-radius: 999px; background: #1b1b1b; }
  .seg button { border: 0; border-radius: 999px; padding: 8px 14px; background: none; color: #dedede; font-size: 12.5px; font-weight: 600; }
  .seg button.on { background: var(--w-y); color: #1b1b1b; }
  .rel { flex-shrink: 0; padding: 20px 22px; border-radius: 24px; background: var(--w-card); }
  h2 { display: flex; align-items: baseline; gap: 10px; margin: 0 0 12px; font-size: 19px; font-weight: 700; }
  h2 small { color: var(--w-mf); font-size: 12px; font-weight: 500; }
  .sum { margin: -4px 0 12px; color: var(--w-mf); }
  ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; }
  li { display: flex; align-items: flex-start; gap: 10px; line-height: 1.5; color: rgba(255, 255, 255, 0.86); font-size: 13.5px; }
  .t { flex-shrink: 0; width: 92px; text-align: center; border-radius: 6px; padding: 2px 0; font-size: 11px; font-weight: 700; margin-top: 1px; }
  .foot { margin: 2px 4px 0; color: var(--w-mf); font-size: 12px; }
</style>
