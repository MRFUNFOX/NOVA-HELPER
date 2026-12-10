<script lang="ts">
  // «Плагины» в Центре (макет 28-shelf-release, утверждён 10.12.2026): вертикальные карточки-обложки.
  // К выпуску 0.9.14 только два плагина, оба «Скоро» (решение владельца: «заинтриговать»), и «Предложить плагин».
  import Icon from '../Icon.svelte';
  import { app } from '../../state.svelte';
  import rec from '../../../assets/center-cov-rec.svg';
  import doc from '../../../assets/center-cov-doc.svg';
  import add from '../../../assets/center-cov-add.svg';

  const PLUGINS = [
    { id: 'rec', name: 'Запись и откат', text: 'Последние 15 минут игры — одной клавишей', tag: 'Инструмент', cover: rec },
    { id: 'complaint', name: 'Помощник жалоб', text: 'Жалоба на форум по правилам и шанс', tag: 'Инструмент', cover: doc },
  ];
  function suggest() { app.centerPart = 'contact'; app.view = { kind: 'settings' }; }
</script>

<header class="c-head">
  <h1 class="c-h1">Плагины</h1>
  <p>Дополнительные возможности. Ставьте только то, что нужно.</p>
  <div class="c-seg" role="tablist" aria-label="Какие плагины показывать">
    <button role="tab" aria-selected="true" class="on">Все<em>{PLUGINS.length}</em></button>
    <button role="tab" aria-selected="false" disabled title="Пока ничего не установлено">Установленные</button>
  </div>
</header>

<div class="shelf">
  {#each PLUGINS as p (p.id)}
    <article class="c-card pc soon" aria-label="{p.name}: скоро">
      <span class="st"><i></i>Скоро</span>
      <div class="cv" style="background-image: url(&quot;{p.cover}&quot;)"></div>
      <div class="pi"><b>{p.name}</b><small>{p.text}</small><div class="meta"><span>{p.tag}</span></div></div>
    </article>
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
  .add { border-style: dashed; border-color: rgba(255, 255, 255, 0.12); background: transparent; cursor: pointer; }
  .add:hover { border-color: rgba(255, 195, 0, 0.45); }
  .combo { margin: auto 56px 24px; display: flex; align-items: center; gap: 12px; padding: 14px 18px; border-radius: 16px; border: 1px solid rgba(255, 195, 0, 0.3); background: rgba(255, 195, 0, 0.05); font-size: 13.5px; color: #d9d8dc; }
  .combo :global(svg) { color: var(--accent); flex: none; }
  .combo b { color: #fff; }
</style>
