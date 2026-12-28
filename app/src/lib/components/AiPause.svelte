<script lang="ts">
  // Заглушка вместо помощника, пока идут технические работы (решение владельца 28.12.2026). Команда её не видит
  import Icon from './Icon.svelte';
  import { app } from '../state.svelte';
  let { go }: { go: (id: 'rules' | 'laws') => void } = $props();
</script>

<div class="ap">
  <div class="tape" aria-hidden="true"></div>
  <span class="ico"><Icon name="spark" size={30} /></span>
  <h2>Технические работы</h2>
  <p>Переделываем помощника, чтобы он точнее отвечал по правилам. Пока он недоступен. История вопросов и ключ сохранятся.</p>
  <p class="then">Нужный пункт можно найти поиском:</p>
  <div class="btns">
    <button class="btn primary" onclick={() => go('rules')}><Icon name="scroll" size={16} />Правила</button>
    {#if app.hasLaws}<button class="btn" onclick={() => go('laws')}><Icon name="scale" size={16} />Законы</button>{/if}
  </div>
  <div class="tape b" aria-hidden="true"></div>
</div>

<style>
  .ap { position: relative; flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; align-items: center; justify-content: safe center; padding: 44px 24px; text-align: center; }
  /* Лента «ремонт» — как у временно недоступных плагинов */
  .tape { position: absolute; left: 0; right: 0; top: 0; height: 12px; background: repeating-linear-gradient(-45deg, var(--accent) 0 14px, #17140a 14px 28px); }
  .tape.b { top: auto; bottom: 0; }
  .ico { flex-shrink: 0; display: grid; place-items: center; width: 64px; height: 64px; border-radius: 18px; background: var(--accent-tint); color: var(--accent); }
  h2 { margin: 18px 0 8px; font-family: 'NovaWord', var(--font, sans-serif); font-style: italic; font-weight: 900; font-size: 26px; line-height: 1.15; color: var(--text); }
  p { margin: 0; max-width: 400px; font-size: var(--fs-sm); line-height: 1.55; color: var(--text-dim); text-wrap: balance; }
  .then { margin-top: 18px; color: var(--text-muted); }
  .btns { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 10px; }
</style>
