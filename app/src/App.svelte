<script lang="ts">
  // Основное окно — Центр (с 0.9.14, дизайн утверждён 10.12.2026). Правила, законы, поиск, скупщики и ИИ —
  // в меню в игре (Alt+Q); здесь — состояние хелпера, обновления, плагины, настройки и «Управление».
  import { untrack } from 'svelte';
<<<<<<< ours
  import { fly, fade, scale } from 'svelte/transition';
  import Center from './lib/components/center/Center.svelte';
=======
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
  import SettingsView from './lib/components/SettingsView.svelte';
  import BuyersView from './lib/components/BuyersView.svelte';
>>>>>>> theirs
  import { initAskGame } from './lib/askGame';
  import { learn } from './lib/learn.svelte';
  import { prices } from './lib/prices.svelte';
  import Wizard from './lib/components/Wizard.svelte';
  import UpdateDialog from './lib/components/UpdateDialog.svelte';
  import Icon from './lib/components/Icon.svelte';
  import { app, CONSENT_V } from './lib/state.svelte';
  import { ai } from './lib/ai.svelte';
  import AiSetup from './lib/components/AiSetup.svelte';
  import Consent from './lib/components/Consent.svelte';
  import News from './lib/components/News.svelte';
  import { track, trackErrors, used } from './lib/stats';
  import { backend } from './lib/backend';
  import { ms } from './lib/motion';
  import { inGameUpdateNotice } from './lib/updateNotice';
  import UpdateNews from './lib/components/UpdateNews.svelte';
  import { markNewsSeen, NEWS_ID, newsSeen } from './lib/updateNews';

  app.center = true;
  let started = $state(false);

  // «Запись и откат» работает только у команды: вышел из «Управления» или доступ отозвали — плагин сразу замолкает
  $effect(() => { void backend.recAllow(app.pluginsEnabled).catch(() => {}); });
  $effect(() => {
    app.start()
      .then(async () => {
        started = true;
        trackErrors();
        track('app_start', startProps());
        await ai.init();
        initAskGame();
        learn.init();
        inGameUpdateNotice();
        // Ночной экзамен помощника (только Dev) не закончен — продолжить после перезапуска.
        // Через минуту: к этому времени «Управление» уже знает, кто вошёл
        if (ai.exam.unfinished && ai.examOpts.resume) setTimeout(() => { if (learn.can('exam') && ai.ready) void ai.runExam(); }, 60_000);
        // Программа стояла до появления помощника: один раз предлагаем его настроить
        if (app.aiEnabled && !app.aiPaused && app.settings?.firstRunDone && !app.settings.aiSetupDone && !ai.ready) ai.setupOpen = true;
        else if (ai.ready) app.markAiSetupDone();
      })
      .catch((e) => { started = true; app.loaded = true; app.notify(String(e), 'error'); });
  });

  // Цены скупщиков для окон поверх игры: включены — качаем раз в час; выключили режим разработчика — убираем их окна
  $effect(() => {
    if (!started || !app.settings) return;
    if (app.buyersEnabled) untrack(() => prices.start());
    else if (app.pins.some((p) => p.kind === 'buyer')) void prices.stop();
  });

  $effect(() => { if (started) void backend.askPaused(app.aiPaused).catch(() => {}); });
  // Вопрос о статистике — один раз, после первого запуска и после окна настройки помощника
  /** Разрешал по старым условиям — показываем обновлённые (кто отказался, не спрашиваем) */
  const consentAgain = $derived(app.settings?.analytics === true && (app.settings.analyticsV ?? 0) < CONSENT_V);
  const consentOpen = $derived(started && !!app.settings?.firstRunDone && (app.settings.analytics == null || consentAgain) && !ai.setupOpen && !app.updateDialog);

  const startProps = () => ({
    section: app.section, laws: app.hasLaws ? 1 : 0,
    pins: app.pins.length, editor_key: app.editorKey === 'Alt+Shift+Z' ? 'default' : 'custom', hint: app.settings?.hint ?? '',
  });

  // Старые новости (закрепки 0.6, скупщики 0.7, ИИ 0.8) рассказывали о разделах большого окна — в Центре их нет.
  // Остаётся только гайд «Как работают окна поверх игры» по кнопке в настройках.
  function closeNews(result: string, step: number) {
    track('guide', { from: 'settings', result, step });
    app.guideOpen = false;
  }

  // Какими вкладками Центра пользуются — раз в день (только если игрок разрешил статистику)
  $effect(() => {
    if (!started || app.settings?.analytics !== true) return;
    const v = app.view.kind;
    if (v === 'changes') used('Обновления');
    else if (v === 'doc' || v === 'category') used(app.section === 'laws' ? 'Законы' : 'Правила');
    else if (v === 'buyers') used('Скупщики');
    else if (v === 'calc') used('Калькулятор');
    else if (v === 'ai') used('ИИ-помощник');
    else if (v === 'plugins') used('Плагины');
    else if (v === 'settings') used('Настройки');
    else if (v === 'admin') used('Управление');
  });

  const firstRun = $derived(started && app.settings && !app.settings.firstRunDone);

  // Плашка «Что нового» — один раз после обновления (новичкам не показываем: у них всё новое)
  let newsUnseen = $state(!newsSeen());
  $effect(() => { if (firstRun) { markNewsSeen(); newsUnseen = false; } });
  const newsOpen = $derived(started && newsUnseen && !!app.settings?.firstRunDone && !consentOpen && !ai.setupOpen && !app.updateDialog && !app.guideOpen);
  function closeUpdateNews(go: boolean) {
    markNewsSeen(); newsUnseen = false;
    track('news', { id: NEWS_ID, go: go ? 1 : 0 });
    if (go) app.view = { kind: 'events' };
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && app.guideOpen) app.guideOpen = false;
  }
