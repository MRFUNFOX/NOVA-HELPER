<script lang="ts">
  import { isNew } from '../../newmark.svelte';
  // Центр (основное окно с 0.9.14, дизайн утверждён 10.12.2026): шапка со звездой из знака и волнами,
  // текстовые вкладки Главная / Обновления / Плагины, справа «Меню игры», «Управление», «Настройки».
  // Правил, законов и поиска здесь нет — они в меню в игре (Alt+Q).
  import Logo from '../Logo.svelte';
  import Icon from '../Icon.svelte';
  import Home from './Home.svelte';
  import Updates from './Updates.svelte';
  import Plugins from './Plugins.svelte';
  import CenterSettings from './CenterSettings.svelte';
  import CenterAdmin from './CenterAdmin.svelte';
  import Tools from './Tools.svelte';
  import star from '../../../assets/center-star.svg';
  import waves from '../../../assets/center-waves.svg';
  import { app } from '../../state.svelte';
  import { learn } from '../../learn.svelte';
  import { backend } from '../../backend';
  import { keys } from '../../hotkey';

  type Tab = 'home' | 'rules' | 'laws' | 'earn' | 'ai' | 'wiki' | 'events' | 'changes' | 'plugins' | 'settings' | 'admin';
  const v = $derived(app.view);
  const tab = $derived<Tab>(
    v.kind === 'changes' || v.kind === 'plugins' || v.kind === 'settings' ? v.kind
      : v.kind === 'admin' && learn.staff ? 'admin'
      : v.kind === 'doc' || v.kind === 'category' ? (app.section === 'laws' ? 'laws' : 'rules')
      : (v.kind === 'buyers' && app.buyersEnabled) || (v.kind === 'calc' && app.calcEnabled) || v.kind === 'ads' ? 'earn'
      : v.kind === 'ai' && app.aiEnabled ? 'ai'
      : v.kind === 'wiki' || v.kind === 'events' ? v.kind : 'home',
  );
  /** Последний открытый раздел «Заработка» — туда и возвращаемся */
  let lastEarn: 'buyers' | 'calc' | 'ads' = 'buyers';
  $effect(() => { if (v.kind === 'buyers' || v.kind === 'calc' || v.kind === 'ads') lastEarn = v.kind; });
  function go(kind: Tab) {
    if (kind === 'rules' || kind === 'laws') { const s = kind === 'laws' ? 'laws' : 'project'; app.section = s; app.open(app.mainDocId(s)); return; }
    if (kind === 'earn') { app.view = { kind: lastEarn === 'ads' ? 'ads' : app.buyersEnabled && (lastEarn === 'buyers' || !app.calcEnabled) ? 'buyers' : 'calc' }; return; }
    app.view = { kind } as typeof app.view;
  }
  const tool = $derived(tab === 'rules' || tab === 'laws' || tab === 'earn' || tab === 'ai' || tab === 'wiki' || tab === 'events');

  // ── Выпадающее меню «Инструменты» ──
  type ToolId = 'rules' | 'laws' | 'wiki' | 'events' | 'buyers' | 'calc' | 'ads' | 'ai';
  const TOOL_NAME: Record<ToolId, string> = { rules: 'Правила', laws: 'Законы', wiki: 'Вики', events: 'Мероприятия', buyers: 'Скупщики', calc: 'Учёт', ads: 'Объявления', ai: 'ИИ-помощник' };
  const curTool = $derived<ToolId>(tab === 'earn' ? (v.kind === 'calc' ? 'calc' : v.kind === 'ads' ? 'ads' : 'buyers') : tab === 'laws' ? 'laws' : tab === 'ai' ? 'ai' : tab === 'wiki' || tab === 'events' ? tab : 'rules');
  const tools = $derived([
    ...(app.ready ? [{ id: 'rules' as ToolId, name: 'Правила', text: 'Правила проекта с поиском', icon: 'scroll' as const }] : []),
    ...(app.ready && app.hasLaws ? [{ id: 'laws' as ToolId, name: 'Законы', text: 'Кодексы и законы сервера', icon: 'scale' as const }] : []),
    { id: 'wiki' as ToolId, name: 'Вики', text: 'Гайды: работы, бизнес, транспорт', icon: 'book' as const },
    { id: 'events' as ToolId, name: 'Мероприятия', text: 'Расписание и напоминания', icon: 'calendar' as const },
    ...(app.buyersEnabled ? [{ id: 'buyers' as ToolId, name: 'Скупщики', text: 'Цены, цели и сигнал', icon: 'chartline' as const }] : []),
    ...(app.calcEnabled ? [{ id: 'calc' as ToolId, name: 'Учёт', text: 'Деньги и склад', icon: 'calc' as const }] : []),
    { id: 'ads' as ToolId, name: 'Объявления', text: 'Баннер для Discord', icon: 'megaphone' as const },
    ...(app.aiEnabled ? [{ id: 'ai' as ToolId, name: 'ИИ-помощник', text: app.aiPaused ? 'Технические работы' : 'Вопрос своими словами', icon: 'spark' as const }] : []),
  ]);
  /** Новое в «Вики» — раздел «Недвижимость» */
  const fresh = (id: ToolId) => isNew(id) || (id === 'wiki' && (isNew('houses') || isNew('zones')));
  let ddOpen = $state(false);
  let ddBox: HTMLElement | undefined = $state();
  function pick(id: ToolId) {
    ddOpen = false;
    if (id === 'rules' || id === 'laws' || id === 'ai') go(id);
    else if (id === 'wiki') app.view = { kind: 'wiki' };
    else app.view = { kind: id };
  }
  $effect(() => {
    if (!ddOpen) return;
    const off = (e: PointerEvent) => { if (ddBox && !ddBox.contains(e.target as Node)) ddOpen = false; };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') ddOpen = false; };
    document.addEventListener('pointerdown', off, true);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', off, true); document.removeEventListener('keydown', esc); };
  });
  const tall = $derived(tab === 'home');

  let maximized = $state(false);
  async function toggleMax() { await backend.toggleMaximize(); maximized = !maximized; }

  // Крестик — в трей; первый раз подсказываем, где программа (решение владельца 10.12.2026)
  const TRAY_SEEN = 'nova.trayNotice';
  async function close() {
    let seen = false;
    try { seen = localStorage.getItem(TRAY_SEEN) === '1'; localStorage.setItem(TRAY_SEEN, '1'); } catch { /* покажем ещё раз — не страшно */ }
    if (!seen) void backend.notice('NOVA HELPER работает в фоне — открыть: значок у часов', { icon: 'tray', secs: 7 }).catch(() => {});
    await backend.hide();
  }

  // Прокрутили — у верхней панели появляется фон, чтобы она не сливалась с текстом
  let scrolled = $state(false);
  let page: HTMLElement | undefined = $state();
  $effect(() => { void tab; if (page) page.scrollTop = 0; scrolled = false; });
