<script lang="ts">
  import { isNew } from '../../newmark.svelte';
  // Разделы меню в игре — в Центре (решение владельца 10.12.2026: «вернём функционал из игры в центр»):
  // Правила, Законы, Заработок (скупщики и калькулятор), ИИ-помощник. Те же компоненты, что в меню в игре.
  import GameDocs from '../game/GameDocs.svelte';
  import BuyersView from '../BuyersView.svelte';
  import CalcView from '../CalcView.svelte';
  import AdsView from '../AdsView.svelte';
  import AiPanel from '../AiPanel.svelte';
  import WikiView from '../WikiView.svelte';
  import EventsView from '../EventsView.svelte';
  import Icon from '../Icon.svelte';
  import ServerSwitch from '../ServerSwitch.svelte';
  import { app } from '../../state.svelte';
  import { ai } from '../../ai.svelte';

  let { kind }: { kind: 'rules' | 'laws' | 'earn' | 'ai' | 'wiki' | 'events' } = $props();
  let aiView = $state<'chat' | 'history'>('chat');
  // Открытая статья вики живёт в app.view — кнопка «назад» и переходы между вкладками её не теряют
  let wikiId = $state(app.view.kind === 'wiki' ? (app.view.article ?? '') : '');
  $effect(() => { if (kind === 'wiki' && app.view.kind === 'wiki' && (app.view.article ?? '') !== wikiId) app.view = { kind: 'wiki', article: wikiId || undefined }; });
  const earn = $derived(app.view.kind === 'ads' ? 'ads' : app.view.kind === 'calc' && app.calcEnabled ? 'calc' : 'buyers');

  const TITLE = { rules: 'Правила', laws: 'Законы', earn: 'Заработок', ai: 'ИИ-помощник', wiki: 'Вики', events: 'Мероприятия' } as const;
  const LEAD = {
    rules: 'Правила проекта NOVA с форума — поиск понимает сленг: «дм», «пг», номер пункта.',
    laws: 'Законы штата: «ук 12.1», «арест», «штраф за маску».',
    earn: 'Цены скупщиков с целями и учёт денег и склада.',
    wiki: 'Гайды, предметы, транспорт и каталоги с wiki.nova-rp.com.',
    events: 'Все мероприятия NOVA по вашим часам. Выберите, за сколько минут напомнить.',
    ai: 'Спросите своими словами — помощник ответит по правилам и законам с номерами пунктов.',
  } as const;
</script>

<header class="c-head" class:small={kind === 'wiki' || kind === 'events'}>
  <h1 class="c-h1">{kind === 'laws' && app.serverName ? `Законы ${app.serverName}` : TITLE[kind]}</h1>
  <p>{kind === 'ai' && app.aiPaused ? 'Временно недоступен.' : LEAD[kind]}</p>
  {#if kind === 'earn' && (app.buyersEnabled || app.calcEnabled)}
    <div class="c-seg" role="tablist" aria-label="Что показывать">
      <button role="tab" aria-selected={earn === 'buyers'} class:on={earn === 'buyers'} onclick={() => (app.view = { kind: 'buyers' })}>Скупщики</button>
      <button role="tab" aria-selected={earn === 'calc'} class:on={earn === 'calc'} onclick={() => (app.view = { kind: 'calc' })}>Учёт{#if isNew('calc')}<i class="new">NEW</i>{/if}</button>
      <button role="tab" aria-selected={earn === 'ads'} class:on={earn === 'ads'} onclick={() => (app.view = { kind: 'ads' })}>Объявления{#if isNew('ads')}<i class="new">NEW</i>{/if}</button>
    </div>
  {:else if kind === 'laws' && !app.needServer && !app.pickServer}
    <div class="srv"><ServerSwitch /></div>
  {:else if kind === 'ai' && ai.ready && !app.aiPaused}
    <div class="c-seg">
      <button class:on={aiView === 'chat'} onclick={() => (aiView = 'chat')}>Чат</button>
      <button class:on={aiView === 'history'} onclick={() => (aiView = 'history')}><Icon name="history" size={14} />История</button>
    </div>
  {/if}
</header>

<div class="panel" class:c-card={kind === 'ai'} class:flat={kind === 'wiki' || kind === 'events' || kind === 'earn'} class:docs={kind === 'rules' || kind === 'laws'} class:wide={kind === 'rules' || kind === 'laws' || kind === 'wiki' || kind === 'events'}>
  {#if kind === 'rules'}<GameDocs section="project" />
  {:else if kind === 'laws'}<GameDocs section="laws" />
  {:else if kind === 'events'}<EventsView />
  {:else if kind === 'wiki'}<WikiView bind:id={wikiId} />
  {:else if kind === 'earn'}
    {#if earn === 'ads'}<AdsView />{:else if earn === 'calc'}<CalcView />{:else}<div class="pad"><BuyersView /></div>{/if}
  {:else}
    <div class="ai"><AiPanel bind:view={aiView} go={(id) => { const s = id === 'laws' ? 'laws' : 'project'; app.section = s; app.open(app.mainDocId(s)); }} /></div>
  {/if}
</div>

<style>
  .srv { position: absolute; right: 56px; top: 50px; z-index: 2; }
  .new { margin-left: 6px; padding: 1px 6px; border-radius: 99px; font-style: normal; font-size: 10px; font-weight: 900; letter-spacing: 0.04em; background: var(--accent); color: var(--on-accent); vertical-align: 1px; }
  [aria-selected='true'] .new { background: var(--on-accent); color: var(--accent); }
  .panel { flex: 1; min-height: 0; margin: 0 56px 24px; display: flex; flex-direction: column; overflow: hidden; background: var(--c-card); }
  /* Вики — без отдельной рамки, прямо на странице Центра, как остальные разделы */
  .panel.flat { margin: 0 40px; background: transparent; border: 0; border-radius: 0; }
  .panel.flat :global(.bar) { padding-top: 0; }
  .panel.flat :global(.nw) { --w-card: var(--c-card); --w-muted: var(--c-card2); }
  /* У вики заголовок маленький — место отдаём плиткам и статьям */
  :global(.ctr) .c-head.small { height: auto; padding-top: 18px; padding-bottom: 14px; }
  :global(.ctr) .c-head.small .c-h1 { font-size: 26px; }
  :global(.ctr) .c-head.small p { margin-top: 4px; font-size: 13px; }
  .pad { flex: 1; min-height: 0; overflow-y: auto; padding: 8px 18px 18px; }
  .pad :global(.crumbs), .pad :global(h1) { display: none; }
  .pad :global(.buyers) { max-width: none; padding: 0; }
  .ai { flex: 1; min-height: 0; display: flex; justify-content: center; }
  .ai :global(aside.ai) { width: 100%; max-width: 900px; border: 0; background: transparent; }
  .ai :global(aside.ai:has(.ap)) { max-width: none; }
  .ai :global(aside.ai > header) { display: none; }
  .panel :global(.tree) { border-right-color: rgba(255, 255, 255, 0.06); }
  /* Правила и законы — во всю ширину окна, без рамки: список документов прижат к левому краю */
  .panel.docs { margin: 0; background: transparent; border-top: 1px solid rgba(255, 255, 255, 0.06); }
  .panel.docs :global(.tree) { width: 270px; background: #111113; }
  .panel.docs :global(.content) { padding: 0 16px 0 16px; }
  .panel.docs :global(article.doc) { padding: 22px 24px 64px; }
</style>
