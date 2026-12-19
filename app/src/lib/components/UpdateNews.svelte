<script lang="ts">
  /**
   * Плашка «Что нового» после обновления 0.9.48 (для всех): главное — «Объявления» (баннер для Discord).
   * Одна и та же в Центре и в меню в игре. Четыре карточки ниже — 2×2.
   */
  import Icon, { type IconName } from './Icon.svelte';
  import { NEWS_ID } from '../updateNews';
  let { onClose, onGo, inGame = false }: { onClose: () => void; onGo: () => void; inGame?: boolean } = $props();
  // Пример готового баннера (собран самой программой; картинки предметов — с вики NOVA, разрешено)
  import banner from '../../assets/news-ads.webp';
  const more: { icon: IconName; title: string; text: string }[] = [
    { icon: 'contrast', title: 'Оформление на выбор', text: 'Рисунок карточек, фон, цвета, вертикальная или горизонтальная картинка. До 5 профилей.' },
    { icon: 'download', title: 'Сразу в Discord', text: 'Картинка сохраняется в «Загрузки» и копируется — вставьте в Discord через Ctrl+V.' },
    { icon: 'window', title: 'Центр отдельно', text: 'Настройка «Держать Центр отдельно от игры» — удобно со вторым монитором.' },
    { icon: 'check', title: 'Исправлено', text: 'Кнопка «Проверить» обновления в меню игры снова видит новую версию.' },
  ];
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="bd" class:game={inGame}>
  <div class="nw" role="dialog" aria-modal="true" aria-labelledby="nw-title">
    <div class="glow" aria-hidden="true"></div>
    <button class="x" onclick={onClose} aria-label="Закрыть"><Icon name="close" size={18} /></button>
    <header>
      <span class="ver"><Icon name="spark" size={14} />Обновление {NEWS_ID}</span>
      <h2 id="nw-title">Что нового в хелпере</h2>
      <p>Главное в этом обновлении — коротко.</p>
    </header>

    <section class="hero">
      <div class="txt">
        <span class="tag">Новое</span>
        <h3>«Объявления»: картинка для Discord</h3>
        <p>Соберите до 8 лотов — продам, куплю, сдам или обменяю. Машины с тюнингом, одежда нужного цвета, любые предметы из каталога NOVA. Программа сделает красивую картинку с вашими контактами для Discord и готовый текст для объявления в игре.</p>
        <div class="btns">
          <button class="go" onclick={onGo}><Icon name="megaphone" size={16} />Открыть «Объявления»</button>
          <button class="ok" onclick={onClose}>Понятно</button>
        </div>
      </div>
      <div class="art" aria-hidden="true">
        <img class="bn" src={banner} alt="" />
        <span class="chip"><Icon name="check" size={13} />Сохранено · Ctrl+V в Discord</span>
      </div>
    </section>

    <ul class="more">
      {#each more as m (m.title)}
        <li>
          <span class="ic"><Icon name={m.icon} size={18} /></span>
          <div><b>{m.title}</b><p>{m.text}</p></div>
        </li>
      {/each}
    </ul>
  </div>
</div>

<style>
  @font-face {
    font-family: 'NovaWord';
    src: url('../../assets/fonts/montserrat-cyrillic-900-italic.woff2') format('woff2');
    font-weight: 900; font-style: italic; font-display: block; unicode-range: U+0400-04FF;
  }
  .bd { position: fixed; inset: 0; z-index: 90; display: grid; place-items: center; padding: 24px; background: rgba(5, 5, 7, 0.72); backdrop-filter: blur(6px); animation: fade 0.2s ease-out; }
  .bd.game { background: rgba(5, 5, 7, 0.55); }
  .nw {
    position: relative; width: min(940px, 100%); max-height: 100%; overflow-y: auto; overflow-x: hidden;
    padding: 26px 28px 22px; border-radius: 24px; background: #111113; border: 1px solid rgba(255, 255, 255, 0.07);
    box-shadow: 0 30px 80px rgba(0, 0, 0, 0.6); color: #f2f1ee; animation: pop 0.28s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .glow { position: absolute; inset: -120px -60px auto auto; width: 420px; height: 320px; pointer-events: none; background: radial-gradient(closest-side, rgba(255, 195, 0, 0.22), transparent); }
  .x { position: absolute; top: 16px; right: 16px; z-index: 1; width: 36px; height: 36px; display: grid; place-items: center; border: 0; border-radius: 999px; background: rgba(255, 255, 255, 0.06); color: #c9c8cc; cursor: pointer; }
  .x:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }

  header { position: relative; }
  .ver { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 12px; border-radius: 999px; background: rgba(255, 195, 0, 0.14); color: #ffc300; font-size: 12.5px; font-weight: 700; }
  h2 { margin: 12px 0 4px; font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: 34px; line-height: 1.05; letter-spacing: -0.01em; }
  header p { margin: 0; color: #a4a3a8; font-size: 14.5px; }

  .hero { position: relative; margin-top: 18px; display: grid; grid-template-columns: 1.2fr 1fr; gap: 10px; min-height: 0; padding: 20px 24px; border-radius: 20px; overflow: hidden; background: linear-gradient(135deg, #1d1a12 0%, #161618 55%); border: 1px solid rgba(255, 195, 0, 0.22); }
  .tag { display: inline-block; padding: 3px 10px; border-radius: 999px; background: #ffc300; color: #1c1917; font-size: 11.5px; font-weight: 800; }
  h3 { margin: 12px 0 8px; font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: 26px; line-height: 1.1; }
  .txt p { margin: 0 0 16px; color: #d3d2d6; font-size: 14px; line-height: 1.55; }
  .go { display: inline-flex; align-items: center; gap: 8px; height: 42px; padding: 0 20px; border: 0; border-radius: 999px; background: #ffc300; color: #1c1917; font: inherit; font-weight: 800; font-size: 14px; cursor: pointer; }
  .go:hover { background: #ffd23f; }
  .art { position: relative; min-height: 170px; }
  .art { perspective: 900px; }
  .art::before { content: ''; position: absolute; inset: 10% 0 0 10%; background: radial-gradient(closest-side, rgba(255, 195, 0, 0.28), transparent); filter: blur(10px); }
  .bn { position: absolute; width: 104%; right: -14%; top: -4%; border-radius: 10px; transform: rotateY(-18deg) rotateX(6deg) rotateZ(2deg); transform-origin: right center; box-shadow: 0 24px 48px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(255, 195, 0, 0.25); }
  .chip { position: absolute; left: -10%; bottom: -2%; display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border-radius: 999px; background: #1d3a2c; color: #2ee59d; font-size: 12px; font-weight: 700; box-shadow: 0 10px 24px rgba(0, 0, 0, 0.5); white-space: nowrap; }

  .more { list-style: none; margin: 12px 0 2px; padding: 0; display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
  .more li { display: flex; gap: 12px; padding: 12px 14px; border-radius: 16px; background: #18181b; border: 1px solid rgba(255, 255, 255, 0.05); }
  .ic { flex-shrink: 0; width: 38px; height: 38px; display: grid; place-items: center; border-radius: 12px; background: rgba(255, 195, 0, 0.12); color: #ffc300; }
  .more b { display: block; font-size: 14px; margin: 1px 0 3px; }
  .more p { margin: 0; color: #a4a3a8; font-size: 13px; line-height: 1.45; }

  .btns { display: flex; gap: 8px; flex-wrap: wrap; }
  .ok { height: 42px; padding: 0 28px; border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 999px; background: #1f1f23; color: #fff; font: inherit; font-weight: 700; font-size: 14px; cursor: pointer; }
  .ok:hover { background: #2a2a2f; }

  @media (max-width: 620px) { .hero { grid-template-columns: 1fr; } .art { display: none; } .more { grid-template-columns: 1fr; } }
  @keyframes fade { from { opacity: 0; } }
  @keyframes pop { from { opacity: 0; transform: translateY(10px) scale(0.98); } }
  @media (prefers-reduced-motion: reduce) { .bd, .nw { animation: none; } }
</style>
