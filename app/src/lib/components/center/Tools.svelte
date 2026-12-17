<script lang="ts">
  // Разделы меню в игре — в Центре (решение владельца 10.12.2026: «вернём функционал из игры в центр»):
  // Правила, Законы, Заработок (скупщики и калькулятор), ИИ-помощник. Те же компоненты, что в меню в игре.
  import GameDocs from '../game/GameDocs.svelte';
  import BuyersView from '../BuyersView.svelte';
  import CalcView from '../CalcView.svelte';
  import AiPanel from '../AiPanel.svelte';
  import WikiView from '../WikiView.svelte';
  import Icon from '../Icon.svelte';
  import { app } from '../../state.svelte';
  import { ai } from '../../ai.svelte';

  let { kind }: { kind: 'rules' | 'laws' | 'earn' | 'ai' | 'wiki' } = $props();
  let aiView = $state<'chat' | 'history'>('chat');
  // Открытая статья вики живёт в app.view — кнопка «назад» и переходы между вкладками её не теряют
  let wikiId = $state(app.view.kind === 'wiki' ? (app.view.article ?? '') : '');
  $effect(() => { if (kind === 'wiki' && app.view.kind === 'wiki' && (app.view.article ?? '') !== wikiId) app.view = { kind: 'wiki', article: wikiId || undefined }; });
  const earn = $derived(app.view.kind === 'calc' && app.calcEnabled ? 'calc' : 'buyers');

  const TITLE = { rules: 'Правила', laws: 'Законы', earn: 'Заработок', ai: 'ИИ-помощник', wiki: 'Вики' } as const;
  const LEAD = {
    rules: 'Правила проекта NOVA с форума — поиск понимает сленг: «дм», «пг», номер пункта.',
    laws: 'Законы штата: «ук 12.1», «арест», «штраф за маску».',
    earn: 'Цены скупщиков с целями и учёт дохода и расходов.',
    wiki: 'Гайды, предметы, транспорт и каталоги с wiki.nova-rp.com.',
    ai: 'Спросите своими словами — помощник ответит по правилам и законам с номерами пунктов.',
  } as const;
</script>

