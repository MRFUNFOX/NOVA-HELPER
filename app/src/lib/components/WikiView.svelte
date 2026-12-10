<script lang="ts">
  // Вики NOVA: разделы и поиск слева, статья справа. Те же статьи, что на wiki.nova-rp.com,
  // разобранные в простые блоки (никакого чужого HTML). Картинки грузятся с сайта NOVA.
  import Icon from './Icon.svelte';
  import { wiki, wikiId, type Article, type Run } from '../wiki.svelte';
  import { backend } from '../backend';
  import { used } from '../stats';

  let { id = $bindable('') }: { id?: string } = $props();

  let query = $state('');
  let open = $state<Record<string, boolean>>({});
  let zoom = $state<{ src: string; alt: string } | null>(null);
  let content: HTMLElement | undefined = $state();

  $effect(() => { wiki.start(); used('Вики'); });

  const art = $derived(wiki.article(id));
  const hits = $derived(query.trim().length > 1 ? wiki.search(query) : []);
  // Раздел открытой статьи раскрыт в списке
  $effect(() => { if (art) open[art.section] = true; });

  function go(next: string) {
    id = next;
    query = '';
    content?.scrollTo({ top: 0 });
  }
  function link(e: MouseEvent, href: string) {
    e.preventDefault();
    const inner = wikiId(href);
    if (inner && wiki.article(inner)) go(inner);
    else backend.openUrl(href);
  }
  const date = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? '' : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }); };
  const start = $derived(wiki.article('bystryi-start/put-novicka'));
</script>

