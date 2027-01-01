<script lang="ts">
  // Вики NOVA — оформление как на wiki.nova-rp.com (решение владельца 10.12.2026: «сделать так же, как на Nova Wiki»):
  // шрифты Geologica и Montserrat, карточки #141414 со скруглением, жёлтый #FFC300, шапка статьи с обложкой,
  // факты, «Как работать», шаги со шкалой, таблицы, вопросы-ответы. Статьи разобраны в простые блоки — чужого HTML нет.
  import '../../assets/fonts/wiki-fonts.css';
  import { wiki, wikiId, type Article, type Block, type Run } from '../wiki.svelte';
  import { backend } from '../backend';
  import { used } from '../stats';
  import { catalog, searchCatalog } from '../catalog.svelte';
  import WikiCatalog from './wiki/WikiCatalog.svelte';
  import WikiEntry from './wiki/WikiEntry.svelte';
  import WikiChanges from './wiki/WikiChanges.svelte';

  import housesArt from '../../assets/houses.webp';
  import zonesArt from '../../assets/zones.webp';
  import { isNew } from '../newmark.svelte';
  import HousesView from './HousesView.svelte';
  import MapView from './MapView.svelte';

  let { id = $bindable('') }: { id?: string } = $props();

  let query = $state('');
  let section = $state('');
  let zoom = $state<{ src: string; alt: string } | null>(null);
  let scroller: HTMLElement | undefined = $state();

  $effect(() => { wiki.start(); used('Вики'); });

  // Адрес внутри вики, как на сайте: «jobs/lesorub» — статья, «items», «items/10», «vehicles/1»,
  // «catalog/armor», «catalog/armor/1270», «changelog» — справочник
  const parts = $derived(id.split('/'));
  const ref = $derived(['items', 'vehicles', 'catalog', 'changelog', 'houses', 'zones'].includes(parts[0] ?? '') ? parts : null);
  /** Список справочника: items | vehicles | вид каталога; пусто — не список */
  const listKind = $derived(!ref ? '' : ref[0] === 'catalog' ? (ref.length === 2 ? ref[1]! : '') : ref[0] !== 'changelog' && ref[0] !== 'houses' && ref[0] !== 'zones' && ref.length === 1 ? ref[0]! : '');
  const entry = $derived(!!ref && ((ref[0] === 'catalog' && ref.length === 3) || ((ref[0] === 'items' || ref[0] === 'vehicles') && ref.length === 2)));
  const refTitle = (k: string) => (k === 'items' ? 'Предметы' : k === 'vehicles' ? 'Транспорт' : k === 'houses' ? 'Недвижимость' : k === 'zones' ? 'Карта штата' : k === 'changelog' ? 'Изменения' : catalog.data?.catalogs[k]?.name ?? 'Справочник');
  const refName = $derived.by(() => {
    if (!ref || !entry) return '';
    if (ref[0] === 'items') return catalog.item(Number(ref[1]))?.n ?? '';
    if (ref[0] === 'vehicles') return catalog.vehicle(Number(ref[1]))?.n ?? '';
    return String(catalog.entry(ref[1]!, ref[2]!)?.name ?? '');
  });
  const art = $derived(ref ? undefined : wiki.article(id));
  const hits = $derived(query.trim().length > 1 ? wiki.search(query) : []);
  const refHits = $derived(query.trim().length > 1 ? searchCatalog(query) : []);
  /** Ссылка с главной вики на справочник сайта → своя страница, если такая есть */
  const internal = (url: string) => { const p = new URL(url).pathname.replace(/^\/|\/$/g, ''); return ['items', 'vehicles', 'changelog'].includes(p) || /^catalog\/[a-z]+$/.test(p) ? p : ''; };
  const openLink = (url: string) => { const r = internal(url); if (r && catalog.data) go(r); else backend.openUrl(url); };
  const searching = $derived(query.trim().length > 1);
  const sec = $derived(wiki.sections.find((s) => s.id === (art?.section ?? section)));
  const siblings = $derived(art ? wiki.sections.find((s) => s.id === art.section)?.articles ?? [] : []);
  const at = $derived(siblings.findIndex((a) => a.id === id));
  const next = $derived(at >= 0 ? siblings[at + 1] : undefined);
  const prev = $derived(at > 0 ? siblings[at - 1] : undefined);
  const total = $derived(wiki.db?.articles.length ?? 0);
  const home = $derived(wiki.db?.home);
  /** Открыт раздел (список его статей), а не статья */
  const inSection = $derived(!id && !!section && !!wiki.sections.find((s) => s.id === section));
  const atHome = $derived(!id && !inSection);
  const lastRelease = $derived(catalog.data?.changelog[0]);
  // Карта мира и сервера открываются только на сайте — плитки убраны (решение владельца 11.12.2026)
  const resources = $derived((home?.resources ?? []).filter((r) => !/\/(map|online)\/?$/.test(r.url)));
  const TILE_BG = 'https://wiki.nova-rp.com/img/wiki/resources/bg.png';

  // Шаг и картинки сразу после него — один пункт шкалы, как на сайте
  type Img = Extract<Block, { k: 'img' }>;
  type Item = Block | { k: 'stepg'; n: string; title: string; runs: Run[]; imgs: Img[] };
  const items = $derived.by<Item[]>(() => {
    const out: Item[] = [];
    for (const b of art?.blocks ?? []) {
      const last = out[out.length - 1];
      if (b.k === 'step') out.push({ k: 'stepg', n: b.n, title: b.title, runs: b.runs, imgs: [] });
      else if (b.k === 'img' && last?.k === 'stepg') last.imgs.push(b);
      else out.push(b);
    }
    return out;
  });

  /** Между картой и каталогом домов «Назад» возвращает туда, откуда перешли, — к тому же дому */
  let from = '';
  function go(to: string) {
    const [a, n] = to.split('/'), b = id.split('/')[0];
    from = n && a !== b && (a === 'houses' || a === 'zones') && (b === 'houses' || b === 'zones') ? `${b}/${n}` : '';
    id = to;
    query = '';
    scroller?.scrollTo({ top: 0 });
  }
  function open(s = '') {
    id = '';
    query = '';
    section = s;
    scroller?.scrollTo({ top: 0 });
  }
  /** «Назад»: из статьи — в её раздел, из раздела — на главную */
  function back() {
    if (searching) query = '';
    else if (from) { const t = from; go(t); from = ''; }
    else if (ref && entry) go(ref[0] === 'catalog' ? `catalog/${ref[1]}` : ref[0]!);
    else if (art) open(art.section);
    else open();
  }
  function link(e: MouseEvent, href: string) {
    e.preventDefault();
    const inner = wikiId(href);
    if (inner && wiki.article(inner)) go(inner);
    else backend.openUrl(href);
  }
  const plural = (n: number, one: string, few: string, many: string) => {
    const a = n % 10, b = n % 100;
    return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
  };
