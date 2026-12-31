<script lang="ts">
  // Настройки целиком: разделы слева, карточки раздела справа (макеты 30-*, 31-*, утверждены 10.12.2026).
  // Одна страница на Центр и меню в игре (просьба владельца 31.12.2026), чтобы они не расходились.
  import Icon, { type IconName } from './Icon.svelte';
  import SettingsView, { type Part } from './SettingsView.svelte';
  import { app } from '../state.svelte';

  let { inGame = false }: { inGame?: boolean } = $props();
  const parts = $derived<[Part, string, IconName][]>([
    ['main', 'Основное', 'settings'],
    ['keys', 'Клавиши', 'keyboard'],
    ['sound', 'Звук', 'speaker'],
    ...(app.aiEnabled ? [['ai', 'ИИ-помощник', 'spark'] as [Part, string, IconName]] : []),
    ['rules', 'Правила и законы', 'book'],
    ...(app.pinsEnabled || inGame ? [['windows', 'Окна в игре', 'window'] as [Part, string, IconName]] : []),
    ['privacy', 'Конфиденциальность', 'lock'],
  ]);
  const extra: [Part, string, IconName][] = [['about', 'О программе', 'info'], ['contact', 'Связь с автором', 'chat']];
  const known: string[] = ['main', 'keys', 'sound', 'ai', 'rules', 'windows', 'privacy', 'about', 'contact'];
  let part = $state<Part>(known.includes(app.centerPart) ? (app.centerPart as Part) : 'main');
  $effect(() => { app.centerPart = ''; });
</script>

{#snippet item([id, label, icon]: [Part, string, IconName])}
  <button class:on={part === id} aria-current={part === id ? 'page' : undefined} onclick={() => (part = id)}><Icon name={icon} size={17} />{label}</button>
{/snippet}

<div class="sp" class:game={inGame}>
  <nav aria-label="Разделы настроек">
    {#each parts as p (p[0])}{@render item(p)}{/each}
    <hr />
    {#each extra as p (p[0])}{@render item(p)}{/each}
  </nav>
  <div class="pane">
    {#key part}<SettingsView only={part} {inGame} />{/key}
  </div>
</div>

<style>
  @font-face {
    font-family: 'NovaWord';
    src: url('../../assets/fonts/montserrat-cyrillic-900-italic.woff2') format('woff2');
    font-weight: 900; font-style: italic; font-display: block; unicode-range: U+0400-04FF;
  }
  .sp { --card: var(--c-card); --line: var(--c-line); --mute: var(--c-mute); flex: 1; display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 20px; padding: 0 56px 28px; }
  nav { align-self: start; position: sticky; top: 72px; padding: 10px; display: flex; flex-direction: column; gap: 2px; background: var(--card); border: 1px solid var(--line); border-radius: 16px; }
  nav button { display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 6px 12px; border: 0; border-radius: 10px; background: none; font: inherit; font-size: 13px; font-weight: 600; color: rgba(255, 255, 255, 0.72); text-align: left; cursor: pointer; }
  nav button :global(svg) { flex-shrink: 0; }
  nav button:hover { background: rgba(255, 255, 255, 0.04); color: #fff; }
  nav button.on { background: rgba(255, 195, 0, 0.12); color: var(--accent); }
  hr { width: calc(100% - 20px); border: 0; border-top: 1px solid rgba(255, 255, 255, 0.06); margin: 8px 10px; }
  .pane { min-width: 0; }
  .pane :global(section) { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 18px 20px; }
  .pane :global(section h2) { font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: 12.5px; letter-spacing: 0.04em; text-transform: uppercase; color: rgba(255, 255, 255, 0.85); margin-bottom: 8px; }
  .pane :global(.hint) { color: var(--mute); }
  .pane :global(.toggle b), .pane :global(.value) { color: #f2f1ee; }
  .pane :global(.btn) { border-radius: 999px; }

  /* В окне игры: разделы стоят на месте, прокручиваются только карточки. Цвета — окна игры, с его прозрачностью */
  .sp.game { --card: var(--surface); --line: var(--border); --mute: #9a9a9a; min-height: 0; gap: 14px; padding: 14px 6px 0 16px; grid-template-columns: 216px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); }
  .sp.game nav { position: static; max-height: 100%; overflow-y: auto; }
  .sp.game .pane { overflow-y: auto; padding: 0 10px 16px 0; }
</style>
