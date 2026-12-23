<script lang="ts">
  /** Один раз при запуске: разрешить ли анонимную статистику. Ответ можно поменять в настройках. */
  import Icon from './Icon.svelte';
  import { app } from '../state.svelte';

  /** `again` — статистика стала подробнее (регион, номер установки, сессии): спрашиваем заново тех, кто уже разрешал */
  let { onDone, again = false }: { onDone: (allowed: boolean) => void; again?: boolean } = $props();

  // Кратко — общими словами; полный состав — по кнопке «Подробнее» (честно, но не перегружает окно)
  let more = $state(false);

  async function answer(on: boolean) {
    await app.setAnalytics(on);
    onDone(on);
  }
</script>

<div class="consent">
  <span class="chip"><Icon name="shield" size={14} />Конфиденциальность{#if again} · обновлено{/if}</span>
  <h2>{again ? 'Обновлены условия анонимной статистики' : 'Анонимная статистика использования'}</h2>
  <p class="lead">{again
    ? 'Мы расширили набор обезличенных данных, чтобы точнее считать аудиторию и находить ошибки. Пока вы не дадите согласие заново, новые данные не отправляются.'
    : 'NOVA HELPER может отправлять обезличенные данные об использовании программы. Они помогают находить ошибки и решать, что улучшать в первую очередь. Участие добровольное — программа работает одинаково в обоих случаях.'}</p>

  <div class="terms selectable">
    <h3>Условия обработки данных</h3>
    <ol>
      <li><b>Состав данных.</b> Обезличенные сведения о работе программы и использовании её функций. Персональные данные не собираются.
        {#if !again}<button class="more" onclick={() => (more = !more)} aria-expanded={more}>{more ? 'Скрыть подробности' : 'Подробнее о данных'}</button>{/if}
        {#if more || again}
          <p class="det">Версия программы, сбои и ошибки, какими разделами пользовались, время работы и где открыта программа (в игре или на рабочем столе), <span class:nw={again}>приблизительный регион</span> (определяется по сетевому адресу, сам адрес не сохраняется) и <span class:nw={again}>случайный идентификатор установки</span>. Не собираются: ник, игровой аккаунт, ключи нейросетей, содержимое запросов и файлы на компьютере.</p>
        {/if}
      </li>
      <li><b>Цель.</b> Исправление ошибок и развитие программы. Данные не продаются, не передаются третьим лицам и не используются для рекламы.</li>
      <li><b>Хранение.</b> Передача только по защищённому соединению. Журнал сессий хранится 90 дней, далее остаются только сводные показатели.</li>
      <li><b>Отзыв согласия.</b> Возможен в любой момент: Настройки → Конфиденциальность. Там же можно сбросить идентификатор установки.</li>
    </ol>
  </div>

  <div class="nav">
    <button class="btn ghost" onclick={() => answer(false)}>Отклонить</button>
    <button class="btn primary" onclick={() => answer(true)}>Разрешить</button>
  </div>
</div>

<style>
  .consent { display: flex; flex-direction: column; }
  .chip { display: inline-flex; align-self: flex-start; align-items: center; gap: 6px; height: 26px; padding: 0 11px; margin-bottom: 14px; border-radius: 999px; background: rgba(255, 255, 255, 0.06); color: var(--text-dim); font-size: var(--fs-xs); font-weight: 700; }
  h2 { margin: 0 0 8px; font-size: var(--fs-xl); font-weight: 800; line-height: 1.25; letter-spacing: -0.015em; }
  .lead { margin: 0 0 18px; color: var(--text-dim); font-size: var(--fs-sm); line-height: 1.55; }
  .terms { padding: 16px 18px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); }
  .terms h3 { margin: 0 0 10px; font-size: var(--fs-sm); font-weight: 800; color: var(--text); }
  ol { margin: 0; padding: 0 0 0 20px; display: flex; flex-direction: column; gap: 8px; color: var(--text-dim); font-size: var(--fs-sm); line-height: 1.5; }
  ol li::marker { color: var(--text-muted); font-weight: 700; }
  ol b { color: var(--text); font-weight: 700; }
  .more { display: inline; margin-left: 4px; border: 0; background: none; padding: 0; font: inherit; font-weight: 700; color: var(--accent-soft); cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
  .det { margin: 6px 0 0; padding: 8px 10px; border-radius: 8px; background: rgba(255, 255, 255, 0.03); font-size: var(--fs-xs); color: var(--text-muted); line-height: 1.5; }
  .nw { color: var(--text); font-weight: 600; }
  .nw::after { content: 'новое'; margin-left: 5px; padding: 1px 6px; border-radius: 5px; background: var(--accent); color: var(--on-accent); font-size: 10.5px; font-weight: 800; vertical-align: 1px; }
  .nav { display: flex; justify-content: flex-end; align-items: center; gap: 8px; margin-top: 20px; }
  .nav .btn { height: 42px; min-width: 130px; }
</style>
