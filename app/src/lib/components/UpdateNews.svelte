<script lang="ts">
  /**
   * Плашка «Что нового» после обновления: «Мероприятия». Одна и та же в Центре и в меню в игре.
   * Сцены мероприятий сменяют друг друга акварелью, поверх — настоящая карточка напоминания,
   * внизу лента всех мероприятий: напоминания можно включить прямо здесь.
   */
  import Icon from './Icon.svelte';
  import EventNotice from './EventNotice.svelte';
  import { NEWS_ID } from '../updateNews';
  import { nextStart } from '../events';
  import { events } from '../events.svelte';
  import { eventArt } from '../eventArt';
  import { curtain } from '../watercolor';
  import { backend } from '../backend';
  let { onClose, onGo, inGame = false }: { onClose: () => void; onGo: () => void; inGame?: boolean } = $props();

  // Порядок показа: сначала самые эффектные сцены
  const FIRST = ['foundry', 'airdrop', 'carrier', 'sub', 'bank', 'control', 'trucks', 'business'];
  const all = events.list;
  const list = [...FIRST.flatMap((id) => all.find((e) => e.id === id) ?? []), ...all.filter((e) => !FIRST.includes(e.id))];
  const MINS = [15, 5, 30, 10];
  const HOLD = 6500;

  let now = $state(Date.now());
  $effect(() => { const t = setInterval(() => (now = Date.now()), 1000); return () => clearInterval(t); });
  const hm = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const wd = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' });
  /** Не сегодня — с днём недели: «сб 19:55» */
  const when = (t: number) => (new Date(t).toDateString() === new Date(now).toDateString() ? '' : wd.format(t) + ' ') + hm.format(t);
  const two = (n: number) => String(n).padStart(2, '0');
  function left(ms: number) { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600); if (h >= 24) return `${Math.floor(h / 24)} дн ${h % 24} ч`; return `${two(h)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`; }

  let cur = $state(0);
  /** Игрок выбрал сцену сам — дальше не листаем */
  let auto = $state(true);
  const e = $derived(list[cur]!);
  const at = $derived(nextStart(e, now));
  const count = $derived(events.list.filter((x) => events.leads(x.id).length).length);

  let stage: HTMLElement | undefined = $state();
  let canvas: HTMLCanvasElement | undefined = $state();
  let strip: HTMLElement | undefined = $state();
  const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let paint: ReturnType<typeof curtain> | undefined;
  let shown: HTMLImageElement | null = null;

  $effect(() => {
    if (!canvas || !stage) return;
    const n = cur, st = stage; let raf = 0, dead = false;
    paint ??= curtain(canvas);
    const p = paint, img = new Image(); img.src = eventArt(list[n]!.id);
    void img.decode().then(() => {
      if (dead) return;
      const prev = shown, dur = p.start(st.clientWidth, st.clientHeight, n * 7 + 3);
      let zero = 0, last = 0;
      const tick = (t: number) => {
        zero ||= t;
        // 30 кадров в секунду: заливке хватает, а игре легче
        if (t - last > 30 || !last) { last = t; const v = calm ? 99 : (t - zero) / 1000; p.draw(v, prev, img); if (v > dur) { shown = img; return; } }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }).catch(() => {});
    const el = strip?.children[n] as HTMLElement | undefined;
    if (el && strip) strip.scrollTo({ left: el.offsetLeft - strip.clientWidth / 2 + el.clientWidth / 2, behavior: calm ? 'auto' : 'smooth' });
    // Не доиграла — считаем картинку показанной, чтобы следующая легла на неё
    return () => { dead = true; cancelAnimationFrame(raf); if (img.complete && img.naturalWidth) shown = img; };
  });
  // Окно поменяло размер — перерисовать без анимации
  $effect(() => {
    if (!stage) return;
    const st = stage, ro = new ResizeObserver(() => { if (paint && shown) { paint.start(st.clientWidth, st.clientHeight, 1); paint.draw(99, null, shown); } });
    ro.observe(st); return () => ro.disconnect();
  });
  $effect(() => { if (!auto || calm) return; const t = setTimeout(() => (cur = (cur + 1) % list.length), HOLD); void cur; return () => clearTimeout(t); });

  function pick(i: number) { auto = false; cur = i; }
  function wheel(ev: WheelEvent) { if (!strip || Math.abs(ev.deltaY) < Math.abs(ev.deltaX)) return; ev.preventDefault(); strip.scrollLeft += ev.deltaY; }
  $effect(() => { const s = strip; if (!s) return; s.addEventListener('wheel', wheel, { passive: false }); return () => s.removeEventListener('wheel', wheel); });
  function onKey(ev: KeyboardEvent) {
    if (ev.key === 'Escape') { ev.stopPropagation(); onClose(); }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="bd" class:game={inGame}>
  <div class="nw" role="dialog" aria-modal="true" aria-labelledby="nw-title">
    <div class="stage" bind:this={stage} aria-hidden="true"><canvas bind:this={canvas}></canvas></div>
    <button class="x" onclick={onClose} aria-label="Закрыть"><Icon name="close" size={18} /></button>

    <div class="main">
      <div class="say">
        <span class="tag">Обновление {NEWS_ID}</span>
        <h2 id="nw-title">Мероприятия</h2>
        <p class="sub">Все мероприятия NOVA по вашим часам. Выберите нужные, и хелпер напомнит за 30, 15, 10 и 5 минут прямо в игре.</p>
        <div class="cta">
          <button class="go" onclick={onGo}>Открыть мероприятия</button>
          <button class="ok" onclick={() => { auto = false; void backend.eventsExample(e.id).catch(() => {}); }}><Icon name="speaker" size={17} />Показать со звуком</button>
          <button class="ok" onclick={onClose}>Понятно</button>
        </div>
      </div>
      <div class="live">
        <div class="demo" aria-hidden="true">{#key cur}<EventNotice id={e.id} name={e.name} mins={MINS[cur % 4]!} start={at} secs={auto && !calm ? HOLD / 1000 : 9999} />{/key}</div>
        <div class="clock"><span>{e.name} начнётся через</span><b>{left(at - now)}</b></div>
      </div>
    </div>

    <div class="foot">
      <p class="lead">{count ? `Напоминания включены: ${count}` : 'Включите напоминания прямо здесь'}</p>
      <div class="strip" bind:this={strip}>
        {#each list as x, i (x.id)}
          {@const on = events.leads(x.id).length > 0}
          <div class="ev" class:cur={i === cur} class:on>
            <button class="pic" onclick={() => pick(i)} aria-label="Показать: {x.name}"><img src={eventArt(x.id)} alt="" draggable="false" /><span><b>{x.name}</b><small>{when(nextStart(x, now))}</small></span></button>
            <button class="bell" aria-pressed={on} title={on ? 'Не напоминать' : 'Напоминать за 30, 15, 10 и 5 минут'} aria-label="{on ? 'Не напоминать' : 'Напоминать'}: {x.name}" onclick={() => events.toggleAll(x.id)}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill={on ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.2 8.4a4.8 4.8 0 0 1 9.6 0c0 4 1.7 5.2 1.7 5.2h-13s1.7-1.2 1.7-5.2Z" /><path d="M8.5 16.4a1.7 1.7 0 0 0 3 0" fill="none" /></svg>
            </button>
          </div>
        {/each}
      </div>
      <ul class="more">
        <li><b>Время</b> показано по вашим часам</li>
        <li><b>Громкость</b> меняется в настройках, раздел «Звук»</li>
        <li><b>Настройки в игре</b> теперь как в Центре</li>
      </ul>
    </div>
  </div>
</div>

<style>
  @font-face {
    font-family: 'NovaWord';
    src: url('../../assets/fonts/montserrat-cyrillic-900-italic.woff2') format('woff2');
    font-weight: 900; font-style: italic; font-display: block; unicode-range: U+0400-04FF;
  }
  .bd { position: fixed; inset: 0; z-index: 90; display: grid; place-items: center; padding: 16px; background: rgba(5, 5, 7, 0.78); animation: fade 0.25s ease-out; }
  .bd.game { background: rgba(5, 5, 7, 0.6); }
  .nw { --side: 44px; position: relative; isolation: isolate; display: flex; flex-direction: column; width: min(1240px, 100%); height: min(760px, 100%); overflow: hidden; border-radius: 26px; background: #0b0b0d; color: #fff; box-shadow: 0 0 0 1px rgb(255 255 255 / 0.08), 0 40px 100px rgb(0 0 0 / 0.7); }
  .stage { position: absolute; inset: 0; z-index: -1; }
  .stage canvas { display: block; width: 100%; height: 100%; }
  .stage::after { content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, rgb(8 8 10 / 0.8), rgb(8 8 10 / 0.42) 40%, transparent 64%), linear-gradient(0deg, rgb(8 8 10 / 0.95) 8%, rgb(8 8 10 / 0.62) 26%, transparent 46%); }
  button { font: inherit; color: inherit; border: 0; cursor: pointer; }
  button:focus-visible { outline: 2px solid #ffc300; outline-offset: 2px; }
  p, h2, ul { margin: 0; padding: 0; list-style: none; }
  .x { position: absolute; top: 18px; right: 18px; z-index: 2; width: 38px; height: 38px; display: grid; place-items: center; border-radius: 50%; background: rgb(0 0 0 / 0.55); }
  .x:hover { background: rgb(0 0 0 / 0.8); }

  .main { flex: 1; min-height: 0; display: flex; justify-content: space-between; gap: 24px; padding: 40px var(--side) 0; }
  .say { display: flex; flex-direction: column; justify-content: center; align-items: flex-start; max-width: 560px; }
  .tag { padding: 5px 11px; border-radius: 8px; background: #ffc300; color: #141210; font-size: 13px; font-weight: 800; }
  h2 { margin-top: 16px; font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: clamp(44px, 5.8vw, 78px); line-height: 0.95; letter-spacing: -0.035em; text-shadow: 0 6px 40px rgb(0 0 0 / 0.6); }
  .sub { margin-top: 16px; max-width: 480px; font-size: 17px; font-weight: 500; line-height: 1.45; text-wrap: balance; color: #e4e4e6; text-shadow: 0 1px 12px rgb(0 0 0 / 0.8); }
  .cta { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 24px; }
  .go, .ok { display: inline-flex; align-items: center; gap: 8px; height: 48px; padding: 0 22px; border-radius: 999px; font-size: 15px; font-weight: 700; white-space: nowrap; }
  .go { background: #ffc300; color: #141210; font-weight: 800; }
  .go:hover { background: #ffd23f; }
  .ok { background: rgb(18 18 21 / 0.82); }
  .ok:hover { background: #2a2a2e; }

  .live { flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; justify-content: space-between; padding-top: 18px; }
  .demo { width: 520px; height: 152px; }
  .clock { text-align: right; text-shadow: 0 2px 18px rgb(0 0 0 / 0.9); font-variant-numeric: tabular-nums; }
  .clock span { display: block; font-size: 14px; font-weight: 600; color: #e2e2e4; }
  .clock b { font-size: 58px; font-weight: 800; line-height: 1; letter-spacing: -0.03em; }

  .foot { flex-shrink: 0; padding: 18px 0 20px; }
  .lead { padding: 0 var(--side) 10px; font-size: 14px; font-weight: 700; }
  .strip { position: relative; display: flex; gap: 10px; padding: 4px var(--side) 6px; overflow-x: auto; scrollbar-width: none; -webkit-mask-image: linear-gradient(90deg, transparent, #000 var(--side) calc(100% - var(--side)), transparent); mask-image: linear-gradient(90deg, transparent, #000 var(--side) calc(100% - var(--side)), transparent); }
  .strip::-webkit-scrollbar { display: none; }
  .ev { position: relative; flex: 0 0 158px; height: 128px; border-radius: 16px; overflow: hidden; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.1); }
  .ev::after { content: ''; position: absolute; inset: 0; border-radius: 16px; pointer-events: none; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.12); transition: box-shadow 0.2s; }
  .ev.cur::after { box-shadow: inset 0 0 0 2.5px #ffc300; }
  .pic { position: absolute; inset: 0; width: 100%; padding: 0; background: #1a1a1c; text-align: left; }
  .pic img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; filter: brightness(0.72); transition: filter 0.2s; }
  .pic:hover img, .cur .pic img { filter: brightness(1); }
  .pic span { position: absolute; inset: auto 0 0; padding: 26px 11px 9px; background: linear-gradient(0deg, rgb(8 8 10 / 0.92), transparent); }
  .pic b { display: block; font-size: 13px; font-weight: 700; line-height: 1.2; }
  .pic small { font-size: 12px; font-weight: 600; color: #cfcfd2; font-variant-numeric: tabular-nums; }
  .bell { position: absolute; top: 7px; right: 7px; width: 34px; height: 34px; display: grid; place-items: center; border-radius: 50%; background: rgb(10 10 12 / 0.72); }
  .bell:hover { background: #000; }
  .on .bell { background: #ffc300; color: #141210; }
  .more { display: flex; flex-wrap: wrap; gap: 6px 28px; padding: 14px var(--side) 0; font-size: 13.5px; color: #a9a9ae; }
  .more b { color: #fff; font-weight: 700; }

  @media (max-width: 1180px) { .demo { zoom: 0.78; } .nw { --side: 34px; } .main { padding-top: 30px; } .go, .ok { padding: 0 16px; font-size: 14px; } .clock b { font-size: 46px; } }
  @media (max-width: 1000px) { .demo { zoom: 0.62; } }
  @media (max-width: 820px) { .live { display: none; } }
  @media (max-height: 740px) { .ev { height: 104px; } .sub { font-size: 15.5px; margin-top: 12px; } .cta { margin-top: 18px; } .go, .ok { height: 44px; } }
  @media (max-height: 600px) { .more { display: none; } h2 { font-size: 48px; } }
  @keyframes fade { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .bd { animation: none; } }
</style>
