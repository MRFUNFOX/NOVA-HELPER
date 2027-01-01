<script lang="ts">
  import { flushSync, tick, untrack } from 'svelte';
  // Недвижимость: каталог домов и квартир с фото (просьба владельца 25.12.2026).
  // Вся информация — внутри фото (выбор владельца); при наведении вместо фото — место на карте и то, чего нет на карточке.
  import { EVERY, catalog, clearFilters, filters as f, houses, money, pick, reveal, statusName, statusOf, type House } from '../houses.svelte';
  import { markSeen } from '../newmark.svelte';
  import Icon from './Icon.svelte';
  import { LAND, WORLD, tileUrl, tilesFor, world } from '../housemap';
  import island from '../../assets/island.webp';
  /** at — номер дома, к которому пришли с карты; go — переход внутри вики */
  let { at = '', go }: { at?: string; go: (id: string) => void } = $props();
  markSeen('houses');
  $effect(() => {
    void untrack(() => houses.start());
    const t = setInterval(() => void houses.start(true), EVERY);
    return () => clearInterval(t);
  });

  const found = $derived(pick(houses.list, { ...f, q: catalog.q }));
  const STEP = 60;
  let shown = $state(STEP);
  /** С какой карточки начат показ: к дальнему дому прыгаем, не рисуя тысячи предыдущих. Кратно 4–7 колонкам, чтобы ряды не сбивались */
  const JUMP = 420;
  let head = $state(0);
  let box: HTMLElement | undefined = $state();
  // ── При наведении карточка увеличивается: фото, карта и подробности. Окошко лежит поверх сетки и не вылезает за её края ──
  /** На карте — «Карта штата» (владелец, 02.01.2027: карта одна, здесь только каталог) */
  function showOnMap(h: House) { leave(); go(`zones/${h.id}`); }
  // Пришли с карты двойным щелчком — показать этот дом в каталоге
  let lit = $state(0);
  let came = '', cameAt = 0;
  $effect(() => {
    const n = Number(at), h = n && houses.list.find((x) => x.id === n);
    if (!h || came === at) return;
    came = at; cameAt = performance.now();
    untrack(() => {
      catalog.q = ''; reveal(h);
      const i = found.indexOf(h); head = Math.floor(i / JUMP) * JUMP; shown = i + STEP;
      void tick().then(() => { root?.querySelector(`[data-id="${n}"]`)?.scrollIntoView({ block: 'center' }); lit = n; setTimeout(() => (lit = 0), 2600); });
    });
  });
  const W = 312, MH = 172, IS = { w: 44, h: 66 };
  let root: HTMLElement | undefined = $state();
  let big = $state<{ h: House; x: number; y: number; top: number; bx: number; by: number } | null>(null);
  let bigH = $state(0);
  let timer: ReturnType<typeof setTimeout> | undefined;
  function enter(e: Event, h: House) { const el = e.currentTarget as HTMLElement; open(h, el); }
  function open(h: House, el: HTMLElement) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!root || !el.isConnected) return;
      const a = el.getBoundingClientRect(), b = root.getBoundingClientRect(), c = (root.querySelector('.scroll') ?? root).getBoundingClientRect(), m = el.querySelector('.tm')!.getBoundingClientRect();
      // Кнопка карты в окошке — там же, где на карточке: не убегает из-под курсора
      big = { h, x: Math.max(16, Math.min(a.left - b.left + a.width / 2 - W / 2, b.width - W - 16)), y: a.top - b.top + a.height / 2, top: c.top - b.top, bx: m.left - b.left, by: m.top - b.top };
    }, big ? 40 : 110);
  }
  /** С карточки ушли на само окошко — оно остаётся */
  function out(e: PointerEvent) { if (!(e.relatedTarget as Element | null)?.closest?.('.zoom')) leave(); }
  function leave() { clearTimeout(timer); big = null; }
  const bigY = $derived(big && root ? Math.max(big.top, Math.min(big.y - bigH / 2, root.clientHeight - bigH - 10)) : 0);
  $effect(() => () => clearTimeout(timer));
  // Сменили фильтр — к началу списка. Обновились данные — остаёмся, где были
  let last = untrack(() => JSON.stringify(f) + catalog.q);
  $effect(() => { const v = JSON.stringify(f) + catalog.q; if (v === last) return; last = v; if (untrack(() => lit || (came && performance.now() - cameAt < 400))) return; shown = STEP; head = 0; leave(); if (box) box.scrollTop = 0; });
  const count = $derived.by(() => { const c = { all: houses.list.length, free: 0, taken: 0, family: 0, auction: 0, sale: 0 }; for (const h of houses.list) c[statusOf(h)]++; return c; });
  const time = $derived(houses.updated ? new Date(houses.updated).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '');
  function reset() { catalog.q = ''; clearFilters(); }
  function scroll(e: Event) {
    leave();
    const t = e.currentTarget as HTMLElement;
    if (t.scrollTop + t.clientHeight > t.scrollHeight - 700 && shown < found.length) shown += STEP;
    // Листают вверх — добавляем предыдущие и остаёмся на том же месте
    if (head && t.scrollTop < 700) { const was = t.scrollHeight, top = t.scrollTop; head = Math.max(0, head - JUMP); flushSync(); t.scrollTop = top + t.scrollHeight - was; }
  }
  const player = (h: House) => h.owner || 'Не указан';
  /** Кому принадлежит: семейный дом — семье, а не игроку, на которого он записан */
  const owner = (h: House) => (h.free ? 'Государство' : h.family ? `Семья ${h.family}` : player(h));
  const days = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'день' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'дня' : 'дней'}`;
  /** То, чего нет на карточке */
  function more(h: House): [string, string][] {
    const r: [string, string][] = [];
    if (h.auction) { r.push(['Текущая ставка', h.bid ? money(h.bid) : 'Нет']); if (h.bidder) r.push(['Лидер торгов', h.bidder.replace(/_/g, ' ')]); }
    else if (h.sale) { r.push(['Просят', money(h.sale)]); if (h.saleDays) r.push(['Объявление', `ещё ${days(h.saleDays)}`]); }
    if (h.family && !h.free) r.push(['Семья', h.family], ['Владелец', player(h)]);
    if (h.floor) r.push(['Этаж', String(h.floor)]);
    else r.push(['Участок', h.garden ? 'Есть' : 'Нет']);
    if (!h.free && h.days !== undefined) r.push([h.floor ? 'Оплачена на' : 'Оплачен на', `${h.days.toLocaleString('ru-RU')} д.`]);
    return r;
  }
</script>

{#snippet mapIcon()}<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="m2.500 5 5-2 5 2 5-2v12l-5 2-5-2-5 2zM7.500 3v12M12.500 5v12" /></svg>{/snippet}
{#snippet stars(n: number)}
  <span class="stars" role="img" aria-label="Класс {n} из 4">{#each Array(n) as _, i (i)}<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 2.8l2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.8 6.3 20l1.4-6.3L2.9 9.4l6.4-.7z" /></svg>{/each}</span>
{/snippet}
{#snippet empty()}
  {#if houses.status === 'error' && !houses.list.length}
    <div class="none"><b>Список не загрузился</b><p>Проверьте интернет и попробуйте снова.</p><button class="btn" onclick={() => houses.start(true)}>Загрузить снова</button></div>
  {:else if houses.list.length}
    <div class="none"><b>Ничего не нашлось</b><p>Проверьте номер, ник или семью. Возможно, мешают фильтры.</p><button class="btn" onclick={reset}>Сбросить фильтры</button></div>
  {:else}<div class="none"><p>Загружаем список…</p></div>{/if}
{/snippet}

<div class="hs" bind:this={root}>
  <div class="head"><h1>Недвижимость</h1><select aria-label="Сервер" class="srv" value={houses.server} onchange={(e) => houses.setServer(Number(e.currentTarget.value))}>{#each houses.servers as s (s.id)}<option value={s.id}>{s.name}</option>{/each}</select><span>{found.length < houses.list.length ? `${found.length.toLocaleString('ru-RU')} из ` : ''}{houses.list.length.toLocaleString('ru-RU')}</span>{#if time}<span class="upd">Обновлено {time}</span>{/if}</div>
  <div class="bar">
    <label class="find"><Icon name="search" size={16} /><input type="search" placeholder="Номер, ник или семья" aria-label="Номер дома, ник владельца или семья" bind:value={catalog.q} /></label>
    <select aria-label="Тип" class:set={f.kind !== 'all'} bind:value={f.kind}><option value="all">Дома и квартиры</option><option value="house">Дома</option><option value="flat">Квартиры</option></select>
    <select aria-label="Класс" class:set={f.cls > 0} bind:value={f.cls}><option value={0}>Любой класс</option>{#each [1, 2, 3, 4] as n (n)}<option value={n}>Класс {n}</option>{/each}</select>
    <label class="chk"><input type="checkbox" bind:checked={f.garden} />С участком</label>
    <select class="sort" aria-label="Порядок" bind:value={f.sort}><option value="id">По номеру</option><option value="cheap">Сначала дешёвые</option><option value="rich">Сначала дорогие</option></select>
  </div>
  <div class="tabs" role="group" aria-label="Статус">
    {#each [['all', 'Все'], ['free', 'Свободные'], ['taken', 'Занятые'], ['family', 'Семейные'], ['auction', 'Аукцион'], ['sale', 'Продаются']] as const as [k, t] (k)}
      <button class:on={f.status === k} aria-pressed={f.status === k} onclick={() => (f.status = k)}>{#if k !== 'all'}<i class="dot {k}"></i>{/if}{t}<span>{count[k].toLocaleString('ru-RU')}</span></button>
    {/each}
  </div>

  <div class="scroll" bind:this={box} onscroll={scroll}>
    <div class="tiles">
      {#each found.slice(head, shown) as h (h.id)}
        {@const s = statusOf(h)}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
        <article tabindex="0" data-id={h.id} class:lit={lit === h.id} aria-label="{h.floor ? 'Квартира' : 'Дом'} #{h.id}" onpointerenter={(e) => enter(e, h)} onpointerleave={out} onfocus={(e) => enter(e, h)} onblur={leave}>
          <img src={h.image} alt="" loading="lazy" decoding="async" />
          <div class="up"><span class={s}>{statusName(h)}</span></div>
          <button class="tm" aria-label="Показать на карте" title="Показать на карте" onclick={() => showOnMap(h)}>{@render mapIcon()}</button>
          <div class="cap">
            <div class="c1"><b>#{h.id}</b><b><small>Гос.</small> {money(h.state)}</b></div>
            <div class="c2"><span class="own" class:fam={h.family && !h.free} title={owner(h)}>{#if h.family && !h.free}<Icon name="users" size={15} />{/if}<span>{owner(h)}</span></span>{@render stars(h.cls)}</div>
          </div>
        </article>
      {/each}
    </div>
    {#if !found.length}{@render empty()}{/if}
  </div>

  {#if big}
    {@const h = big.h}{@const s = statusOf(h)}{@const m = world(h)}{@const k = IS.w / LAND.w}
    <div class="zoom" style="left:{big.x}px; top:{bigY}px; width:{W}px" bind:clientHeight={bigH} role="tooltip" onpointerleave={leave} onwheel={(e) => { if (box) box.scrollTop += e.deltaY; }}>
      <button class="tm" aria-label="Показать на карте" title="Показать на карте" style="left:{big.bx - big.x}px; top:{big.by - bigY}px; right:auto" onclick={() => showOnMap(h)}>{@render mapIcon()}</button>
      <div class="ban" style="height:{MH}px">
        <div class="tls">{#each tilesFor(m.x, m.y, W, MH, 0.22, 2) as t (`${t.z}-${t.x}-${t.y}`)}<img src={tileUrl(t.z, t.x, t.y)} alt="" style="left:{t.left}px; top:{t.top}px; width:{t.size + 0.5}px" />{/each}</div>
        <i class="pt" style="left:50%; top:50%"></i>
        <img class="ph" src={h.image} alt="" />
        <div class="isl" style="width:{IS.w}px; height:{IS.h}px"><img src={island} alt="" style="width:{WORLD * k}px; left:{-LAND.x * k}px; top:{-LAND.y * k}px" /><i class="pt sm" style="left:{(m.x - LAND.x) * k}px; top:{(m.y - LAND.y) * k}px"></i></div>
      </div>
      <div class="txt">
        <div class="c1"><b>{h.floor ? 'Квартира' : 'Дом'} #{h.id}</b><span class="stt {s}">{statusName(h)}</span></div>
        <dl><dt>Гос. цена</dt><dd>{money(h.state)}</dd><dt>Класс</dt><dd>{@render stars(h.cls)}</dd>{#if !(h.family && !h.free)}<dt>Владелец</dt><dd>{owner(h)}</dd>{/if}{#each more(h) as [k, t] (k)}<dt>{k}</dt><dd>{t}</dd>{/each}</dl>
      </div>
    </div>
  {/if}
</div>

<style>
  .hs { position: relative; --free: #ffffff; --auc: #ffc300; --sal: #0fe36b; flex: 1; min-height: 0; height: 100%; display: flex; flex-direction: column; padding: 0 16px; font-variant-numeric: tabular-nums; }
  .hs { --surface: var(--w-card); --surface-2: #1c1c1c; --text-muted: var(--w-mf); --text-dim: rgba(255, 255, 255, 0.78); }
  .head { display: flex; align-items: center; gap: 12px; margin: 0 4px 12px; } .head h1 { margin: 0; font-size: 26px; font-weight: 700; line-height: 1.1; } .head span { font-size: 12.5px; color: var(--w-mf); } .head .upd { margin-left: auto; }
  .bar { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
  .find, select, .chk { height: 38px; display: flex; align-items: center; border-radius: 99px; background: var(--surface); border: 1px solid var(--border); color: var(--text-dim); font: inherit; font-size: 13px; font-weight: 500; }
  .find { flex: 0 1 236px; min-width: 150px; gap: 9px; padding: 0 12px; color: var(--text-muted); }
  .find:focus-within, select:focus-visible { border-color: var(--accent); outline: 0; }
  .find input { flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; outline: 0; background: none; color: var(--text); font: inherit; font-size: 14px; }
  select { padding: 0 32px 0 13px; cursor: pointer; appearance: none; background: var(--surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' fill='none' stroke='%2388878e' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m2 3.5 3 3 3-3'/%3E%3C/svg%3E") no-repeat right 13px center; }
  select option { background: #1c1c1f; color: #f2f1ee; }
  select:hover, select.set { color: var(--text); } select.set { border-color: rgba(255, 195, 0, 0.55); }
  .sort { margin-left: auto; }
  .srv { height: 30px; padding: 0 28px 0 12px; background-position: right 11px center; color: var(--text); font-weight: 600; }
  .bar select, .chk { flex: none; white-space: nowrap; }
  .chk { gap: 9px; padding: 0 14px 0 12px; cursor: pointer; }
  .chk input { appearance: none; width: 16px; height: 16px; margin: 0; border-radius: 5px; border: 1.5px solid var(--text-muted); display: grid; place-items: center; cursor: pointer; }
  .chk input:checked { border-color: var(--accent); background: var(--accent) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' fill='none' stroke='%231a1400' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m2.5 6.2 2.4 2.4 4.6-5'/%3E%3C/svg%3E") center / 12px no-repeat; }
  .chk:has(:checked) { color: var(--text); } .chk input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .tabs { display: flex; align-items: center; gap: 20px; flex-shrink: 0; margin: 10px 0 16px; border-bottom: 1px solid var(--border); }
  .tabs button { flex: none; height: 40px; padding: 0; margin-bottom: -1px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--text-dim); font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; }
  .tabs button span { margin-left: 7px; font-size: 12px; font-weight: 500; color: var(--text-muted); }
  .tabs button:hover { color: var(--text); } .tabs button.on { color: var(--text); border-color: var(--accent); }
  .scroll { overflow-anchor: none; flex: 1; min-width: 0; min-height: 0; overflow-y: auto; margin: 0 -8px; padding: 2px 8px 28px; }
  .stars { display: inline-flex; gap: 1px; flex: none; } .stars path { fill: var(--accent); }
  .taken { color: #ff2b3d; } .family { color: #a24dff; } .free { color: var(--free); } .auction { color: var(--auc); } .sale { color: var(--sal); }

  @keyframes grow { from { opacity: 0; transform: scale(0.72); } }
  dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 10px; margin: 0; font-size: 12.5px; }
  dt { color: var(--text-muted); } dd { margin: 0; text-align: right; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .zoom { position: absolute; z-index: 30; border-radius: 20px; overflow: hidden; background: #18181a; border: 1px solid rgba(255, 255, 255, 0.14); box-shadow: 0 24px 60px rgba(0, 0, 0, 0.75); animation: grow 0.16s cubic-bezier(0.22, 1, 0.36, 1); }
  .ban { position: relative; overflow: hidden; background: #1f1f1f; } .tls { position: absolute; inset: 0; filter: brightness(1.08) contrast(1.2); } .tls img { position: absolute; }
  .pt { position: absolute; width: 13px; height: 13px; border-radius: 50%; transform: translate(-50%, -50%); background: var(--accent); box-shadow: 0 0 0 3px #141416, 0 0 0 9px rgba(255, 195, 0, 0.25); } .pt.sm { width: 7px; height: 7px; box-shadow: 0 0 0 2px #141416; }
  .ph { position: absolute; left: 10px; bottom: 10px; width: 90px; height: 90px; object-fit: cover; border-radius: 12px; box-shadow: 0 0 0 2px #18181a; }
  .isl { position: absolute; right: 10px; bottom: 10px; border-radius: 12px; overflow: hidden; background: #111113; box-shadow: 0 0 0 2px #18181a; } .isl img { position: absolute; max-width: none; opacity: 0.32; }
  .stt { font-size: 13px; font-weight: 600; }
  .txt { padding: 14px 16px 16px; } .zoom .c1 b { font-size: 18px; } .zoom dl { margin-top: 10px; gap: 7px 14px; font-size: 13.5px; } .zoom dt { color: rgba(255, 255, 255, 0.62); }

  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(204px, 1fr)); gap: 10px; }
  .tiles article { content-visibility: auto; transition: box-shadow 0.3s; position: relative; aspect-ratio: 1; border-radius: 16px; overflow: hidden; background: var(--surface-2); }
  .tiles article:focus-visible { box-shadow: 0 0 0 2px var(--accent); }
  .tiles img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .tm { position: absolute; z-index: 1; right: 9px; top: 9px; width: 34px; height: 34px; padding: 0; display: grid; place-items: center; border: 0; border-radius: 50%; background: rgba(12, 12, 13, 0.88); color: #fff; cursor: pointer; } .tm:hover { background: var(--accent); color: var(--on-accent); } .tm:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .zoom .tm { background: var(--accent); color: var(--on-accent); } .zoom .tm:hover { filter: brightness(1.1); }
  article.lit { box-shadow: 0 0 0 3px var(--accent); }
  .cap { position: absolute; inset: auto 0 0; padding: 52px 13px 12px; background: linear-gradient(transparent, rgba(8, 8, 9, 0.62) 38%, rgba(8, 8, 9, 0.92) 74%); }
  .dot { display: inline-block; width: 8px; height: 8px; margin-right: 7px; border-radius: 50%; background: currentColor; vertical-align: 1px; }
  .c1, .c2 { display: flex; align-items: center; justify-content: space-between; gap: 8px; } .c1 { gap: 4px; } .c1 small { font-size: 11.5px; font-weight: 500; color: rgba(255, 255, 255, 0.78); } .c1 b { font-size: 15px; font-weight: 700; line-height: 1.25; white-space: nowrap; } .c2 { margin-top: 3px; font-size: 13px; color: rgba(255, 255, 255, 0.86); }
  .own { display: flex; align-items: center; gap: 6px; min-width: 0; } .own span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .fam { font-weight: 600; color: #fff; }
  .up { position: absolute; inset: 9px 9px auto; display: flex; gap: 5px; } .up span { padding: 6px 9px; border-radius: 99px; background: rgba(12, 12, 13, 0.88); font-size: 11.5px; font-weight: 600; line-height: 1; }
  .none { padding: 70px 0; text-align: center; } .none b { font-size: 16px; } .none p { margin: 6px 0 16px; color: var(--text-dim); }
  @media (prefers-reduced-motion: reduce) { .zoom { animation: none; } }
</style>
