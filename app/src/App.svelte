<script lang="ts">
  import { untrack } from 'svelte';
  import { fly, fade } from 'svelte/transition';
  import TitleBar from './lib/components/TitleBar.svelte';
  import Garland from './lib/components/Garland.svelte';
  import Sidebar from './lib/components/Sidebar.svelte';
  import DocView from './lib/components/DocView.svelte';
  import DocSkeleton from './lib/components/DocSkeleton.svelte';
  import SearchResults from './lib/components/SearchResults.svelte';
  import Changes from './lib/components/Changes.svelte';
  import CategoryView from './lib/components/CategoryView.svelte';
  import ServerPick from './lib/components/ServerPick.svelte';
  import NotesView from './lib/components/NotesView.svelte';
  import { notebook } from './lib/notes.svelte';
  import { notePin } from './lib/pins';
  // Часы напоминаний — в главном окне (оно живёт всё время, пока программа запущена)
  // Сработало напоминание — показать окно плашки (оно само читает, что показывать, и звенит)
  notebook.onRing = () => void backend.remindShow().catch(() => {});
  notebook.start(true);
  // Заметки «поверх игры» ↔ окна поверх игры. Открепили крестиком в редакторе окон — снять булавку и у заметки.
  let notePins = new Set<string>();
  $effect(() => {
    if (!app.pinsEnabled || !app.notesEnabled) return;
    const want = notebook.notes.filter((n) => n.overGame);
    const have = new Set(app.pins.filter((p) => p.kind === 'note').map((p) => p.note!.id));
    untrack(() => {
      for (const id of notePins) if (!have.has(id) && want.some((n) => n.id === id)) notebook.update(id, { overGame: false });
      const wantNow = notebook.notes.filter((n) => n.overGame);
      const next = [...app.pins.filter((p) => p.kind !== 'note' || wantNow.some((n) => n.id === p.note?.id)),
        ...wantNow.filter((n) => !have.has(n.id)).map((n) => notePin(n.id, n.title))];
      notePins = new Set(wantNow.map((n) => n.id));
      if (next.length !== app.pins.length || next.some((p, i) => p.key !== app.pins[i]?.key)) {
        app.pins = next;
        void backend.pinsSet(next).catch(() => {});
      }
    });
    void want;
  });
  import SettingsView from './lib/components/SettingsView.svelte';
  import BuyersView from './lib/components/BuyersView.svelte';
  import { initAskGame } from './lib/askGame';
  import CalcView from './lib/components/CalcView.svelte';
  import AdminView from './lib/components/AdminView.svelte';
  import { learn } from './lib/learn.svelte';
  import NewsBuyers from './lib/components/NewsBuyers.svelte';
  import NewsAi from './lib/components/NewsAi.svelte';
  import { prices } from './lib/prices.svelte';
  import Wizard from './lib/components/Wizard.svelte';
  import UpdateDialog from './lib/components/UpdateDialog.svelte';
  import AiPanel from './lib/components/AiPanel.svelte';
  import Icon from './lib/components/Icon.svelte';
  import { app, focusSearch } from './lib/state.svelte';
  import { ai } from './lib/ai.svelte';
  import AiSetup from './lib/components/AiSetup.svelte';
  import Consent from './lib/components/Consent.svelte';
  import News from './lib/components/News.svelte';
  import { track, trackEmptySearch, trackErrors, used } from './lib/stats';
  import { scale } from 'svelte/transition';
  import { backend } from './lib/backend';
  import { ms } from './lib/motion';

  let results: SearchResults | undefined = $state();
  let started = $state(false);
  let main: HTMLElement | undefined = $state();

  $effect(() => {
    app.start()
      .then(async () => {
        started = true;
        trackErrors();
        track('app_start', startProps());
        await ai.init();
        initAskGame();
        learn.init();
        // Программа стояла до появления помощника: один раз предлагаем его настроить
        if (app.aiEnabled && app.settings?.firstRunDone && !app.settings.aiSetupDone && !ai.ready) ai.setupOpen = true;
        else if (ai.ready) app.markAiSetupDone();
      })
      .catch((e) => { started = true; app.loaded = true; app.notify(String(e), 'error'); });
  });

  // Цены скупщиков: включены — качаем раз в час; выключили режим разработчика — убираем их окна с экрана
  $effect(() => {
    if (!started || !app.settings) return;
    if (app.buyersEnabled) untrack(() => prices.start());
    else if (app.pins.some((p) => p.kind === 'buyer')) void prices.stop();
  });

  // Вопрос о статистике — один раз, после первого запуска и после окна настройки помощника
  const consentOpen = $derived(started && !!app.settings?.firstRunDone && app.settings.analytics == null && !ai.setupOpen && !app.updateDialog);

  const startProps = () => ({
    section: app.section, laws: app.hasLaws ? 1 : 0,
    pins: app.pins.length, editor_key: app.editorKey === 'Alt+Shift+Z' ? 'default' : 'custom', hint: app.settings?.hint ?? '',
  });

  // Новость «Пункты поверх игры» с гайдом — всем один раз, после остальных окон
  const NEWS = 'pins-0.6.0';
  let newsSeen = $state((() => { try { return localStorage.getItem('nova.news') === NEWS; } catch { return false; } })());
  // Новость 0.7.0 «Цены скупщиков» — всем один раз; новость про закрепки ждёт, пока её закроют
  const NEWS_BUYERS = 'buyers-0.7.0';
  let buyersSeen = $state((() => { try { return localStorage.getItem('nova.newsBuyers') === NEWS_BUYERS; } catch { return false; } })());
  const buyersNewsOpen = $derived(started && !!app.settings?.firstRunDone && !consentOpen && !ai.setupOpen && !app.updateDialog && app.buyersEnabled && !buyersSeen && !app.guideOpen);
  function closeBuyersNews(result: 'open' | 'later' | 'esc', moved: boolean) {
    track('news_buyers', { result, moved: moved ? 1 : 0 });
    buyersSeen = true;
    try { localStorage.setItem('nova.newsBuyers', NEWS_BUYERS); } catch { /* покажем ещё раз — не страшно */ }
    if (result === 'open') { app.query = ''; app.view = { kind: 'buyers' }; app.sidebarOpen = false; }
  }
  // Новость «ИИ-помощник стал быстрее» — всем, у кого есть помощник, один раз; после новости о скупщиках
  const NEWS_AI = 'ai-0.8.0';
  let aiNewsSeen = $state((() => { try { return localStorage.getItem('nova.newsAi') === NEWS_AI; } catch { return false; } })());
  const aiNewsOpen = $derived(started && !!app.settings?.firstRunDone && !consentOpen && !ai.setupOpen && !app.updateDialog && app.aiEnabled && !aiNewsSeen && !buyersNewsOpen && !app.guideOpen);
  function closeAiNews(result: 'open' | 'setup' | 'later' | 'esc') {
    track('news_ai', { result, ready: ai.ready ? 1 : 0 });
    aiNewsSeen = true;
    try { localStorage.setItem('nova.newsAi', NEWS_AI); } catch { /* покажем ещё раз — не страшно */ }
    if (result === 'open') app.aiOpen = true;
    if (result === 'setup') ai.setupOpen = true;
  }
  const newsOpen = $derived(app.guideOpen || (started && !!app.settings?.firstRunDone && !consentOpen && !ai.setupOpen && !app.updateDialog && app.pinsEnabled && !newsSeen && !buyersNewsOpen && !aiNewsOpen));
  function closeNews(result: string, step: number) {
    track('guide', { from: app.guideOpen ? 'settings' : 'auto', result, step });
    newsSeen = true;
    app.guideOpen = false;
    try { localStorage.setItem('nova.news', NEWS); } catch { /* не страшно — покажем ещё раз */ }
  }

  // Поиск ничего не нашёл — запоминаем запрос (если игрок разрешил статистику), когда он перестал печатать
  $effect(() => {
    const q = app.query.trim();
    const none = !!q && app.hits.length === 0;
    const section = app.section;
    if (!none) return;
    const timer = setTimeout(() => trackEmptySearch(section, q), 1500);
    return () => clearTimeout(timer);
  });

  // Чем игрок пользуется — отмечаем раз в день (used в stats.ts; уходит, только если разрешил статистику).
  // Владелец хочет видеть, какие разделы популярнее (02.12.2026).
  $effect(() => {
    if (!started || app.settings?.analytics !== true) return;
    if (app.query.trim()) used('Поиск');
    const v = app.view.kind;
    if (v === 'changes') used('Что изменилось');
    else if (v === 'buyers') used('Скупщики');
    else if (v === 'calc') used('Калькулятор');
    else if (v === 'notes') used('Блокнот');
    else if (v === 'settings') used('Настройки');
    else if (v === 'doc' || v === 'category' || v === 'home') used(app.section === 'laws' ? 'Законы' : 'Правила');
  });
  $effect(() => { if (started && app.aiOpen && app.settings?.analytics === true) used('ИИ-помощник'); });

  // Прозрачный фон программы (ползунок вверху): прозрачнее только подложки, текст и кнопки — как были
  $effect(() => {
    const a = app.pinsEnabled && app.glassReady ? app.glass / 100 : 1;
    const root = document.documentElement.style;
    if (a >= 1) {
      for (const v of ['--bg', '--surface', '--surface-2', '--surface-3']) root.removeProperty(v);
      return;
    }
    const f = (x: number) => Math.min(1, x).toFixed(2);
    root.setProperty('--bg', `rgba(26, 27, 30, ${f(a)})`);
    root.setProperty('--surface', `rgba(33, 34, 38, ${f(a + 0.08)})`);
    root.setProperty('--surface-2', `rgba(39, 40, 45, ${f(a + 0.14)})`);
    root.setProperty('--surface-3', `rgba(49, 50, 56, ${f(a + 0.2)})`);
  });

  // При смене экрана — наверх (если не переходим к конкретному пункту)
  $effect(() => {
    const v = app.view;
    if (main && !(v.kind === 'doc' && v.focus)) main.scrollTop = 0;
  });

  const currentDoc = $derived(app.view.kind === 'doc' ? app.doc(app.view.docId) : undefined);
  const firstRun = $derived(started && app.settings && !app.settings.firstRunDone);
  // Новичку старые новости не нужны: всё нужное рассказал первый запуск (решение владельца 30.11.2026).
  // Помечаем их прочитанными, пока идёт настройка, — после неё они не всплывут.
  $effect(() => {
    if (!firstRun) return;
    newsSeen = buyersSeen = aiNewsSeen = true;
    try {
      localStorage.setItem('nova.news', NEWS);
      localStorage.setItem('nova.newsBuyers', NEWS_BUYERS);
      localStorage.setItem('nova.newsAi', NEWS_AI);
    } catch { /* не страшно */ }
  });
  // Ключ экрана — для плавной смены содержимого
  const screen = $derived(
    app.query.trim() ? 'search'
      : app.view.kind === 'doc' ? `doc:${app.view.docId}`
      : app.view.kind === 'category' ? `cat:${app.view.category}` : app.view.kind,
  );

  function onKeydown(e: KeyboardEvent) {
    const typing = document.activeElement?.tagName === 'INPUT';
    if ((e.ctrlKey && (e.code === 'KeyF' || e.code === 'KeyK')) || (e.key === '/' && !typing)) {
      e.preventDefault();
      focusSearch();
    }
    if (e.key === 'Escape' && !app.updateDialog && !firstRun && !ai.setupOpen && !newsOpen && !aiNewsOpen) {
      if (app.query) app.query = '';
      else if (app.aiOpen) app.aiOpen = false;
      else if (app.sidebarOpen) app.sidebarOpen = false;
      else backend.hide();
    }
  }
  // Праздничная гирлянда: с 1 декабря по 14 января, если не выключена в настройках
  const festive = $derived.by(() => {
    if (!app.settings || app.settings.festive === false) return false;
    const d = new Date();
    return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 14);
  });
