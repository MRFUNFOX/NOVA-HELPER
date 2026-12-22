<script lang="ts">
  /**
   * Плашка «Что нового» после обновления: новый вид правил и законов — сравнение «было / стало».
   * Одна и та же в Центре и в меню в игре. Четыре карточки ниже — 2×2.
   */
  import Icon, { type IconName } from './Icon.svelte';
  import { NEWS_ID } from '../updateNews';
  let { onClose, onGo, inGame = false }: { onClose: () => void; onGo: () => void; inGame?: boolean } = $props();
  // Снимки страницы «Общие правила проекта», п. 4.6 — до и после (сняты в самой программе)
  import before from '../../assets/news-rules-before.webp';
  import after from '../../assets/news-rules-after.webp';
  import pinBefore from '../../assets/news-pin-before.webp';
  import pinAfter from '../../assets/news-pin-after.webp';
  const more: { icon: IconName; title: string; text: string }[] = [
    { icon: 'layers', title: 'Понятная иерархия', text: 'Разделы — по центру, статьи — строкой заголовка, подпункты — с полосой под пунктом.' },
    { icon: 'info', title: 'Пометки цветом', text: 'Примечания — синие, исключения — зелёные, поправки — тонкой строкой над пунктом.' },
    { icon: 'window', title: 'Во всю ширину', text: 'В Центре правила и законы на всё окно, список документов прижат слева.' },
  ];
  // Сравнение: ползунок делит снимок — слева «было», справа «стало»
  let pos = $state(50);
  let box: HTMLElement | undefined = $state();
  let drag = false;
  function move(e: PointerEvent) {
    if (!drag || !box) return;
    const r = box.getBoundingClientRect();
    pos = Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100));
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
  }
</script>