<header class="c-head" class:small={kind === 'wiki'}>
  <h1 class="c-h1">{kind === 'laws' && app.serverName ? `Законы ${app.serverName}` : TITLE[kind]}</h1>
  <p>{LEAD[kind]}</p>
  {#if kind === 'earn' && app.buyersEnabled && app.calcEnabled}
    <div class="c-seg" role="tablist" aria-label="Что показывать">
      <button role="tab" aria-selected={earn === 'buyers'} class:on={earn === 'buyers'} onclick={() => (app.view = { kind: 'buyers' })}>Скупщики</button>
      <button role="tab" aria-selected={earn === 'calc'} class:on={earn === 'calc'} onclick={() => (app.view = { kind: 'calc' })}>Калькулятор</button>
    </div>
  {:else if kind === 'ai' && ai.ready}
    <div class="c-seg">
      <button class:on={aiView === 'chat'} onclick={() => (aiView = 'chat')}>Чат</button>
      <button class:on={aiView === 'history'} onclick={() => (aiView = 'history')}><Icon name="history" size={14} />История</button>
    </div>
  {/if}
</header>

<div class="panel" class:c-card={kind !== 'wiki' && kind !== 'earn'} class:flat={kind === 'wiki' || kind === 'earn'} class:wide={kind === 'rules' || kind === 'laws' || kind === 'wiki'}>
  {#if kind === 'rules'}<GameDocs section="project" />
  {:else if kind === 'laws'}<GameDocs section="laws" />
  {:else if kind === 'wiki'}<WikiView bind:id={wikiId} />
  {:else if kind === 'earn'}
    {#if earn === 'calc'}<CalcView />{:else}<div class="pad"><BuyersView /></div>{/if}
  {:else}
    <div class="ai"><AiPanel bind:view={aiView} /></div>
  {/if}
</div>

<style>
  .panel { flex: 1; min-height: 0; margin: 0 56px 24px; display: flex; flex-direction: column; overflow: hidden; background: var(--c-card); }
  /* Вики — без отдельной рамки, прямо на странице Центра, как остальные разделы */
  .panel.flat { margin: 0 40px; background: transparent; border: 0; border-radius: 0; }
  .panel.flat :global(.bar) { padding-top: 0; }
  .panel.flat :global(.nw) { --w-card: var(--c-card); --w-muted: var(--c-card2); }
  /* Заработок в Центре — плашки как на главной вики: тёмные карточки с большим радиусом, без рамок */
  .panel.flat :global(.calc) { width: 100%; max-width: 1000px; margin: 0 auto; }
  .panel.flat :global(.calc .top) { padding: 0 16px; }
  .panel.flat :global(.calc .scroll) { padding: 0 16px 24px; }
  /* Узор треугольниками, как на плитках вики: ровная сетка, тает из правого верхнего угла к левому нижнему */
  .panel.flat :global(.calc .hero) { position: relative; isolation: isolate; padding: 20px 22px; border-radius: 24px; background: var(--c-card); overflow: hidden; }
  .panel.flat :global(.calc :is(.hero, .dhead, .chart)::before) { content: ''; position: absolute; inset: 0; z-index: -1; pointer-events: none; background: url('../../../assets/wiki-tri.svg') right top / 30px 26px repeat; opacity: 0.07; -webkit-mask-image: linear-gradient(225deg, #000 0%, rgb(0 0 0 / 0.5) 25%, transparent 55%); mask-image: linear-gradient(225deg, #000 0%, rgb(0 0 0 / 0.5) 25%, transparent 55%); }
  .panel.flat :global(.calc :is(.dhead, .chart)) { position: relative; isolation: isolate; }
  .panel.flat :global(.calc .hero .seg), .panel.flat :global(.calc .hero .bal) { background: var(--c-card2); }
  .panel.flat :global(.calc .hero .pbtn) { border: 0; border-radius: 99px; background: var(--c-card2); padding-right: 14px; }
  .panel.flat :global(.calc .hero .av) { border-radius: 99px; }
  .panel.flat :global(.calc .hero .seg) { border-radius: 99px; }
  .panel.flat :global(.calc .hero .chip) { border-radius: 99px; }
  .panel.flat :global(.calc .hero .chip.on) { background: #fff; color: #111; }
  .panel.flat :global(.calc .hero .bal) { border-radius: 14px; }
  .panel.flat :global(.calc .add) { height: 52px; border: 0; border-radius: 99px; background: var(--accent); color: var(--on-accent); }
  .panel.flat :global(.calc .add:hover) { filter: brightness(1.08); background: var(--accent); }
  .panel.flat :global(.calc .tabs) { gap: 6px; margin-top: 14px; border: 0; }
  .panel.flat :global(.calc .tab) { flex: none; height: 34px; padding: 0 16px; border: 0; border-radius: 99px; background: var(--c-card); }
  .panel.flat :global(.calc .tab.on) { background: #fff; color: #111; }
  .panel.flat :global(.calc .dcard), .panel.flat :global(.calc .chart) { border: 0; border-radius: 20px; background: var(--c-card); }
  .panel.flat :global(.calc .dhead), .panel.flat :global(.calc .rec + .rec) { border-color: var(--c-line); }
  .panel.flat :global(.calc .rec:hover) { background: var(--c-card2); }
  .panel.flat :global(.calc .ico.pic) { background: var(--c-card2); border-radius: 14px; }
  .panel.flat :global(.calc .ico) { border-radius: 14px; }
  /* Новая запись — это та же страница, а не окно поверх: фон страницы, поля плашками */
  .panel.flat :global(.calc .sheet) { background: var(--c-bg); }
  .panel.flat :global(.calc .sheet .shead) { padding: 0 16px; }
  .panel.flat :global(.calc .sheet .scroll) { padding: 10px 16px 14px; }
  .panel.flat :global(.calc .sheet .foot) { padding: 12px 16px 18px; border: 0; }
  .panel.flat :global(.calc .sheet .sw) { border-radius: 99px; background: var(--c-card); }
  .panel.flat :global(.calc .sheet .sw button) { border-radius: 99px; }
  .panel.flat :global(.calc .sheet :is(.mbox, .hints, .pk)) { border-radius: 20px; background: var(--c-card); border-color: transparent; }
  .panel.flat :global(.calc .sheet .pk) { border-color: var(--accent); }
  .panel.flat :global(.calc .sheet .txt) { height: 46px; border-radius: 99px; padding: 0 18px; background: var(--c-card); border-color: transparent; }
  .panel.flat :global(.calc .sheet .txt:focus) { border-color: var(--accent); }
  .panel.flat :global(.calc .sheet .catbtn) { border-radius: 99px; background: var(--c-card); }
  .panel.flat :global(.calc .sheet .quick button), .panel.flat :global(.calc .sheet .recent button) { border: 0; border-radius: 99px; background: var(--c-card); }
  .panel.flat :global(.calc .sheet .cat) { height: 72px; border: 0; border-radius: 20px; background: var(--c-card); }
  .panel.flat :global(.calc .sheet .cat.on) { outline: 1.5px solid currentColor; }
  .panel.flat :global(.calc .sheet .go), .panel.flat :global(.calc .sheet .ghost) { border-radius: 99px; }
  .panel.flat :global(.calc .sheet .ghost) { border: 0; background: var(--c-card); }
  /* У вики заголовок маленький — место отдаём плиткам и статьям */
  :global(.ctr) .c-head.small { height: auto; padding-top: 18px; padding-bottom: 14px; }
  :global(.ctr) .c-head.small .c-h1 { font-size: 26px; }
  :global(.ctr) .c-head.small p { margin-top: 4px; font-size: 13px; }
  .pad { flex: 1; min-height: 0; overflow-y: auto; padding: 8px 18px 18px; }
  .pad :global(.crumbs), .pad :global(h1) { display: none; }
  .pad :global(.buyers) { max-width: none; padding: 0; }
  .ai { flex: 1; min-height: 0; display: flex; justify-content: center; }
  .ai :global(aside.ai) { width: 100%; max-width: 900px; border: 0; background: transparent; }
  .ai :global(aside.ai > header) { display: none; }
  .panel :global(.tree) { border-right-color: rgba(255, 255, 255, 0.06); }
  .panel :global(.doc) { max-width: 900px; }
</style>
