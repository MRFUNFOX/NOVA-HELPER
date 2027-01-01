<script lang="ts">
  /**
   * Слой закреплённых пунктов поверх игры (прозрачное окно во весь монитор).
   * Обычно мышь проходит сквозь него в игру. В режиме редактора окна можно таскать мышкой за любое место,
   * менять ширину за уголок (высота — всегда по тексту), фон, шрифт, залочить и открепить.
   */
  import { backend, type AskLayout, type HintInfo } from './lib/backend';
  import { keys } from './lib/hotkey';
  import { BUYER_W, CALC_W, PIN_BG_DEFAULT, PIN_FONT, PIN_W, pathSteps, type Pin } from './lib/pins';
  import CalcPin from './lib/components/CalcPin.svelte';
  import Stars from './lib/components/Stars.svelte';
  import { realTime } from './lib/lawmarks';
  import { docServer, serverById } from './lib/servers';
  import { catalog, itemImage, lost, missing } from './lib/catalog.svelte';
  void catalog.load();
  import { fmtPrice, minutesLeft, timeLabel } from './lib/prices';
  import Icon from './lib/components/Icon.svelte';

  /** Путь сокращается ровно настолько, чтобы влезть в строку; меняют ширину или шрифт окна — подбирается заново */
  function fitPath(el: HTMLElement, path: string) {
    let steps = pathSteps(path);
    const fit = () => { for (const s of steps) { el.textContent = s; if (el.scrollWidth <= el.clientWidth) break; } };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    void document.fonts.ready.then(fit);
    return { update: (v: string) => { steps = pathSteps(v); fit(); }, destroy: () => ro.disconnect() };
  }

  let pins = $state<Pin[]>([]);
  let editor = $state(false);
  let editorKey = $state('Alt+Shift+Z');
  let selected = $state<string | null>(null);
  /** Подсказка в углу экрана: в редакторе её копию можно передвинуть */
  let hint = $state<HintInfo | null>(null);
  let hintDrag = $state(false);
  let vw = $state(window.innerWidth);
  let vh = $state(window.innerHeight);
  const els: Record<string, HTMLElement> = $state({});
  /** Пока тянем окно, свежие списки от программы не перетирают положение */
  let dragging = false;

  const W = (p: Pin) => {
    // Окно продуктов узкое — по содержимому, пока игрок сам не поменял ширину
    if (p.kind === 'buyer' && p.w === undefined) return p.buyer?.group === 'products' ? 0 : BUYER_W;
    if (p.kind === 'calc' && p.w === undefined) return CALC_W;
    return Math.min(PIN_W.max, Math.max(p.kind === 'buyer' ? BUYER_MIN : PIN_W.min, p.w ?? PIN_W.default));
  };
  /** Окна скупщика можно сделать уже, чем пункты правил */
  const BUYER_MIN = 130;
  /** Для «следующие цены через N мин» в окнах скупщика */
  let now = $state(Date.now());
  $effect(() => { const t = setInterval(() => (now = Date.now()), 20e3); return () => clearInterval(t); });
  const left = (p: Pin) => (p.buyer ? minutesLeft(p.buyer.time, now) : 0);
  const BG = (p: Pin) => p.bg ?? PIN_BG_DEFAULT;
  const FONT = (p: Pin) => p.font ?? PIN_FONT.default;

  function layoutOf(p: Pin): Partial<Pin> {
    return { key: p.key, x: p.x, y: p.y, w: p.w, bg: p.bg, font: p.font, locked: p.locked };
  }
  function save(list: Pin[]) {
    const a = list.find((p) => p.key === ASK);
    if (a) {
      const l: AskLayout = { x: Math.round(a.x ?? 0), y: Math.round(a.y ?? 0), w: W(a), bg: BG(a), font: FONT(a), locked: !!a.locked };
      void backend.askLayoutSave(l).catch(() => {});
    }
    const rest = list.filter((p) => p.key !== ASK);
    if (rest.length) void backend.pinsLayout(rest.map(layoutOf)).catch(() => {});
  }

  // ── Окно ответа на вопрос голосом в игре: в редакторе его образец двигают и настраивают как обычное окно ──
  const ASK = '__ask';
  let askPin = $state<Pin | null>(null);
  async function loadAsk() {
    try {
      const i = await backend.askLayout();
      if (!i.on) { askPin = null; return; }
      const l = i.layout;
      askPin = { key: ASK, docId: '', nodeId: '', kind: 'answer', badge: '4.1', doc: 'Общие правила проекта', law: false, text: '', punish: [],
        x: l.x, y: l.y, w: l.w, bg: l.bg, font: l.font, locked: l.locked };
    } catch { askPin = null; }
  }
  /** Что рисуем: закреплённые окна, а в редакторе — ещё и образец окна ответа */
  // Образец — под настоящими окнами: закреплённый ответ встаёт на то же место, и его крестик должен оставаться доступным
  // Скрытые окна поверх игры не рисуем; в редакторе показываем полупрозрачными, чтобы и их можно было расставить
  const shown = $derived((editor && askPin ? [askPin, ...pins] : pins).filter((p) => editor || !p.hidden));

  /** Новые окна — слева под чатом игры, стопкой; не влезли — следующей колонкой */
  function place() {
    const fresh = pins.filter((p) => p.x === undefined || p.y === undefined);
    if (!fresh.length) return;
    const top = Math.round(Math.min(330, vh * 0.3));
    const gap = 12;
    let x = 40;
    let y = top;
    // Ниже уже стоящих окон в первой колонке
    for (const p of pins) {
      if (p.x !== undefined && p.y !== undefined && Math.abs(p.x - x) < 40) y = Math.max(y, p.y + (els[p.key]?.offsetHeight ?? 120) + gap);
    }
    for (const p of fresh) {
      const h = els[p.key]?.offsetHeight ?? 120;
      if (y + h > vh - 40) { x += PIN_W.default + 24; y = top; }
      p.x = x;
      p.y = y;
      y += h + gap;
    }
    save(fresh);
  }

  /** Место над окном под кнопки редактора (замок, крестик) */
  const CTRL = 36;

  /** Окно не должно уехать за экран (например, после смены разрешения). Если окно помещается —
   *  оставляем над ним место под кнопки, чтобы их было за что взять. */
  function clamp(p: Pin) {
    const h = els[p.key]?.offsetHeight ?? 100;
    const top = h + CTRL <= vh ? CTRL : 0;
    if (p.x !== undefined) p.x = Math.max(0, Math.min(vw - (W(p) || (els[p.key]?.offsetWidth ?? BUYER_W)), p.x));
    if (p.y !== undefined) p.y = Math.max(top, Math.min(vh - Math.min(h, vh), p.y));
  }
  /** Окно прижато к верху экрана (очень длинный пункт) — кнопки рисуем внутри окна */
  const ctrlInside = (p: Pin) => (p.y ?? 0) < CTRL;
  /** Уголок для ширины — внизу справа, а если окно выше экрана — у нижнего края экрана, чтобы до него дотянуться */
  function rzTop(p: Pin) {
    const h = els[p.key]?.offsetHeight ?? 100;
    return Math.min(h - 7, vh - (p.y ?? 0) - 24);
  }

  function apply(list: Pin[]) {
    if (dragging) return;
    pins = list;
    if (selected && !pins.some((p) => p.key === selected)) selected = null;
    requestAnimationFrame(() => { place(); pins.forEach(clamp); });
  }

  $effect(() => {
    const offs: (() => void)[] = [];
    backend.pinsGet().then((s) => { editorKey = s.editorKey; editor = s.editor; hint = s.hint ?? null; apply(s.pins); if (editor) { sessionStart(); void loadAsk(); } }).catch(() => {});
    backend.on('pins-changed', (p) => apply(p as Pin[])).then((u) => offs.push(u));
    backend.on('pins-editor', (open) => {
      const was = editor;
      editor = !!open;
      if (!editor) selected = null;
      if (editor) backend.pinsGet().then((s) => { if (!hintDrag) hint = s.hint ?? null; }).catch(() => {});
      if (editor && !was) { sessionStart(); void loadAsk(); }
      else if (!editor && was) sessionEnd();
    }).then((u) => offs.push(u));
    backend.on('settings-changed', (s) => { const k = (s as { editorHotkey?: string }).editorHotkey; if (k) editorKey = k; }).then((u) => offs.push(u));
    // Горячая клавиша «скрыть/показать все»: если хоть одно видно — прячем все, иначе показываем все
    backend.on('pins-toggle-hidden', () => {
      if (!pins.length) return;
      const anyVisible = pins.some((p) => !p.hidden);
      const next = pins.map((p) => ({ ...p, hidden: anyVisible }));
      pins = next;
      void backend.pinsSet(next).catch(() => {});
    }).then((u) => offs.push(u));
    const resize = () => { vw = window.innerWidth; vh = window.innerHeight; pins.forEach(clamp); };
    window.addEventListener('resize', resize);
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && editor) void backend.pinsEditor(false); };
    window.addEventListener('keydown', esc);
    return () => { offs.forEach((f) => f()); window.removeEventListener('resize', resize); window.removeEventListener('keydown', esc); };
  });

  // ── Перетаскивание: зажать мышкой в любом месте окна ──
  let moving = $state<string | null>(null);
  function drag(e: PointerEvent, p: Pin) {
    if (!editor) return;
    selected = p.key;
    if (p.locked || e.button !== 0 || (e.target as HTMLElement).closest('button, .rz')) return;
    e.preventDefault();
    selected = p.key;
    dragging = true;
    moving = p.key;
    const sx = e.clientX - (p.x ?? 0);
    const sy = e.clientY - (p.y ?? 0);
    const move = (ev: PointerEvent) => { p.x = ev.clientX - sx; p.y = ev.clientY - sy; clamp(p); };
    const up = () => {
      dragging = false;
      moving = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      save([p]);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  // ── Ширина за уголок (высота подстраивается под текст сама) ──
  function resizeW(e: PointerEvent, p: Pin) {
    if (p.locked) return;
    e.preventDefault();
    e.stopPropagation();
    selected = p.key;
    dragging = true;
    const sx = e.clientX;
    const sw = W(p) || (els[p.key]?.offsetWidth ?? BUYER_W);
    const move = (ev: PointerEvent) => {
      p.w = Math.round(Math.min(PIN_W.max, Math.max(p.kind === 'buyer' ? BUYER_MIN : PIN_W.min, sw + ev.clientX - sx, 0), vw - (p.x ?? 0)));
    };
    const up = () => {
      dragging = false;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      clamp(p);
      save([p]);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  // ── Подсказку в углу тоже можно перетащить ──
  function dragHint(e: PointerEvent) {
    if (!editor || !hint || e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    selected = null;
    hintDrag = true;
    const h = hint;
    const sx = e.clientX, sy = e.clientY, sr = h.right, sb = h.bottom;
    const move = (ev: PointerEvent) => {
      h.right = Math.max(0, Math.min(vw - 120, sr - (ev.clientX - sx)));
      h.bottom = Math.max(0, Math.min(vh - 40, sb - (ev.clientY - sy)));
    };
    const up = () => {
      hintDrag = false;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      h.moved = true;
      void backend.hintMove({ right: Math.round(h.right), bottom: Math.round(h.bottom) }).catch(() => {});
      stat('hint_move', {});
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }
  async function resetHint() {
    await backend.hintMove(null).catch(() => {});
    hint = (await backend.pinsGet().catch(() => null))?.hint ?? hint;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  function saveSoon(p: Pin) {
    clearTimeout(timer);
    timer = setTimeout(() => { clamp(p); save([p]); }, 250);
  }

  function toggleLock(p: Pin) {
    p.locked = !p.locked;
    save([p]);
  }

  function unpin(p: Pin) {
    pins = pins.filter((x) => x !== p);
    if (selected === p.key) selected = null;
    void backend.pinsRemove(p.key).catch(() => {});
    stat('pin_remove', { how: 'editor', left: pins.length });
  }

  // ── Анонимная статистика редактора (уходит, только если игрок её разрешил — проверяет программа) ──
  const stat = (name: string, props: Record<string, string | number>) => void backend.stat(name, props).catch(() => {});
  let session: { t: number; via: string; before: Map<string, Pin> } | null = null;
  function sessionStart() {
    session = { t: Date.now(), via: 'hotkey', before: new Map() };
    // Снимок раскладки — после того как новые окна получили место на экране
    setTimeout(() => { if (session) session.before = new Map(pins.map((p) => [p.key, { ...p }])); }, 300);
    backend.pinsGet().then((s) => { if (session) session.via = s.editorVia ?? 'hotkey'; }).catch(() => {});
  }
  function sessionEnd() {
    if (!session) return;
    const { t, via, before } = session;
    session = null;
    let moved = 0, resized = 0, styled = 0, locked = 0;
    for (const p of pins) {
      const b = before.get(p.key);
      if (p.locked) locked++;
      if (!b) continue;
      if (b.x !== undefined && (b.x !== p.x || b.y !== p.y)) moved++;
      if (b.w !== p.w) resized++;
      if (b.bg !== p.bg || b.font !== p.font) styled++;
    }
    stat('editor', { via, seconds: Math.round((Date.now() - t) / 1000), pins: pins.length, moved, resized, styled, locked });
  }

  const sel = $derived(shown.find((p) => p.key === selected));
  /** Ползунки — под выбранным окном; нет места — над ним; окно на весь экран — сбоку */
  const panelPos = $derived.by(() => {
    if (!sel || sel.x === undefined || sel.y === undefined) return null;
    const PW = 270, PH = 150, gap = 14;
    const h = els[sel.key]?.offsetHeight ?? 100;
    const x = Math.max(8, Math.min(sel.x, vw - PW - 8));
    if (sel.y + h + gap + PH < vh) return { x, y: sel.y + h + gap };
    if (sel.y - CTRL - gap - PH > 0) return { x, y: sel.y - CTRL - gap - PH };
    const right = sel.x + (W(sel) || (els[sel.key]?.offsetWidth ?? BUYER_W)) + gap;
    const sx = right + PW < vw ? right : Math.max(8, sel.x - gap - PW);
    return { x: sx, y: Math.max(84, Math.min(vh - PH - 8, sel.y + 48)) }; // 84 — ниже плашки «Редактор окон»
  });
</script>

<!-- Чей закон: справа сверху, у законов всех серверов (просьба владельца 01.01.2027) -->
{#snippet server(p: Pin)}
  {@const s = p.law ? serverById(docServer(p)) : undefined}
  {#if s}<span class="srv" style:--s={s.color}><img src={s.logo} alt="" draggable="false" /><em>{s.name}</em></span>{/if}
{/snippet}

<svg width="0" height="0" style="position: absolute" aria-hidden="true"><defs><linearGradient id="pin-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe68a" /><stop offset="0.55" stop-color="#ffc300" /><stop offset="1" stop-color="#d99a00" /></linearGradient></defs></svg>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="layer" class:editor onpointerdown={(e) => { if (e.target === e.currentTarget) selected = null; }}>
  {#if editor}
    <div class="dim" aria-hidden="true"></div>
    <div class="topbar" role="toolbar" aria-label="Редактор окон">
      <b>Редактор окон</b>
      <span class="how">Двигайте окна и подсказку мышкой, ширину — за уголок <span class="rz-ico"></span></span>
      <span class="k">Esc</span>
      <button class="done" onclick={() => backend.pinsEditor(false)}>Готово</button>
    </div>
    {#if !pins.length && !askPin}
      <p class="empty">Закреплённых пунктов нет. Нажмите булавку у пункта в программе.</p>
    {/if}
  {/if}

  {#each shown as p (p.key)}
    <div
      class="pin"
      class:buyer={p.kind === 'buyer'}
      class:ed={editor}
      class:sel={editor && selected === p.key}
      class:locked={editor && p.locked}
      class:moving={moving === p.key}
      class:hid={p.hidden}
      style:left="{p.x ?? -9999}px"
      style:top="{p.y ?? -9999}px"
      style:width={W(p) ? `${W(p)}px` : 'max-content'}
      style:--bg="rgba(17, 17, 17, {BG(p) / 100})"
      style:--font="{FONT(p)}px"
      bind:this={els[p.key]}
      onpointerdown={(e) => drag(e, p)}
    >
      {#if editor}
        <div class="ctrl" class:inside={ctrlInside(p)}>
          <button class="c lock" class:on={p.locked} onclick={() => toggleLock(p)} title={p.locked ? 'Разлочить — можно будет двигать' : 'Залочить положение и размер'} aria-label={p.locked ? 'Разлочить' : 'Залочить'}>
            <Icon name={p.locked ? 'lock' : 'unlock'} size={13} />
          </button>
          {#if p.key !== ASK}<button class="c" onclick={() => unpin(p)} title="Открепить" aria-label="Открепить"><Icon name="close" size={13} /></button>{/if}
        </div>
        {#if !p.locked}<span class="rz" style:top="{rzTop(p)}px" onpointerdown={(e) => resizeW(e, p)} title="Тяните, чтобы поменять ширину" aria-hidden="true"></span>{/if}
      {/if}
      {#if p.kind === 'buyer' && p.buyer}
        {@const b = p.buyer}
        <div class="h buy">
          <span class="badge">{#if itemImage(b.item) && !missing[itemImage(b.item)]}<img class="pic" src={itemImage(b.item)} alt="" onerror={() => lost(itemImage(b.item))} />{/if}{b.item}</span>
          <span class="doc">{#if b.group === 'raw'}{timeLabel(b.time)} · {/if}{left(p) > 0 ? `↻ ${left(p)} мин` : '↻ скоро'}</span>
        </div>
        <div class="cells" class:one={b.group === 'products'}>
          {#each b.cells as c (c.n)}
            <div class="cell" class:best={c.best && !c.goal && !c.rare} class:rare={c.rare && !c.goal} class:goal={c.goal}>
              {#if c.rare}
                <svg class="seal" aria-hidden="true" viewBox="0 0 24 24"><path d="M0 0H24V24Z" fill="url(#pin-gold)" /><path d="M0.4 0.4 23.6 23.6" stroke="rgba(255,250,220,0.85)" stroke-width="0.9" /><g transform="translate(12.6 2.6) scale(0.6)"><path d="M1.5 10.5h13M2 9 1 2.5l4 3L8 1l3 4.5 4-3L14 9z" fill="#2a1e00" stroke="#2a1e00" stroke-width="1.4" stroke-linejoin="round" /></g></svg>
              {/if}
              {#if c.n}<span class="n">№{c.n}</span>{/if}
              <span class="price">{fmtPrice(c.start)}</span>
              {#if c.min !== null}<span class="min">мин {fmtPrice(c.min)}</span>{/if}
              {#if c.delta !== null && c.delta !== 0}<span class="d" class:up={c.delta > 0}>{c.delta > 0 ? '▲' : '▼'}{Math.abs(c.delta)}%</span>{/if}
            </div>
          {/each}
        </div>
        {#if b.goal !== null && b.cells.some((c) => c.goal)}
          <div class="tab" aria-label="Цель достигнута">
            <svg aria-hidden="true" viewBox="0 0 104 20" preserveAspectRatio="none"><path d="M0 0C12 0 14 20 26 20H78C90 20 92 0 104 0Z" fill="var(--bg)" /></svg>
            <span>цель {fmtPrice(b.goal)}</span>
          </div>
        {/if}
      {:else if p.kind === 'calc' && p.calc}
        <CalcPin d={p.calc} />
      {:else if p.key === ASK}
        {#if editor}<span class="sample-tag">Образец окна ответа</span>{/if}
        <p class="askq">🎙 Человек навёл на меня оружие, я его убил. Это DM?</p>
        <p class="text"><b class="askb">Не DM.</b> Прицеливание оружием — весомая IC-причина для убийства.</p>
        <div class="h askref"><span class="badge">4.1</span><span class="doc">Общие правила проекта</span></div>
        <p class="askfoot">Образец: здесь появятся ответы на вопрос голосом. Это не закреплённое окно — двигай и настраивай его вид</p>
      {:else}
        {#if p.path !== undefined}
          <!-- Откуда пункт: сверху путь, ниже номер с названием раздела или статьи (вариант D, 22.12.2026).
               Номер у законов жёлтый, у правил алый -->
          <div class="where"><span use:fitPath={p.path}></span>{@render server(p)}</div>
          <div class="ttl" class:law={p.law}><b>{p.law || !/^\d/.test(p.badge) ? p.badge : `п. ${p.badge}`}</b>{#if p.title}<span>{p.title}</span>{/if}{#if p.jur}<span class="jur" data-j={p.jur}>{p.jur}</span>{/if}</div>
        {:else}
          <div class="h"><span class="badge">{p.badge}</span>{#if p.jur}<span class="jur" data-j={p.jur}>{p.jur}</span>{/if}<span class="doc">{p.doc}</span>{@render server(p)}</div>
        {/if}
        <p class="text">{p.text}</p>
        {#if p.punish.length}
          <div class="pun">{#each p.punish as x (x)}{@const r = p.docId?.startsWith('server/horizon/') ? realTime(x) : null}<span>{x}{#if r}<i>&nbsp;({r})</i>{/if}</span>{/each}</div>
        {/if}
        {#if p.stars !== undefined}
          <div class="want">{#if p.stars}<Stars n={p.stars} size={13} />{:else}Без звёзд{/if}</div>
        {/if}
      {/if}
    </div>
  {/each}

  {#if editor && hint?.show}
    <div class="hint-ghost" class:moving={hintDrag} style:right="{hint.right}px" style:bottom="{hint.bottom}px" onpointerdown={dragHint}
      title="Подсказка с клавишами — тяните, чтобы переставить">
      {#if hint.moved}
        <div class="ctrl hint-ctrl"><button class="c" onclick={resetHint} title="Вернуть в угол" aria-label="Вернуть подсказку в угол">
          <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10a6 6 0 1 0 2-4.5" /><path d="M3.8 3.5v3h3" /></svg>
        </button></div>
      {/if}
      <div class="h-pill"><span class="h-mark alt" aria-hidden="true">{#each Array(9) as _, i (i)}<i></i>{/each}</span><span class="h-keys">{#each keys(editorKey) as k, i (i)}{#if i}<span class="plus">+</span>{/if}<kbd>{k}</kbd>{/each}</span><span class="h-label">окна поверх игры</span></div>
      <div class="h-pill"><span class="h-mark" aria-hidden="true">§</span><span class="h-keys">{#each keys(hint.hotkey) as k, i (i)}{#if i}<span class="plus">+</span>{/if}<kbd>{k}</kbd>{/each}</span><span class="h-label">правила NOVA</span></div>
    </div>
  {/if}

  {#if editor && sel && panelPos}
    <div class="panel" style:left="{panelPos.x}px" style:top="{panelPos.y}px">
      <label class="sl">
        <span class="l"><span>Фон окна</span><span>{BG(sel) === 0 ? 'прозрачный' : BG(sel) === 100 ? 'сплошной' : `${BG(sel)}%`}</span></span>
        <input type="range" min="0" max="100" step="5" value={BG(sel)} oninput={(e) => { sel.bg = Number(e.currentTarget.value); saveSoon(sel); }} />
        <span class="lim"><span>прозрачный</span><span>сплошной</span></span>
      </label>
      <label class="sl">
        <span class="l"><span>Размер шрифта</span><span>{FONT(sel)}</span></span>
        <input type="range" min={PIN_FONT.min} max={PIN_FONT.max} step="1" value={FONT(sel)} oninput={(e) => { sel.font = Number(e.currentTarget.value); saveSoon(sel); }} />
        <span class="lim"><span>{PIN_FONT.min}</span><span>{PIN_FONT.max}</span></span>
      </label>
    </div>
  {/if}

  {#if editor}
    <p class="foot">Открыть редактор снова — {#each keys(editorKey) as k, i (i)}{#if i}<span class="plus">+</span>{/if}<kbd>{k}</kbd>{/each}</p>
  {/if}
</div>

<style>
  :global(html), :global(body) { background: transparent !important; overflow: hidden; }
  .askq { margin: 0 0 0.5em; font-size: 0.85em; line-height: 1.4; color: rgba(255, 255, 255, 0.8); }
  .askb { color: var(--accent-soft); }
  .askref { margin: 0.55em 0 0; }
  .sample-tag { position: absolute; top: -30px; left: -2px; padding: 4px 9px; border-radius: 7px; background: var(--accent); color: var(--on-accent); font-size: 11.5px; font-weight: 800; white-space: nowrap; }
  .askfoot { margin: 0.6em 0 0; padding-top: 0.5em; border-top: 1px solid rgba(255, 255, 255, 0.12); font-size: 11.5px; color: rgba(255, 255, 255, 0.6); }
  .layer { position: fixed; inset: 0; pointer-events: none; }
  .layer.editor { pointer-events: auto; }
  .dim {
    position: absolute; inset: 0;
    background: rgba(5, 6, 10, 0.6);
    background-image: linear-gradient(rgba(255, 255, 255, 0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.035) 1px, transparent 1px);
    background-size: 48px 48px;
    pointer-events: none;
  }
  .topbar {
    position: absolute; left: 50%; top: 18px; transform: translateX(-50%);
    display: flex; align-items: center; gap: 14px;
    padding: 9px 10px 9px 16px; border-radius: 12px;
    background: var(--surface); border: 1px solid var(--border-strong); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
    font-size: var(--fs-sm); white-space: nowrap; z-index: 5;
  }
  .topbar b { font-weight: 800; }
  .how { display: inline-flex; align-items: center; gap: 6px; color: var(--text-dim); }
  .k { padding: 2px 8px; border-radius: 5px; background: var(--surface-3); font-size: 12px; font-weight: 700; color: var(--text-dim); }
  .done { height: 32px; padding: 0 14px; border: 0; border-radius: 8px; background: var(--accent); color: var(--on-accent); font-weight: 800; font-size: var(--fs-sm); }
  .done:hover { background: var(--accent-soft); }
  .empty { position: absolute; left: 50%; top: 45%; transform: translateX(-50%); margin: 0; padding: 12px 16px; border-radius: 12px; background: var(--surface); color: var(--text-dim); font-size: var(--fs-sm); }
  .foot { position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%); margin: 0; padding: 6px 12px; border-radius: 999px; background: rgba(17, 17, 17, 0.9); color: var(--text-dim); font-size: var(--fs-xs); font-weight: 600; display: flex; align-items: center; gap: 4px; }
  .foot kbd { padding: 0 6px; font-size: 11px; background: rgba(255, 255, 255, 0.08); }
  .plus { color: var(--text-muted); font-size: 10px; }

  .pin.hid { opacity: 0.45; }
  .pin {
    position: absolute;
    padding: 12px 14px 13px;
    border-radius: 18px;
    background: var(--bg);
    isolation: isolate;
    color: #fff;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
    font-size: var(--font);
    pointer-events: none;
  }
  .pin.ed { z-index: 1; pointer-events: auto; outline: 1.5px dashed rgba(255, 255, 255, 0.4); outline-offset: 3px; cursor: grab; user-select: none; touch-action: none; }
  .pin.ed:hover:not(.locked):not(.sel) { outline-color: rgba(255, 255, 255, 0.75); }
  .pin.moving { cursor: grabbing; box-shadow: 0 14px 34px rgba(0, 0, 0, 0.5); }
  .pin.ed.locked { cursor: default; }
  .pin.ed .c { cursor: pointer; }
  .pin.sel { outline: 2px solid var(--accent); z-index: 3; }
  .pin.locked { outline-color: rgba(255, 255, 255, 0.2); }
  .h { display: flex; align-items: center; gap: 7px; margin-bottom: 0.4em; min-width: 0; }
  /* Вид как у вики: метки-«таблетки» (узор на окнах поверх игры владелец убрал 17.12.2026) */
  .badge { flex-shrink: 0; padding: 1px 8px; border-radius: 999px; background: rgba(255, 195, 0, 0.25); color: var(--accent-soft); font-weight: 800; font-size: 0.86em; }
  .doc { min-width: 0; font-size: 0.82em; color: rgba(255, 255, 255, 0.65); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .where { display: flex; align-items: center; gap: 0.8em; font-size: 0.72em; font-weight: 700; color: rgba(255, 255, 255, 0.5); margin-bottom: 2px; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6); }
  .where > span:first-child { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .srv { flex-shrink: 0; margin-left: auto; display: inline-flex; align-items: center; gap: 0.4em; color: var(--s); font-weight: 800; white-space: nowrap; }
  .srv img { width: 1.5em; height: 1.5em; margin: -0.1em 0; object-fit: contain; transform: translateY(-0.12em); }
  .srv em { font-style: normal; }
  .h .srv { font-size: 0.78em; }
  .ttl { --c: #ff4d5e; display: flex; align-items: baseline; gap: 0.5em; min-width: 0; margin-bottom: 0.45em; padding-bottom: 0.45em; border-bottom: 1px solid color-mix(in srgb, var(--c) 35%, transparent); }
  .ttl.law { --c: var(--accent); }
  .ttl b { flex-shrink: 0; color: var(--c); font-weight: 800; white-space: nowrap; }
  .ttl span:not(.jur) { min-width: 0; font-size: 0.86em; font-weight: 700; color: rgba(255, 255, 255, 0.88); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ttl .jur { align-self: center; }
  .text { margin: 0; line-height: 1.45; white-space: pre-line; overflow-wrap: anywhere; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7); }
  .pun { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 0.5em; }
  .pun span { padding: 2px 9px; border-radius: 999px; background: rgba(255, 90, 95, 0.3); color: #ffc2c4; font-size: 0.86em; font-weight: 800; }
  .pun i { font-style: normal; font-weight: 600; color: rgba(255, 220, 222, 0.75); }
  /* Картинка товара — целиком внутри метки и по центру строки (раньше вылезала за края и обрезалась) */
  .badge:has(.pic) { display: inline-flex; align-items: center; gap: 0.35em; padding-left: 3px; }
  .badge .pic { width: 1.35em; height: 1.35em; flex-shrink: 0; object-fit: contain; border-radius: 50%; background: rgba(0, 0, 0, 0.25); padding: 1px; box-sizing: border-box; }
  .jur { flex-shrink: 0; padding: 1px 8px; border-radius: 999px; background: rgba(143, 176, 255, 0.22); color: #b8ccff; font-weight: 700; font-size: 0.78em; }
  .jur[data-j='Региональная'] { background: rgba(111, 220, 154, 0.2); color: #9ce8bb; }
  .jur[data-j='Финансовая'] { background: rgba(255, 195, 0, 0.2); color: var(--accent-soft); }
  .want { margin-top: 0.45em; display: flex; align-items: center; gap: 6px; font-size: 0.82em; font-weight: 700; color: rgba(255, 255, 255, 0.6); }

  .ctrl { position: absolute; top: -32px; right: -4px; display: flex; gap: 4px; z-index: 2; }
  .ctrl.inside { top: 6px; right: 6px; padding: 3px; border-radius: 8px; background: rgba(14, 15, 19, 0.85); }
  .c { display: grid; place-items: center; width: 26px; height: 26px; padding: 0; border-radius: 6px; background: var(--surface); border: 1px solid var(--border-strong); color: var(--text-dim); }
  .c:hover:not(:disabled) { color: var(--text); border-color: var(--accent-line); }
  .c.lock.on { background: var(--accent-tint); border-color: var(--accent-line); color: var(--accent); }
  .rz-ico { display: inline-block; width: 11px; height: 11px; border-radius: 3px; background: var(--accent); border: 2px solid #111; }
  .rz { position: absolute; right: -7px; width: 14px; height: 14px; border-radius: 3px; background: var(--accent); border: 2px solid #111; cursor: ew-resize; touch-action: none; }

  .panel { position: absolute; width: 270px; padding: 13px 15px; border-radius: 12px; background: var(--surface); border: 1px solid var(--border-strong); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55); font-size: 12.5px; z-index: 4; }
  .sl { display: block; margin-bottom: 11px; }
  .sl:last-child { margin-bottom: 0; }
  .l { display: flex; justify-content: space-between; color: var(--text-dim); font-weight: 700; margin-bottom: 6px; }
  .l span:last-child { color: var(--text); font-variant-numeric: tabular-nums; }
  .lim { display: flex; justify-content: space-between; color: var(--text-muted); font-size: 11px; margin-top: 2px; }
  input[type='range'] { width: 100%; accent-color: var(--accent); margin: 0; }
  /* ── Окно скупщика ── */
  .pin.buyer { padding: 9px 11px 10px; }
  .h.buy { justify-content: space-between; margin-bottom: 0.3em; }
  .h.buy .doc { flex-shrink: 0; }
  .cells { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7); }
  .cells.one { display: flex; }
  .cell { position: relative; overflow: hidden; display: flex; flex-direction: column; align-items: center; padding: 3px 2px 4px; border-radius: 6px; font-variant-numeric: tabular-nums; }
  .cells.one .cell { flex: 1; flex-direction: row; justify-content: center; align-items: baseline; gap: 6px; padding: 2px 8px 3px; }
  .n { font-size: 0.72em; font-weight: 800; color: rgba(255, 255, 255, 0.55); letter-spacing: 0.04em; }
  .price { font-weight: 800; line-height: 1.25; }
  .min { font-size: 0.72em; font-weight: 600; color: rgba(255, 255, 255, 0.55); }
  .d { font-size: 0.7em; font-weight: 800; color: #ff8a8a; }
  .d.up { color: #6fdc9a; }
  .cell.best { background: rgba(255, 195, 0, 0.18); }
  .cell.best .n, .cell.best .price { color: var(--accent-soft); }
  .cell.best .min { color: rgba(255, 212, 83, 0.72); }
  .cell.rare { background: linear-gradient(180deg, rgba(255, 195, 0, 0.24) 0%, rgba(255, 195, 0, 0.1) 100%); box-shadow: inset 0 0 0 1px rgba(255, 195, 0, 0.85), inset 0 1px 0 rgba(255, 236, 160, 0.5); }
  .cell.rare .n, .cell.rare .price { color: var(--accent-soft); }
  .cell.rare .min { color: rgba(255, 212, 83, 0.72); }
  .cell.goal { background: rgba(111, 220, 154, 0.28); box-shadow: inset 0 0 0 1px rgba(111, 220, 154, 0.7); }
  .cell.goal .n, .cell.goal .price { color: #a9f0c6; }
  .cell.goal .min { color: rgba(169, 240, 198, 0.75); }
  .seal { position: absolute; top: 0; right: 0; width: 1.6em; height: 1.6em; }
  .tab { position: absolute; left: 50%; top: 100%; transform: translateX(-50%); width: 104px; height: 20px; margin-top: -1px; pointer-events: none; }
  .tab svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  .tab span { position: relative; display: block; text-align: center; font-size: 11px; line-height: 17px; font-weight: 800; color: #6fdc9a; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7); white-space: nowrap; }
  /* ── Копия подсказки в углу (только в редакторе) ── */
  .hint-ghost { position: absolute; z-index: 2; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; cursor: grab; user-select: none; touch-action: none; outline: 1.5px dashed rgba(255, 255, 255, 0.4); outline-offset: 5px; border-radius: 20px; }
  .hint-ghost:hover { outline-color: rgba(255, 255, 255, 0.75); }
  .hint-ghost.moving { cursor: grabbing; outline: 2px solid var(--accent); }
  .hint-ctrl { top: -36px; right: -6px; }
  .h-pill { display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 12px 0 6px; border-radius: 999px; background: rgba(17, 17, 17, 0.9); border: 1px solid rgba(255, 195, 0, 0.35); color: var(--text); font-size: var(--fs-xs); font-weight: 700; white-space: nowrap; }
  .h-mark { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 6px; background: var(--accent); color: var(--on-accent); font-size: 13px; font-weight: 800; }
  .h-mark.alt { grid-template-columns: repeat(3, 3px); gap: 2px; align-content: center; justify-content: center; }
  .h-mark.alt i { width: 3px; height: 3px; border-radius: 50%; background: var(--on-accent); }
  .h-keys { display: inline-flex; align-items: center; gap: 3px; }
  .h-keys kbd { padding: 0 6px; min-width: 22px; font-size: 11px; background: rgba(255, 255, 255, 0.08); }
  .h-label { color: var(--text-dim); font-weight: 600; }
</style>
