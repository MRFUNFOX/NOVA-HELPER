<script lang="ts">
  // Объявления: баннер для Discord (продажа, покупка, аренда, обмен) + готовая строка для объявления в игре.
  // МАКЕТ v3 19.12.2026 (в стиле вики) — правка прямо на баннере: нажали на лот или шапку — справа его настройки.
  // Состояние пока не сохраняется и картинка не выгружается; сначала утверждаем вид.
  import '../../assets/fonts/wiki-fonts.css';
  import type { Thing } from '../catalogPick';
  import CatalogModal from './CatalogModal.svelte';

  type Mode = 'sell' | 'buy' | 'rent' | 'swap';
  type Extra = 'mine' | 'yours' | 'none';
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
  const ACCENTS = ['#ffc300', '#ff4d5e', '#2ee59d', '#3ea6ff', '#b07cff'];

  const noParts = (): Record<PartKey, number> => ({ engine: 0, brakes: 0, susp: 0, trans: 0, tires: 0 });
  const blank = (id: number): Cell => ({ id, mode: 'sell', price: 0, haggle: false, item: null, ft: false, parts: noParts(), radar: false, give: [], want: [], extra: 'none', extraSum: 0 });
  let seq = 3;
  let cells = $state<Cell[]>([
    { ...blank(1), price: 6500000, haggle: true, parts: { engine: 4, brakes: 3, susp: 2, trans: 3, tires: 1 }, radar: true },
    { ...blank(2), mode: 'buy', price: 150000 },
  ]);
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
    <div class="ttl"><b>Баннер для Discord</b><span>Нажмите на лот или шапку на баннере, чтобы изменить</span></div>
    <span class="grow"></span>
    <div class="acc">{#each ACCENTS as a (a)}<button class="dot" class:on={accent === a} style="--c: {a}" aria-label="Цвет акцента" onclick={() => (accent = a)}></button>{/each}</div>
  </div>

  <div class="work">
    <div class="canvas">
      <div class="banner" style="--a: {accent}">
        <button class="bhead hit" class:sel={sel === 'head'} onclick={() => (sel = 'head')}>
          <span class="srv"><i>Сервер NOVA</i><b>{server}</b></span>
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
        <span class="mark">Сделано в NOVA HELPER</span>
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
  .ads { font-family: 'Geologica', var(--font, sans-serif); --y: #ffc300; --ink: #f4f4f4; --mut: #9a9a9a; --s1: var(--k1, #1b1b1b); --s2: var(--k2, #252525); flex: 1; min-height: 0; overflow-y: auto; width: 100%; max-width: 1400px; margin: 0 auto; padding: 0 16px 28px; box-sizing: border-box; }
  .grow { flex: 1; }
  button { font: inherit; }

  .tb { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
  .ttl { display: flex; flex-direction: column; }
  .ttl b { font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 18px; }
  .ttl span { font-size: 13px; color: var(--mut); }
  .acc { display: flex; gap: 8px; padding: 8px 12px; border-radius: 99px; background: var(--s1); }
  .dot { all: unset; cursor: pointer; width: 20px; height: 20px; border-radius: 50%; background: var(--c); }
  .dot.on { box-shadow: 0 0 0 2px var(--s1), 0 0 0 4px var(--c); }

  .work { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 18px; align-items: start; }
  .canvas { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .line { border-radius: 18px; background: var(--s1); padding: 12px 16px; }
  .line p { margin: 6px 0 0; font-size: 13px; line-height: 1.55; color: #d6d6d6; white-space: pre-wrap; }
  .lab { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; font-weight: 600; color: var(--mut); }

  /* ═════════ Баннер ═════════ */
  .banner { --a: #ffc300; position: relative; isolation: isolate; border-radius: 22px; padding: 22px; overflow: hidden; font-family: 'Geologica', var(--font, sans-serif); }
  .hit { all: unset; cursor: pointer; box-sizing: border-box; outline: 2px dashed transparent; outline-offset: 4px; transition: outline-color 0.15s; }
  .hit:hover { outline-color: rgb(255 255 255 / 0.25); }
  .hit.sel { outline-color: var(--y); }
  .bhead { display: flex; align-items: stretch; gap: 10px; width: 100%; margin-bottom: 16px; border-radius: 14px; }
  .srv { display: flex; flex-direction: column; justify-content: center; padding: 8px 16px; border-radius: 12px; line-height: 1; }
  .srv i { font-style: normal; font-size: 10.5px; font-weight: 700; opacity: 0.75; }
  .srv b { font-family: 'Montserrat W', sans-serif; font-size: 20px; font-weight: 800; margin-top: 3px; }
  .cts { display: flex; gap: 8px; flex: 1; justify-content: flex-end; flex-wrap: wrap; }
  .ct { display: flex; flex-direction: column; justify-content: center; padding: 6px 14px; border-radius: 12px; line-height: 1.1; }
  .ct small { font-family: 'Geologica', sans-serif; font-size: 10.5px; font-weight: 600; }
  .ct b { font-family: 'Montserrat W', sans-serif; font-size: 16px; font-weight: 800; }
  .lots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .lot { position: relative; isolation: isolate; display: flex; flex-direction: column; align-items: center; min-height: 290px; padding: 14px 16px 16px; border-radius: 16px; text-align: center; overflow: hidden; }
  .lot.wide { grid-column: 1 / -1; min-height: 250px; }
  .ltop { align-self: stretch; display: flex; align-items: center; gap: 8px; }
  .mode { font-family: 'Montserrat W', sans-serif; font-size: 20px; font-weight: 800; line-height: 1; }
  .hag { font-size: 12px; font-weight: 700; padding: 4px 8px; border-radius: 6px; }
  .no { margin-left: auto; font-size: 14px; font-weight: 500; opacity: 0.45; }
  .pic { display: grid; place-items: center; width: 100%; height: 90px; }
  .pic.big { flex: 1; min-height: 130px; height: auto; }
  .pic img { max-width: 94%; max-height: 100%; object-fit: contain; filter: drop-shadow(0 14px 18px rgb(0 0 0 / 0.45)); }
  .pic.big img { max-height: 150px; }
  .pic img { width: auto; height: auto; }
  .ph { font-style: normal; font-family: 'Geologica', sans-serif; font-size: 12px; opacity: 0.4; }
  .nm { font-size: 14px; font-weight: 600; }
  .nm.big { font-family: 'Montserrat W', sans-serif; font-size: 18px; font-weight: 800; line-height: 1.15; }
  .price { font-family: 'Montserrat W', sans-serif; display: flex; align-items: baseline; gap: 8px; margin-top: 6px; font-size: 28px; font-weight: 800; line-height: 1; }
  .price small { font-family: 'Geologica', sans-serif; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.6; }
  .tune { display: flex; flex-direction: column; align-items: center; gap: 8px; margin-top: 12px; width: 100%; }
  .ft { font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 6px; }
  .bars { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; width: 100%; }
  .bar { display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .bar i { font-style: normal; font-size: 11px; font-weight: 600; opacity: 0.75; }
  .bar.z i { opacity: 0.35; }
  .pips { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px; width: 100%; }
  .pips b { height: 5px; border-radius: 2px; }
  .rad { font-size: 12px; font-weight: 600; opacity: 0.8; }
  .swap { flex: 1; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; width: 100%; margin-top: 8px; }
  .side { display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .side .pic { height: 110px; overflow: hidden; }
  .side .pic img { max-height: 104px; max-width: 100%; }
  .arrow { display: flex; flex-direction: column; align-items: center; gap: 6px; }
  .arrow small { display: flex; flex-direction: column; font-family: 'Geologica', sans-serif; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; opacity: 0.8; }
  .arrow small b { font-family: 'Montserrat W', sans-serif; font-size: 22px; letter-spacing: 0; opacity: 1; }
  .lot.add { all: unset; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-height: 120px; border-radius: 16px; border: 2px dashed rgb(128 128 128 / 0.35); font-family: 'Geologica', sans-serif; font-size: 13px; font-weight: 600; opacity: 0.7; }
  .lot.add b { font-size: 28px; font-weight: 400; line-height: 1; }
  .lot.add:hover { opacity: 1; }
  .lots.one .lot.add, .lot.wide ~ .lot.add { grid-column: 1 / -1; min-height: 64px; flex-direction: row; }
  .mark { display: block; margin-top: 14px; text-align: right; font-size: 11px; font-weight: 700; opacity: 0.35; }

  /* ── Вид баннера: как вики NOVA — тёмные карточки, жёлтый, узор треугольников из угла ── */
  .banner { background: #121212; color: var(--ink); }
  .banner::before { content: ''; position: absolute; inset: 0; z-index: -1; background: url('../../assets/wiki-tri.svg') right top / 34px 30px repeat; opacity: 0.07; mask-image: linear-gradient(225deg, #000 0%, rgb(0 0 0 / 0.5) 25%, transparent 60%); }
  .srv { background: var(--a); color: #111; }
  .ct { background: #1e1e1e; } .ct small { color: #8b8b8b; }
  .lot:not(.add) { background: #1c1c1c; }
  .lot:not(.add)::before { content: ''; position: absolute; inset: 0; z-index: -1; background: url('../../assets/wiki-tri.svg') right top / 24px 21px repeat; opacity: 0.06; mask-image: linear-gradient(225deg, #000 0%, transparent 45%); }
  .mode { color: var(--a); } .m-buy .mode { color: #3ea6ff; }
  .hag { background: rgb(46 229 157 / 0.14); color: #2ee59d; }
  .ft { background: var(--a); color: #111; }
  .pips b { background: #2e2e2e; } .pips b.f { background: var(--a); }
  .arrow { color: var(--a); }
  .lot.add { color: #9a9a9a; }

  /* ═════════ Настройки справа ═════════ */
  .insp { position: sticky; top: 0; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; gap: 10px; padding: 18px; border-radius: 24px; background: var(--s1); }
  .insp::before { content: ''; position: absolute; inset: 0; z-index: -1; background: url('../../assets/wiki-tri.svg') right top / 30px 26px repeat; opacity: 0.07; mask-image: linear-gradient(225deg, #000 0%, rgb(0 0 0 / 0.5) 20%, transparent 45%); }
  .out { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding-bottom: 14px; margin-bottom: 4px; border-bottom: 1px solid rgb(255 255 255 / 0.07); }
  .out .seg { grid-column: 1 / -1; }
  h3 { margin: 4px 0 0; font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 17px; }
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
