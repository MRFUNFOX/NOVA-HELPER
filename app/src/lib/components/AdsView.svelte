<script lang="ts">
  // Объявления: баннер для Discord (продажа, покупка, аренда, обмен) + готовая строка для объявления в игре.
  // МАКЕТ 19.12.2026 — состояние пока не сохраняется и картинка не выгружается; сначала утверждаем вид.
  import '../calc-look.css';
  import type { Thing } from '../catalogPick';
  import CatalogModal from './CatalogModal.svelte';

  type Mode = 'sell' | 'buy' | 'rent' | 'swap';
  type Extra = 'mine' | 'yours' | 'none';
  const PARTS = [
    { k: 'engine', n: 'Двигатель', s: 'ДВС' },
    { k: 'brakes', n: 'Тормоза', s: 'ТРМ' },
    { k: 'susp', n: 'Подвеска', s: 'ПДВ' },
    { k: 'trans', n: 'Трансмиссия', s: 'КПП' },
    { k: 'tires', n: 'Покрышки', s: 'ШИН' },
  ] as const;
  type PartKey = (typeof PARTS)[number]['k'];
  interface Cell {
    id: number; mode: Mode; price: number; haggle: boolean; item: Thing | null;
    ft: boolean; parts: Record<PartKey, number>; radar: boolean;
    give: Thing[]; want: Thing[]; extra: Extra; extraSum: number;
  }
  const MODE: Record<Mode, string> = { sell: 'Продам', buy: 'Куплю', rent: 'Сдам в аренду', swap: 'Обмен' };
  const MODE_TAB: Record<Mode, string> = { sell: 'Продам', buy: 'Куплю', rent: 'Аренда', swap: 'Обмен' };
  const SERVERS = ['Horizon', 'Mirage', 'New Era'];
  const ACCENTS = ['#ffc300', '#ff5a5a', '#3ddc84', '#4aa8ff', '#b47cff', '#ffffff'];
  const CARD_BG = ['tri', 'glow', 'lines', 'plain'] as const;
  const BACK_BG = ['dark', 'tri', 'glow', 'grid'] as const;

  const noParts = (): Record<PartKey, number> => ({ engine: 0, brakes: 0, susp: 0, trans: 0, tires: 0 });
  let seq = 3;
  let cells = $state<Cell[]>([
    { id: 1, mode: 'sell', price: 6500000, haggle: true, item: null, ft: false, parts: { engine: 4, brakes: 3, susp: 0, trans: 2, tires: 0 }, radar: true, give: [], want: [], extra: 'none', extraSum: 0 },
    { id: 2, mode: 'buy', price: 150000, haggle: false, item: null, ft: false, parts: noParts(), radar: false, give: [], want: [], extra: 'none', extraSum: 0 },
  ]);
  let server = $state('Horizon');
  let nick = $state('Alastor Warren');
  let phone = $state('333-00-33');
  let discord = $state('');
  let show = $state({ nick: true, phone: true, discord: false });
  let accent = $state(ACCENTS[0]);
  let cardBg = $state<(typeof CARD_BG)[number]>('tri');
  let backBg = $state<(typeof BACK_BG)[number]>('dark');
  let size = $state<'1080' | '1440' | '4k'>('1080');

  // Выбор вещи из каталога: для какой ячейки и куда (лот, «отдаю», «хочу»)
  let pickFor = $state<{ id: number; slot: 'item' | 'give' | 'want' } | null>(null);
  function picked(t: Thing) {
    const c = cells.find((x) => x.id === pickFor?.id);
    if (c && pickFor) {
      if (pickFor.slot === 'item') { c.item = t; if (t.group !== 'vehicles') { c.ft = false; c.parts = noParts(); c.radar = false; if (c.mode === 'rent') c.mode = 'sell'; } }
      else c[pickFor.slot] = [...c[pickFor.slot], t];
    }
    pickFor = null;
  }
  const isCar = (c: Cell) => c.item?.group === 'vehicles';
  function addCell() { cells.push({ id: seq++, mode: 'sell', price: 0, haggle: false, item: null, ft: false, parts: noParts(), radar: false, give: [], want: [], extra: 'none', extraSum: 0 }); }
  function cyclePart(c: Cell, k: PartKey) { c.parts[k] = (c.parts[k] + 1) % 5; }
  const money = (n: number) => `$${n.toLocaleString('ru-RU').replace(/\u00a0/g, ' ')}`;
  const lvl = (n: number) => (n === 0 ? 'сток' : `${n} ур.`);

  // Строка для объявления в игре
  function lineOf(c: Cell): string {
    if (c.mode === 'swap') {
      const g = c.give.map((t) => `«${t.n}»`).join(', ') || '…';
      const w = c.want.map((t) => `«${t.n}»`).join(', ') || '…';
      const ex = c.extra === 'mine' ? ` + моя доплата ${money(c.extraSum)}` : c.extra === 'yours' ? ` + ваша доплата ${money(c.extraSum)}` : '';
      return `Обменяю ${g} на ${w}${ex}`;
    }
    const name = c.item ? `«${c.item.n}»` : '«…»';
    const tags = !isCar(c) ? '' : c.ft ? ' [F/T]' : PARTS.filter((p) => c.parts[p.k] > 0).map((p) => ` [${p.n} ${c.parts[p.k]}]`).join('');
    const radar = isCar(c) && c.radar ? ' [Антирадар]' : '';
    const price = c.price ? `. ${c.mode === 'buy' ? 'Бюджет' : c.mode === 'rent' ? 'Цена в сутки' : 'Цена'}: ${money(c.price)}` : '';
    return `${MODE[c.mode]} ${name}${tags}${radar}${price}${c.haggle ? ', торг' : ''}`;
  }
  let copied = $state(false);
  async function copyText() {
    try { await navigator.clipboard.writeText(cells.map(lineOf).join('\n')); copied = true; setTimeout(() => (copied = false), 1500); } catch { /* макет */ }
  }
