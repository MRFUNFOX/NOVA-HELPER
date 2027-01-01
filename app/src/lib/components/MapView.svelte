<script lang="ts">
  // Карта штата: слоями зоны (зелёные, людные места, гетто, субмарина) и места (госструктуры, банки, АЗС, магазины…).
  // Места сняты с открытой карты вики 01.01.2027: стоят одинаково на всех серверах, поэтому встроены в программу.
  // Цвета гетто (красный) и людных мест (синий) — наоборот, чем на карте форума: решение владельца 01.01.2027.
  // Границы сняты с официальных карт форума: «Карта зеленых зон» (правила зелёных зон) и «Карта игровых зон»
  // (правила похищений и ограблений), совмещены с чёрной картой по береговой линии.
  import { untrack } from 'svelte';
  import { LAND, OVERVIEW, WORLD, spots as blocks, tileUrl, tilesFor, world, type Group as Block } from '../housemap';
  import EstateFilters from './EstateFilters.svelte';
  import island from '../../assets/island.webp';
  import data from '../zones.json';
  import spots from '../places.json';
  import { BLIP_FULL, BLIP_ICON, blip, blipColor, blipIn } from '../blips';
  import { filters, houses, money, pick as filter, reveal, statusName, statusOf, type House } from '../houses.svelte';
  import { BIZ, GREEN, GUIDES, bizNotes, bizRows } from '../places';
  import { wiki } from '../wiki.svelte';
  import { markSeen } from '../newmark.svelte';
  /** Открыть статью вики */
  /** at — номер дома, который открыли из каталога, или homes — просто показать дома */
  let { go, at = '' }: { go: (id: string) => void; at?: string } = $props();
  markSeen('zones');
  // Владельцы бизнесов приходят в одном файле с домами и зависят от сервера (выбор общий с «Недвижимостью»)
  $effect(() => { void houses.start(); const t = setInterval(() => houses.start(), 60e3); return () => clearInterval(t); });
  // Значки меню — заранее, чтобы не появлялись на глазах
  $effect(() => { for (const g of GROUPS) blip(g.sign, () => {}); });

  type Kind = 'green' | 'red' | 'ghetto' | 'sub';
  const KINDS: { id: Kind; name: string; color: string; brief: string; rules: string[] }[] = [
    { id: 'green', name: 'Зелёная зона', color: '#0fe36b', brief: 'Криминал запрещён', rules: ['Нельзя стрелять, грабить и похищать людей', 'Нельзя провоцировать и выталкивать людей из зоны'] },
    { id: 'red', name: 'Людное место', color: '#338ced', brief: 'Нельзя грабить и похищать', rules: ['Грабить и похищать людей нельзя', 'Исключение — ограбление банкомата, магазина или дома'] },
    { id: 'ghetto', name: 'Гетто', color: '#ff2b3d', brief: 'Опасный район', rules: ['Банды и криминальные семьи могут убить без разговора', 'С 22:00 до 07:00 МСК — «Война в гетто»: стреляют без причины'] },
    { id: 'sub', name: 'Субмарина', color: '#ffc300', brief: 'Место мероприятия', rules: ['Во время мероприятия стрелять можно только внутри зоны'] },
  ];
  /** Снизу вверх: маленькие зелёные зоны лежат внутри людных мест */
  const ORDER: Kind[] = ['red', 'ghetto', 'sub', 'green'];
  interface Zone { kind: Kind; path: Path2D; spot?: { x: number; y: number } }
  const zones: Zone[] = ORDER.flatMap((kind) => (data as Record<Kind, number[][][]>)[kind].map((pts) => {
    const path = new Path2D(); pts.forEach(([x, y], i) => (i ? path.lineTo(x!, y!) : path.moveTo(x!, y!))); path.closePath();
    return { kind, path };
  }));
  // Каждая АЗС — зелёная зона (правила зелёных зон, п. 2.3; владелец, 01.01.2027). Размера в правилах нет:
  // берём круг 30 м — на карте форума отдельные здания отмечены пятнами не больше ~34 м. 1 м = 1.9553 единицы карты.
  const SPOT_R = 30 * 1.9553;
  for (const [x, y] of spots.fuel as unknown as [number, number][]) zones.push({ kind: 'green', path: new Path2D(), spot: { x, y } });
  /** Издалека круг не мельче точки, иначе его не видно */
  const spotR = () => Math.max(SPOT_R, 3 / scale);
  const of = (k: Kind) => KINDS.find((x) => x.id === k)!;

  // ── Места ──
  type Group = keyof typeof spots;
  /** sign — чей значок стоит у группы в меню */
  const GROUPS: { id: Group; name: string; sign: string }[] = [
    { id: 'gov', name: 'Госструктуры', sign: 'LSPD' }, { id: 'gang', name: 'Банды', sign: 'The Ballas Gang' }, { id: 'money', name: 'Банки и банкоматы', sign: 'Банкомат' },
    { id: 'fuel', name: 'АЗС', sign: 'АЗС' }, { id: 'shop', name: 'Магазины', sign: 'Магазин 24/7' }, { id: 'auto', name: 'Авто и тюнинг', sign: 'СТО' },
    { id: 'rent', name: 'Каршеринг и такси', sign: 'Каршеринг' }, { id: 'work', name: 'Работа', sign: 'База дальнобойщиков' }, { id: 'fun', name: 'Досуг и прочее', sign: 'Казино' },
  ];
  /** id, price — только у бизнесов; fam — семейный бизнес */
  interface Place { x: number; y: number; type: string; name?: string; id?: number; price?: number; fam?: boolean; g: (typeof GROUPS)[number] }
  const places: Place[] = GROUPS.flatMap((g) => (spots[g.id] as unknown as [number, number, string, string?, number?, number?, number?][]).map(([x, y, type, name, id, price, fam]) => ({ x, y, type, name, id, price, fam: !!fam, g })));
  const SAVE = 'nova.mapLayers';
  type Layer = Kind | Group | 'estate';
  const DEF: Record<Layer, boolean> = { green: true, red: true, ghetto: true, sub: true, gov: true, gang: true, money: false, fuel: false, shop: false, auto: false, rent: false, work: false, fun: false, estate: false };
  /** Выбор слоёв запоминается */
  let on = $state<Record<Layer, boolean>>((() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(SAVE) ?? '{}') }; } catch { return { ...DEF }; } })());
  $effect(() => { const v = JSON.stringify(on); try { localStorage.setItem(SAVE, v); } catch { /* не запомнится — не страшно */ } });

  // ── Поиск: ищет и в выключенных слоях ──
  let q = $state('');
  const norm = (t: string) => t.toLowerCase().replaceAll('ё', 'е');
  /** Как говорят игроки → как подписано */
  const SLANG: Record<string, string> = { заправка: 'азс', заправки: 'азс', аммунация: 'оружейный', амуниция: 'оружейный', больничка: 'больница', емс: 'больница', ems: 'больница', мэрия: 'правительство', тюрьма: 'исправительная', полиция: 'lspd', шериф: 'sahp', барбер: 'барбершоп', парикмахерская: 'барбершоп', сервис: 'сто', зарядка: 'электрозаправк', электрозаправки: 'электрозаправк', балласы: 'ballas', баллас: 'ballas', вагос: 'vagos', фамилис: 'families', фэмилис: 'families', грув: 'families', марабунта: 'marabunta', бладс: 'bloods', блад: 'bloods' };
  const found = $derived.by(() => {
    let t = norm(q.trim());
    if (t.length < 2) return null;
    t = SLANG[t] ?? t;
    // «банкоматы» → «банкомат»: множественное число без окончания
    const s = t.length > 4 ? t.replace(/[ыиа]$/, '') : t;
    return new Set(places.filter((p) => (t.length < 4 ? norm(p.type).split(/[^a-zа-я0-9]+/).some((v) => v.startsWith(t)) : norm(p.type).includes(s)) || (t.length > 3 && norm(p.name ?? '').includes(t)) || (t.length > 2 && !!p.id && norm(houses.biz.get(p.id)?.owner ?? '').includes(t)) || norm(p.g.name).startsWith(t)));
  });
  const visible = $derived(found ? places.filter((p) => found.has(p)) : places.filter((p) => on[p.g.id]));
  // ── Дома и квартиры ──
  const HC = { free: '#ffffff', taken: '#ff2b3d', family: '#a24dff', auction: '#ffc300', sale: '#0fe36b' } as const;
  const LEVEL = { taken: 0, family: 1, free: 2, sale: 3, auction: 4 } as const;
  /** Искали — дома видны и при выключенном слое */
  const homes = $derived(q.trim().length > 1 || on.estate ? filter(houses.list, { ...filters, sort: 'id', q }) : []);
  const gr = $derived(blocks(homes.map((x) => ({ h: x, ...world(x) }))).sort((a, b) => a.pins.length - b.pins.length || LEVEL[statusOf(a.pins[0]!.h)] - LEVEL[statusOf(b.pins[0]!.h)]));
  let home1 = $state.raw<House | null>(null);
  let block = $state.raw<Block | null>(null);
  let hitB = $state.raw<Block | null>(null);
  /** Расходящиеся круги — от выбранного дома, а при поиске от найденных, если их немного */
  const pulse = $derived<Block[]>(home1 ? [{ ...world(home1), pins: [] }] : q.trim().length > 1 && gr.length <= 12 ? gr : []);
  function wave(b: Block) {
    const n = b.pins.length, R = n === 0 ? Math.max(4.2, radius + 1) : n === 1 ? radius : bigR(n) + 1.5, m = R + 18;
    const k = n ? b.pins.map((v) => statusOf(v.h)).reduce((x, y) => (LEVEL[y] > LEVEL[x] ? y : x)) : statusOf(home1!);
    return `--r:${R}px; --m:${m}px; --s:${R / m}; --c:${HC[k]}`;
  }
  const owner = (h: House) => (h.free ? 'Государство' : h.family ? `Семья ${h.family}` : h.owner || 'Не указан');
  /** Сколько всего домов и бизнесов у игрока на этом сервере */
  const wealth = (n: string) => { let k = 0; for (const h of houses.list) if (!h.free && h.owner === n) k++; for (const b of houses.biz.values()) if (!b.free && b.owner === n) k++; return k; };
  function homeRows(h: House): { k: string; v: string }[] {
    const o: { k: string; v: string }[] = [];
    if (h.auction) o.push({ k: 'Ставка', v: h.bid ? money(h.bid) : 'Нет' }); else if (h.sale) o.push({ k: 'Просят', v: money(h.sale) });
    if (h.family && !h.free) o.push({ k: 'Записан на', v: h.owner || 'Не указан' });
    o.push(h.floor ? { k: 'Этаж', v: String(h.floor) } : { k: 'Участок', v: h.garden ? 'Есть' : 'Нет' });
    if (!h.free && h.days !== undefined) o.push({ k: h.floor ? 'Оплачена на' : 'Оплачен на', v: `${h.days.toLocaleString('ru-RU')} д.` });
    return o;
  }
  const HOME_ART = ['nedvizimost/doma-vxod-i-zamok', 'nedvizimost/doma-prodaza', 'nedvizimost/doma-arenda'];
  const beside = (k: number) => (w > CARD * 2 ? CARD / 2 : CARD / 3) / k;
  function chooseHome(x: House) {
    choose(null); home1 = x;
    const p = world(x);
    if ((p.x - cx) * scale + w / 2 < CARD + 30) fly(p.x - beside(scale), p.y, scale);
  }
  /** Из каталога — сразу к выбранному дому */
  let came = '';
  $effect(() => {
    const n = Number(at), x = houses.list.find((v) => v.id === n);
    if (!at || at === came || !fit || (at !== 'homes' && !x)) return;
    came = at;
    untrack(() => { on.estate = true; if (!x) return; reveal(x); q = ''; if (!scale) scale = fit; choose(null); home1 = x; const p = world(x); fly(p.x - beside(0.32), p.y, 0.32); });
  });
  /** Двойной щелчок по дому — в каталог. Считаем сами: после первого щелчка карта сдвигается или точку закрывает карточка */
  let last: { h: House; x: number; y: number; t: number } | null = null;
  const note = (x: House, e: MouseEvent) => { last = { h: x, x: e.clientX, y: e.clientY, t: performance.now() }; };
  function again(e: PointerEvent) {
    if (e.button || !last || performance.now() - last.t > 400 || Math.hypot(e.clientX - last.x, e.clientY - last.y) > 6) return;
    e.stopPropagation(); e.preventDefault(); go(`houses/${last.h.id}`);
  }
  /** Показать все найденные разом */
  $effect(() => { const a = found, b = q.trim().length > 1 ? homes : []; if ((a?.size ?? 0) || (b.length && b.length < 400)) untrack(() => near([...(a ?? []), ...(b.length < 400 ? b.map(world) : [])])); });
  function near(p: { x: number; y: number }[]) {
    const xs = p.map((v) => v.x), ys = p.map((v) => v.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    fly((x0 + x1) / 2, (y0 + y1) / 2, Math.min(0.2, (w * 0.8) / Math.max(20, x1 - x0), (h * 0.8) / Math.max(20, y1 - y0)));
  }
  let anim = 0;
  function fly(x: number, y: number, to: number) {
    cancelAnimationFrame(anim); tip = null;
    const s1 = Math.max(fit, Math.min(1.1, to)), a = { cx, cy, l: Math.log(scale || fit) }, l = Math.log(s1), t0 = performance.now();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { cx = x; cy = y; scale = s1; return; }
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 260), e = 1 - (1 - k) ** 3; scale = k < 1 ? Math.exp(a.l + (l - a.l) * e) : s1; cx = a.cx + (x - a.cx) * e; cy = a.cy + (y - a.cy) * e; if (k < 1) anim = requestAnimationFrame(step); };
    anim = requestAnimationFrame(step);
  }
  const total = $derived((found?.size ?? 0) + (q.trim().length > 1 ? homes.length : 0));
  const count = $derived(Object.values(on).filter(Boolean).length);
  let open = $state(false);
  let menu: HTMLElement | undefined = $state();
  /** Меню закрывается щелчком мимо и клавишей Esc */
  function away(e: PointerEvent) { if (open && !menu?.contains(e.target as Node)) open = false; }
  function esc(e: KeyboardEvent) { if ((open || pick || home1 || block) && e.key === 'Escape') { if (open) open = false; else if (home1) home1 = null; else if (block) block = null; else pick = null; e.stopPropagation(); e.preventDefault(); } }
  let el: HTMLElement | undefined = $state();
  let base: HTMLCanvasElement | undefined = $state();
  let top: HTMLCanvasElement | undefined = $state();
  let w = $state(0), h = $state(0);
  let cx = $state(LAND.x + LAND.w / 2), cy = $state(LAND.y + LAND.h / 2), scale = $state(0);
  const fit = $derived(w && h ? Math.min(w / LAND.w, h / LAND.h) * 0.98 : 0);
  const radius = $derived(scale ? Math.max(1.9, Math.min(6.5, 5.2 + Math.log2(scale / 0.3) * 1.15)) : 2);
  const bigR = (n: number) => (radius < 2.1 ? radius + 1.8 : n < 100 ? 12 : 14.5);
  /** Полуразмер значка: когда мест на экране много, издалека они мельче */
  const size = $derived(Math.min(15, (visible.length <= 45 ? 10.5 : 7) + Math.max(0, Math.log2(scale / (fit || 1))) * 2));
  let hot = $state.raw<Zone | null>(null);
  let hit = $state.raw<Place | null>(null);
  // ── Карточка места: всё, что о нём известно ──
  let pick = $state.raw<Place | null>(null);
  let noPic = $state(false);
  const own = $derived(pick?.id ? houses.biz.get(pick.id) : undefined);
  const arts = $derived((pick ? (GUIDES[pick.type] ?? []) : []).flatMap((id) => wiki.article(id) ?? []));
  const biz = $derived(pick?.id ? wiki.article(BIZ) : undefined);
  const more = $derived(bizRows(bizNotes(biz, pick?.type ?? '')));
  /** «Чтение 4 минуты» и дата статьи — не про место */
  const facts = $derived((arts[0]?.facts ?? []).filter((f) => !/^(чтение|обновлено)$/i.test(f.k)).slice(0, 4));
  const rows = $derived([...more.rows, ...facts]);
  const zone = $derived(pick ? (GREEN.has(pick.type) ? 'green' : zoneAt(pick.x, pick.y, true)?.kind) : undefined);
  const guides = $derived([...arts, ...(biz ? [biz] : [])]);
  type Tab = 'place' | 'zone' | 'guides';
  let tab = $state<Tab>('place');
  const tabs = $derived<[Tab, string][]>([['place', 'Место'], ...(zone ? [['zone', 'Зона'] as [Tab, string]] : []), ...(guides.length ? [['guides', 'Гайды'] as [Tab, string]] : [])]);
  /** Значок строки — по её названию */
  const signs: [RegExp, string][] = [
    [/бензин/i, 'M8 1.900c2.500 3 4 5 4 7.200a4 4 0 0 1-8 0c0-2.200 1.500-4.200 4-7.200z'], [/премиум|уровень|навык|наград/i, 'm8 2 1.800 3.800 4.200.5-3.100 2.900.8 4.100L8 11.300l-3.700 2 .8-4.100L2 6.300l4.200-.5z'],
    [/канистра/i, 'M3.500 5.500 6 2.500h6.500v11h-9zM6 7.500l4 4m0-4-4 4'], [/лиценз/i, 'M2 3.500h12v9H2zM4.500 6.500h3M4.500 9.500h5'], [/этап|сеанс/i, 'M3 4h10M3 8h10M3 12h6'],
    [/брон|пластин/i, 'M8 1.800 13.300 3.800v3.900c0 3.200-2.200 5.300-5.300 6.500-3.100-1.200-5.300-3.300-5.300-6.500V3.800z'], [/патрон|винтов/i, 'M5.500 14V6c0-2 1.200-3.400 2.500-4.200C9.300 2.600 10.500 4 10.500 6v8zM5.500 11h5'],
  ];
  const sign = (k: string) => signs.find(([re]) => re.test(k))?.[1] ?? 'M2.300 7.900V2.300h5.600l5.800 5.800-5.600 5.600zM5.300 5.300h.01';
  const photo = $derived(pick?.id ? `https://cdn.nova-gamecloud.com/images/statistic/${pick.fam ? 'family_' : ''}biz/${pick.id}.png` : arts[0]?.cover);
  /** Число не отрывается от «$», «%» и разрядов */
  const nb = (t: string) => t.replace(/(\d) (?=[$%\d])/g, '$1\u00a0');
  const CARD = 350;
  function choose(p: Place | null) {
    pick = p; home1 = null; block = null; noPic = false; tip = null; tab = 'place';
    // Место не должно оказаться под карточкой
    if (p && (p.x - cx) * scale + w / 2 < CARD + 30) fly(p.x - (w > CARD * 2 ? CARD / 2 : CARD / 3) / scale, p.y, scale);
  }
  const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); };
  let tip = $state<{ x: number; y: number; kind: Kind | null; spot?: boolean; place?: Place; block?: Block } | null>(null);

  const cache = new Map<string, HTMLImageElement>();
  let raf = 0, movedAt = 0, rest: ReturnType<typeof setTimeout> | undefined;
  function pic(url: string, now = true) {
    let i = cache.get(url);
    if (!i && !now) return null;
    if (!i) { i = new Image(); i.decoding = 'async'; i.onload = ask; i.src = url; cache.set(url, i); }
    return i.complete && i.naturalWidth ? i : null;
  }
  function ask() { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }
  $effect(() => { void w; void h; void cx; void cy; void scale; movedAt = performance.now(); clearTimeout(rest); rest = setTimeout(ask, 170); ask(); });
  $effect(() => { void hot; void hit; void pick; void visible; void gr; void home1; void block; void hitB; void JSON.stringify(on); ask(); });
  $effect(() => () => { cancelAnimationFrame(raf); cancelAnimationFrame(anim); clearTimeout(rest); });
  function draw() {
    if (!base || !top || !w || !scale) return;
    const dpr = window.devicePixelRatio || 1;
    for (const c of [base, top]) if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = base.getContext('2d')!, t = top.getContext('2d')!;
    const sx = (x: number) => (x - cx) * scale + w / 2, sy = (y: number) => (y - cy) * scale + h / 2;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.fillStyle = '#1f1f1f'; g.fillRect(0, 0, w, h);
    const calm = performance.now() - movedAt > 150;
    const o = pic(OVERVIEW); if (o) g.drawImage(o, sx(0), sy(0), WORLD * scale, WORLD * scale);
    for (const q of tilesFor(cx, cy, w, h, scale, dpr)) { const i = pic(tileUrl(q.z, q.x, q.y), calm); if (i) g.drawImage(i, q.left, q.top, q.size + 0.6, q.size + 0.6); }
    const land = pic(island);
    if (land) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.06; g.drawImage(land, sx(0), sy(0), WORLD * scale, WORLD * scale); }
    t.setTransform(1, 0, 0, 1, 0, 0); t.clearRect(0, 0, top.width, top.height);
    t.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * sx(0), dpr * sy(0));
    t.lineJoin = 'round';
    // Вблизи большая зона занимает весь экран — заливка легче, чтобы читались улицы
    const soft = Math.max(0.5, Math.min(1, 1 - Math.log2(scale / fit) * 0.2));
    for (const z of zones) {
      if (!on[z.kind]) continue;
      const c = of(z.kind).color, lit = hot === z;
      let path = z.path; if (z.spot) { path = new Path2D(); path.arc(z.spot.x, z.spot.y, spotR(), 0, 7); }
      // Зелёная зона внутри людного места остаётся чисто зелёной
      if (z.kind === 'green' && !on.estate) { t.globalCompositeOperation = 'destination-out'; t.fillStyle = '#000'; t.fill(path); t.globalCompositeOperation = 'source-over'; }
      // Дома красятся по статусу теми же цветами, что и зоны, — зоны остаются тонким контуром
      if (on.estate) { t.globalAlpha = lit ? 0.9 : 0.5; t.strokeStyle = c; t.lineWidth = (lit ? 2 : 1.1) / scale; t.stroke(path); if (lit) { t.globalAlpha = 0.12; t.fillStyle = c; t.fill(path); } continue; }
      t.globalAlpha = (z.kind === 'green' ? 0.42 : 0.26 * soft) + (lit ? 0.12 * soft : 0); t.fillStyle = c; t.fill(path);
      t.globalAlpha = lit ? 1 : 0.85; t.strokeStyle = c; t.lineWidth = (lit ? 2.4 : 1.4) / scale; t.stroke(path);
    }
    t.globalAlpha = 1;
    t.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Ищут место — зоны тише, чтобы найденное бросалось в глаза
    if (found) { t.globalCompositeOperation = 'destination-in'; t.fillStyle = 'rgba(0,0,0,0.45)'; t.fillRect(0, 0, w, h); t.globalCompositeOperation = 'source-over'; }
    const put = (p: Place, r: number) => {
      const x = sx(p.x), y = sy(p.y);
      if (x < -20 || y < -20 || x > w + 20 || y > h + 20) return;
      const i = blip(p.type, ask), d = (r * 2 * BLIP_FULL) / BLIP_ICON;
      if (i) { t.drawImage(i, x - d / 2, y - d / 2, d, d); return; }
      t.beginPath(); t.arc(x, y, 4.6, 0, 7); t.fillStyle = 'rgba(12,12,13,0.78)'; t.fill();
      t.beginPath(); t.arc(x, y, 3.5, 0, 7); t.fillStyle = blipColor(p.type); t.fill();
    };
    const dot = (x: number, y: number, c: string, R: number) => { t.beginPath(); t.arc(x, y, R + (R < 3 ? 0.6 : 1), 0, 7); t.fillStyle = 'rgba(12,12,13,0.6)'; t.fill(); t.beginPath(); t.arc(x, y, R, 0, 7); t.fillStyle = c; t.fill(); };
    for (const b of gr) {
      const x = sx(b.x), y = sy(b.y), n = b.pins.length, lit = b === hitB;
      if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
      if (n === 1) { const k = statusOf(b.pins[0]!.h); dot(x, y, HC[k], (LEVEL[k] > 2 ? radius + 1 : radius) + (lit ? 2 : 0)); continue; }
      const R = bigR(n); t.beginPath(); t.arc(x, y, R, 0, 7); t.fillStyle = lit ? '#2a2a2d' : '#121213'; t.fill();
      let a = -Math.PI / 2;
      for (const k of ['auction', 'sale', 'free', 'family', 'taken'] as const) { const m = b.pins.filter((v) => statusOf(v.h) === k).length / n; if (!m) continue; t.beginPath(); t.arc(x, y, R > 8 ? R : R * 0.65, a, a + m * Math.PI * 2); t.strokeStyle = HC[k]; t.lineWidth = R > 8 ? 3 : R * 0.7; t.stroke(); a += m * Math.PI * 2; }
      if (R > 8) { t.fillStyle = '#fff'; t.textAlign = 'center'; t.textBaseline = 'middle'; t.font = `700 ${n < 100 ? 11.5 : 11}px Geologica, sans-serif`; t.fillText(String(n), x, y + 0.5); }
    }
    const mark = home1 ? null : block;
    if (home1) { const v = world(home1); dot(sx(v.x), sy(v.y), HC[statusOf(home1)], Math.max(4.2, radius + 1)); }
    if (mark) { const x = sx(mark.x), y = sy(mark.y), R = Math.max(14, radius + 9); t.beginPath(); t.arc(x, y, R, 0, 7); t.fillStyle = 'rgba(255,195,0,0.28)'; t.fill(); t.strokeStyle = '#ffc300'; t.lineWidth = 2; t.stroke(); }
    if (pick) {
      const x = sx(pick.x), y = sy(pick.y), R = size * 1.3 + 7;
      t.beginPath(); t.arc(x, y, R, 0, 7); t.fillStyle = 'rgba(255,195,0,0.28)'; t.fill(); t.strokeStyle = '#ffc300'; t.lineWidth = 2; t.stroke();
    }
    for (const p of visible) if (p !== hit && p !== pick) put(p, size);
    if (pick && pick !== hit) put(pick, size * 1.3);
    if (hit) put(hit, size * 1.3);
  }

  function keep() { cx = Math.max(LAND.x, Math.min(LAND.x + LAND.w, cx)); cy = Math.max(LAND.y, Math.min(LAND.y + LAND.h, cy)); }
  function zoomAt(px: number, py: number, k: number) {
    cancelAnimationFrame(anim);
    const s = Math.max(fit * 0.9, Math.min(1.1, scale * k)), x = (px - w / 2) / scale + cx, y = (py - h / 2) / scale + cy;
    cx = x - (px - w / 2) / s; cy = y - (py - h / 2) / s; scale = s; tip = null; keep();
  }
  function home() { fly(LAND.x + LAND.w / 2, LAND.y + LAND.h / 2, fit); }
  function wheel(e: WheelEvent) { e.preventDefault(); const b = el!.getBoundingClientRect(); zoomAt(e.clientX - b.left, e.clientY - b.top, Math.exp(-Math.max(-160, Math.min(160, e.deltaY)) * 0.0022)); }
  $effect(() => { el?.addEventListener('wheel', wheel, { passive: false }); return () => el?.removeEventListener('wheel', wheel); });
  // Первый показ и смена размера окна: весь остров, пока карту не приблизили
  let was = 0;
  $effect(() => { if (fit) untrack(() => { if (!scale || Math.abs(scale - was) < 1e-9) scale = fit; was = fit; }); });

  const probe = document.createElement('canvas').getContext('2d')!;
  let drag: { x: number; y: number; cx: number; cy: number } | null = null;
  /** Верхняя зона в точке; all — и среди выключенных слоёв */
  function zoneAt(x: number, y: number, all = false) { return [...zones].reverse().find((z) => (all || on[z.kind]) && (z.spot ? Math.hypot(z.spot.x - x, z.spot.y - y) < (all ? SPOT_R : spotR()) : probe.isPointInPath(z.path, x, y))) ?? null; }
  function up(e: PointerEvent) {
    const still = drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5;
    drag = null;
    if (!still) return;
    move(e);
    if (hitB && !hit) { if (hitB.pins.length === 1) { const x = hitB.pins[0]!.h; note(x, e); chooseHome(x); } else { const b = hitB; choose(null); block = b; } } else choose(hit);
    tip = null;
  }
  function move(e: PointerEvent) {
    if (drag) { cx = drag.cx - (e.clientX - drag.x) / scale; cy = drag.cy - (e.clientY - drag.y) / scale; tip = null; keep(); return; }
    const b = el!.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top, x = (px - w / 2) / scale + cx, y = (py - h / 2) / scale + cy;
    hot = zoneAt(x, y);
    // Место под курсором важнее зоны; в подсказке видно и то и другое
    let d = Math.max(9, size + 4) / scale; hit = null;
    for (const p of visible) { const c = Math.hypot(p.x - x, p.y - y); if (c < d) { d = c; hit = p; } }
    hitB = null;
    if (!hit) { let bd = 1e9; for (const g of gr) { const c = Math.hypot(g.x - x, g.y - y) * scale, R = Math.max(7, (g.pins.length === 1 ? radius : bigR(g.pins.length)) + 4); if (c < R && c < bd) { hitB = g; bd = c; } } }
    if (hitB) { tip = { x: Math.max(150, Math.min(w - 150, (hitB.x - cx) * scale + w / 2)), y: (hitB.y - cy) * scale + h / 2, kind: null, block: hitB }; hot = null; return; }
    // Зона — та, где стоит само место, а не курсор рядом с ним
    if (hit) hot = zoneAt(hit.x, hit.y);
    tip = hot || hit ? { x: Math.max(150, Math.min(w - 150, hit ? (hit.x - cx) * scale + w / 2 : px)), y: hit ? (hit.y - cy) * scale + h / 2 : py, kind: hot?.kind ?? null, spot: !!hot?.spot, place: hit ?? undefined } : null;
    if (hit) hot = null;
  }
  function key(e: KeyboardEvent) {
    const d = 90 / scale;
    if (e.key === '+' || e.key === '=') zoomAt(w / 2, h / 2, 1.5); else if (e.key === '-') zoomAt(w / 2, h / 2, 1 / 1.5);
    else if (e.key === 'ArrowLeft') cx -= d; else if (e.key === 'ArrowRight') cx += d; else if (e.key === 'ArrowUp') cy -= d; else if (e.key === 'ArrowDown') cy += d; else return;
    e.preventDefault(); keep();
  }
