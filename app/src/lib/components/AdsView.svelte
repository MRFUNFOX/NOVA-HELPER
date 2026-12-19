<script lang="ts">
  // Объявления: баннер для Discord (продажа, покупка, аренда, обмен) + готовая строка для объявления в игре.
  // МАКЕТ v4 19.12.2026: слева конструктор (профиль + лоты карточками), справа живой предпросмотр — правка прямо на баннере: нажали на лот или шапку — справа его настройки.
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
  let sel = $state<number | null>(1);
  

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
  function delCell(id: number) { const i = cells.findIndex((c) => c.id === id); cells.splice(i, 1); sel = null; }
  const MODE_TAB: Record<Mode, string> = { sell: 'Продажа', buy: 'Покупка', rent: 'Аренда', swap: 'Обмен' };
  const toggle = (id: number) => (sel = sel === id ? null : id);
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
  <!-- ═════ Конструктор ═════ -->
  <div class="build">
    <section class="card prof">
      <header class="ch"><span class="ci"><svg viewBox="0 0 24 24"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 8a7 7 0 0 1 14 0" /></svg></span><span><b>Профиль</b><small>Сервер и контакты на баннере</small></span></header>
      <div class="srvs" role="radiogroup" aria-label="Сервер">{#each SERVERS as s (s)}<button role="radio" aria-checked={server === s} class:on={server === s} onclick={() => (server = s)}>{s}</button>{/each}</div>
      {#each [{ k: 'nick', n: 'Ник в игре', ph: 'Имя Фамилия' }, { k: 'phone', n: 'Телефон', ph: '000-00-00' }, { k: 'discord', n: 'Discord', ph: 'ник' }] as const as f (f.k)}
        <label class="crow" class:off={!show[f.k]}>
          <span class="cl">{f.n}</span>
          {#if f.k === 'nick'}<input bind:value={nick} placeholder={f.ph} />{:else if f.k === 'phone'}<input bind:value={phone} placeholder={f.ph} />{:else}<input bind:value={discord} placeholder={f.ph} />{/if}
          <button class="tg" class:on={show[f.k]} role="switch" aria-checked={show[f.k]} aria-label="Показывать «{f.n}» на баннере" onclick={(e) => { e.preventDefault(); show[f.k] = !show[f.k]; }}><i></i></button>
        </label>
      {/each}
    </section>

    <section class="card">
      <header class="ch"><span class="ci"><svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h10" /></svg></span><span><b>Лоты</b><small>{cells.length} на баннере · нажмите, чтобы изменить</small></span></header>
      <div class="lots-ed">
        {#each cells as c, i (c.id)}
          <div class="le" class:open={sel === c.id}>
            <button class="lh" aria-expanded={sel === c.id} onclick={() => toggle(c.id)}>
              <span class="th">{#if c.mode === 'swap'}<svg viewBox="0 0 24 24"><path d="M4 8h14l-4-4M20 16H6l4 4" /></svg>{:else if c.item}<img src={c.item.img} alt="" />{:else}<i>+</i>{/if}</span>
              <span class="lt"><b>{c.mode === 'swap' ? `${c.give[0]?.n ?? '…'} → ${c.want[0]?.n ?? '…'}` : (c.item?.n ?? 'Предмет не выбран')}</b><small><em class="mb m-{c.mode}">{MODE_TAB[c.mode]}</em>{#if c.mode !== 'swap' && c.price}{money(c.price)}{/if}{#if c.haggle && c.mode !== 'swap'} · торг{/if}</small></span>
              <svg class="chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg>
            </button>
            {#if sel === c.id}
              <div class="lb">
                <div class="seg" role="radiogroup" aria-label="Тип лота">{#each ['sell', 'buy', 'rent', 'swap'] as const as m (m)}{#if m !== 'rent' || !c.item || isCar(c)}<button role="radio" aria-checked={c.mode === m} class:on={c.mode === m} onclick={() => (c.mode = m)}>{MODE_TAB[m]}</button>{/if}{/each}</div>
                {#if c.mode === 'swap'}
                  <div class="sw2">
                    {#each [['give', 'Отдаю'], ['want', 'Хочу']] as const as [slot, n] (slot)}
                      <div class="sd"><span class="cl">{n}</span>
                        {#each c[slot] as t, j (t.r + j)}<div class="mi"><img src={t.img} alt="" /><span>{t.n}</span><button class="x" aria-label="Убрать {t.n}" onclick={() => c[slot].splice(j, 1)}>×</button></div>{/each}
                        <button class="addi" onclick={() => (pickFor = { id: c.id, slot })}>+ Из каталога</button>
                      </div>
                    {/each}
                  </div>
                  <div class="seg" role="radiogroup" aria-label="Доплата">{#each [['none', 'Без доплаты'], ['mine', 'Доплачу я'], ['yours', 'Доплатите вы']] as const as [k, n] (k)}<button role="radio" aria-checked={c.extra === k} class:on={c.extra === k} onclick={() => (c.extra = k)}>{n}</button>{/each}</div>
                  {#if c.extra !== 'none'}<label class="fl"><span class="cl">Сумма доплаты, $</span><input type="number" min="0" step="10000" bind:value={c.extraSum} /></label>{/if}
                {:else}
                  <button class="item" onclick={() => (pickFor = { id: c.id, slot: 'item' })}>
                    {#if c.item}<img src={c.item.img} alt="" /><span><b>{c.item.n}</b><small>{c.item.sub}</small></span><em>Сменить</em>
                    {:else}<i>+</i><span><b>Выбрать предмет</b><small>Каталог NOVA: транспорт, предметы, одежда</small></span>{/if}
                  </button>
                  <div class="pr">
                    <label class="fl"><span class="cl">{c.mode === 'buy' ? 'Бюджет, $' : c.mode === 'rent' ? 'За сутки, $' : 'Цена, $'}</span><input type="number" min="0" step="10000" bind:value={c.price} /></label>
                    <button class="chk" class:on={c.haggle} role="switch" aria-checked={c.haggle} onclick={() => (c.haggle = !c.haggle)}><i></i>Торг</button>
                  </div>
                  {#if isCar(c)}
                    <div class="tune-ed">
                      <div class="tr"><span class="cl">Тюнинг</span><button class="chk" class:on={c.ft} role="switch" aria-checked={c.ft} onclick={() => (c.ft = !c.ft)}><i></i>F/T</button><button class="chk" class:on={c.radar} role="switch" aria-checked={c.radar} onclick={() => (c.radar = !c.radar)}><i></i>Антирадар</button></div>
                      {#each PARTS as p (p.k)}
                        <div class="pe" class:dim={c.ft}>
                          <span>{p.n}</span>
                          <span class="lv" role="radiogroup" aria-label={p.n}>
                            {#each [0, 1, 2, 3, 4] as n (n)}<button role="radio" aria-checked={lvl(c, p.k) === n} class:fill={n > 0 && lvl(c, p.k) >= n} class:on={lvl(c, p.k) === n} disabled={c.ft} onclick={() => (c.parts[p.k] = n)}>{n === 0 ? 'Сток' : n}</button>{/each}
                          </span>
                        </div>
                      {/each}
                    </div>
                  {/if}
                {/if}
                <button class="rm" onclick={() => delCell(c.id)}>Удалить лот</button>
              </div>
            {/if}
          </div>
        {/each}
        <button class="addlot" onclick={addCell}><span>+</span>Добавить лот</button>
      </div>
    </section>
  </div>

  <!-- ═════ Предпросмотр ═════ -->
  <div class="view">
    <div class="vbar">
      <span class="vt"><b>Предпросмотр</b><small>Так баннер увидят в Discord</small></span>
      <span class="grow"></span>
      <div class="acc" role="radiogroup" aria-label="Цвет акцента">{#each ACCENTS as a (a)}<button class="dot" role="radio" aria-checked={accent === a} class:on={accent === a} style="--c: {a}" aria-label="Цвет акцента" onclick={() => (accent = a)}></button>{/each}</div>
      <div class="seg sm" role="radiogroup" aria-label="Размер картинки">{#each [['1080', '1080p'], ['1440', '1440p'], ['4k', '4K']] as const as [k, n] (k)}<button role="radio" aria-checked={size === k} class:on={size === k} onclick={() => (size = k)}>{n}</button>{/each}</div>
    </div>

    <div class="stage">
      <div class="banner" style="--a: {accent}">
        <div class="bh">
          <span class="srv"><small>NOVA RP</small>{server}</span>
          <span class="cts">
            {#if show.nick && nick}<span class="ct"><small>Ник</small>{nick}</span>{/if}
            {#if show.phone && phone}<span class="ct"><small>Телефон</small>{phone}</span>{/if}
            {#if show.discord && discord}<span class="ct"><small>Discord</small>{discord}</span>{/if}
          </span>
        </div>
        <div class="bl">
          {#each cells as c (c.id)}
            <button class="bc m-{c.mode}" class:wide={c.mode === 'swap' || cells.length === 1} class:sel={sel === c.id} onclick={() => (sel = c.id)}>
              {#if c.mode === 'swap'}
                <span class="bm">{c.extra === 'mine' ? 'Обмен с моей доплатой' : c.extra === 'yours' ? 'Обмен с вашей доплатой' : 'Обмен'}</span>
                <span class="bsw">
                  <span class="bs">{#each c.give.length ? c.give : [null] as t, j (j)}<span class="bi">{#if t}<img src={t.img} alt="" />{/if}</span><b>{t?.n ?? 'Что отдаю'}</b>{/each}</span>
                  <span class="ba"><svg viewBox="0 0 24 24"><path d="M4 8h14l-4-4M20 16H6l4 4" /></svg>{#if c.extra !== 'none' && c.extraSum}<b>+{money(c.extraSum)}</b>{/if}</span>
                  <span class="bs">{#each c.want.length ? c.want : [null] as t, j (j)}<span class="bi">{#if t}<img src={t.img} alt="" />{/if}</span><b>{t?.n ?? 'Что хочу'}</b>{/each}</span>
                </span>
              {:else}
                <span class="bi big">{#if c.item}<img src={c.item.img} alt="" />{/if}</span>
                <span class="bt">
                  <span class="bm">{MODE[c.mode]}{#if c.haggle}<em>торг</em>{/if}</span>
                  <b class="bn">{c.item?.n ?? 'Название предмета'}</b>
                  {#if c.price}<span class="bp">{money(c.price)}{#if c.mode === 'rent'}<small>/ сутки</small>{/if}</span>{/if}
                </span>
                {#if isCar(c) && tuned(c)}
                  <span class="btn2">
                    {#each PARTS as p (p.k)}<span class="bpt" class:z={lvl(c, p.k) === 0}><small>{p.s}</small><span class="pp">{#each [1, 2, 3, 4] as n (n)}<i class:f={lvl(c, p.k) >= n}></i>{/each}</span></span>{/each}
                  </span>
                  {#if c.ft || c.radar}<span class="bx">{#if c.ft}<em class="hot">F/T</em>{/if}{#if c.radar}<em>Антирадар</em>{/if}</span>{/if}
                {/if}
              {/if}
            </button>
          {/each}
        </div>
        <span class="bf">Сделано в NOVA HELPER</span>
      </div>
    </div>

    <div class="acts">
      <button class="cta">Скопировать картинку</button>
      <button class="cta ghost" onclick={copyText}>{copied ? 'Текст скопирован' : 'Скопировать текст для игры'}</button>
    </div>
    <div class="line"><span class="cl">Текст для объявления в игре</span><p>{cells.map(lineOf).join('\n')}</p></div>
  </div>
</div>

{#if pickFor}<CatalogModal onpick={picked} onclose={() => (pickFor = null)} />{/if}

<style>
  .ads { --y: #ffc300; --ink: #f2f2f2; --mut: #8f8f8f; --s1: var(--k1, #1a1a1a); --s2: var(--k2, #232323); --s3: #2c2c2c;
    font-family: 'Geologica', var(--font, sans-serif); flex: 1; min-height: 0; overflow-y: auto; width: 100%; max-width: 1400px; margin: 0 auto; padding: 0 16px 28px; box-sizing: border-box;
    display: grid; grid-template-columns: 400px minmax(0, 1fr); gap: 20px; align-items: start; }
  button { font: inherit; color: inherit; }
  svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex-shrink: 0; }
  .grow { flex: 1; }
  .cl { font-size: 12px; font-weight: 500; color: var(--mut); }
  :is(button, input):focus-visible { outline: 2px solid var(--y); outline-offset: 2px; }

  /* ── Конструктор ── */
  .build { display: flex; flex-direction: column; gap: 14px; }
  .card { position: relative; isolation: isolate; overflow: hidden; border-radius: 24px; background: var(--s1); padding: 16px; display: flex; flex-direction: column; gap: 10px; }
  .card::before { content: ''; position: absolute; inset: 0; z-index: -1; background: url('../../assets/wiki-tri.svg') right top / 30px 26px repeat; opacity: 0.06; mask-image: linear-gradient(225deg, #000 0%, transparent 35%); }
  .ch { display: flex; align-items: center; gap: 12px; margin-bottom: 4px; }
  .ci { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: rgb(255 195 0 / 0.12); color: var(--y); }
  .ch > span:last-child { display: flex; flex-direction: column; }
  .ch b { font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 16px; }
  .ch small { font-size: 12.5px; color: var(--mut); }
  .srvs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .srvs button { all: unset; cursor: pointer; text-align: center; padding: 10px 0; border-radius: 12px; background: var(--s2); font-size: 13.5px; font-weight: 600; color: #cfcfcf; transition: background 0.15s, color 0.15s; }
  .srvs button:hover { background: var(--s3); }
  .srvs button.on { background: var(--y); color: #111; }
  .crow { display: grid; grid-template-columns: 92px minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 0 12px; height: 46px; border-radius: 12px; background: var(--s2); cursor: text; }
  .crow input { all: unset; min-width: 0; font-size: 14px; font-weight: 600; color: var(--ink); }
  .crow.off input { color: #6b6b6b; text-decoration: line-through; }
  .tg { all: unset; cursor: pointer; width: 34px; height: 20px; border-radius: 99px; background: #444; position: relative; transition: background 0.15s; }
  .tg i { position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: #ddd; transition: transform 0.15s; }
  .tg.on { background: var(--y); } .tg.on i { transform: translateX(14px); background: #111; }

  .lots-ed { display: flex; flex-direction: column; gap: 8px; }
  .le { border-radius: 16px; background: var(--s2); transition: box-shadow 0.15s; }
  .le.open { box-shadow: inset 0 0 0 1.5px var(--y); }
  .lh { all: unset; cursor: pointer; box-sizing: border-box; width: 100%; display: flex; align-items: center; gap: 12px; padding: 10px 12px; }
  .th { width: 56px; height: 42px; border-radius: 10px; background: rgb(0 0 0 / 0.25); display: grid; place-items: center; color: var(--y); flex-shrink: 0; }
  .th img { max-width: 52px; max-height: 38px; object-fit: contain; }
  .th i { font-style: normal; font-size: 20px; }
  .lt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .lt b { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .lt small { font-size: 12.5px; color: var(--mut); display: flex; align-items: center; gap: 8px; }
  .mb { font-style: normal; font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 6px; background: rgb(255 195 0 / 0.14); color: var(--y); }
  .mb.m-buy { background: rgb(62 166 255 / 0.14); color: #5cb4ff; }
  .mb.m-swap { background: rgb(176 124 255 / 0.16); color: #c4a0ff; }
  .mb.m-rent { background: rgb(46 229 157 / 0.14); color: #2ee59d; }
  .chev { color: var(--mut); transition: transform 0.2s; }
  .le.open .chev { transform: rotate(180deg); color: var(--y); }
  .lb { display: flex; flex-direction: column; gap: 10px; padding: 2px 12px 12px; }
  .seg { display: flex; gap: 2px; padding: 3px; border-radius: 12px; background: rgb(0 0 0 / 0.28); }
  .seg button { all: unset; cursor: pointer; flex: 1; text-align: center; padding: 8px 6px; border-radius: 9px; font-size: 13px; font-weight: 600; color: #bdbdbd; white-space: nowrap; transition: background 0.15s, color 0.15s; }
  .seg button:hover { color: #fff; }
  .seg button.on { background: var(--ink); color: #111; }
  .seg.sm { background: var(--s1); }
  .seg.sm button { padding: 6px 12px; flex: none; }
  .item { all: unset; cursor: pointer; box-sizing: border-box; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 14px; background: rgb(0 0 0 / 0.28); transition: box-shadow 0.15s; }
  .item:hover { box-shadow: inset 0 0 0 1px rgb(255 195 0 / 0.6); }
  .item img { width: 64px; height: 46px; object-fit: contain; }
  .item > i { width: 64px; height: 46px; display: grid; place-items: center; font-style: normal; font-size: 22px; color: var(--y); border-radius: 10px; border: 1.5px dashed rgb(255 195 0 / 0.5); box-sizing: border-box; }
  .item span { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .item b { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .item small { font-size: 12px; color: var(--mut); }
  .item em { font-style: normal; font-size: 12px; font-weight: 600; color: var(--y); }
  .pr { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
  .fl { display: flex; flex-direction: column; justify-content: center; gap: 2px; padding: 8px 12px; border-radius: 12px; background: rgb(0 0 0 / 0.28); }
  .fl input { all: unset; font-family: 'Montserrat W', sans-serif; font-size: 17px; font-weight: 800; color: var(--ink); }
  .chk { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; padding: 0 14px; min-height: 36px; border-radius: 12px; background: rgb(0 0 0 / 0.28); font-size: 13px; font-weight: 600; color: #cfcfcf; }
  .chk i { width: 16px; height: 16px; border-radius: 5px; box-shadow: inset 0 0 0 2px #5a5a5a; transition: background 0.15s; }
  .chk.on { color: #fff; }
  .chk.on i { background: var(--y) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23111' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12l5 5 9-10'/%3E%3C/svg%3E") center / 12px no-repeat; box-shadow: none; }
  .tune-ed { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 14px; background: rgb(0 0 0 / 0.28); }
  .tr { display: flex; align-items: center; gap: 6px; margin-bottom: 2px; }
  .tr .cl { flex: 1; }
  .tr .chk { min-height: 30px; padding: 0 10px; background: var(--s3); }
  .pe { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; font-weight: 500; }
  .pe.dim { opacity: 0.45; }
  .lv { display: flex; gap: 3px; }
  .lv button { all: unset; cursor: pointer; min-width: 28px; height: 28px; padding: 0 7px; box-sizing: border-box; display: grid; place-items: center; border-radius: 8px; font-size: 12px; font-weight: 700; background: var(--s3); color: #8a8a8a; transition: background 0.15s, color 0.15s; }
  .lv button.fill { background: rgb(255 195 0 / 0.2); color: var(--y); }
  .lv button.on { background: var(--y); color: #111; }
  .lv button:first-child.on { background: var(--ink); }
  .lv button:disabled { cursor: default; }
  .sw2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .sd { display: flex; flex-direction: column; gap: 6px; padding: 10px; border-radius: 12px; background: rgb(0 0 0 / 0.28); }
  .mi { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; }
  .mi img { width: 40px; height: 30px; object-fit: contain; }
  .mi span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .x { all: unset; cursor: pointer; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 6px; color: var(--mut); font-size: 16px; }
  .x:hover { background: var(--s3); color: #fff; }
  .addi { all: unset; cursor: pointer; font-size: 13px; font-weight: 600; color: var(--y); padding: 4px 0; }
  .rm { all: unset; cursor: pointer; align-self: flex-start; font-size: 12.5px; font-weight: 600; color: #ff7a7a; padding: 4px 0; }
  .addlot { all: unset; cursor: pointer; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 10px; height: 52px; border-radius: 16px; border: 1.5px dashed rgb(255 255 255 / 0.14); font-size: 14px; font-weight: 600; color: #cfcfcf; transition: border-color 0.15s, color 0.15s; }
  .addlot span { color: var(--y); font-size: 20px; }
  .addlot:hover { border-color: var(--y); color: #fff; }

  /* ── Предпросмотр ── */
  .view { position: sticky; top: 0; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .vbar { display: flex; align-items: center; gap: 12px; }
  .vt { display: flex; flex-direction: column; }
  .vt b { font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 16px; }
  .vt small { font-size: 12.5px; color: var(--mut); }
  .acc { display: flex; gap: 6px; padding: 7px 10px; border-radius: 99px; background: var(--s1); }
  .dot { all: unset; cursor: pointer; width: 18px; height: 18px; border-radius: 50%; background: var(--c); }
  .dot.on { box-shadow: 0 0 0 2px var(--s1), 0 0 0 4px var(--c); }
  .stage { border-radius: 24px; padding: 20px; background: #0b0b0b repeating-conic-gradient(#0f0f0f 0 25%, #0b0b0b 0 50%) 0 0 / 24px 24px; }
  .acts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .cta { all: unset; cursor: pointer; text-align: center; padding: 13px; border-radius: 14px; font-size: 14px; font-weight: 700; background: var(--y); color: #111; transition: filter 0.15s; }
  .cta:hover { filter: brightness(1.08); }
  .cta.ghost { background: var(--s1); color: var(--ink); }
  .line { border-radius: 16px; background: var(--s1); padding: 12px 16px; }
  .line p { margin: 6px 0 0; font-size: 13px; line-height: 1.6; color: #d6d6d6; white-space: pre-wrap; }

  /* ── Баннер ── */
  .banner { --a: #ffc300; position: relative; isolation: isolate; overflow: hidden; border-radius: 20px; padding: 20px; background: #151515; color: var(--ink); }
  .banner::before { content: ''; position: absolute; inset: 0; z-index: -1; background: url('../../assets/wiki-tri.svg') right top / 34px 30px repeat; opacity: 0.08; mask-image: linear-gradient(225deg, #000 0%, transparent 40%); }
  .bh { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; }
  .srv { display: flex; flex-direction: column; padding: 8px 16px; border-radius: 12px; background: var(--a); color: #111; font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 19px; line-height: 1.1; }
  .srv small { font-family: 'Geologica', sans-serif; font-size: 10.5px; font-weight: 600; opacity: 0.7; }
  .cts { display: flex; gap: 8px; margin-left: auto; flex-wrap: wrap; justify-content: flex-end; }
  .ct { display: flex; flex-direction: column; padding: 8px 14px; border-radius: 12px; background: #202020; font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 15px; line-height: 1.15; }
  .ct small { font-family: 'Geologica', sans-serif; font-size: 10.5px; font-weight: 500; color: #8f8f8f; }
  .bl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .bc { all: unset; cursor: pointer; box-sizing: border-box; position: relative; display: flex; flex-direction: column; min-height: 250px; padding: 14px; border-radius: 16px; background: #1d1d1d; overflow: hidden; transition: box-shadow 0.15s; }
  .bc:hover { box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.14); }
  .bc.sel { box-shadow: inset 0 0 0 1.5px rgb(255 195 0 / 0.55); }
  .bc.wide { grid-column: 1 / -1; min-height: 210px; }
  .bi { display: grid; place-items: center; height: 96px; }
  .bi.big { flex: 1; min-height: 120px; border-radius: 12px; background: radial-gradient(60% 70% at 50% 60%, rgb(255 255 255 / 0.05), transparent 70%); }
  .bi img { max-width: 92%; max-height: 100%; object-fit: contain; }
  .bi.big img { max-height: 140px; }
  .bt { display: flex; flex-direction: column; gap: 2px; margin-top: 10px; }
  .bm { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700; color: var(--a); }
  .m-buy .bm { color: #5cb4ff; } .m-rent .bm { color: #2ee59d; } .m-swap .bm { color: #c4a0ff; }
  .bm em { font-style: normal; font-size: 10.5px; padding: 2px 7px; border-radius: 6px; background: rgb(46 229 157 / 0.14); color: #2ee59d; }
  .bn { font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 17px; line-height: 1.2; }
  .bp { font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 26px; line-height: 1.1; color: var(--a); }
  .m-buy .bp { color: #5cb4ff; }
  .bp small { font-family: 'Geologica', sans-serif; font-size: 12px; font-weight: 600; color: #8f8f8f; margin-left: 6px; }
  .btn2 { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-top: 12px; padding-top: 10px; border-top: 1px solid rgb(255 255 255 / 0.06); }
  .bpt { display: flex; flex-direction: column; gap: 4px; }
  .bpt small { font-size: 10.5px; font-weight: 600; color: #a5a5a5; }
  .bpt.z small { color: #5c5c5c; }
  .pp { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px; }
  .pp i { height: 4px; border-radius: 2px; background: #2f2f2f; }
  .pp i.f { background: var(--a); }
  .bx { display: flex; gap: 6px; margin-top: 8px; }
  .bx em { font-style: normal; font-size: 10.5px; font-weight: 700; padding: 3px 8px; border-radius: 6px; background: #282828; color: #cfcfcf; }
  .bx em.hot { background: var(--a); color: #111; }
  .bsw { flex: 1; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; margin-top: 6px; }
  .bs { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; }
  .bs b { font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 15px; }
  .bs .bi { width: 100%; }
  .bs .bi img { max-height: 92px; }
  .ba { display: flex; flex-direction: column; align-items: center; gap: 6px; color: var(--a); }
  .ba svg { width: 34px; height: 34px; }
  .ba b { font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 18px; }
  .bf { display: block; margin-top: 12px; text-align: right; font-size: 10.5px; font-weight: 600; color: #4f4f4f; }

  @media (max-width: 1180px) { .ads { grid-template-columns: 1fr; } .view { position: static; } }
  @media (prefers-reduced-motion: reduce) { .ads * { transition: none !important; } }
</style>
