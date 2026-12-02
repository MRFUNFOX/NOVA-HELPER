<script lang="ts">
  /** Один раз при запуске: разрешить ли анонимную статистику. Ответ можно поменять в настройках. */
  import Icon from './Icon.svelte';
  import { app } from '../state.svelte';

  let { onDone }: { onDone: (allowed: boolean) => void } = $props();

  async function answer(on: boolean) {
    await app.setAnalytics(on);
    onDone(on);
  }
</script>

<div class="consent">
  <span class="chip"><Icon name="shield" size={14} />Анонимно</span>
  <h2>Поможете сделать программу лучше?</h2>
  <p class="lead">Программа может присылать анонимную статистику — так видно, что тормозит или ломается и что улучшить в первую очередь.</p>

  <div class="cols">
    <div class="col">
      <p class="label ok"><Icon name="check" size={15} />Отправляется</p>
      <ul>
        <li>Версия программы и Windows</li>
        <li>Какими разделами пользуются</li>
        <li>Скорость и ошибки ИИ-помощника</li>
        <li>Поиски, которые ничего не нашли</li>
        <li>Сбои и ошибки программы</li>
      </ul>
    </div>
    <div class="col">
      <p class="label no"><Icon name="close" size={15} />Никогда</p>
      <ul>
        <li>Ник, аккаунт, IP-адрес</li>
        <li>Ключи нейросетей</li>
        <li>Тексты вопросов помощнику</li>
      </ul>
    </div>
  </div>

  <div class="nav">
    <span class="hint">Поменять можно в Настройках</span>
    <button class="btn ghost" onclick={() => answer(false)}>Не отправлять</button>
    <button class="btn primary" onclick={() => answer(true)}>Разрешить</button>
  </div>
</div>

<style>
  .consent { display: flex; flex-direction: column; }
  .chip { display: inline-flex; align-self: flex-start; align-items: center; gap: 6px; height: 26px; padding: 0 11px; margin-bottom: 14px; border-radius: 999px; background: var(--accent-tint); color: var(--accent-soft); font-size: var(--fs-xs); font-weight: 700; }
  h2 { margin: 0 0 8px; font-size: var(--fs-xl); font-weight: 800; line-height: 1.2; letter-spacing: -0.015em; }
  .lead { margin: 0 0 18px; color: var(--text-dim); font-size: var(--fs-sm); line-height: 1.55; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .col { padding: 14px 16px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); }
  .label { display: flex; align-items: center; gap: 6px; margin: 0 0 10px; font-size: var(--fs-sm); font-weight: 800; }
  .label.ok { color: var(--success); }
  .label.no { color: var(--danger); }
  ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; font-size: var(--fs-sm); color: var(--text-dim); line-height: 1.4; }
  .nav { display: flex; align-items: center; gap: 8px; margin-top: 22px; }
  .hint { flex: 1; color: var(--text-muted); font-size: var(--fs-xs); }
  .nav .btn { height: 42px; }
  .nav .btn.primary { min-width: 130px; box-shadow: 0 10px 28px -12px rgba(255, 195, 0, 0.8); }
  @media (max-width: 519px) { .cols { grid-template-columns: 1fr; } .hint { display: none; } }
</style>