{#snippet text(runs: Run[])}{#each runs as r, i (i)}{#if r.href}<a href={r.href} onclick={(e) => link(e, r.href!)}>{#if r.b}<b>{r.t}</b>{:else}{r.t}{/if}</a>{:else if r.b && r.i}<b><i>{r.t}</i></b>{:else if r.b}<b>{r.t}</b>{:else if r.i}<i>{r.t}</i>{:else}{r.t}{/if}{/each}{/snippet}

{#snippet reader(a: Article)}
  <article class="art">
    {#if a.cover}<div class="cover"><img src={a.cover} alt="" loading="lazy" /></div>{/if}
    <div class="sec">{a.sectionName}{#each a.labels as l (l)}<span class="lbl">{l}</span>{/each}</div>
    <h1>{a.title}</h1>
    {#if a.lead}<p class="lead">{a.lead}</p>{/if}
    {#if a.facts.length}
      <dl class="facts">{#each a.facts as f (f.k)}<div><dt>{f.k}</dt><dd>{f.v}</dd></div>{/each}</dl>
    {/if}
    {#if a.chips.length}
      <section class="howto"><h2>Коротко</h2><ol>{#each a.chips as c, i (i)}<li>{c}</li>{/each}</ol></section>
    {/if}
    {#each a.blocks as b, i (i)}
      {#if b.k === 'h2'}<h2>{b.text}</h2>
      {:else if b.k === 'h3'}<h3>{b.text}</h3>
      {:else if b.k === 'p'}<p>{@render text(b.runs)}</p>
      {:else if b.k === 'list'}
        {#if b.ordered}<ol>{#each b.items as it, j (j)}<li>{@render text(it)}</li>{/each}</ol>
        {:else}<ul>{#each b.items as it, j (j)}<li>{@render text(it)}</li>{/each}</ul>{/if}
      {:else if b.k === 'step'}
        <div class="step"><span class="n">{b.n}</span><div>{#if b.title}<h4>{b.title}</h4>{/if}{#if b.runs.length}<p>{@render text(b.runs)}</p>{/if}</div></div>
      {:else if b.k === 'img'}
        <figure><button class="pic" onclick={() => (zoom = { src: b.src, alt: b.alt })} aria-label="Увеличить картинку: {b.alt || 'без подписи'}"><img src={b.src} alt={b.alt} loading="lazy" /></button>{#if b.caption}<figcaption>{b.caption}</figcaption>{/if}</figure>
      {:else if b.k === 'table'}
        <div class="tbl"><table>{#if b.head.length}<thead><tr>{#each b.head as h, j (j)}<th>{h}</th>{/each}</tr></thead>{/if}<tbody>{#each b.rows as row, j (j)}<tr>{#each row as c, k (k)}<td>{c}</td>{/each}</tr>{/each}</tbody></table></div>
      {:else if b.k === 'faq'}
        <div class="faq">{#each b.items as q, j (j)}<details><summary>{q.q}</summary><p>{@render text(q.a)}</p></details>{/each}</div>
      {:else if b.k === 'facts'}
        <dl class="facts">{#each b.items as f, j (j)}<div><dt>{f.k}</dt><dd>{f.v}</dd></div>{/each}</dl>
      {:else if b.k === 'note'}
        <aside class="note"><Icon name="info" size={18} /><p>{@render text(b.runs)}</p></aside>
      {:else if b.k === 'route'}
        <ol class="route">{#each b.items as r, j (j)}<li>{r}</li>{/each}</ol>
      {/if}
    {/each}
    <footer class="src">
      <span>Статья вики NOVA{#if date(a.updated)}, обновлена {date(a.updated)}{/if}</span>
      <button class="ghost" onclick={() => backend.openUrl(a.url)}><Icon name="external" size={14} />Открыть на сайте</button>
    </footer>
  </article>
{/snippet}

<div class="wiki">
  <nav class="side" aria-label="Разделы вики">
    <label class="find">
      <Icon name="search" size={15} />
      <input type="search" bind:value={query} placeholder="Поиск по вики: «лесоруб», «payday»…" aria-label="Поиск по вики" />
    </label>
    <div class="list">
      <button class="cat top" class:on={!id && !query} onclick={() => go('')}><Icon name="book" size={16} /><span>Все разделы</span></button>
      {#each wiki.sections as s (s.id)}
        <button class="cat" aria-expanded={!!open[s.id]} onclick={() => (open[s.id] = !open[s.id])}>
          <svg class="chev" class:up={open[s.id]} width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5" /></svg>
          <span>{s.name}</span><b>{s.articles.length}</b>
        </button>
        {#if open[s.id]}
          {#each s.articles as a (a.id)}<button class="doc" class:on={a.id === id && !query} onclick={() => go(a.id)}>{a.title}</button>{/each}
        {/if}
      {/each}
    </div>
  </nav>

  <div class="content" bind:this={content}>
    {#if !wiki.db}
      <div class="state">
        {#if wiki.status === 'error'}
          <Icon name="alert" size={28} />
          <h2>Вики не скачалась</h2>
          <p>{wiki.error}</p>
          <button class="btn primary" onclick={() => wiki.start(true)}>Попробовать ещё раз</button>
        {:else}
          <div class="spin" aria-hidden="true"></div>
          <h2>Скачиваем вики NOVA…</h2>
          <p>Это нужно один раз. Дальше статьи будут открываться сразу.</p>
        {/if}
      </div>
    {:else if query.trim().length > 1}
      <p class="count">{hits.length ? `Нашлось статей: ${hits.length}` : `Ничего не нашлось по «${query.trim()}». Попробуйте другое слово.`}</p>
      <ul class="hits">
        {#each hits as h (h.a.id)}
          <li><button onclick={() => go(h.a.id)}><small>{h.a.sectionName}</small><b>{h.a.title}</b><span>{h.snippet}</span></button></li>
        {/each}
      </ul>
    {:else if art}
      {@render reader(art)}
    {:else}
      <div class="over">
        {#if start}
          <button class="first" onclick={() => go(start.id)}>
            <small>Только начали играть?</small>
            <b>{start.title}</b>
            <span>{start.excerpt || start.lead}</span>
          </button>
        {/if}
        <div class="grid">
          {#each wiki.sections as s (s.id)}
            <section class="card">
              <h3>{s.name}<small>{s.articles.length}</small></h3>
              {#each s.articles.slice(0, 5) as a (a.id)}<button onclick={() => go(a.id)}>{a.title}</button>{/each}
              {#if s.articles.length > 5}<button class="more" onclick={() => { open[s.id] = true; go(s.articles[5]!.id); }}>Ещё {s.articles.length - 5}</button>{/if}
            </section>
          {/each}
        </div>
        <p class="meta">Статьи с wiki.nova-rp.com. Программа сверяет их с сайтом раз в сутки.{#if wiki.status === 'loading'}{' '}Сейчас проверяем…{/if}</p>
      </div>
    {/if}
  </div>
</div>

{#if zoom}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="zoom" onclick={() => (zoom = null)} role="dialog" aria-label="Картинка" tabindex="-1" onkeydown={(e) => e.key === 'Escape' && (zoom = null)}>
    <img src={zoom.src} alt={zoom.alt} />
    {#if zoom.alt}<p>{zoom.alt}</p>{/if}
  </div>
{/if}

<style>
  .wiki { flex: 1; min-height: 0; display: flex; }
  .side { width: 260px; flex-shrink: 0; display: flex; flex-direction: column; border-right: 1px solid var(--border); min-height: 0; }
  .find { display: flex; align-items: center; gap: 8px; margin: 10px; height: 38px; padding: 0 10px; border-radius: var(--radius); background: var(--surface-2); border: 1px solid var(--border-strong); color: var(--text-muted); }
  .find input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; color: var(--text); font: inherit; font-size: 13px; }
  .list { flex: 1; min-height: 0; overflow-y: auto; padding: 0 8px 10px; display: flex; flex-direction: column; gap: 1px; }
  .cat, .doc { flex-shrink: 0; display: flex; align-items: center; gap: 9px; width: 100%; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--text); text-align: left; cursor: pointer; font: inherit; }
  .cat { min-height: 34px; padding: 0 10px; font-size: 13px; font-weight: 700; }
  .cat.top { margin-bottom: 4px; }
  .cat b { margin-left: auto; font-size: 11.5px; color: var(--text-muted); font-weight: 700; }
  .chev { flex-shrink: 0; color: var(--text-muted); transition: transform 0.15s; }
  .chev.up { transform: rotate(90deg); }
  .doc { min-height: 30px; padding: 6px 10px 6px 29px; font-size: 12.5px; font-weight: 600; color: var(--text-dim); line-height: 1.3; }
  .cat:hover, .doc:hover { background: var(--surface-2); }
  .on { background: var(--accent-tint); color: var(--accent-soft); }

  .content { flex: 1; min-width: 0; overflow-y: auto; padding: 0 28px 28px; }

  .art { max-width: 760px; margin: 0 auto; padding-top: 22px; color: var(--text-dim); font-size: 14px; line-height: 1.6; }
  .cover { margin: 0 0 18px; border-radius: 14px; overflow: hidden; height: 150px; background: var(--surface-2); }
  .cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .sec { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 700; color: var(--accent); }
  .lbl { padding: 2px 8px; border-radius: 6px; background: var(--surface-2); color: var(--text-dim); font-weight: 600; font-size: 11.5px; }
  .art h1 { margin: 6px 0 0; font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: 36px; line-height: 1.05; color: var(--text); }
  .lead { margin: 12px 0 0; font-size: 15.5px; line-height: 1.55; color: var(--text); }
  .art h2 { margin: 30px 0 10px; font-size: 20px; line-height: 1.25; color: var(--text); }
  .art h3 { margin: 22px 0 8px; font-size: 16px; color: var(--text); }
  .art p { margin: 0 0 10px; }
  .art b { color: var(--text); }
  .art a { color: var(--accent-soft); text-decoration: underline; text-underline-offset: 2px; }
  .art ul, .art ol { margin: 0 0 12px; padding-left: 22px; }
  .art li { margin: 3px 0; }
  .facts { display: flex; flex-wrap: wrap; gap: 8px; margin: 18px 0 6px; }
  .facts div { padding: 9px 14px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--border); }
  .facts dt { font-size: 11.5px; color: var(--text-muted); }
  .facts dd { margin: 2px 0 0; font-weight: 800; color: var(--text); font-size: 14px; }
  .howto h2 { margin-top: 22px; }
  .howto ol { counter-reset: s; list-style: none; padding: 0; }
  .howto li { counter-increment: s; position: relative; padding: 6px 0 6px 38px; }
  .howto li::before { content: counter(s); position: absolute; left: 0; top: 5px; width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; background: var(--accent-tint); color: var(--accent-soft); font-weight: 800; font-size: 12.5px; }
  .step { display: flex; gap: 14px; margin: 16px 0 8px; }
  .step .n { flex-shrink: 0; width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; background: var(--accent); color: #141414; font-weight: 900; font-size: 14px; }
  .step h4 { margin: 3px 0 4px; font-size: 15px; color: var(--text); }
  .step p { margin: 0; }
  figure { margin: 12px 0 16px; }
  .pic { display: block; width: 100%; padding: 0; border: 1px solid var(--border); border-radius: 12px; overflow: hidden; background: var(--surface-2); cursor: zoom-in; }
  .pic img { display: block; width: 100%; height: auto; max-height: 400px; object-fit: contain; }
  figcaption { margin-top: 6px; font-size: 12.5px; color: var(--text-muted); }
  .tbl { overflow-x: auto; margin: 10px 0 16px; border: 1px solid var(--border); border-radius: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { text-align: left; padding: 9px 12px; background: var(--surface-2); color: var(--text); font-weight: 700; }
  td { padding: 8px 12px; border-top: 1px solid var(--border); }
  .faq details { border: 1px solid var(--border); border-radius: 12px; margin: 8px 0; background: var(--surface); }
  .faq summary { padding: 12px 14px; cursor: pointer; font-weight: 700; color: var(--text); }
  .faq details p { padding: 0 14px 12px; margin: 0; }
  .note { display: flex; gap: 12px; margin: 14px 0; padding: 12px 14px; border-radius: 12px; background: var(--accent-tint); color: var(--text); }
  .note :global(svg) { flex-shrink: 0; color: var(--accent); margin-top: 2px; }
  .note p { margin: 0; }
  .route { list-style: none; padding: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .route li { margin: 0; padding: 6px 12px; border-radius: 999px; background: var(--surface-2); font-weight: 600; color: var(--text); font-size: 13px; }
  .route li + li::before { content: '→'; margin: 0 8px 0 -2px; color: var(--text-muted); }
  .src { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 32px; padding-top: 14px; border-top: 1px solid var(--border); font-size: 12.5px; color: var(--text-muted); }
  .ghost { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--border-strong); background: var(--surface-2); color: var(--text); font: inherit; font-weight: 700; font-size: 12.5px; cursor: pointer; }

  .count { margin: 18px 0 10px; color: var(--text-muted); font-size: 13px; }
  .hits { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; max-width: 760px; }
  .hits button { display: flex; flex-direction: column; gap: 2px; width: 100%; padding: 11px 14px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); color: var(--text); text-align: left; cursor: pointer; font: inherit; }
  .hits button:hover { border-color: var(--border-strong); background: var(--surface-2); }
  .hits small { font-size: 11.5px; color: var(--accent); font-weight: 700; }
  .hits b { font-size: 14px; }
  .hits span { font-size: 12.5px; color: var(--text-dim); line-height: 1.45; }

  .over { padding-top: 20px; }
  .first { display: flex; flex-direction: column; gap: 4px; width: 100%; margin-bottom: 18px; padding: 18px 20px; border-radius: 14px; border: 1px solid rgba(255, 195, 0, 0.35); background: linear-gradient(90deg, rgba(255, 195, 0, 0.12), rgba(255, 195, 0, 0.02)); color: var(--text); text-align: left; cursor: pointer; font: inherit; }
  .first small { font-size: 12px; font-weight: 700; color: var(--accent); }
  .first b { font-size: 19px; }
  .first span { font-size: 13px; color: var(--text-dim); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }
  .card { padding: 14px 10px 10px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); display: flex; flex-direction: column; }
  .card h3 { display: flex; align-items: baseline; justify-content: space-between; margin: 0 6px 6px; font-size: 14.5px; color: var(--text); }
  .card h3 small { font-size: 12px; color: var(--text-muted); font-weight: 700; }
  .card button { padding: 6px; border: 0; border-radius: 8px; background: none; color: var(--text-dim); text-align: left; font: inherit; font-size: 13px; cursor: pointer; }
  .card button:hover { background: var(--surface-2); color: var(--text); }
  .card .more { color: var(--accent-soft); font-weight: 700; }
  .meta { margin: 18px 0 0; font-size: 12.5px; color: var(--text-muted); }

  .state { max-width: 420px; margin: 80px auto; text-align: center; color: var(--text-dim); display: flex; flex-direction: column; align-items: center; gap: 6px; }
  .state h2 { margin: 8px 0 0; font-size: 18px; color: var(--text); }
  .state p { margin: 0 0 12px; font-size: 13px; line-height: 1.5; }
  .spin { width: 28px; height: 28px; border-radius: 50%; border: 3px solid var(--surface-3); border-top-color: var(--accent); animation: r 0.9s linear infinite; }
  @keyframes r { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spin { animation-duration: 3s; } .chev { transition: none; } }

  .zoom { position: fixed; inset: 0; z-index: 100; background: rgba(0, 0, 0, 0.86); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 30px; cursor: zoom-out; }
  .zoom img { max-width: 100%; max-height: calc(100% - 40px); border-radius: 10px; }
  .zoom p { margin: 0; color: #ddd; font-size: 13px; }
</style>
