<script lang="ts">
  // «Управление» в Центре (макет 32-admin, утверждён 10.12.2026): разделы слева, справа — содержимое раздела.
  // Видно только команде (щит вверху появляется после входа кодом). Работа — та же, что в AdminView.
  import Icon from '../Icon.svelte';
  import AdminView from '../AdminView.svelte';
  import { app } from '../../state.svelte';
  import { backend } from '../../backend';
  import { learn } from '../../learn.svelte';
  import { ai } from '../../ai.svelte';
  import type { IconName } from '../Icon.svelte';

  type Tab = 'queue' | 'notes' | 'team' | 'log' | 'exam' | 'overview' | 'online' | 'events';
  let tab = $state<Tab>('queue');
  const main: [Tab, string, IconName][] = [['queue', 'Проверка', 'scale'], ['notes', 'Принятые', 'check']];
  const dev: [Tab, string, IconName][] = [['events', 'Мероприятия', 'calendar'], ['team', 'Команда', 'users'], ['log', 'Журнал', 'scroll'], ['exam', 'Экзамен', 'idcheck']];
  const PERM_OF = { queue: 'queue', notes: 'notes', team: 'queue', events: 'queue', log: 'log', exam: 'exam', overview: 'stats', online: 'online' } as const;
  $effect(() => { if (!learn.isDev && tab !== 'notes' && (tab === 'team' || tab === 'events' || !learn.can(PERM_OF[tab]))) tab = 'notes'; });
  async function logout() { await learn.logout(); app.view = { kind: 'home' }; app.notify('Вы вышли из «Управления»', 'ok'); }
</script>

<header class="c-head">
  <h1 class="c-h1">Управление</h1>
  <p>Только для команды. Здесь проверяют споры игроков с ИИ и учат его.</p>
  <div class="who">
    <span class="av">{(learn.me?.name ?? '?').slice(0, 1).toUpperCase()}</span>
    <div><b>{learn.isDev ? 'Вы' : learn.me?.name}</b><small>{learn.me?.name ?? ''}</small></div>
    <span class="rl">{learn.isDev ? 'Dev' : 'Admin'}</span>
    <button class="c-ghost sm" onclick={logout}>Выйти</button>
  </div>
</header>

<div class="c-wrap">
  <nav class="c-card c-side" aria-label="Разделы управления">
    {#each main.filter(([t]) => t !== 'queue' || learn.can('queue')) as [id, label, icon] (id)}
      <button class:on={tab === id} onclick={() => (tab = id)}><Icon name={icon} size={17} />{label}{#if id === 'queue' && learn.pending}<span>{learn.pending}</span>{/if}</button>
    {/each}
    {#if learn.isDev}
      <hr />
      {#each dev as [id, label, icon] (id)}
        <button class:on={tab === id} onclick={() => (tab = id)}><Icon name={icon} size={17} />{label}{#if id === 'exam' && ai.exam.running}<span class="run">идёт</span>{/if}{#if id === 'events'}<span class="nw">NEW</span>{/if}</button>
      {/each}
    {:else if learn.can('log') || learn.can('exam')}
      <hr />
      {#if learn.can('log')}<button class:on={tab === 'log'} onclick={() => (tab = 'log')}><Icon name="scroll" size={17} />Журнал</button>{/if}
      {#if learn.can('exam')}<button class:on={tab === 'exam'} onclick={() => (tab = 'exam')}><Icon name="idcheck" size={17} />Экзамен{#if ai.exam.running}<span class="run">идёт</span>{/if}</button>{/if}
    {/if}
    {#if learn.can('stats') || learn.can('online')}
      <hr />
      {#if learn.can('stats')}<button class:on={tab === 'overview'} onclick={() => (tab = 'overview')}><Icon name="chartline" size={17} />Обзор<span class="nw">NEW</span></button>{/if}
      {#if learn.can('online')}<button class:on={tab === 'online'} onclick={() => (tab = 'online')}><Icon name="map" size={17} />Онлайн<span class="nw">NEW</span></button>{/if}
    {/if}
  </nav>
  <div class="pane"><AdminView bind:tab center /></div>
</div>

<style>
  .who { position: absolute; right: 56px; top: 44px; z-index: 2; display: flex; align-items: center; gap: 12px; padding: 8px 8px 8px 10px; border-radius: 14px; background: rgba(22, 22, 24, 0.8); border: 1px solid rgba(255, 255, 255, 0.06); }
  .av { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; background: #5865f2; font-weight: 900; }
  .who b { font-size: 13px; display: block; }
  .who small { font-size: 11.5px; color: var(--c-mute); }
  .rl { font-size: 11px; font-weight: 900; padding: 3px 9px; border-radius: 999px; background: var(--accent); color: #141414; margin-left: 6px; }
  .sm { height: 32px; padding: 0 14px; }
  .run { font-size: 10.5px !important; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: rgba(60, 207, 122, 0.14); color: #6fe0a0 !important; }
  .pane { min-width: 0; }
  .nw { font-size: 10px !important; font-weight: 900; padding: 2px 7px; border-radius: 999px; background: var(--accent) !important; color: #141414 !important; }
</style>
