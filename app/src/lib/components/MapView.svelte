<script lang="ts">
  // Карта штата: слоями зоны (зелёные, людные места, гетто, субмарина) и места (госструктуры, банки, АЗС, магазины…).
  // Места сняты с открытой карты вики 01.01.2027: стоят одинаково на всех серверах, поэтому встроены в программу.
  // Цвета гетто (красный) и людных мест (синий) — наоборот, чем на карте форума: решение владельца 01.01.2027.
  // Границы сняты с официальных карт форума: «Карта зеленых зон» (правила зелёных зон) и «Карта игровых зон»
  // (правила похищений и ограблений), совмещены с чёрной картой по береговой линии.
  import { untrack } from 'svelte';
  import { LAND, OVERVIEW, WORLD, tileUrl, tilesFor } from '../housemap';
  import island from '../../assets/island.webp';
  import data from '../zones.json';
  import spots from '../places.json';
  import { markSeen } from '../newmark.svelte';
  markSeen('zones');

  type Kind = 'green' | 'red' | 'ghetto' | 'sub';
  const KINDS: { id: Kind; name: string; color: string; brief: string; rules: string[] }[] = [
    { id: 'green', name: 'Зелёная зона', color: '#0fe36b', brief: 'Криминал запрещён', rules: ['Нельзя стрелять, грабить и похищать', 'Нельзя провоцировать и выталкивать людей из зоны'] },
    { id: 'red', name: 'Людное место', color: '#338ced', brief: 'Нельзя грабить и похищать', rules: ['Грабить и похищать людей нельзя', 'Исключение — ограбление банкомата, магазина или дома'] },
    { id: 'ghetto', name: 'Гетто', color: '#ff2b3d', brief: 'Опасный район', rules: ['Банды и криминальные семьи могут убить без разговора', 'С 22:00 до 07:00 МСК — «Война в гетто»: стреляют без причины'] },
    { id: 'sub', name: 'Субмарина', color: '#ffc300', brief: 'Место мероприятия', rules: ['Во время мероприятия стрелять можно только внутри зоны'] },
  ];
  /** Снизу вверх: маленькие зелёные зоны лежат внутри людных мест */
  const ORDER: Kind[] = ['red', 'ghetto', 'sub', 'green'];
  const zones = ORDER.flatMap((kind) => (data as Record<Kind, number[][][]>)[kind].map((pts) => {
    const path = new Path2D(); pts.forEach(([x, y], i) => (i ? path.lineTo(x!, y!) : path.moveTo(x!, y!))); path.closePath();
    return { kind, path };
  }));
  const of = (k: Kind) => KINDS.find((x) => x.id === k)!;

  // ── Места ──
  type Group = keyof typeof spots;
  /** Значки свои, 20×20, линиями */
  const GROUPS: { id: Group; name: string; color: string; ink: string; icon: string }[] = [
    { id: 'gov', name: 'Госструктуры', color: '#7cc4ff', ink: '#0c1a26', icon: 'M10 3 4 5.2v4.3c0 3.6 2.5 6.1 6 7.5 3.5-1.4 6-3.9 6-7.5V5.2Z' },
    { id: 'gang', name: 'Банды', color: '#b26bff', ink: '#170726', icon: 'M4 7.5c4-2 8-2 12 0-.2 5-2.6 8.5-6 8.5S4.2 12.500 4 7.5ZM7 10.200h1.600M11.400 10.200H13' },
    { id: 'money', name: 'Банки и банкоматы', color: '#2fd6b0', ink: '#04211a', icon: 'M10 3.500v13M13.200 6.600c-.6-1-1.800-1.500-3.200-1.500-1.900 0-3.200.9-3.200 2.300 0 3.300 6.600 1.700 6.600 5 0 1.500-1.400 2.500-3.400 2.500-1.600 0-2.900-.6-3.500-1.700' },
    { id: 'fuel', name: 'АЗС', color: '#ff9f2e', ink: '#2a1500', icon: 'M5 16.500V5a1.500 1.500 0 0 1 1.500-1.500h4A1.500 1.500 0 0 1 12 5v11.500M4 16.500h9M5 9h7M12 11h1.500v2.800a1.200 1.200 0 0 0 2.400 0V7.800L14 6' },
    { id: 'shop', name: 'Магазины', color: '#f2f1ee', ink: '#161617', icon: 'M5 7h10l.8 9.500H4.200ZM7.500 9V6a2.500 2.500 0 0 1 5 0v3' },
    { id: 'auto', name: 'Авто и тюнинг', color: '#8b9dff', ink: '#0b0f2b', icon: 'M4 14v-3l1.800-4.500h8.400L16 11v3ZM4 11h12M6.500 14v1.800M13.500 14v1.800' },
    { id: 'rent', name: 'Каршеринг и такси', color: '#ffe14d', ink: '#272000', icon: 'M8 12a3.300 3.300 0 1 1 0-6.600A3.300 3.300 0 0 1 8 12ZM10.400 11l5.100 5.100M13 13.600l1.800-1.800' },
    { id: 'work', name: 'Работа', color: '#d79a5b', ink: '#251302', icon: 'M4 7.500h12v8.500H4ZM7.500 7.500V5.500A1.500 1.500 0 0 1 9 4h2a1.500 1.500 0 0 1 1.500 1.500v2M4 11.500h12' },
    { id: 'fun', name: 'Досуг и прочее', color: '#ff7ab0', ink: '#2b0716', icon: 'm10 3.800 1.900 4 4.300.5-3.200 3 .9 4.300L10 13.500l-3.900 2.100.9-4.300-3.200-3 4.300-.5Z' },
  ];
  interface Place { x: number; y: number; type: string; name?: string; g: (typeof GROUPS)[number] }
  const icons = new Map(GROUPS.map((g) => [g.id, new Path2D(g.icon)]));
  const places: Place[] = GROUPS.flatMap((g) => (spots[g.id] as [number, number, string, string?][]).map(([x, y, type, name]) => ({ x, y, type, name, g })));
  const SAVE = 'nova.mapLayers';
  type Layer = Kind | Group;
  const DEF: Record<Layer, boolean> = { green: true, red: true, ghetto: true, sub: true, gov: true, gang: true, money: false, fuel: false, shop: false, auto: false, rent: false, work: false, fun: false };
  /** Выбор слоёв запоминается */
  let on = $state<Record<Layer, boolean>>((() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(SAVE) ?? '{}') }; } catch { return { ...DEF }; } })());
  $effect(() => { const v = JSON.stringify(on); try { localStorage.setItem(SAVE, v); } catch { /* не запомнится — не страшно */ } });

  // ── Поиск: ищет и в выключенных слоях ──
  let q = $state('');
  const norm = (t: string) => t.toLowerCase().replaceAll('ё', 'е');
  /** Как говорят игроки → как подписано */
  const SLANG: Record<string, string> = { заправка: 'азс', заправки: 'азс', аммунация: 'оружейный', амуниция: 'оружейный', больничка: 'больница', емс: 'больница', ems: 'больница', мэрия: 'правительство', тюрьма: 'исправительная', полиция: 'lspd', шериф: 'sahp', барбер: 'барбершоп', парикмахерская: 'барбершоп', сервис: 'сто', балласы: 'ballas', баллас: 'ballas', вагос: 'vagos', фамилис: 'families', фэмилис: 'families', грув: 'families', марабунта: 'marabunta', бладс: 'bloods', блад: 'bloods' };
  const found = $derived.by(() => {
    let t = norm(q.trim());
    if (t.length < 2) return null;
    t = SLANG[t] ?? t;
    // «банкоматы» → «банкомат»: множественное число без окончания
    const s = t.length > 4 ? t.replace(/[ыиа]$/, '') : t;
    return new Set(places.filter((p) => (t.length < 4 ? norm(p.type).split(/[^a-zа-я0-9]+/).some((v) => v.startsWith(t)) : norm(p.type).includes(s)) || (t.length > 3 && norm(p.name ?? '').includes(t)) || norm(p.g.name).startsWith(t)));
  });
  const visible = $derived(found ? places.filter((p) => found.has(p)) : places.filter((p) => on[p.g.id]));
  /** Показать все найденные разом */
  $effect(() => { const f = found; if (f?.size) untrack(() => near([...f])); });
  function near(p: Place[]) {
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
  const count = $derived(Object.values(on).filter(Boolean).length);
  let open = $state(false);
  let menu: HTMLElement | undefined = $state();
  /** Меню закрывается щелчком мимо и клавишей Esc */
  function away(e: PointerEvent) { if (open && !menu?.contains(e.target as Node)) open = false; }
  function esc(e: KeyboardEvent) { if (open && e.key === 'Escape') { open = false; e.stopPropagation(); e.preventDefault(); } }
  let el: HTMLElement | undefined = $state();
  let base: HTMLCanvasElement | undefined = $state();
  let top: HTMLCanvasElement | undefined = $state();
  let w = $state(0), h = $state(0);
  let cx = $state(LAND.x + LAND.w / 2), cy = $state(LAND.y + LAND.h / 2), scale = $state(0);
  const fit = $derived(w && h ? Math.min(w / LAND.w, h / LAND.h) * 0.98 : 0);
  /** Значок: издалека точка, вблизи — кружок со значком. Найденное поиском и редкие слои крупнее сразу */
  const big = $derived(scale > fit * 2.2 || visible.length <= 45);
  const size = $derived(big ? Math.min(12.5, 8.5 + Math.max(0, Math.log2(scale / (fit || 1))) * 1.6) : 3.6);
  let hot = $state.raw<(typeof zones)[number] | null>(null);
  let hit = $state.raw<Place | null>(null);
  let tip = $state<{ x: number; y: number; kind: Kind | null; place?: Place } | null>(null);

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
  $effect(() => { void hot; void hit; void visible; void JSON.stringify(on); ask(); });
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
      // Зелёная зона внутри людного места остаётся чисто зелёной
      if (z.kind === 'green') { t.globalCompositeOperation = 'destination-out'; t.fillStyle = '#000'; t.fill(z.path); t.globalCompositeOperation = 'source-over'; }
      t.globalAlpha = (z.kind === 'green' ? 0.42 : 0.26 * soft) + (lit ? 0.12 * soft : 0); t.fillStyle = c; t.fill(z.path);
      t.globalAlpha = lit ? 1 : 0.85; t.strokeStyle = c; t.lineWidth = (lit ? 2.4 : 1.4) / scale; t.stroke(z.path);
    }
    t.globalAlpha = 1;
    t.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Ищут место — зоны тише, чтобы найденное бросалось в глаза
    if (found) { t.globalCompositeOperation = 'destination-in'; t.fillStyle = 'rgba(0,0,0,0.45)'; t.fillRect(0, 0, w, h); t.globalCompositeOperation = 'source-over'; }
    const put = (p: Place, r: number) => {
      const x = sx(p.x), y = sy(p.y);
      if (x < -20 || y < -20 || x > w + 20 || y > h + 20) return;
      t.beginPath(); t.arc(x, y, r + (big ? 1.8 : 1.1), 0, 7); t.fillStyle = 'rgba(12,12,13,0.78)'; t.fill();
      t.beginPath(); t.arc(x, y, r, 0, 7); t.fillStyle = p.g.color; t.fill();
      if (!big) return;
      const k = (r * 1.34) / 20;
      t.save(); t.translate(x - 10 * k, y - 10 * k); t.scale(k, k); t.strokeStyle = p.g.ink; t.lineWidth = 1.9; t.lineCap = 'round'; t.stroke(icons.get(p.g.id)!); t.restore();
    };
    for (const p of visible) if (p !== hit) put(p, size);
    if (hit) put(hit, size * 1.25 + 0.5);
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
  function move(e: PointerEvent) {
    if (drag) { cx = drag.cx - (e.clientX - drag.x) / scale; cy = drag.cy - (e.clientY - drag.y) / scale; tip = null; keep(); return; }
    const b = el!.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top, x = (px - w / 2) / scale + cx, y = (py - h / 2) / scale + cy;
    hot = [...zones].reverse().find((z) => on[z.kind] && probe.isPointInPath(z.path, x, y)) ?? null;
    // Место под курсором важнее зоны; в подсказке видно и то и другое
    let d = Math.max(9, size + 4) / scale; hit = null;
    for (const p of visible) { const c = Math.hypot(p.x - x, p.y - y); if (c < d) { d = c; hit = p; } }
    tip = hot || hit ? { x: Math.max(150, Math.min(w - 150, hit ? (hit.x - cx) * scale + w / 2 : px)), y: hit ? (hit.y - cy) * scale + h / 2 : py, kind: hot?.kind ?? null, place: hit ?? undefined } : null;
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

{#snippet row(id: Layer, name: string, color: string, n?: number)}
  <label style:--c={color}><input type="checkbox" bind:checked={on[id]} /><span class="bx"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="#101011" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6.3 5 8.7 9.5 3.6" /></svg></span><span class="nm">{name}</span>{#if n}<em>{n}</em>{/if}</label>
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
            {#each GROUPS as g (g.id)}{@render row(g.id, g.name, g.color, spots[g.id].length)}{/each}
          </div>
        </div>
      {/if}
    </div>
    <label class="find"><svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="m13.200 13.200 3.800 3.800" /></svg><input type="search" placeholder="Найти: банкомат, АЗС, СТО…" aria-label="Найти место на карте" bind:value={q} />{#if found?.size}<em>{found.size}</em>{/if}</label>
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div class="hm" bind:this={el} bind:clientWidth={w} bind:clientHeight={h} role="application" aria-label="Карта зон" tabindex="0" onkeydown={key}>
    <canvas class="base" bind:this={base}></canvas>
    <canvas class="top" bind:this={top} onpointerdown={(e) => { if (!e.button) { cancelAnimationFrame(anim); drag = { x: e.clientX, y: e.clientY, cx, cy }; top!.setPointerCapture(e.pointerId); } }} onpointermove={move} onpointerup={() => (drag = null)} onpointercancel={() => (drag = null)} onpointerleave={() => { hot = null; hit = null; tip = null; }}></canvas>
    {#if tip?.place}
      {@const p = tip.place}
      <div class="tip" class:below={tip.y < 110} style:left="{tip.x}px" style:top="{tip.y}px" style:--c={p.g.color}>
        <b><i class="rnd"></i>{p.type}</b>{#if p.name}<span>{p.name}</span>{/if}
        {#if tip.kind}{@const k = of(tip.kind)}<span class="in" style:--c={k.color}><i></i>{k.name}: {k.brief.toLowerCase()}</span>{/if}
      </div>
    {:else if tip?.kind}{@const k = of(tip.kind)}<div class="tip" class:below={tip.y < 150} style:left="{tip.x}px" style:top="{tip.y}px" style:--c={k.color}><b><i></i>{k.name}</b>{#each k.rules as t (t)}<span>{t}</span>{/each}</div>{/if}
    {#if found && !found.size}<div class="no">Ничего не нашлось. Попробуйте «банкомат», «АЗС» или «СТО»</div>{/if}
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
  .col { width: 236px; } .col:first-child { width: 190px; } .col p { display: flex; justify-content: space-between; margin: 2px 10px 6px; font-size: 12px; color: var(--w-mf); } .col p button { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
  .dd label { display: flex; align-items: center; gap: 11px; height: 36px; padding: 0 10px; border-radius: 10px; cursor: pointer; font-size: 13.5px; font-weight: 500; white-space: nowrap; } .dd label:hover { background: rgba(255, 255, 255, 0.06); } .dd label em { margin-left: auto; font-size: 12px; font-weight: 500; }
  .dd input { position: absolute; opacity: 0; width: 0; height: 0; }
  .bx { width: 20px; height: 20px; flex: none; display: grid; place-items: center; box-sizing: border-box; border-radius: 6px; border: 2px solid rgba(255, 255, 255, 0.28); } .bx svg { opacity: 0; }
  input:checked + .bx { background: var(--c); border-color: var(--c); } input:checked + .bx svg { opacity: 1; } input:focus-visible + .bx { outline: 2px solid #fff; outline-offset: 2px; }
  .find { margin-left: auto; flex: 0 1 290px; min-width: 150px; height: 38px; display: flex; align-items: center; gap: 9px; padding: 0 14px; box-sizing: border-box; border-radius: 99px; background: var(--w-card); border: 1px solid var(--border); color: var(--w-mf); font-size: 13px; } .find:focus-within { border-color: var(--accent); }
  .find input { flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; outline: 0; background: none; color: #fff; font: inherit; font-size: 13.5px; } .find em { color: var(--accent); }
  .no { position: absolute; left: 50%; top: 18px; transform: translateX(-50%); padding: 10px 16px; border-radius: 12px; background: rgba(22, 22, 24, 0.97); border: 1px solid rgba(255, 255, 255, 0.12); font-size: 13px; white-space: nowrap; }
  .hm { position: relative; flex: 1; min-width: 0; border-radius: 18px; overflow: hidden; background: #1f1f1f; outline: 0; } .hm:focus-visible { box-shadow: 0 0 0 2px var(--accent); }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; } .base { filter: brightness(1.02) contrast(1.22); } .top { cursor: grab; touch-action: none; } .top:active { cursor: grabbing; }
  .tip { position: absolute; z-index: 2; pointer-events: none; transform: translate(-50%, calc(-100% - 16px)); display: grid; gap: 3px; padding: 10px 14px 11px; border-radius: 13px; background: rgba(22, 22, 24, 0.97); border: 1px solid rgba(255, 255, 255, 0.12); width: max-content; max-width: 280px; } .tip.below { transform: translate(-50%, 20px); }
  .tip i { width: 12px; height: 12px; border-radius: 4px; background: var(--c); flex: none; }
  .tip i.rnd { border-radius: 50%; } .tip .in { display: flex; align-items: center; gap: 8px; margin-top: 3px; } .tip .in i { width: 9px; height: 9px; border-radius: 3px; }
  .tip b { display: flex; align-items: center; gap: 8px; font-size: 14px; } .tip span { font-size: 12.5px; line-height: 1.4; color: rgba(255, 255, 255, 0.72); }
  .ctl { position: absolute; right: 14px; bottom: 14px; display: flex; flex-direction: column; border-radius: 12px; overflow: hidden; background: rgba(18, 18, 19, 0.95); border: 1px solid rgba(255, 255, 255, 0.1); }
  .ctl button { width: 38px; height: 38px; display: grid; place-items: center; border: 0; background: none; color: #fff; font: inherit; font-size: 20px; cursor: pointer; } .ctl button:hover { background: rgba(255, 255, 255, 0.08); }
</style>
