<script lang="ts">
  // «Плагины» в Центре (макет 28-shelf-release, утверждён 10.12.2026): вертикальные карточки-обложки.
  // К выпуску 0.9.14 только два плагина, оба «Скоро» (решение владельца: «заинтриговать»), и «Предложить плагин».
  // «Запись и откат» — ставится отсюда (12.12.2026): «Установить» → «Открыть» (панель слева в игре, Alt+X).
  import Icon from '../Icon.svelte';
  import { app } from '../../state.svelte';
  import { backend, type RecState } from '../../backend';
  import rec from '../../../assets/center-cov-rec.svg';
  import doc from '../../../assets/center-cov-doc.svg';
  import add from '../../../assets/center-cov-add.svg';

  const PLUGINS = [
    { id: 'rec', name: 'Запись и откат', text: 'Последние 15 минут игры — одной клавишей', tag: 'Инструмент', cover: rec },
    { id: 'complaint', name: 'Помощник жалоб', text: 'Жалоба на форум по правилам и шанс', tag: 'Инструмент', cover: doc },
  ];
  function suggest() { app.centerPart = 'contact'; app.view = { kind: 'settings' }; }

  let rs = $state<RecState | null>(null);
  let prog = $state(0);
  let err = $state('');
  let ask = $state(false);
  $effect(() => {
    void backend.recState().then((s) => (rs = s)).catch(() => {});
    const offs = [
      backend.on('rec-state', (p) => (rs = p as RecState)),
      backend.on('rec-install', (p) => { const [d, t] = p as [number, number]; prog = t ? d / t : 0; }),
    ];
    return () => offs.forEach((o) => void o.then((f) => f()));
  });
  async function install() {
    err = ''; prog = 0;
    try { rs = await backend.recInstall(); } catch (e) { err = String(e); rs = await backend.recState(); }
  }
  async function remove() {
    ask = false; err = '';
    try { rs = await backend.recRemove(); } catch (e) { err = String(e); }
  }
  const installed = $derived(PLUGINS.filter((p) => p.id === 'rec' && rs?.installed).length);
</script>

