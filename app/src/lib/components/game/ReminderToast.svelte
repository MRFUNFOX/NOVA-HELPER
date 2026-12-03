<script lang="ts">
  /**
   * Плашка напоминания поверх игры (вверху по центру), с коротким звуком. Мышь игре не мешает:
   * кнопки работают, только когда открыто меню (как у окон поверх игры). Сама уходит через минуту.
   */
  import Icon from '../Icon.svelte';
  import type { Reminder } from '../../notes.svelte';

  let { items, onsnooze, ondismiss }: { items: Reminder[]; onsnooze: (id: string) => void; ondismiss: (id: string) => void } = $props();
</script>

<div class="stack" aria-live="assertive">
  {#each items as r (r.id)}
    <div class="toast" role="alert">
      <span class="ring"><Icon name="bell" size={20} /></span>
      <span class="txt">
        <small>Напоминание{r.kind === 'daily' ? ' · каждый день' : ''}</small>
        <b>{r.text}</b>
      </span>
      <button class="snooze" onclick={() => onsnooze(r.id)}>+10 мин</button>
      <button class="x" onclick={() => ondismiss(r.id)} aria-label="Закрыть"><Icon name="close" size={16} /></button>
    </div>
  {/each}
</div>

<style>
  .stack { position: fixed; top: 22px; left: 50%; transform: translateX(-50%); display: grid; gap: 10px; z-index: 60; width: min(520px, calc(100vw - 40px)); }
  .toast { display: flex; align-items: center; gap: 14px; padding: 12px 12px 12px 14px; border-radius: 16px;
    background: rgba(26, 27, 30, .94); border: 1px solid var(--accent-line); color: var(--text);
    box-shadow: 0 18px 50px -12px rgba(0, 0, 0, .7), 0 0 0 4px rgba(255, 195, 0, .06);
    animation: drop .5s cubic-bezier(.34, 1.56, .64, 1) backwards; }
  @keyframes drop { from { opacity: 0; transform: translateY(-16px) scale(.97); } }
  .ring { width: 40px; height: 40px; flex: none; border-radius: 12px; display: grid; place-items: center; background: var(--accent); color: var(--on-accent); animation: shake 1.2s ease .3s 2 backwards; }
  @keyframes shake { 0%, 100% { transform: rotate(0); } 15% { transform: rotate(-14deg); } 30% { transform: rotate(12deg); } 45% { transform: rotate(-8deg); } 60% { transform: rotate(5deg); } }
  .txt { flex: 1; min-width: 0; display: grid; gap: 1px; }
  .txt small { font-size: 11.5px; font-weight: 700; color: var(--accent); }
  .txt b { font-size: 15.5px; font-weight: 700; line-height: 1.3; }
  .snooze { height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--border-strong); background: var(--surface-2); color: var(--text-dim); font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; }
  .snooze:hover { color: var(--text); }
  .x { border: 0; background: none; color: var(--text-muted); padding: 6px; border-radius: 8px; cursor: pointer; display: grid; }
  .x:hover { color: var(--text); background: var(--surface-2); }
  @media (prefers-reduced-motion: reduce) { .toast, .ring { animation: none; } }
</style>
