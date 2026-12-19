<script lang="ts">
  // Объявления: баннер для Discord (продажа, покупка, аренда, обмен) + готовая строка для объявления в игре.
  // МАКЕТ v5 19.12.2026: мастер по шагам (Профиль → Лоты → Вид → Готово), к любому шагу можно вернуться — правка прямо на баннере: нажали на лот или шапку — справа его настройки.
  // Состояние пока не сохраняется и картинка не выгружается; сначала утверждаем вид.
  import '../../assets/fonts/wiki-fonts.css';
  import type { Thing } from '../catalogPick';
  import CatalogModal from './CatalogModal.svelte';
  import star from '../../assets/center-star.svg';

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
  let sel = $state<number | null>(null);
  let step = $state(0);
  let seen = $state(0); // до какого шага уже дошли
  const STEPS = ['Профиль', 'Лоты', 'Вид', 'Готово'];
  function go(n: number) { step = n; seen = Math.max(seen, n); sel = null; }
  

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
  const curLot = $derived(cells.find((c) => c.id === sel));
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
  <!-- Шаги -->
  <ol class="steps">
    {#each STEPS as n, i (n)}
      <li class:on={step === i} class:done={i < step || (i <= seen && i !== step)}>
        <button disabled={i > seen} onclick={() => go(i)} aria-current={step === i ? 'step' : undefined}>
          <span class="sn">{#if i < seen && step !== i}<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10" /></svg>{:else}{i + 1}{/if}</span>
          <span class="st">{n}</span>
        </button>
      </li>
    {/each}
  </ol>

  <div class="body" class:final={step === 3}>
    {#if step < 3}
      <section class="pane">
        {#if step === 0}
          <h2>Кто продаёт</h2>
          <p class="hint">Эти данные будут в шапке баннера. Ненужное можно скрыть.</p>
          <span class="cl">Сервер</span>
          <div class="srvs" role="radiogroup" aria-label="Сервер">{#each SERVERS as sv (sv)}<button role="radio" aria-checked={server === sv} class:on={server === sv} onclick={() => (server = sv)}>{sv}</button>{/each}</div>
          {#each [{ k: 'nick', n: 'Ник в игре', ph: 'Имя Фамилия' }, { k: 'phone', n: 'Телефон в игре', ph: '000-00-00' }, { k: 'discord', n: 'Discord', ph: 'ваш ник' }] as const as f (f.k)}
            <label class="big" class:off={!show[f.k]}>
              <span class="bl2"><span class="cl">{f.n}</span>
                {#if f.k === 'nick'}<input bind:value={nick} placeholder={f.ph} />{:else if f.k === 'phone'}<input bind:value={phone} placeholder={f.ph} />{:else}<input bind:value={discord} placeholder={f.ph} />{/if}
              </span>
              <button class="tg" class:on={show[f.k]} role="switch" aria-checked={show[f.k]} aria-label="Показывать «{f.n}» на баннере" onclick={(e) => { e.preventDefault(); show[f.k] = !show[f.k]; }}><i></i></button>
            </label>
          {/each}

        {:else if step === 1 && !curLot}
          <h2>Что в объявлении</h2>
          <p class="hint">Добавьте вещи, которые продаёте, покупаете, сдаёте или меняете.</p>
          <div class="list">
            {#each cells as c (c.id)}
              <div class="lrow">
                <button class="lopen" onclick={() => (sel = c.id)}>
                  <span class="th">{#if c.mode === 'swap'}<svg viewBox="0 0 24 24"><path d="M4 8h14l-4-4M20 16H6l4 4" /></svg>{:else if c.item}<img src={c.item.img} alt="" />{:else}<i>?</i>{/if}</span>
                  <span class="lt"><b>{c.mode === 'swap' ? `${c.give[0]?.n ?? '…'} → ${c.want[0]?.n ?? '…'}` : (c.item?.n ?? 'Предмет не выбран')}</b><small><em class="mb m-{c.mode}">{MODE_TAB[c.mode]}</em>{#if c.mode !== 'swap' && c.price}{money(c.price)}{/if}</small></span>
                  <span class="ed">Изменить</span>
                </button>
                <button class="x" aria-label="Удалить лот" onclick={() => delCell(c.id)}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
              </div>
            {/each}
            <button class="addlot" onclick={addCell}><span>+</span>Добавить лот</button>
          </div>

        {:else if step === 1 && curLot}
          {@const c = curLot}
          <button class="back" onclick={() => (sel = null)}><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" /></svg>Все лоты</button>
          <h2>Лот {cells.indexOf(c) + 1}</h2>
          <span class="cl">Что делаем</span>
          <div class="modes" role="radiogroup" aria-label="Тип лота">
            {#each ['sell', 'buy', 'rent', 'swap'] as const as m (m)}{#if m !== 'rent' || !c.item || isCar(c)}
              <button role="radio" aria-checked={c.mode === m} class:on={c.mode === m} class="m-{m}" onclick={() => (c.mode = m)}><b>{MODE_TAB[m]}</b></button>
            {/if}{/each}
          </div>
          {#if c.mode === 'swap'}
            <div class="sw2">
              {#each [['give', 'Отдаю'], ['want', 'Хочу взамен']] as const as [slot, n] (slot)}
                <div class="sd"><span class="cl">{n}</span>
                  {#each c[slot] as t, j (t.r + j)}<div class="mi"><img src={t.img} alt="" /><span>{t.n}</span><button class="x sm" aria-label="Убрать {t.n}" onclick={() => c[slot].splice(j, 1)}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button></div>{/each}
                  <button class="addi" onclick={() => (pickFor = { id: c.id, slot })}>+ Из каталога</button>
                </div>
              {/each}
            </div>
            <span class="cl">Доплата</span>
            <div class="seg" role="radiogroup" aria-label="Доплата">{#each [['none', 'Без доплаты'], ['mine', 'Доплачу я'], ['yours', 'Доплатите вы']] as const as [k, n] (k)}<button role="radio" aria-checked={c.extra === k} class:on={c.extra === k} onclick={() => (c.extra = k)}>{n}</button>{/each}</div>
            {#if c.extra !== 'none'}<label class="big"><span class="bl2"><span class="cl">Сумма доплаты, $</span><input type="number" min="0" step="10000" bind:value={c.extraSum} /></span></label>{/if}
          {:else}
            <span class="cl">Предмет</span>
            <button class="item" onclick={() => (pickFor = { id: c.id, slot: 'item' })}>
              {#if c.item}<img src={c.item.img} alt="" /><span><b>{c.item.n}</b><small>{c.item.sub}</small></span><em>Сменить</em>
              {:else}<i>+</i><span><b>Выбрать из каталога NOVA</b><small>Транспорт, предметы, одежда, тюнинг</small></span>{/if}
            </button>
            <div class="pr">
              <label class="big"><span class="bl2"><span class="cl">{c.mode === 'buy' ? 'Бюджет, $' : c.mode === 'rent' ? 'Цена за сутки, $' : 'Цена, $'}</span><input type="number" min="0" step="10000" bind:value={c.price} /></span></label>
              <button class="chk" class:on={c.haggle} role="switch" aria-checked={c.haggle} onclick={() => (c.haggle = !c.haggle)}><i></i>Торг</button>
            </div>
            {#if isCar(c)}
              <details class="tune" open={tuned(c)}>
                <summary><span>Тюнинг машины</span><small>{c.ft ? 'F/T' : PARTS.filter((p) => c.parts[p.k]).length ? `${PARTS.filter((p) => c.parts[p.k]).length} из 5 деталей` : 'Сток'}{c.radar ? ' · антирадар' : ''}</small><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg></summary>
                <div class="tr"><button class="chk" class:on={c.ft} role="switch" aria-checked={c.ft} onclick={() => (c.ft = !c.ft)}><i></i>F/T — полный тюнинг</button><button class="chk" class:on={c.radar} role="switch" aria-checked={c.radar} onclick={() => (c.radar = !c.radar)}><i></i>Антирадар</button></div>
                {#each PARTS as p (p.k)}
                  <div class="pe" class:dim={c.ft}>
                    <span>{p.n}</span>
                    <span class="lv" role="radiogroup" aria-label={p.n}>{#each [0, 1, 2, 3, 4] as n (n)}<button role="radio" aria-checked={lvl(c, p.k) === n} class:fill={n > 0 && lvl(c, p.k) >= n} class:on={lvl(c, p.k) === n} disabled={c.ft} onclick={() => (c.parts[p.k] = n)}>{n === 0 ? 'Сток' : n}</button>{/each}</span>
                  </div>
                {/each}
              </details>
            {/if}
          {/if}

        {:else if step === 2}
          <h2>Как выглядит</h2>
          <p class="hint">Цвет акцента и размер картинки. Остальное мы уже оформили.</p>
          <span class="cl">Цвет акцента</span>
          <div class="accs" role="radiogroup" aria-label="Цвет акцента">{#each ACCENTS as a (a)}<button role="radio" aria-checked={accent === a} class:on={accent === a} style="--c: {a}" aria-label="Цвет {a}" onclick={() => (accent = a)}><i></i></button>{/each}</div>
          <span class="cl">Размер картинки</span>
          <div class="sizes" role="radiogroup" aria-label="Размер картинки">{#each [['1080', '1080p', 'Хватит для Discord'], ['1440', '1440p', 'Чётче на больших экранах'], ['4k', '4K', 'Максимум, файл тяжелее']] as const as [k, n, d] (k)}<button role="radio" aria-checked={size === k} class:on={size === k} onclick={() => (size = k)}><b>{n}</b><small>{d}</small></button>{/each}</div>
        {/if}

        <div class="nav">
          {#if step > 0 && !(step === 1 && curLot)}<button class="ghost" onclick={() => go(step - 1)}>Назад</button>{/if}
          <span class="grow"></span>
          {#if step === 1 && curLot}<button class="next" onclick={() => (sel = null)}>Готово, к лотам</button>
          {:else}<button class="next" onclick={() => go(step + 1)}>{step === 2 ? 'Показать баннер' : 'Далее'}</button>{/if}
        </div>
      </section>
    {/if}

    <!-- Баннер: справа на шагах 1–3, крупно на «Готово» -->
    <div class="view">
      {#if step === 3}
        <div class="sum">
          <button onclick={() => go(0)}><small>Профиль</small><b>{server} · {[show.nick && nick, show.phone && phone].filter(Boolean).join(' · ')}</b></button>
          <button onclick={() => go(1)}><small>Лоты</small><b>{cells.length} шт.</b></button>
          <button onclick={() => go(2)}><small>Вид</small><b><i class="cdot" style="--c: {accent}"></i>{size === '4k' ? '4K' : size + 'p'}</b></button>
        </div>
      {/if}
      <div class="stage">
        <div class="banner" style="--a: {accent}">
          <img class="bstar" src={star} alt="" />
          <div class="bh">
            <span class="who">
              <b>{show.nick && nick ? nick : 'Объявление'}</b>
              <small><i class="srvt">{server}</i>NOVA RP</small>
            </span>
            <span class="cts">
              {#if show.phone && phone}<span class="ct"><svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg><span><small>Телефон</small>{phone}</span></span>{/if}
              {#if show.discord && discord}<span class="ct"><svg viewBox="0 0 24 24"><path d="M8 17c-3 0-5-1-5-1l1-9 3-1 1 2h8l1-2 3 1 1 9s-2 1-5 1l-1-2" /><circle cx="9" cy="12" r="1" /><circle cx="15" cy="12" r="1" /></svg><span><small>Discord</small>{discord}</span></span>{/if}
            </span>
          </div>
          <div class="bl">
            {#each cells as c (c.id)}
              <div class="bc m-{c.mode}" class:wide={c.mode === 'swap' || cells.length === 1} class:sel={sel === c.id}>
                <span class="rib">{c.mode === 'swap' ? 'Обмен' : MODE[c.mode]}</span>
                {#if c.haggle && c.mode !== 'swap'}<span class="hg">Торг</span>{/if}
                {#if c.mode === 'swap'}
                  <span class="bsw">
                    <span class="bs">{#each c.give.length ? c.give : [null] as t, j (j)}<span class="bi">{#if t}<img src={t.img} alt="" />{/if}</span><b>{t?.n ?? 'Что отдаю'}</b>{/each}<small>Отдаю</small></span>
                    <span class="ba"><i><svg viewBox="0 0 24 24"><path d="M4 8h14l-4-4M20 16H6l4 4" /></svg></i>{#if c.extra !== 'none' && c.extraSum}<b>+{money(c.extraSum)}</b><small>{c.extra === 'mine' ? 'доплачу я' : 'доплатите вы'}</small>{/if}</span>
                    <span class="bs">{#each c.want.length ? c.want : [null] as t, j (j)}<span class="bi">{#if t}<img src={t.img} alt="" />{/if}</span><b>{t?.n ?? 'Что хочу'}</b>{/each}<small>Хочу</small></span>
                  </span>
                {:else}
                  <span class="bi big">{#if c.item}<img src={c.item.img} alt="" />{/if}</span>
                  <b class="bn">{c.item?.n ?? 'Название предмета'}</b>
                  {#if c.price}<span class="bp">{money(c.price)}{#if c.mode === 'rent'}<small>/сутки</small>{/if}</span>{:else if c.mode === 'buy'}<span class="bp sm">Цена договорная</span>{/if}
                  {#if isCar(c) && tuned(c)}
                    {#if c.ft}<span class="ftw">F/T<small>полный тюнинг</small></span>
                    {:else}<span class="tiles">{#each PARTS as p (p.k)}<span class="tile" class:z={lvl(c, p.k) === 0}><b>{lvl(c, p.k) || '—'}</b><small>{p.s}</small></span>{/each}</span>{/if}
                    {#if c.radar}<span class="radw"><svg viewBox="0 0 24 24"><path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" /><path d="M9 12l2 2 4-4" /></svg>Антирадар</span>{/if}
                  {/if}
                {/if}
              </div>
            {/each}
          </div>
          <div class="bf"><span class="wm">NOVA <i>HELPER</i></span><span>Объявление создано в хелпере</span></div>
        </div>
      </div>
      {#if step === 3}
        <div class="acts">
          <button class="cta">Скопировать картинку</button>
          <button class="cta ghost" onclick={copyText}>{copied ? 'Текст скопирован' : 'Скопировать текст для игры'}</button>
        </div>
        <div class="line"><span class="cl">Текст для объявления в игре</span><p>{cells.map(lineOf).join('\n')}</p></div>
      {/if}
    </div>
  </div>
</div>

{#if pickFor}<CatalogModal onpick={picked} onclose={() => (pickFor = null)} />{/if}

<style>
  .ads { --y: #ffc300; --ink: #f2f2f2; --mut: #8f8f8f; --s1: var(--k1, #1a1a1a); --s2: var(--k2, #232323); --s3: #2c2c2c;
    font-family: 'Geologica', var(--font, sans-serif); flex: 1; min-height: 0; overflow-y: auto; width: 100%; max-width: 1400px; margin: 0 auto; padding: 0 16px 28px; box-sizing: border-box;
    display: flex; flex-direction: column; gap: 16px; }
  button { font: inherit; color: inherit; }
  svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex-shrink: 0; }
  .grow { flex: 1; }
  .cl { font-size: 12px; font-weight: 500; color: var(--mut); }
  :is(button, input):focus-visible { outline: 2px solid var(--y); outline-offset: 2px; }

  /* ── Конструктор ── */
  .srvs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .srvs button { all: unset; cursor: pointer; text-align: center; padding: 10px 0; border-radius: 12px; background: var(--s2); font-size: 13.5px; font-weight: 600; color: #cfcfcf; transition: background 0.15s, color 0.15s; }
  .srvs button:hover { background: var(--s3); }
  .srvs button.on { background: var(--y); color: #111; }
  .tg { all: unset; cursor: pointer; width: 34px; height: 20px; border-radius: 99px; background: #444; position: relative; transition: background 0.15s; }
  .tg i { position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: #ddd; transition: transform 0.15s; }
  .tg.on { background: var(--y); } .tg.on i { transform: translateX(14px); background: #111; }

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
  .seg { display: flex; gap: 2px; padding: 3px; border-radius: 12px; background: rgb(0 0 0 / 0.28); }
  .seg button { all: unset; cursor: pointer; flex: 1; text-align: center; padding: 8px 6px; border-radius: 9px; font-size: 13px; font-weight: 600; color: #bdbdbd; white-space: nowrap; transition: background 0.15s, color 0.15s; }
  .seg button:hover { color: #fff; }
  .seg button.on { background: var(--ink); color: #111; }
  .item { all: unset; cursor: pointer; box-sizing: border-box; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 14px; background: rgb(0 0 0 / 0.28); transition: box-shadow 0.15s; }
  .item:hover { box-shadow: inset 0 0 0 1px rgb(255 195 0 / 0.6); }
  .item img { width: 64px; height: 46px; object-fit: contain; }
  .item > i { width: 64px; height: 46px; display: grid; place-items: center; font-style: normal; font-size: 22px; color: var(--y); border-radius: 10px; border: 1.5px dashed rgb(255 195 0 / 0.5); box-sizing: border-box; }
  .item span { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .item b { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .item small { font-size: 12px; color: var(--mut); }
  .item em { font-style: normal; font-size: 12px; font-weight: 600; color: var(--y); }
  .pr { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
  .chk { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; padding: 0 14px; min-height: 36px; border-radius: 12px; background: rgb(0 0 0 / 0.28); font-size: 13px; font-weight: 600; color: #cfcfcf; }
  .chk i { width: 16px; height: 16px; border-radius: 5px; box-shadow: inset 0 0 0 2px #5a5a5a; transition: background 0.15s; }
  .chk.on { color: #fff; }
  .chk.on i { background: var(--y) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23111' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12l5 5 9-10'/%3E%3C/svg%3E") center / 12px no-repeat; box-shadow: none; }
  .tune-ed { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 14px; background: rgb(0 0 0 / 0.28); }
  .tr { display: flex; align-items: center; gap: 6px; margin-bottom: 2px; }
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
  .addlot { all: unset; cursor: pointer; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 10px; height: 52px; border-radius: 16px; border: 1.5px dashed rgb(255 255 255 / 0.14); font-size: 14px; font-weight: 600; color: #cfcfcf; transition: border-color 0.15s, color 0.15s; }
  .addlot span { color: var(--y); font-size: 20px; }
  .addlot:hover { border-color: var(--y); color: #fff; }


  /* Шаги */
  .steps { list-style: none; margin: 0; padding: 6px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; border-radius: 20px; background: var(--s1); }
  .steps button { all: unset; cursor: pointer; box-sizing: border-box; width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 14px; transition: background 0.15s; }
  .steps button:disabled { cursor: default; opacity: 0.4; }
  .steps button:not(:disabled):hover { background: var(--s2); }
  .sn { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-size: 13px; font-weight: 800; background: var(--s3); color: #cfcfcf; flex-shrink: 0; }
  .sn svg { width: 15px; height: 15px; stroke-width: 3; }
  .st { font-size: 14px; font-weight: 600; }
  .steps li.done .sn { background: rgb(255 195 0 / 0.16); color: var(--y); }
  .steps li.on button { background: var(--s2); }
  .steps li.on .sn { background: var(--y); color: #111; }

  .body { display: grid; grid-template-columns: minmax(360px, 440px) minmax(0, 1fr); gap: 20px; align-items: start; }
  .body.final { grid-template-columns: minmax(0, 1fr); max-width: 1000px; margin: 0 auto; width: 100%; }
  .pane { position: relative; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; gap: 10px; padding: 22px; border-radius: 24px; background: var(--s1); min-height: 420px; }
  .pane::before { content: ''; position: absolute; inset: 0; z-index: -1; background: url('../../assets/wiki-tri.svg') right top / 30px 26px repeat; opacity: 0.06; mask-image: linear-gradient(225deg, #000 0%, transparent 35%); }
  h2 { margin: 0; font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 22px; }
  .hint { margin: -4px 0 8px; font-size: 13.5px; color: var(--mut); line-height: 1.45; }
  .pane > .cl { margin-top: 6px; }
  .big { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; background: var(--s2); cursor: text; }
  .bl2 { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .big input { all: unset; font-size: 16px; font-weight: 600; color: var(--ink); }
  .big.off input { color: #666; text-decoration: line-through; }
  .list { display: flex; flex-direction: column; gap: 8px; }
  .lrow { display: flex; align-items: center; gap: 6px; }
  .lopen { all: unset; cursor: pointer; box-sizing: border-box; flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 16px; background: var(--s2); transition: box-shadow 0.15s; }
  .lopen:hover { box-shadow: inset 0 0 0 1px rgb(255 195 0 / 0.5); }
  .ed { font-size: 12.5px; font-weight: 600; color: var(--y); }
  .x svg { width: 16px; height: 16px; }
  .x { width: 36px; height: 36px; border-radius: 10px; }
  .x.sm { width: 26px; height: 26px; }
  .back { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; align-self: flex-start; font-size: 13px; font-weight: 600; color: var(--mut); }
  .back:hover { color: #fff; }
  .modes { display: grid; grid-template-columns: repeat(auto-fit, minmax(80px, 1fr)); gap: 6px; }
  .modes button { all: unset; cursor: pointer; text-align: center; padding: 12px 0; border-radius: 12px; background: var(--s2); font-size: 14px; color: #cfcfcf; transition: background 0.15s, color 0.15s; }
  .modes button.on { background: var(--y); color: #111; }
  .modes button.m-buy.on { background: #5cb4ff; } .modes button.m-rent.on { background: #2ee59d; } .modes button.m-swap.on { background: #c4a0ff; }
  .tune { border-radius: 14px; background: var(--s2); padding: 0 14px; }
  .tune summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 13px 0; font-size: 14px; font-weight: 600; }
  .tune summary::-webkit-details-marker { display: none; }
  .tune summary span { flex: 1; }
  .tune summary small { font-size: 12.5px; color: var(--y); font-weight: 600; }
  .tune summary svg { color: var(--mut); transition: transform 0.2s; }
  .tune[open] summary svg { transform: rotate(180deg); }
  .tune .tr { display: flex; gap: 6px; margin-bottom: 10px; }
  .tune .pe { padding: 4px 0; }
  .tune .pe:last-child { padding-bottom: 14px; }
  .accs { display: flex; gap: 10px; }
  .accs button { all: unset; cursor: pointer; width: 48px; height: 48px; border-radius: 14px; background: var(--s2); display: grid; place-items: center; transition: box-shadow 0.15s; }
  .accs i { width: 24px; height: 24px; border-radius: 50%; background: var(--c); }
  .accs button.on { box-shadow: inset 0 0 0 2px var(--c); }
  .sizes { display: flex; flex-direction: column; gap: 6px; }
  .sizes button { all: unset; cursor: pointer; display: flex; align-items: baseline; gap: 12px; padding: 13px 14px; border-radius: 14px; background: var(--s2); transition: box-shadow 0.15s; }
  .sizes b { font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 16px; min-width: 56px; }
  .sizes small { font-size: 13px; color: var(--mut); }
  .sizes button.on { box-shadow: inset 0 0 0 2px var(--y); }
  .nav { display: flex; align-items: center; gap: 8px; margin-top: auto; padding-top: 14px; }
  .nav button { all: unset; cursor: pointer; padding: 12px 22px; border-radius: 14px; font-size: 14px; font-weight: 700; }
  .nav .next { background: var(--y); color: #111; }
  .nav .ghost { background: var(--s2); color: var(--ink); }
  .sum { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 8px; }
  .sum button { all: unset; cursor: pointer; display: flex; flex-direction: column; gap: 2px; padding: 12px 16px; border-radius: 16px; background: var(--s1); transition: box-shadow 0.15s; min-width: 0; }
  .sum button:hover { box-shadow: inset 0 0 0 1px var(--y); }
  .sum small { font-size: 12px; color: var(--mut); }
  .sum small::after { content: ' · изменить'; color: var(--y); }
  .sum b { display: flex; align-items: center; gap: 8px; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cdot { width: 12px; height: 12px; border-radius: 50%; background: var(--c); }
  .bc { cursor: default; }

  /* ── Предпросмотр ── */
  .view { position: sticky; top: 0; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .stage { border-radius: 24px; padding: 20px; background: #0b0b0b repeating-conic-gradient(#0f0f0f 0 25%, #0b0b0b 0 50%) 0 0 / 24px 24px; }
  .acts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .cta { all: unset; cursor: pointer; text-align: center; padding: 13px; border-radius: 14px; font-size: 14px; font-weight: 700; background: var(--y); color: #111; transition: filter 0.15s; }
  .cta:hover { filter: brightness(1.08); }
  .cta.ghost { background: var(--s1); color: var(--ink); }
  .line { border-radius: 16px; background: var(--s1); padding: 12px 16px; }
  .line p { margin: 6px 0 0; font-size: 13px; line-height: 1.6; color: #d6d6d6; white-space: pre-wrap; }

  /* ── Баннер: как шапка Центра — тёмный, жёлтое свечение и звезда NOVA из угла, заголовки Montserrat Black Italic ── */
  @font-face { font-family: 'NovaWord'; src: url('../../assets/fonts/montserrat-cyrillic-900-italic.woff2') format('woff2'); font-weight: 900; font-style: italic; font-display: block; unicode-range: U+0400-04FF; }
  .banner { --a: #ffc300; position: relative; isolation: isolate; overflow: hidden; border-radius: 22px; padding: 26px 24px 18px; color: #f4f3ef;
    background: radial-gradient(ellipse 70% 60% at 0% 0%, color-mix(in srgb, var(--a) 26%, transparent) 0%, color-mix(in srgb, var(--a) 7%, transparent) 40%, transparent 70%), #0a0a0c; }
  .bstar { position: absolute; left: -170px; top: -170px; width: 420px; height: 420px; z-index: -1; transform: rotate(-8deg); opacity: 0.4; pointer-events: none;
    mask-image: radial-gradient(circle at 40% 40%, #000 0%, rgb(0 0 0 / 0.4) 45%, transparent 68%); }
  .banner::after { content: ''; position: absolute; inset: 0; z-index: -1; background: url('../../assets/wiki-tri.svg') right top / 34px 30px repeat; opacity: 0.06; mask-image: linear-gradient(225deg, #000 0%, transparent 35%); }
  .bh { display: flex; align-items: flex-end; gap: 16px; margin-bottom: 18px; padding-left: 4px; }
  .who { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .who b { font-family: 'NovaWord', 'Montserrat W', sans-serif; font-style: italic; font-weight: 900; font-size: 34px; line-height: 1; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .who small { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; color: #a4a3a8; }
  .srvt { font-style: normal; padding: 3px 9px; border-radius: 6px; background: var(--a); color: #111; font-weight: 800; }
  .cts { display: flex; gap: 8px; margin-left: auto; }
  .ct { display: flex; align-items: center; gap: 10px; padding: 9px 14px 9px 11px; border-radius: 14px; background: rgb(255 255 255 / 0.06); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.06); }
  .ct svg { width: 20px; height: 20px; color: var(--a); }
  .ct > span { display: flex; flex-direction: column; font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 16px; line-height: 1.15; }
  .ct small { font-family: 'Geologica', sans-serif; font-size: 10.5px; font-weight: 500; color: #8f8e94; }
  .bl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .bc { position: relative; display: flex; flex-direction: column; align-items: flex-start; min-height: 300px; padding: 16px 18px 18px; border-radius: 18px; overflow: hidden;
    background: linear-gradient(180deg, #19191c 0%, #131315 100%); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.05); }
  .bc.sel { box-shadow: inset 0 0 0 1.5px rgb(255 195 0 / 0.6); }
  .bc.wide { grid-column: 1 / -1; min-height: 240px; }
  .bc { --m: var(--a); } .bc.m-buy { --m: #4fb0ff; } .bc.m-rent { --m: #2ee59d; } .bc.m-swap { --m: #b98cff; }
  .rib { position: relative; z-index: 1; display: inline-block; padding: 6px 16px 6px 12px; margin: 0 0 0 -18px; background: var(--m); color: #111; clip-path: polygon(0 0, 100% 0, calc(100% - 10px) 100%, 0 100%);
    font-family: 'NovaWord', 'Montserrat W', sans-serif; font-style: italic; font-weight: 900; font-size: 18px; line-height: 1; text-transform: uppercase; letter-spacing: 0.01em; }
  .hg { position: absolute; top: 16px; right: 16px; z-index: 1; padding: 5px 10px; border-radius: 8px; box-shadow: inset 0 0 0 1.5px #2ee59d; color: #2ee59d; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; }
  .bi { display: grid; place-items: center; width: 100%; height: 100px; }
  .bi.big { flex: 1; min-height: 140px; margin: 4px 0 6px; background: radial-gradient(55% 60% at 50% 65%, color-mix(in srgb, var(--m) 22%, transparent), transparent 72%); }
  .bi img { max-width: 92%; max-height: 100%; object-fit: contain; filter: drop-shadow(0 16px 18px rgb(0 0 0 / 0.55)); }
  .bi.big img { max-height: 150px; }
  .bn { font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 18px; line-height: 1.2; }
  .bp { margin-top: 2px; font-family: 'NovaWord', 'Montserrat W', sans-serif; font-style: italic; font-weight: 900; font-size: 34px; line-height: 1.05; color: var(--m); letter-spacing: -0.01em; }
  .bp.sm { font-size: 20px; }
  .bp small { font-family: 'Geologica', sans-serif; font-style: normal; font-size: 13px; font-weight: 600; color: #8f8e94; margin-left: 6px; }
  .tiles { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; width: 100%; margin-top: 14px; }
  .tile { display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 7px 0 6px; border-radius: 10px; background: color-mix(in srgb, var(--a) 16%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--a) 40%, transparent); }
  .tile b { font-family: 'NovaWord', 'Montserrat W', sans-serif; font-style: italic; font-weight: 900; font-size: 20px; line-height: 1; color: var(--a); }
  .tile small { font-size: 10.5px; font-weight: 600; color: #cfcfcf; }
  .tile.z { background: rgb(255 255 255 / 0.03); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.06); }
  .tile.z b { color: #4a4a4f; } .tile.z small { color: #6b6b70; }
  .ftw { display: flex; align-items: baseline; gap: 10px; width: 100%; box-sizing: border-box; margin-top: 14px; padding: 9px 14px; border-radius: 10px; background: var(--a); color: #111;
    font-family: 'NovaWord', 'Montserrat W', sans-serif; font-style: italic; font-weight: 900; font-size: 22px; line-height: 1; }
  .ftw small { font-family: 'Geologica', sans-serif; font-style: normal; font-size: 12.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
  .radw { display: inline-flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 12px; font-weight: 700; color: #cfcfcf; }
  .radw svg { width: 15px; height: 15px; color: var(--a); }
  .bsw { flex: 1; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 14px; width: 100%; margin-top: 8px; }
  .bs { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; }
  .bs b { font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 16px; }
  .bs small { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #6f6e74; }
  .bs .bi { height: 110px; background: radial-gradient(50% 55% at 50% 60%, rgb(185 140 255 / 0.18), transparent 72%); }
  .bs .bi img { max-height: 100px; }
  .ba { display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .ba i { width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; background: var(--a); color: #111; }
  .ba i svg { width: 26px; height: 26px; stroke-width: 2.5; }
  .ba b { margin-top: 6px; font-family: 'NovaWord', 'Montserrat W', sans-serif; font-style: italic; font-weight: 900; font-size: 22px; color: var(--a); }
  .ba small { font-size: 11px; font-weight: 600; color: #8f8e94; }
  .bf { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 16px; padding-top: 12px; border-top: 1px solid rgb(255 255 255 / 0.06); font-size: 11px; font-weight: 500; color: #5d5c62; }
  .wm { font-family: 'NovaWord', 'Montserrat W', sans-serif; font-style: italic; font-weight: 900; font-size: 13px; color: #8f8e94; }
  .wm i { color: var(--a); }

  @media (max-width: 1100px) { .body { grid-template-columns: 1fr; } .view { position: static; } .steps .st { font-size: 13px; } }
  @media (prefers-reduced-motion: reduce) { .ads * { transition: none !important; } }
</style>
