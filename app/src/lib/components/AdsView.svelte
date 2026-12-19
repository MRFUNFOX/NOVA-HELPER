<script lang="ts">
  // Объявления: баннер для Discord (продажа, покупка, аренда, обмен) + готовая строка для объявления в игре.
  // МАКЕТ v2 19.12.2026 — правка прямо на баннере: нажали на лот или шапку — справа его настройки.
  // Состояние пока не сохраняется и картинка не выгружается; сначала утверждаем вид.
  import '@fontsource/oswald/500.css';
  import '@fontsource/oswald/600.css';
  import '@fontsource/oswald/700.css';
  import type { Thing } from '../catalogPick';
  import CatalogModal from './CatalogModal.svelte';

  type Mode = 'sell' | 'buy' | 'rent' | 'swap';
  type Extra = 'mine' | 'yours' | 'none';
  type Style = 'salon' | 'tag' | 'night';
  const PARTS = [
    { k: 'engine', n: 'Двигатель', s: 'Двиг.' },
    { k: 'brakes', n: 'Тормоза', s: 'Торм.' },
    { k: 'susp', n: 'Подвеска', s: 'Подв.' },
    { k: 'trans', n: 'Трансмиссия', s: 'Транс.' },
    { k: 'tires', n: 'Покрышки', s: 'Шины' },
  ] as const;
  type PartKey = (typeof PARTS)[number]['k'];
  interface Cell {
    id: number; mode: Mode; price: number; haggle: boolean; item: Thing | null;
    ft: boolean; parts: Record<PartKey, number>; radar: boolean;
    give: Thing[]; want: Thing[]; extra: Extra; extraSum: number;
  }
  const MODE: Record<Mode, string> = { sell: 'Продам', buy: 'Куплю', rent: 'Сдам', swap: 'Обмен' };
  const MODE_LINE: Record<Mode, string> = { sell: 'Продам', buy: 'Куплю', rent: 'Сдам в аренду', swap: 'Обменяю' };
  const SERVERS = ['Horizon', 'Mirage', 'New Era'];
  const STYLES: { k: Style; n: string; d: string }[] = [
    { k: 'salon', n: 'Автосалон', d: 'Тёмный, как меню тюнинга' },
    { k: 'tag', n: 'Ценник', d: 'Светлый, видно в ленте' },
    { k: 'night', n: 'Вайнвуд', d: 'Ночной неон' },
  ];
  const ACCENTS = ['#ffc300', '#ff4d5e', '#2ee59d', '#3ea6ff', '#b07cff'];

  const noParts = (): Record<PartKey, number> => ({ engine: 0, brakes: 0, susp: 0, trans: 0, tires: 0 });
  const blank = (id: number): Cell => ({ id, mode: 'sell', price: 0, haggle: false, item: null, ft: false, parts: noParts(), radar: false, give: [], want: [], extra: 'none', extraSum: 0 });
  let seq = 3;
  let cells = $state<Cell[]>([
    { ...blank(1), price: 6500000, haggle: true, parts: { engine: 4, brakes: 3, susp: 2, trans: 3, tires: 1 }, radar: true },
    { ...blank(2), mode: 'buy', price: 150000 },
  ]);
  let style = $state<Style>('salon');
  let accent = $state(ACCENTS[0]);
  let server = $state('Horizon');
  let nick = $state('Alastor Warren');
  let phone = $state('333-00-33');
  let discord = $state('');
  let show = $state({ nick: true, phone: true, discord: false });
  let size = $state<'1080' | '1440' | '4k'>('1080');
  let sel = $state<number | 'head'>(1);
  const cur = $derived(typeof sel === 'number' ? cells.find((c) => c.id === sel) : undefined);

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
  const tuned = (c: Cell) => c.ft || PARTS.some((p) => c.parts[p.k] > 0) || c.radar;
  function addCell() { const c = blank(seq++); cells.push(c); sel = c.id; }
  function delCell(id: number) { const i = cells.findIndex((c) => c.id === id); cells.splice(i, 1); sel = cells[Math.max(0, i - 1)]?.id ?? 'head'; }
  const money = (n: number) => `$${n.toLocaleString('ru-RU').replace(/\u00a0/g, ' ')}`;
  const lvl = (c: Cell, k: PartKey) => (c.ft ? 4 : c.parts[k]);

  function lineOf(c: Cell): string {
    if (c.mode === 'swap') {
      const g = c.give.map((t) => `«${t.n}»`).join(', ') || '…';
      const w = c.want.map((t) => `«${t.n}»`).join(', ') || '…';
      const ex = c.extra === 'mine' ? ` с моей доплатой ${money(c.extraSum)}` : c.extra === 'yours' ? ` с вашей доплатой ${money(c.extraSum)}` : '';
      return `Обменяю ${g} на ${w}${ex}`;
    }
    const name = c.item ? `«${c.item.n}»` : '«…»';
    const tags = !isCar(c) ? '' : c.ft ? ' [F/T]' : PARTS.filter((p) => c.parts[p.k] > 0).map((p) => ` [${p.n} ${c.parts[p.k]}]`).join('');
    const radar = isCar(c) && c.radar ? ' [Антирадар]' : '';
    const price = c.price ? `. ${c.mode === 'buy' ? 'Бюджет' : c.mode === 'rent' ? 'Цена в сутки' : 'Цена'}: ${money(c.price)}` : '';
    return `${MODE_LINE[c.mode]} ${name}${tags}${radar}${price}${c.haggle ? ', торг' : ''}`;
  }
  let copied = $state(false);
  async function copyText() {
    try { await navigator.clipboard.writeText(cells.map(lineOf).join('\n')); copied = true; setTimeout(() => (copied = false), 1500); } catch { /* макет */ }
  }