</script>

<svelte:window onpointerdown={away} onkeydowncapture={esc} />

{#snippet row(id: Layer, name: string, color: string, n?: number, sign?: string)}
  <label style:--c={color}><input type="checkbox" bind:checked={on[id]} /><span class="bx"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="#101011" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6.3 5 8.7 9.5 3.6" /></svg></span>{#if id === 'estate'}<svg class="hs" width="19" height="19" viewBox="0 0 20 20" fill="#fff" aria-hidden="true"><path d="M10 2.600 2.200 9.300h2.100V17h4.300v-4.600h2.800V17h4.300V9.300h2.100z" /></svg>{:else if sign}<canvas class="sg" use:blipIn={sign}></canvas>{/if}<span class="nm">{name}</span>{#if n}<em>{n}</em>{/if}</label>
{/snippet}

<div class="zs">
  <div class="head">
    <h1>Карта штата</h1>
    <!-- Фильтр — выпадающее меню с галочками (владелец, 01.01.2027: вместо панели сбоку) -->
    <div class="flt" bind:this={menu}>
      <button class="fb" aria-expanded={open} aria-haspopup="true" onclick={() => (open = !open)}>
        <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M10 3 2.500 7 10 11l7.500-4ZM2.500 10.500 10 14.500l7.500-4M2.500 14 10 18l7.500-4" /></svg>
        Слои<em>{count}</em>
        <svg class="ch" class:up={open} width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" /></svg>
      </button>
      {#if open}
        <div class="dd" role="group" aria-label="Что показывать на карте">
          <div class="col">
            <p>Зоны</p>
            {#each KINDS as k (k.id)}{@render row(k.id, k.name, k.color)}{/each}
          </div>
          <div class="col">
            <p>Места<button onclick={() => { const v = !GROUPS.every((g) => on[g.id]); for (const g of GROUPS) on[g.id] = v; }}>{GROUPS.every((g) => on[g.id]) ? 'Скрыть все' : 'Показать все'}</button></p>
            {@render row('estate', 'Дома и квартиры', 'var(--accent)', houses.list.length)}
            {#each GROUPS as g (g.id)}{@render row(g.id, g.name, 'var(--accent)', spots[g.id].length, g.sign)}{/each}
          </div>
        </div>
      {/if}
    </div>
    <select class="srv" aria-label="Сервер" title="Владельцы бизнесов — на этом сервере" value={houses.server} onchange={(e) => houses.setServer(Number(e.currentTarget.value))}>{#each houses.servers as s (s.id)}<option value={s.id}>{s.name}</option>{/each}</select>
    <label class="find"><svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="m13.200 13.200 3.800 3.800" /></svg><input type="search" placeholder="Место, № дома, ник" aria-label="Найти место на карте" bind:value={q} />{#if total}<em>{total}</em>{/if}</label>
  </div>
  {#if on.estate}<EstateFilters />{/if}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div class="hm" bind:this={el} bind:clientWidth={w} bind:clientHeight={h} role="application" aria-label="Карта штата" tabindex="0" onkeydown={key} onpointerdowncapture={again}>
    <canvas class="base" bind:this={base}></canvas>
    <canvas class="top" bind:this={top} onpointerdown={(e) => { if (!e.button) { cancelAnimationFrame(anim); drag = { x: e.clientX, y: e.clientY, cx, cy }; top!.setPointerCapture(e.pointerId); } }} onpointermove={move} onpointerup={up} onpointercancel={() => (drag = null)} onpointerleave={() => { hot = null; hit = null; hitB = null; tip = null; }}></canvas>
    {#each pulse as b, i (`${b.x}:${b.y}`)}<span class="pls" style="transform:translate({(b.x - cx) * scale + w / 2}px, {(b.y - cy) * scale + h / 2}px); --d:{(i % 4) * -0.35}s; {wave(b)}" aria-hidden="true"><i></i><i></i></span>{/each}
    {#if tip?.block}
      {@const b = tip.block}{@const x = b.pins[0]!.h}
      <div class="tip" class:below={tip.y < 110} style:left="{tip.x}px" style:top="{tip.y}px">{#if b.pins.length > 1}<b>Квартиры в здании: {b.pins.length}</b><span>Нажмите, чтобы открыть список</span>{:else}<b><i class="rd" style:--c={HC[statusOf(x)]}></i>{x.floor ? 'Квартира' : 'Дом'} #{x.id}</b><span>{owner(x)}</span><span>{money(x.state)}</span><span class="ab">Двойной щелчок — в каталог</span>{/if}</div>
    {:else if tip?.place}
      {@const p = tip.place}
      <div class="tip" class:below={tip.y < 110} style:left="{tip.x}px" style:top="{tip.y}px" >
        <b><canvas class="sg" use:blipIn={p.type}></canvas>{p.type}</b>{#if p.name}<span>{p.name}</span>{/if}
        {#if tip.kind || GREEN.has(p.type)}{@const k = of(GREEN.has(p.type) ? 'green' : tip.kind!)}<span class="in" style:--c={k.color}><i></i>{k.name}: {k.brief.toLowerCase()}</span>{/if}
      </div>
    {:else if tip?.kind}{@const k = of(tip.kind)}<div class="tip" class:below={tip.y < 150} style:left="{tip.x}px" style:top="{tip.y}px" style:--c={k.color}><b><i></i>{k.name}</b>{#each k.rules as t (t)}<span>{t}</span>{/each}{#if tip.spot}<span class="ab">АЗС — граница примерная</span>{/if}</div>{/if}
    {#snippet glyph(d: string)}<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path {d} /></svg>{/snippet}
    {#if home1}
      {@const x = home1}{@const st = statusOf(x)}{@const hp = world(x)}{@const z = zoneAt(hp.x, hp.y, true)}{@const k = z ? of(z.kind) : undefined}{@const art = HOME_ART.flatMap((id) => wiki.article(id) ?? [])}{@const n = x.free || !x.owner ? 0 : wealth(x.owner)}
      <aside class="card" style:width="{CARD}px" style:--c={k?.color} aria-label="О доме">
        <header style:height="{Math.max(130, Math.min(196, h - 390))}px"><img src={x.image} alt="" /><div class="ttl"><div><h2>{x.floor ? 'Квартира' : 'Дом'} #{x.id}</h2><p class="hst" style:--c={HC[st]}><i></i>{statusName(x)}<span class="str" role="img" aria-label="Класс {x.cls} из 4">{#each Array(x.cls) as _, i (i)}<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M12 2.8l2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.8 6.3 20l1.4-6.3L2.9 9.4l6.4-.7z" /></svg>{/each}</span></p></div></div><button class="x" aria-label="Закрыть" onclick={() => (home1 = null)}>{@render glyph('m3.500 3.500 9 9m0-9-9 9')}</button></header>
        <div class="tabs" role="tablist">{#each [['place', x.floor ? 'Квартира' : 'Дом'], ...(k ? [['zone', 'Зона']] : []), ['guides', 'Гайды']] as [id, t] (id)}<button role="tab" aria-selected={tab === id} class:on={tab === id} onclick={() => (tab = id as Tab)}>{t}</button>{/each}</div>
        <div class="bd" role="tabpanel">
          {#if tab === 'zone' && k}<h3><i></i>{k.name}</h3><ul>{#each k.rules as t (t)}<li>{t}</li>{/each}</ul>
          {:else if tab === 'guides'}<nav aria-label="Статьи">{#each art as a (a.id)}<button onclick={() => go(a.id)}><span><b>{a.title}</b>{#if a.lead}<em>{nb(a.lead)}</em>{/if}</span>{@render glyph('m6 3.500 4.500 4.500L6 12.500')}</button>{/each}</nav>
          {:else}
            <dl class="two"><div><dt>Владелец</dt><dd>{owner(x)}</dd></div><div><dt>Гос. цена</dt><dd>{money(x.state)}</dd></div></dl>
            <dl class="rows">{#each homeRows(x) as v (v.k)}<div>{@render glyph(/этаж/i.test(v.k) ? 'M3 13.500h10M5 13.500V2.500h6v11M7.500 5.500h1M7.500 8.500h1' : /участок/i.test(v.k) ? 'M8 13.500V8M8 8c0-3 1.500-5 4.500-5.500C12.500 6 11 8 8 8zM8 10C5.500 10 4 8.500 3.500 6 6 6 8 7.500 8 10z' : /оплач/i.test(v.k) ? 'M2.500 4h11v9.500h-11zM2.500 7h11M5.500 2.500V5M10.500 2.500V5' : sign(v.k))}<dt>{v.k}</dt><dd>{v.v}</dd></div>{/each}</dl>
            <nav><button class="cat" title="То же — двойной щелчок по дому" onclick={() => go(`houses/${x.id}`)}><span><b>Открыть в каталоге</b></span>{@render glyph('m6 3.500 4.500 4.500L6 12.500')}</button></nav>
            {#if k || n > 1}<footer>{#if k}<button class="chip" onclick={() => (tab = 'zone')}>{@render glyph('M8 1.800 13.300 3.800v3.900c0 3.200-2.200 5.300-5.300 6.500-3.100-1.200-5.300-3.300-5.300-6.500V3.800z')}{k.name}</button>{/if}{#if n > 1}<button class="all" onclick={() => (q = x.owner)}>Всё у игрока: {n}{@render glyph('m6 3.500 4.500 4.500L6 12.500')}</button>{/if}</footer>{/if}
          {/if}
        </div>
      </aside>
    {:else if block}
      <aside class="card" style:width="{CARD}px" aria-label="Квартиры в здании">
        <header class="bare" style:height="64px"><div class="ttl"><div><h2>Квартиры</h2><p>В здании: {block.pins.length}</p></div></div><button class="x" aria-label="Закрыть" onclick={() => (block = null)}>{@render glyph('m3.500 3.500 9 9m0-9-9 9')}</button></header>
        <div class="bd fl">{#each [...block.pins].sort((a, b) => a.h.id - b.h.id) as v (v.h.id)}<button onclick={(e) => { note(v.h, e); chooseHome(v.h); }}><i style:background={HC[statusOf(v.h)]}></i><b>#{v.h.id}</b><span>{owner(v.h)}</span><em>{money(v.h.state)}</em></button>{/each}</div>
      </aside>
    {:else if pick}
      {@const p = pick}{@const k = zone ? of(zone) : undefined}{@const name = p.name && p.name !== 'ATM' ? p.name : p.type}
      <aside class="card" style:width="{CARD}px" style:--c={k?.color} aria-label="О месте">
        <header class:bare={!photo || noPic} style:height="{!photo || noPic ? 74 : Math.max(130, Math.min(196, h - 390))}px">
          {#key p}{#if photo && !noPic}<img src={photo} alt="" onerror={() => (noPic = true)} />{/if}{/key}
          <div class="ttl"><canvas class="sg" use:blipIn={p.type}></canvas><div><h2>{name}</h2>{#if p.id}<p>{p.name === 'ATM' ? 'Бизнес' : p.type} №{p.id}{p.fam ? ', семейный' : ''}</p>{:else if name !== p.type}<p>{p.type}</p>{/if}</div></div>
          <button class="x" aria-label="Закрыть" onclick={() => (pick = null)}>{@render glyph('m3.500 3.500 9 9m0-9-9 9')}</button>
        </header>
        {#if tabs.length > 1}<div class="tabs" role="tablist">{#each tabs as [id, t] (id)}<button role="tab" aria-selected={tab === id} class:on={tab === id} onclick={() => (tab = id)}>{t}</button>{/each}</div>{/if}
        <div class="bd" class:tall={tabs.length > 1} role="tabpanel">
          {#if tab === 'zone' && k}
            <h3><i></i>{k.name}</h3>
            <ul>{#each k.rules as t (t)}<li>{t}</li>{/each}{#if p.type === 'Банкомат'}<li>Пока банкомат грабят, зона не действует</li>{/if}</ul>
            {#if p.type === 'АЗС'}<small>Граница на карте примерная</small>{/if}
          {:else if tab === 'guides'}
            {#if more.notes.length}<ul>{#each more.notes as t (t)}<li>{nb(t)}</li>{/each}</ul>{/if}
            <nav aria-label="Статьи">{#each guides as a (a.id)}<button onclick={() => go(a.id)}><span><b>{a.title.replace(/^Мероприятие «(.+)»$/, '$1')}</b>{#if a.lead}<em>{nb(a.lead)}</em>{/if}</span>{@render glyph('m6 3.500 4.500 4.500L6 12.500')}</button>{/each}</nav>
          {:else}
            {#if p.id}
              <dl class="two">
                <div><dt>Владелец</dt><dd>{#if own}{#if own.free}<b class="free">Свободен</b>{:else}{own.owner || 'Неизвестен'}{/if}{:else if houses.status === 'loading'}Загружаем…{:else}Нет данных{/if}</dd></div>
                {#if p.price}<div><dt>Гос. цена</dt><dd>{money(p.price)}</dd></div>{/if}
              </dl>
            {:else if arts[0]?.lead}<p>{nb(arts[0].lead)}</p>
            {:else if !rows.length}<p>Подробностей об этом месте на вики пока нет</p>{/if}
            {#if rows.length}<dl class="rows">{#each rows as f (f.k)}<div>{@render glyph(sign(f.k))}<dt>{f.k}</dt><dd>{nb(f.v)}</dd></div>{/each}</dl>{/if}
            {#if k || (own && when(houses.bizUpdated))}<footer>{#if k}<button class="chip" onclick={() => (tab = 'zone')}>{@render glyph('M8 1.800 13.300 3.800v3.900c0 3.200-2.200 5.300-5.300 6.500-3.100-1.200-5.300-3.300-5.300-6.500V3.800z')}{k.name}</button>{/if}{#if own && !own.free && wealth(own.owner) > 1}<button class="all" onclick={() => (q = own!.owner)}>Всё у игрока: {wealth(own.owner)}{@render glyph('m6 3.500 4.500 4.500L6 12.500')}</button>{/if}</footer>{/if}
          {/if}
        </div>
      </aside>
    {/if}
    {#if found && !total}<div class="no">Ничего не нашлось. Попробуйте «банкомат», «АЗС» или «СТО»</div>{/if}
    <div class="ctl">
      <button aria-label="Приблизить" title="Приблизить" onclick={() => zoomAt(w / 2, h / 2, 1.7)}>+</button>
      <button aria-label="Отдалить" title="Отдалить" onclick={() => zoomAt(w / 2, h / 2, 1 / 1.7)}>−</button>
      <button aria-label="Весь остров" title="Весь остров" onclick={home}><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" /></svg></button>
    </div>
  </div>
</div>

<style>
  .zs { flex: 1; min-height: 0; height: 100%; display: flex; flex-direction: column; gap: 12px; padding: 0 16px 16px; box-sizing: border-box; }
  .head { display: flex; align-items: center; gap: 14px; padding: 0 4px; } h1 { margin: 0; font-size: 26px; font-weight: 700; line-height: 1.1; white-space: nowrap; }
  .flt { position: relative; flex: none; }
  .fb { height: 38px; display: flex; align-items: center; gap: 10px; padding: 0 14px; border-radius: 99px; border: 1px solid var(--border); background: var(--w-card); color: rgba(255, 255, 255, 0.85); font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; }
  .fb:hover, .fb[aria-expanded='true'] { color: #fff; border-color: rgba(255, 255, 255, 0.24); } .fb:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .fb em, .find em, .dd em { font-style: normal; font-weight: 600; color: var(--w-mf); } .fb em { color: var(--accent); }
  .ch { transition: transform 0.12s; } .ch.up { transform: rotate(180deg); }
  .dd { position: absolute; z-index: 5; left: 0; top: 44px; display: flex; gap: 4px; padding: 10px 8px 8px; border-radius: 18px; background: rgba(22, 22, 24, 0.98); border: 1px solid rgba(255, 255, 255, 0.12); box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5); }
  .col { width: 256px; } .col:first-child { width: 190px; } .col p { display: flex; justify-content: space-between; margin: 2px 10px 6px; font-size: 12px; color: var(--w-mf); } .col p button { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
  .dd label { display: flex; align-items: center; gap: 11px; height: 36px; padding: 0 10px; border-radius: 10px; cursor: pointer; font-size: 13.5px; font-weight: 500; white-space: nowrap; } .dd label:hover { background: rgba(255, 255, 255, 0.06); } .dd label em { margin-left: auto; font-size: 12px; font-weight: 500; }
  .dd input { position: absolute; opacity: 0; width: 0; height: 0; }
  .bx { width: 20px; height: 20px; flex: none; display: grid; place-items: center; box-sizing: border-box; border-radius: 6px; border: 2px solid rgba(255, 255, 255, 0.28); } .bx svg { opacity: 0; }
  input:checked + .bx { background: var(--c); border-color: var(--c); } input:checked + .bx svg { opacity: 1; } input:focus-visible + .bx { outline: 2px solid #fff; outline-offset: 2px; }
  .find { flex: 0 1 270px; min-width: 150px; height: 38px; display: flex; align-items: center; gap: 9px; padding: 0 14px; box-sizing: border-box; border-radius: 99px; background: var(--w-card); border: 1px solid var(--border); color: var(--w-mf); font-size: 13px; } .find:focus-within { border-color: var(--accent); }
  .find input { flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; outline: 0; background: none; color: #fff; font: inherit; font-size: 13.5px; } .find em { color: var(--accent); }
  .no { position: absolute; left: 50%; top: 18px; transform: translateX(-50%); padding: 10px 16px; border-radius: 12px; background: rgba(22, 22, 24, 0.97); border: 1px solid rgba(255, 255, 255, 0.12); font-size: 13px; white-space: nowrap; }
  .hm { position: relative; flex: 1; min-width: 0; border-radius: 18px; overflow: hidden; background: #1f1f1f; outline: 0; } .hm:focus-visible { box-shadow: 0 0 0 2px var(--accent); }
  .sg { width: 25px; height: 25px; flex: none; margin: -4px -3px; }
  .base, .top { position: absolute; inset: 0; width: 100%; height: 100%; } .base { filter: brightness(1.02) contrast(1.22); } .top { cursor: grab; touch-action: none; } .top:active { cursor: grabbing; }
  .tip { position: absolute; z-index: 2; pointer-events: none; transform: translate(-50%, calc(-100% - 16px)); display: grid; gap: 3px; padding: 10px 14px 11px; border-radius: 13px; background: rgba(22, 22, 24, 0.97); border: 1px solid rgba(255, 255, 255, 0.12); width: max-content; max-width: 280px; } .tip.below { transform: translate(-50%, 20px); }
  .tip i { width: 12px; height: 12px; border-radius: 4px; background: var(--c); flex: none; }
  .tip .in { display: flex; align-items: center; gap: 8px; margin-top: 3px; } .tip .in i { width: 9px; height: 9px; border-radius: 3px; }
  .tip b { display: flex; align-items: center; gap: 8px; font-size: 14px; } .tip span { font-size: 12.5px; line-height: 1.4; color: rgba(255, 255, 255, 0.72); }
  .tip .ab { color: rgba(255, 255, 255, 0.5); }
  .hs { flex: none; margin: 0 2px 0 1px; }
  /* Сплошные волны из-под точки; вырез в середине, чтобы сама точка всегда была видна */
  .pls { position: absolute; left: calc(var(--m) * -1); top: calc(var(--m) * -1); width: calc(var(--m) * 2); height: calc(var(--m) * 2); pointer-events: none; -webkit-mask: radial-gradient(circle, transparent calc(var(--r) - 0.5px), #000 var(--r)); mask: radial-gradient(circle, transparent calc(var(--r) - 0.5px), #000 var(--r)); }
  .pls i { position: absolute; inset: 0; border-radius: 50%; background: var(--c); opacity: 0; transform: scale(var(--s)); animation: wave 2s infinite; animation-delay: var(--d); } .pls i:nth-child(2) { animation-delay: calc(var(--d) - 1s); }
  @keyframes wave { 0% { opacity: 0.95; transform: scale(var(--s)); animation-timing-function: cubic-bezier(0.25, 0.46, 0.45, 0.94); } 72%, 100% { opacity: 0; transform: scale(1); } }
  @media (prefers-reduced-motion: reduce) { .pls i { animation: none; opacity: 0.45; transform: scale(0.8); } .pls i + i { display: none; } }
  .hst { display: flex; align-items: center; gap: 7px; margin-top: 3px; color: var(--c) !important; font-weight: 600; } .hst i { width: 8px; height: 8px; border-radius: 50%; background: currentColor; } .str { display: inline-flex; margin-left: 6px; } .str path { fill: var(--accent); } .rd { border-radius: 50% !important; }
  .card .all { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; padding: 0; background: none; color: var(--accent); font-size: 12.5px; font-weight: 600; } .all:hover { text-decoration: underline; } .all svg { width: 13px; }
  .fl { gap: 0 !important; padding: 8px !important; } .fl button { display: flex; align-items: center; gap: 9px; min-height: 36px; padding: 0 10px; border-radius: 10px; background: none; text-align: left; flex: none; } .fl button:hover { background: rgba(255, 255, 255, 0.08); } .fl i { width: 8px; height: 8px; border-radius: 50%; } .fl span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: rgba(255, 255, 255, 0.7); } .fl em { font-style: normal; font-weight: 600; }
  .srv { margin-left: auto; height: 38px; padding: 0 30px 0 14px; border-radius: 99px; border: 1px solid var(--border); background: var(--w-card) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' fill='none' stroke='%2388878e' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m2 3.5 3 3 3-3'/%3E%3C/svg%3E") no-repeat right 12px center; color: rgba(255, 255, 255, 0.85); font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; appearance: none; } .srv option { background: #1c1c1f; } .srv:focus-visible { border-color: var(--accent); outline: 0; }
  .card { position: absolute; z-index: 3; left: 14px; top: 14px; max-height: calc(100% - 28px); box-sizing: border-box; display: flex; flex-direction: column; overflow: hidden; border-radius: 22px; background: #161617; box-shadow: 0 20px 50px rgba(0, 0, 0, 0.6); font-size: 13px; line-height: 1.45; font-variant-numeric: tabular-nums; }
  .card p, .card ul, .card dl, .card dd, .card h2, .card h3 { margin: 0; padding: 0; } .card p { color: rgba(255, 255, 255, 0.8); } .card button { font: inherit; color: #fff; border: 0; cursor: pointer; } .card button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; } .card svg { flex: none; }
  header { position: relative; flex: none; } header img { width: 100%; height: 100%; object-fit: cover; } header:not(.bare)::after { content: ''; position: absolute; inset: 0; background: linear-gradient(transparent 30%, #161617); }
  .ttl { position: absolute; z-index: 1; left: 18px; right: 18px; bottom: 8px; display: flex; align-items: center; gap: 14px; } .bare .ttl { right: 52px; } .ttl .sg { width: 44px; height: 44px; margin: -6px; } .ttl h2 { font-size: 22px; font-weight: 700; line-height: 1.15; overflow-wrap: anywhere; } .ttl p { font-size: 12.5px; }
  .x { position: absolute; z-index: 1; right: 12px; top: 12px; width: 30px; height: 30px; padding: 0; display: grid; place-items: center; border-radius: 50%; background: rgba(12, 12, 13, 0.72); } .x:hover { background: #2c2c30; }
  .tabs { flex: none; display: flex; gap: 4px; margin: 10px 14px 0; padding: 4px; border-radius: 13px; background: rgba(255, 255, 255, 0.07); } .tabs button { flex: 1; height: 32px; border-radius: 10px; background: none; font-weight: 500; color: rgba(255, 255, 255, 0.75); } .tabs button:hover { color: #fff; } .tabs button.on { background: var(--accent); color: var(--on-accent); font-weight: 600; }
  .bd { flex: 1 1 auto; min-height: 0; overflow-y: auto; box-sizing: border-box; display: flex; flex-direction: column; gap: 14px; padding: 16px 18px 18px; scrollbar-width: thin; scrollbar-color: rgba(255, 255, 255, 0.2) transparent; } .bd.tall { min-height: min(226px, 45%); }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; } dt { color: rgba(255, 255, 255, 0.62); font-size: 12px; } .two dd { margin-top: 3px; font-size: 16px; font-weight: 700; line-height: 1.25; overflow-wrap: anywhere; } .free { color: #0fe36b; }
  .rows div { display: flex; align-items: center; gap: 11px; min-height: 34px; padding: 5px 0; box-sizing: border-box; border-top: 1px solid rgba(255, 255, 255, 0.09); } .rows svg { color: var(--accent); } .rows dt { flex: none; max-width: 75%; font-size: 13px; color: #fff; } .rows dd { margin-left: auto; text-align: right; font-weight: 600; }
  footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: auto; } .card small { font-size: 11.5px; color: rgba(255, 255, 255, 0.55); } .card .chip { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 11px 0 8px; border-radius: 99px; background: var(--c); color: #0b0b0c; font-size: 12.5px; font-weight: 600; } .chip:hover { filter: brightness(1.12); }
  .card h3 { display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 700; } .card h3 i { width: 13px; height: 13px; border-radius: 4px; background: var(--c); }
  .card ul { display: grid; gap: 9px; list-style: none; color: rgba(255, 255, 255, 0.85); } .card li { position: relative; padding-left: 16px; } .card li::before { content: ''; position: absolute; left: 1px; top: 7px; width: 5px; height: 5px; border-radius: 50%; background: var(--accent); }
  .card nav { display: grid; gap: 7px; } .card nav button { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px 11px 14px; border-radius: 13px; background: rgba(255, 255, 255, 0.07); text-align: left; } .card nav button:hover { background: rgba(255, 255, 255, 0.12); } .card nav span { min-width: 0; } .card nav b { display: block; font-weight: 600; } .card nav em { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; margin-top: 2px; font-style: normal; font-size: 12px; line-height: 1.4; color: rgba(255, 255, 255, 0.65); }
  .ctl { position: absolute; right: 14px; bottom: 14px; display: flex; flex-direction: column; border-radius: 12px; overflow: hidden; background: rgba(18, 18, 19, 0.95); border: 1px solid rgba(255, 255, 255, 0.1); }
  .ctl button { width: 38px; height: 38px; display: grid; place-items: center; border: 0; background: none; color: #fff; font: inherit; font-size: 20px; cursor: pointer; } .ctl button:hover { background: rgba(255, 255, 255, 0.08); }
</style>