<svelte:window onkeydown={onKey} onpointerup={() => (drag = false)} onpointermove={move} />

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
        <h3>Правила и законы: новый вид</h3>
        <p>Сразу видно, где раздел, где статья, где пункт и подпункт. Примечания и исключения не сливаются с текстом, а наказания стоят прямо под пунктом.</p>
        <div class="btns">
          <button class="go" onclick={onGo}><Icon name="scroll" size={16} />Открыть правила</button>
          <button class="ok" onclick={onClose}>Понятно</button>
        </div>
      </div>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="cmp" bind:this={box} style:--p="{pos}%" onpointerdown={(e) => { drag = true; move(e); }}>
          <img src={after} alt="Стало: новый вид правил" draggable="false" />
          <img class="was" src={before} alt="Было: старый вид правил" draggable="false" />
          <span class="lb l">Было</span><span class="lb r">Стало</span>
          <span class="knob" aria-hidden="true"><Icon name="chevron" size={14} /><Icon name="chevron" size={14} /></span>
          <input class="rng" type="range" min="0" max="100" bind:value={pos} aria-label="Сравнить: было и стало" />
        </div>
    </section>

    <section class="pinrow">
      <div class="ptxt">
        <span class="ic"><Icon name="pin" size={18} /></span>
        <h4>Закреп: видно, откуда пункт</h4>
        <p>Над пунктом — документ и глава или раздел, рядом с номером — название статьи или раздела. Законы — жёлтым, правила — алым, чтобы не перепутать.</p>
      </div>
      <figure><figcaption>Было</figcaption><img src={pinBefore} alt="Было: закреп без пути" /></figure>
      <figure><figcaption class="now">Стало</figcaption><img src={pinAfter} alt="Стало: закреп с путём и названием раздела" /></figure>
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
  .bd { position: fixed; inset: 0; z-index: 90; display: grid; place-items: center; padding: 16px; background: rgba(5, 5, 7, 0.72); backdrop-filter: blur(6px); animation: fade 0.2s ease-out; }
  .bd.game { background: rgba(5, 5, 7, 0.55); }
  .nw {
    position: relative; width: min(1200px, 100%); max-height: 100%; overflow-y: auto; overflow-x: hidden;
    padding: 22px 28px 18px; border-radius: 24px; background: #111113; border: 1px solid rgba(255, 255, 255, 0.07);
    box-shadow: 0 30px 80px rgba(0, 0, 0, 0.6); color: #f2f1ee; animation: pop 0.28s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .glow { position: absolute; inset: -120px -60px auto auto; width: 420px; height: 320px; pointer-events: none; background: radial-gradient(closest-side, rgba(255, 195, 0, 0.22), transparent); }
  .x { position: absolute; top: 16px; right: 16px; z-index: 1; width: 36px; height: 36px; display: grid; place-items: center; border: 0; border-radius: 999px; background: rgba(255, 255, 255, 0.06); color: #c9c8cc; cursor: pointer; }
  .x:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }

  header { position: relative; }
  .ver { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 12px; border-radius: 999px; background: rgba(255, 195, 0, 0.14); color: #ffc300; font-size: 12.5px; font-weight: 700; }
  h2 { margin: 12px 0 4px; font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: 34px; line-height: 1.05; letter-spacing: -0.01em; }
  header p { margin: 0; color: #a4a3a8; font-size: 14.5px; }

  .hero { position: relative; margin-top: 18px; display: grid; grid-template-columns: 1fr; gap: 18px; min-height: 0; padding: 20px 24px; border-radius: 20px; overflow: hidden; background: linear-gradient(135deg, #1d1a12 0%, #161618 55%); border: 1px solid rgba(255, 195, 0, 0.22); }
  .tag { display: inline-block; padding: 3px 10px; border-radius: 999px; background: #ffc300; color: #1c1917; font-size: 11.5px; font-weight: 800; }
  h3 { margin: 12px 0 8px; font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: 26px; line-height: 1.1; }
  .txt p { margin: 0 0 16px; color: #d3d2d6; font-size: 14px; line-height: 1.55; }
  .go { display: inline-flex; align-items: center; gap: 8px; height: 42px; padding: 0 20px; border: 0; border-radius: 999px; background: #ffc300; color: #1c1917; font: inherit; font-weight: 800; font-size: 14px; cursor: pointer; }
  .go:hover { background: #ffd23f; }

  .txt { display: grid; grid-template-columns: 1fr auto; column-gap: 24px; align-items: end; }
  .txt .tag, .txt h3, .txt p { grid-column: 1; }
  .txt .tag { justify-self: start; }
  .txt p { margin-bottom: 0; }
  .txt .btns { grid-column: 2; grid-row: 1 / span 3; }

  /* Сравнение «было / стало» ползунком */
  .cmp { --p: 50%; position: relative; border-radius: 14px; overflow: hidden; aspect-ratio: 1280 / 390; cursor: ew-resize; user-select: none; touch-action: none; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08); }
  .cmp img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center top; pointer-events: none; }
  .cmp .was { clip-path: inset(0 calc(100% - var(--p)) 0 0); }
  .cmp::after { content: ''; position: absolute; top: 0; bottom: 0; left: var(--p); width: 2px; margin-left: -1px; background: #ffc300; box-shadow: 0 0 12px rgba(255, 195, 0, 0.6); }
  .knob { position: absolute; top: 50%; left: var(--p); z-index: 1; display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; margin: -20px 0 0 -20px; border-radius: 50%; background: #ffc300; color: #1c1917; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.5); }
  .knob :global(svg:first-child) { transform: rotate(180deg); margin-right: -4px; }
  .lb { position: absolute; top: 12px; z-index: 1; padding: 4px 10px; border-radius: 999px; background: rgba(10, 10, 12, 0.8); color: #d3d2d6; font-size: 12px; font-weight: 800; }
  .lb.l { left: 12px; }
  .lb.r { right: 12px; background: #ffc300; color: #1c1917; }
  .rng { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; pointer-events: none; }
  .cmp:has(.rng:focus-visible) { outline: 2px solid #ffc300; outline-offset: 2px; }

  .pinrow figure { margin: 0; }
  figcaption { margin: 0 0 6px 2px; font-size: 12px; font-weight: 800; color: #a4a3a8; }
  figcaption.now { color: #ffc300; }
  .pinrow img { border-radius: 12px; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08); }

  /* Закреп: было / стало */
  .pinrow { margin-top: 12px; display: grid; grid-template-columns: 1fr 240px 240px; gap: 12px; align-items: start; padding: 12px 16px; border-radius: 20px; background: #18181b; border: 1px solid rgba(255, 255, 255, 0.05); }
  .ptxt h4 { margin: 10px 0 6px; font-size: 16px; font-weight: 800; }
  .ptxt p { margin: 0; color: #a4a3a8; font-size: 13px; line-height: 1.5; }
  .pinrow img { display: block; width: 100%; }
  .ptxt .ic { display: grid; }

  .more { list-style: none; margin: 12px 0 2px; padding: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .more li { display: flex; gap: 12px; padding: 12px 14px; border-radius: 16px; background: #18181b; border: 1px solid rgba(255, 255, 255, 0.05); }
  .ic { flex-shrink: 0; width: 38px; height: 38px; display: grid; place-items: center; border-radius: 12px; background: rgba(255, 195, 0, 0.12); color: #ffc300; }
  .more b { display: block; font-size: 14px; margin: 1px 0 3px; }
  .more p { margin: 0; color: #a4a3a8; font-size: 13px; line-height: 1.45; }

  .btns { display: flex; gap: 8px; flex-wrap: wrap; }
  .ok { height: 42px; padding: 0 28px; border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 999px; background: #1f1f23; color: #fff; font: inherit; font-weight: 700; font-size: 14px; cursor: pointer; }
  .ok:hover { background: #2a2a2f; }

  @media (max-width: 620px) { .txt { grid-template-columns: 1fr; } .txt .btns { grid-column: 1; grid-row: auto; margin-top: 14px; } .pinrow { grid-template-columns: 1fr 1fr; } .ptxt { grid-column: 1 / -1; } .more { grid-template-columns: 1fr; } }
  @keyframes fade { from { opacity: 0; } }
  @keyframes pop { from { opacity: 0; transform: translateY(10px) scale(0.98); } }
  @media (prefers-reduced-motion: reduce) { .bd, .nw { animation: none; } }
</style>
