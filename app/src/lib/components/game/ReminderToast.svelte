<script lang="ts">
  /**
   * Плашка сработавшего напоминания (решения владельца 03.12.2026):
   * - в игре мышки нет — плашка висит, пока игрок не откроет меню (Alt+Q); в меню у неё появляются кнопки;
   * - игра не запущена — такая же плашка в правом нижнем углу рабочего стола, кнопки сразу;
   * - пропущенное (программа была выключена) показывается при запуске с пометкой «Пропущено».
   */
  import Icon from '../Icon.svelte';
  import { keys } from '../../hotkey';
  import type { Reminder } from '../../notes.svelte';

  let { items, interactive = false, corner = false, hotkey = 'Alt+Q', onsnooze, ondismiss }: {
    items: (Reminder & { missedAt?: number })[];
    interactive?: boolean;
    corner?: boolean;
    hotkey?: string;
    onsnooze: (id: string) => void;
    ondismiss: (id: string) => void;
  } = $props();

  const hm = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
</script>

<div class="stack" class:corner aria-live="assertive">
  {#each items as r (r.id)}
    <div class="toast" class:missed={!!r.missedAt} role="alert">
      <span class="ring"><Icon name="bell" size={20} /></span>
      <span class="txt">
        <small>{r.missedAt ? `Пропущено · было в ${hm(r.missedAt)}` : r.kind === 'daily' ? 'Напоминание · каждый день' : 'Напоминание'}</small>
        <b>{r.text}</b>
      </span>
      {#if interactive}
        <button class="snooze" onclick={() => onsnooze(r.id)}>Ещё 10 мин</button>
        <button class="ok" onclick={() => ondismiss(r.id)}>Понятно</button>
      {/if}
    </div>
  {/each}
  {#if !interactive && items.length}
    <p class="how"><span class="k">{#each keys(hotkey) as k, i (i)}{#if i}+{/if}<kbd>{k}</kbd>{/each}</span>— закрыть или отложить</p>
  {/if}
</div>

<style>
  .stack { position: fixed; top: 22px; left: 50%; transform: translateX(-50%); display: grid; gap: 8px; z-index: 60; width: min(560px, calc(100vw - 40px)); justify-items: center; }
  .stack.corner { top: auto; left: auto; right: 20px; bottom: 20px; transform: none; width: 480px; justify-items: end; }
  .toast { width: 100%; display: flex; align-items: center; gap: 14px; padding: 12px 12px 12px 14px; border-radius: 16px;
    background: rgba(22, 23, 26, .96); border: 1px solid var(--accent-line); color: var(--text);
    box-shadow: 0 18px 50px -12px rgba(0, 0, 0, .7), 0 0 0 4px rgba(255, 195, 0, .06);
    animation: drop .5s cubic-bezier(.34, 1.56, .64, 1) backwards; }
  .corner .toast { animation-name: rise; }
  @keyframes drop { from { opacity: 0; transform: translateY(-16px) scale(.97); } }
  @keyframes rise { from { opacity: 0; transform: translateY(16px) scale(.97); } }
  .toast.missed { border-color: var(--border-strong); }
  .ring { width: 40px; height: 40px; flex: none; border-radius: 12px; display: grid; place-items: center; background: var(--accent); color: var(--on-accent); animation: shake 1.2s ease .3s 2 backwards; }
  .missed .ring { background: var(--surface-3); color: var(--text-dim); animation: none; }
  @keyframes shake { 0%, 100% { transform: rotate(0); } 15% { transform: rotate(-14deg); } 30% { transform: rotate(12deg); } 45% { transform: rotate(-8deg); } 60% { transform: rotate(5deg); } }
  .txt { flex: 1; min-width: 0; display: grid; gap: 1px; }
  .txt small { font-size: 11.5px; font-weight: 700; color: var(--accent); }
  .missed .txt small { color: var(--text-muted); }
  .txt b { font-size: 15.5px; font-weight: 700; line-height: 1.3; }
  .snooze, .ok { height: 34px; padding: 0 12px; border-radius: 10px; font: inherit; font-size: 12.5px; font-weight: 800; cursor: pointer; white-space: nowrap; }
  .snooze { border: 1px solid var(--border-strong); background: var(--surface-2); color: var(--text-dim); }
  .snooze:hover { color: var(--text); }
  .ok { border: 0; background: var(--accent); color: var(--on-accent); }
  .how { margin: 0; display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px; background: rgba(14, 15, 19, .8); color: var(--text-dim); font-size: 12.5px; font-weight: 600; }
  .k { display: inline-flex; align-items: center; gap: 3px; color: var(--text-muted); }
  kbd { font: 700 11px/1 inherit; display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 6px; color: var(--text); background: rgba(255, 255, 255, .08); border: 1px solid rgba(255, 255, 255, .12); border-bottom-width: 2px; }
  @media (prefers-reduced-motion: reduce) { .toast, .ring { animation: none; } }
</style>
