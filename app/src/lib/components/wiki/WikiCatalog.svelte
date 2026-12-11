<script lang="ts">
  // Список справочника как на wiki.nova-rp.com: фильтры слева, сетка карточек справа.
  // Один компонент на предметы, транспорт и 8 каталогов — у каждого свои фильтры и плашки на карточке.
  import { skillIcon } from './skillIcons';
  import { catalog, crop, img, lost, missing, PH, phItem, phVehicle, kg, money, priceText, rar, RARITY, type Row } from '../../catalog.svelte';

  let { kind, go }: { kind: string; go: (route: string) => void } = $props();

  interface Card { route: string; name: string; sub: string; image: string; box?: string; cover?: boolean; accent?: string; flag?: string; pills: { t: string; dot?: string; y?: boolean }[]; icon?: string; svg?: string; ph?: string }

  let q = $state('');
  let cat = $state('');
  let rarity = $state('');
  let gender = $state('');
  let styled = $state(false);
  let showroom = $state(false);
  let sort = $state('default');
  let limit = $state(60);
  let sentinel: HTMLElement | undefined = $state();
  let open = $state(false);
  const active = $derived([cat, rarity, gender, styled, showroom].filter(Boolean).length);
  const clear = () => { cat = ''; rarity = ''; gender = ''; styled = false; showroom = false; };

  // Новый раздел — фильтры с нуля
  $effect(() => { void kind; open = false; q = ''; cat = ''; rarity = ''; gender = ''; styled = false; showroom = false; sort = 'default'; limit = 60; });

  const d = $derived(catalog.data);
  const kindData = $derived(kind !== 'items' && kind !== 'vehicles' ? d?.catalogs[kind] : undefined);
  const title = $derived(kind === 'items' ? 'Предметы' : kind === 'vehicles' ? 'Транспорт' : kindData?.name ?? '');
  const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');

  const CLOTHES = ['Головные уборы', 'Очки', 'Маски', 'Серьги', 'Верхняя одежда', 'Майки', 'Аксессуары', 'Штаны', 'Обувь', 'Перчатки', 'Часы', 'Рюкзаки', 'На плечо'];
  const OTHER = ['Оружие', 'Броня', 'Уникальный тюнинг', 'Питомцы', 'Еда и напитки', 'Медицина', 'Кейсы и лотереи', 'Анимации', 'Растения и семена', 'Инструменты', 'Прочее'];

  /** Категории фильтра с числом записей */
  const cats = $derived.by<{ id: string; name: string; n: number; head?: boolean }[]>(() => {
    if (!d) return [];
    const count = new Map<string, number>();
    const add = (k: string | undefined) => k && count.set(k, (count.get(k) ?? 0) + 1);
    if (kind === 'items') {
      for (const i of d.items) add(i.c);
      const row = (c: string) => ({ id: c, name: c, n: count.get(c) ?? 0, head: false });
      return [{ id: '', name: 'Одежда', n: 0, head: true }, ...CLOTHES.map(row), { id: '', name: 'Другое', n: 0, head: true }, ...OTHER.map(row)].filter((c) => c.head || c.n);
    }
    if (kind === 'vehicles') {
      for (const v of d.vehicles) add(v.t ?? 'Другое');
      return [...count].map(([id, n]) => ({ id, name: id, n })).sort((a, b) => b.n - a.n);
    }
    for (const r of kindData?.rows ?? []) add(String(r.category ?? ''));
    return Object.entries(kindData?.cats ?? {}).map(([id, name]) => ({ id, name, n: count.get(id) ?? 0 })).filter((c) => c.n);
  });

  const cards = $derived.by<Card[]>(() => {
    if (!d) return [];
    const words = norm(q).split(/\s+/).filter(Boolean);
    const ok = (...s: (string | undefined)[]) => { const t = norm(s.filter(Boolean).join(' ')); return words.every((w) => t.includes(w)); };
    if (kind === 'items') {
      let list = d.items.filter((i) => (!cat || i.c === cat) && (!rarity || i.r === rarity) && (!gender || i.g === gender) && (!styled || i.v) && ok(i.n, String(i.i)));
      if (sort === 'name') list = [...list].sort((a, b) => a.n.localeCompare(b.n, 'ru'));
      if (sort === 'weight') list = [...list].sort((a, b) => b.w - a.w);
      return list.map((i) => ({
        route: `items/${i.i}`, name: i.n, sub: i.c, image: img(i.img), ph: phItem(i.c), accent: i.r !== 'Обычный' ? RARITY[i.r] : undefined,
        flag: i.v ? `${i.v.length} ${i.v.length < 5 ? 'стиля' : 'стилей'}` : undefined,
        pills: [{ t: i.r, dot: RARITY[i.r] }, { t: kg(i.w) }],
      }));
    }
    if (kind === 'vehicles') {
      let list = d.vehicles.filter((v) => (!cat || (v.t ?? 'Другое') === cat) && (!showroom || v.show) && ok(v.n, v.m));
      if (sort === 'cheap') list = [...list].sort((a, b) => (a.p ?? Infinity) - (b.p ?? Infinity));
      if (sort === 'expensive') list = [...list].sort((a, b) => (b.p ?? 0) - (a.p ?? 0));
      if (sort === 'name') list = [...list].sort((a, b) => a.n.localeCompare(b.n, 'ru'));
      return list.map((v) => ({
        route: `vehicles/${v.i}`, name: v.n, sub: v.m, image: img(v.img), ph: phVehicle(v.t), box: crop(v.bb), cover: false, flag: v.show ? 'В автосалоне' : undefined,
        accent: v.cl === 'Премиум' ? RARITY.Легендарный : v.cl === 'Спорт' ? RARITY.Гоночный : undefined,
        pills: v.p ? [{ t: money(v.p), y: true }] : [{ t: 'Не продаётся' }],
      }));
    }
    let rows = (kindData?.rows ?? []).filter((r) => (!cat || String(r.category) === cat) && ok(String(r.name ?? ''), String(r.id), String(r.description ?? '')));
    if (sort === 'name') rows = [...rows].sort((a, b) => String(a.name).localeCompare(String(b.name), 'ru'));
    return rows.map((r) => kindCard(kind, r, kindData?.cats ?? {}));
  });

  function kindCard(k: string, r: Row, names: Record<string, string>): Card {
    const r0 = rar(r.rarity);
    const base: Card = { route: `catalog/${k}/${r.id}`, name: String(r.name ?? ''), sub: `${names[r.category] ?? ''}${typeof r.id === 'number' ? ` · ID ${r.id}` : ''}`, image: img(r.image ?? r.images?.male), accent: r0 && r0 !== 'Обычный' ? RARITY[r0] : undefined, pills: [] };
    const tag = Array.isArray(r.tags) && r.tags.length ? String(r.tags[0]) : undefined;
    switch (k) {
      case 'armor': return { ...base, flag: tag, pills: [{ t: `Броня: ${r.armor}` }, { t: `Вес: ${kg(r.weight)}` }] };
      case 'backpacks': return { ...base, flag: r.level ? `${r.level} уровень` : undefined, pills: [r.slots ? { t: `${r.slots} слотов` } : null, r.capacity_kg ? { t: `${r.capacity_kg} кг` } : null].filter(Boolean) as Card['pills'] };
      case 'crafts': return { ...base, ph: PH.item, flag: r.station, pills: r0 ? [{ t: r0, dot: RARITY[r0] }] : [] };
      case 'tattoos': return { ...base, sub: `${names[r.category] ?? ''} · ${r.collection ?? ''}`, pills: r.price ? [{ t: priceText(r.price), y: true }] : [] };
      case 'tuning': return { ...base, ph: PH.tuning, sub: `${r.part ?? ''} · ${r.vehicle?.name ?? (r.vehicle_classes ?? [])[0] ?? ''}`, flag: tag, pills: r.price ? [{ t: priceText(r.price), y: true }] : [] };
      case 'pets': return { ...base, pills: r0 ? [{ t: r0, dot: RARITY[r0] }] : [] };
      case 'skills': return { ...base, icon: 'skill', svg: skillIcon(r.id), sub: names[r.category] ?? '', pills: [{ t: `До ${r.max_level} уровня` }] };
      case 'achievements': return { ...base, icon: 'cup', sub: names[r.category] ?? '', pills: [r.goal ? { t: `Цель: ${Number(r.goal).toLocaleString('ru-RU')}` } : null, ...(r.rewards ?? []).slice(0, 1).map((w: Row) => ({ t: w.name, y: true }))].filter(Boolean) as Card['pills'] };
      default: return base;
    }
  }

  const shown = $derived(cards.slice(0, limit));
  // Подгружаем следующие карточки, когда низ списка показался
  $effect(() => {
    if (!sentinel) return;
    const io = new IntersectionObserver((e) => { if (e[0]?.isIntersecting && limit < cards.length) limit += 60; }, { rootMargin: '400px' });
    io.observe(sentinel);
    return () => io.disconnect();
  });
  const plural = (n: number) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? 'запись' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'записи' : 'записей'; };