</script>

{#snippet text(runs: Run[])}{#each runs as r, i (i)}{#if r.href}<a href={r.href} onclick={(e) => link(e, r.href!)}>{r.t}</a>{:else if r.b && r.i}<b><i>{r.t}</i></b>{:else if r.b}<b>{r.t}</b>{:else if r.i}<i>{r.t}</i>{:else}{r.t}{/if}{/each}{/snippet}

{#snippet pic(src: string, alt: string, caption?: string)}
  <figure>
    <button class="pic" onclick={() => (zoom = { src, alt })} aria-label="Увеличить картинку{alt ? `: ${alt}` : ''}"><img {src} {alt} loading="lazy" decoding="async" /></button>
    {#if caption}<figcaption>{caption}</figcaption>{/if}
  </figure>
{/snippet}

<!-- Картинки внутри пункта списка (кнопки меню и т. п.): не шире, чем на сайте -->
{#snippet lpics(ps: { src: string; alt: string; w?: number }[] | undefined)}
  {#if ps?.length}
    <span class="lpics">
      {#each ps as p, k (k)}
        <button class="pic" style:max-width={p.w ? `min(${p.w}px, 100%)` : undefined} onclick={() => (zoom = { src: p.src, alt: p.alt })} aria-label="Увеличить картинку{p.alt ? `: ${p.alt}` : ''}"><img src={p.src} alt={p.alt} loading="lazy" decoding="async" /></button>
      {/each}
    </span>
  {/if}
{/snippet}

{#snippet body(list: Item[])}
  {#each list as b, i (i)}
    {#if b.k === 'h2'}<h2>{b.text}</h2>
    {:else if b.k === 'h3'}<h3>{b.text}</h3>
    {:else if b.k === 'p'}<p>{@render text(b.runs)}</p>
    {:else if b.k === 'list'}
      {#if b.ordered}<ol class="ol">{#each b.items as it, j (j)}<li>{@render text(it)}{@render lpics(b.pics?.[j])}</li>{/each}</ol>
      {:else}<ul class="ul">{#each b.items as it, j (j)}<li>{@render text(it)}{@render lpics(b.pics?.[j])}</li>{/each}</ul>{/if}
    {:else if b.k === 'stepg'}
      <div class="step">
        <span class="num">{b.n}</span>
        <div class="sb">
          {#if b.title}<h3>{b.title}</h3>{/if}
          {#if b.runs.length}<p>{@render text(b.runs)}</p>{/if}
          {#each b.imgs as im, j (j)}{@render pic(im.src, im.alt, im.caption)}{/each}
        </div>
      </div>
    {:else if b.k === 'img'}{@render pic(b.src, b.alt, b.caption)}
    {:else if b.k === 'table'}
      <div class="tbl"><table>{#if b.head.length}<thead><tr>{#each b.head as h, j (j)}<th>{h}</th>{/each}</tr></thead>{/if}<tbody>{#each b.rows as row, j (j)}<tr>{#each row as c, k (k)}<td>{c}</td>{/each}</tr>{/each}</tbody></table></div>
    {:else if b.k === 'faq'}
      <div class="faq">{#each b.items as q, j (j)}<details><summary>{q.q}<span class="chev" aria-hidden="true"></span></summary><p>{@render text(q.a)}</p></details>{/each}</div>
    {:else if b.k === 'facts'}
      <dl class="facts">{#each b.items as f, j (j)}<div><dt>{f.k}</dt><dd>{f.v}</dd></div>{/each}</dl>
    {:else if b.k === 'note'}
      <blockquote class:accent={b.tone === 'accent' || b.tone === 'important' || b.tone === 'warning'}><p>{@render text(b.runs)}</p></blockquote>
    {:else if b.k === 'route'}
      <ol class="route">{#each b.items as r, j (j)}<li class:target={j === b.items.length - 1}>{r}</li>{/each}</ol>
    {/if}
  {/each}
{/snippet}

{#snippet hero(a: Article)}
  <section class="hero">
    {#if a.cover}<div class="bg" aria-hidden="true"><img src={a.cover} alt="" decoding="async" /></div>{/if}
    <div class="panel">
      <p class="labels">
        <button class="label y" onclick={() => open(a.section)}>{a.sectionName}</button>
        {#each a.labels as l (l)}<span class="label">{l}</span>{/each}
      </p>
      <h1 class="title">{a.title}</h1>
      {#if a.lead}<p class="lead">{a.lead}</p>{/if}
      {#if a.facts.length}<dl class="hfacts">{#each a.facts as f (f.k)}<div><dt>{f.k}</dt><dd>{f.v}</dd></div>{/each}</dl>{/if}
      {#if a.chips.length}
        <p class="how">Как работать</p>
        <ol class="chips">{#each a.chips as c, i (i)}<li><span>{i + 1}</span>{c}</li>{/each}</ol>
      {/if}
      <div class="btns">
        <button class="pill" onclick={() => backend.openUrl(a.url)}>
          <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4h5v5M16 4l-7 7M14 11.5V15a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3.5" /></svg>
          На сайте
        </button>
        {#if next}<button class="pill yellow" onclick={() => go(next.id)}>Дальше: {next.title}</button>{/if}
      </div>
    </div>
  </section>
{/snippet}

{#snippet arrow()}<span class="arr" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8 8 4M4.5 4H8v3.5" /></svg></span>{/snippet}

{#snippet results()}
  {#if !hits.length && !refHits.length}<p class="count">Ничего не нашлось по «{query.trim()}». Попробуйте другое слово.</p>{/if}
  {#if refHits.length}
    <p class="count">В справочнике</p>
    <div class="rhits">
      {#each refHits as h (h.route)}
        <button class="rh" onclick={() => go(h.route)}><span class="rhi">{#if h.image}<img src={h.image} alt="" loading="lazy" />{/if}</span><span><b>{h.name}</b><small>{h.sub}</small></span></button>
      {/each}
    </div>
  {/if}
  {#if hits.length}
    <p class="count">{`Нашлось ${hits.length} ${plural(hits.length, 'статья', 'статьи', 'статей')}`}</p>
    <div class="list">
      {#each hits as h (h.a.id)}
        <button class="sib" onclick={() => go(h.a.id)}><small>{h.a.sectionName}</small><b>{h.a.title}</b><span>{h.snippet}</span></button>
      {/each}
    </div>
  {/if}
{/snippet}

<div class="nw">
  <header class="bar">
      {#if !atHome}<button class="back" onclick={back} aria-label="Назад">
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" /></svg>
      </button>{/if}
      {#if !atHome}<nav class="crumbs" aria-label="Где вы">
        <button onclick={() => open()}>Вики</button>
        {#if ref}<i>/</i>{#if entry}<button onclick={() => go(ref[0] === 'catalog' ? `catalog/${ref[1]}` : ref[0]!)}>{refTitle(ref[0] === 'catalog' ? ref[1]! : ref[0]!)}</button><i>/</i><span>{refName}</span>{:else}<span>{refTitle(ref[0] === 'catalog' ? ref[1] ?? '' : ref[0]!)}</span>{/if}
        {:else if sec}<i>/</i>{#if art}<button onclick={() => open(sec.id)}>{sec.name}</button><i>/</i><span>{art.title}</span>{:else}<span>{sec.name}</span>{/if}{/if}
      </nav>{/if}
      <label class="search" class:wide={atHome}>
        <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="m13.2 13.2 3.8 3.8" /></svg>
        <input type="search" bind:value={query} placeholder={atHome ? 'Найти: AK-47, лесоруб, Issi, семья…' : 'Поиск по вики'} aria-label="Поиск по вики" />
      </label>
  </header>

  {#if ref?.[0] === 'houses' && !searching}<HousesView {go} at={ref[1]} />{:else if ref?.[0] === 'zones' && !searching}<MapView {go} at={ref[1]} />{:else}
  <div class="scroll" bind:this={scroller}>
    {#if !wiki.db}
      <div class="state">
        {#if wiki.status === 'error'}
          <h2>Вики не скачалась</h2>
          <p>{wiki.error}</p>
          <button class="pill yellow" onclick={() => wiki.start(true)}>Попробовать ещё раз</button>
        {:else}
          <div class="spin" aria-hidden="true"></div>
          <h2>Скачиваем вики NOVA…</h2>
          <p>Это нужно один раз. Дальше статьи будут открываться сразу.</p>
        {/if}
      </div>
    {:else if atHome}
      {#if searching}
        {@render results()}
      {:else}
        {#if resources.length}
          <div class="res">
            {#each resources as r (r.url)}
              <button class="rt" onclick={() => openLink(r.url)} title={internal(r.url) ? '' : 'Откроется на сайте'}>
                <img class="rt-bg" src={TILE_BG} alt="" loading="lazy" decoding="async" />
                {#if r.chip}<span class="chip">{r.chip}</span>{/if}
                {#if r.art}<img class="rt-art" src={r.art} alt="" loading="lazy" decoding="async" />{/if}
                <span class="rt-b"><b>{r.title}</b><small>{r.text}</small></span>
                {@render arrow()}
              </button>
            {/each}
              <button class="rt" onclick={() => go('houses')}>
                <img class="rt-bg" src={TILE_BG} alt="" loading="lazy" decoding="async" />
                <span class="chip" class:more={isNew('houses')}>{isNew('houses') ? 'NEW' : 'Каталог'}</span>
                <img class="rt-art own" src={housesArt} alt="" decoding="async" />
                <span class="rt-b"><b>Недвижимость</b><small>Дома и квартиры</small></span>
                {@render arrow()}
              </button>
              <button class="rt" onclick={() => go('zones')}>
                <img class="rt-bg" src={TILE_BG} alt="" loading="lazy" decoding="async" />
                <span class="chip" class:more={isNew('zones')}>{isNew('zones') ? 'NEW' : 'Карта'}</span>
                <img class="rt-art own" src={zonesArt} alt="" decoding="async" />
                <span class="rt-b"><b>Карта штата</b><small>Зоны, дома, АЗС и магазины</small></span>
                {@render arrow()}
              </button>
          </div>
        {/if}
        {#if home?.catalogs.length}
          <div class="cat">
            {#each home.catalogs as c (c.url)}
              <button class="ct" onclick={() => openLink(c.url)}>
                {#if c.bg}<img class="ct-bg" src={c.bg} alt="" loading="lazy" decoding="async" />{/if}
                {#if c.icon}<img class="ct-ic" src={c.icon} alt="" loading="lazy" decoding="async" />{/if}
                <b>{c.title}</b><small>{c.text}</small>
              </button>
            {/each}
          </div>
        {/if}
        {#if lastRelease}
          <button class="sib news" onclick={() => go('changelog')}><small>Изменения проекта</small><b>Последнее обновление — {new Date(lastRelease.at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</b><span>{lastRelease.entries.length} изменений: что добавили, исправили и поменяли</span></button>
        {/if}
        <header class="hd"><h2>Категории и статьи</h2><p>{wiki.sections.length} {plural(wiki.sections.length, 'раздел', 'раздела', 'разделов')} · {total} {plural(total, 'статья', 'статьи', 'статей')}</p></header>
        <div class="show">
          {#each wiki.sections as s (s.id)}
            <button class="sc" onclick={() => open(s.id)}>
              <span class="sc-n">{s.articles.length} {plural(s.articles.length, 'статья', 'статьи', 'статей')}</span>
              {@render arrow()}
              {#if s.art}<img class="sc-art" src={s.art} alt="" loading="lazy" decoding="async" onerror={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')} />{/if}
              <span class="sc-b">
                <b>{s.name}</b>
                {#if s.text}<small>{s.text}</small>{/if}
                <span class="sc-chips">{#each s.articles.slice(0, 2) as a (a.id)}<span class="chip">{a.title}</span>{/each}{#if s.articles.length > 2}<span class="chip more">+{s.articles.length - 2}</span>{/if}</span>
              </span>
            </button>
          {/each}
        </div>
        <p class="foot">Статьи с wiki.nova-rp.com. Программа сверяет их с сайтом раз в сутки.{#if wiki.status === 'loading'}{' '}Сейчас проверяем…{/if}</p>
      {/if}
    {:else if searching}
      {@render results()}
    {:else if ref && !catalog.data}
      <div class="state"><div class="spin" aria-hidden="true"></div><h2>Скачиваем справочник…</h2><p>Предметы, транспорт и каталоги появятся через несколько секунд.</p></div>
    {:else if ref?.[0] === 'changelog'}
      <WikiChanges />
    {:else if listKind}
      <WikiCatalog kind={listKind} {go} />
    {:else if entry}
      <WikiEntry route={id} {go} />
    {:else if art}
      {@render hero(art)}
      {#if siblings.length > 1}
        <div class="tabs" role="tablist" aria-label="Статьи раздела «{art.sectionName}»">
          {#each siblings as s (s.id)}<button role="tab" aria-selected={s.id === id} class:on={s.id === id} onclick={() => go(s.id)}>{s.title}</button>{/each}
        </div>
      {/if}
      <main class="main">{@render body(items)}</main>
      {#if prev || next}
        <div class="pn">
          {#if prev}<button class="sib" onclick={() => go(prev.id)}><small>Предыдущая</small><b>{prev.title}</b></button>{:else}<span></span>{/if}
          {#if next}<button class="sib right" onclick={() => go(next.id)}><small>Следующая</small><b>{next.title}</b></button>{/if}
        </div>
      {/if}
      <p class="foot">Статья с wiki.nova-rp.com. Программа сверяет вики с сайтом раз в сутки.</p>
    {:else if sec}
      <section class="sc big">
        <span class="sc-n">{sec.articles.length} {plural(sec.articles.length, 'статья', 'статьи', 'статей')}</span>
        {#if sec.art}<img class="sc-art" src={sec.art} alt="" decoding="async" />{/if}
        <span class="sc-b"><h1 class="title">{sec.name}</h1>{#if sec.text}<small>{sec.text}</small>{/if}</span>
      </section>
      <div class="cards">
        {#each sec.articles as a (a.id)}
          <button class="card" onclick={() => go(a.id)}>
            <span class="cov">{#if a.cover}<img src={a.cover} alt="" loading="lazy" decoding="async" />{/if}</span>
            <b>{a.title}</b>
            <span class="ex">{a.excerpt || a.lead}</span>
          </button>
        {/each}
      </div>
    {/if}
  </div>
  {/if}
</div>

{#if zoom}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="zoom" onclick={() => (zoom = null)} role="dialog" aria-label="Картинка" tabindex="-1" onkeydown={(e) => e.key === 'Escape' && (zoom = null)}>
    <img src={zoom.src} alt={zoom.alt} />
    {#if zoom.alt}<p>{zoom.alt}</p>{/if}
  </div>
{/if}

<style>
  /* Цвета и шрифты — с wiki.nova-rp.com (тёмная тема) */
  .nw {
    --w-card: rgba(20, 20, 20, 0.94); --w-muted: #1f1f1f; --w-mf: #8a8a8a; --w-line: rgba(255, 255, 255, 0.06);
    --w-y: #ffc300; --w-yf: #1c1917; --w-y2: #ffd23f;
    --w-body: 'Geologica', 'Segoe UI', sans-serif; --w-display: 'Montserrat W', 'Montserrat', Arial, sans-serif;
    flex: 1; min-height: 0; display: flex; flex-direction: column; font-family: var(--w-body); color: #fff; font-size: 14.5px;
  }
  button { font: inherit; color: inherit; cursor: pointer; }

  .bar { flex-shrink: 0; display: flex; align-items: center; gap: 10px; padding: 12px 16px; }
  .back { width: 34px; height: 34px; flex-shrink: 0; display: grid; place-items: center; border: 0; border-radius: 999px; background: var(--w-muted); }
  .back:hover { background: #2a2a2a; }
  .crumbs { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--w-mf); white-space: nowrap; overflow: hidden; }
  .crumbs button { border: 0; background: none; padding: 0; color: var(--w-mf); }
  .crumbs button:hover { color: #fff; }
  .crumbs i { font-style: normal; opacity: 0.5; }
  .crumbs span { color: #fff; font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
  .search { flex-shrink: 0; width: 230px; height: 38px; display: flex; align-items: center; gap: 8px; padding: 0 14px; border-radius: 999px; background: var(--w-muted); color: var(--w-mf); }
  .search.wide { flex: 1; width: auto; }
  .search:focus-within { box-shadow: inset 0 0 0 1.5px var(--w-y); }
  .search input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; color: #fff; font: inherit; font-size: 13.5px; }

  .scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 0 16px 18px; display: flex; flex-direction: column; gap: 12px; }

  /* Шапка статьи */
  .hero { position: relative; flex-shrink: 0; overflow: hidden; border-radius: 24px; background: var(--w-card); }
  .bg { position: absolute; inset: 0 0 0 auto; width: 64%; pointer-events: none; -webkit-mask-image: linear-gradient(90deg, transparent, rgb(0 0 0 / 0.6) 25%, #000 55%); mask-image: linear-gradient(90deg, transparent, rgb(0 0 0 / 0.6) 25%, #000 55%); }
  .bg img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center 40%; opacity: 0.55; }
  .panel { position: relative; z-index: 1; max-width: 560px; padding: 30px 32px; }
  .labels { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 12px; }
  .label { border: 0; border-radius: 6px; padding: 3px 8px; background: var(--w-muted); color: var(--w-mf); font-size: 11px; font-weight: 600; }
  .label.y { background: var(--w-y); color: var(--w-yf); }
  .title { margin: 0; font-family: var(--w-display); font-weight: 800; font-size: clamp(30px, 5.2vw, 48px); line-height: 1; letter-spacing: 0.01em; text-transform: uppercase; overflow-wrap: anywhere; }
  .lead { margin: 12px 0 0; color: var(--w-mf); font-size: 14.5px; line-height: 1.6; font-weight: 500; }
  .hfacts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; margin: 18px 0 0; }
  .hfacts div { padding: 4px 0; }
  .hfacts dt { color: var(--w-mf); font-size: 10.5px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
  .hfacts dd { margin: 4px 0 0; font-size: 17px; font-weight: 600; line-height: 1.25; }
  .how { margin: 20px 0 0; font-size: 16px; font-weight: 600; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 0; padding: 0; list-style: none; }
  .chips li { display: inline-flex; align-items: center; gap: 8px; border-radius: 18px; background: var(--w-muted); padding: 7px 13px 7px 8px; font-size: 12.5px; font-weight: 500; line-height: 1.35; }
  .chips span { display: grid; place-items: center; width: 20px; height: 20px; flex-shrink: 0; border-radius: 999px; background: var(--w-y); color: var(--w-yf); font-size: 11px; font-weight: 700; }
  .btns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 20px; }
  .pill { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 42px; padding: 0 18px; border: 0; border-radius: 999px; background: var(--w-muted); color: rgba(255, 255, 255, 0.8); font-size: 13.5px; font-weight: 600; max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; transition: background-color 0.16s, color 0.16s; }
  .pill:hover { background: #2a2a2a; color: #fff; }
  .pill.yellow { background: var(--w-y); color: var(--w-yf); }
  .pill.yellow:hover { background: var(--w-y2); }

  /* Вкладки: статьи раздела / разделы вики */
  .tabs { flex-shrink: 0; display: flex; gap: 2px; padding: 4px; border-radius: 999px; background: #1b1b1b; overflow-x: auto; scrollbar-width: none; }
  .tabs::-webkit-scrollbar { display: none; }
  .tabs button { flex-shrink: 0; display: inline-flex; align-items: center; gap: 6px; border: 0; border-radius: 999px; padding: 9px 15px; background: none; color: #dedede; font-size: 12.5px; font-weight: 600; white-space: nowrap; transition: background-color 0.16s; }
  .tabs button:hover { background: rgba(255, 255, 255, 0.06); }
  .tabs button.on { background: var(--w-y); color: #1b1b1b; }

  /* Текст статьи */
  .main { flex-shrink: 0; border-radius: 24px; background: var(--w-card); padding: 28px 32px; line-height: 1.65; color: rgba(255, 255, 255, 0.86); }
  .main > :first-child { margin-top: 0; }
  .main h2 { margin: 40px 0 12px; padding-top: 34px; border-top: 1px solid var(--w-line); font-size: 24px; font-weight: 500; line-height: 1.2; color: #fff; }
  .main h2:first-child { padding-top: 0; border-top: 0; }
  .main h3 { margin: 26px 0 8px; font-size: 17px; font-weight: 600; line-height: 1.35; color: #fff; }
  .main p { margin: 10px 0; }
  .main b { color: #fff; font-weight: 600; }
  .main a { color: var(--w-y); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
  .ul { margin: 12px 0; padding: 0; list-style: none; }
  .ul li { position: relative; margin: 7px 0; padding-left: 20px; }
  .ul li::before { content: ''; position: absolute; left: 2px; top: 0.68em; width: 6px; height: 6px; border-radius: 2px; background: var(--w-y); }
  .ol { margin: 12px 0; padding-left: 22px; }
  .ol li { margin: 6px 0; padding-left: 3px; }
  .ol li::marker { color: var(--w-y); font-weight: 600; }
  .step { position: relative; display: grid; grid-template-columns: 36px minmax(0, 1fr); gap: 18px; padding-bottom: 20px; margin-top: 14px; }
  .step::before { content: ''; position: absolute; left: 17px; top: 44px; bottom: 4px; width: 2px; background: var(--w-line); }
  .num { width: 36px; height: 36px; border-radius: 999px; display: grid; place-items: center; background: var(--w-muted); color: var(--w-y); font-weight: 700; }
  .sb h3 { margin: 6px 0 4px; }
  .sb p { margin: 0 0 6px; }
  figure { margin: 18px 0; }
  .lpics { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 4px; }
  .lpics .pic { flex: 0 1 auto; margin: 0; }
  .lpics img { display: block; width: 100%; height: auto; }
  .pic { display: block; margin: 0 auto; padding: 0; max-width: 100%; border: 1px solid var(--w-line); border-radius: 12px; overflow: hidden; background: var(--w-muted); cursor: zoom-in; }
  .pic img { display: block; max-width: 100%; max-height: 420px; height: auto; object-fit: contain; }
  figcaption { margin-top: 8px; text-align: center; color: var(--w-mf); font-size: 12.5px; }
  .tbl { margin: 18px 0; overflow-x: auto; border: 1px solid var(--w-line); border-radius: 14px; background: #141414; }
  table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 13.5px; }
  th { text-align: left; padding: 10px 14px; background: var(--w-muted); color: var(--w-mf); font-size: 12px; font-weight: 600; white-space: nowrap; }
  td { padding: 10px 14px; vertical-align: top; border-top: 1px solid var(--w-line); }
  th + th, td + td { border-left: 1px solid var(--w-line); }
  tbody tr:hover { background: rgba(255, 255, 255, 0.03); }
  .faq { margin: 18px 0; border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 20px; overflow: hidden; background: rgba(255, 255, 255, 0.03); }
  .faq details + details { border-top: 1px solid rgba(255, 255, 255, 0.07); }
  .faq details:hover, .faq details[open] { background: rgba(255, 255, 255, 0.03); }
  .faq summary { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 16px 20px; list-style: none; cursor: pointer; font-weight: 600; color: #fff; line-height: 1.4; }
  .faq summary::-webkit-details-marker { display: none; }
  .chev { flex-shrink: 0; width: 28px; height: 28px; border-radius: 999px; background: rgba(255, 255, 255, 0.08) no-repeat center / 14px url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E"); transition: transform 0.24s, background-color 0.16s; }
  .faq details[open] .chev { transform: rotate(180deg); background-color: var(--w-y); background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E"); }
  .faq details p { margin: 0; padding: 0 64px 18px 20px; color: var(--w-mf); }
  .facts { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 8px; margin: 16px 0; }
  .facts div { border-radius: 10px; background: var(--w-muted); padding: 10px 14px; }
  .facts dt { color: var(--w-mf); font-size: 12px; }
  .facts dd { margin: 2px 0 0; font-weight: 600; color: #fff; }
  blockquote { margin: 20px 0; padding: 2px 0 2px 16px; border-left: 2px solid var(--w-y); color: #fff; }
  blockquote.accent { padding: 14px 18px; border-radius: 0 12px 12px 0; background: color-mix(in srgb, var(--w-y) 9%, #141414); }
  blockquote p { margin: 0; }
  .route { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 14px 0; padding: 0; list-style: none; }
  .route li { border-radius: 999px; padding: 4px 12px; background: var(--w-muted); font-size: 13px; font-weight: 600; color: #fff; }
  .route li:not(:last-child)::after { content: '›'; margin-left: 12px; color: var(--w-mf); }
  .route li.target { background: var(--w-y); color: var(--w-yf); }

  /* Соседние статьи, поиск */
  .pn { flex-shrink: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .list { display: flex; flex-direction: column; gap: 8px; }
  .sib { display: flex; flex-direction: column; gap: 4px; padding: 15px 20px; border: 0; border-radius: 20px; background: #1a1a1a; text-align: left; transition: background-color 0.16s; }
  .sib:hover { background: #222; }
  .sib.right { text-align: right; }
  .sib small { color: var(--w-mf); font-size: 12px; }
  .sib b { font-size: 15px; font-weight: 600; }
  .sib span { color: var(--w-mf); font-size: 13px; line-height: 1.5; }
  .list .sib small { color: var(--w-y); font-weight: 600; }
  .rhits { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px; }
  .rh { display: flex; align-items: center; gap: 10px; padding: 8px 12px 8px 8px; border: 0; border-radius: 16px; background: #1a1a1a; text-align: left; }
  .rh:hover { background: #222; }
  .rhi { width: 44px; height: 44px; flex-shrink: 0; border-radius: 10px; background: #222; overflow: hidden; display: grid; place-items: center; }
  .rhi img { width: 100%; height: 100%; object-fit: contain; padding: 3px; }
  .rh b { display: block; font-size: 13px; font-weight: 600; }
  .rh small { color: var(--w-mf); font-size: 11.5px; }
  .news { flex-shrink: 0; }
  .count { margin: 4px 4px 0; color: var(--w-mf); font-size: 13px; }

  /* Главная — как на wiki.nova-rp.com */
  .scroll { container-type: inline-size; }
  .chip { display: inline-flex; align-items: center; max-width: 100%; overflow: hidden; border-radius: 999px; background: #1f1f1f; padding: 6px 10px; color: rgba(255, 255, 255, 0.7); font-size: 11.5px; font-weight: 500; line-height: 1; white-space: nowrap; text-overflow: ellipsis; }
  .chip.more { flex-shrink: 0; background: var(--w-y); color: var(--w-yf); font-weight: 700; }
  .arr { position: absolute; z-index: 2; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 999px; background: rgba(255, 255, 255, 0.08); color: rgba(255, 255, 255, 0.8); transition: background-color 0.2s, color 0.2s; }
  button:hover > .arr { background: var(--w-y); color: var(--w-yf); }
  .res { flex-shrink: 0; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 12px; }
  .rt { position: relative; height: 190px; display: flex; flex-direction: column; justify-content: space-between; align-items: flex-start; overflow: hidden; padding: 20px 22px; border: 0; border-radius: 24px; background: var(--w-card); text-align: left; }
  .rt-bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.6; pointer-events: none; }
  .rt .chip { position: relative; z-index: 2; background: rgba(31, 31, 31, 0.9); }
  .rt-art { position: absolute; right: 10px; top: 14px; height: 62%; max-width: 58%; object-fit: contain; object-position: top right; pointer-events: none; transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1); }
  .rt:hover .rt-art, .sc:hover .sc-art, .ct:hover .ct-ic { transform: translateY(-6px) rotate(-2deg); }
  .rt .chip.more { background: var(--w-y); }
  .rt-art.own { height: 57%; top: 12px; right: 16px; }
  .rt-b { position: relative; z-index: 2; display: flex; flex-direction: column; gap: 4px; padding-right: 36px; }
  .rt-b b { font-size: 22px; font-weight: 600; line-height: 1.15; }
  .rt-b small, .sc-b small { color: var(--w-mf); font-size: 13px; line-height: 1.45; }
  .rt .arr { right: 18px; bottom: 20px; }
  .cat { flex-shrink: 0; display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
  .ct { position: relative; height: 150px; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 2px; overflow: hidden; padding: 0 8px 16px; border: 0; border-radius: 20px; background: var(--w-card); text-align: center; }
  .ct-bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.5; pointer-events: none; }
  .ct-ic { position: absolute; top: 10px; left: 50%; margin-left: -42px; width: 84px; height: 84px; object-fit: contain; pointer-events: none; transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1); }
  .ct b { position: relative; font-size: 14px; font-weight: 600; }
  .ct small { position: relative; color: var(--w-mf); font-size: 11.5px; }
  .hd { flex-shrink: 0; margin: 14px 4px 0; }
  .hd h2 { margin: 0; font-size: 22px; font-weight: 600; }
  .hd p { margin: 4px 0 0; color: var(--w-mf); font-size: 13px; }
  .show { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .sc { position: relative; min-height: 250px; display: flex; flex-direction: column; overflow: hidden; padding: 22px; border: 0; border-radius: 24px; background: var(--w-card); text-align: left; transition: background-color 0.2s; }
  .sc:hover { background: #181818; }
  .sc-n { position: relative; z-index: 2; color: var(--w-mf); font-size: 12px; }
  .sc .arr { top: 18px; right: 18px; }
  .sc-art { position: absolute; top: 14px; right: 16%; height: 130px; max-width: 60%; object-fit: contain; object-position: top right; pointer-events: none; transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1); }
  .sc-b { position: relative; z-index: 2; display: flex; flex-direction: column; gap: 6px; margin-top: auto; padding-top: 110px; }
  .sc-b b { font-size: 19px; font-weight: 600; line-height: 1.25; }
  .sc-chips { display: flex; gap: 6px; margin-top: 8px; min-width: 0; }
  .sc-chips .chip:not(.more) { flex-shrink: 1; min-width: 0; }
  .sc.big { min-height: 220px; flex-shrink: 0; }
  .sc.big .sc-art { right: 18px; top: 18px; height: 180px; max-width: 46%; }
  .sc.big .sc-b { max-width: 54%; padding-top: 60px; }
  @container (min-width: 940px) {
    .cat { grid-template-columns: repeat(8, 1fr); }
    .show { grid-template-columns: repeat(3, 1fr); }
  }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
  .card { display: flex; flex-direction: column; gap: 6px; padding: 8px 8px 16px; border: 0; border-radius: 20px; background: var(--w-card); text-align: left; transition: background-color 0.16s; }
  .card:hover { background: #1c1c1c; }
  .card:hover .cov img { transform: scale(1.04); }
  .cov { display: block; aspect-ratio: 16 / 9; border-radius: 14px; overflow: hidden; background: var(--w-muted); margin-bottom: 6px; }
  .cov img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 0.3s; }
  .card b { padding: 0 8px; font-size: 15px; font-weight: 600; line-height: 1.3; }
  .ex { padding: 0 8px; color: var(--w-mf); font-size: 12.5px; line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .foot { margin: 2px 4px 0; color: var(--w-mf); font-size: 12px; }

  .state { margin: 70px auto; max-width: 380px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 8px; }
  .state h2 { margin: 6px 0 0; font-size: 18px; }
  .state p { margin: 0 0 10px; color: var(--w-mf); font-size: 13px; line-height: 1.5; }
  .spin { width: 30px; height: 30px; border-radius: 50%; border: 3px solid var(--w-muted); border-top-color: var(--w-y); animation: r 0.9s linear infinite; }
  @keyframes r { to { transform: rotate(360deg); } }

  .zoom { position: fixed; inset: 0; z-index: 100; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 30px; background: rgba(0, 0, 0, 0.88); cursor: zoom-out; }
  .zoom img { max-width: 100%; max-height: calc(100% - 40px); border-radius: 12px; }
  .zoom p { margin: 0; color: #ddd; font-size: 13px; }

  button:focus-visible { outline: 2px solid var(--w-y); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { .spin { animation-duration: 3s; } .chev, .cov img, .pill, .tabs button { transition: none; } }
</style>
