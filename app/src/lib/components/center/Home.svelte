<script lang="ts">
  // Главная Центра (макеты 20-site, 21-idle, 23-notfound, *-upd — утверждены 10.12.2026):
  // крупная шапка с состоянием игры, ниже три карточки — что требует внимания, версия программы, проверка хелпера.
  import Icon from '../Icon.svelte';
  import { app, formatDate } from '../../state.svelte';
  import { ai } from '../../ai.svelte';
  import { backend } from '../../backend';
  import { keys } from '../../hotkey';
  import { visibleChangelog, withKey } from '../../changelog';

  // ── Состояние игры: запущена ли и не на полный ли экран. Спрашиваем, пока Центр на экране ──
  let game = $state<{ running: boolean; fullscreen: boolean }>({ running: false, fullscreen: false });
  let checked = $state(false);
  async function refresh() {
    try {
      const g = await backend.gameState();
      game = { running: !!g.running || g.inGame, fullscreen: g.fullscreen };
    } catch { /* оставляем прежнее */ }
    checked = true;
  }
  $effect(() => {
    void refresh();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 4000);
    let off: (() => void) | undefined;
    void backend.on('game-state', () => void refresh()).then((u) => (off = u));
    return () => { clearInterval(t); off?.(); };
  });

  // ── Клавиша меню: не заняла ли её другая программа ──
  let keyOk = $state(true);
  $effect(() => {
    backend.hotkeyStatus().then((v) => (keyOk = v)).catch(() => {});
    let off: (() => void) | undefined;
    void backend.on('hotkey-status', (v) => (keyOk = !!v)).then((u) => (off = u));
    return () => off?.();
  });

  let online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);
  $effect(() => {
    const on = () => (online = navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', on); };
  });

  const hotkey = $derived(app.settings?.hotkey ?? 'Alt+Q');
  const keyParts = $derived(keys(hotkey));
  const full = $derived(game.running && game.fullscreen);
  let why = $state(false);

  // ── Что требует внимания ──
  type Problem = { id: string; title: string; text: string; act: string; run: () => void };
  const problems = $derived.by<Problem[]>(() => {
    const list: Problem[] = [];
    if (full) list.push({ id: 'full', title: 'Полноэкранный режим', text: 'Поверх игры в этом режиме ничего не видно. Переключите режим экрана в GTA 5.', act: 'Как исправить', run: () => (why = true) });
    if (!keyOk) list.push({ id: 'key', title: `Клавиша ${keyParts.join('+')} занята`, text: 'Её перехватила другая программа — меню в игре не откроется. Выберите другое сочетание.', act: 'Сменить', run: () => { app.centerPart = 'keys'; app.view = { kind: 'settings' }; } });
    if (!app.ready && !app.updating) list.push({ id: 'rules', title: 'Правила не скачаны', text: 'Без правил меню в игре пустое. Нужен интернет один раз.', act: 'Скачать', run: () => void app.applyUpdate() });
    if (app.aiEnabled && !app.aiPaused && ai.status && !ai.ready) list.push({ id: 'ai', title: 'ИИ-помощник не подключён', text: 'Без ключа ИИ в игре не ответит. Подключение бесплатное и займёт пару минут.', act: 'Подключить', run: () => (ai.setupOpen = true) });
    return list;
  });

  // ── Версия программы ──
  const rel = $derived(visibleChangelog()[0]);
  const relTitle = $derived(rel?.items[0]?.split(/[:.—]/)[0]?.trim() ?? '');
  const relText = $derived.by(() => {
    const t = withKey(rel?.items[0]?.slice(relTitle.length).replace(/^[\s:.—]+/, '') ?? '', app.settings?.hotkey);
    return t.charAt(0).toUpperCase() + t.slice(1);
  });
  const relDate = $derived.by(() => {
    if (!rel) return '';
    const d = new Date(`${rel.date}T12:00:00`);
    const days = Math.round((Date.now() - d.getTime()) / 864e5);
    return days <= 0 ? 'вышло сегодня' : days === 1 ? 'вышло вчера' : `вышло ${d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}`;
  });
  function install() {
    if (!app.appUpdate) return;
    app.appUpdateDialog = true;
    void app.installAppUpdate();
  }
  function whatsNew() {
    app.centerPart = 'app';
    app.view = { kind: 'changes' };
  }

  // ── Проверка хелпера ──
  const rulesTime = $derived(app.db.manifest ? formatDate(app.db.manifest.generatedAt).split(',').pop()?.trim() ?? '' : '');
  const checks = $derived([
    { name: 'Режим экрана', ok: !full, value: !game.running ? 'игра не запущена' : full ? 'полный экран' : 'подходит' },
    { name: `Клавиша ${keyParts.join('+')}`, ok: keyOk, value: keyOk ? 'свободна' : 'занята' },
    { name: 'Правила', ok: app.ready, value: app.ready ? rulesTime : 'не скачаны' },
    { name: 'Интернет', ok: online, value: online ? 'есть' : 'нет' },
  ]);
  const okCount = $derived(checks.filter((c) => c.ok).length);
</script>

<section class="copy">
  {#if !checked}
    <span class="badge idle"><i></i>Ищу игру…</span>
  {:else if full}
    <span class="badge warn"><i></i>Игра найдена · полный экран</span>
  {:else if game.running}
    <span class="badge ok"><i></i>Игра найдена</span>
  {:else}
    <span class="badge idle"><i></i>Игра не запущена</span>
  {/if}

  {#if full}
    <h1 class="c-h1">Нужна настройка</h1>
    <p>В режиме «Полный экран» меню поверх игры не видно. Переключите режим экрана в настройках GTA&nbsp;5 — это займёт 10 секунд.</p>
    <div class="path"><span>Настройки</span><i>›</i><span>Графика</span><i>›</i><span>Тип экрана</span><i>›</i><span>Оконный без рамки</span></div>
    {#if why}
      <p class="why">В полноэкранном режиме игра забирает экран целиком, и Windows не может показать поверх неё другие окна. «Оконный без рамки» выглядит так же, как полный экран, но меню хелпера видно.</p>
    {/if}
    <div class="acts">
      <button class="c-btn" onclick={refresh}>Проверить снова</button>
      {#if !why}<button class="c-ghost" onclick={() => (why = true)}>Почему так</button>{/if}
    </div>
  {:else}
    <h1 class="c-h1">{game.running || !checked ? 'Можно играть' : 'Ждём игру'}</h1>
    <p>{game.running || !checked ? 'Хелпер готов. Меню откроется прямо поверх GTA 5 — правила, законы, ИИ и скупщики под рукой.' : 'Запустите GTA 5 через лаунчер NOVA — хелпер подхватит её сам. Ничего нажимать не нужно.'}</p>
    <div class="launch">
      {#each keyParts as k, i (i)}{#if i}<span class="plus">+</span>{/if}<span class="kc" class:q={i === keyParts.length - 1}>{k}</span>{/each}
      <small>{game.running || !checked ? 'открыть меню в игре' : 'откроет меню, когда вы будете в игре'}</small>
    </div>
  {/if}
</section>

<div class="row">
  {#if problems.length}
    <div class="c-card card warn">
      <div class="hd"><span class="c-tile"><Icon name="alert" size={18} /></span><div><h3 class="c-cap">Требует внимания</h3><small>{problems.length === 1 ? '1 проблема' : `${problems.length} ${problems.length < 5 ? 'проблемы' : 'проблем'}`}</small></div></div>
      {#if problems.length === 1}
        {@const p = problems[0]!}
        <b>{p.title}</b><p>{p.text}</p>
        <div class="act"><button class="c-btn" onclick={p.run}>{p.act}</button></div>
      {:else}
        <ul class="probs">
          {#each problems as p (p.id)}<li><i></i><span>{p.title}</span><button onclick={p.run}>{p.act}</button></li>{/each}
        </ul>
      {/if}
    </div>
  {:else}
    <div class="c-card card">
      <div class="hd"><span class="c-tile okt"><Icon name="check" size={18} /></span><div><h3 class="c-cap">Всё готово</h3><small>проблем нет</small></div></div>
      <b>Хелпер настроен</b>
      <p>{app.aiEnabled && !app.aiPaused && ai.ready ? 'Ключ ИИ подключён, правила свежие.' : 'Правила свежие.'} {game.running ? 'Можно открывать меню.' : 'Осталось только зайти в игру.'}</p>
    </div>
  {/if}

  {#if app.appUpdate}
    <div class="c-card card upd">
      <div class="hd"><span class="c-tile"><Icon name="download" size={18} /></span><div><h3 class="c-cap">Новая версия</h3><small>у вас {app.version}</small></div><span class="ver solid">{app.appUpdate.version}</span></div>
      <b>Доступно обновление хелпера</b>
      <p>Установка займёт меньше минуты, настройки сохранятся.</p>
      <div class="act">
        <button class="c-btn" onclick={install} disabled={app.appUpdateProgress !== null}>{app.appUpdateProgress !== null ? `Скачиваю… ${Math.round(app.appUpdateProgress * 100)}%` : 'Установить'}</button>
        <button class="c-ghost" onclick={() => (app.appUpdateDialog = true)}>Что нового<Icon name="chevron" size={14} /></button>
      </div>
    </div>
  {:else if rel}
    <div class="c-card card">
      <div class="hd"><span class="c-tile"><Icon name="spark" size={18} /></span><div><h3 class="c-cap">Обновление</h3><small>{relDate}</small></div><span class="ver">{rel.version}</span></div>
      <b>{relTitle}</b>
      {#if relText}<p class="clip">{relText}</p>{/if}
      <div class="act"><button class="c-ghost" onclick={whatsNew}>Что нового<Icon name="chevron" size={14} /></button></div>
    </div>
  {/if}

  <div class="c-card card">
    <div class="hd"><span class="c-tile"><Icon name="chartline" size={18} /></span><div><h3 class="c-cap">Проверка хелпера</h3><small>{okCount === checks.length ? `Всё в порядке · ${okCount} из ${checks.length}` : `${okCount} из ${checks.length} в порядке`}</small></div></div>
    <ul class="chk">
      {#each checks as c (c.name)}
        <li class:bad={!c.ok}><i><Icon name={c.ok ? 'check' : 'alert'} size={12} /></i>{c.name}<span>{c.value}</span></li>
      {/each}
    </ul>
  </div>
</div>

<style>
  .copy { position: relative; z-index: 2; flex: 1 0 auto; min-height: 396px; padding: 0 56px 28px; display: flex; flex-direction: column; justify-content: flex-end; max-width: 640px; box-sizing: content-box; }
  .badge { align-self: flex-start; display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 12px; border-radius: 999px; background: rgba(10, 10, 12, 0.55); border: 1px solid rgba(60, 207, 122, 0.35); backdrop-filter: blur(8px); color: #86e3ad; font-weight: 700; font-size: 12px; }
  .badge i { width: 7px; height: 7px; border-radius: 50%; background: var(--c-ok); box-shadow: 0 0 0 3px rgba(60, 207, 122, 0.18), 0 0 10px var(--c-ok); }
  .badge.warn { border-color: rgba(255, 154, 60, 0.5); color: #ffb877; }
  .badge.warn i { background: var(--c-warn); box-shadow: 0 0 0 3px rgba(255, 154, 60, 0.2), 0 0 10px var(--c-warn); }
  .badge.idle { border-color: rgba(255, 255, 255, 0.16); color: rgba(255, 255, 255, 0.7); }
  .badge.idle i { background: #8a8a94; box-shadow: none; }
  .c-h1 { font-size: 52px; line-height: 0.98; margin-top: 16px; }
  .copy > p { color: rgba(255, 255, 255, 0.78); margin: 12px 0 0; font-size: 15px; line-height: 1.5; max-width: 460px; }
  .copy > p.why { font-size: 13.5px; color: rgba(255, 255, 255, 0.65); }
  .launch { margin-top: 24px; display: flex; align-items: center; gap: 8px; }
  .kc { min-width: 38px; height: 36px; padding: 0 11px; display: inline-grid; place-items: center; border-radius: 10px; font-weight: 700; font-size: 14px; color: #f2f1ee;
    background: linear-gradient(180deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.04)); border: 1px solid rgba(255, 255, 255, 0.16); border-bottom-width: 3px; border-bottom-color: rgba(0, 0, 0, 0.55); box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.08); }
  .kc.q { color: var(--accent); border-color: rgba(255, 195, 0, 0.45); border-bottom-color: rgba(120, 85, 0, 0.8); background: linear-gradient(180deg, rgba(255, 195, 0, 0.16), rgba(255, 195, 0, 0.05)); box-shadow: 0 6px 22px rgba(255, 180, 0, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.1); }
  .plus { color: rgba(255, 255, 255, 0.4); font-weight: 600; }
  .launch small { margin-left: 10px; color: rgba(255, 255, 255, 0.62); font-size: 13px; font-weight: 600; }
  .path { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 18px; }
  .path span { height: 32px; display: inline-flex; align-items: center; padding: 0 12px; border-radius: 8px; background: rgba(22, 22, 24, 0.85); border: 1px solid rgba(255, 255, 255, 0.1); font-weight: 700; font-size: 13px; }
  .path span:last-child { border-color: rgba(255, 195, 0, 0.45); color: var(--accent); }
  .path i { font-style: normal; color: rgba(255, 255, 255, 0.4); }
  .acts { display: flex; gap: 10px; margin-top: 22px; }

  .row { position: relative; z-index: 2; flex: none; min-height: 212px; display: grid; grid-template-columns: 1.25fr 1fr 1fr; gap: 16px; padding: 0 56px 24px; }
  .card { position: relative; padding: 18px 20px; display: flex; flex-direction: column; overflow: hidden; }
  .hd { display: flex; align-items: center; gap: 12px; }
  .hd small { display: block; color: var(--c-mute); font-size: 12px; margin-top: 3px; }
  .card > b { font-size: 15px; font-weight: 700; margin-top: 16px; line-height: 1.3; }
  .card > p { color: var(--c-dim); margin: 6px 0 0; line-height: 1.5; font-size: 13px; }
  .clip { display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .act { margin-top: auto; padding-top: 14px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .warn { border-color: rgba(255, 195, 0, 0.35); background: linear-gradient(180deg, rgba(255, 195, 0, 0.08), var(--c-card) 70%); }
  .warn .c-tile { background: rgba(255, 154, 46, 0.14); color: var(--c-warn); }
  .okt { background: rgba(60, 207, 122, 0.13) !important; color: var(--c-ok) !important; }
  .upd { background: linear-gradient(160deg, rgba(255, 195, 0, 0.16), rgba(255, 195, 0, 0.04) 60%, var(--c-card)); border-color: rgba(255, 195, 0, 0.45); }
  .ver { display: inline-flex; align-items: center; height: 24px; padding: 0 10px; border-radius: 999px; background: rgba(255, 195, 0, 0.12); color: var(--accent); font-weight: 800; font-size: 11.5px; margin-left: auto; }
  .ver.solid { background: var(--accent); color: #141414; }
  .probs { list-style: none; margin: 14px 0 0; padding: 0; display: grid; gap: 6px; }
  .probs li { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: 10px; background: var(--c-card2); font-size: 13px; }
  .probs i { width: 7px; height: 7px; border-radius: 50%; background: var(--c-warn); flex: none; }
  .probs button { margin-left: auto; border: 0; background: none; color: var(--accent); font: inherit; font-weight: 700; cursor: pointer; white-space: nowrap; }
  .chk { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 4px; }
  .chk li { display: flex; align-items: center; gap: 10px; background: var(--c-card2); border-radius: 8px; padding: 5px 10px; font-size: 13px; color: #d9d8dc; }
  .chk li i { width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; background: rgba(60, 207, 122, 0.13); color: var(--c-ok); flex: none; }
  .chk li.bad i { background: rgba(255, 154, 60, 0.14); color: var(--c-warn); }
  .chk li span { margin-left: auto; color: var(--c-mute); font-size: 12px; }
  .chk li.bad span { color: #ffb877; }
  @media (max-width: 1000px) { .row { grid-template-columns: 1fr 1fr; } .row > :first-child { grid-column: 1 / -1; } }
</style>
