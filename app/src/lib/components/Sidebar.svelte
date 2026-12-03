<script lang="ts">
  import { notebook } from '../notes.svelte';
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import Logo from './Logo.svelte';
  import { app, docCategory, formatDate, type Section } from '../state.svelte';
  import { prices } from '../prices.svelte';
  import { learn } from '../learn.svelte';

  const currentDoc = $derived(app.view.kind === 'doc' ? app.view.docId : '');
  /** Подсвеченный раздел меню: открытый раздел или раздел открытого документа */
  const currentCategory = $derived.by(() => {
    if (app.view.kind === 'category') return app.view.category;
    const d = app.db.docs.find((x) => x.id === currentDoc);
    return d && docCategory(d);
  });
  const sections: { id: Section; label: string; icon: 'scroll' | 'scale' }[] = [
    { id: 'project', label: 'Правила', icon: 'scroll' },
    { id: 'laws', label: 'Законы', icon: 'scale' },
  ];
  const rail = $derived(app.sidebarCollapsed && !app.sidebarOpen);

  // Низкое окно: если список меню не влез, нижний край плавно гаснет — видно, что ниже есть ещё пункты
  let scroller: HTMLElement | undefined = $state();
  let more = $state(false);
  function measure() {
    if (scroller) more = scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 4;
  }
  $effect(() => {
    if (!scroller) return;
    const ro = new ResizeObserver(measure);
    ro.observe(scroller);
    for (const c of scroller.children) ro.observe(c);
    measure();
    return () => ro.disconnect();
  });

  // «Инструменты» — раскрывающийся список (04.12.2026). Открыт по умолчанию, состояние помнит.
  const TOOLS_KEY = 'nova.toolsOpen';
  let toolsOpen = $state((() => { try { return localStorage.getItem(TOOLS_KEY) !== '0'; } catch { return true; } })());
  function toggleTools() {
    toolsOpen = !toolsOpen;
    try { localStorage.setItem(TOOLS_KEY, toolsOpen ? '1' : '0'); } catch { /* нет места */ }
  }
  const activeReminders = $derived(notebook.reminders.filter((r) => r.on && !r.fired).length);
  // Открыли инструмент не из меню (поиск, уведомление) — список раскрывается сам
  $effect(() => { const k = app.view.kind; if (['buyers', 'calc', 'notes', 'reminders'].includes(k)) untrack(() => { if (!toolsOpen) toolsOpen = true; }); });

  function go(view: 'changes' | 'settings' | 'buyers' | 'calc' | 'admin' | 'notes' | 'reminders') {
    app.view = { kind: view };
    app.sidebarOpen = false;
  }
</script>

