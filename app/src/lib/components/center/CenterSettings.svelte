<script lang="ts">
  // «Настройки» в Центре (макеты 30-*, 31-*, утверждены 10.12.2026): разделы слева, справа — карточки раздела.
  // Сами настройки — те же, что в меню в игре (SettingsView), здесь только разбиты по разделам.
  import Icon from '../Icon.svelte';
  import SettingsView from '../SettingsView.svelte';
  import { app } from '../../state.svelte';
  import type { IconName } from '../Icon.svelte';

  type Part = 'main' | 'keys' | 'sound' | 'ai' | 'rules' | 'windows' | 'privacy' | 'about' | 'contact';
  const parts = $derived<[Part, string, IconName][]>([
    ['main', 'Основное', 'settings'],
    ['keys', 'Клавиши', 'keyboard'],
    ...(app.buyersEnabled ? [['sound', 'Звук', 'speaker'] as [Part, string, IconName]] : []),
    ...(app.aiEnabled ? [['ai', 'ИИ-помощник', 'spark'] as [Part, string, IconName]] : []),
    ['rules', 'Правила и законы', 'book'],
    ...(app.pinsEnabled ? [['windows', 'Окна в игре', 'window'] as [Part, string, IconName]] : []),
    ['privacy', 'Конфиденциальность', 'lock'],
  ]);
  const extra: [Part, string, IconName][] = [['about', 'О программе', 'info'], ['contact', 'Связь с автором', 'chat']];
  const known: string[] = ['main', 'keys', 'sound', 'ai', 'rules', 'windows', 'privacy', 'about', 'contact'];
  let part = $state<Part>(known.includes(app.centerPart) ? (app.centerPart as Part) : 'main');
  $effect(() => { app.centerPart = ''; });
</script>

<header class="c-head">
  <h1 class="c-h1">Настройки</h1>
  <p>Всё сохраняется сразу. Эти же настройки есть в меню в игре.</p>
</header>

<div class="c-wrap">
  <nav class="c-card c-side" aria-label="Разделы настроек">
    {#each parts as [id, label, icon] (id)}
      <button class:on={part === id} aria-current={part === id ? 'page' : undefined} onclick={() => (part = id)}><Icon name={icon} size={17} />{label}</button>
    {/each}
    <hr />
    {#each extra as [id, label, icon] (id)}
      <button class:on={part === id} aria-current={part === id ? 'page' : undefined} onclick={() => (part = id)}><Icon name={icon} size={17} />{label}</button>
    {/each}
  </nav>
  <div class="pane">
    {#key part}<SettingsView only={part} />{/key}
  </div>
</div>

<style>
  .pane { min-width: 0; }
  /* Карточки настроек — в стиле Центра */
  .pane :global(section) { background: var(--c-card); border: 1px solid var(--c-line); border-radius: 16px; padding: 18px 20px; }
  .pane :global(section h2) { font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: 12.5px; letter-spacing: 0.04em; text-transform: uppercase; color: rgba(255, 255, 255, 0.85); margin-bottom: 8px; }
  .pane :global(.hint) { color: var(--c-mute); }
  .pane :global(.toggle b), .pane :global(.value) { color: #f2f1ee; }
  .pane :global(.btn) { border-radius: 999px; }
</style>
