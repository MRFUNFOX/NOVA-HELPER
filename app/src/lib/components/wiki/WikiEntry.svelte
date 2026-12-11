<script lang="ts">
  // Карточка записи справочника как на wiki.nova-rp.com: большая картинка слева (у одежды — все стили,
  // листаются стрелками и кружками), справа название, плашки и строки характеристик. Ниже — крафт,
  // тюнинг, награды и «Ещё в разделе».
  import { skillIcon } from './skillIcons';
  import { catalog, crop, img, lost, missing, PH, phItem, phVehicle, kg, money, priceText, rar, RARITY, type CRef, type Row } from '../../catalog.svelte';
  import { backend } from '../../backend';

  let { route, go }: { route: string; go: (route: string) => void } = $props();

  type Stat = { k: string; v: string; icon: string };
  type Chip = { t: string; dot?: string; y?: boolean };
  interface View {
    name: string; desc?: string; images: string[]; ph?: string; box?: string; cover?: boolean; chips: Chip[]; stats: Stat[];
    lists: { title: string; refs: { route?: string; name: string; image?: string; sub?: string; count?: string }[] }[];
    notes: { title: string; items: string[] }[];
    alt?: { label: string; images: string[] }[];
    more: { title: string; route: string; cards: { route: string; name: string; image: string; sub: string }[] };
    site: string;
    /** Машины: крупная картинка во всю ширину, главные цифры прямо на ней */
    wide?: Stat[];
  }

  let style = $state(0);
  let alt = $state(0);
  $effect(() => { void route; style = 0; alt = 0; });

  const parts = $derived(route.split('/'));
  const v = $derived.by<View | null>(() => {
    const d = catalog.data;
    if (!d) return null;
    const [kind, a, b] = parts;
    if (kind === 'items') {
      const i = catalog.item(Number(a));
      if (!i) return null;
      const same = d.items.filter((x) => x.c === i.c && x.i !== i.i);
      const near = [...same.filter((x) => x.i > i.i), ...same.filter((x) => x.i < i.i)].slice(0, 8);
      const craft = (r: CRef) => ({ route: `catalog/crafts/${r.i}`, name: r.n, image: img(r.img), sub: [r.st, r.r].filter(Boolean).join(' · ') });
      return {
        name: i.n, desc: i.d, ph: phItem(i.c), images: i.v ? i.v.map(img) : [img(i.img)],
        chips: [{ t: i.r, dot: RARITY[i.r] }, { t: i.c }, ...(i.g ? [{ t: i.g === 'м' ? 'Мужское' : 'Женское' }] : [])],
        stats: [
          { k: 'Вес', v: kg(i.w), icon: 'weight' },
          ...(i.g ? [{ k: 'Пол', v: i.g === 'м' ? 'Мужской' : 'Женский', icon: 'gender' }] : []),
          { k: 'Редкость', v: i.r, icon: 'gem' },
          ...(i.v ? [{ k: 'Стилей', v: String(i.v.length), icon: 'layers' }] : []),
          { k: 'ID предмета', v: String(i.i), icon: 'hash' },
        ],
        lists: [
          ...(i.mk ? [{ title: 'Как получить: крафт', refs: i.mk.map(craft) }] : []),
          ...(i.us ? [{ title: 'Используется в крафте', refs: i.us.map(craft) }] : []),
        ],
        notes: [],
        more: { title: `Ещё в разделе «${i.c}»`, route: 'items', cards: near.map((x) => ({ route: `items/${x.i}`, name: x.n, image: img(x.img), sub: x.v ? `${x.v.length} стилей` : kg(x.w) })) },
        site: `https://wiki.nova-rp.com/items/${i.i}`,
      };
    }
    if (kind === 'vehicles') {
      const c = catalog.vehicle(Number(a));
      if (!c) return null;
      const kits = (d.catalogs.tuning?.rows ?? []).filter((r) => r.vehicle?.id === c.i);
      const same = d.vehicles.filter((x) => x.t === c.t && x.i !== c.i);
      const all: Stat[] = [
          ...(c.p ? [{ k: c.show ? 'Цена в автосалоне' : 'Цена', v: money(c.p), icon: 'shop' }] : []),
          ...(c.rent ? [{ k: 'Аренда', v: money(c.rent), icon: 'key' }] : []),
          ...(c.tank ? [{ k: 'Бак', v: `${c.tank} л`, icon: 'fuel' }] : []),
          ...(c.trunk ? [{ k: 'Багажник', v: `${c.trunk} сл.`, icon: 'box' }] : []),
          ...(c.cons ? [{ k: 'Расход', v: String(c.cons), icon: 'gauge' }] : []),
          ...(c.kg ? [{ k: 'Грузоподъёмность', v: `${c.kg} кг`, icon: 'weight' }] : []),
          ...(c.cnt ? [{ k: 'Количество', v: c.cnt.toLocaleString('ru-RU'), icon: 'layers' }] : []),
          { k: 'Откуда', v: c.src === 'GTA' ? 'Машина из GTA' : 'Добавлена проектом', icon: 'hash' },
        ];
      return {
        wide: all.length > 1 ? all.slice(0, 4) : [],
        // Как на сайте: без цены — «Не продаётся», без данных — «Пока информации нет»
        ...(all.length > 1 ? {} : { desc: 'Пока информации нет.' }),
        name: c.n, ph: phVehicle(c.t), images: [img(c.img)], box: crop(c.bb),
        chips: [{ t: c.m }, ...(c.cl ? [{ t: c.cl, dot: c.cl === 'Премиум' ? RARITY.Легендарный : c.cl === 'Спорт' ? RARITY.Гоночный : '#3b82f6' }] : []), ...(c.t ? [{ t: c.t }] : []), ...(c.show ? [{ t: 'В автосалоне', y: true }] : []), ...(c.p ? [] : [{ t: 'Не продаётся' }]), ...(c.el ? [{ t: 'Электро' }] : []), ...(c.td ? [{ t: 'Только тест-драйв' }] : [])],
        stats: all.slice(4),
        lists: [
          ...(c.wheels ? [{ title: 'Уникальный тюнинг', refs: [{ route: 'catalog/tuning', name: 'Уникальные диски', sub: `${c.wheels} вариантов подходят к этой машине` }] }] : []),
          ...(kits.length ? [{ title: 'Детали только для этой машины', refs: kits.map((r) => ({ route: `catalog/tuning/${r.id}`, name: r.name, image: img(r.image), sub: [r.part, priceText(r.price)].filter(Boolean).join(' · ') })) }] : []),
        ],
        notes: [],
        more: { title: `Ещё в разделе «${c.t ?? 'Транспорт'}»`, route: 'vehicles', cards: same.slice(0, 8).map((x) => ({ route: `vehicles/${x.i}`, name: x.n, image: img(x.img), sub: x.p ? money(x.p) : x.m })) },
        site: `https://wiki.nova-rp.com/vehicles/${c.i}`,
      };
    }
    if (kind === 'catalog') {
      const cat = d.catalogs[a!];
      const r = catalog.entry(a!, b ?? '');
      if (!cat || !r) return null;
      return entryView(a!, r, cat.name, cat.cats, cat.rows);
    }
    return null;
  });

  const ref = (x: Row | null | undefined) => (x ? { route: x.item_id ? `items/${x.item_id}` : undefined, name: x.name, image: img(x.image), sub: x.description, count: x.count ? `×${x.count}` : x.chance ? `${x.chance}%` : undefined } : null);

  function entryView(kind: string, r: Row, title: string, names: Record<string, string>, rows: Row[]): View {
    const r0 = rar(r.rarity);
    const stats: Stat[] = [];
    const chips: Chip[] = [{ t: names[r.category] ?? title }];
    if (r0) chips.unshift({ t: r0, dot: RARITY[r0] });
    for (const t of r.tags ?? []) chips.push({ t: String(t) });
    const lists: View['lists'] = [];
    const notes: View['notes'] = [];
    let images = [img(r.image)];
    let altImages: View['alt'];
    if (kind === 'armor') stats.push({ k: 'Броня', v: String(r.armor), icon: 'shield' }, { k: 'Вес', v: kg(r.weight), icon: 'weight' });
    if (kind === 'backpacks') {
      if (r.level) stats.push({ k: 'Уровень', v: String(r.level), icon: 'layers' });
      if (r.slots) stats.push({ k: 'Слотов', v: String(r.slots), icon: 'box' });
      if (r.capacity_kg) stats.push({ k: 'Вместимость', v: `${r.capacity_kg} кг`, icon: 'weight' });
      if (r.upgrade_item) lists.push({ title: 'Как улучшить', refs: [ref(r.upgrade_item)!] });
    }
    if (kind === 'crafts') {
      if (r.station) stats.push({ k: 'Где крафтить', v: r.station, icon: 'tool' });
      if (r.unavailable) chips.push({ t: 'Сейчас недоступен' });
      if (r.result) lists.push({ title: 'Результат', refs: [ref(r.result)!] });
      if (r.ingredients?.length) lists.push({ title: 'Ингредиенты', refs: r.ingredients.map(ref) });
    }
    if (kind === 'tattoos') {
      if (r.price) stats.push({ k: 'Цена', v: priceText(r.price), icon: 'shop' });
      if (r.price?.where) stats.push({ k: 'Где сделать', v: r.price.where, icon: 'pin' });
      if (r.collection) stats.push({ k: 'Коллекция', v: r.collection, icon: 'layers' });
      if (r.images?.male || r.images?.female) {
        altImages = [r.images.male ? { label: 'Мужская', images: [img(r.images.male)] } : null, r.images.female ? { label: 'Женская', images: [img(r.images.female)] } : null].filter(Boolean) as View['alt'];
        images = altImages![0]!.images;
      }
    }
    if (kind === 'tuning') {
      if (r.part) stats.push({ k: 'Деталь', v: r.part, icon: 'tool' });
      if (r.price) stats.push({ k: 'Цена', v: priceText(r.price), icon: 'shop' });
      if (r.vehicle) lists.push({ title: 'Подходит к машине', refs: [{ route: `vehicles/${r.vehicle.id}`, name: r.vehicle.name, sub: r.model }] });
      else if (r.vehicle_classes?.length) notes.push({ title: 'Подходит к машинам', items: r.vehicle_classes });
    }
    if (kind === 'pets' && r.item) lists.push({ title: 'Выдаётся в предмете', refs: [ref(r.item)!] });
    if (kind === 'skills') {
      stats.push({ k: 'Максимальный уровень', v: String(r.max_level), icon: 'layers' });
      if (r.how_to?.length) notes.push({ title: 'Как прокачать', items: r.how_to });
      if (r.levels?.length) notes.push({ title: 'Уровни', items: r.levels.map((l: Row) => (typeof l === 'string' ? l : [l.level ? `${l.level} уровень` : '', l.description ?? l.text ?? l.name ?? ''].filter(Boolean).join(': '))) });
    }
    if (kind === 'achievements') {
      if (r.goal) stats.push({ k: 'Цель', v: Number(r.goal).toLocaleString('ru-RU'), icon: 'flag' });
      if (r.unavailable) chips.push({ t: 'Сейчас недоступно' });
      if (r.rewards?.length) lists.push({ title: 'Награда', refs: r.rewards.map(ref) });
    }
    // Метка, совпадающая с редкостью или разделом, второй раз не нужна
    const uniq = chips.filter((c, i) => chips.findIndex((x) => x.t === c.t) === i);
    chips.length = 0; chips.push(...uniq);
    for (const s of r.stats ?? []) stats.push({ k: s.label, v: `${s.value}${s.unit ? ' ' + s.unit : ''}`, icon: 'dot' });
    if (typeof r.id === 'number') stats.push({ k: 'ID', v: String(r.id), icon: 'hash' });
    const same = rows.filter((x) => x.category === r.category && x.id !== r.id).slice(0, 8);
    return {
      name: r.name, desc: r.description, ph: kind === 'tuning' ? PH.tuning : kind === 'crafts' ? PH.item : undefined, images: images.filter(Boolean), chips, stats, lists, notes, alt: altImages,
      more: { title: `Ещё в разделе «${names[r.category] ?? title}»`, route: `catalog/${kind}`, cards: same.map((x) => ({ route: `catalog/${kind}/${x.id}`, name: x.name, image: img(x.image ?? x.images?.male), sub: names[x.category] ?? '' })) },
      site: `https://wiki.nova-rp.com/catalog/${kind}/${r.id}`,
    };
  }

  const pics = $derived(v?.alt?.[alt]?.images ?? v?.images ?? []);
  const cur = $derived(pics[style] ?? pics[0] ?? '');
  const step = (n: number) => { style = (style + n + pics.length) % pics.length; };

  const ICON: Record<string, string> = {
    weight: 'M7 8h10l2 12H5zM9.5 8a2.5 2.5 0 0 1 5 0', gender: 'M10 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM10 14v7M7 18h6', gem: 'M6 3h12l3 6-9 12L3 9z', layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
    hash: 'M5 9h14M5 15h14M10 4 8 20M16 4l-2 16', shop: 'M4 9l1-5h14l1 5M4 9h16v11H4zM9 20v-6h6v6', key: 'M14 10a4 4 0 1 0-3.5 4L4 20v-3h3v-3h3', fuel: 'M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M4 20h11M14 9h2l2 2v6a1.5 1.5 0 0 0 3 0V9l-3-3',
    gauge: 'M4 16a8 8 0 1 1 16 0M12 16l4-5', box: 'M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', tool: 'M14 6a4 4 0 0 0 5 5l-9 9-3-3 9-9a4 4 0 0 0-2-2z',
    pin: 'M12 21s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', flag: 'M5 21V4h11l-2 4 2 4H5', dot: 'M12 12m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  };
</script>

{#if !v}
  <p class="miss">Такой записи нет в справочнике. Возможно, её убрали с сайта.</p>
{:else}
  {#if v.wide}
  <section class="vh">
    <div class="vimg">
      {#if cur && !missing[cur]}<img src={cur} alt={v.name} decoding="async" style:object-view-box={v.box} onerror={() => lost(cur)} />{:else if v.ph}<img src={v.ph} alt="Картинки нет" decoding="async" />{/if}
      <div class="vtop">
        <h1>{v.name}</h1>
        <p class="chips">{#each v.chips as c, i (i)}<span class:y={c.y}>{#if c.dot}<i style:background={c.dot}></i>{/if}{c.t}</span>{/each}</p>
      </div>
      <div class="vstats">
        {#each v.wide as s (s.k)}<div><small>{s.k}</small><b>{s.v}</b></div>{/each}
        {#if !v.wide.length && v.desc}<div><small>Цены и характеристики</small><b>{v.desc}</b></div>{/if}
      </div>
    </div>
    <div class="vrest">
      {#each v.stats as s (s.k)}
        <div class="row"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={ICON[s.icon] ?? ICON.dot} /></svg><span>{s.k}</span><b>{s.v}</b></div>
      {/each}
      <button class="pill" onclick={() => backend.openUrl(v.site)}>
        <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4h5v5M16 4l-7 7M14 11.5V15a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3.5" /></svg>
        На сайте
      </button>
    </div>
  </section>
  {:else}
  <section class="hero">
    <div class="gal">
      <div class="big">
        {#if pics.length > 1}<span class="flag">Стиль {style + 1} из {pics.length}</span>{/if}
        {#if cur && !missing[cur]}<img src={cur} alt={v.name} decoding="async" onerror={() => lost(cur)} />
        {:else if v.ph}<img src={v.ph} alt="Картинки нет" decoding="async" />
        {:else if parts[1] === 'skills' && skillIcon(parts[2])}<svg class="noimg sk" viewBox="0 0 24 24" aria-hidden="true">{@html skillIcon(parts[2])}</svg>
        {:else}<svg class="noimg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={parts[1] === 'achievements' ? 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8' : 'M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z'} /></svg>{/if}
        {#if pics.length > 1}
          <button class="nav l" onclick={() => step(-1)} aria-label="Предыдущий стиль"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" /></svg></button>
          <button class="nav r" onclick={() => step(1)} aria-label="Следующий стиль"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5" /></svg></button>
        {/if}
      </div>
      {#if v.alt && v.alt.length > 1}
        <div class="seg" role="tablist">{#each v.alt as a, i (a.label)}<button role="tab" aria-selected={alt === i} class:on={alt === i} onclick={() => { alt = i; style = 0; }}>{a.label}</button>{/each}</div>
      {/if}
      {#if pics.length > 1}
        <div class="thumbs" role="listbox" aria-label="Стили">
          {#each pics as p, i (i)}<button class:on={i === style} onclick={() => (style = i)} aria-label="Стиль {i + 1}" role="option" aria-selected={i === style}><img src={p} alt="" loading="lazy" decoding="async" /></button>{/each}
        </div>
      {/if}
    </div>
    <div class="info">
      <h1>{v.name}</h1>
      <p class="chips">{#each v.chips as c, i (i)}<span class:y={c.y}>{#if c.dot}<i style:background={c.dot}></i>{/if}{c.t}</span>{/each}</p>
      {#if v.desc && v.desc !== v.chips.find((c) => !c.dot)?.t}<p class="desc">{v.desc}</p>{/if}
      <div class="stats">
        {#each v.stats as s (s.k)}
          <div class="row"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={ICON[s.icon] ?? ICON.dot} /></svg><span>{s.k}</span><b>{s.v}</b></div>
        {/each}
      </div>
      <button class="pill" onclick={() => backend.openUrl(v.site)}>
        <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4h5v5M16 4l-7 7M14 11.5V15a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3.5" /></svg>
        На сайте
      </button>
    </div>
  </section>
  {/if}

  {#each v.lists as l (l.title)}
    <h2>{l.title}</h2>
    <div class="refs">
      {#each l.refs as r, i (i)}
        <button class="ref" disabled={!r.route} onclick={() => r.route && go(r.route)}>
          <span class="ri">{#if r.image && !missing[r.image]}<img src={r.image} alt="" loading="lazy" decoding="async" onerror={() => lost(r.image)} />{/if}</span>
          <span class="rt"><b>{r.name}</b>{#if r.sub}<small>{r.sub}</small>{/if}</span>
          {#if r.count}<em>{r.count}</em>{/if}
          {#if r.route}<svg class="go" width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5" /></svg>{/if}
        </button>
      {/each}
    </div>
  {/each}

  {#each v.notes as n (n.title)}
    <h2>{n.title}</h2>
    <ul class="notes">{#each n.items as t, i (i)}<li>{t}</li>{/each}</ul>
  {/each}

  {#if v.more.cards.length}
    <div class="mh"><h2>{v.more.title}</h2><button onclick={() => go(v.more.route)}>Весь раздел</button></div>
    <div class="grid">
      {#each v.more.cards as c (c.route)}
        <button class="card" onclick={() => go(c.route)}>
          <span class="media">{#if c.image && !missing[c.image]}<img src={c.image} alt="" loading="lazy" decoding="async" onerror={() => lost(c.image)} />{/if}</span>
          <b>{c.name}</b><small>{c.sub}</small>
        </button>
      {/each}
    </div>
  {/if}
{/if}

<style>
  .miss { margin: 40px 4px; color: var(--w-mf); }
  .vh { flex-shrink: 0; display: flex; flex-direction: column; gap: 10px; }
  .vimg { position: relative; aspect-ratio: 16 / 9; max-height: 480px; border-radius: 24px; overflow: hidden; background: radial-gradient(120% 90% at 50% 45%, #262626 0%, #141414 55%, #0d0d0d 100%); }
  .vimg img { position: absolute; inset: 25% 8% 24%; width: 84%; height: 51%; object-fit: contain; filter: drop-shadow(0 24px 30px rgba(0, 0, 0, 0.6)); }
  .vtop { position: absolute; top: 0; left: 0; right: 0; padding: 20px 22px 40px; display: flex; flex-direction: column; gap: 8px; background: linear-gradient(180deg, rgba(10, 10, 10, 0.75), transparent); }
  .vtop h1 { margin: 0; font-size: 28px; font-weight: 800; line-height: 1.1; }
  .vtop .chips span { background: rgba(20, 20, 20, 0.7); }
  .vstats { position: absolute; left: 14px; right: 14px; bottom: 14px; display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 8px; }
  .vstats div { padding: 10px 14px; border-radius: 16px; background: rgba(18, 18, 18, 0.78); backdrop-filter: blur(10px); border: 1px solid rgba(255, 255, 255, 0.06); }
  .vstats small { display: block; color: var(--w-mf); font-size: 11.5px; }
  .vstats b { display: block; margin-top: 2px; font-size: 17px; font-weight: 700; white-space: nowrap; }
  .vstats div:first-child b { color: var(--w-y); }
  .vrest { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px; align-items: center; }
  .vrest .pill { justify-self: start; }

  .hero { flex-shrink: 0; display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 22px; padding: 20px; border-radius: 24px; background: var(--w-card); }
  @container (max-width: 640px) { .hero { grid-template-columns: 1fr; } }
  .gal { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  .big { position: relative; aspect-ratio: 4 / 3; border-radius: 16px; overflow: hidden; background: radial-gradient(circle at 50% 42%, #232323, #111 72%); }
  .big:has(.noimg) { aspect-ratio: 16 / 9; display: grid; place-items: center; }
  .noimg.sk { background: none; color: #f2f2f2; }
  .noimg { width: 22%; color: color-mix(in srgb, var(--w-y) 70%, transparent); }
  .big img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; padding: 6%; }
  .flag { position: absolute; top: 12px; left: 12px; z-index: 1; border-radius: 999px; background: rgba(31, 31, 31, 0.85); padding: 5px 10px; color: rgba(255, 255, 255, 0.85); font-size: 11.5px; font-weight: 500; }
  .nav { position: absolute; top: 50%; z-index: 1; width: 38px; height: 38px; margin-top: -19px; display: grid; place-items: center; border: 0; border-radius: 999px; background: rgba(15, 15, 15, 0.8); color: #dedede; }
  .nav:hover { background: var(--w-y); color: var(--w-yf); }
  .nav.l { left: 12px; } .nav.r { right: 12px; }
  .seg { display: flex; gap: 4px; padding: 4px; border-radius: 999px; background: #1b1b1b; align-self: flex-start; }
  .seg button { border: 0; border-radius: 999px; padding: 7px 14px; background: none; color: #dedede; font-size: 12.5px; font-weight: 600; }
  .seg button.on { background: var(--w-y); color: #1b1b1b; }
  .thumbs { display: grid; grid-template-columns: repeat(auto-fill, minmax(46px, 1fr)); gap: 6px; }
  .thumbs button { aspect-ratio: 1; padding: 3px; border: 0; border-radius: 10px; background: #1f1f1f; box-shadow: inset 0 0 0 1.5px transparent; }
  .thumbs button.on { box-shadow: inset 0 0 0 1.5px var(--w-y); }
  .thumbs img { width: 100%; height: 100%; object-fit: contain; }
  .info { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .info h1 { margin: 0; font-size: 26px; font-weight: 700; line-height: 1.15; overflow-wrap: anywhere; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; }
  .chips span { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--w-line); border-radius: 999px; padding: 6px 12px; font-size: 12.5px; color: rgba(255, 255, 255, 0.85); }
  .chips span.y { border-color: color-mix(in srgb, var(--w-y) 50%, transparent); color: var(--w-y); }
  .chips i { width: 7px; height: 7px; border-radius: 50%; }
  .desc { margin: 0; color: var(--w-mf); line-height: 1.55; }
  .stats { display: grid; gap: 8px; }
  .row { display: flex; align-items: center; gap: 12px; min-height: 46px; padding: 0 16px; border-radius: 999px; background: #1a1a1a; }
  .row svg { width: 18px; height: 18px; flex-shrink: 0; color: var(--w-mf); }
  .row span { color: rgba(255, 255, 255, 0.8); font-size: 13.5px; }
  .row b { margin-left: auto; font-size: 14px; font-weight: 700; text-align: right; }
  .pill { align-self: flex-start; display: inline-flex; align-items: center; gap: 7px; height: 40px; padding: 0 16px; border: 0; border-radius: 999px; background: var(--w-muted); color: #fff; font-size: 13px; font-weight: 600; }
  .pill:hover { background: #2a2a2a; }
  h2 { margin: 14px 4px 0; font-size: 20px; font-weight: 700; }
  .refs { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 8px; }
  .ref { display: flex; align-items: center; gap: 12px; padding: 10px 14px 10px 10px; border: 0; border-radius: 18px; background: var(--w-card); text-align: left; }
  .ref:not(:disabled):hover { background: #1c1c1c; }
  .ref:disabled { cursor: default; }
  .ri { width: 48px; height: 48px; flex-shrink: 0; display: grid; place-items: center; border-radius: 12px; background: var(--w-muted); overflow: hidden; }
  .ri img { width: 100%; height: 100%; object-fit: contain; padding: 4px; }
  .rt { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
  .rt b { font-size: 13.5px; font-weight: 600; }
  .rt small { color: var(--w-mf); font-size: 12px; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
  .ref em { font-style: normal; font-weight: 700; color: var(--w-y); }
  .go { color: var(--w-mf); flex-shrink: 0; }
  .notes { margin: 0; padding: 14px 18px 14px 36px; border-radius: 20px; background: var(--w-card); line-height: 1.6; color: rgba(255, 255, 255, 0.86); }
  .mh { display: flex; align-items: baseline; justify-content: space-between; }
  .mh button { border: 0; background: none; color: var(--w-y); font-weight: 700; font-size: 13px; margin-right: 4px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; }
  .card { display: flex; flex-direction: column; gap: 3px; padding: 6px 6px 12px; border: 0; border-radius: 18px; background: var(--w-card); text-align: left; }
  .card:hover { background: #1c1c1c; }
  .media { position: relative; aspect-ratio: 1; margin-bottom: 6px; border-radius: 13px; overflow: hidden; background: radial-gradient(circle at 50% 40%, #232323, #161616 70%); }
  .media img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; padding: 8%; }
  .card b { padding: 0 6px; font-size: 13px; font-weight: 600; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .card small { padding: 0 6px; color: var(--w-mf); font-size: 11.5px; }
</style>