<header class="c-head">
  <h1 class="c-h1">Плагины</h1>
  <p>Дополнительные возможности. Ставьте только то, что нужно.</p>
  <div class="c-seg" role="tablist" aria-label="Какие плагины показывать">
    <button role="tab" aria-selected="true" class="on">Все<em>{PLUGINS.length}</em></button>
    <button role="tab" aria-selected="false" disabled title={installed ? 'Скоро' : 'Пока ничего не установлено'}>Установленные{#if installed}<em>{installed}</em>{/if}</button>
  </div>
</header>

<div class="shelf">
  {#each PLUGINS as p (p.id)}
    <!-- «Запись и откат» доступна команде (вошли в «Управление») и в режиме разработчика; остальным — «Скоро» (решение владельца 17.12.2026) -->
    {#if p.id === 'rec' && rs && !app.pluginsEnabled && rs.installed}
      <!-- Стоит, но доступа нет (вышел из команды): плагин не работает, можно только удалить -->
      <article class="c-card pc soon" aria-label="{p.name}: нет доступа">
        <span class="st"><i></i>Нет доступа</span>
        <div class="cv" style="background-image: url(&quot;{p.cover}&quot;)"></div>
        <div class="pi">
          <b>{p.name}</b><small>Пока доступен только команде. Плагин выключен.</small>
          <div class="acts">{#if ask}<button class="del" onclick={remove}>Удалить?</button>{:else}<button class="ghost wide" onclick={() => (ask = true)}>Удалить</button>{/if}</div>
          {#if err}<small class="err">{err}</small>{/if}
        </div>
      </article>
    {:else if p.id === 'rec' && rs && app.pluginsEnabled}
      <article class="c-card pc" aria-label="{p.name}: {rs.installed ? 'установлен' : 'доступен'}">
        <span class="st" class:ok={rs.installed} class:av={!rs.installed}><i></i>{rs.installed ? (rs.recording ? 'Идёт запись' : rs.replayOn ? 'Откат включён' : 'Установлен') : 'Доступно'}</span>
        <div class="cv" style="background-image: url(&quot;{p.cover}&quot;)"></div>
        <div class="pi">
          <b>{p.name}</b><small>{p.text}</small>
          {#if rs.installing}
            <div class="bar"><i style="width: {Math.round(prog * 100)}%"></i></div>
            <small>Скачиваю… {Math.round(prog * 100)}% из 58 МБ</small>
          {:else if rs.installed}
            <small class="keys">Панель в игре: <kbd>{rs.keys[3]}</kbd></small>
            <div class="acts">
              <button class="go" onclick={() => backend.recAction('panel')}>Открыть</button>
              {#if ask}
                <button class="del" onclick={remove}>Удалить?</button>
              {:else}
                <button class="ghost" aria-label="Удалить плагин" title="Удалить" onclick={() => (ask = true)}><Icon name="close" size={16} /></button>
              {/if}
            </div>
          {:else}
            <div class="acts"><button class="go" onclick={install}>Установить</button><span class="sz">58 МБ</span></div>
          {/if}
          {#if err}<small class="err">{err}</small>{/if}
        </div>
      </article>
    {:else}
      <article class="c-card pc soon" aria-label="{p.name}: скоро">
        <span class="st"><i></i>Скоро</span>
        <div class="cv" style="background-image: url(&quot;{p.cover}&quot;)"></div>
        <div class="pi"><b>{p.name}</b><small>{p.text}</small><div class="meta"><span>{p.tag}</span></div></div>
      </article>
    {/if}
  {/each}
  <button class="c-card pc add" onclick={suggest}>
    <span class="st"><i></i>Идея</span>
    <div class="cv" style="background-image: url(&quot;{add}&quot;)"></div>
    <div class="pi"><b>Предложить плагин</b><small>Есть идея? Напишите автору</small></div>
  </button>
</div>

<div class="combo"><Icon name="layers" size={18} /><span><b>Запись и откат + Помощник жалоб</b> будут работать вместе: сохранил откат — и сразу «Подать жалобу».</span></div>

<style>
  .c-seg button:disabled { cursor: default; opacity: 0.6; }
  .shelf { display: grid; grid-template-columns: repeat(auto-fill, minmax(176px, 1fr)); gap: 16px; padding: 4px 56px 20px; align-content: start; }
  .pc { position: relative; display: flex; flex-direction: column; overflow: hidden; padding: 0; text-align: left; font: inherit; color: inherit; max-width: 230px; }
  .cv { height: 230px; background-size: cover; background-position: center; border-bottom: 1px solid rgba(255, 255, 255, 0.05); }
  .soon .cv { filter: saturate(0.3) brightness(0.85); }
  .st { position: absolute; left: 10px; top: 10px; z-index: 2; height: 24px; padding: 0 10px; border-radius: 999px; display: flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 800; background: rgba(30, 30, 34, 0.8); color: rgba(255, 255, 255, 0.75); backdrop-filter: blur(8px); }
  .st i { width: 6px; height: 6px; border-radius: 50%; background: #8a8a94; }
  .pi { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 4px; flex: 1; }
  .pi b { font-size: 15px; }
  .pi small { color: var(--c-mute); font-size: 12.5px; line-height: 1.4; }
  .meta { margin-top: auto; padding-top: 8px; display: flex; gap: 6px; }
  .meta span { font-size: 11.5px; font-weight: 700; padding: 3px 9px; border-radius: 999px; background: var(--c-card2); color: rgba(255, 255, 255, 0.7); }
  .st.av i { background: var(--accent); }
  .st.ok i { background: #3ecf72; }
  .acts { margin-top: auto; padding-top: 10px; display: flex; align-items: center; gap: 8px; }
  .acts button { height: 32px; border-radius: 999px; font: inherit; font-size: 13px; font-weight: 800; cursor: pointer; border: 0; }
  .go { padding: 0 16px; background: var(--accent); color: #141414; }
  .go:hover { filter: brightness(1.08); }
  .ghost { width: 32px; display: grid; place-items: center; background: var(--c-card2); color: rgba(255, 255, 255, 0.7); }
  .ghost:hover { color: #ff6b6f; }
  .ghost.wide { width: auto; padding: 0 14px; font-weight: 700; }
  .del { padding: 0 14px; background: rgba(255, 90, 95, 0.16); color: #ff6b6f; }
  .sz { font-size: 12px; color: var(--c-mute); white-space: nowrap; }
  .keys kbd { font: inherit; font-weight: 800; color: #fff; padding: 1px 6px; border-radius: 6px; background: var(--c-card2); }
  .bar { margin-top: 10px; height: 4px; border-radius: 2px; background: var(--c-card2); overflow: hidden; }
  .bar i { display: block; height: 100%; background: var(--accent); transition: width 0.2s; }
  .err { color: #ff8a8d !important; }
  .add { border-style: dashed; border-color: rgba(255, 255, 255, 0.12); background: transparent; cursor: pointer; }
  .add:hover { border-color: rgba(255, 195, 0, 0.45); }
  .combo { margin: auto 56px 24px; display: flex; align-items: center; gap: 12px; padding: 14px 18px; border-radius: 16px; border: 1px solid rgba(255, 195, 0, 0.3); background: rgba(255, 195, 0, 0.05); font-size: 13.5px; color: #d9d8dc; }
  .combo :global(svg) { color: var(--accent); flex: none; }
  .combo b { color: #fff; }
</style>
