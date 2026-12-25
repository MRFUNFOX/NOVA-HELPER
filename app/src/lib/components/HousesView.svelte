<script lang="ts">
  // Недвижимость: каталог домов и квартир с фото (просьба владельца 25.12.2026).
  // Виды на выбор владельца (?hv=): a — витрина, b — список, v — карточки как в «Вики», g — широкие карточки, d — карта, e и j — всё внутри фото.
  import { MAP, houses, mapPoint, money, pick, statusName, statusOf, type Filter, type House } from '../houses.svelte';
  import { markSeen } from '../newmark.svelte';
  import Icon from './Icon.svelte';
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';
  markSeen('houses');
  void houses.start();
  const hv = (import.meta.env.DEV && new URLSearchParams(location.search).get('hv')) || 'a';
  const list = hv === 'b';

  const f = $state<Filter>({ q: '', kind: 'all', status: 'all', cls: 0, garden: false, sort: 'id' });
  const found = $derived(pick(houses.list, { ...f }));
  const STEP = 60;
  let shown = $state(STEP);
  let box: HTMLElement | undefined = $state();
  let cur = $state<number | null>(null);
  $effect(() => { void found; shown = STEP; cur = null; if (box) box.scrollTop = 0; });
  const count = $derived.by(() => { const c = { all: houses.list.length, free: 0, auction: 0, sale: 0, taken: 0 }; for (const h of houses.list) c[statusOf(h)]++; return c; });
  const time = $derived(houses.updated ? new Date(houses.updated).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '');
  function reset() { f.q = ''; f.kind = 'all'; f.status = 'all'; f.cls = 0; f.garden = false; }
  function scroll(e: Event) {
    const t = e.currentTarget as HTMLElement;
    if (t.scrollTop + t.clientHeight > t.scrollHeight - 700 && shown < found.length) shown += STEP;
  }
  // ── Вид «карта»: все найденные дома точками; навели на карточку — карта подъезжает к дому ──
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FULL = { x: 540, y: 420, w: 860, h: 1340 };
  const cam = new Tween(FULL, { duration: still ? 0 : 320, easing: cubicOut });
  const here = $derived(cur === null ? null : found.find((h) => h.id === cur) ?? null);
  $effect(() => {
    if (hv !== 'd') return;
    if (here) { const m = mapPoint(here); void cam.set({ x: m.x - 180, y: m.y - 200, w: 360, h: 420 }); } else void cam.set(FULL);
  });
  const dots = $derived.by(() => {
    const d = { taken: '', free: '', auction: '', sale: '' };
    if (hv === 'd') for (const h of found) { const m = mapPoint(h); d[statusOf(h)] += `M${m.x.toFixed(1)} ${m.y.toFixed(1)}h0`; }
    return d;
  });
  const sel = $derived(found.find((h) => h.id === cur) ?? found[0]);
  const owner = (h: House) => (h.free ? 'Государство' : h.owner || 'Не указан');
  const days = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'день' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'дня' : 'дней'}`;
  /** То, чего нет на карточке */
  function more(h: House): [string, string][] {
    const r: [string, string][] = [];
    if (h.auction) { r.push(['Ставка', h.bid ? money(h.bid) : 'Нет']); if (h.bidder) r.push(['Лидер', h.bidder.replace(/_/g, ' ')]); }
    else if (h.sale) { r.push(['Просят', money(h.sale)]); if (h.saleDays) r.push(['Объявление', `ещё ${days(h.saleDays)}`]); }
    if (!h.free) r.push(['Семья', h.family || 'Нет']);
    if (h.floor) r.push(['Этаж', String(h.floor)]);
    return r;
  }
  const at = (h: House) => { const m = mapPoint(h); return `background-image:url(${MAP}); background-position:calc(var(--w) / 2 - ${m.x}px) calc(var(--h) / 2 - ${m.y}px)`; };
</script>

{#snippet stars(n: number)}
  <span class="stars" role="img" aria-label="Класс {n} из 4">{#each Array(n) as _, i (i)}<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 2.8l2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.8 6.3 20l1.4-6.3L2.9 9.4l6.4-.7z" /></svg>{/each}</span>
{/snippet}
{#snippet card(h: House, flip: boolean)}
  {@const s = statusOf(h)}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <article tabindex="0" aria-label="{h.floor ? 'Квартира' : 'Дом'} #{h.id}" class:act={cur === h.id} onpointerenter={() => (cur = h.id)} onpointerleave={() => { if (flip) cur = null; }} onfocus={() => (cur = h.id)} onblur={() => (cur = null)}>
    <div class="pic">
      <img src={h.image} alt="" loading="lazy" decoding="async" />
      {#if flip && cur === h.id}
        <div class="over"><div class="map" style={at(h)}><i></i></div><dl>{#each more(h) as [k, t] (k)}<dt>{k}</dt><dd>{t}</dd>{/each}</dl></div>
      {:else if s !== 'taken'}<span class="tag {s}">{statusName(h)}</span>{/if}
    </div>
    <div class="l1"><b>#{h.id}</b><b>{money(h.state)}</b></div>
    <div class="l2"><span class="own" title={owner(h)}>{owner(h)}</span>{@render stars(h.cls)}</div>
    <div class="l3">{h.floor ? 'Квартира' : h.garden ? 'С участком' : 'Без участка'}</div>
  </article>
{/snippet}
{#snippet empty()}
  {#if houses.status === 'error'}
    <div class="none"><b>Список не загрузился</b><p>Проверьте интернет и попробуйте снова.</p><button class="btn" onclick={() => houses.start()}>Загрузить снова</button></div>
  {:else if houses.list.length}
    <div class="none"><b>Ничего не нашлось</b><p>Измените номер или уберите фильтры.</p><button class="btn" onclick={reset}>Сбросить фильтры</button></div>
  {:else}<div class="none"><p>Загружаем список…</p></div>{/if}
{/snippet}

<div class="hs">
  <div class="head"><h1>Недвижимость</h1><span>{found.length < houses.list.length ? `${found.length.toLocaleString('ru-RU')} из ` : ''}{houses.list.length.toLocaleString('ru-RU')}</span></div>
  <div class="bar">
    <label class="find"><Icon name="search" size={16} /><input type="search" inputmode="numeric" placeholder="Номер" aria-label="Номер дома" bind:value={f.q} /></label>
    <select aria-label="Тип" class:set={f.kind !== 'all'} bind:value={f.kind}><option value="all">Дома и квартиры</option><option value="house">Дома</option><option value="flat">Квартиры</option></select>
    <select aria-label="Класс" class:set={f.cls > 0} bind:value={f.cls}><option value={0}>Любой класс</option>{#each [1, 2, 3, 4] as n (n)}<option value={n}>Класс {n}</option>{/each}</select>
    <label class="chk"><input type="checkbox" bind:checked={f.garden} />С участком</label>
    <select class="sort" aria-label="Порядок" bind:value={f.sort}><option value="id">По номеру</option><option value="cheap">Сначала дешёвые</option><option value="rich">Сначала дорогие</option></select>
  </div>
  <div class="tabs" role="group" aria-label="Статус">
    {#each [['all', 'Все'], ['free', 'Свободные'], ['auction', 'Аукцион'], ['sale', 'Продаются']] as const as [k, t] (k)}
      <button class:on={f.status === k} aria-pressed={f.status === k} onclick={() => (f.status = k)}>{t}<span>{count[k].toLocaleString('ru-RU')}</span></button>
    {/each}
    {#if time}<small>Обновлено {time}</small>{/if}
  </div>

  {#if list}
    <div class="split">
      <div class="scroll" bind:this={box} onscroll={scroll}>
        {#each found.slice(0, shown) as h (h.id)}
          {@const s = statusOf(h)}
          <button class="row" class:on={sel?.id === h.id} onpointerenter={() => (cur = h.id)} onfocus={() => (cur = h.id)}>
            <img src={h.image} alt="" loading="lazy" decoding="async" />
            <span class="n"><b>#{h.id}</b>{@render stars(h.cls)}</span>
            <span class="o"><span>{owner(h)}</span><small>{h.floor ? 'Квартира' : h.garden ? 'Дом с участком' : 'Дом без участка'}</small></span>
            <span class="p"><b>{money(h.state)}</b><small class={s}>{statusName(h)}</small></span>
          </button>
        {:else}{@render empty()}{/each}
      </div>
      {#if sel}
        <aside>
          <div class="shot"><img src={sel.image} alt="" /></div>
          <div class="hd"><b>{sel.floor ? 'Квартира' : 'Дом'} #{sel.id}</b><small class={statusOf(sel)}>{statusName(sel)}</small></div>
          <dl>{#each more(sel) as [k, t] (k)}<dt>{k}</dt><dd>{t}</dd>{/each}</dl>
          <div class="map" role="img" aria-label="Место на карте" style={at(sel)}><i></i></div>
        </aside>
      {/if}
    </div>
  {:else if hv === 'd'}
    <div class="split">
      <div class="big">
        <svg viewBox="{cam.current.x} {cam.current.y} {cam.current.w} {cam.current.h}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Карта с найденными домами">
          <image href={MAP} width="2048" height="2048" />
          {#each ['taken', 'free', 'sale', 'auction'] as const as k (k)}<path class={k} d={dots[k]} />{/each}
          {#if here}{@const m = mapPoint(here)}<path class="halo" d="M{m.x} {m.y}h0" /><path class="pin" d="M{m.x} {m.y}h0" />{/if}
        </svg>
        {#if here}<div class="info"><b>{here.floor ? 'Квартира' : 'Дом'} #{here.id}</b><dl>{#each more(here) as [k, t] (k)}<dt>{k}</dt><dd>{t}</dd>{/each}</dl></div>{/if}
      </div>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="scroll" bind:this={box} onscroll={scroll} onpointerleave={() => (cur = null)}>
        <div class="grid duo">{#each found.slice(0, shown) as h (h.id)}{@render card(h, false)}{/each}</div>
        {#if !found.length}{@render empty()}{/if}
      </div>
    </div>
  {:else if hv === 'e' || hv === 'j'}
    <div class="scroll" bind:this={box} onscroll={scroll}>
      <div class="tiles" class:plate={hv === 'j'}>
        {#each found.slice(0, shown) as h (h.id)}
          {@const s = statusOf(h)}
          <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
          <article tabindex="0" aria-label="{h.floor ? 'Квартира' : 'Дом'} #{h.id}" onpointerenter={() => (cur = h.id)} onpointerleave={() => (cur = null)} onfocus={() => (cur = h.id)} onblur={() => (cur = null)}>
            <img src={h.image} alt="" loading="lazy" decoding="async" />
            {#if cur === h.id}<div class="map" style={at(h)}><i></i></div>{/if}
            <div class="up">{#if s !== 'taken'}<span class={s}>{statusName(h)}</span>{/if}{#if h.garden && cur !== h.id}<span class="gd">Участок</span>{/if}</div>
            <div class="cap">
              <div class="c1"><b>#{h.id}</b><b>{money(h.state)}</b></div>
              {#if cur === h.id}<dl>{#each more(h) as [k, t] (k)}<dt>{k}</dt><dd>{t}</dd>{/each}</dl>
              {:else}<div class="c2"><span class="own">{owner(h)}</span>{@render stars(h.cls)}</div>{/if}
            </div>
          </article>
        {/each}
      </div>
      {#if !found.length}{@render empty()}{/if}
    </div>
  {:else if hv === 'v' || hv === 'g'}
    <div class="scroll" bind:this={box} onscroll={scroll}>
      <div class={hv === 'v' ? 'wk' : 'wide'}>
        {#each found.slice(0, shown) as h (h.id)}
          {@const s = statusOf(h)}
          <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
          <article tabindex="0" aria-label="{h.floor ? 'Квартира' : 'Дом'} #{h.id}" class:act={cur === h.id} onpointerenter={() => (cur = h.id)} onpointerleave={() => (cur = null)} onfocus={() => (cur = h.id)} onblur={() => (cur = null)}>
            <div class="pic">
              <img src={h.image} alt="" loading="lazy" decoding="async" />
              {#if cur === h.id}<div class="over"><div class="map" style={at(h)}><i></i></div>{#if hv === 'v'}<dl>{#each more(h) as [k, t] (k)}<dt>{k}</dt><dd>{t}</dd>{/each}</dl>{/if}</div>
              {:else if s !== 'taken' && hv === 'v'}<span class="tag {s}">{statusName(h)}</span>{/if}
            </div>
            {#if hv === 'v'}
              <div class="l1"><b>#{h.id}</b>{@render stars(h.cls)}</div>
              <div class="own">{owner(h)}</div>
              <div class="pills"><span class="y">{money(h.state)}</span><span>{h.floor ? 'Квартира' : h.garden ? 'Участок' : 'Без участка'}</span></div>
            {:else}
              <div class="tx">
                <div class="l1"><b>#{h.id}</b><small class={s}>{statusName(h)}</small></div>
                <div class="pr">{money(h.state)}</div>
                <dl>{#if cur === h.id}{#each more(h).slice(0, 3) as [k, t] (k)}<dt>{k}</dt><dd>{t}</dd>{/each}{:else}<dt>Владелец</dt><dd>{owner(h)}</dd><dt>Класс</dt><dd>{@render stars(h.cls)}</dd><dt>Участок</dt><dd>{h.garden ? 'Есть' : 'Нет'}</dd>{/if}</dl>
              </div>
            {/if}
          </article>
        {/each}
      </div>
      {#if !found.length}{@render empty()}{/if}
    </div>
  {:else}
    <div class="scroll" bind:this={box} onscroll={scroll}>
      <div class="grid">
        {#each found.slice(0, shown) as h (h.id)}{@render card(h, true)}{/each}
      </div>
      {#if !found.length}{@render empty()}{/if}
    </div>
  {/if}
</div>

<style>
  .hs { --free: #4fd68a; --auc: #ffc300; --sal: #82bfff; flex: 1; min-height: 0; height: 100%; display: flex; flex-direction: column; padding: 0 16px; font-variant-numeric: tabular-nums; }
  .hs { --surface: var(--w-card); --surface-2: #1c1c1c; --text-muted: var(--w-mf); --text-dim: rgba(255, 255, 255, 0.78); }
  .head { display: flex; align-items: baseline; gap: 12px; margin: 0 4px 12px; } .head h1 { margin: 0; font-size: 26px; font-weight: 700; line-height: 1.1; } .head span { font-size: 12.5px; color: var(--w-mf); }
  .bar { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
  .find, select, .chk { height: 38px; display: flex; align-items: center; border-radius: 99px; background: var(--surface); border: 1px solid var(--border); color: var(--text-dim); font: inherit; font-size: 13px; font-weight: 500; }
  .find { width: 190px; gap: 9px; padding: 0 12px; color: var(--text-muted); }
  .find:focus-within, select:focus-visible { border-color: var(--accent); outline: 0; }
  .find input { flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; outline: 0; background: none; color: var(--text); font: inherit; font-size: 14px; }
  select { padding: 0 32px 0 13px; cursor: pointer; appearance: none; background: var(--surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' fill='none' stroke='%2388878e' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m2 3.5 3 3 3-3'/%3E%3C/svg%3E") no-repeat right 13px center; }
  select option { background: #1c1c1f; color: #f2f1ee; }
  select:hover, select.set { color: var(--text); } select.set { border-color: rgba(255, 195, 0, 0.55); }
  .sort { margin-left: auto; }
  .chk { gap: 9px; padding: 0 14px 0 12px; cursor: pointer; }
  .chk input { appearance: none; width: 16px; height: 16px; margin: 0; border-radius: 5px; border: 1.5px solid var(--text-muted); display: grid; place-items: center; cursor: pointer; }
  .chk input:checked { border-color: var(--accent); background: var(--accent) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' fill='none' stroke='%231a1400' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m2.5 6.2 2.4 2.4 4.6-5'/%3E%3C/svg%3E") center / 12px no-repeat; }
  .chk:has(:checked) { color: var(--text); } .chk input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .tabs { display: flex; align-items: center; gap: 24px; flex-shrink: 0; margin: 10px 0 16px; border-bottom: 1px solid var(--border); }
  .tabs button { height: 40px; padding: 0; margin-bottom: -1px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--text-dim); font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; }
  .tabs button span { margin-left: 7px; font-size: 12px; font-weight: 500; color: var(--text-muted); }
  .tabs button:hover { color: var(--text); } .tabs button.on { color: var(--text); border-color: var(--accent); }
  .tabs small { margin-left: auto; font-size: 12px; color: var(--text-muted); }
  .scroll { flex: 1; min-width: 0; min-height: 0; overflow-y: auto; margin: 0 -8px; padding: 2px 8px 28px; }
  .stars { display: inline-flex; gap: 1px; flex: none; } .stars path { fill: var(--accent); }
  .free { color: var(--free); } .auction { color: var(--auc); } .sale { color: var(--sal); }

  /* Витрина */
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(172px, 1fr)); gap: 24px 16px; }
  article { min-width: 0; outline: 0; }
  .pic { --w: 188px; --h: 124px; position: relative; aspect-ratio: 1; border-radius: 12px; overflow: hidden; background: var(--surface-2); }
  .pic > img { width: 100%; height: 100%; display: block; object-fit: cover; }
  article:focus-visible .pic { box-shadow: 0 0 0 2px var(--accent); }
  .tag { position: absolute; left: 8px; bottom: 8px; height: 24px; padding: 0 10px; display: flex; align-items: center; border-radius: 7px; background: rgba(14, 14, 16, 0.92); font-size: 12px; font-weight: 600; }
  .over { position: absolute; inset: 0; display: flex; flex-direction: column; background: #1c1c1f; animation: in 0.14s ease-out; }
  .over .map { flex: 1; min-height: 0; border-radius: 0; }
  .over dl { padding: 9px 11px 10px; }
  @keyframes in { from { opacity: 0; } }
  .l1, .l2 { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
  .l1 { margin-top: 10px; font-size: 15px; } .l1 b { font-weight: 700; white-space: nowrap; }
  .l2 { align-items: center; margin-top: 4px; font-size: 13px; color: var(--text-dim); }
  .own { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .l3 { margin-top: 2px; font-size: 12.5px; color: var(--text-muted); }

  dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 10px; margin: 0; font-size: 12.5px; }
  dt { color: var(--text-muted); } dd { margin: 0; text-align: right; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .map { position: relative; overflow: hidden; border-radius: 10px; background-color: #1f1f21; background-size: 2048px; }
  .map::before { content: ''; position: absolute; inset: 0; background: inherit; filter: brightness(1.45); }
  .map i { position: absolute; left: calc(var(--w) / 2); top: calc(var(--h) / 2); width: 12px; height: 12px; margin: -6px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 3px #141416; }

  /* Список с панелью */
  .split { flex: 1; min-height: 0; display: flex; gap: 28px; }
  .row { width: 100%; display: grid; grid-template-columns: 64px 84px minmax(0, 1fr) auto; align-items: center; gap: 16px; padding: 8px 14px 8px 8px; border: 0; border-radius: 12px; background: none; color: var(--text); font: inherit; text-align: left; cursor: default; }
  .row.on { background: var(--surface-2); } .row:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .row img { width: 64px; height: 64px; border-radius: 9px; object-fit: cover; background: var(--surface-2); }
  .row span { display: flex; flex-direction: column; gap: 4px; min-width: 0; } .row .stars { flex-direction: row; gap: 1px; }
  .row b { font-size: 15px; font-weight: 700; } .row .o > span { display: block; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row small { font-size: 12.5px; color: var(--text-muted); } .row .p { text-align: right; }
  .row small.free { color: var(--free); } .row small.auction { color: var(--auc); } .row small.sale { color: var(--sal); }
  aside { --w: 300px; --h: 150px; width: 300px; flex-shrink: 0; overflow-y: auto; padding-bottom: 24px; }
  .shot { display: grid; place-items: center; height: 238px; border-radius: 12px; overflow: hidden; background: var(--surface-2); } .shot img { width: 100%; height: 100%; object-fit: cover; }
  .hd { display: flex; align-items: baseline; justify-content: space-between; margin: 16px 0 12px; } .hd b { font-size: 19px; font-weight: 700; } .hd small { font-size: 13px; font-weight: 600; } .hd .taken { color: var(--text-muted); }
  aside dl { gap: 9px 14px; font-size: 13.5px; } aside .map { height: 150px; margin-top: 16px; }
  /* Карточки как у «Транспорта» и «Предметов» */
  .wk { display: grid; grid-template-columns: repeat(auto-fill, minmax(178px, 1fr)); gap: 10px; }
  .wk article { padding: 6px 6px 12px; border-radius: 18px; background: var(--w-card); } .wk article.act { background: #1c1c1c; }
  .wk .pic { --w: 188px; --h: 120px; border-radius: 13px; } .wk .tag { left: 7px; bottom: auto; top: 7px; border-radius: 99px; font-size: 11px; }
  .wk .l1 { align-items: center; margin: 10px 6px 0; } .wk .own { margin: 3px 6px 0; font-size: 12.5px; color: var(--w-mf); }
  .pills { display: flex; gap: 5px; margin: 9px 6px 0; } .pills span { padding: 5px 9px; border-radius: 99px; background: var(--w-muted); font-size: 11.5px; font-weight: 600; line-height: 1; white-space: nowrap; color: var(--text-dim); } .pills .y { color: var(--accent); }
  /* Только фото, всё написано внутри: e — затемнение снизу, j — плашка */
  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(204px, 1fr)); gap: 10px; }
  .tiles article { --w: 226px; --h: 150px; position: relative; aspect-ratio: 1; border-radius: 16px; overflow: hidden; background: var(--surface-2); }
  .tiles article:focus-visible { box-shadow: 0 0 0 2px var(--accent); }
  .tiles img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; } .tiles .map { position: absolute; inset: 0; border-radius: 0; animation: in 0.14s ease-out; }
  .cap { position: absolute; inset: auto 0 0; padding: 52px 13px 12px; background: linear-gradient(transparent, rgba(8, 8, 9, 0.62) 38%, rgba(8, 8, 9, 0.92) 74%); }
  .c1, .c2 { display: flex; align-items: center; justify-content: space-between; gap: 8px; } .c1 b { font-size: 16px; font-weight: 700; line-height: 1.25; white-space: nowrap; } .c2 { margin-top: 3px; font-size: 13px; color: rgba(255, 255, 255, 0.86); }
  .cap dl { margin-top: 5px; } .cap dt { color: rgba(255, 255, 255, 0.62); }
  .up { position: absolute; inset: 9px 9px auto; display: flex; gap: 5px; } .up span { padding: 6px 9px; border-radius: 99px; background: rgba(12, 12, 13, 0.88); font-size: 11.5px; font-weight: 600; line-height: 1; } .up .gd { margin-left: auto; color: rgba(255, 255, 255, 0.86); }
  .plate .cap { inset: auto 6px 6px; padding: 9px 11px 10px; border-radius: 11px; background: rgba(14, 14, 15, 0.93); }
  /* Широкие карточки: всё сразу */
  .wide { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 12px; }
  .wide article { display: grid; grid-template-columns: 148px minmax(0, 1fr); gap: 16px; padding: 8px 16px 8px 8px; border-radius: 20px; background: var(--w-card); } .wide article.act { background: #1c1c1c; }
  .wide .pic { --w: 148px; --h: 148px; border-radius: 14px; } .wide .over .map { height: 148px; }
  .wide .tx { display: flex; flex-direction: column; padding: 6px 0; } .wide .l1 { margin: 0; } .wide .l1 small { font-size: 12px; font-weight: 600; } .wide .l1 .taken { color: var(--w-mf); }
  .pr { margin-top: 2px; font-size: 19px; font-weight: 700; } .wide dl { margin-top: auto; gap: 6px 10px; }
  /* Карта и карточки */
  .big { position: relative; flex: 0 0 42%; margin-bottom: 20px; border-radius: 20px; overflow: hidden; background: #1f1f21; }
  .big svg { position: absolute; inset: 0; width: 100%; height: 100%; } .big image { filter: brightness(1.35); }
  .big path { fill: none; stroke-linecap: round; stroke-width: 5px; vector-effect: non-scaling-stroke; stroke: rgba(255, 255, 255, 0.42); }
  .big .free { stroke: var(--free); } .big .auction { stroke: var(--auc); stroke-width: 9px; } .big .sale { stroke: var(--sal); stroke-width: 9px; }
  .big .halo { stroke: #111; stroke-width: 24px; } .big .pin { stroke: var(--auc); stroke-width: 15px; }
  .info { position: absolute; left: 12px; right: 12px; bottom: 12px; padding: 13px 15px; border-radius: 14px; background: rgba(18, 18, 18, 0.95); } .info b { font-size: 15px; } .info dl { margin-top: 7px; font-size: 13px; }
  .duo { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); } .duo .act .pic { box-shadow: 0 0 0 2px var(--accent); }
  .none { padding: 70px 0; text-align: center; } .none b { font-size: 16px; } .none p { margin: 6px 0 16px; color: var(--text-dim); }
  @media (prefers-reduced-motion: reduce) { .over { animation: none; } }
</style>
