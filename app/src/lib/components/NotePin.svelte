<script lang="ts">
  /**
   * Заметка из Блокнота в окне поверх игры. Только для чтения: мышь проходит в игру, как у всех окон.
   * Текст берётся из общего хранилища и обновляется сам, если заметку поменяли в программе.
   */
  import Icon from './Icon.svelte';
  import { colorHex, notebook, pieces } from '../notes.svelte';

  let { id }: { id: string } = $props();
  notebook.start();
  const n = $derived(notebook.notes.find((x) => x.id === id));
  const items = $derived(n ? n.items.filter((i) => i.text.trim()) : []);
</script>

{#if n}
  <div class="np" style:--nc={colorHex(n.color)} class:tinted={n.color !== 'none'}>
    {#if n.title}<div class="np-t">{n.title}</div>{/if}
    {#if n.kind === 'text'}
      {#each n.text.split('\n') as line, li (li)}
        <p class="ln">{#each pieces(line) as pc, pi (pi)}{#if pc.t === 'plate'}<span class="plate"><small>SAN ANDREAS</small>{pc.v}</span>{:else if pc.t === 'money'}<b class="money">{pc.v}</b>{:else if pc.t === 'nick'}<span class="nick">{pc.v}</span>{:else if pc.t === 'phone'}<span class="phone"><Icon name="phone" size={11} />{pc.v}</span>{:else}{pc.v}{/if}{/each}</p>
      {/each}
    {:else}
      <ul>
        {#each items as i (i.id)}<li class:done={i.done}><span class="tick">{#if i.done}<Icon name="check" size={10} />{/if}</span>{i.text}</li>{/each}
      </ul>
    {/if}
  </div>
{:else}
  <p class="gone">Заметка удалена</p>
{/if}

<style>
  .np { --nc: #3a3c42; position: relative; display: grid; gap: 4px; font-size: var(--font, 14px); line-height: 1.5; color: #eceef2; }
  .np.tinted::before { content: ''; position: absolute; left: -12px; top: -10px; bottom: -10px; width: 3px; border-radius: 2px; background: var(--nc); }
  .np-t { font-weight: 800; font-size: 1.05em; margin-bottom: 2px; }
  .ln { margin: 0; min-height: 1.2em; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  li { display: flex; align-items: center; gap: 8px; }
  li.done { color: rgba(236, 238, 242, .45); text-decoration: line-through; }
  .tick { width: 14px; height: 14px; flex: none; border-radius: 4px; border: 1.5px solid rgba(236, 238, 242, .5); display: grid; place-items: center; color: #121212; }
  li.done .tick { background: var(--nc); border-color: transparent; }
  .plate { display: inline-flex; flex-direction: column; align-items: center; vertical-align: middle; margin: -1px 2px; padding: 1px 6px 2px; border-radius: 4px; background: #f4f3ee; color: #1d3a8a; font-weight: 800; font-size: .88em; letter-spacing: .06em; line-height: 1.05; }
  .plate small { font-family: 'NovaWord', sans-serif; font-style: italic; font-size: 5px; letter-spacing: .12em; color: #c0392b; font-weight: 900; }
  .money { color: #6fdc9a; font-weight: 800; }
  .nick { padding: 0 6px; border-radius: 5px; background: rgba(255, 255, 255, .1); font-weight: 700; }
  .phone { display: inline-flex; align-items: center; gap: 3px; padding: 0 6px; border-radius: 5px; background: rgba(122, 162, 255, .16); color: #8fb0ff; font-weight: 700; }
  .gone { margin: 0; color: rgba(236, 238, 242, .5); font-size: 13px; }
</style>
