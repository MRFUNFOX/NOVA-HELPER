<script lang="ts">
  import { fly } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import Logo from './Logo.svelte';
  import TitleBar from './TitleBar.svelte';
  import { ai } from '../ai.svelte';
  import HotkeyField from './HotkeyField.svelte';
  import AiSetup from './AiSetup.svelte';
  import { app } from '../state.svelte';
  import { backend } from '../backend';
  import { keys, pretty } from '../hotkey';
  import { enter } from '../motion';

  let step = $state(0);
  let download = $state<'idle' | 'loading' | 'done' | 'error'>(app.ready ? 'done' : 'idle');
  let error = $state('');
  // Шаг «ИИ-помощник» — только когда помощник открыт игрокам (или включён режим разработчика)
  /** Пока помощник на технических работах, его шаг пропускаем: настройку предложим, когда вернётся */
  const withAi = $derived(app.aiEnabled && !app.aiPaused);
  const STEPS = $derived(withAi ? ['Знакомство', 'Режим игры', 'Клавиша', 'ИИ-помощник', 'Готово'] : ['Знакомство', 'Режим игры', 'Клавиша', 'Готово']);
  /** Номер шага в полоске сверху (без ИИ последний шаг — третий, а не четвёртый) */
  const shown = $derived(withAi || step < 4 ? step : 3);

  async function fetchRules() {
    if (download === 'loading' || download === 'done') return;
    download = 'loading';
    error = '';
    const ok = await app.applyUpdate(false);
    download = ok ? 'done' : 'error';
    if (!ok) error = app.updateError;
  }

  // Правила начинают качаться сразу — пока человек читает шаги, они уже загрузятся
  $effect(() => { if (!app.ready) fetchRules(); });

  async function finish() {
    await backend.finishFirstRun();
    if (app.settings) app.settings = { ...app.settings, firstRunDone: true };
    await app.markAiSetupDone();
    app.view = app.center ? { kind: 'home' } : { kind: 'doc', docId: app.mainDocId() };
  }
</script>

