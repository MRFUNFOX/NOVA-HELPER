<script lang="ts">
  /**
   * Выбор сервера для «Законов» и помощника. Утверждено владельцем 30.11.2026 (премиум-вариант по видео),
   * логотипы — оригиналы с сайта NOVA (03.12.2026). Онлайн серверов не показываем — решение владельца.
   *
   * Карточки встают в ряд, если хватает места, иначе — столбиком (узкое окно, панель помощника).
   * Живое (свет за курсором, наклон, блик) — только с премиум-эффектами (класс fx на <html>).
   */
  import { onMount } from 'svelte';
  import { app } from '../state.svelte';
  import { SERVERS, type Server } from '../servers';
  import Icon from './Icon.svelte';

  let { where = 'page' }: { where?: 'page' | 'panel' | 'game' } = $props();

  const uid = $props.id();
  let chosen = $state<string | null>(null);
  const current = $derived(app.server);
  const again = $derived(!!current && app.pickServer);

  function choose(s: Server, e?: MouseEvent) {
    if (chosen) return;
    if (e) {
      const card = e.currentTarget as HTMLElement;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--px', `${e.clientX - r.left}px`);
      card.style.setProperty('--py', `${e.clientY - r.top}px`);
    }
    chosen = s.id;
    // Дать увидеть выбор и сразу открыть законы (раньше ждали 0,85 с — владелец попросил убрать задержки, 01.01.2027)
    setTimeout(() => app.setServer(s.id), document.documentElement.classList.contains('fx') ? 320 : 120);
  }

  function move(e: PointerEvent) {
    const c = e.currentTarget as HTMLElement;
    const r = c.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    c.style.setProperty('--mx', `${x}px`);
    c.style.setProperty('--my', `${y}px`);
    c.style.setProperty('--ry', `${((x / r.width - 0.5) * 5).toFixed(2)}deg`);
    c.style.setProperty('--rx', `${((0.5 - y / r.height) * 4).toFixed(2)}deg`);
  }
  function leave(e: PointerEvent) {
    const c = e.currentTarget as HTMLElement;
    c.style.setProperty('--ry', '0deg');
    c.style.setProperty('--rx', '0deg');
  }

  // 1, 2, 3 — выбрать с клавиатуры (если не печатают в поле)
  onMount(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, [contenteditable]') || e.ctrlKey || e.altKey || e.metaKey) return;
      const s = SERVERS[Number(e.key) - 1];
      if (s) { e.preventDefault(); choose(s); }
      else if (e.key === 'Escape' && again) app.pickServer = false;
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  const accent = $derived(SERVERS.find((s) => s.id === chosen)?.color);
</script>

<section class="pick {where}" class:picked={!!chosen} style:--c={accent} aria-labelledby="{uid}-t">
  <h2 id="{uid}-t">{#each (again ? 'Сменить сервер' : 'Какой у вас сервер?').split(' ') as w, i (i)}<span style:--w={i}>{w}</span>{' '}{/each}</h2>
  <p class="lead">
    Законы штата у каждого сервера свои. Выберите свой — {where === 'panel' ? 'помощник будет отвечать' : 'раздел «Законы» и ИИ-помощник будут отвечать'} по нему.
    {#if where !== 'panel'}Правила проекта общие для всех.{/if}
  </p>

  <div class="row" role="radiogroup" aria-label="Сервер">
    {#each SERVERS as s, i (s.id)}
      <div class="slot" style:--i={i}>
        <button class="card" class:sel={chosen === s.id} class:now={!chosen && current === s.id}
          role="radio" aria-checked={(chosen ?? current) === s.id}
          style:--c={s.color} style:--m="url({s.logo})"
          onclick={(e) => choose(s, e)} onpointermove={move} onpointerleave={leave} disabled={!!chosen && chosen !== s.id}>
          <span class="aura" aria-hidden="true"></span><span class="spot" aria-hidden="true"></span><span class="edge" aria-hidden="true"></span>
          {#if chosen === s.id}<span class="ripple" aria-hidden="true"></span>{/if}
          <span class="check" aria-hidden="true"><Icon name="check" size={18} /></span>
          <span class="logo"><img src={s.logo} alt="" draggable="false" /><span class="sheen" aria-hidden="true"></span></span>
          <span class="text">
            <span class="name">{s.name}</span>
            <span class="tag">{s.tag}</span>
          </span>
          <span class="cta">
            <kbd>{i + 1}</kbd>
            <span class="btn-pick">{chosen === s.id ? 'Выбран' : current === s.id ? 'Сейчас' : 'Выбрать'}</span>
          </span>
        </button>
      </div>
    {/each}
  </div>

  <div class="foot">
    {#if chosen}
      <span class="done"><Icon name="check" size={16} />Теперь всё по законам <b>{SERVERS.find((s) => s.id === chosen)?.name}</b></span>
    {:else if again}
      <button class="link" onclick={() => (app.pickServer = false)}>Отмена</button>
    {:else}
      <span class="note">Сменить сервер можно в любой момент — {where === 'game' ? 'в окне «Законы»' : 'в разделе «Законы»'} или в Настройках</span>
    {/if}
  </div>
</section>

<style>
  .pick {
    --ease: cubic-bezier(.16, 1, .3, 1);
    --spring: cubic-bezier(.34, 1.56, .64, 1);
    container-type: inline-size;
    display: flex; flex-direction: column; text-align: center;
    padding: 28px 24px 22px; min-height: 100%; position: relative;
  }
  .pick::before {
    content: ''; position: absolute; inset: 0; pointer-events: none;
    background: radial-gradient(700px 320px at 50% -10%, color-mix(in oklab, var(--c, #ffffff) 7%, transparent), transparent 70%);
    transition: background 1s;
  }
  .pick.panel { padding: 18px 14px 14px; min-height: 0; }
  .pick.panel::before { display: none; }
  .panel .foot:not(:has(.done, .link)) { display: none; }
  h2 { margin: 4px 0 10px; font-size: 26px; font-weight: 800; letter-spacing: -.02em; }
  .panel h2 { font-size: 19px; margin-bottom: 6px; }
  h2 span { display: inline-block; }
  .lead { margin: 0 auto 22px; max-width: 520px; color: var(--text-dim); font-size: var(--fs-sm, 14px); line-height: 1.55; text-wrap: pretty; }
  .panel .lead { margin-bottom: 14px; font-size: 13px; }

  .row { display: grid; grid-template-columns: 1fr; gap: 10px; perspective: 1100px; }
  @container (min-width: 600px) { .row { grid-template-columns: repeat(3, 1fr); gap: 14px; flex: 1; max-height: 420px; } }
  .slot { display: flex; }

  /* ── Карточка: в узком — строкой (логотип слева), в широком — колонкой ── */
  .card {
    --mx: 50%; --my: 30%; --rx: 0deg; --ry: 0deg;
    flex: 1; position: relative; overflow: hidden; isolation: isolate;
    display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 14px;
    padding: 12px 14px; border-radius: 16px; text-align: left; color: var(--text);
    border: 1px solid rgba(255, 255, 255, .07);
    background: linear-gradient(100deg, color-mix(in oklab, var(--c) 15%, #17191c) 0%, #17191c 62%);
    transform: rotateX(var(--rx)) rotateY(var(--ry));
    transition: transform .6s var(--ease), opacity .5s var(--ease), filter .5s var(--ease), box-shadow .6s var(--ease), border-color .4s;
    cursor: pointer; font: inherit;
  }
  @container (min-width: 600px) {
    .card {
      grid-template-columns: 1fr; justify-items: center; align-content: center; gap: 0; text-align: center;
      padding: 26px 20px 22px; border-radius: 22px;
      background: linear-gradient(180deg, color-mix(in oklab, var(--c) 17%, #17191c) 0%, #17191c 68%);
    }
  }
  .card:focus-visible { outline: 2px solid var(--c); outline-offset: 3px; }

  .aura { position: absolute; z-index: -2; width: 120%; aspect-ratio: 1; left: -10%; top: -62%; border-radius: 50%;
    background: radial-gradient(closest-side, color-mix(in oklab, var(--c) 30%, transparent), transparent); opacity: .5; transition: opacity .6s; }
  .spot { position: absolute; inset: 0; z-index: -1; opacity: 0; transition: opacity .5s;
    background: radial-gradient(380px circle at var(--mx) var(--my), color-mix(in oklab, var(--c) 20%, transparent), transparent 62%); }
  .edge { position: absolute; inset: 0; border-radius: inherit; padding: 1.5px; pointer-events: none; opacity: 0; transition: opacity .5s;
    background: radial-gradient(300px circle at var(--mx) var(--my), var(--c), transparent 72%);
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
    mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); mask-composite: exclude; }

  .logo { position: relative; width: 52px; height: 52px; flex: none; transition: transform .7s var(--ease); }
  @container (min-width: 600px) { .logo { width: 120px; height: 120px; margin-bottom: 22px; transform: translateZ(40px); } }
  .logo img { width: 100%; height: 100%; display: block; object-fit: contain; transition: filter .6s;
    filter: drop-shadow(0 8px 22px color-mix(in oklab, var(--c) 26%, transparent)); }
  .sheen { position: absolute; inset: 0; -webkit-mask: var(--m) center / contain no-repeat; mask: var(--m) center / contain no-repeat;
    background: linear-gradient(105deg, transparent 38%, rgba(255, 255, 255, .6) 50%, transparent 62%) no-repeat; background-size: 260% 100%; background-position: 160% 0; }

  .text { display: grid; gap: 2px; min-width: 0; }
  .name { font-size: 19px; font-weight: 800; letter-spacing: -.01em; }
  .tag { font-size: 13px; line-height: 1.4; color: var(--text-dim); }
  @container (min-width: 600px) {
    .text { gap: 6px; justify-items: center; }
    .name { font-size: 28px; }
    .tag { font-size: 14px; max-width: 240px; min-height: 2.8em; }
  }

  .cta { display: flex; align-items: center; gap: 8px; }
  @container (min-width: 600px) { .cta { margin-top: 18px; height: 38px; } }
  kbd { font: 600 12px/1 inherit; display: inline-grid; place-items: center; min-width: 24px; height: 24px; padding: 0 7px; border-radius: 7px;
    color: var(--text-dim); background: rgba(255, 255, 255, .05); border: 1px solid rgba(255, 255, 255, .1); border-bottom-width: 2px; }
  .game kbd, .panel kbd { display: none; }
  .btn-pick { display: inline-grid; place-items: center; height: 34px; padding: 0 16px; border-radius: 999px; font-weight: 700; font-size: 13.5px;
    color: #111; background: var(--c); box-shadow: 0 8px 22px -10px var(--c);
    transition: opacity .45s var(--ease), transform .55s var(--spring); }

  .check { position: absolute; top: 12px; right: 12px; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center;
    color: #111; background: var(--c); transform: scale(0); box-shadow: 0 0 0 5px color-mix(in oklab, var(--c) 22%, transparent); }
  @container (max-width: 599px) { .check { display: none; } }

  .now { border-color: color-mix(in oklab, var(--c) 45%, transparent); }

  /* Наведение — в обоих режимах; «живое» — только с эффектами */
  .card:hover:not(:disabled) { border-color: transparent; box-shadow: 0 30px 60px -34px color-mix(in oklab, var(--c) 70%, transparent), 0 0 0 1px rgba(255, 255, 255, .05); }
  .card:hover .aura { opacity: .95; }
  .card:hover .edge { opacity: 1; }
  :global(html.fx) .card:hover .spot { opacity: 1; }
  :global(html.fx) .card:hover:not(:disabled) { transform: translateY(-4px) rotateX(var(--rx)) rotateY(var(--ry)); }
  :global(html.fx) .card:hover .logo { transform: translateY(-2px) scale(1.06); }
  @container (min-width: 600px) { :global(html.fx) .card:hover .logo { transform: translateZ(40px) translateY(-4px) scale(1.06); } }
  .card:hover .logo img { filter: drop-shadow(0 12px 32px color-mix(in oklab, var(--c) 55%, transparent)); }
  :global(html.fx) .card:hover .sheen { animation: sheen 1.2s var(--ease) .1s both; }
  @keyframes sheen { to { background-position: -60% 0; } }
  .row:has(.card:hover:not(:disabled)) .card:not(:hover) { opacity: .55; filter: saturate(.6) brightness(.88); }

  /* Выбор */
  .card:disabled { cursor: default; }
  .picked .card:not(.sel) { opacity: 0; transform: translateY(14px) scale(.95); filter: blur(5px) saturate(.4); transition-duration: .6s; }
  .card.sel { border-color: transparent; box-shadow: 0 40px 90px -40px color-mix(in oklab, var(--c) 80%, transparent); }
  .card.sel .edge { opacity: 1; background: var(--c); }
  .card.sel .aura { opacity: 1; }
  .card.sel .check { animation: pop .6s var(--spring) .2s forwards; }
  @keyframes pop { to { transform: scale(1); } }
  .ripple { position: absolute; left: var(--px, 50%); top: var(--py, 50%); width: 30px; height: 30px; margin: -15px 0 0 -15px; border-radius: 50%;
    background: radial-gradient(closest-side, color-mix(in oklab, var(--c) 70%, transparent), transparent); pointer-events: none; z-index: -1;
    animation: rip 1.1s var(--ease) forwards; }
  @keyframes rip { to { transform: scale(40); opacity: 0; } }

  /* Появление — только с эффектами, заполнение backwards (урок 02.12: both оставлял размытие) */
  :global(html.fx) h2 span { animation: word .9s var(--ease) backwards; animation-delay: calc(.1s + var(--w) * .07s); }
  @keyframes word { from { opacity: 0; transform: translateY(12px); filter: blur(6px); } }
  :global(html.fx) .lead { animation: fade .8s var(--ease) .35s backwards; }
  :global(html.fx) .slot { animation: rise 1s var(--ease) backwards; animation-delay: calc(.4s + var(--i) * .09s); }
  @keyframes fade { from { opacity: 0; transform: translateY(8px); } }
  @keyframes rise { from { opacity: 0; transform: translateY(30px) scale(.96); filter: blur(8px); } }

  .foot { min-height: 22px; margin-top: 16px; font-size: 13px; color: var(--text-muted); display: flex; justify-content: center; align-items: center; }
  .done { display: inline-flex; align-items: center; gap: 8px; color: var(--text); }
  .done :global(svg) { color: var(--c); }
  .link { border: 0; background: none; color: var(--text-dim); font: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; padding: 4px 8px; }
  .link:hover { color: var(--text); }

  @media (prefers-reduced-motion: reduce) {
    .pick *, .pick *::before, .pick *::after { animation-duration: .01ms !important; animation-delay: 0s !important; transition-duration: .01ms !important; }
    .card { transform: none !important; }
  }
</style>
