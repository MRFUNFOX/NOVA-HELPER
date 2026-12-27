<script lang="ts">
  /**
   * Плашка «Что нового» после обновления: раздел «Недвижимость» — каталог домов и квартир.
   * Одна и та же в Центре и в меню в игре.
   */
  import Icon, { type IconName } from './Icon.svelte';
  import { NEWS_ID } from '../updateNews';
  let { onClose, onGo, inGame = false }: { onClose: () => void; onGo: () => void; inGame?: boolean } = $props();
  // Снимок каталога недвижимости (снят в самой программе)
  import catalog from '../../assets/news-houses-catalog.webp';
  // Статусы домов — цвет к подписи
  const legend: { t: string; c: string }[] = [
    { t: 'Свободен', c: '#ffffff' },
    { t: 'Занят', c: '#ff2b3d' },
    { t: 'Семейный', c: '#a24dff' },
    { t: 'Аукцион', c: '#ffc300' },
    { t: 'Продаётся', c: '#0fe36b' },
  ];
  const feats: { icon: IconName; title: string; text: string }[] = [
    { icon: 'map', title: 'Карта и подробности', text: 'класс, цена, владелец, оплата' },
    { icon: 'search', title: 'Поиск и фильтры', text: 'по номеру, нику и семье' },
    { icon: 'refresh', title: 'Свежие данные', text: 'обновляются каждые 30 минут' },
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

    <div class="top">
      <span class="mark" aria-hidden="true"><Icon name="spark" size={26} /></span>
      <span class="eyebrow">Обновление {NEWS_ID} · Новое</span>
    </div>

    <h2 id="nw-title">Недвижимость</h2>
    <p class="sub">Каталог всех домов и квартир NOVA — со статусом, ценой, классом и владельцем. С фильтрами и поиском, прямо поверх игры.</p>

    <div class="cta">
      <button class="go" onclick={onGo}><Icon name="map" size={16} />Открыть недвижимость</button>
      <button class="ok" onclick={onClose}>Понятно</button>
      <div class="stat">2 050 объектов на сервере<br />Horizon · Mirage · New Era</div>
    </div>

    <div class="band"><img src={catalog} alt="Каталог недвижимости: карточки домов со статусом, ценой и владельцем" draggable="false" /></div>

    <div class="strip">
      <div class="leg">
        {#each legend as l (l.t)}
          <span class="st"><i style:background={l.c}></i>{l.t}</span>
        {/each}
      </div>
      <div class="feats">
        {#each feats as f (f.title)}
          <div class="f"><span class="fi"><Icon name={f.icon} size={20} /></span><div><b>{f.title}</b><span>{f.text}</span></div></div>
        {/each}
      </div>
    </div>
  </div>
</div>

<style>
  @font-face {
    font-family: 'NovaWord';
    src: url('../../assets/fonts/montserrat-cyrillic-900-italic.woff2') format('woff2');
    font-weight: 900; font-style: italic; font-display: block; unicode-range: U+0400-04FF;
  }
  .bd { position: fixed; inset: 0; z-index: 90; display: grid; place-items: center; padding: 16px; background: rgba(5, 5, 7, 0.72); backdrop-filter: blur(6px); animation: fade 0.2s ease-out; }
  .bd.game { background: rgba(5, 5, 7, 0.55); }
  .nw {
    position: relative; width: min(1200px, 100%); max-height: 100%; overflow-y: auto; overflow-x: hidden;
    padding: 30px 34px 28px; border-radius: 24px; background: #0d0d0f; border: 1px solid rgba(255, 255, 255, 0.07);
    box-shadow: 0 30px 80px rgba(0, 0, 0, 0.6); color: #f4f4f5; animation: pop 0.28s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .glow { position: absolute; inset: -150px -70px auto auto; width: 560px; height: 420px; pointer-events: none; background: radial-gradient(closest-side, rgba(255, 195, 0, 0.18), transparent); }
  .x { position: absolute; top: 18px; right: 18px; z-index: 1; width: 36px; height: 36px; display: grid; place-items: center; border: 0; border-radius: 999px; background: rgba(255, 255, 255, 0.06); color: #c9c8cc; cursor: pointer; }
  .x:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }

  .top { position: relative; display: flex; align-items: center; gap: 14px; }
  .mark { flex: none; width: 52px; height: 52px; display: grid; place-items: center; border-radius: 15px; background: linear-gradient(145deg, #1d1e22, #101013); border: 2px solid #ffc300; color: #ffc300; }
  .eyebrow { font-size: 18px; font-weight: 600; letter-spacing: 0.18em; text-transform: uppercase; color: #ffc300; }

  h2 { position: relative; margin: 18px 0 0; font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: 54px; line-height: 0.98; letter-spacing: -0.02em; }
  .sub { margin: 14px 0 0; max-width: 720px; font-size: 18px; font-weight: 400; line-height: 1.45; color: #b9b9c0; }

  .cta { display: flex; align-items: center; gap: 12px; margin-top: 22px; }
  .go { display: inline-flex; align-items: center; gap: 9px; height: 50px; padding: 0 24px; border: 0; border-radius: 999px; background: #ffc300; color: #141210; font: inherit; font-weight: 800; font-size: 16px; cursor: pointer; }
  .go:hover { background: #ffd23f; }
  .ok { height: 50px; padding: 0 28px; border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 999px; background: #17171a; color: #fff; font: inherit; font-weight: 700; font-size: 16px; cursor: pointer; }
  .ok:hover { background: #222227; }
  .stat { margin-left: auto; text-align: right; font-size: 16px; font-weight: 600; color: #7c7c84; line-height: 1.45; }

  .band { position: relative; margin-top: 24px; border-radius: 18px; overflow: hidden; box-shadow: 0 0 0 1px rgba(255, 195, 0, 0.25), 0 0 0 6px rgba(255, 195, 0, 0.05), 0 22px 50px rgba(0, 0, 0, 0.5); }
  .band img { display: block; width: 100%; max-height: 520px; object-fit: cover; object-position: top; }

  .strip { margin-top: 22px; display: grid; grid-template-columns: auto 1fr; gap: 26px; align-items: center; }
  .leg { display: flex; flex-direction: column; gap: 9px; }
  .st { display: inline-flex; align-items: center; gap: 10px; font-size: 15.5px; font-weight: 600; color: #e3e3e7; }
  .st i { width: 14px; height: 14px; border-radius: 50%; flex: none; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.2); }
  .feats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; border-left: 1px solid rgba(255, 255, 255, 0.08); padding-left: 26px; }
  .f { display: flex; gap: 13px; align-items: flex-start; }
  .fi { flex: none; width: 44px; height: 44px; border-radius: 13px; background: rgba(255, 195, 0, 0.09); border: 1px solid rgba(255, 195, 0, 0.22); display: grid; place-items: center; color: #ffc300; }
  .f b { display: block; font-size: 16.5px; font-weight: 700; margin-bottom: 2px; }
  .f span { font-size: 14.5px; color: #9a9aa2; line-height: 1.3; }

  @media (max-width: 720px) {
    .nw { padding: 24px 20px 22px; }
    h2 { font-size: 38px; }
    .cta { flex-wrap: wrap; }
    .stat { margin-left: 0; width: 100%; text-align: left; }
    .strip { grid-template-columns: 1fr; gap: 16px; }
    .feats { grid-template-columns: 1fr; border-left: 0; padding-left: 0; border-top: 1px solid rgba(255, 255, 255, 0.08); padding-top: 16px; }
  }
  @keyframes fade { from { opacity: 0; } }
  @keyframes pop { from { opacity: 0; transform: translateY(10px) scale(0.98); } }
  @media (prefers-reduced-motion: reduce) { .bd, .nw { animation: none; } }
</style>