</script>

<div class="head">
  <h1>{title}</h1>
  <span class="cnt">{cards.length.toLocaleString('ru-RU')} {plural(cards.length)}</span>
</div>

<div class="bar">
  <div class="fwrap">
    <button class="fbtn" class:on={open || active} aria-expanded={open} onclick={() => (open = !open)}>
      <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 5h14M6 10h8M8.5 15h3" /></svg>
      Фильтры{#if active}<em>{active}</em>{/if}
      <svg class="chev" class:up={open} width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5 6 7.5l3-3" /></svg>
    </button>
    {#if open}
      <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
      <div class="shade" onclick={() => (open = false)}></div>
      <div class="pop" role="dialog" aria-label="Фильтры" tabindex="-1" onkeydown={(e) => e.key === 'Escape' && (open = false)}>
        <p class="fl">{kind === 'vehicles' ? 'Тип' : 'Категории'}</p>
        <div class="opts">
          <button class:on={!cat} onclick={() => (cat = '')}>{kind === 'items' ? 'Все предметы' : 'Все'}</button>
          {#each cats as c, i (i)}
            {#if c.head}<span class="grp">{c.name}</span>
            {:else}<button class:on={cat === c.id} onclick={() => (cat = c.id)}>{c.name}<em>{c.n}</em></button>{/if}
          {/each}
        </div>
        {#if kind === 'items'}
          <p class="fl">Редкость</p>
          <div class="chips">
            {#each ['Обычный', 'Редкий', 'Гоночный', 'Элитный', 'Легендарный'] as r (r)}
              <button class:on={rarity === r} onclick={() => (rarity = rarity === r ? '' : r)}><i style:background={RARITY[r]}></i>{r}</button>
            {/each}
          </div>
          <p class="fl">Пол</p>
          <div class="chips">
            <button class:on={!gender} onclick={() => (gender = '')}>Все</button>
            <button class:on={gender === 'м'} onclick={() => (gender = 'м')}>Мужской</button>
            <button class:on={gender === 'ж'} onclick={() => (gender = 'ж')}>Женский</button>
          </div>
          <label class="tog"><input type="checkbox" bind:checked={styled} />Только со стилями</label>
        {:else if kind === 'vehicles'}
          <label class="tog"><input type="checkbox" bind:checked={showroom} />Только в автосалоне</label>
        {/if}
        <div class="pf">
          <button class="reset" disabled={!active} onclick={clear}>Сбросить</button>
          <button class="done" onclick={() => (open = false)}>Показать {cards.length.toLocaleString('ru-RU')}</button>
        </div>
      </div>
    {/if}
  </div>
  <label class="find">
    <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="m13.2 13.2 3.8 3.8" /></svg>
    <input type="search" bind:value={q} placeholder="Поиск по названию" aria-label="Поиск по названию" />
  </label>
  <label class="sort">
    <select bind:value={sort} aria-label="Сортировка">
      <option value="default">По умолчанию</option>
      <option value="name">По названию</option>
      {#if kind === 'items'}<option value="weight">Тяжелее</option>{/if}
      {#if kind === 'vehicles'}<option value="cheap">Дешевле</option><option value="expensive">Дороже</option>{/if}
    </select>
  </label>
</div>

{#if active}
  <div class="on-list">
    {#if cat}<button onclick={() => (cat = '')}>{cats.find((c) => c.id === cat)?.name ?? cat}<span aria-hidden="true">×</span></button>{/if}
    {#if rarity}<button onclick={() => (rarity = '')}><i style:background={RARITY[rarity]}></i>{rarity}<span aria-hidden="true">×</span></button>{/if}
    {#if gender}<button onclick={() => (gender = '')}>{gender === 'м' ? 'Мужской' : 'Женский'}<span aria-hidden="true">×</span></button>{/if}
    {#if styled}<button onclick={() => (styled = false)}>Со стилями<span aria-hidden="true">×</span></button>{/if}
    {#if showroom}<button onclick={() => (showroom = false)}>В автосалоне<span aria-hidden="true">×</span></button>{/if}
  </div>
{/if}

{#if !cards.length}
  <p class="empty">Ничего не нашлось. Попробуйте другое слово или сбросьте фильтры.</p>
{/if}
<div class="grid" class:wide={kind === 'vehicles' || kind === 'tuning'}>
  {#each shown as c (c.route)}
    <button class="card" onclick={() => go(c.route)}>
      <span class="media" class:flagged={c.flag}>
        {#if c.accent}<span class="acc" style:background={c.accent}></span>{/if}
        {#if c.flag}<span class="flag">{c.flag}</span>{/if}
        {#if c.image && !missing[c.image]}<img src={c.image} alt="" loading="lazy" decoding="async" class:box={c.box} style:object-view-box={c.box} onerror={() => lost(c.image)} />
        {:else if c.ph}<img src={c.ph} alt="Картинки нет" loading="lazy" decoding="async" />
        {:else if c.image}<svg class="ph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-label="Картинки нет на сайте"><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M3 15l5-5 5 5 3-3 5 5M3 3l18 18" /></svg>
        {:else if c.svg}<svg class="ph sk" viewBox="0 0 24 24" aria-hidden="true">{@html c.svg}</svg>
        {:else if c.icon === 'cup'}<svg class="ph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8" /></svg>
        {:else}<svg class="ph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z" /></svg>{/if}
      </span>
      <b>{c.name}</b>
      {#if c.sub}<small>{c.sub}</small>{/if}
      {#if c.pills.length}
        <span class="pills">{#each c.pills as p, i (i)}<span class:y={p.y}>{#if p.dot}<i style:background={p.dot}></i>{/if}{p.t}</span>{/each}</span>
      {/if}
    </button>
  {/each}
</div>
{#if limit < cards.length}<div class="more" bind:this={sentinel}>Загружаем ещё…</div>{/if}

<style>
  .head { display: flex; align-items: baseline; gap: 12px; margin: 4px 4px 0; }
  h1 { margin: 0; font-size: 26px; font-weight: 700; line-height: 1.1; }
  .cnt { color: var(--w-mf); font-size: 12.5px; }
  .bar { position: relative; z-index: 5; display: flex; gap: 8px; align-items: center; }
  .fwrap { position: relative; }
  .fbtn { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 14px; border: 1px solid var(--w-line); border-radius: 999px; background: var(--w-card); color: #fff; font-size: 13px; font-weight: 600; }
  .fbtn.on { border-color: color-mix(in srgb, var(--w-y) 55%, transparent); color: var(--w-y); }
  .fbtn em { font-style: normal; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: var(--w-y); color: var(--w-yf); font-size: 11px; font-weight: 800; display: grid; place-items: center; }
  .chev { transition: transform 0.15s; } .chev.up { transform: rotate(180deg); }
  .shade { position: fixed; inset: 0; z-index: 1; }
  .pop { position: absolute; top: calc(100% + 8px); left: 0; z-index: 2; width: min(520px, calc(100cqi - 8px)); max-height: min(70vh, 520px); overflow-y: auto; display: flex; flex-direction: column; gap: 6px; padding: 14px; border-radius: 20px; background: #161616; border: 1px solid rgba(255, 255, 255, 0.08); box-shadow: 0 18px 50px rgba(0, 0, 0, 0.55); }
  .fl { margin: 6px 2px 2px; font-size: 13px; font-weight: 650; }
  .fl:first-child { margin-top: 0; }
  .opts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2px 6px; }
  .opts button { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 32px; padding: 5px 9px; border: 0; border-radius: 8px; background: none; color: rgba(255, 255, 255, 0.8); font-size: 12.5px; text-align: left; }
  .opts button:hover { background: rgba(255, 255, 255, 0.05); }
  .opts button.on { background: color-mix(in srgb, var(--w-y) 12%, transparent); color: var(--w-y); font-weight: 600; }
  .opts em { font-style: normal; color: var(--w-mf); font-size: 11px; }
  .grp { grid-column: 1 / -1; margin: 6px 9px 0; color: var(--w-mf); font-size: 11px; font-weight: 600; }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .chips button { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--w-line); border-radius: 999px; background: var(--w-muted); padding: 6px 11px; color: rgba(255, 255, 255, 0.8); font-size: 12px; }
  .chips button.on { border-color: var(--w-y); color: var(--w-y); }
  .chips i, .pills i, .on-list i { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
  .tog { display: flex; align-items: center; gap: 8px; margin-top: 6px; font-size: 12.5px; color: rgba(255, 255, 255, 0.85); cursor: pointer; }
  .tog input { accent-color: var(--w-y); width: 16px; height: 16px; }
  .pf { position: sticky; bottom: -14px; display: flex; justify-content: space-between; gap: 8px; margin: 8px -14px -14px; padding: 12px 14px; background: #161616; border-top: 1px solid var(--w-line); }
  .reset { border: 0; background: none; color: var(--w-y); font-weight: 600; font-size: 13px; }
  .reset:disabled { color: var(--w-mf); cursor: default; }
  .done { height: 38px; padding: 0 18px; border: 0; border-radius: 999px; background: var(--w-y); color: var(--w-yf); font-weight: 700; font-size: 13px; }
  .find { flex: 1; display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 14px; border-radius: 999px; background: var(--w-card); border: 1px solid var(--w-line); color: var(--w-mf); }
  .find input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; color: #fff; font: inherit; font-size: 13px; }
  .sort { display: flex; align-items: center; height: 40px; padding: 0 12px; border-radius: 999px; background: var(--w-card); border: 1px solid var(--w-line); }
  .sort select { border: 0; outline: none; background: transparent; color: #fff; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; }
  .sort option { background: #1a1a1a; }
  .on-list { display: flex; flex-wrap: wrap; gap: 6px; margin-top: -2px; }
  .on-list button { display: inline-flex; align-items: center; gap: 6px; border: 0; border-radius: 999px; background: color-mix(in srgb, var(--w-y) 12%, transparent); color: var(--w-y); padding: 5px 8px 5px 11px; font-size: 12px; font-weight: 600; }
  .on-list span { font-size: 14px; line-height: 1; opacity: 0.8; }
  .empty { margin: 30px 4px; color: var(--w-mf); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
  .grid.wide { grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); }
  .card { display: flex; flex-direction: column; gap: 3px; padding: 6px 6px 12px; border: 0; border-radius: 18px; background: var(--w-card); text-align: left; transition: background-color 0.16s; }
  /* Карточки за пределами экрана не рисуются — длинные списки листаются плавнее */
  .card { content-visibility: auto; contain-intrinsic-size: auto 200px; }
  .card:hover { background: #1c1c1c; }
  .media { position: relative; display: grid; place-items: center; aspect-ratio: 1; margin-bottom: 6px; border-radius: 13px; overflow: hidden; background: radial-gradient(circle at 50% 40%, #232323, #161616 70%); }
  .wide .media { aspect-ratio: 16 / 10; }
  .media img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; padding: 8%; transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1); }
  /* Плашка сверху («Частичная защита», «В автосалоне») не должна закрывать картинку */
  .media.flagged img { padding-top: 19%; }
  .media img.box { padding: 15% 5% 3%; }
  .card:hover .media img { transform: scale(1.05); }
  .ph { width: 34%; height: 34%; color: rgba(255, 255, 255, 0.2); }
  .ph.sk { width: 40%; height: 40%; color: #f2f2f2; background: none; }
  .acc { position: absolute; top: 0; left: 50%; z-index: 1; width: 32%; height: 3px; transform: translateX(-50%); border-radius: 0 0 3px 3px; }
  .flag { position: absolute; top: 8px; left: 8px; z-index: 1; max-width: calc(100% - 16px); overflow: hidden; border-radius: 999px; background: rgba(31, 31, 31, 0.85); padding: 4px 9px; color: rgba(255, 255, 255, 0.8); font-size: 10.5px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
  .card b { padding: 0 6px; font-size: 13.5px; font-weight: 600; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .card small { padding: 0 6px; color: var(--w-mf); font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pills { display: flex; justify-content: space-between; gap: 4px; min-width: 0; margin-top: auto; padding: 8px 4px 0; }
  .pills span { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; display: inline-flex; align-items: center; gap: 5px; border-radius: 999px; background: var(--w-muted); padding: 4px 9px; color: rgba(255, 255, 255, 0.85); font-size: 11px; font-weight: 600; }
  .pills span.y { color: var(--w-y); }
  .more { padding: 18px; text-align: center; color: var(--w-mf); font-size: 12px; }
</style>
