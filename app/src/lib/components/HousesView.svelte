<script lang="ts">
  // Недвижимость: каталог домов и квартир с фото (просьба владельца 25.12.2026).
  // На карточке — номер, класс, владелец, участок, гос. цена; остальное — при наведении.
  import { MAP, houses, mapPoint, money, pick, statusName, statusOf, type Filter, type House } from '../houses.svelte';
  import { markSeen } from '../newmark.svelte';
  import Icon from './Icon.svelte';
  markSeen('houses');
  void houses.start();

  const f = $state<Filter>({ q: '', kind: 'all', status: 'all', cls: 0, garden: false, sort: 'id' });
  const found = $derived(pick(houses.list, { ...f }));
  const STEP = 60;
  let shown = $state(STEP);
  let box: HTMLElement | undefined = $state();
  $effect(() => { void found; shown = STEP; if (box) box.scrollTop = 0; });
  const count = $derived.by(() => { const c = { free: 0, auction: 0, sale: 0, taken: 0 }; for (const h of houses.list) c[statusOf(h)]++; return c; });
  const time = $derived(houses.updated ? new Date(houses.updated).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '');
  const dirty = $derived(!!f.q || f.kind !== 'all' || f.status !== 'all' || !!f.cls || f.garden);
  function reset() { f.q = ''; f.kind = 'all'; f.status = 'all'; f.cls = 0; f.garden = false; }

  // ── Подробности при наведении (и при переходе клавишей Tab) ──
  const W = 288;
  let hov = $state<{ h: House; x: number; y: number } | null>(null);
  let root: HTMLElement | undefined = $state();
  let popH = $state(0);
  let timer: ReturnType<typeof setTimeout> | undefined;
  function enter(e: Event, h: House) {
    const el = e.currentTarget as HTMLElement;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!root) return;
      const a = el.getBoundingClientRect(), b = root.getBoundingClientRect();
      const right = a.right - b.left + 10;
      hov = { h, x: right + W <= b.width ? right : Math.max(0, a.left - b.left - W - 10), y: a.top - b.top };
    }, hov ? 40 : 160);
  }
  function leave() { clearTimeout(timer); hov = null; }
  const popY = $derived(hov && root ? Math.max(0, Math.min(hov.y, root.clientHeight - popH - 8)) : 0);
  function scroll(e: Event) {
    leave();
    const t = e.currentTarget as HTMLElement;
    if (t.scrollTop + t.clientHeight > t.scrollHeight - 700 && shown < found.length) shown += STEP;
  }
  const owner = (h: House) => (h.free ? 'Государство' : h.owner || 'Не указан');
  const days = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'день' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'дня' : 'дней'}`;
</script>

{#snippet stars(n: number)}
  <span class="stars" role="img" aria-label="Класс: {n} из 4">{#each [1, 2, 3, 4] as i (i)}<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path class:on={i <= n} d="M12 2.8l2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.8 6.3 20l1.4-6.3L2.9 9.4l6.4-.7z" /></svg>{/each}</span>
{/snippet}

<div class="hs" bind:this={root}>
  <div class="top">
    <label class="find"><Icon name="search" size={16} /><input type="search" inputmode="numeric" placeholder="Номер дома, например 666" aria-label="Номер дома" bind:value={f.q} /></label>
    <div class="seg" role="group" aria-label="Что показывать">
      {#each [['all', 'Всё'], ['house', 'Дома'], ['flat', 'Квартиры']] as [k, t] (k)}<button class:on={f.kind === k} aria-pressed={f.kind === k} onclick={() => (f.kind = k as Filter['kind'])}>{t}</button>{/each}
    </div>
    <select aria-label="Порядок" bind:value={f.sort}><option value="id">По номеру</option><option value="cheap">Сначала дешёвые</option><option value="rich">Сначала дорогие</option></select>
  </div>
  <div class="top two">
    {#each [['free', 'Свободные', count.free], ['auction', 'На аукционе', count.auction], ['sale', 'Продаются', count.sale]] as const as [k, t, n] (k)}
      <button class="chip {k}" class:on={f.status === k} aria-pressed={f.status === k} onclick={() => (f.status = f.status === k ? 'all' : k)}><i></i>{t}<em>{n}</em></button>
    {/each}
    <button class="chip" class:on={f.garden} aria-pressed={f.garden} onclick={() => (f.garden = !f.garden)}>С участком</button>
    <span class="cls" role="group" aria-label="Класс">{#each [1, 2, 3, 4] as n (n)}<button class:on={f.cls === n} aria-pressed={f.cls === n} aria-label="Класс {n}" onclick={() => (f.cls = f.cls === n ? 0 : n)}>{n}<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 2.8l2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.8 6.3 20l1.4-6.3L2.9 9.4l6.4-.7z" /></svg></button>{/each}</span>
    {#if dirty}<button class="clr" onclick={reset}>Сбросить</button>{/if}
    <span class="upd">{found.length.toLocaleString('ru-RU')} шт.{#if time}, данные на {time}{/if}</span>
  </div>

  <div class="scroll" bind:this={box} onscroll={scroll}>
    {#if houses.status === 'error'}
      <div class="none"><b>Список не загрузился</b><p>Проверьте интернет и попробуйте снова.</p><button class="btn" onclick={() => houses.start()}>Загрузить снова</button></div>
    {:else if !houses.list.length}
      <div class="grid">{#each Array(12) as _, i (i)}<div class="card sk"></div>{/each}</div>
    {:else if !found.length}
      <div class="none"><b>Ничего не нашлось</b><p>Измените номер или уберите фильтры.</p><button class="btn" onclick={reset}>Сбросить фильтры</button></div>
    {:else}
      <div class="grid">
        {#each found.slice(0, shown) as h (h.id)}
          {@const s = statusOf(h)}
          <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
          <article class="card" class:act={hov?.h.id === h.id} tabindex="0" onpointerenter={(e) => enter(e, h)} onpointerleave={leave} onfocus={(e) => enter(e, h)} onblur={leave} aria-label="{h.floor ? 'Квартира' : 'Дом'} №{h.id}">
            <div class="ph">
              {#if h.image}<img src={h.image} alt="" loading="lazy" decoding="async" />{/if}
              <span class="num">#{h.id}</span>
              {#if s !== 'taken'}<span class="st {s}">{statusName(h)}</span>{/if}
            </div>
            <div class="in">
              <div class="pr"><b>{money(h.state)}</b>{@render stars(h.cls)}</div>
              <dl><dt>Владелец</dt><dd title={owner(h)}>{owner(h)}</dd><dt>Участок</dt><dd>{h.garden ? 'Есть' : 'Нет'}</dd></dl>
            </div>
          </article>
        {/each}
      </div>
    {/if}
  </div>

  {#if hov}
    {@const h = hov.h}{@const s = statusOf(h)}{@const m = mapPoint(h)}
    <div class="pop" style="left:{hov.x}px; top:{popY}px; width:{W}px" bind:clientHeight={popH} role="tooltip">
      <header><span class="kind">{h.floor ? 'Квартира' : 'Дом'} #{h.id}</span><span class="st {s}">{statusName(h)}</span></header>
      {#if h.auction}<div class="big auction"><small>Текущая ставка</small><b>{h.bid ? money(h.bid) : 'Ставок нет'}</b></div>
      {:else if h.sale}<div class="big sale"><small>Цена владельца</small><b>{money(h.sale)}</b></div>{/if}
      <dl>
        {#if h.auction && h.bidder}<dt>Лидер торгов</dt><dd>{h.bidder.replace(/_/g, ' ')}</dd>{/if}
        {#if h.sale && h.saleDays}<dt>Объявление</dt><dd>ещё {days(h.saleDays)}</dd>{/if}
        {#if !h.free}<dt>Семья</dt><dd>{h.family || 'Нет'}</dd>{/if}
        {#if h.floor}<dt>Этаж</dt><dd>{h.floor}</dd>{/if}
      </dl>
      <div class="map" role="img" aria-label="Место на карте" style="background-image:url({MAP}); background-position:{(W - 34) / 2 - m.x}px {75 - m.y}px"><i></i></div>
    </div>
  {/if}
</div>

<style>
  .hs { --free: #3ccf7a; --auc: #ffc300; --sal: #6bb6ff; position: relative; flex: 1; min-height: 0; height: 100%; display: flex; flex-direction: column; padding: 0 16px; }
  :global(section.gw) .hs { padding-top: 16px; }
  .top { display: flex; align-items: center; gap: 10px; flex-shrink: 0; padding-bottom: 10px; }
  .top.two { flex-wrap: wrap; gap: 8px; padding-bottom: 14px; }
  .find { flex: 1; min-width: 0; max-width: 420px; height: 40px; display: flex; align-items: center; gap: 10px; padding: 0 16px; border-radius: 99px; background: var(--surface); border: 1px solid var(--border); color: var(--text-muted); }
  .find:focus-within { border-color: var(--accent); }
  .find input { flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; outline: 0; background: none; color: var(--text); font: inherit; font-size: 14px; }
  .seg { display: flex; gap: 3px; padding: 3px; border-radius: 99px; background: var(--surface); border: 1px solid var(--border); }
  .seg button { height: 32px; padding: 0 14px; border: 0; border-radius: 99px; background: none; color: var(--text-dim); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
  .seg button.on { background: var(--accent); color: var(--on-accent); }
  select { margin-left: auto; height: 40px; padding: 0 14px; border-radius: 99px; background: var(--surface); border: 1px solid var(--border); color: var(--text); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
  .chip, .cls button { height: 32px; display: inline-flex; align-items: center; gap: 7px; padding: 0 13px; border-radius: 99px; background: var(--surface); border: 1px solid var(--border); color: var(--text-dim); font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; }
  .chip:hover, .cls button:hover { background: var(--surface-3); color: var(--text); }
  .chip i { width: 8px; height: 8px; border-radius: 50%; }
  .chip.free i { background: var(--free); } .chip.auction i { background: var(--auc); } .chip.sale i { background: var(--sal); }
  .chip em { font-style: normal; color: var(--text-muted); }
  .chip.on, .cls button.on { border-color: var(--accent); color: var(--text); background: rgba(255, 195, 0, 0.12); }
  .cls { display: inline-flex; gap: 4px; margin-left: 6px; }
  .cls button { gap: 3px; padding: 0 10px; } .cls path { fill: var(--accent); }
  .clr { border: 0; background: none; color: var(--accent); font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; }
  .upd { margin-left: auto; font-size: 12px; color: var(--text-muted); }

  .scroll { flex: 1; min-height: 0; overflow-y: auto; margin: 0 -8px; padding: 2px 8px 24px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(196px, 1fr)); gap: 12px; }
  .card { border-radius: 14px; overflow: hidden; background: var(--surface); border: 1px solid var(--border); outline: 0; }
  .card.act, .card:focus-visible { border-color: var(--accent); }
  .card.sk { height: 264px; opacity: 0.5; }
  .ph { position: relative; aspect-ratio: 4 / 3; background: var(--surface-2); }
  .ph::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, transparent 55%, rgba(0, 0, 0, 0.72)); }
  .ph img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .num { position: absolute; left: 12px; bottom: 7px; z-index: 1; font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: 24px; line-height: 1; color: #fff; }
  .st { display: inline-flex; align-items: center; height: 22px; padding: 0 9px; border-radius: 99px; font-size: 11px; font-weight: 800; background: #2a2a2e; color: #d6d5da; }
  .ph .st { position: absolute; right: 8px; top: 8px; z-index: 1; }
  .st.free { background: var(--free); color: #06210f; } .st.auction { background: var(--auc); color: #1a1400; } .st.sale { background: var(--sal); color: #041a2e; }
  .in { padding: 10px 12px 12px; }
  .pr { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .pr b { font-size: 15px; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .stars { display: inline-flex; gap: 1px; } .stars path { fill: rgba(255, 255, 255, 0.16); } .stars path.on { fill: var(--accent); }
  dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 10px; margin: 8px 0 0; font-size: 12.5px; }
  dt { color: var(--text-muted); } dd { margin: 0; text-align: right; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .pop { position: absolute; z-index: 30; padding: 16px; border-radius: 16px; background: #1c1c1f; border: 1px solid rgba(255, 255, 255, 0.12); box-shadow: 0 20px 50px rgba(0, 0, 0, 0.65); pointer-events: none; animation: in 0.12s ease-out; }
  @keyframes in { from { opacity: 0; } }
  .pop header { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .kind { font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: 18px; }
  .big { margin-top: 12px; padding: 10px 12px; border-radius: 11px; background: rgba(255, 195, 0, 0.12); }
  .big.sale { background: rgba(107, 182, 255, 0.13); }
  .big small { display: block; font-size: 12px; color: var(--text-dim); } .big b { font-size: 21px; font-weight: 800; font-variant-numeric: tabular-nums; }
  .pop dl { margin-top: 12px; gap: 8px 14px; font-size: 13px; }
  .map { position: relative; height: 150px; margin-top: 14px; border-radius: 11px; background-color: #1f1f21; background-size: 2048px; overflow: hidden; }
  .map::before { content: ''; position: absolute; inset: 0; background: inherit; filter: brightness(1.35); }
  .map i { position: absolute; left: 50%; top: 50%; width: 14px; height: 14px; margin: -7px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 3px #111, 0 0 0 9px rgba(255, 195, 0, 0.28); }
  .none { padding: 70px 0; text-align: center; } .none b { font-size: 17px; } .none p { margin: 6px 0 16px; color: var(--text-dim); }
  @media (prefers-reduced-motion: reduce) { .pop { animation: none; } }
</style>