</script>

<div class="ctr" class:tall>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header class="bar" class:scrolled data-tauri-drag-region ondblclick={(e) => { if (e.target === e.currentTarget) toggleMax(); }}>
    <button class="brand" onclick={() => go('home')} aria-label="Главная"><Logo size={28} /><span class="wordmark">NOVA <span class="tag">HELPER</span></span></button>
    <nav class="tabs" aria-label="Разделы">
      <button class:on={tab === 'home'} aria-current={tab === 'home' ? 'page' : undefined} onclick={() => go('home')}>Главная</button>
      <!-- Всё из меню в игре — одним выпадающим списком (предложение владельца 10.12.2026) -->
      <div class="dd" bind:this={ddBox}>
        <button class="ddb" class:on={tool} aria-haspopup="menu" aria-expanded={ddOpen} onclick={() => (ddOpen = !ddOpen)}>
          {tool ? TOOL_NAME[curTool] : 'Инструменты'}{#if !tool && tools.some((t) => fresh(t.id))}<i class="newdot" title="Есть новое"></i>{/if}<svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class:up={ddOpen}><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
        </button>
        {#if ddOpen}
          <div class="ddm" role="menu">
            {#each tools as t (t.id)}
              <button role="menuitem" class:on={curTool === t.id && tool} onclick={() => pick(t.id)}>
                <span class="c-tile sm"><Icon name={t.icon} size={16} /></span>
                <span><b>{t.name}{#if fresh(t.id)}<i class="new">NEW</i>{/if}</b><small>{t.text}</small></span>
              </button>
            {/each}
          </div>
        {/if}
      </div>
      <button class:on={tab === 'changes'} aria-current={tab === 'changes' ? 'page' : undefined} onclick={() => go('changes')}>Обновления{#if app.recentChanges}<em>{app.recentChanges > 99 ? '99+' : app.recentChanges}</em>{/if}</button>
      <button class:on={tab === 'plugins'} aria-current={tab === 'plugins' ? 'page' : undefined} onclick={() => go('plugins')}>Плагины</button>
    </nav>
    <div class="tools" data-tauri-drag-region>
      <button class="ib tip" aria-label="Меню игры" onclick={() => backend.gameMenuOpen().catch(() => {})}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="14" rx="2" /><path d="M14 4v14" /><path d="M8 21h8" /></svg>
        <span class="tt" role="tooltip">Меню игры <small>{keys(app.settings?.hotkey ?? 'Alt+Q').join('+')}</small></span>
      </button>
      <span class="sep"></span>
      {#if learn.staff}
        <button class="ib" class:on={tab === 'admin'} aria-label="Управление" title="Управление" onclick={() => go('admin')}><Icon name="shield" size={18} />{#if learn.pending}<i class="dot"></i>{/if}</button>
      {/if}
      <button class="ib" class:on={tab === 'settings'} aria-label="Настройки" title="Настройки" onclick={() => go('settings')}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg></button>
      <span class="sep"></span>
      <button class="wc" aria-label="Свернуть" onclick={() => backend.minimize()}><Icon name="minus" size={14} /></button>
      <button class="wc" aria-label={maximized ? 'Вернуть размер' : 'Развернуть'} onclick={toggleMax}><Icon name={maximized ? 'squares' : 'square'} size={13} /></button>
      <button class="wc x" aria-label="Закрыть (программа останется в трее)" onclick={close}><Icon name="close" size={15} /></button>
    </div>
  </header>

  <div class="page" bind:this={page} onscroll={(e) => (scrolled = e.currentTarget.scrollTop > 8)}>
    <div class="hero" aria-hidden="true">
      <div class="glow"></div>
      <img class="pat" src={waves} alt="" />
      <img class="star" src={star} alt="" />
      <div class="fade"></div>
    </div>
    <div class="content" class:fill={tool}>
      {#if tab === 'home'}<Home />
      {:else if tab === 'rules' || tab === 'laws' || tab === 'earn' || tab === 'ai' || tab === 'wiki' || tab === 'events'}<Tools kind={tab} />
      {:else if tab === 'changes'}<Updates />
      {:else if tab === 'plugins'}<Plugins />
      {:else if tab === 'settings'}<CenterSettings />
      {:else}<CenterAdmin />{/if}
    </div>
  </div>
</div>

<style>
  /* Заголовки Центра — Montserrat Black Italic: латиница в app.css, кириллица — здесь */
  @font-face {
    font-family: 'NovaWord';
    src: url('../../../assets/fonts/montserrat-cyrillic-900-italic.woff2') format('woff2');
    font-weight: 900; font-style: italic; font-display: block; unicode-range: U+0400-04FF;
  }
  .ctr {
    --c-bg: #0a0a0c; --c-card: #161618; --c-card2: #1c1c1f; --c-line: rgba(255, 255, 255, 0.05);
    --c-dim: #a4a3a8; --c-mute: #75747b; --c-ok: #3ccf7a; --c-warn: #ff9a3c;
    position: relative; height: 100%; background: var(--c-bg); color: #f2f1ee; overflow: hidden;
    /* Разделы из меню в игре (правила, законы, заработок, ИИ) — в цветах Центра: те же компоненты, другие токены */
    --bg: #0a0a0c; --surface: #161618; --surface-2: #1c1c1f; --surface-3: #26262a;
    --border: rgba(255, 255, 255, 0.06); --border-strong: rgba(255, 255, 255, 0.1);
    --text-dim: #b9b8bd; --text-muted: #77767d; --radius: 12px; --radius-lg: 16px;
  }
  .ctr :global(.btn) { border-radius: 999px; }
  .ctr :global(.btn:not(.primary):not(.ghost)) { background: var(--c-card2); border-color: rgba(255, 255, 255, 0.06); }
  .ctr :global(.panel .doc h1), .ctr :global(.panel .cat h1) { font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; letter-spacing: -0.005em; }
  .ctr :global(.panel input[type='search']), .ctr :global(.panel .find) { border-radius: 999px; }
  .bar { position: absolute; inset: 0 0 auto; z-index: 20; height: 60px; display: flex; align-items: center; padding-left: 24px; transition: background 0.2s var(--ease); will-change: transform; }
  .bar.scrolled { background: rgb(12 12 14 / 0.97); box-shadow: 0 1px 0 rgba(255, 255, 255, 0.05); }
  .brand { display: flex; align-items: center; gap: 12px; padding: 0; border: 0; background: none; color: inherit; cursor: pointer; }
  .brand .wordmark { font-size: 14.5px; }
  .brand:focus-visible { outline: none; background: rgba(255, 255, 255, 0.06); border-radius: 8px; }
  .tabs { display: flex; gap: 2px; margin-left: 32px; }
  .tabs button { position: relative; height: 60px; display: flex; align-items: center; gap: 8px; padding: 0 12px; border: 0; background: none; font: inherit; font-weight: 700; font-size: 13px; color: rgba(255, 255, 255, 0.6); cursor: pointer; transition: color 0.15s; }
  .tabs button:hover, .tabs button.on { color: #fff; }
  .tabs button:focus-visible { outline: none; color: #fff; background: rgba(255, 255, 255, 0.06); border-radius: 8px; }
  .tabs button.on::after { content: ''; position: absolute; left: 12px; right: 12px; bottom: 14px; height: 2px; border-radius: 1px; background: var(--accent); box-shadow: 0 0 12px rgba(255, 195, 0, 0.6); }
  .tabs em { font-style: normal; font-size: 11px; font-weight: 800; color: #111; background: var(--accent); border-radius: 9px; padding: 1px 7px; }
  .dd { position: relative; display: flex; }
  .ddb svg { transition: transform 0.15s var(--ease); opacity: 0.7; }
  .ddb svg.up { transform: rotate(180deg); }
  .ddm { position: absolute; top: 52px; left: 0; z-index: 40; width: 270px; padding: 6px; border-radius: 14px; background: #161618; border: 1px solid rgba(255, 255, 255, 0.08); box-shadow: 0 20px 50px rgba(0, 0, 0, 0.6); display: flex; flex-direction: column; gap: 2px; }
  .ddm button { display: flex; align-items: center; gap: 12px; height: auto; padding: 8px 10px; border: 0; border-radius: 10px; background: none; color: #f2f1ee; text-align: left; font: inherit; cursor: pointer; }
  .ddm button::after, .ddm button.on::after { display: none; }
  .ddm button:hover { background: rgba(255, 255, 255, 0.05); }
  .ddm button.on { background: rgba(255, 195, 0, 0.1); }
  .ddm b { display: block; font-size: 13px; font-weight: 700; }
  .ddm small { display: block; font-size: 11.5px; color: var(--c-mute); margin-top: 1px; }
  .ddm .c-tile.sm { width: 32px; height: 32px; border-radius: 9px; }
  /* Метка NEW у новых разделов (newmark.svelte.ts) */
  .new { margin-left: 6px; padding: 1px 6px; border-radius: 99px; font-style: normal; font-size: 10px; font-weight: 900; letter-spacing: 0.04em; background: var(--accent); color: var(--on-accent); vertical-align: 2px; }
  .newdot { display: inline-block; width: 7px; height: 7px; margin-left: 5px; border-radius: 50%; background: var(--accent); vertical-align: 3px; }
  .tools { margin-left: auto; display: flex; align-items: center; gap: 2px; height: 100%; }
  .ib { position: relative; width: 38px; height: 38px; display: grid; place-items: center; border: 0; border-radius: 10px; background: none; color: rgba(255, 255, 255, 0.75); cursor: pointer; }
  .ib:hover { background: rgba(255, 255, 255, 0.08); color: #fff; }
  .ib.on { color: var(--accent); background: rgba(255, 195, 0, 0.12); }
  .ib .dot { position: absolute; top: 7px; right: 7px; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
  .tt { display: none; position: absolute; top: 46px; left: 50%; transform: translateX(-50%); white-space: nowrap; padding: 7px 11px; border-radius: 9px; background: #1f1f22; border: 1px solid rgba(255, 255, 255, 0.08); font-size: 12.5px; font-weight: 700; color: #fff; z-index: 30; }
  .tt small { color: rgba(255, 255, 255, 0.45); font-weight: 600; margin-left: 6px; font-size: inherit; }
  .tip:hover .tt, .tip:focus-visible .tt { display: block; }
  .sep { width: 1px; height: 18px; background: rgba(255, 255, 255, 0.15); margin: 0 8px; }
  .wc { width: 46px; height: 60px; display: grid; place-items: center; border: 0; background: none; color: rgba(255, 255, 255, 0.7); cursor: pointer; }
  .wc:hover { background: rgba(255, 255, 255, 0.08); color: #fff; }
  .wc.x:hover { background: #e81123; color: #fff; }

  .page { position: absolute; inset: 0; overflow-y: auto; overflow-x: hidden; }
  .hero { position: absolute; inset: 0 0 auto; height: 190px; overflow: hidden; pointer-events: none; contain: strict; will-change: transform; }
  .tall .hero { height: max(500px, calc(100% - 236px)); }
  .glow { position: absolute; inset: 0; background: radial-gradient(ellipse 1000px 700px at 60px 300px, rgba(255, 190, 0, 0.22) 0%, rgba(255, 150, 0, 0.08) 35%, rgba(10, 10, 12, 0) 70%); }
  .pat { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: fill; opacity: 0.15;
    -webkit-mask-image: radial-gradient(ellipse 820px 620px at 100px 300px, transparent 52%, rgba(0, 0, 0, 0.3) 70%, rgba(0, 0, 0, 0.75) 88%, #000 100%);
    mask-image: radial-gradient(ellipse 820px 620px at 100px 300px, transparent 52%, rgba(0, 0, 0, 0.3) 70%, rgba(0, 0, 0, 0.75) 88%, #000 100%); }
  .star { position: absolute; left: -250px; top: -210px; width: 620px; height: 620px; transform: rotate(-8deg); opacity: 0.42;
    -webkit-mask-image: radial-gradient(circle at 30% 50%, #000 0%, #000 22%, rgba(0, 0, 0, 0.35) 48%, transparent 70%);
    mask-image: radial-gradient(circle at 30% 50%, #000 0%, #000 22%, rgba(0, 0, 0, 0.35) 48%, transparent 70%); }
  .tall .star { left: -380px; top: -180px; width: 960px; height: 960px; }
  .fade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(10, 10, 12, 0) 70%, var(--c-bg) 100%); }
  .content { position: relative; min-height: 100%; padding-top: 60px; display: flex; flex-direction: column; }
  /* Правила, законы, заработок, ИИ — окно на всю высоту, прокрутка внутри (как в меню в игре) */
  .content.fill { height: 100%; min-height: 0; }

  /* Общие детали экранов Центра */
  .ctr :global(.c-h1) { font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; letter-spacing: -0.01em; margin: 0; text-shadow: 0 6px 30px rgba(0, 0, 0, 0.45); }
  .ctr :global(.c-head) { position: relative; height: 130px; padding: 26px 56px 0; flex-shrink: 0; }
  .ctr :global(.c-head .c-h1) { font-size: 46px; line-height: 1; }
  .ctr :global(.c-head p) { margin: 10px 0 0; color: rgba(255, 255, 255, 0.7); font-size: 14px; }
  .ctr :global(.c-card) { background: var(--c-card); border: 1px solid var(--c-line); border-radius: 16px; }
  .ctr :global(.c-tile) { width: 38px; height: 38px; border-radius: 10px; display: grid; place-items: center; background: rgba(255, 195, 0, 0.12); color: var(--accent); flex: none; }
  .ctr :global(.c-cap) { font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: 12.5px; letter-spacing: 0.04em; text-transform: uppercase; margin: 0; }
  .ctr :global(.c-btn) { display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 20px; border: 0; border-radius: 999px; background: var(--accent); color: #141414; font: inherit; font-weight: 800; font-size: 13px; cursor: pointer; }
  .ctr :global(.c-btn:hover) { background: var(--accent-soft); }
  .ctr :global(.c-btn:disabled) { opacity: 0.6; cursor: default; }
  .ctr :global(.c-ghost) { display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 18px; border-radius: 999px; background: var(--c-card2); border: 1px solid rgba(255, 255, 255, 0.06); color: #e6e5e9; font: inherit; font-weight: 700; font-size: 13px; cursor: pointer; }
  .ctr :global(.c-ghost:hover) { background: #26262a; color: #fff; }
  .ctr :global(.c-seg) { position: absolute; right: 56px; top: 52px; z-index: 2; display: flex; gap: 4px; padding: 4px; border-radius: 12px; background: rgba(22, 22, 24, 0.8); border: 1px solid rgba(255, 255, 255, 0.06); }
  .ctr :global(.c-seg button) { height: 34px; padding: 0 14px; border: 0; border-radius: 9px; display: flex; align-items: center; gap: 8px; background: none; font: inherit; font-weight: 700; font-size: 13px; color: rgba(255, 255, 255, 0.65); cursor: pointer; }
  .ctr :global(.c-seg button.on) { background: var(--accent); color: #141414; }
  .ctr :global(.c-seg em) { font-style: normal; font-size: 11px; padding: 1px 7px; border-radius: 999px; background: rgba(0, 0, 0, 0.18); }
  .ctr :global(.c-seg button:not(.on) em) { background: rgba(255, 195, 0, 0.15); color: var(--accent); }
  .ctr :global(.c-wrap) { flex: 1; display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 20px; padding: 0 56px 28px; }
  .ctr :global(.c-side) { align-self: start; position: sticky; top: 72px; padding: 10px; display: flex; flex-direction: column; gap: 2px; }
  .ctr :global(.c-side h4) { margin: 6px 10px 8px; font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: 11px; letter-spacing: 0.05em; text-transform: uppercase; color: var(--c-mute); }
  .ctr :global(.c-side button) { display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 6px 12px; border: 0; border-radius: 10px; background: none; font: inherit; font-size: 13px; font-weight: 600; color: rgba(255, 255, 255, 0.72); text-align: left; cursor: pointer; }
  .ctr :global(.c-side button:hover) { background: rgba(255, 255, 255, 0.04); color: #fff; }
  .ctr :global(.c-side button.on) { background: rgba(255, 195, 0, 0.12); color: var(--accent); }
  .ctr :global(.c-side button > span) { margin-left: auto; font-size: 12px; color: var(--c-mute); }
  .ctr :global(.c-side button.on > span) { color: var(--accent); }
  .ctr :global(.c-side hr) { width: calc(100% - 20px); border: 0; border-top: 1px solid rgba(255, 255, 255, 0.06); margin: 8px 10px; }
  .ctr :global(button:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { .bar { transition: none; } }
</style>