</script>

<div class="ads">
  <div class="cols">
    <!-- ── Редактор ── -->
    <div class="ed">
      <section class="hero">
        <div class="hrow">
          <div><b class="ht">Объявления</b><span class="hs">Баннер для Discord и строка для объявления в игре</span></div>
        </div>
        <div class="grid3">
          <label class="fld"><span>Сервер</span>
            <span class="seg">{#each SERVERS as s (s)}<button class:on={server === s} onclick={() => (server = s)}>{s}</button>{/each}</span>
          </label>
        </div>
        <div class="grid3">
          {#each [{ k: 'nick', n: 'Ник в игре', ph: 'Имя Фамилия' }, { k: 'phone', n: 'Телефон в игре', ph: '000-00-00' }, { k: 'discord', n: 'Discord', ph: 'ник' }] as const as f (f.k)}
            <div class="fld box" class:off={!show[f.k]}>
              <span class="lab">{f.n}<button class="sw" class:on={show[f.k]} role="switch" aria-checked={show[f.k]} aria-label="Показывать на баннере" onclick={() => (show[f.k] = !show[f.k])}><i></i></button></span>
              {#if f.k === 'nick'}<input bind:value={nick} placeholder={f.ph} />{:else if f.k === 'phone'}<input bind:value={phone} placeholder={f.ph} />{:else}<input bind:value={discord} placeholder={f.ph} />{/if}
            </div>
          {/each}
        </div>
      </section>

      <section class="blk">
        <h3>Оформление</h3>
        <div class="drow"><span>Акцент</span><span class="dots">{#each ACCENTS as a (a)}<button class="dot" class:on={accent === a} style="--c: {a}" aria-label="Цвет {a}" onclick={() => (accent = a)}></button>{/each}</span></div>
        <div class="drow"><span>Фон карточек</span><span class="sw4">{#each CARD_BG as b (b)}<button class="bgp {b}" class:on={cardBg === b} style="--a: {accent}" aria-label="Фон {b}" onclick={() => (cardBg = b)}></button>{/each}</span></div>
        <div class="drow"><span>Фон баннера</span><span class="sw4">{#each BACK_BG as b (b)}<button class="bgp back {b}" class:on={backBg === b} style="--a: {accent}" aria-label="Фон {b}" onclick={() => (backBg = b)}></button>{/each}</span></div>
      </section>

      <section class="blk">
        <h3>Лоты <i class="cnt">{cells.length}</i></h3>
        {#each cells as c, i (c.id)}
          <div class="cell">
            <div class="crow">
              <b class="num">#{i + 1}</b>
              <span class="seg sm">{#each ['sell', 'buy', 'rent', 'swap'] as const as m (m)}{#if m !== 'rent' || !c.item || isCar(c)}<button class:on={c.mode === m} onclick={() => (c.mode = m)}>{MODE_TAB[m]}</button>{/if}{/each}</span>
              <span class="grow"></span>
              {#if c.mode !== 'swap'}<button class="chip" class:on={c.haggle} onclick={() => (c.haggle = !c.haggle)}>Торг</button>{/if}
              <button class="ib" aria-label="Удалить лот" onclick={() => cells.splice(i, 1)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3" /></svg></button>
            </div>
            {#if c.mode === 'swap'}
              <span class="seg sm wide">{#each [['mine', 'С моей доплатой'], ['yours', 'С вашей доплатой'], ['none', 'Без доплаты']] as const as [k, n] (k)}<button class:on={c.extra === k} onclick={() => (c.extra = k)}>{n}</button>{/each}</span>
              {#if c.extra !== 'none'}<label class="price"><span>Доплата</span><input type="number" min="0" step="10000" bind:value={c.extraSum} /></label>{/if}
              <div class="swap">
                {#each [['give', 'Отдаю'], ['want', 'Хочу']] as const as [slot, n] (slot)}
                  <div class="side"><span class="lab">{n}</span>
                    {#each c[slot] as t, j (t.r + j)}<div class="mini"><img src={t.img} alt="" /><span>{t.n}</span><button class="ib" aria-label="Убрать" onclick={() => c[slot].splice(j, 1)}>×</button></div>{/each}
                    <button class="add" onclick={() => (pickFor = { id: c.id, slot })}>+ Выбрать</button>
                  </div>
                {/each}
              </div>
            {:else}
              <div class="lot">
                <button class="thing" onclick={() => (pickFor = { id: c.id, slot: 'item' })}>
                  {#if c.item}<img src={c.item.img} alt="" /><span><b>{c.item.n}</b><small>{c.item.sub}</small></span>
                  {:else}<span class="ph">+</span><span><b>Выбрать из каталога</b><small>Транспорт, предметы, одежда, тюнинг…</small></span>{/if}
                </button>
                <label class="price"><span>{c.mode === 'buy' ? 'Бюджет' : c.mode === 'rent' ? 'За сутки' : 'Цена'}</span><input type="number" min="0" step="10000" bind:value={c.price} /></label>
              </div>
              {#if isCar(c) || !c.item}
                <div class="parts" class:dim={!isCar(c)}>
                  <button class="chip" class:on={c.ft} onclick={() => (c.ft = !c.ft)}>F/T</button>
                  {#each PARTS as p (p.k)}
                    <button class="part" class:on={!c.ft && c.parts[p.k] > 0} disabled={c.ft} onclick={() => cyclePart(c, p.k)} title="Нажмите, чтобы сменить уровень">
                      {p.n}<i>{c.ft ? '4' : lvl(c.parts[p.k])}</i>
                    </button>
                  {/each}
                  <button class="chip" class:on={c.radar} onclick={() => (c.radar = !c.radar)}>Антирадар</button>
                </div>
                {#if !c.item}<p class="hint">Детали появятся, когда выберете машину</p>{/if}
              {/if}
            {/if}
          </div>
        {/each}
        <button class="addcell" onclick={addCell}><b>+</b> Добавить лот</button>
      </section>
    </div>

    <!-- ── Баннер ── -->
    <div class="pv">
      <div class="pvbar">
        <span class="seg sm">{#each [['1080', '1080p'], ['1440', '1440p'], ['4k', '4K']] as const as [k, n] (k)}<button class:on={size === k} onclick={() => (size = k)}>{n}</button>{/each}</span>
        <span class="grow"></span>
        <button class="cta" style="background:#ffc300;color:#111">Скопировать картинку</button>
        <button class="cta ghost" onclick={copyText}>{copied ? 'Скопировано' : 'Текст для игры'}</button>
      </div>
      <div class="stage">
        <div class="banner {backBg}" style="--a: {accent}">
          <div class="bhead">
            <span class="srv"><b>NOVA</b>{server}</span>
            {#if show.nick && nick}<span class="ct"><small>Ник</small>{nick}</span>{/if}
            {#if show.phone && phone}<span class="ct"><small>Телефон</small>{phone}</span>{/if}
            {#if show.discord && discord}<span class="ct"><small>Discord</small>{discord}</span>{/if}
          </div>
          <div class="bgrid">
            {#each cells as c, i (c.id)}
              <div class="bc {cardBg}" class:span={c.mode === 'swap'}>
                <div class="btop"><i>#{i + 1}</i><b class="bm m-{c.mode}">{c.mode === 'swap' ? (c.extra === 'mine' ? 'Обмен + моя доплата' : c.extra === 'yours' ? 'Обмен + ваша доплата' : 'Обмен') : MODE[c.mode]}</b>{#if c.haggle && c.mode !== 'swap'}<em>торг</em>{/if}</div>
                {#if c.mode === 'swap'}
                  <div class="bswap">
                    <div>{#each c.give.length ? c.give : [null] as t, j (j)}<div class="bimg">{#if t}<img src={t.img} alt="" />{/if}</div><b class="bn">{t?.n ?? 'Что отдаю'}</b>{/each}</div>
                    <span class="arr">⇄</span>
                    <div>{#each c.want.length ? c.want : [null] as t, j (j)}<div class="bimg">{#if t}<img src={t.img} alt="" />{/if}</div><b class="bn">{t?.n ?? 'Что хочу'}</b>{/each}</div>
                  </div>
                  {#if c.extra !== 'none' && c.extraSum}<div class="bp sm">{money(c.extraSum)}</div>{/if}
                {:else}
                  {#if c.price}<div class="bp">{money(c.price)}{#if c.mode === 'rent'}<small> / сутки</small>{/if}</div>{/if}
                  <div class="bimg">{#if c.item}<img src={c.item.img} alt="" />{/if}</div>
                  <b class="bn">{c.item?.n ?? 'Название'}</b>
                  {#if isCar(c) || (!c.item && (c.ft || Object.values(c.parts).some(Boolean)))}
                    <div class="btags">
                      {#if c.ft}<span class="tg hot">F/T</span>
                      {:else}{#each PARTS as p (p.k)}{#if c.parts[p.k] > 0}<span class="tg">{p.n} <b>{c.parts[p.k]}</b></span>{/if}{/each}{/if}
                      {#if c.radar}<span class="tg">Антирадар</span>{/if}
                    </div>
                  {/if}
                {/if}
              </div>
            {/each}
          </div>
          <div class="bfoot">Сделано в NOVA HELPER</div>
        </div>
      </div>
      <p class="tline">{cells.map(lineOf).join('\n')}</p>
    </div>
  </div>
</div>

{#if pickFor}<CatalogModal onpick={picked} onclose={() => (pickFor = null)} />{/if}

<style>
  .ads { --accent: #ffc300; width: 100%; max-width: 1320px; margin: 0 auto; box-sizing: border-box; padding: 0 16px 24px; overflow-y: auto; flex: 1; min-height: 0; }
  .cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr); gap: 20px; align-items: start; }
  .ed { display: flex; flex-direction: column; gap: 14px; }
  .hero, .blk { position: relative; isolation: isolate; border-radius: 24px; background: var(--k1); padding: 18px 20px; overflow: hidden; }
  .hero::before { content: ''; position: absolute; inset: 0; z-index: -1; background: url('../../assets/wiki-tri.svg') right top / 30px 26px repeat; opacity: 0.07; mask-image: linear-gradient(225deg, #000 0%, rgb(0 0 0 / 0.5) 25%, transparent 55%); }
  .hrow { margin-bottom: 14px; }
  .ht { display: block; font-size: 20px; }
  .hs { font-size: 13px; color: var(--c-muted, #9a9a9a); }
  .grid3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 10px; }
  .grid3:first-of-type { grid-template-columns: 1fr; }
  .grid3:first-of-type .fld { flex-direction: row; align-items: center; justify-content: space-between; }
  .fld { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--c-muted, #9a9a9a); }
  .fld.box { background: var(--k2); border-radius: 16px; padding: 10px 12px; }
  .fld.box.off input { opacity: 0.45; }
  .fld input { all: unset; color: #f2f2f2; font-size: 14px; font-weight: 600; }
  .lab { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--c-muted, #9a9a9a); }
  .sw { all: unset; cursor: pointer; width: 30px; height: 18px; border-radius: 99px; background: #444; position: relative; transition: background 0.15s; }
  .sw i { position: absolute; top: 3px; left: 3px; width: 12px; height: 12px; border-radius: 50%; background: #ddd; transition: transform 0.15s; }
  .sw.on { background: var(--accent, #ffc300); }
  .sw.on i { transform: translateX(12px); background: #111; }
  .seg { display: inline-flex; gap: 2px; padding: 3px; border-radius: 99px; background: var(--k2); white-space: nowrap; width: max-content; }
  .seg button { all: unset; cursor: pointer; padding: 7px 14px; border-radius: 99px; font-size: 13px; font-weight: 600; color: #cfcfcf; }
  .seg button.on { background: #fff; color: #111; }
  .seg.sm button { padding: 5px 11px; font-size: 12px; }
  .seg.wide { display: flex; margin-top: 10px; }
  .seg.wide button { flex: 1; text-align: center; }
  h3 { margin: 0 0 12px; font-size: 15px; display: flex; align-items: center; gap: 8px; }
  .cnt { font-style: normal; font-size: 12px; color: var(--c-muted, #9a9a9a); }
  .drow { display: flex; align-items: center; justify-content: space-between; padding: 6px 0; font-size: 13px; color: #cfcfcf; }
  .dots { display: flex; gap: 8px; }
  .dot { all: unset; cursor: pointer; width: 22px; height: 22px; border-radius: 50%; background: var(--c); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.15); }
  .dot.on { box-shadow: 0 0 0 2px var(--k1), 0 0 0 4px var(--c); }
  .sw4 { display: flex; gap: 8px; }
  .bgp { all: unset; cursor: pointer; width: 54px; height: 34px; border-radius: 10px; background: #1b1b1b; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08); }
  .bgp.on { box-shadow: 0 0 0 2px var(--accent, #ffc300); }
  .bgp.tri { background: linear-gradient(rgb(27 27 27 / 0.82), rgb(27 27 27 / 0.82)), url('../../assets/wiki-tri.svg') right top / 12px 10px repeat, #1b1b1b; }
  .bgp.glow { background: radial-gradient(80% 90% at 50% 120%, color-mix(in srgb, var(--a) 45%, transparent), transparent 70%), #1b1b1b; }
  .bgp.lines { background: repeating-linear-gradient(135deg, rgb(255 255 255 / 0.08) 0 2px, transparent 2px 8px), #1b1b1b; }
  .bgp.back.dark { background: #0e0e0e; }
  .bgp.back.glow { background: radial-gradient(70% 80% at 100% 0%, color-mix(in srgb, var(--a) 45%, transparent), transparent 70%), #111; }
  .bgp.back.grid { background: linear-gradient(rgb(255 255 255 / 0.1) 1px, transparent 1px) 0 0 / 8px 8px, linear-gradient(90deg, rgb(255 255 255 / 0.1) 1px, transparent 1px) 0 0 / 8px 8px, #111; }
  .cell { background: var(--k2); border-radius: 18px; padding: 12px; margin-bottom: 10px; }
  .crow { display: flex; align-items: center; gap: 8px; }
  .num { font-size: 13px; color: #9a9a9a; width: 26px; }
  .grow { flex: 1; }
  .chip { all: unset; cursor: pointer; padding: 5px 11px; border-radius: 99px; font-size: 12px; font-weight: 700; background: rgb(255 255 255 / 0.06); color: #bdbdbd; }
  .chip.on { background: var(--accent, #ffc300); color: #111; }
  .ib { all: unset; cursor: pointer; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 99px; color: #9a9a9a; }
  .ib:hover { background: rgb(255 255 255 / 0.08); color: #fff; }
  .lot { display: grid; grid-template-columns: minmax(0, 1fr) 170px; gap: 8px; margin-top: 10px; }
  .thing { all: unset; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 14px; background: rgb(0 0 0 / 0.25); min-width: 0; }
  .thing img { width: 52px; height: 40px; object-fit: contain; }
  .thing .ph { width: 52px; height: 40px; display: grid; place-items: center; font-size: 22px; color: var(--accent, #ffc300); border-radius: 10px; background: rgb(255 255 255 / 0.04); }
  .thing span { display: flex; flex-direction: column; min-width: 0; }
  .thing b { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .thing small { font-size: 12px; color: #9a9a9a; }
  .price { display: flex; flex-direction: column; justify-content: center; gap: 2px; padding: 8px 12px; border-radius: 14px; background: rgb(0 0 0 / 0.25); font-size: 11px; color: #9a9a9a; }
  .price input { all: unset; font-size: 15px; font-weight: 700; color: #fff; width: 100%; }
  .cell > .price { margin-top: 8px; }
  .parts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
  .parts.dim { opacity: 0.4; pointer-events: none; }
  .part { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 99px; font-size: 12px; font-weight: 600; background: rgb(255 255 255 / 0.06); color: #bdbdbd; }
  .part i { font-style: normal; font-size: 11px; color: #8a8a8a; }
  .part.on { background: rgb(255 195 0 / 0.14); color: #fff; box-shadow: inset 0 0 0 1px rgb(255 195 0 / 0.45); }
  .part.on i { color: var(--accent, #ffc300); font-weight: 800; }
  .part:disabled { opacity: 0.5; cursor: default; }
  .hint { margin: 6px 0 0; font-size: 12px; color: #8a8a8a; }
  .swap { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }
  .side { background: rgb(0 0 0 / 0.25); border-radius: 14px; padding: 10px; display: flex; flex-direction: column; gap: 6px; }
  .mini { display: flex; align-items: center; gap: 8px; font-size: 13px; }
  .mini img { width: 40px; height: 30px; object-fit: contain; }
  .mini span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .add { all: unset; cursor: pointer; font-size: 13px; font-weight: 600; color: var(--accent, #ffc300); padding: 4px 0; }
  .addcell { all: unset; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 12px; border-radius: 18px; border: 1px dashed rgb(255 255 255 / 0.15); font-size: 14px; font-weight: 600; color: #cfcfcf; width: calc(100% - 26px); }
  .addcell b { width: 28px; height: 28px; display: grid; place-items: center; border-radius: 50%; background: var(--k2); color: var(--accent, #ffc300); }

  .pv { position: sticky; top: 0; display: flex; flex-direction: column; gap: 10px; }
  .pvbar { display: flex; align-items: center; gap: 8px; }
  .cta { all: unset; cursor: pointer; padding: 9px 16px; border-radius: 99px; font-size: 13px; font-weight: 700; background: #ffc300; color: #111; }
  .cta.ghost { background: var(--k2); color: #f2f2f2; }
  .stage { border-radius: 24px; background: var(--k1); padding: 16px; }
  .tline { margin: 0; padding: 12px 16px; border-radius: 16px; background: var(--k1); font-size: 12.5px; color: #bdbdbd; white-space: pre-wrap; font-family: ui-monospace, Consolas, monospace; }

  /* ── Сам баннер ── */
  .banner { --a: #ffc300; position: relative; isolation: isolate; border-radius: 18px; padding: 16px; background: #111; color: #f2f2f2; overflow: hidden; font-family: inherit; }
  .banner.tri::before, .banner.grid::before, .banner.glow::before { content: ''; position: absolute; inset: 0; z-index: -1; }
  .banner.tri::before { background: url('../../assets/wiki-tri.svg') right top / 30px 26px repeat; opacity: 0.08; mask-image: linear-gradient(225deg, #000, transparent 70%); }
  .banner.glow::before { background: radial-gradient(70% 60% at 100% 0%, color-mix(in srgb, var(--a) 28%, transparent), transparent 70%); }
  .banner.grid::before { background: linear-gradient(rgb(255 255 255 / 0.04) 1px, transparent 1px) 0 0 / 22px 22px, linear-gradient(90deg, rgb(255 255 255 / 0.04) 1px, transparent 1px) 0 0 / 22px 22px; }
  .bhead { display: flex; align-items: stretch; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
  .srv { display: flex; flex-direction: column; justify-content: center; padding: 8px 14px; border-radius: 12px; background: var(--a); color: #111; font-size: 13px; font-weight: 700; line-height: 1.1; }
  .srv b { font-size: 11px; letter-spacing: 0.12em; font-weight: 900; }
  .ct { display: flex; flex-direction: column; justify-content: center; padding: 8px 14px; border-radius: 12px; background: #1f1f1f; font-size: 14px; font-weight: 700; }
  .ct small { font-size: 10.5px; font-weight: 600; color: #8f8f8f; }
  .bgrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .bc { position: relative; isolation: isolate; border-radius: 14px; padding: 12px; background: #1b1b1b; display: flex; flex-direction: column; align-items: center; text-align: center; overflow: hidden; min-height: 210px; }
  .bc.span { grid-column: 1 / -1; min-height: 190px; }
  .bc::before { content: ''; position: absolute; inset: 0; z-index: -1; }
  .bc.tri::before { background: url('../../assets/wiki-tri.svg') right top / 24px 21px repeat; opacity: 0.1; mask-image: linear-gradient(225deg, #000, transparent 60%); }
  .bc.glow::before { background: radial-gradient(80% 70% at 50% 110%, color-mix(in srgb, var(--a) 30%, transparent), transparent 70%); }
  .bc.lines::before { background: repeating-linear-gradient(135deg, rgb(255 255 255 / 0.035) 0 2px, transparent 2px 12px); }
  .btop { width: 100%; display: flex; align-items: center; gap: 8px; }
  .btop i { font-style: normal; font-size: 11px; font-weight: 800; color: #777; }
  .bm { flex: 1; text-align: center; font-size: 13px; font-weight: 900; letter-spacing: 0.06em; text-transform: uppercase; color: var(--a); }
  .bm.m-buy { color: #4aa8ff; }
  .btop em { font-style: normal; font-size: 10.5px; font-weight: 800; padding: 2px 7px; border-radius: 99px; background: rgb(61 220 132 / 0.15); color: #3ddc84; }
  .bp { margin-top: 4px; font-size: 22px; font-weight: 900; }
  .bp small { font-size: 12px; color: #9a9a9a; font-weight: 700; }
  .bp.sm { font-size: 16px; margin-top: 8px; }
  .bimg { flex: 1; width: 100%; min-height: 92px; display: grid; place-items: center; margin: 6px 0; }
  .bimg img { max-width: 92%; max-height: 110px; object-fit: contain; filter: drop-shadow(0 8px 16px rgb(0 0 0 / 0.5)); }
  .bn { font-size: 14px; }
  .btags { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px; margin-top: 8px; }
  .tg { padding: 3px 8px; border-radius: 99px; background: rgb(255 255 255 / 0.07); font-size: 10.5px; font-weight: 700; color: #cfcfcf; }
  .tg b { color: var(--a); }
  .tg.hot { background: var(--a); color: #111; }
  .bswap { width: 100%; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; }
  .bswap > div { display: flex; flex-direction: column; align-items: center; }
  .arr { font-size: 26px; color: var(--a); }
  .bfoot { margin-top: 10px; text-align: right; font-size: 10px; color: #5c5c5c; font-weight: 700; letter-spacing: 0.04em; }
  @media (max-width: 1100px) { .cols { grid-template-columns: 1fr; } .pv { position: static; } }
</style>