</script>

<div class="ads">
  <div class="tb">
    <div class="styles" role="radiogroup" aria-label="Стиль баннера">
      {#each STYLES as s (s.k)}
        <button class="stl" class:on={style === s.k} role="radio" aria-checked={style === s.k} onclick={() => (style = s.k)}>
          <i class="sw st-{s.k}" style="--a: {accent}"><b></b><b></b></i>
          <span><b>{s.n}</b><small>{s.d}</small></span>
        </button>
      {/each}
    </div>
    <span class="grow"></span>
    <div class="acc">{#each ACCENTS as a (a)}<button class="dot" class:on={accent === a} style="--c: {a}" aria-label="Цвет акцента" onclick={() => (accent = a)}></button>{/each}</div>
  </div>

  <div class="work">
    <div class="canvas">
      <div class="banner st-{style}" style="--a: {accent}">
        <button class="bhead hit" class:sel={sel === 'head'} onclick={() => (sel = 'head')}>
          <span class="srv"><i>NOVA RP</i><b>{server}</b></span>
          <span class="cts">
            {#if show.nick && nick}<span class="ct"><small>Ник</small><b>{nick}</b></span>{/if}
            {#if show.phone && phone}<span class="ct plate"><small>Телефон</small><b>{phone}</b></span>{/if}
            {#if show.discord && discord}<span class="ct"><small>Discord</small><b>{discord}</b></span>{/if}
          </span>
        </button>

        <div class="lots" class:one={cells.length === 1}>
          {#each cells as c, i (c.id)}
            <button class="lot hit m-{c.mode}" class:sel={sel === c.id} class:wide={c.mode === 'swap' || cells.length === 1} onclick={() => (sel = c.id)}>
              <span class="ltop">
                <span class="mode">{c.mode === 'swap' ? 'Обмен' : MODE[c.mode]}</span>
                {#if c.haggle && c.mode !== 'swap'}<span class="hag">Торг</span>{/if}
                <span class="no">{String(i + 1).padStart(2, '0')}</span>
              </span>
              {#if c.mode === 'swap'}
                <span class="swap">
                  <span class="side">{#each c.give.length ? c.give : [null] as t, j (j)}<span class="pic">{#if t}<img src={t.img} alt="" />{:else}<i class="ph">?</i>{/if}</span><span class="nm">{t?.n ?? 'Что отдаю'}</span>{/each}</span>
                  <span class="arrow"><svg viewBox="0 0 48 32" width="48" height="32" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h36l-7-7M44 22H8l7 7" /></svg>{#if c.extra !== 'none' && c.extraSum}<small>{c.extra === 'mine' ? '+ доплачу' : '+ доплата вам'}<b>{money(c.extraSum)}</b></small>{/if}</span>
                  <span class="side">{#each c.want.length ? c.want : [null] as t, j (j)}<span class="pic">{#if t}<img src={t.img} alt="" />{:else}<i class="ph">?</i>{/if}</span><span class="nm">{t?.n ?? 'Что хочу'}</span>{/each}</span>
                </span>
              {:else}
                <span class="pic big">{#if c.item}<img src={c.item.img} alt="" />{:else}<i class="ph">Выберите предмет</i>{/if}</span>
                <span class="nm big">{c.item?.n ?? 'Название'}</span>
                {#if c.price}<span class="price"><small>{c.mode === 'buy' ? 'Бюджет' : c.mode === 'rent' ? 'В сутки' : 'Цена'}</small>{money(c.price)}</span>{/if}
                {#if isCar(c) && tuned(c)}
                  <span class="tune">
                    {#if c.ft}<span class="ft">F/T · полный тюнинг</span>{/if}
                    <span class="bars">
                      {#each PARTS as p (p.k)}<span class="bar" class:z={lvl(c, p.k) === 0}><i>{p.s}</i><span class="pips">{#each [1, 2, 3, 4] as n (n)}<b class:f={lvl(c, p.k) >= n}></b>{/each}</span></span>{/each}
                    </span>
                    {#if c.radar}<span class="rad">Антирадар</span>{/if}
                  </span>
                {/if}
              {/if}
            </button>
          {/each}
          <button class="lot add" onclick={addCell}><b>+</b><span>Ещё лот</span></button>
        </div>
        <span class="mark">NOVA HELPER</span>
      </div>
      <div class="line">
        <span class="lab">Текст для объявления в игре</span>
        <p>{cells.map(lineOf).join('\n')}</p>
      </div>
    </div>

    <aside class="insp">
      <div class="out">
        <span class="seg">{#each [['1080', '1080p'], ['1440', '1440p'], ['4k', '4K']] as const as [k, n] (k)}<button class:on={size === k} onclick={() => (size = k)}>{n}</button>{/each}</span>
        <button class="cta">Скопировать картинку</button>
        <button class="cta ghost" onclick={copyText}>{copied ? 'Текст скопирован' : 'Скопировать текст'}</button>
      </div>

      {#if sel === 'head'}
        <h3>Шапка баннера</h3>
        <span class="lab">Сервер</span>
        <span class="seg full">{#each SERVERS as s (s)}<button class:on={server === s} onclick={() => (server = s)}>{s}</button>{/each}</span>
        {#each [{ k: 'nick', n: 'Ник в игре', ph: 'Имя Фамилия' }, { k: 'phone', n: 'Телефон в игре', ph: '000-00-00' }, { k: 'discord', n: 'Discord', ph: 'ник' }] as const as f (f.k)}
          <div class="fld" class:off={!show[f.k]}>
            <span class="lab">{f.n}<button class="tg" class:on={show[f.k]} role="switch" aria-checked={show[f.k]} aria-label="Показывать на баннере" onclick={() => (show[f.k] = !show[f.k])}><i></i></button></span>
            {#if f.k === 'nick'}<input bind:value={nick} placeholder={f.ph} />{:else if f.k === 'phone'}<input bind:value={phone} placeholder={f.ph} />{:else}<input bind:value={discord} placeholder={f.ph} />{/if}
          </div>
        {/each}
      {:else if cur}
        {@const c = cur}
        <div class="ih"><h3>Лот {String(cells.indexOf(c) + 1).padStart(2, '0')}</h3><button class="del" onclick={() => delCell(c.id)}>Удалить</button></div>
        <span class="seg full">{#each ['sell', 'buy', 'rent', 'swap'] as const as m (m)}{#if m !== 'rent' || !c.item || isCar(c)}<button class:on={c.mode === m} onclick={() => (c.mode = m)}>{m === 'rent' ? 'Аренда' : MODE[m]}</button>{/if}{/each}</span>

        {#if c.mode === 'swap'}
          {#each [['give', 'Отдаю'], ['want', 'Хочу взамен']] as const as [slot, n] (slot)}
            <span class="lab">{n}</span>
            <div class="list">
              {#each c[slot] as t, j (t.r + j)}<div class="row"><img src={t.img} alt="" /><span>{t.n}</span><button class="x" aria-label="Убрать" onclick={() => c[slot].splice(j, 1)}>×</button></div>{/each}
              <button class="pick sm" onclick={() => (pickFor = { id: c.id, slot })}>+ Добавить из каталога</button>
            </div>
          {/each}
          <span class="lab">Доплата</span>
          <span class="seg full">{#each [['none', 'Без'], ['mine', 'Доплачу я'], ['yours', 'Доплатите вы']] as const as [k, n] (k)}<button class:on={c.extra === k} onclick={() => (c.extra = k)}>{n}</button>{/each}</span>
          {#if c.extra !== 'none'}<label class="fld"><span class="lab">Сумма доплаты</span><input type="number" min="0" step="10000" bind:value={c.extraSum} /></label>{/if}
        {:else}
          <button class="pick" onclick={() => (pickFor = { id: c.id, slot: 'item' })}>
            {#if c.item}<img src={c.item.img} alt="" /><span><b>{c.item.n}</b><small>{c.item.sub} · сменить</small></span>
            {:else}<i>+</i><span><b>Выбрать из каталога NOVA</b><small>Транспорт, предметы, одежда, тюнинг</small></span>{/if}
          </button>
          <div class="pr">
            <label class="fld"><span class="lab">{c.mode === 'buy' ? 'Бюджет' : c.mode === 'rent' ? 'Цена за сутки' : 'Цена'}</span><input type="number" min="0" step="10000" bind:value={c.price} /></label>
            <button class="hagbtn" class:on={c.haggle} onclick={() => (c.haggle = !c.haggle)}>Торг</button>
          </div>
          {#if isCar(c)}
            <div class="ih"><span class="lab">Тюнинг</span><button class="ftbtn" class:on={c.ft} onclick={() => (c.ft = !c.ft)}>F/T — полный тюнинг</button></div>
            <div class="partsed" class:dim={c.ft}>
              {#each PARTS as p (p.k)}
                <div class="pe">
                  <span>{p.n}</span>
                  <span class="lv">
                    <button class:on={lvl(c, p.k) === 0} disabled={c.ft} onclick={() => (c.parts[p.k] = 0)}>Сток</button>
                    {#each [1, 2, 3, 4] as n (n)}<button class:on={lvl(c, p.k) >= n} class:cur={lvl(c, p.k) === n} disabled={c.ft} onclick={() => (c.parts[p.k] = n)}>{n}</button>{/each}
                  </span>
                </div>
              {/each}
            </div>
            <button class="radbtn" class:on={c.radar} onclick={() => (c.radar = !c.radar)}><i></i>Антирадар установлен</button>
          {/if}
        {/if}
      {/if}
    </aside>
  </div>
</div>

{#if pickFor}<CatalogModal onpick={picked} onclose={() => (pickFor = null)} />{/if}

<style>
  .ads { --y: #ffc300; --ink: #f4f4f4; --mut: #9a9a9a; --s1: var(--k1, #1b1b1b); --s2: var(--k2, #252525); flex: 1; min-height: 0; overflow-y: auto; width: 100%; max-width: 1400px; margin: 0 auto; padding: 0 16px 28px; box-sizing: border-box; }
  .grow { flex: 1; }
  button { font: inherit; }

  .tb { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
  .styles { display: flex; gap: 8px; }
  .stl { all: unset; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 7px 14px 7px 7px; border-radius: 16px; background: var(--s1); box-shadow: inset 0 0 0 1px transparent; transition: box-shadow 0.15s; }
  .stl.on { box-shadow: inset 0 0 0 2px var(--y); }
  .stl span { display: flex; flex-direction: column; }
  .stl b { font-size: 13.5px; }
  .stl small { font-size: 11.5px; color: var(--mut); }
  .sw { width: 46px; height: 34px; border-radius: 10px; display: grid; grid-template-columns: 1fr 1fr; gap: 3px; padding: 5px; box-sizing: border-box; }
  .sw b { border-radius: 4px; }
  .sw.st-salon { background: #0d0d0f; } .sw.st-salon b { background: #1c1c20; border-top: 3px solid var(--a); }
  .sw.st-tag { background: #dcdcdc; } .sw.st-tag b { background: #fff; border-top: 3px solid #111; }
  .sw.st-night { background: linear-gradient(135deg, #1a0b2e, #07152b); } .sw.st-night b { background: rgb(255 255 255 / 0.06); box-shadow: inset 0 0 0 1px var(--a); }
  .acc { display: flex; gap: 8px; padding: 8px 12px; border-radius: 99px; background: var(--s1); }
  .dot { all: unset; cursor: pointer; width: 20px; height: 20px; border-radius: 50%; background: var(--c); }
  .dot.on { box-shadow: 0 0 0 2px var(--s1), 0 0 0 4px var(--c); }

  .work { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 18px; align-items: start; }
  .canvas { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .line { border-radius: 18px; background: var(--s1); padding: 12px 16px; }
  .line p { margin: 6px 0 0; font-size: 13px; line-height: 1.55; color: #d6d6d6; white-space: pre-wrap; }
  .lab { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; font-weight: 600; color: var(--mut); }

  /* ═════════ Баннер ═════════ */
  .banner { --a: #ffc300; position: relative; isolation: isolate; border-radius: 22px; padding: 22px; overflow: hidden; font-family: 'Oswald', 'Manrope Variable', sans-serif; }
  .hit { all: unset; cursor: pointer; box-sizing: border-box; outline: 2px dashed transparent; outline-offset: 4px; transition: outline-color 0.15s; }
  .hit:hover { outline-color: rgb(255 255 255 / 0.25); }
  .hit.sel { outline-color: var(--y); }
  .bhead { display: flex; align-items: stretch; gap: 10px; width: 100%; margin-bottom: 16px; border-radius: 14px; }
  .srv { display: flex; flex-direction: column; justify-content: center; padding: 8px 16px; border-radius: 12px; line-height: 1; }
  .srv i { font-style: normal; font-size: 11px; font-weight: 600; letter-spacing: 0.2em; }
  .srv b { font-size: 24px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.02em; margin-top: 3px; }
  .cts { display: flex; gap: 8px; flex: 1; justify-content: flex-end; flex-wrap: wrap; }
  .ct { display: flex; flex-direction: column; justify-content: center; padding: 6px 14px; border-radius: 12px; line-height: 1.1; }
  .ct small { font-family: 'Manrope Variable', sans-serif; font-size: 10.5px; font-weight: 600; }
  .ct b { font-size: 19px; font-weight: 600; letter-spacing: 0.03em; }
  .lots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .lot { position: relative; isolation: isolate; display: flex; flex-direction: column; align-items: center; min-height: 290px; padding: 14px 16px 16px; border-radius: 16px; text-align: center; overflow: hidden; }
  .lot.wide { grid-column: 1 / -1; min-height: 250px; }
  .ltop { align-self: stretch; display: flex; align-items: center; gap: 8px; }
  .mode { font-size: 26px; font-weight: 700; text-transform: uppercase; line-height: 1; letter-spacing: 0.01em; }
  .hag { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; padding: 4px 8px; border-radius: 6px; }
  .no { margin-left: auto; font-size: 14px; font-weight: 500; opacity: 0.45; }
  .pic { display: grid; place-items: center; width: 100%; height: 90px; }
  .pic.big { flex: 1; min-height: 130px; height: auto; }
  .pic img { max-width: 94%; max-height: 100%; object-fit: contain; filter: drop-shadow(0 14px 18px rgb(0 0 0 / 0.45)); }
  .pic.big img { max-height: 150px; }
  .pic img { width: auto; height: auto; }
  .ph { font-style: normal; font-family: 'Manrope Variable', sans-serif; font-size: 12px; opacity: 0.4; }
  .nm { font-size: 15px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.04em; }
  .nm.big { font-size: 22px; font-weight: 600; line-height: 1.1; }
  .price { display: flex; align-items: baseline; gap: 8px; margin-top: 6px; font-size: 34px; font-weight: 700; line-height: 1; letter-spacing: 0.01em; }
  .price small { font-family: 'Manrope Variable', sans-serif; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.6; }
  .tune { display: flex; flex-direction: column; align-items: center; gap: 8px; margin-top: 12px; width: 100%; }
  .ft { font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.12em; padding: 4px 10px; border-radius: 6px; }
  .bars { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; width: 100%; }
  .bar { display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .bar i { font-style: normal; font-size: 11px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.06em; opacity: 0.75; }
  .bar.z i { opacity: 0.35; }
  .pips { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px; width: 100%; }
  .pips b { height: 5px; border-radius: 2px; }
  .rad { font-size: 11.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; opacity: 0.8; }
  .swap { flex: 1; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; width: 100%; margin-top: 8px; }
  .side { display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .side .pic { height: 110px; overflow: hidden; }
  .side .pic img { max-height: 104px; max-width: 100%; }
  .arrow { display: flex; flex-direction: column; align-items: center; gap: 6px; }
  .arrow small { display: flex; flex-direction: column; font-family: 'Manrope Variable', sans-serif; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; opacity: 0.8; }
  .arrow small b { font-family: 'Oswald', sans-serif; font-size: 22px; letter-spacing: 0; opacity: 1; }
  .lot.add { all: unset; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-height: 120px; border-radius: 16px; border: 2px dashed rgb(128 128 128 / 0.35); font-family: 'Manrope Variable', sans-serif; font-size: 13px; font-weight: 600; opacity: 0.7; }
  .lot.add b { font-size: 28px; font-weight: 400; line-height: 1; }
  .lot.add:hover { opacity: 1; }
  .lots.one .lot.add, .lot.wide ~ .lot.add { grid-column: 1 / -1; min-height: 64px; flex-direction: row; }
  .mark { display: block; margin-top: 14px; text-align: right; font-size: 11px; font-weight: 600; letter-spacing: 0.24em; opacity: 0.35; }

  /* ── «Автосалон»: асфальт, жёлтый, как меню тюнинга в игре ── */
  .st-salon { background: radial-gradient(120% 90% at 100% 0%, #26262b 0%, #0d0d0f 55%); color: var(--ink); }
  .st-salon::before { content: ''; position: absolute; inset: 0; z-index: -1; background: repeating-linear-gradient(115deg, transparent 0 46px, rgb(255 255 255 / 0.018) 46px 47px); }
  .st-salon .srv { background: var(--a); color: #111; }
  .st-salon .ct { background: #1b1b1f; } .st-salon .ct small { color: #8b8b92; }
  .st-salon .ct.plate { background: #e9e9e9; color: #111; box-shadow: inset 0 0 0 2px #bdbdbd; } .st-salon .ct.plate small { color: #666; }
  .st-salon .lot:not(.add) { background: linear-gradient(180deg, #1d1d22, #141417); box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.05); }
  .st-salon .lot:not(.add)::after { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 3px; background: var(--a); }
  .st-salon .m-buy::after { background: #3ea6ff !important; }
  .st-salon .m-swap::after { background: linear-gradient(90deg, var(--a), #3ea6ff) !important; }
  .st-salon .mode { color: var(--a); } .st-salon .m-buy .mode { color: #3ea6ff; }
  .st-salon .hag { background: rgb(46 229 157 / 0.14); color: #2ee59d; }
  .st-salon .ft { background: var(--a); color: #111; }
  .st-salon .pips b { background: #2c2c33; } .st-salon .pips b.f { background: var(--a); }
  .st-salon .arrow { color: var(--a); }
  .st-salon .lot.add { color: #aaa; }

  /* ── «Ценник»: белые бирки, чёрный шрифт, штамп ── */
  .st-tag { background: #dcdcdc; color: #111; }
  .st-tag::before { content: ''; position: absolute; inset: 0; z-index: -1; background: radial-gradient(circle at 1px 1px, rgb(0 0 0 / 0.08) 1px, transparent 1.5px) 0 0 / 14px 14px; }
  .st-tag .srv { background: #111; color: #fff; } .st-tag .srv i { color: var(--a); }
  .st-tag .ct { background: #fff; box-shadow: 0 1px 0 rgb(0 0 0 / 0.08); } .st-tag .ct small { color: #777; }
  .st-tag .ct.plate { background: var(--a); }
  .st-tag .lot:not(.add) { background: #fff; border-radius: 10px; box-shadow: 0 2px 0 rgb(0 0 0 / 0.06), 0 12px 24px -16px rgb(0 0 0 / 0.4); }
  .st-tag .lot:not(.add)::before { content: ''; position: absolute; left: 50%; top: 10px; width: 10px; height: 10px; margin-left: -5px; border-radius: 50%; background: #dcdcdc; box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.3); }
  .st-tag .ltop { padding-top: 12px; border-bottom: 2px solid #111; padding-bottom: 8px; }
  .st-tag .mode { color: #111; }
  .st-tag .hag { border: 2px solid #e0283c; color: #e0283c; transform: rotate(-6deg); font-weight: 700; }
  .st-tag .price { background: var(--a); padding: 4px 12px; border-radius: 4px; }
  .st-tag .ft { background: #111; color: #fff; }
  .st-tag .pips b { background: #e3e3e3; } .st-tag .pips b.f { background: #111; }
  .st-tag .pic img { filter: drop-shadow(0 10px 10px rgb(0 0 0 / 0.25)); }
  .st-tag .arrow { color: #111; }
  .st-tag .mark { color: #111; }
  .st-tag .lot.add { color: #555; border-color: rgb(0 0 0 / 0.2); }

  /* ── «Вайнвуд»: ночь, неон ── */
  .st-night { background: linear-gradient(140deg, #190a2c 0%, #0a1024 55%, #04121f 100%); color: #f3f0ff; }
  .st-night::before { content: ''; position: absolute; inset: -20%; z-index: -1; background: radial-gradient(40% 35% at 85% 10%, color-mix(in srgb, var(--a) 40%, transparent), transparent 70%), radial-gradient(35% 30% at 0% 100%, rgb(62 166 255 / 0.25), transparent 70%); }
  .st-night .srv { background: transparent; box-shadow: inset 0 0 0 2px var(--a), 0 0 18px color-mix(in srgb, var(--a) 45%, transparent); color: var(--a); }
  .st-night .ct { background: rgb(255 255 255 / 0.06); } .st-night .ct small { color: #a9a3c9; }
  .st-night .lot:not(.add) { background: rgb(255 255 255 / 0.045); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08); }
  .st-night .mode { color: transparent; -webkit-text-stroke: 1.4px var(--a); text-shadow: 0 0 14px color-mix(in srgb, var(--a) 60%, transparent); font-size: 30px; }
  .st-night .m-buy .mode { -webkit-text-stroke-color: #5cc0ff; text-shadow: 0 0 14px rgb(92 192 255 / 0.6); }
  .st-night .hag { background: rgb(46 229 157 / 0.12); color: #2ee59d; box-shadow: 0 0 10px rgb(46 229 157 / 0.3); }
  .st-night .price { text-shadow: 0 0 22px color-mix(in srgb, var(--a) 50%, transparent); }
  .st-night .ft { box-shadow: inset 0 0 0 1.5px var(--a); color: var(--a); }
  .st-night .pips b { background: rgb(255 255 255 / 0.1); } .st-night .pips b.f { background: var(--a); box-shadow: 0 0 6px var(--a); }
  .st-night .arrow { color: var(--a); filter: drop-shadow(0 0 8px var(--a)); }

  /* ═════════ Настройки справа ═════════ */
  .insp { position: sticky; top: 0; display: flex; flex-direction: column; gap: 10px; padding: 16px; border-radius: 22px; background: var(--s1); }
  .out { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding-bottom: 14px; margin-bottom: 4px; border-bottom: 1px solid rgb(255 255 255 / 0.07); }
  .out .seg { grid-column: 1 / -1; }
  h3 { margin: 4px 0 0; font-size: 16px; }
  .ih { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .del { all: unset; cursor: pointer; font-size: 12px; font-weight: 600; color: #ff6b6b; }
  .seg { display: flex; gap: 2px; padding: 3px; border-radius: 12px; background: var(--s2); }
  .seg button { all: unset; cursor: pointer; flex: 1; text-align: center; padding: 7px 8px; border-radius: 9px; font-size: 13px; font-weight: 600; color: #cfcfcf; white-space: nowrap; }
  .seg button.on { background: #f4f4f4; color: #111; }
  .cta { all: unset; cursor: pointer; text-align: center; padding: 10px 12px; border-radius: 12px; font-size: 13px; font-weight: 700; background: #ffc300; color: #111; }
  .cta.ghost { background: var(--s2); color: var(--ink); }
  .fld { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 14px; background: var(--s2); }
  .fld.off input { opacity: 0.4; }
  .fld input { all: unset; font-size: 15px; font-weight: 600; color: var(--ink); }
  .tg { all: unset; cursor: pointer; width: 30px; height: 18px; border-radius: 99px; background: #444; position: relative; }
  .tg i { position: absolute; top: 3px; left: 3px; width: 12px; height: 12px; border-radius: 50%; background: #ddd; transition: transform 0.15s; }
  .tg.on { background: var(--y); } .tg.on i { transform: translateX(12px); background: #111; }
  .pick { all: unset; cursor: pointer; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 14px; background: var(--s2); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.06); }
  .pick:hover { box-shadow: inset 0 0 0 1px var(--y); }
  .pick img { width: 64px; height: 46px; object-fit: contain; }
  .pick > i { width: 64px; height: 46px; display: grid; place-items: center; font-style: normal; font-size: 24px; color: var(--y); border-radius: 10px; background: rgb(255 255 255 / 0.04); }
  .pick span { display: flex; flex-direction: column; min-width: 0; }
  .pick b { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pick small { font-size: 12px; color: var(--mut); }
  .pick.sm { justify-content: center; padding: 8px; font-size: 13px; font-weight: 600; color: var(--y); }
  .pr { display: grid; grid-template-columns: 1fr auto; gap: 8px; }
  .hagbtn, .ftbtn { all: unset; cursor: pointer; padding: 0 16px; border-radius: 14px; font-size: 13px; font-weight: 700; background: var(--s2); color: #bdbdbd; display: grid; place-items: center; }
  .ftbtn { padding: 6px 10px; border-radius: 99px; font-size: 12px; }
  .hagbtn.on { background: #2ee59d; color: #06261a; }
  .ftbtn.on { background: var(--y); color: #111; }
  .partsed { display: flex; flex-direction: column; gap: 6px; }
  .partsed.dim { opacity: 0.55; }
  .pe { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; font-weight: 600; }
  .lv { display: flex; gap: 3px; }
  .lv button { all: unset; cursor: pointer; min-width: 26px; height: 26px; padding: 0 6px; box-sizing: border-box; display: grid; place-items: center; border-radius: 7px; font-size: 12px; font-weight: 700; background: var(--s2); color: #8a8a8a; }
  .lv button:first-child { padding: 0 8px; }
  .lv button.on { background: rgb(255 195 0 / 0.18); color: var(--y); }
  .lv button.cur { background: var(--y); color: #111; }
  .lv button:first-child.on { background: #3a3a3a; color: #eee; }
  .lv button:disabled { cursor: default; }
  .radbtn { all: unset; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px; background: var(--s2); font-size: 13px; font-weight: 600; color: #cfcfcf; }
  .radbtn i { width: 16px; height: 16px; border-radius: 5px; box-shadow: inset 0 0 0 2px #666; }
  .radbtn.on i { background: var(--y); box-shadow: none; }
  .list { display: flex; flex-direction: column; gap: 6px; }
  .row { display: flex; align-items: center; gap: 10px; padding: 6px 10px; border-radius: 12px; background: var(--s2); font-size: 13px; font-weight: 600; }
  .row img { width: 44px; height: 32px; object-fit: contain; }
  .row span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .x { all: unset; cursor: pointer; width: 24px; text-align: center; color: var(--mut); font-size: 18px; }
  @media (max-width: 1150px) { .work { grid-template-columns: 1fr; } .insp { position: static; } .stl small { display: none; } }
</style>
