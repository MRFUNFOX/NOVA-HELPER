<script lang="ts">
  // Объявления: баннер для Discord (продажа, покупка, аренда, обмен) + готовая строка для объявления в игре.
  // МАКЕТ v5 19.12.2026: мастер по шагам (Профиль → Лоты → Вид → Готово), к любому шагу можно вернуться — правка прямо на баннере: нажали на лот или шапку — справа его настройки.
  // Состояние пока не сохраняется и картинка не выгружается; сначала утверждаем вид.
  import '../../assets/fonts/wiki-fonts.css';
  import type { Thing } from '../catalogPick';
  import CatalogModal from './CatalogModal.svelte';
  import Logo from './Logo.svelte';
  import triUrl from '../../assets/wiki-tri.svg';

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
  // Иконки деталей (свои, сплошные): двигатель — блок как лампа «check engine», тормоза — диск с суппортом,
  // подвеска — пружина, трансмиссия — схема рычага КПП, покрышки — колесо с протектором
  const ICON: Record<PartKey | 'radar', string> = {
    engine: 'M3 10h2l2-2h2V6h6v2h3v3h1V9h2v9h-2v-2h-1v3h-7l-2-2H5v-2H3z',
    brakes: 'M11 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm0 5.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM7 12a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm8 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm-4-4a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm0 8a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM14 2.6l4.8-.6 3.2 4.6-2.6 4.2-3.6-1.6z',
    susp: 'M5 2h14v2.6H5zm0 17.4h14V22H5zM7 6l10 2.2v2.6L7 8.6zm0 4.6 10 2.2v2.6L7 13.2zm0 4.6 10 2.2V18L7 17.8z',
    trans: 'M6.3 1.6a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8zm5.7 0a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8zm5.7 0a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8zM5 6h2.6v16H5zm5.7 0h2.6v16h-2.6zM16.4 6H19v8.3h-2.6zM7.6 11.7h3.1v2.6H7.6zm5.7 0h3.1v2.6h-3.1z',
    tires: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11zm0 3.7a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM12 7.4l1 2.2h-2zm4.4 3.3-1.8 1.7-.6-2zm-8.8 0 2.4-.3-.6 2zm6.9 5-2.4-.6 1.6-1.4zm-5 0 .8-2 1.6 1.4z',
    radar: 'M12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM7.4 6.6l1.8 1.8a5 5 0 0 0 0 7.2l-1.8 1.8a7.6 7.6 0 0 1 0-10.8zm9.2 0a7.6 7.6 0 0 1 0 10.8l-1.8-1.8a5 5 0 0 0 0-7.2zM4.6 3.8l1.8 1.8a8.9 8.9 0 0 0 0 12.8l-1.8 1.8a11.5 11.5 0 0 1 0-16.4zm14.8 0a11.5 11.5 0 0 1 0 16.4l-1.8-1.8a8.9 8.9 0 0 0 0-12.8z',
  };

  interface Cell {
    id: number; mode: Mode; price: number; haggle: boolean; item: Thing | null;
    ft: boolean; parts: Record<PartKey, number>; radar: boolean;
    give: Thing[]; want: Thing[]; extra: Extra; extraSum: number;
  }
  const MODE: Record<Mode, string> = { sell: 'Продам', buy: 'Куплю', rent: 'Сдам', swap: 'Обмен' };
  const MODE_LINE: Record<Mode, string> = { sell: 'Продам', buy: 'Куплю', rent: 'Сдам в аренду', swap: 'Обменяю' };
  const SERVERS = ['Horizon', 'Mirage', 'New Era'];

  const noParts = (): Record<PartKey, number> => ({ engine: 0, brakes: 0, susp: 0, trans: 0, tires: 0 });
  const blank = (id: number): Cell => ({ id, mode: 'sell', price: 0, haggle: false, item: null, ft: false, parts: noParts(), radar: false, give: [], want: [], extra: 'none', extraSum: 0 });
  let seq = 3;
  let cells = $state<Cell[]>([
    { ...blank(1), price: 6500000, haggle: true, parts: { engine: 4, brakes: 3, susp: 2, trans: 3, tires: 1 }, radar: true },
    { ...blank(2), mode: 'buy', price: 150000 },
  ]);
  let accent = $state<string>('#ffc300');
  let server = $state('Horizon');
  let nick = $state('Alastor Warren');
  let phone = $state('333-00-33');
  let discord = $state('');
  let show = $state({ nick: true, phone: true, discord: false });
  let size = $state<'1080' | '1440' | '4k'>('1080');
  // Оформление: рисунок в карточках (маска + свой цвет), фактура фона баннера, цвет надписей
  const svg = (w: number, h: number, body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${body}</svg>`)}")`;
  const SW = ['#ffc300', '#ff8a3d', '#ff4d5e', '#2ee59d', '#3ea6ff', '#b07cff', '#e8e8ec'];
  const MOTIFS = [
    { id: 'tri', n: 'Треугольники' },
    { id: 'waves', n: 'Волны' },
    { id: 'rings', n: 'Кольца' },
    { id: 'bands', n: 'Полосы' },
    { id: 'glow', n: 'Свет' },
    { id: 'none', n: 'Без рисунка' },
  ] as const;
  const MASK: Record<string, string> = {
    tri: `url(${triUrl})`,
    waves: svg(400, 300, [150, 172, 194, 216, 238, 260].map((y, i) => `<path d='M-10 ${y} C 90 ${y - 50 - i * 6}, 180 ${y + 40}, 280 ${y - 10} S 380 ${y - 40}, 420 ${y - 20}' fill='none' stroke='#000' stroke-width='${7 - i}'/>`).join('')),
    rings: svg(400, 300, [60, 110, 160, 210, 260, 310].map((r, i) => `<circle cx='0' cy='300' r='${r}' fill='none' stroke='#000' stroke-width='${10 - i * 1.4}'/>`).join('')),
    bands: svg(400, 300, "<path d='M250 -20l60 0-180 340-60 0zM330 -20l26 0-180 340-26 0zM380 -20l12 0-180 340-12 0z' fill='#000'/>"),
  };
  const TEXTURES = [
    { id: 'tri', n: 'Треугольники', bg: `url(${triUrl})`, sz: '34px 30px', op: 0.08 },
    { id: 'hex', n: 'Соты', bg: svg(28, 48, "<path d='M14 0l14 8v16L14 32 0 24V8zM14 32v16' fill='none' stroke='#fff' stroke-width='1.2'/>"), sz: '28px 48px', op: 0.06 },
    { id: 'carbon', n: 'Карбон', bg: svg(12, 12, "<rect width='6' height='6' fill='#fff'/><rect x='6' y='6' width='6' height='6' fill='#fff'/>"), sz: '8px 8px', op: 0.035 },
    { id: 'dots', n: 'Точки', bg: svg(16, 16, "<circle cx='8' cy='8' r='1.5' fill='#fff'/>"), sz: '16px 16px', op: 0.09 },
    { id: 'diag', n: 'Диагональ', bg: svg(14, 14, "<path d='M-2 16L16 -2M-2 2L2 -2M12 16l4-4' stroke='#fff' stroke-width='1.6'/>"), sz: '14px 14px', op: 0.045 },
    { id: 'plain', n: 'Ровный', bg: 'none', sz: 'auto', op: 0 },
  ] as const;
  let motif = $state<(typeof MOTIFS)[number]['id']>('tri');
  let motifColor = $state('#ffc300');
  let texture = $state<(typeof TEXTURES)[number]['id']>('tri');
  let backColor = $state('#ffc300');
  const tex = $derived(TEXTURES.find((x) => x.id === texture)!);
  // Надписи: по типу лота (продам жёлтым, куплю голубым…) или одним цветом акцента
  let tint = $state<'mode' | 'one'>('mode');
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
  const MAX = 8;
  function addCell() { if (cells.length >= MAX) return; const c = blank(seq++); cells.push(c); sel = c.id; }
  const smallCount = $derived(cells.filter((c, i) => i > 0 && c.mode !== 'swap').length);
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
            {#if cells.length < MAX}<button class="addlot" onclick={addCell}><span>+</span>Добавить лот <small>{cells.length} из {MAX}</small></button>{:else}<p class="hint">Максимум {MAX} лотов на одном баннере.</p>{/if}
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
          <p class="hint">Выбери оформление под себя. Баннер справа меняется сразу.</p>
          <div class="dz">
            <div class="dh"><b>Рисунок в карточках</b><span class="sws">{#each SW as c (c)}<button class:on={motifColor === c} style="--c: {c}" aria-label="Цвет {c}" onclick={() => (motifColor = c)}></button>{/each}<label class="own" class:on={!SW.includes(motifColor)} title="Свой цвет"><input type="color" bind:value={motifColor} /></label></span></div>
            <div class="tiles" role="radiogroup" aria-label="Рисунок в карточках">{#each MOTIFS as x (x.id)}<button role="radio" aria-checked={motif === x.id} class:on={motif === x.id} onclick={() => (motif = x.id)}><i style="--cc: {motifColor}"><span class="mot mo-{x.id}" style="--mask: {MASK[x.id] ?? 'none'}"></span></i><small>{x.n}</small></button>{/each}</div>
          </div>
          <div class="dz">
            <div class="dh"><b>Фон баннера</b><span class="sws">{#each SW as c (c)}<button class:on={backColor === c} style="--c: {c}" aria-label="Цвет {c}" onclick={() => (backColor = c)}></button>{/each}<label class="own" class:on={!SW.includes(backColor)} title="Свой цвет"><input type="color" bind:value={backColor} /></label></span></div>
            <div class="tiles" role="radiogroup" aria-label="Фон баннера">{#each TEXTURES as x (x.id)}<button role="radio" aria-checked={texture === x.id} class:on={texture === x.id} onclick={() => (texture = x.id)}><i class="tx" style="--bc: {backColor}; --tex: {x.bg}; --ts: {x.sz}; --to: {Math.min(x.op * 3, 0.3)}"></i><small>{x.n}</small></button>{/each}</div>
          </div>
          <div class="dz">
            <div class="dh"><b>Цвет надписей</b></div>
            <div class="seg2" role="radiogroup" aria-label="Цвет надписей">{#each [['mode', 'По типу лота'], ['one', 'Один цвет']] as const as [k, n] (k)}<button role="radio" aria-checked={tint === k} class:on={tint === k} onclick={() => (tint = k)}>{n}</button>{/each}</div>
            {#if tint === 'mode'}<p class="hint sm"><i style="color:#ffc300">Продам</i> · <i style="color:#5cb4ff">Куплю</i> · <i style="color:#2ee59d">Сдам</i> · <i style="color:#c4a0ff">Обмен</i></p>
            {:else}<span class="sws">{#each SW as c (c)}<button class:on={accent === c} style="--c: {c}" aria-label="Цвет {c}" onclick={() => (accent = c)}></button>{/each}<label class="own" class:on={!SW.includes(accent)} title="Свой цвет"><input type="color" bind:value={accent} /></label></span>{/if}
          </div>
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
        <div class="banner t-{tint}" style="--a: {tint === 'one' ? accent : '#ffc300'}; --bc: {backColor}; --tex: {tex.bg}; --ts: {tex.sz}; --to: {tex.op}; --cc: {motifColor}; --mask: {MASK[motif] ?? 'none'}">
          <div class="bh">
            <span class="who"><small>Продавец</small><b>{show.nick && nick ? nick : 'Объявление'}</b></span>
            {#if (show.phone && phone) || (show.discord && discord)}<span class="sep"></span>
              {#if show.phone && phone}<span class="cc"><svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg><span><small>Телефон в игре</small>{phone}</span></span>{/if}
              {#if show.discord && discord}<span class="cc"><svg viewBox="0 0 24 24"><path d="M8 17c-3 0-5-1-5-1l1-9 3-1 1 2h8l1-2 3 1 1 9s-2 1-5 1l-1-2M9 12h.01M15 12h.01" /></svg><span><small>Discord</small>{discord}</span></span>{/if}{/if}
          </div>
          <div class="grid n{Math.min(cells.length, 4)}">
            {#each cells as c (c.id)}
              <div class="bc m-{c.mode}" class:car={isCar(c) || c.mode === 'swap'} class:sel={sel === c.id}>
                <span class="mot mo-{motif}"></span>
                <span class="hd"><b class="mode">{c.mode === 'swap' ? 'Обмен' : MODE[c.mode]}</b>{#if c.haggle && c.mode !== 'swap'}<span class="hg">Торг</span>{/if}</span>
                <span class="mid">
                  {#if c.mode !== 'swap' && isCar(c) && tuned(c)}
                    <span class="tn">{#if c.ft}<em class="ft">F/T</em>{:else}{#each PARTS.filter((p) => c.parts[p.k] > 0) as p (p.k)}<em title={p.n}><svg viewBox="0 0 24 24"><path d={ICON[p.k]} /></svg>{c.parts[p.k]}</em>{/each}{/if}{#if c.radar}<em title="Антирадар"><svg viewBox="0 0 24 24"><path d={ICON.radar} /></svg><svg class="ok" viewBox="0 0 24 24"><path d="M5 12l5 5 9-10" /></svg></em>{/if}</span>
                  {/if}
                  <span class="im">
                    {#if c.mode === 'swap'}
                      <span class="swr">
                        <span class="sv">{#if c.give[0]}<img src={c.give[0].img} alt="" />{/if}</span>
                        <span class="ar"><svg viewBox="0 0 24 24"><path d="M4 8h14l-4-4M20 16H6l4 4" /></svg></span>
                        <span class="sv">{#if c.want[0]}<img src={c.want[0].img} alt="" />{/if}</span>
                      </span>
                    {:else if c.item}<img src={c.item.img} alt="" />{/if}
                  </span>
                </span>
                <b class="nm">{#if c.mode === 'swap'}{c.give.map((t) => t.n).join(', ') || 'Что отдаю'} → {c.want.map((t) => t.n).join(', ') || 'что хочу'}{:else}{c.item?.n ?? 'Название'}{/if}</b>
                <span class="pr">
                  {#if c.mode === 'swap'}{#if c.extra !== 'none' && c.extraSum}+{money(c.extraSum)}<small>{c.extra === 'mine' ? 'доплачу' : 'с вас'}</small>{:else}<small class="solo">без доплаты</small>{/if}
                  {:else if !c.price}<small class="solo">цена договорная</small>
                  {:else}{#if c.mode === 'buy'}<small class="pre">до</small>{/if}{money(c.price)}{#if c.mode === 'rent'}<small>/ сутки</small>{/if}{/if}
                </span>
              </div>
            {/each}
          </div>
          <div class="bf"><small>Сделано в</small><Logo size={22} /><b>NOVA <i>HELPER</i></b></div>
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
  @font-face { font-family: 'NovaWord'; src: url('../../assets/fonts/montserrat-latin-900-italic.woff2') format('woff2'); font-weight: 900; font-style: italic; }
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
  .addlot small { font-size: 12px; color: var(--mut); font-weight: 500; }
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
  .dz { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 16px; background: var(--s2); }
  .dh { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; } .dh b { font-size: 14px; font-weight: 700; margin-right: auto; }
  .sws { display: flex; align-items: center; gap: 6px; }
  .sws button, .own { all: unset; cursor: pointer; width: 20px; height: 20px; border-radius: 50%; background: var(--c); box-shadow: 0 0 0 2px var(--s2); transition: box-shadow 0.15s; }
  .sws button.on, .own.on { box-shadow: 0 0 0 2px var(--s2), 0 0 0 4px #f2f1ee; }
  .own { position: relative; background: conic-gradient(#ff4d5e, #ffc300, #2ee59d, #3ea6ff, #b07cff, #ff4d5e); }
  .own input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .tiles button { all: unset; cursor: pointer; display: flex; flex-direction: column; gap: 5px; padding: 5px; border-radius: 12px; background: #1d1d21; transition: box-shadow 0.15s; }
  .tiles i { position: relative; isolation: isolate; height: 46px; border-radius: 8px; overflow: hidden; background: #1a1a1d; }
  .tiles i.tx { background: color-mix(in srgb, var(--bc) 7%, #0f0f11); }
  .tiles i.tx::before { content: ''; position: absolute; inset: 0; background: var(--tex) center / var(--ts) repeat; opacity: var(--to); }
  .tiles .mot { opacity: 0.45; } .tiles .mot.mo-tri { opacity: 0.5; } .tiles .mot.mo-glow { opacity: 1; }
  .tiles small { font-size: 12px; text-align: center; color: var(--mut); }
  .tiles button.on { box-shadow: inset 0 0 0 2px var(--y); } .tiles button.on small { color: #f2f1ee; }
  .seg2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .seg2 button { all: unset; cursor: pointer; text-align: center; padding: 9px; border-radius: 10px; background: #1d1d21; font-size: 13px; font-weight: 600; transition: box-shadow 0.15s; }
  .seg2 button.on { box-shadow: inset 0 0 0 2px var(--y); }
  .hint.sm { margin: 0; font-size: 12.5px; } .hint.sm i { font-style: normal; font-weight: 700; }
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

  /* ── Баннер: каталог как на вики NOVA — тёмные карточки, жёлтый, узор треугольников из угла ── */
  .banner { --a: #ffc300; position: relative; isolation: isolate; overflow: hidden; border-radius: 22px; padding: 22px; color: #f2f1ee; background: #101012; font-family: 'Geologica', sans-serif; }
  .banner { background: color-mix(in srgb, var(--bc) 5%, #0f0f11); }
  .banner::before { content: ''; position: absolute; inset: 0; z-index: -1; background: var(--tex) right top / var(--ts) repeat; opacity: var(--to); }
  .bh { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; padding: 12px 14px 12px 18px; border-radius: 18px; background: #18181b; }
  .sep { width: 1px; align-self: stretch; margin: 4px 6px; background: #2c2c31; }
  .who { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .who small { font-size: 11.5px; font-weight: 500; color: #8e8d93; }
  .who b { font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 26px; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bf b { font-family: 'NovaWord', 'Montserrat W', sans-serif; font-style: italic; font-weight: 900; font-size: 18px; line-height: 1; }
  .bf b i { color: var(--a); }
  .grid { display: grid; gap: 10px; margin-top: 18px; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-auto-flow: row dense; }
  .grid .bc.car { grid-column: span 2; }
  .grid.n1 { grid-template-columns: minmax(0, 1fr); } .grid.n1 .bc.car { grid-column: auto; }
  .grid.n2 { grid-template-columns: repeat(2, minmax(0, 1fr)); } .grid.n2 .bc.car { grid-column: auto; }
  .grid.n3 { grid-template-columns: repeat(3, minmax(0, 1fr)); } .grid.n3 .bc.car { grid-column: auto; }
  .bc { position: relative; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; border-radius: 18px; background: #1a1a1d; }
  .mot { position: absolute; inset: 0; z-index: -1; pointer-events: none; background: var(--cc); opacity: 0.22; -webkit-mask: var(--mask) center / cover no-repeat; mask: var(--mask) center / cover no-repeat; }
  .mot.mo-tri { opacity: 0.12; -webkit-mask: none; mask: none; background: none; }
  .mot.mo-tri::before { content: ''; position: absolute; inset: 0; background: var(--cc); -webkit-mask: var(--mask) right top / 22px 19px repeat; mask: var(--mask) right top / 22px 19px repeat; }
  .mot.mo-tri { -webkit-mask: linear-gradient(225deg, #000, transparent 60%); mask: linear-gradient(225deg, #000, transparent 60%); }
  .mot.mo-waves { opacity: 0.13; -webkit-mask-position: center bottom; mask-position: center bottom; }
  .mot.mo-rings { opacity: 0.14; -webkit-mask-position: left bottom; mask-position: left bottom; }
  .mot.mo-bands { opacity: 0.1; -webkit-mask-position: right center; mask-position: right center; }
  .mot.mo-glow { -webkit-mask: none; mask: none; opacity: 1; background: radial-gradient(120% 90% at 100% 0%, color-mix(in srgb, var(--cc) 26%, transparent), transparent 60%); }
  .mot.mo-none { display: none; }
  .bc.sel { box-shadow: inset 0 0 0 1.5px rgb(255 195 0 / 0.55); }
  .bc { --m: var(--a); } .t-mode .bc.m-buy { --m: #5cb4ff; } .t-mode .bc.m-rent { --m: #2ee59d; } .t-mode .bc.m-swap { --m: #c4a0ff; }
  
  .hd { display: flex; align-items: center; gap: 8px; padding: 14px 14px 0; }
  .mode { font-family: 'NovaWord', 'Montserrat W', sans-serif; font-style: italic; font-weight: 900; font-size: 22px; line-height: 1; text-transform: uppercase; color: var(--m); }
  .hg { margin-left: auto; padding: 4px 10px; border-radius: 99px; font-size: 11.5px; font-weight: 700; background: rgb(46 229 157 / 0.14); color: #2ee59d; }
  .mid { flex: 1; display: flex; align-items: center; gap: 8px; padding: 8px 12px 0; }
  .tn { display: flex; flex-direction: column; justify-content: center; gap: 4px; flex-shrink: 0; }
  .tn em { font-style: normal; display: flex; align-items: center; gap: 5px; padding: 3px 6px; border-radius: 8px; background: rgb(0 0 0 / 0.35); font-family: 'Montserrat W', sans-serif; font-size: 14px; font-weight: 800; color: var(--a); line-height: 1; }
  .tn em svg { width: 17px; height: 17px; fill: #f2f1ee; stroke: none; fill-rule: evenodd; }
  .tn em svg.ok { width: 14px; height: 14px; fill: none; stroke: var(--a); stroke-width: 3.5; }
  .tn em.ft { justify-content: center; background: var(--a); color: #111; padding: 6px 8px; }
  .im { position: relative; isolation: isolate; flex: 1; display: grid; place-items: center; min-width: 0; min-height: 150px; }
  .im > img { max-width: 100%; max-height: 170px; object-fit: contain; filter: drop-shadow(0 14px 16px rgb(0 0 0 / 0.55)); }
  .car .im > img { max-height: 190px; }
  .nm { padding: 8px 14px 0; font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 16px; line-height: 1.2; }
  .pr { display: flex; align-items: baseline; gap: 6px; padding: 4px 14px 14px; font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 24px; line-height: 1.1; color: var(--m); }
  .pr small { font-family: 'Geologica', sans-serif; font-size: 13px; font-weight: 600; color: #a9a8ad; }
  .pr small.pre { color: var(--m); font-size: 15px; font-weight: 700; }
  .pr small.solo { font-size: 14px; color: #a9a8ad; }
  .swr { width: 100%; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; }
  .sv { display: grid; place-items: center; }
  .sv img { max-width: 100%; max-height: 140px; object-fit: contain; filter: drop-shadow(0 12px 14px rgb(0 0 0 / 0.5)); }
  .ar { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; background: var(--a); color: #111; }
  .ar svg { width: 18px; height: 18px; stroke-width: 2.5; }
  .bf { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 14px; padding: 0 4px; }
  .bf small { font-size: 11.5px; font-weight: 500; color: #8e8d93; margin-right: 2px; }
  .cc { display: flex; align-items: center; gap: 10px; padding: 6px 14px 6px 8px; border-radius: 12px; background: #222226; }
  .cc svg { width: 30px; height: 30px; padding: 6px; box-sizing: border-box; border-radius: 9px; background: color-mix(in srgb, var(--a) 16%, transparent); color: var(--a); }
  .cc > span { display: flex; flex-direction: column; font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 16px; line-height: 1.15; }
  .cc small { font-family: 'Geologica', sans-serif; font-size: 10.5px; font-weight: 500; color: #8e8d93; }
  .swr { flex: 1; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 4px; }
  .sv { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; min-width: 0; }
  .ar { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--a) 16%, transparent); color: var(--a); }
  .ar svg { width: 18px; height: 18px; }


  @media (max-width: 1100px) { .body { grid-template-columns: 1fr; } .view { position: static; } .steps .st { font-size: 13px; } }
  @media (prefers-reduced-motion: reduce) { .ads * { transition: none !important; } }
</style>