<!-- Первый запуск — как сама программа: слева знак и шаги, справа шаг и кнопки внизу (дизайн 30.11.2026) -->
<div class="wizard" role="dialog" aria-modal="true" aria-label="Первый запуск NOVA HELPER">
  <aside class="side" data-tauri-drag-region>
    <div class="brand" data-tauri-drag-region><Logo size={24} /><span class="name wordmark" data-tauri-drag-region>NOVA <span class="tag">HELPER</span></span></div>
    <ol class="steps" aria-label="Шаги настройки">
      {#each STEPS as s, i (s)}
        <li class:done={i < shown} class:current={i === shown} aria-current={i === shown ? 'step' : undefined}>
          <span class="n">{#if i < shown}<Icon name="check" size={14} />{:else}{i + 1}{/if}</span>{s}
        </li>
      {/each}
    </ol>
    <p class="foot"><Icon name="info" size={16} /><span>Настройка займёт около минуты. Всё можно поменять потом в Настройках.</span></p>
  </aside>

  <div class="main">
    <TitleBar wizard />
    {#key step}
    <div class="content" in:fly={enter}>
      {#if step === 0}
        <p class="kicker">Шаг 1 из {STEPS.length}</p>
        <h1>Правила NOVA RP —<br />не сворачивая игру</h1>
        <p class="lead">Нажали клавишу — поверх игры открылись правила. Нашли пункт, нажали ещё раз — окно спряталось, вы снова в игре.</p>
        <div class="tiles">
          <div class="tile"><span class="ti"><Icon name="search" size={18} /></span><b>Понимает сленг</b><span>«дм», «пг», «рк» или просто номер пункта — «4.1»</span></div>
          <div class="tile"><span class="ti"><Icon name="gavel" size={18} /></span><b>Наказание сразу видно</b><span>У каждого пункта. Перманентная блокировка — красным</span></div>
          <div class="tile"><span class="ti"><Icon name="refresh" size={18} /></span><b>Правила всегда свежие</b><span>Программа сама сверяется с форумом и обновляет их</span></div>
        </div>

      {:else if step === 1}
        <p class="kicker">Шаг 2 из {STEPS.length}</p>
        <h1>Переключите игру<br />в режим «Без рамки»</h1>
        <p class="lead">Иначе окно программы не сможет появиться поверх игры — так устроена Windows, это не ошибка.</p>
        <div class="gfx" aria-hidden="true">
          <div class="row head">GTA V → Настройки → Графика</div>
          <div class="row"><span>Разрешение экрана</span><span>1920 × 1080</span></div>
          <div class="row hl"><span>Режим экрана</span><b>‹ Без рамки ›</b></div>
          <div class="row"><span>Вертикальная синхронизация</span><span>Выкл.</span></div>
        </div>
        <p class="path">В игре: <kbd>Esc</kbd> → Настройки → Графика → Режим экрана → «Без рамки» (или «Оконный»). Можно и позже — программа подождёт.</p>

      {:else if step === 2}
        <p class="kicker">Шаг 3 из {STEPS.length}</p>
        <h1>Клавиша вызова</h1>
        <p class="lead">По этой клавише окно появится в игре и спрячется обратно. Подойдёт любая, которая не нужна в игре.</p>
        <div class="hot"><HotkeyField /></div>
        {#if backend.isTauri}
          <p class="try"><Icon name="keyboard" size={16} /> Попробуйте прямо сейчас: нажмите <b>{pretty(app.settings?.hotkey ?? '')}</b> — окно спрячется, нажмите ещё раз — вернётся.</p>
        {:else}
          <p class="note">Одна клавиша без Alt и Ctrl будет срабатывать и в игре, и в чате — лучше сочетание.</p>
        {/if}

      {:else if step === 3}
        <p class="kicker">Шаг 4 из {STEPS.length}</p>
        <div class="ai"><AiSetup onDone={() => (step = 4)} /></div>

      {:else}
        <div class="done-mark" class:wait={download !== 'done'}>
          {#if download === 'done'}<Icon name="check" size={36} />{:else if download === 'error'}<Icon name="alert" size={32} />{:else}<span class="spinner" aria-hidden="true"></span>{/if}
        </div>
        <h1>{download === 'done' ? 'Всё готово' : download === 'error' ? 'Не загрузились правила' : 'Почти готово'}</h1>
        <p class="lead">{download === 'done' ? 'Зайдите в игру и нажмите клавишу — правила появятся поверх неё.' : download === 'error' ? `${error} Проверьте интернет и попробуйте снова.` : 'Загружаю правила с сервера — это несколько секунд.'}</p>
        {#if download === 'error'}<button class="btn" onclick={() => { download = 'idle'; fetchRules(); }}><Icon name="refresh" size={16} />Попробовать снова</button>{/if}
        <div class="summary">
          <div class="r"><span class="ri"><Icon name="keyboard" size={17} /></span>Клавиша вызова<span class="v">{#each keys(app.settings?.hotkey ?? '') as k, i (i)}{#if i}+{/if}<kbd>{k}</kbd>{/each}</span></div>
          <div class="r"><span class="ri"><Icon name="book" size={17} /></span>Правила<span class="v">{#if download === 'done'}<span class="ok"><Icon name="check" size={15} />{app.db.docs.length} документов, работают и без интернета</span>{:else}Загружаются…{/if}</span></div>
          {#if withAi}
            <div class="r"><span class="ri"><Icon name="spark" size={17} /></span>ИИ-помощник<span class="v">{#if ai.ready}<span class="ok"><Icon name="check" size={15} />Подключён · {ai.status?.provider}</span>{:else}Не подключён — можно позже{/if}</span></div>
          {/if}
        </div>
        <p class="note">Справа внизу экрана будет маленькая подсказка с клавишей — её можно выключить в Настройках.</p>
      {/if}
    </div>
    {/key}

    <div class="bar">
      {#if step === 0}
        <span class="hint">Без регистрации и паролей</span>
        <span class="sp"></span>
        <button class="btn primary" onclick={() => (step = 1)}>Начать настройку <Icon name="chevron" size={16} /></button>
      {:else}
        <button class="btn ghost" onclick={() => (step = step === 4 ? (withAi ? 3 : 2) : step - 1)}>Назад</button>
        <span class="sp"></span>
        {#if step === 1}<button class="btn primary" onclick={() => (step = 2)}>Готово, дальше <Icon name="chevron" size={16} /></button>
        {:else if step === 2}<button class="btn primary" onclick={() => (step = withAi ? 3 : 4)}>Дальше <Icon name="chevron" size={16} /></button>
        {:else if step === 4}<button class="btn primary" onclick={finish} disabled={download !== 'done'}>Открыть правила <Icon name="chevron" size={16} /></button>{/if}
      {/if}
    </div>
  </div>
</div>

<style>
  .wizard { flex: 1; min-width: 0; display: flex; gap: 10px; }
  /* Панели — как меню и содержимое программы */
  .side, .main { background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: 0 18px 50px rgba(0, 0, 0, 0.5); overflow: hidden; }
  .side { width: 280px; flex-shrink: 0; display: flex; flex-direction: column; padding: 0 16px 16px; }
  .brand { height: var(--topbar); display: flex; align-items: center; gap: 8px; padding: 0 2px; }
  .name { font-size: 16px; }
  .steps { margin: 18px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; }
  .steps li { position: relative; display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 12px; border-radius: 12px; border: 1px solid transparent; color: var(--text-muted); font-weight: 600; font-size: var(--fs-sm); }
  .steps .n { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; border: 1.5px solid var(--border-strong); font-size: var(--fs-xs); font-weight: 800; flex-shrink: 0; }
  .steps li.done { color: var(--text-dim); }
  .steps li.done .n { background: var(--accent-tint); border-color: var(--accent-line); color: var(--accent); }
  .steps li.current { color: var(--text); background: linear-gradient(90deg, rgba(255, 195, 0, 0.16), rgba(255, 195, 0, 0.05)); border-color: rgba(255, 195, 0, 0.22); }
  .steps li.current::before { content: ''; position: absolute; left: -1px; top: 24%; bottom: 24%; width: 3px; border-radius: 3px; background: var(--accent); box-shadow: 0 0 14px 2px rgba(255, 195, 0, 0.5); }
  .steps li.current .n { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .foot { margin: auto 0 0; display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; border-radius: 12px; background: var(--surface); border: 1px solid var(--border); color: var(--text-dim); font-size: var(--fs-xs); line-height: 1.5; }
  .foot :global(svg) { flex-shrink: 0; color: var(--accent); margin-top: 1px; }

  .main { flex: 1; min-width: 0; display: flex; flex-direction: column; position: relative; background-image: radial-gradient(900px 320px at 30% -12%, rgba(255, 195, 0, 0.07), transparent 70%); }
  .content { flex: 1; overflow-y: auto; padding: 18px 56px 24px; max-width: 820px; }
  .kicker { margin: 0 0 10px; color: var(--text-muted); font-size: var(--fs-sm); font-weight: 700; }
  h1 { margin: 0 0 12px; font-size: 30px; font-weight: 800; line-height: 1.15; letter-spacing: -0.02em; }
  .lead { margin: 0 0 26px; max-width: 600px; color: var(--text-dim); font-size: var(--fs-md); line-height: 1.55; }
  .note { margin: 16px 0 0; color: var(--text-muted); font-size: var(--fs-sm); }
  kbd { display: inline-grid; place-items: center; min-width: 26px; height: 26px; padding: 0 8px; border-radius: 7px; background: var(--surface-3); border: 1px solid var(--border-strong); border-bottom-width: 2px; font: 700 12.5px var(--font); color: var(--text); }

  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }
  .tile { padding: 18px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); }
  .tile .ti { display: grid; place-items: center; width: 38px; height: 38px; margin-bottom: 14px; border-radius: 11px; background: var(--accent-tint); color: var(--accent); }
  .tile b { display: block; margin-bottom: 4px; font-size: var(--fs-md); }
  .tile span:last-child { color: var(--text-dim); font-size: var(--fs-sm); line-height: 1.5; }

  .gfx { max-width: 560px; border-radius: 14px; border: 1px solid var(--border); background: #121316; overflow: hidden; font-size: var(--fs-sm); }
  .gfx .row { display: flex; justify-content: space-between; padding: 12px 16px; border-top: 1px solid #1f2024; color: var(--text-dim); }
  .gfx .head { border-top: 0; color: var(--text-muted); font-size: var(--fs-xs); font-weight: 700; }
  .gfx .hl { background: linear-gradient(90deg, rgba(255, 195, 0, 0.16), rgba(255, 195, 0, 0.04)); box-shadow: inset 3px 0 0 var(--accent); color: var(--text); }
  .gfx .hl b { color: var(--accent); }
  .path { margin: 16px 0 0; color: var(--text-dim); font-size: var(--fs-sm); line-height: 2; }

  /* Клавиша — крупные клавиши, как на клавиатуре */
  .hot { max-width: 520px; }
  .hot :global(.keys) { min-height: 104px; padding: 0 18px; gap: 14px; border-radius: 18px; background: #141518; }
  .hot :global(.keys kbd) { min-width: 84px; height: 80px; padding: 0 20px; display: inline-grid; place-items: center; border-radius: 16px; background: linear-gradient(180deg, #2c2d33, #222328); border: 1px solid #3a3c42; border-bottom: 6px solid #15161a; font: 800 26px var(--font); color: var(--text); box-shadow: 0 14px 36px -18px rgba(0, 0, 0, 0.8); }
  .hot :global(.keys kbd:last-of-type) { color: var(--accent); border-color: rgba(255, 195, 0, 0.5); border-bottom-color: #7a5c00; }
  .hot :global(.keys .plus) { font-size: 24px; font-weight: 300; }
  .try { display: flex; gap: 8px; align-items: flex-start; max-width: 520px; margin: 16px 0 0; padding: 10px 12px; border-radius: var(--radius); background: var(--surface); border: 1px solid var(--border); color: var(--text-dim); font-size: var(--fs-sm); }
  .try :global(svg) { flex-shrink: 0; margin-top: 2px; color: var(--accent); }
  .try b { color: var(--text); }

  .ai { max-width: 620px; }

  .done-mark { display: grid; place-items: center; width: 80px; height: 80px; margin-bottom: 22px; border-radius: 24px; background: var(--accent-tint); border: 1px solid var(--accent-line); color: var(--accent); box-shadow: 0 20px 60px -20px rgba(255, 195, 0, 0.6); }
  .done-mark.wait { box-shadow: none; }
  .summary { max-width: 580px; margin-top: 18px; border-radius: 14px; border: 1px solid var(--border); background: var(--surface); }
  .summary .r { display: flex; align-items: center; gap: 12px; padding: 13px 16px; border-top: 1px solid var(--border); font-size: var(--fs-sm); }
  .summary .r:first-child { border-top: 0; }
  .summary .ri { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 9px; background: var(--surface-2); color: var(--text-dim); flex-shrink: 0; }
  .summary .v { margin-left: auto; display: flex; align-items: center; gap: 6px; color: var(--text-dim); text-align: right; }
  .ok { display: inline-flex; align-items: center; gap: 6px; color: var(--success); }
  .spinner { width: 30px; height: 30px; border-radius: 50%; border: 3px solid var(--surface-3); border-top-color: var(--accent); animation: spin 0.8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }

  .bar { display: flex; align-items: center; gap: 10px; padding: 16px 24px; border-top: 1px solid var(--border); }
  .bar .sp { flex: 1; }
  .bar .hint { color: var(--text-muted); font-size: var(--fs-sm); }
  .bar .btn { height: 42px; padding: 0 20px; }
  .bar .btn.primary { box-shadow: 0 10px 28px -12px rgba(255, 195, 0, 0.8); }

  @media (max-width: 760px) {
    .side { display: none; }
    .content { padding: 16px 22px 20px; }
    h1 { font-size: 24px; }
  }
</style>
