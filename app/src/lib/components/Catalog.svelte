<script lang="ts">
  import { untrack } from 'svelte';
  // Недвижимость: каталог домов и квартир с фото (просьба владельца 25.12.2026).
  // Вся информация — внутри фото (выбор владельца); при наведении вместо фото — место на карте и то, чего нет на карточке.
  import { EVERY, houses, money, pick, statusName, statusOf, type Filter, type House } from '../houses.svelte';
  import { markSeen } from '../newmark.svelte';
  import Icon from './Icon.svelte';
  import EstateFilters from './EstateFilters.svelte';
  import spots from '../places.json';
  import { blipIn } from '../blips';
  import { LAND, WORLD, tileUrl, tilesFor, world } from '../housemap';
  import island from '../../assets/island.webp';
  /** f.q — общий поиск раздела; показать дом или бизнес на карте */
  let { f = $bindable(), onhome, onbiz }: { f: Filter; onhome: (h: House) => void; onbiz: (id: number) => void } = $props();
  markSeen('houses');
  let what = $state<'home' | 'biz'>('home');
  interface Biz { id: number; type: string; name: string; price: number; fam: boolean }
  const all: Biz[] = (Object.values(spots).flat() as unknown as [number, number, string, string, number, number, number][]).filter((p) => p[4]).map((p) => ({ type: p[2], name: p[3], id: p[4], price: p[5], fam: !!p[6] })).sort((a, b) => a.id - b.id);
  const types = [...new Set(all.map((b) => b.type))].sort((a, b) => a.localeCompare(b, 'ru'));
  let type = $state('');
  const shops = $derived.by(() => { const t = f.q.trim().toLowerCase(); return all.filter((b) => (!type || b.type === type) && (!t || `${b.type} ${b.name} ${houses.biz.get(b.id)?.owner ?? ''}`.toLowerCase().includes(t))); });
  $effect(() => {
    void untrack(() => houses.start());
    const t = setInterval(() => void houses.start(true), EVERY);
    return () => clearInterval(t);
  });

  const found = $derived(pick(houses.list, { ...f }));
  const STEP = 60;
  let shown = $state(STEP);
  let box: HTMLElement | undefined = $state();
  // ── При наведении карточка увеличивается: фото, карта и подробности. Окошко лежит поверх сетки и не вылезает за её края ──
  function showOnMap(h: House) { leave(); onhome(h); }
  const W = 312, MH = 172, IS = { w: 60, h: 90 };
  let root: HTMLElement | undefined = $state();
  let big = $state<{ h: House; x: number; y: number; top: number } | null>(null);
  let bigH = $state(0);
  let timer: ReturnType<typeof setTimeout> | undefined;
  function enter(e: Event, h: House) { const el = e.currentTarget as HTMLElement; open(h, () => (el.isConnected ? el.getBoundingClientRect() : null)); }
  /** aside — окошко рядом с точкой, а не поверх неё */
  function open(h: House, rect: () => DOMRect | null, aside = false) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const a = rect();
      if (!root || !a) return;
      const b = root.getBoundingClientRect(), c = (root.querySelector('.scroll, .hm') ?? root).getBoundingClientRect();
      big = { h, x: aside ? (a.right - b.left + W + 24 < b.width ? a.right - b.left + 8 : a.left - b.left - W - 8) : Math.max(16, Math.min(a.left - b.left + a.width / 2 - W / 2, b.width - W - 16)), y: a.top - b.top + a.height / 2, top: c.top - b.top };
    }, big ? 40 : 110);
  }
  function leave() { clearTimeout(timer); big = null; }
  const bigY = $derived(big && root ? Math.max(big.top, Math.min(big.y - bigH / 2, root.clientHeight - bigH - 10)) : 0);
  $effect(() => () => clearTimeout(timer));
  // Сменили фильтр — к началу списка. Обновились данные — остаёмся, где были
  $effect(() => { void JSON.stringify(f); shown = STEP; leave(); if (box) box.scrollTop = 0; });
  function reset() { f.q = ''; f.kind = 'all'; f.status = 'all'; f.cls = 0; f.garden = false; }
  function scroll(e: Event) {
    leave();
    const t = e.currentTarget as HTMLElement;
    if (t.scrollTop + t.clientHeight > t.scrollHeight - 700 && shown < found.length) shown += STEP;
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
  <div class="row">
    <div class="sg2" role="group" aria-label="Что в каталоге"><button class:on={what === 'home'} aria-pressed={what === 'home'} onclick={() => (what = 'home')}>Дома и квартиры<em>{houses.list.length.toLocaleString('ru-RU')}</em></button><button class:on={what === 'biz'} aria-pressed={what === 'biz'} onclick={() => { leave(); what = 'biz'; }}>Бизнесы<em>{all.length}</em></button></div>
    {#if what === 'biz'}<select class="ty" aria-label="Вид бизнеса" bind:value={type}><option value="">Все виды</option>{#each types as t (t)}<option value={t}>{t}</option>{/each}</select>{:else}<select class="so" aria-label="Порядок" bind:value={f.sort}><option value="id">По номеру</option><option value="cheap">Сначала дешёвые</option><option value="rich">Сначала дорогие</option></select>{/if}
  </div>
  {#if what === 'home'}<div class="row"><EstateFilters bind:f /></div>{/if}
  {#if what === 'biz'}
    <div class="scroll"><div class="tiles">{#each shops as p (p.id)}{@const o = houses.biz.get(p.id)}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <article tabindex="0" aria-label="{p.type} №{p.id}" onclick={() => onbiz(p.id)} onkeydown={(e) => { if (e.key === 'Enter') onbiz(p.id); }}>
        <img src="https://cdn.nova-gamecloud.com/images/statistic/{p.fam ? 'family_' : ''}biz/{p.id}.png" alt="" loading="lazy" decoding="async" />
        <div class="up"><span class="bt"><canvas use:blipIn={p.type}></canvas>{p.type}</span></div>
        <div class="cap"><div class="c1"><b class="nm">{p.name === 'ATM' ? `Банкомат №${p.id}` : p.name}</b></div><div class="c2"><span class="own"><span>{o ? (o.free ? 'Свободен' : o.owner) : '…'}</span></span><b>{money(p.price)}</b></div></div>
      </article>{/each}</div>{#if !shops.length}<div class="none"><b>Ничего не нашлось</b></div>{/if}</div>
  {:else}
  <div class="scroll" bind:this={box} onscroll={scroll}>
    <div class="tiles">
      {#each found.slice(0, shown) as h (h.id)}
        {@const s = statusOf(h)}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
        <article tabindex="0" aria-label="{h.floor ? 'Квартира' : 'Дом'} #{h.id}" onpointerenter={(e) => enter(e, h)} onpointerleave={leave} onfocus={(e) => enter(e, h)} onblur={leave} onclick={() => showOnMap(h)} onkeydown={(e) => { if (e.key === 'Enter') showOnMap(h); }}>
          <img src={h.image} alt="" loading="lazy" decoding="async" />
          <div class="up"><span class={s}>{statusName(h)}</span></div>
          <div class="cap">
            <div class="c1"><b>#{h.id}</b><b><small>Гос.</small> {money(h.state)}</b></div>
            <div class="c2"><span class="own" class:fam={h.family && !h.free} title={owner(h)}>{#if h.family && !h.free}<Icon name="users" size={15} />{/if}<span>{owner(h)}</span></span>{@render stars(h.cls)}</div>
          </div>
        </article>
      {/each}
    </div>
    {#if !found.length}{@render empty()}{/if}
  </div>
  {/if}

  {#if big}
    {@const h = big.h}{@const s = statusOf(h)}{@const m = world(h)}{@const k = IS.w / LAND.w}
    <div class="zoom" style="left:{big.x}px; top:{bigY}px; width:{W}px" bind:clientHeight={bigH} role="tooltip">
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
  .so { margin-left: auto; } .row { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; } .sg2 { display: flex; gap: 2px; padding: 3px; border-radius: 99px; background: var(--surface); border: 1px solid var(--border); } .sg2 button { height: 30px; padding: 0 14px; border: 0; border-radius: 99px; background: none; color: rgba(255, 255, 255, 0.8); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; } .sg2 em { margin-left: 7px; font-style: normal; font-weight: 500; opacity: 0.65; } .sg2 button.on { background: rgba(255, 255, 255, 0.13); color: #fff; }
  .up .bt { display: flex; align-items: center; gap: 6px; padding: 4px 10px 4px 6px; } .bt canvas { width: 22px; height: 22px; margin: -2px; } .nm { overflow: hidden; text-overflow: ellipsis; } .c2 > b { font-weight: 600; flex: none; }
  .hs { position: relative; --free: #ffffff; --auc: #ffc300; --sal: #0fe36b; flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 0; font-variant-numeric: tabular-nums; }
  .hs { --surface: var(--w-card); --surface-2: #1c1c1c; --text-muted: var(--w-mf); --text-dim: rgba(255, 255, 255, 0.78); }
  select { height: 38px; border-radius: 99px; border: 1px solid var(--border); color: var(--text-dim); font: inherit; font-size: 13px; font-weight: 500; padding: 0 32px 0 13px; cursor: pointer; appearance: none; background: var(--surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' fill='none' stroke='%2388878e' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m2 3.5 3 3 3-3'/%3E%3C/svg%3E") no-repeat right 13px center; }
  select option { background: #1c1c1f; color: #f2f1ee; }
  select:hover { color: var(--text); }
  .scroll { flex: 1; min-width: 0; min-height: 0; overflow-y: auto; margin: 0 -8px; padding: 2px 8px 28px; }
  .stars { display: inline-flex; gap: 1px; flex: none; } .stars path { fill: var(--accent); }
  .taken { color: #ff2b3d; } .family { color: #a24dff; } .free { color: var(--free); } .auction { color: var(--auc); } .sale { color: var(--sal); }

  @keyframes grow { from { opacity: 0; transform: scale(0.72); } }
  dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 10px; margin: 0; font-size: 12.5px; }
  dt { color: var(--text-muted); } dd { margin: 0; text-align: right; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .zoom { position: absolute; z-index: 30; border-radius: 20px; overflow: hidden; background: #18181a; border: 1px solid rgba(255, 255, 255, 0.14); box-shadow: 0 24px 60px rgba(0, 0, 0, 0.75); pointer-events: none; animation: grow 0.16s cubic-bezier(0.22, 1, 0.36, 1); }
  .ban { position: relative; overflow: hidden; background: #1f1f1f; } .tls { position: absolute; inset: 0; filter: brightness(1.08) contrast(1.2); } .tls img { position: absolute; }
  .pt { position: absolute; width: 13px; height: 13px; border-radius: 50%; transform: translate(-50%, -50%); background: var(--accent); box-shadow: 0 0 0 3px #141416, 0 0 0 9px rgba(255, 195, 0, 0.25); } .pt.sm { width: 7px; height: 7px; box-shadow: 0 0 0 2px #141416; }
  .ph { position: absolute; left: 10px; bottom: 10px; width: 90px; height: 90px; object-fit: cover; border-radius: 12px; box-shadow: 0 0 0 2px #18181a; }
  .isl { position: absolute; right: 10px; bottom: 10px; border-radius: 12px; overflow: hidden; background: #111113; box-shadow: 0 0 0 2px #18181a; } .isl img { position: absolute; max-width: none; opacity: 0.32; }
  .stt { font-size: 13px; font-weight: 600; }
  .txt { padding: 14px 16px 16px; } .zoom .c1 b { font-size: 18px; } .zoom dl { margin-top: 10px; gap: 7px 14px; font-size: 13.5px; } .zoom dt { color: rgba(255, 255, 255, 0.62); }

  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(204px, 1fr)); gap: 10px; }
  .tiles article { cursor: pointer; position: relative; aspect-ratio: 1; border-radius: 16px; overflow: hidden; background: var(--surface-2); }
  .tiles article:focus-visible { box-shadow: 0 0 0 2px var(--accent); }
  .tiles img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .cap { position: absolute; inset: auto 0 0; padding: 52px 13px 12px; background: linear-gradient(transparent, rgba(8, 8, 9, 0.62) 38%, rgba(8, 8, 9, 0.92) 74%); }
  .dot { display: inline-block; width: 8px; height: 8px; margin-right: 7px; border-radius: 50%; background: currentColor; vertical-align: 1px; }
  .c1, .c2 { display: flex; align-items: center; justify-content: space-between; gap: 8px; } .c1 { gap: 4px; } .c1 small { font-size: 11.5px; font-weight: 500; color: rgba(255, 255, 255, 0.78); } .c1 b { font-size: 15px; font-weight: 700; line-height: 1.25; white-space: nowrap; } .c2 { margin-top: 3px; font-size: 13px; color: rgba(255, 255, 255, 0.86); }
  .own { display: flex; align-items: center; gap: 6px; min-width: 0; } .own span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .fam { font-weight: 600; color: #fff; }
  .up { position: absolute; inset: 9px 9px auto; display: flex; gap: 5px; } .up span { padding: 6px 9px; border-radius: 99px; background: rgba(12, 12, 13, 0.88); font-size: 11.5px; font-weight: 600; line-height: 1; }
  .none { padding: 70px 0; text-align: center; } .none b { font-size: 16px; } .none p { margin: 6px 0 16px; color: var(--text-dim); }
  @media (prefers-reduced-motion: reduce) { .zoom { animation: none; } }
</style>
