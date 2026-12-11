<script lang="ts">
  /**
   * Плашка «Что нового» после обновления. Сейчас (0.9.24): ИИ-помощник отвечает по вики — экспериментально.
   * Одна и та же в Центре и в меню в игре. Плагины не упоминаем — это сюрприз на потом.
   */
  import Icon, { type IconName } from './Icon.svelte';
  import { NEWS_ID } from '../updateNews';

  let { onClose, onWiki, inGame = false }: { onClose: () => void; onWiki: () => void; inGame?: boolean } = $props();

  const ART = 'https://wiki.nova-rp.com/img/wiki/';
  const arts = [`${ART}resources/vehicles-card.webp`, `${ART}resources/inventory.webp`, `${ART}catalog-3d/pets.webp`];
  let broken = $state<Record<string, boolean>>({});

  const more: { icon: IconName; title: string; text: string }[] = [
    { icon: 'route', title: 'Метка в телефоне', text: 'Спросите «где…» — помощник подскажет путь: K › GPS › Работы › …' },
    { icon: 'book', title: 'Картинки и ссылки', text: 'Под ответом фото из вики. Нажмите — откроется статья.' },
    { icon: 'mic', title: 'Голосом в игре', text: 'Сам поймёт, что вопрос про игру, а не про правила.' },
    { icon: 'shield', title: 'Только по вики', text: 'Цены и места берёт из вики. Не нашёл — так и скажет.' },
    { icon: 'thumbdown', title: 'Может ошибаться', text: 'Это экспериментально: проверяйте по ссылкам, неверный ответ отметьте пальцем вниз.' },
    { icon: 'scale', title: 'Правила — как раньше', text: 'Вопросы про DM, деморган и законы — кнопки «Правила» и «Законы».' },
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
      <p>Коротко о новом в этом обновлении.</p>
    </header>

    <section class="hero">
      <div class="txt">
        <span class="tag">Новое</span><span class="tag exp">Экспериментально</span>
        <h3>ИИ-помощник знает всю вики</h3>
        <p>Спросите своими словами: сколько стоит машина, где устроиться на работу, как пройти квест, что даёт навык. В помощнике новая кнопка «Вики» — ответ придёт по вики NOVA, с картинкой и ссылками{inGame ? ', прямо в игре' : ''}.</p>
        <div class="btns">
          <button class="go" onclick={onWiki}><Icon name="chat" size={16} />Спросить помощника</button>
          <button class="ok" onclick={onClose}>Понятно</button>
        </div>
      </div>
      <div class="art" aria-hidden="true">
        {#each arts as a, i (a)}
          {#if !broken[a]}<img class="a{i}" src={a} alt="" onerror={() => (broken[a] = true)} />{/if}
        {/each}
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
  .tag.exp { margin-left: 6px; background: rgba(255, 140, 50, 0.16); color: #ffb37a; border: 1px solid rgba(255, 140, 50, 0.4); }
  .tag { display: inline-block; padding: 3px 10px; border-radius: 999px; background: #ffc300; color: #1c1917; font-size: 11.5px; font-weight: 800; }
  h3 { margin: 12px 0 8px; font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: 26px; line-height: 1.1; }
  .txt p { margin: 0 0 16px; color: #d3d2d6; font-size: 14px; line-height: 1.55; }
  .go { display: inline-flex; align-items: center; gap: 8px; height: 42px; padding: 0 20px; border: 0; border-radius: 999px; background: #ffc300; color: #1c1917; font: inherit; font-weight: 800; font-size: 14px; cursor: pointer; }
  .go:hover { background: #ffd23f; }
  .art { position: relative; min-height: 170px; }
  .art img { position: absolute; object-fit: contain; filter: drop-shadow(0 16px 24px rgba(0, 0, 0, 0.55)); }
  .a0 { width: 92%; right: -6%; top: 2%; }
  .a1 { width: 52%; left: -2%; bottom: -4%; }
  .a2 { width: 34%; right: -3%; bottom: -8%; }

  .more { list-style: none; margin: 12px 0 2px; padding: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .more li { display: flex; gap: 12px; padding: 12px 14px; border-radius: 16px; background: #18181b; border: 1px solid rgba(255, 255, 255, 0.05); }
  .ic { flex-shrink: 0; width: 38px; height: 38px; display: grid; place-items: center; border-radius: 12px; background: rgba(255, 195, 0, 0.12); color: #ffc300; }
  .more b { display: block; font-size: 14px; margin: 1px 0 3px; }
  .more p { margin: 0; color: #a4a3a8; font-size: 13px; line-height: 1.45; }

  .btns { display: flex; gap: 8px; flex-wrap: wrap; }
  .ok { height: 42px; padding: 0 28px; border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 999px; background: #1f1f23; color: #fff; font: inherit; font-weight: 700; font-size: 14px; cursor: pointer; }
  .ok:hover { background: #2a2a2f; }

  @media (max-width: 820px) { .more { grid-template-columns: repeat(2, 1fr); } }
  @media (max-width: 620px) { .hero { grid-template-columns: 1fr; } .art { display: none; } .more { grid-template-columns: 1fr; } }
  @keyframes fade { from { opacity: 0; } }
  @keyframes pop { from { opacity: 0; transform: translateY(10px) scale(0.98); } }
  @media (prefers-reduced-motion: reduce) { .bd, .nw { animation: none; } }
</style>