</script>

<svelte:window onkeydown={onKeydown} />

<div class="shell">
  {#if firstRun}
    <Wizard />
  {:else}
    <Sidebar />
    <div class="column">
      <TitleBar onSearchKey={(e) => results?.onKey(e)} />
      {#if festive}<Garland />{/if}
      {#if app.pinsEnabled && app.gameFullscreen}
        <!-- Поверх полноэкранной игры Windows ничего не показывает -->
        <p class="game-warn" role="status">
          <Icon name="alert" size={15} />
          <span><b>GTA запущена в полноэкранном режиме</b> — программа и закреплённые пункты не видны поверх игры. В настройках игры: Графика → Тип экрана → «Оконный без рамки».</span>
        </p>
      {/if}
      <div class="body">
        <main bind:this={main}>
          {#if !started || !app.loaded || (app.updating && !app.ready)}
            <DocSkeleton />
          {:else}
            {#key screen}
              <div class="screen">
                {#if app.query.trim()}
                  <SearchResults bind:this={results} />
                {:else if app.view.kind === 'settings'}
                  <SettingsView />
                {:else if app.view.kind === 'admin' && learn.staff}
                  <AdminView />
                {:else if app.view.kind === 'buyers' && app.buyersEnabled}
                  <BuyersView />
                {:else if app.view.kind === 'notes' && app.notesEnabled}
                  <NotesView />
                {:else if app.view.kind === 'calc' && app.calcEnabled}
                  <CalcView page />
                {:else if app.view.kind === 'changes'}
                  <Changes />
                {:else if app.section === 'laws' && (app.needServer || app.pickServer)}
                  <ServerPick />
                {:else if app.section === 'laws' && !app.categories.length}
                  <div class="empty">
                    <div class="card">
                      <span class="empty-ico"><Icon name="scale" size={22} /></span>
                      <h1>Законы {app.serverName} скоро появятся</h1>
                      <p>Законы этого сервера ещё не добавлены в программу. Они скачаются сами, как только появятся. Правила проекта уже работают.</p>
                      <button class="btn" onclick={() => (app.pickServer = true)}>Сменить сервер</button>
                    </div>
                  </div>
                {:else if app.view.kind === 'category'}
                  <CategoryView category={app.view.category} />
                {:else if currentDoc}
                  <DocView doc={currentDoc} />
                {:else}
                  <div class="empty">
                    <div class="card">
                      <span class="empty-ico"><Icon name="download" size={22} /></span>
                      <h1>Правила ещё не скачаны</h1>
                      <p>Нужен интернет, чтобы один раз скачать правила с сервера. Дальше они работают и без него.</p>
                      <button class="btn primary" onclick={() => app.applyUpdate(false)} disabled={app.updating}>
                        <Icon name="download" size={16} />{app.updating ? 'Скачиваю…' : 'Скачать правила'}
                      </button>
                      {#if app.updateError}<p class="error">{app.updateError}</p>{/if}
                    </div>
                  </div>
                {/if}
              </div>
            {/key}
          {/if}
        </main>
        {#if app.aiOpen && app.aiEnabled}<AiPanel />{/if}
      </div>
    </div>
  {/if}
  <UpdateDialog />
  {#if ai.setupOpen && !firstRun && app.aiEnabled}
    <div class="backdrop" transition:fade={{ duration: ms(160) }}>
      <div class="dialog" role="dialog" aria-modal="true" aria-label="Настройка ИИ-помощника" transition:scale={{ start: 0.96, duration: ms(220) }}>
        <AiSetup compact onDone={(ok) => { ai.setupOpen = false; app.markAiSetupDone(); if (ok) app.aiOpen = true; }} />
      </div>
    </div>
  {/if}
  {#if consentOpen}
    <div class="backdrop" transition:fade={{ duration: ms(160) }}>
      <div class="dialog" role="dialog" aria-modal="true" aria-label="Анонимная статистика" transition:scale={{ start: 0.96, duration: ms(220) }}>
        <Consent onDone={(ok) => { if (ok) track('app_start', startProps()); }} />
      </div>
    </div>
  {/if}
  {#if buyersNewsOpen}
    <div class="backdrop" transition:fade={{ duration: ms(160) }}>
      <div class="dialog news-buyers" role="dialog" aria-modal="true" aria-label="Новое: цены скупщиков" transition:scale={{ start: 0.96, duration: ms(220) }}>
        <NewsBuyers onDone={closeBuyersNews} />
      </div>
    </div>
  {/if}
  {#if aiNewsOpen}
    <div class="backdrop" transition:fade={{ duration: ms(160) }}>
      <div class="dialog news-buyers" role="dialog" aria-modal="true" aria-label="Новое в ИИ-помощнике" transition:scale={{ start: 0.96, duration: ms(220) }}>
        <NewsAi onDone={closeAiNews} />
      </div>
    </div>
  {/if}
  {#if newsOpen}
    <div class="backdrop" transition:fade={{ duration: ms(160) }}>
      <div class="dialog wide" role="dialog" aria-modal="true" aria-label="Как работают пункты поверх игры" transition:scale={{ start: 0.96, duration: ms(220) }}>
        <News onDone={closeNews} />
      </div>
    </div>
  {/if}
  {#if app.toast}
    {#key app.toast}
      <div class="toast" class:error={app.toast.tone === 'error'} role="status" in:fly={{ y: 12, duration: ms(220) }} out:fade={{ duration: ms(150) }}>
        <Icon name={app.toast.tone === 'error' ? 'alert' : 'check'} size={16} />{app.toast.text}
      </div>
    {/key}
  {/if}
</div>

<style>
  .shell { position: relative; height: 100%; display: flex; background: var(--bg); border: 1px solid var(--border-strong); overflow: hidden; }
  .column { position: relative; flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .body { position: relative; flex: 1; display: flex; min-height: 0; }
  .game-warn { display: flex; gap: 10px; align-items: flex-start; margin: 0; padding: 10px 16px; background: var(--orange-tint); border-bottom: 1px solid var(--border); color: var(--orange); font-size: var(--fs-sm); line-height: 1.45; flex-shrink: 0; }
  .game-warn :global(svg) { flex-shrink: 0; margin-top: 3px; }
  .game-warn b { color: var(--text); }
  main { flex: 1; min-width: 0; overflow-y: auto; overflow-x: hidden; }
  .screen { min-height: 100%; }
  .empty { padding: 32px 24px; max-width: 520px; }
  .empty .card { padding: 24px; }
  .empty-ico { display: grid; place-items: center; width: 44px; height: 44px; border-radius: var(--radius); background: var(--accent-tint); color: var(--accent); margin-bottom: 14px; }
  .empty h1 { font-size: var(--fs-xl); margin: 0 0 8px; }
  .empty p { color: var(--text-dim); margin: 0 0 18px; }
  .error { color: var(--danger); font-size: var(--fs-sm); margin-top: 12px !important; }
  .backdrop { position: absolute; inset: 0; z-index: 55; display: grid; place-items: center; padding: 16px; background: rgba(8, 9, 11, 0.62); backdrop-filter: blur(5px); overflow-y: auto; }
  .dialog.wide { max-width: 600px; }
  .dialog.news-buyers { max-width: 520px; padding: 20px 22px 18px; border-radius: 18px; }
  /* Окна поверх программы — как её панели: фон окна, крупное скругление, мягкий жёлтый свет слева сверху (дизайн 30.11.2026) */
  .dialog { width: 100%; max-width: 520px; padding: 26px 28px 22px; border-radius: 20px; background: radial-gradient(520px 220px at 0% -20%, rgba(255, 195, 0, 0.12), transparent 70%), var(--bg); border: 1px solid var(--border-strong); box-shadow: 0 40px 100px rgba(0, 0, 0, 0.65); }
  .toast {
    position: absolute;
    left: 50%;
    bottom: 20px;
    translate: -50% 0;
    z-index: 60;
    display: flex; align-items: center; gap: 10px;
    max-width: calc(100% - 32px);
    padding: 11px 16px;
    border-radius: var(--radius);
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    box-shadow: 0 14px 36px rgba(0, 0, 0, 0.5);
    font-size: var(--fs-sm);
    font-weight: 600;
  }
  .toast :global(svg) { flex-shrink: 0; color: var(--success); }
  .toast.error { background: #3a2224; border-color: color-mix(in srgb, var(--danger-line) 45%, transparent); color: var(--danger); }
  .toast.error :global(svg) { color: var(--danger); }
</style>