</script>

<svelte:window onkeydown={onKeydown} onstorage={() => (newsUnseen = !newsSeen())} />

<div class="shell">
  {#if firstRun}
    <Wizard />
  {:else}
<<<<<<< ours
    <Center />
=======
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
                      {#if app.serverLoading}
                        <h1>Загружаем законы {app.serverName}…</h1>
                        <p>Скачиваем законы этого сервера — несколько секунд. Правила проекта уже работают.</p>
                      {:else}
                        <h1>Законы {app.serverName} скоро появятся</h1>
                        <p>Законы этого сервера ещё не добавлены в программу. Они скачаются сами, как только появятся. Правила проекта уже работают.</p>
                        <button class="btn" onclick={() => (app.pickServer = true)}>Сменить сервер</button>
                      {/if}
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
>>>>>>> theirs
  {/if}
  <UpdateDialog />
  {#if ai.setupOpen && !firstRun && app.aiEnabled}
    <div class="backdrop" transition:fade={{ duration: ms(160) }}>
      <div class="dialog" role="dialog" aria-modal="true" aria-label="Настройка ИИ-помощника" transition:scale={{ start: 0.96, duration: ms(220) }}>
        <AiSetup compact onDone={() => { ai.setupOpen = false; app.markAiSetupDone(); }} />
      </div>
    </div>
  {/if}
  {#if consentOpen}
    <div class="backdrop" transition:fade={{ duration: ms(160) }}>
      <div class="dialog consent-d" role="dialog" aria-modal="true" aria-label="Анонимная статистика" transition:scale={{ start: 0.96, duration: ms(220) }}>
        <Consent again={consentAgain} onDone={(ok) => { if (ok) track('app_start', startProps()); }} />
      </div>
    </div>
  {/if}
  {#if app.guideOpen}
    <div class="backdrop" transition:fade={{ duration: ms(160) }}>
      <div class="dialog wide" role="dialog" aria-modal="true" aria-label="Как работают пункты поверх игры" transition:scale={{ start: 0.96, duration: ms(220) }}>
        <News onDone={closeNews} />
      </div>
    </div>
  {/if}
  {#if newsOpen}<UpdateNews onClose={() => closeUpdateNews(false)} onGo={() => closeUpdateNews(true)} />{/if}
  {#if app.toast}
    {#key app.toast}
      <div class="toast" class:error={app.toast.tone === 'error'} role="status" in:fly={{ y: 12, duration: ms(220) }} out:fade={{ duration: ms(150) }}>
        <Icon name={app.toast.tone === 'error' ? 'alert' : 'check'} size={16} />{app.toast.text}
      </div>
    {/key}
  {/if}
</div>

<style>
  .shell { position: relative; height: 100%; display: flex; flex-direction: column; background: #0a0a0c; border: 1px solid rgba(255, 255, 255, 0.07); overflow: hidden; }
  .shell > :global(*) { flex: 1; min-height: 0; }
  .backdrop { position: absolute; inset: 0; z-index: 55; display: grid; place-items: center; padding: 16px; background: rgba(8, 9, 11, 0.62); backdrop-filter: blur(5px); overflow-y: auto; }
  .dialog.wide { max-width: 600px; }
  .dialog.consent-d { max-width: 700px; }
  /* Окна поверх программы — как её панели: фон окна, крупное скругление, мягкий жёлтый свет слева сверху (дизайн 30.11.2026) */
  .dialog { width: 100%; max-width: 520px; padding: 26px 28px 22px; border-radius: 20px; background: radial-gradient(520px 220px at 0% -20%, rgba(255, 195, 0, 0.12), transparent 70%), var(--bg); border: 1px solid var(--border-strong); box-shadow: 0 40px 100px rgba(0, 0, 0, 0.65); }
  .toast {
    position: absolute; left: 50%; bottom: 20px; translate: -50% 0; z-index: 60;
    display: flex; align-items: center; gap: 10px; max-width: calc(100% - 32px); padding: 11px 16px;
    border-radius: var(--radius); background: var(--surface-3); border: 1px solid var(--border-strong);
    box-shadow: 0 14px 36px rgba(0, 0, 0, 0.5); font-size: var(--fs-sm); font-weight: 600;
  }
  .toast :global(svg) { flex-shrink: 0; color: var(--success); }
  .toast.error { background: #3a2224; border-color: color-mix(in srgb, var(--danger-line) 45%, transparent); color: var(--danger); }
  .toast.error :global(svg) { color: var(--danger); }
</style>