<nav class="sidebar" class:rail class:open={app.sidebarOpen} aria-label="Разделы правил">
  <div class="brand" data-tauri-drag-region>
    <Logo size={24} />
    {#if !rail}<span class="name wordmark" data-tauri-drag-region>NOVA <span class="tag">HELPER</span>{#if app.devMode}<em class="devtag" title="Режим разработчика"><i>DEV</i></em>{:else}<em class="devtag" title="Бета-версия: программа ещё дорабатывается"><i>BETA</i></em>{/if}</span>{/if}
    <button class="collapse" onclick={() => (app.sidebarOpen ? (app.sidebarOpen = false) : app.toggleSidebar())}
      title={rail ? 'Развернуть меню' : 'Свернуть меню'} aria-label={rail ? 'Развернуть меню' : 'Свернуть меню'}>
      <span class:flip={rail}><Icon name="collapse" size={16} /></span>
    </button>
  </div>

  {#if app.hasLaws}
    <div class="switch" class:rail role="tablist" aria-label="Раздел">
      {#each sections as sec (sec.id)}
        <button role="tab" class:on={app.section === sec.id} aria-selected={app.section === sec.id}
          onclick={() => app.setSection(sec.id)} title={rail ? (sec.id === 'laws' ? `Законы ${app.serverName}` : 'Правила проекта') : undefined}>
          <Icon name={sec.icon} size={rail ? 19 : 16} />{#if !rail}<span>{sec.label}</span>{/if}
        </button>
      {/each}
      {#if !rail}<span class="thumb" class:right={app.section === 'laws'} aria-hidden="true"></span>{/if}
    </div>
  {/if}

  <div class="scroll" class:more bind:this={scroller} onscroll={measure}>
    {#if !rail}
      {#if app.section === 'laws' && !app.needServer}
        <p class="caption row-cap"><span>Законы {app.serverName}</span><button class="change" onclick={() => { app.pickServer = true; app.sidebarOpen = false; }} title="Выбрать другой сервер">сменить</button></p>
      {:else}
        <p class="caption">{app.section === 'laws' ? 'Законы сервера' : 'Правила проекта'}</p>
      {/if}
    {/if}

    {#if !app.loaded}
      {#each [70, 55, 82, 60, 74] as w, i (i)}
        <div class="sk-row"><span class="sk" style="width: 20px; height: 20px"></span>{#if !rail}<span class="sk" style="width: {w}%; height: 12px"></span>{/if}</div>
      {/each}
    {/if}

    {#each app.categories as group (group.category)}
      <button class="item" class:active={group.category === currentCategory} onclick={() => app.openCategory(group.category)}
        title={rail ? group.label : undefined}>
        <span class="ico"><Icon name={group.icon} size={19} /></span>
        {#if !rail}
          <span class="label">{group.label}</span>
          {#if group.docs.length > 1}<span class="count">{group.docs.length}</span>{/if}
        {/if}
      </button>
    {/each}

    {#if !rail}<p class="caption gap">Обновления</p>{:else}<div class="divider"></div>{/if}
    <button class="item" class:active={app.view.kind === 'changes'} onclick={() => go('changes')} title={rail ? 'Что изменилось' : undefined}>
      <span class="ico"><Icon name="history" size={19} />{#if rail && app.recentChanges}<span class="dot-badge"></span>{/if}</span>
      {#if !rail}
        <span class="label">Что изменилось</span>
        {#if app.recentChanges}<span class="badge" title="Изменено пунктов с прошлого просмотра: {app.recentChanges}">{app.recentChanges > 99 ? '99+' : app.recentChanges}</span>{/if}
      {/if}
    </button>

    {#if app.buyersEnabled || app.calcEnabled || app.notesEnabled}
      {#if !rail}
        <button class="group" class:shut={!toolsOpen} aria-expanded={toolsOpen} onclick={toggleTools}>
          <span class="ico"><Icon name="tools" size={19} /></span>
          <span class="label">Инструменты</span>
          {#if !toolsOpen && activeReminders}<span class="badge yellow" title="Активных напоминаний">{activeReminders}</span>{/if}
          <span class="chev"><Icon name="chevron" size={14} /></span>
        </button>
      {:else}<div class="divider"></div>{/if}
    {/if}
    {#if toolsOpen || rail}
      <div class="kids" class:rail>
        {#if app.buyersEnabled}
          <button class="item" class:active={app.view.kind === 'buyers'} onclick={() => go('buyers')} title={rail ? 'Скупщики' : undefined}>
            <span class="ico"><Icon name="chartline" size={19} />{#if rail && prices.pinned.size}<span class="dot-badge yellow"></span>{/if}</span>
            {#if !rail}
              <span class="label">Скупщики</span>
              {#if prices.pinned.size}<span class="badge yellow" title="Окон с ценами на экране">{prices.pinned.size}</span>{/if}
            {/if}
          </button>
        {/if}
        {#if app.calcEnabled}
          <button class="item" class:active={app.view.kind === 'calc'} onclick={() => go('calc')} title={rail ? 'Калькулятор прибыли' : undefined}>
            <span class="ico"><Icon name="calc" size={19} /></span>
            {#if !rail}<span class="label">Калькулятор</span><span class="badge yellow" title="Экспериментально: функция в разработке">β</span>{/if}
          </button>
        {/if}
        {#if app.notesEnabled}
          <button class="item" class:active={app.view.kind === 'notes'} onclick={() => go('notes')} title={rail ? 'Заметки' : undefined}>
            <span class="ico"><Icon name="note" size={19} /></span>
            {#if !rail}<span class="label">Заметки</span>{/if}
          </button>
          <button class="item" class:active={app.view.kind === 'reminders'} onclick={() => go('reminders')} title={rail ? 'Напоминания' : undefined}>
            <span class="ico"><Icon name="bell" size={19} />{#if rail && activeReminders}<span class="dot-badge yellow"></span>{/if}</span>
            {#if !rail}<span class="label">Напоминания</span>{#if activeReminders}<span class="badge yellow" title="Активных напоминаний">{activeReminders}</span>{/if}{/if}
          </button>
        {/if}
      </div>
    {/if}
  </div>

  <footer>
    {#if !rail}
      <div class="status">
        <div class="fresh">
          <span class="dot" class:stale={app.check?.status === 'available' || !app.loaded} class:busy={app.checking || !app.loaded}></span>
          <span>
            {#if !app.loaded}Загружаю правила…
            {:else if app.checking}Сверяю с форумом…
            {:else if app.check?.status === 'available'}Вышли новые правки
            {:else if app.lastChecked && app.check?.status === 'upToDate'}Актуально · {app.lastChecked.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
            {:else if app.db.manifest}От {formatDate(app.db.manifest.generatedAt)}
            {:else}Правила не загружены{/if}
          </span>
        </div>
        <button class="btn sm wide" onclick={() => app.analyze(true)} disabled={app.checking}>
          <span class:spin={app.checking}><Icon name="refresh" size={15} /></span>Анализ правил
        </button>
      </div>
    {:else}
      <button class="item" onclick={() => app.analyze(true)} disabled={app.checking} title="Анализ правил">
        <span class="ico" class:spin={app.checking}><Icon name="refresh" size={19} /></span>
      </button>
    {/if}
    {#if learn.staff}
      <button class="item" class:active={app.view.kind === 'admin'} onclick={() => go('admin')} title={rail ? 'Управление' : undefined}>
        <span class="ico"><Icon name="shield" size={19} /></span>{#if !rail}<span class="label">Управление</span>{#if learn.pending}<span class="badge yellow" title="Доводов ждут проверки">{learn.pending}</span>{/if}{/if}
      </button>
    {/if}
    <button class="item" class:active={app.view.kind === 'settings'} onclick={() => go('settings')} title={rail ? 'Настройки' : undefined}>
      <span class="ico"><Icon name="settings" size={19} /></span>{#if !rail}<span class="label">Настройки</span>{/if}
    </button>
  </footer>
</nav>
{#if app.sidebarOpen}
  <button class="scrim" aria-label="Закрыть меню" onclick={() => (app.sidebarOpen = false)}></button>
{/if}

<style>
  .sidebar {
    width: 236px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    border-right: 1px solid var(--border);
    min-height: 0;
    transition: width 0.22s var(--ease);
  }
  .sidebar.rail { width: 64px; }
  .brand { height: var(--topbar); display: flex; align-items: center; gap: 8px; padding: 0 8px 0 18px; flex-shrink: 0; }
  /* Знак и надпись: высота знака ≈ 2 высоты прописных, центр знака — на середине прописных, просвет = высоте
     прописных. Без сдвигов на доли пикселя (раньше translateY(-0.5px) размывал знак — 02.12.2026). */
  .rail .brand { padding: 0; flex-direction: column; justify-content: center; gap: 0; height: auto; padding-top: 12px; }
  .name { flex: 1; font-size: 16px; }
  /* BETA: ровно с прописные надписи (от верха до низа букв), прямая рамка */
  .devtag { display: inline-grid; place-items: center; height: 0.7em; padding: 0 0.4em; margin-left: 0.15em; font-size: 16px; border: 1px solid var(--accent-line); border-radius: 3px; color: var(--accent); }
  .devtag > i { font-family: var(--font); font-style: normal; font-weight: 700; font-size: 0.5em; letter-spacing: 0.08em; line-height: 1; }
  .collapse { display: grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: var(--radius-sm); background: none; color: var(--text-muted); transition: background 0.15s, color 0.15s; }
  .collapse:hover { background: var(--surface-2); color: var(--text); }
  .rail .collapse { margin-top: 8px; }
  .collapse span { display: grid; transition: transform 0.22s var(--ease); }
  .collapse .flip { transform: rotate(180deg); }

  /* Переключатель «Правила / Законы»: жёлтая плашка переезжает под выбранный раздел */
  .switch { position: relative; display: grid; grid-template-columns: 1fr 1fr; margin: 2px 12px 6px; padding: 3px; border-radius: var(--radius); background: var(--surface); border: 1px solid var(--border); flex-shrink: 0; }
  .switch button { position: relative; z-index: 1; display: flex; align-items: center; justify-content: center; gap: 7px; height: 34px; border-radius: var(--radius-sm); font-size: var(--fs-sm); font-weight: 700; color: var(--text-dim); transition: color 0.2s var(--ease); }
  .switch button:hover { color: var(--text); }
  .switch button.on { color: var(--on-accent); }
  .thumb { position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc(50% - 3px); border-radius: var(--radius-sm); background: var(--accent); transition: transform 0.24s var(--ease); }
  .thumb.right { transform: translateX(100%); }
  .switch.rail { grid-template-columns: 1fr; gap: 4px; margin: 10px auto 0; padding: 4px; width: 52px; }
  .switch.rail button { width: 42px; height: 38px; padding: 0; justify-content: center; }
  .switch.rail button.on { background: var(--accent); }
  .scroll { flex: 1; overflow-y: auto; overflow-x: hidden; padding: 6px 12px 10px; display: flex; flex-direction: column; gap: 2px; }
  .rail .scroll { padding: 10px 10px; align-items: center; }
  .scroll.more { mask-image: linear-gradient(to bottom, #000 calc(100% - 36px), transparent); }
  /* В длинном списке пункты меню не сжимаются, а список прокручивается */
  .scroll > :global(*) { flex-shrink: 0; }
  .caption { margin: 10px 10px 6px; font-size: var(--fs-xs); font-weight: 600; color: var(--text-muted); }
  .caption.gap { margin-top: 18px; }
  .group { display: flex; align-items: center; gap: 10px; width: 100%; height: 40px; margin-top: 14px; padding: 0 10px; border: 0; border-radius: 10px; background: none;
    font: inherit; font-size: var(--fs-sm); font-weight: 700; color: var(--text); cursor: pointer; text-align: left; }
  .group:hover { background: var(--surface); }
  .group .ico { display: grid; place-items: center; width: 20px; color: var(--text-dim); }
  .group .label { flex: 1; }
  .group .chev { display: grid; color: var(--text-muted); transform: rotate(90deg); transition: transform .18s ease; }
  .group.shut .chev { transform: rotate(0); }
  .kids:not(.rail) { position: relative; margin-left: 19px; padding-left: 8px; border-left: 1px solid var(--border); }
  .kids:not(.rail) .item { width: calc(100% - 0px); }
  .row-cap { display: flex; align-items: baseline; gap: 8px; white-space: nowrap; }
  .row-cap span { overflow: hidden; text-overflow: ellipsis; }
  .caption .change { margin-left: auto; padding: 0 2px; font: inherit; font-weight: 600; color: var(--text-muted); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
  .caption .change:hover { color: var(--accent); }
  .divider { width: 28px; height: 1px; background: var(--border); margin: 10px 0; }

  button { border: 0; background: transparent; text-align: left; }
  .item {
    position: relative;
    display: flex; align-items: center; gap: 11px;
    width: 100%; height: 42px; padding: 0 10px;
    border-radius: var(--radius);
    font-size: var(--fs-sm); font-weight: 600; color: var(--text-dim);
    /* подсветка при наведении — мгновенно, без анимации */
  }
  .rail .item { width: 44px; justify-content: center; padding: 0; }
  .item:hover { background: var(--surface); color: var(--text); }
  .item.active { background: var(--surface-2); color: var(--accent); }
  .ico { position: relative; display: grid; place-items: center; flex-shrink: 0; }
  .label { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }


  .count { font-size: var(--fs-xs); font-weight: 700; color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .item.active .count { color: var(--accent); }
  .badge { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: var(--danger-line); color: #fff; font-size: 11px; font-weight: 800; display: grid; place-items: center; }
  .badge.yellow { background: var(--accent-tint); color: var(--accent); }
  .dot-badge.yellow { background: var(--accent); }
  .dot-badge { position: absolute; top: -2px; right: -3px; width: 8px; height: 8px; border-radius: 50%; background: var(--danger-line); border: 2px solid var(--bg); }

  .sk-row { display: flex; align-items: center; gap: 11px; height: 42px; padding: 0 10px; }

  footer { padding: 10px 12px 14px; display: flex; flex-direction: column; gap: 4px; border-top: 1px solid var(--border); }
  .rail footer { align-items: center; padding: 10px; }
  .status { padding: 12px; margin-bottom: 4px; border-radius: var(--radius); background: var(--surface); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px; }
  .fresh { display: flex; align-items: center; gap: 8px; font-size: var(--fs-xs); color: var(--text-dim); }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--success); flex-shrink: 0; box-shadow: 0 0 0 3px var(--success-tint); }
  .dot.stale { background: var(--accent); box-shadow: 0 0 0 3px var(--accent-tint); }
  .dot.busy { animation: pulse 1s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: 0.35; } }
  .spin { display: grid; animation: spin 0.9s linear infinite; }
  .scrim { display: none; }

  /* Узкое окно: меню выезжает поверх содержимого */
  @media (max-width: 639px) {
    .sidebar, .sidebar.rail {
      position: absolute; top: 0; bottom: 0; left: 0; z-index: 20;
      width: min(272px, 86vw);
      transform: translateX(-102%);
      transition: transform 0.22s var(--ease);
      box-shadow: 12px 0 32px rgba(0, 0, 0, 0.5);
    }
    .sidebar.open { transform: none; }
    .collapse { display: none; }
    .scrim { display: block; position: absolute; inset: 0; z-index: 19; background: rgba(0, 0, 0, 0.5); border: 0; }
  }
</style>
