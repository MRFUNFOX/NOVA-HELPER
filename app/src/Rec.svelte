<script lang="ts">
  // Панель «Запись и откат» слева поверх игры (макет v6 утверждён 12.12.2026, образец — панель NVIDIA App).
  // Всё делается и клавишами, и строками панели. Шестерёнка открывает настройки в этой же панели.
  // Окно «rec» во всю высоту монитора игры, ширина ~26% экрана. Вёрстка рассчитана на 507 px и
  // масштабируется под ширину окна, поэтому на любом мониторе выглядит одинаково.
  import { backend, type RecState, type RecSettings } from './lib/backend';
  import { ComboCapture, keys as keyCaps, pretty, type Recorded } from './lib/hotkey';

  let st = $state<RecState | null>(null);
  let view = $state<'main' | 'set' | 'replay' | 'keys'>('main');
  let zoom = $state(1);
  let since = $state(Date.now());
  let now = $state(Date.now());
  let thumbs = $state<Record<string, string | null>>({});
  let first = $state(0);
  let err = $state('');
  let progress = $state(0);

  const SHOW = 4;
  const RES: RecSettings['res'][] = ['360p', '480p', '720p', '1080p', '1440p', 'native'];
  const RES_NAME: Record<string, string> = { '360p': '360p', '480p': '480p', '720p': '720p', '1080p': '1080p', '1440p': '1440p', native: 'Как в игре' };
  const ENGINE: boolean[] = [false, true];
  // Устройства звука (новый механизм): '' — как в Windows по умолчанию
  let mics = $state<string[]>(['']);
  let outs = $state<string[]>(['']);
  $effect(() => {
    if (view === 'set' && st?.settings.engine2) void backend.recDevices().then(([m, o]) => { mics = ['', ...m]; outs = ['', ...o]; }).catch(() => {});
  });
  const devName = (d: string) => d || 'Как в Windows';
  // Пока идёт повтор или запись, настройки, из-за которых запись пришлось бы перезапустить, закрыты
  const busy = $derived(!!st && (st.replayOn || st.recording));
  const lockTip = $derived(
    !st ? '' : st.replayOn && st.recording ? 'Остановите запись и выключите повтор, чтобы изменить'
      : st.recording ? 'Идёт запись — остановите её, чтобы изменить' : 'Выключите мгновенный повтор, чтобы изменить',
  );
  const LIMITS = [0, 10, 20, 50, 100, 200, 500];
  const NOTES = [
    { k: 'nSaved', icon: 'sv', name: 'Ролик сохранён', what: 'Повтор или запись сохранены' },
    { k: 'nRecord', icon: 'rc', name: 'Запись началась', what: 'Когда включаете запись' },
    { k: 'nReplay', icon: 'rp', name: 'Повтор вкл/выкл', what: 'Когда включаете или выключаете повтор' },
    { k: 'nMic', icon: 'mc', name: 'Микрофон вкл/выкл', what: 'Когда включаете или выключаете микрофон' },
    { k: 'nShot', icon: 'cm', name: 'Скриншот сохранён', what: 'После каждого снимка' },
  ] as const;
  async function flip(k: (typeof NOTES)[number]['k']) {
    if (!st) return;
    try { set(await backend.recSaveSettings({ ...st.settings, [k]: !st.settings[k] })); } catch (e) { err = String(e); }
  }
  // Громкость: пока тянут ползунок — показываем число сразу, сохраняем, когда отпустили
  type Slide = 'micVol' | 'sysVol' | 'mbps';
  let drag = $state<{ micVol?: number; sysVol?: number; mbps?: number }>({});
  const vol = (k: Slide) => drag[k] ?? st?.settings[k] ?? 100;
  async function saveVol(k: Slide, v: number) {
    if (!st) return;
    try { set(await backend.recSaveSettings({ ...st.settings, [k]: v })); } catch (e) { err = String(e); }
    drag = { ...drag, [k]: undefined };
  }
  const MIN = [5, 10, 15, 20];
  const TRACKS: RecSettings['tracks'][] = ['mix', 'split'];
  const FPS = [30, 60];

  function set(s: RecState) {
    st = s;
    since = Date.now();
    if (first > Math.max(0, s.clips.length - SHOW)) first = Math.max(0, s.clips.length - SHOW);
    for (const c of s.clips.slice(0, 20)) {
      if (!(c.name in thumbs)) {
        thumbs[c.name] = null;
        void backend.recThumb(c.name).then((u) => (thumbs[c.name] = u)).catch(() => {});
      }
    }
  }

  $effect(() => {
    const fit = () => (zoom = Math.max(0.6, Math.round((window.innerWidth / 507) * 20) / 20));
    fit();
    window.addEventListener('resize', fit);
    void backend.recState().then(set);
    const offs: Promise<() => void>[] = [
      backend.on('rec-state', (p) => set(p as RecState)),
      backend.on('rec-panel-shown', () => { view = 'main'; err = ''; void backend.recState().then(set); }),
      backend.on('rec-install', (p) => { const [d, t] = p as [number, number]; progress = t ? d / t : 0; }),
    ];
    const tick = setInterval(() => (now = Date.now()), 500);
    const back = () => {
      if (capturing !== null) return; // идёт запись сочетания — Esc отменяет её
      if (view === 'keys') view = 'set';
      else if (view !== 'main') view = 'main';
      else void backend.recAction('hide');
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && back();
    window.addEventListener('keydown', esc);
    // Esc из Windows (панель открыта поверх игры)
    offs.push(backend.on('rec-esc', back));
    return () => {
      window.removeEventListener('resize', fit);
      window.removeEventListener('keydown', esc);
      clearInterval(tick);
      offs.forEach((o) => void o.then((f) => f()));
    };
  });

  const secs = $derived(st?.recording ? st.recSecs + Math.max(0, Math.floor((now - since) / 1000)) : 0);
  const clock = (s: number) => {
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    const p = (n: number) => String(n).padStart(2, '0');
    return h ? `${h}:${p(m)}:${p(x)}` : `${p(m)}:${p(x)}`;
  };
  function plural(n: number, one: string, few: string, many: string) {
    const a = n % 10, b = n % 100;
    return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
  }
  const clipsText = $derived(!st || st.clips.length === 0 ? 'Пока нет — сохраните откат или запись' : `${st.clips.length} ${plural(st.clips.length, 'сохранённый', 'сохранённых', 'сохранённых')}`);
  const gb = $derived(st ? (st.sizeMb / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) : '');

  async function act(a: 'record' | 'save' | 'replay' | 'hide' | 'mic' | 'shot' | 'shots') {
    err = '';
    try { set(await backend.recAction(a)); } catch (e) { err = String(e); }
  }
  async function change<K extends keyof RecSettings>(key: K, list: RecSettings[K][], dir: number) {
    if (!st) return;
    const i = list.indexOf(st.settings[key]);
    const next = list[(Math.max(0, i) + dir + list.length) % list.length];
    try { set(await backend.recSaveSettings({ ...st.settings, [key]: next })); } catch (e) { err = String(e); }
  }
  async function install() {
    err = '';
    progress = 0;
    try { set(await backend.recInstall()); } catch (e) { err = String(e); void backend.recState().then(set); }
  }
  // ---------- клавиши ----------
  const KEY_ROWS = [
    { icon: 'rc', name: 'Запись', what: 'Начать и остановить' },
    { icon: 'sv', name: 'Сохранить повтор', what: 'Последние минуты в ролик' },
    { icon: 'rp', name: 'Мгновенный повтор', what: 'Включить и выключить' },
    { icon: 'pn', name: 'Эта панель', what: 'Открыть и закрыть' },
    { icon: 'mc', name: 'Микрофон', what: 'Приглушить и вернуть' },
    { icon: 'cm', name: 'Скриншот', what: 'Снимок игры' },
  ];
  /** Сочетание для подписи: «Alt + F10» */
  const k = (i: number) => (st ? pretty(st.keys[i] ?? '') : '');
  let capturing = $state<number | null>(null);
  let keyErr = $state<{ i: number; text: string } | null>(null);
  let keyNote = $state<{ i: number; text: string } | null>(null);
  let detach: (() => void) | null = null;

  async function captureKey(i: number) {
    if (capturing === i) return void stopCapture();
    await stopCapture();
    keyErr = null;
    keyNote = null;
    capturing = i;
    await backend.pauseHotkeys(true).catch(() => {});
    const cap = new ComboCapture((r) => void gotKey(i, r));
    const kd = (e: KeyboardEvent) => cap.key(e, true);
    const ku = (e: KeyboardEvent) => cap.key(e, false);
    const md = (e: MouseEvent) => cap.mouse(e, true);
    const mu = (e: MouseEvent) => cap.mouse(e, false);
    const aux = (e: MouseEvent) => e.button !== 0 && e.button !== 2 && e.preventDefault();
    const list: [string, (e: never) => void][] = [['keydown', kd], ['keyup', ku], ['mousedown', md], ['mouseup', mu], ['auxclick', aux]];
    for (const [t, f] of list) window.addEventListener(t, f as EventListener, true);
    detach = () => list.forEach(([t, f]) => window.removeEventListener(t, f as EventListener, true));
  }
  async function stopCapture() {
    detach?.();
    detach = null;
    if (capturing === null) return;
    capturing = null;
    await backend.pauseHotkeys(false).catch(() => {});
  }
  async function gotKey(i: number, r: Recorded) {
    await stopCapture();
    if (!r.ok) {
      if (!r.cancel) keyErr = { i, text: r.reason };
      return;
    }
    try {
      set(await backend.recSetKey(i, r.hotkey));
      if (r.note) keyNote = { i, text: r.note };
    } catch (e) {
      keyErr = { i, text: String(e).replace(/^Error: /, '') };
    }
  }
  async function resetKeys() {
    await stopCapture();
    keyErr = null;
    keyNote = null;
    try { set(await backend.recSetKey(null, '')); } catch (e) { keyErr = { i: -1, text: String(e).replace(/^Error: /, '') }; }
  }
  // Ушли с экрана клавиш — запись сочетания прекращается
  $effect(() => {
    if (view !== 'keys') void stopCapture();
  });
  $effect(() => () => detach?.());

  const open = (clip?: string) => void backend.recOpen(clip).catch((e) => (err = String(e)));
  const dur = (s: number) => (s ? clock(s) : '');
</script>

<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <symbol id="ch" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></symbol>
  <symbol id="lf" viewBox="0 0 24 24"><path d="m15 5-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></symbol>
  <symbol id="x" viewBox="0 0 24 24"><path d="m5 5 14 14M19 5 5 19" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" /></symbol>
  <symbol id="st" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3.2" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" /></g></symbol>
  <symbol id="gl" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="m4 16 5-5 4 4 3-3 4 4" /></g></symbol>
  <symbol id="rc" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.2" fill="currentColor" /></g></symbol>
  <symbol id="rp" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4h4" /><path d="M12 8v4l3 2" /></g></symbol>
  <symbol id="sv" viewBox="0 0 24 24"><path d="M12 4v11M8 11l4 4 4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></symbol>
  <symbol id="pl" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor" /></symbol>
  <symbol id="sp" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></symbol>
  <symbol id="mc" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></g></symbol>
  <symbol id="pn" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2"><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M9.5 4.5v15" /></g></symbol>
  <symbol id="sk" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h4l5 4v-13l-5 4H4Z" /><path d="M16.5 9a4.5 4.5 0 0 1 0 6" /></g></symbol>
  <symbol id="vd" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="11.5" rx="2" /><path d="M9 20h6M12 16.5V20" /></g></symbol>
  <symbol id="ky" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="6.5" width="18" height="11" rx="2" /><path d="M7.5 14h9" /></g></symbol>
  <symbol id="fd" viewBox="0 0 24 24"><path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7Z" fill="none" stroke="currentColor" stroke-width="2" /></symbol>
  <symbol id="bt" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 18a8 8 0 1 1 16 0" /><path d="m12 18 4-6" /></g></symbol>
  <symbol id="tr" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 8h3l2-3 3 7 2-4 2 2h6" /><path d="M3 17h4l2-2 3 4 2-3h7" /></g></symbol>
  <symbol id="cm" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3.5 8.5a2 2 0 0 1 2-2H8L9.5 4h5L16 6.5h2.5a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V8.5Z" /><circle cx="12" cy="12.5" r="3.4" /></g></symbol>
  <symbol id="tm" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="13" r="7.5" /><path d="M12 9v4l2.5 1.5M9.5 3h5" /></g></symbol>
</defs></svg>

<div class="p" style="zoom: {zoom}; height: {100 / zoom}vh">
  <header class="hd">
    {#if view !== 'main'}
      <button class="ib back" aria-label="Назад" onclick={() => (view = view === 'keys' ? 'set' : 'main')}><svg width="22" height="22"><use href="#lf" /></svg></button>
      <span>{view === 'set' ? 'Настройки' : view === 'keys' ? 'Клавиши' : 'Мгновенный повтор'}</span>
    {:else}
      <span>Запись и откат</span>
    {/if}
    <span class="g"></span>
    {#if st?.recording}<span class="live" aria-label="Идёт запись">{clock(secs)}</span>{/if}
    {#if view === 'main' && st?.installed}
      <button class="ib" aria-label="Настройки" onclick={() => (view = 'set')}><svg width="26" height="26"><use href="#st" /></svg></button>
    {/if}
    <button class="ib" aria-label="Закрыть" title="Закрыть (Esc)" onclick={() => act('hide')}><svg width="26" height="26"><use href="#x" /></svg></button>
  </header>
  <div class="body">

  {#if !st}
    <div class="empty"></div>
  {:else if !st.installed}
    <div class="setup">
      <b>Плагин не установлен</b>
      <span>Нужен кодировщик видео ffmpeg — около 58 МБ. Он скачается один раз.</span>
      {#if st.installing}
        <div class="bar"><i style="width: {Math.round(progress * 100)}%"></i></div>
        <span>Скачиваю… {Math.round(progress * 100)}%</span>
      {:else}
        <button class="btn" onclick={install}>Установить</button>
      {/if}
    </div>
  {:else if view === 'main'}
    <button class="r" onclick={() => open()} disabled={!st.clips.length}>
      <svg width="28" height="28"><use href="#gl" /></svg>
      <span class="t"><b>Ролики</b><span>{clipsText}</span></span>
    </button>
    {#if st.clips.length}
      <div class="car">
        <button class="ib sm" aria-label="Раньше" disabled={first === 0} onclick={() => (first = Math.max(0, first - SHOW))}><svg width="16" height="16"><use href="#lf" /></svg></button>
        {#each st.clips.slice(first, first + SHOW) as c, i (c.name)}
          <button class="th t{(first + i) % 4}" title={c.name.replace(/\.mp4$/i, '')} onclick={() => open(c.name)}>
            {#if thumbs[c.name]}<img src={thumbs[c.name]} alt="" />{/if}
            {#if c.secs}<i>{dur(c.secs)}</i>{/if}
          </button>
        {/each}
        <button class="ib sm" aria-label="Дальше" disabled={first + SHOW >= st.clips.length} onclick={() => (first = Math.min(st!.clips.length - SHOW, first + SHOW))}><svg width="16" height="16"><use href="#ch" /></svg></button>
      </div>
    {/if}
    <div class="sep" style="margin-top: {st.clips.length ? 22 : 12}px"></div>

    {#if st.recording}
      <button class="r rec" onclick={() => act('record')}>
        <svg width="28" height="28"><use href="#rc" /></svg>
        <span class="t"><b>Остановить запись</b><span>{k(0)} - Остановить</span></span>
        <svg class="stop" width="22" height="22"><use href="#sp" /></svg>
      </button>
    {:else}
      <button class="r" onclick={() => act('record')} disabled={st.saving}>
        <svg width="28" height="28"><use href="#rc" /></svg>
        <span class="t"><b>Запись</b><span>{st.saving ? 'Сохраняю ролик…' : `${k(0)} - Начать`}</span></span>
        <svg class="go" width="22" height="22"><use href="#pl" /></svg>
      </button>
    {/if}
    <div class="r2">
      <button class="r" onclick={() => (view = 'replay')}>
        <svg width="28" height="28"><use href="#rp" /></svg>
        <span class="t"><b>Мгновенный повтор</b><span>{st.replayOn ? (st.saving ? 'Сохраняю ролик…' : `${k(1)} - Сохранить последние ${st.settings.minutes} минут`) : 'Выключен · нажмите, чтобы включить'}</span></span>
        {#if !st.replayOn}<svg class="go" width="22" height="22"><use href="#ch" /></svg>{/if}
      </button>
      {#if st.replayOn}
        <button class="ib act" aria-label="Сохранить последние {st.settings.minutes} минут" title="Сохранить ({k(1)})" disabled={st.saving} onclick={() => act('save')}><svg width="24" height="24"><use href="#sv" /></svg></button>
      {/if}
    </div>
    <div class="r2">
      <button class="r" onclick={() => act('shot')}>
        <svg width="28" height="28"><use href="#cm" /></svg>
        <span class="t"><b>Скриншот</b><span>{k(5)} - Сделать снимок</span></span>
      </button>
      <button class="ib act" aria-label="Открыть папку со скриншотами" title="Папка со скриншотами" onclick={() => act('shots')}><svg width="24" height="24"><use href="#fd" /></svg></button>
    </div>
    <div class="sep"></div>
    <button class="r" onclick={() => act('mic')}>
      <svg width="28" height="28"><use href="#mc" /></svg>
      <span class="t"><b>Микрофон</b><span>{k(4)} - Включить и выключить</span></span>
      <span class="sel" class:on={st.settings.mic}><svg width="18" height="18"><use href="#lf" /></svg><i>{st.settings.mic ? 'Вкл' : 'Выкл'}</i><svg width="18" height="18"><use href="#ch" /></svg></span>
    </button>
    {#if st.broken}<p class="note warn">Запись выключилась из-за ошибки. Включите повтор или запись ещё раз.</p>{/if}
    {#if err}<p class="note warn">{err}</p>{/if}
    <div class="bot">
      <div class="sep"></div>
      <button class="r" onclick={() => open()}>
        <svg width="28" height="28"><use href="#fd" /></svg>
        <span class="t"><b>Папка с роликами</b><span>Открыть</span></span>
        <svg class="go" width="22" height="22"><use href="#ch" /></svg>
      </button>
    </div>
  {:else if view === 'replay'}
    <button class="r" onclick={() => act('replay')}>
      <svg width="28" height="28"><use href="#rp" /></svg>
      <span class="t"><b>Мгновенный повтор</b><span>{k(2)} - Включить и выключить</span></span>
      <span class="sel" class:on={st.replayOn}><svg width="18" height="18"><use href="#lf" /></svg><i>{st.replayOn ? 'Вкл' : 'Выкл'}</i><svg width="18" height="18"><use href="#ch" /></svg></span>
    </button>
    <button class="r" onclick={() => act('save')} disabled={!st.replayOn || st.saving}>
      <svg width="28" height="28"><use href="#sv" /></svg>
      <span class="t"><b>Сохранить</b><span>{st.replayOn ? (st.saving ? 'Сохраняю ролик…' : `${k(1)} - Последние ${st.settings.minutes} минут`) : 'Сначала включите повтор'}</span></span>
      <svg class="save" width="24" height="24"><use href="#sv" /></svg>
    </button>
    <div class="sep"></div>
    <div class="r" class:locked={busy} data-tip={busy ? lockTip : null}>
      <svg width="28" height="28"><use href="#tm" /></svg>
      <span class="t"><b>Длина повтора</b><span>Займёт около {gb} ГБ на диске</span></span>
      <span class="sel">
        <button class="ib sm" disabled={busy} aria-label="Меньше" onclick={() => change('minutes', MIN, -1)}><svg width="18" height="18"><use href="#lf" /></svg></button>
        <i>{st.settings.minutes} мин</i>
        <button class="ib sm" disabled={busy} aria-label="Больше" onclick={() => change('minutes', MIN, 1)}><svg width="18" height="18"><use href="#ch" /></svg></button>
      </span>
    </div>
    <p class="note">Пока повтор включён, хелпер держит наготове последние {st.settings.minutes} минут игры. Сохранить их можно клавишами {k(1)} или кнопкой на главном экране.</p>
    {#if err}<p class="note warn">{err}</p>{/if}
  {:else if view === 'set'}
    <div class="r" class:locked={busy} data-tip={busy ? lockTip : null}>
      <svg width="28" height="28"><use href="#vd" /></svg>
      <span class="t"><b>Разрешение</b><span>Размер картинки в ролике</span></span>
      <span class="sel">
        <button class="ib sm" disabled={busy} aria-label="Меньше" onclick={() => change('res', RES, -1)}><svg width="18" height="18"><use href="#lf" /></svg></button>
        <i>{RES_NAME[st.settings.res]}</i>
        <button class="ib sm" disabled={busy} aria-label="Больше" onclick={() => change('res', RES, 1)}><svg width="18" height="18"><use href="#ch" /></svg></button>
      </span>
    </div>
    <div class="r" class:locked={busy} data-tip={busy ? lockTip : null}>
      <svg width="28" height="28"><use href="#vd" /></svg>
      <span class="t"><b>Кадры в секунду</b><span>Плавность видео</span></span>
      <span class="sel">
        <button class="ib sm" disabled={busy} aria-label="Меньше" onclick={() => change('fps', FPS, -1)}><svg width="18" height="18"><use href="#lf" /></svg></button>
        <i>{st.settings.fps}</i>
        <button class="ib sm" disabled={busy} aria-label="Больше" onclick={() => change('fps', FPS, 1)}><svg width="18" height="18"><use href="#ch" /></svg></button>
      </span>
    </div>
    <div class="r vol" class:locked={busy} data-tip={busy ? lockTip : null}>
      <svg width="28" height="28"><use href="#bt" /></svg>
      <span class="t"><b>Битрейт</b><span>{vol('mbps') ? 'Выбран вручную' : 'Подобран сам'}</span></span>
      <input class="free" disabled={busy} type="range" min="0" max="80" step="1" value={vol('mbps')} aria-label="Битрейт"
        style="--p: {vol('mbps') / 0.8}%"
        oninput={(e) => (drag = { ...drag, mbps: +e.currentTarget.value })}
        onchange={(e) => saveVol('mbps', +e.currentTarget.value)}
        ondblclick={() => saveVol('mbps', 0)} />
      <i class="pct mb">{vol('mbps') ? `${vol('mbps')} Мбит/с` : `Авто · ${st.autoMbps}`}</i>
    </div>
    <div class="sep"></div>
    <div class="r" class:locked={busy} data-tip={busy ? lockTip : null}>
      <svg width="28" height="28"><use href="#tr" /></svg>
      <span class="t"><b>Дорожки</b><span>{st.settings.tracks === 'split' ? 'Компьютер и микрофон — отдельно' : 'Весь звук вместе'}</span></span>
      <span class="sel">
        <button class="ib sm" disabled={busy} aria-label="Меньше" onclick={() => change('tracks', TRACKS, -1)}><svg width="18" height="18"><use href="#lf" /></svg></button>
        <i>{st.settings.tracks === 'split' ? 'Раздельно' : 'Одна'}</i>
        <button class="ib sm" disabled={busy} aria-label="Больше" onclick={() => change('tracks', TRACKS, 1)}><svg width="18" height="18"><use href="#ch" /></svg></button>
      </span>
    </div>
    {#each [{ k: 'micVol', icon: 'mc', name: 'Громкость микрофона' }, { k: 'sysVol', icon: 'sk', name: 'Громкость компьютера' }] as const as row (row.k)}
      <div class="r vol">
        <svg width="28" height="28"><use href="#{row.icon}" /></svg>
        <span class="t"><b>{row.name}</b><span>{vol(row.k) === 100 ? 'Как есть' : vol(row.k) > 100 ? 'Усилено' : vol(row.k) === 0 ? 'Не слышно' : 'Тише'}</span></span>
        <input type="range" min="0" max="200" step="5" value={vol(row.k)} aria-label={row.name}
          style="--p: {vol(row.k) / 2}%"
          oninput={(e) => (drag = { ...drag, [row.k]: +e.currentTarget.value })}
          onchange={(e) => saveVol(row.k, +e.currentTarget.value)}
          ondblclick={() => saveVol(row.k, 100)} />
        <i class="pct" class:hot={vol(row.k) > 100}>{vol(row.k)}%</i>
      </div>
    {/each}
    <p class="note">{st.settings.tracks === 'split' ? 'В ролике две звуковые дорожки: 1 — компьютер, 2 — микрофон. Удобно для монтажа: голос можно приглушить отдельно.' : 'Голос и звук компьютера смешаны в одну дорожку — ролик сразу можно выкладывать.'}</p>
    <div class="sep"></div>
    <!-- Проверка нового механизма записи (v2): только повтор, без звука — шаг 1 из claude/recorder-v2-spec.md -->
    <div class="r" class:locked={busy} data-tip={busy ? lockTip : null}>
      <svg width="28" height="28"><use href="#vd" /></svg>
      <span class="t"><b>Механизм записи</b><span>{st.settings.engine2 ? 'Новый — проверка: только повтор' : 'Прежний'}</span></span>
      <span class="sel">
        <button class="ib sm" disabled={busy} aria-label="Меньше" onclick={() => change('engine2', ENGINE, -1)}><svg width="18" height="18"><use href="#lf" /></svg></button>
        <i>{st.settings.engine2 ? 'Новый' : 'Прежний'}</i>
        <button class="ib sm" disabled={busy} aria-label="Больше" onclick={() => change('engine2', ENGINE, 1)}><svg width="18" height="18"><use href="#ch" /></svg></button>
      </span>
    </div>
    {#if st.settings.engine2}
      <div class="r" class:locked={busy} data-tip={busy ? lockTip : null}>
        <svg width="28" height="28"><use href="#mc" /></svg>
        <span class="t"><b>Микрофон</b><span>Откуда записывать голос</span></span>
        <span class="sel">
          <button class="ib sm" disabled={busy} aria-label="Предыдущий" onclick={() => change('micDev', mics, -1)}><svg width="18" height="18"><use href="#lf" /></svg></button>
          <i class="dev" title={devName(st.settings.micDev)}>{devName(st.settings.micDev)}</i>
          <button class="ib sm" disabled={busy} aria-label="Следующий" onclick={() => change('micDev', mics, 1)}><svg width="18" height="18"><use href="#ch" /></svg></button>
        </span>
      </div>
      <div class="r" class:locked={busy} data-tip={busy ? lockTip : null}>
        <svg width="28" height="28"><use href="#tr" /></svg>
        <span class="t"><b>Звук компьютера</b><span>Колонки или наушники</span></span>
        <span class="sel">
          <button class="ib sm" disabled={busy} aria-label="Предыдущее" onclick={() => change('sysDev', outs, -1)}><svg width="18" height="18"><use href="#lf" /></svg></button>
          <i class="dev" title={devName(st.settings.sysDev)}>{devName(st.settings.sysDev)}</i>
          <button class="ib sm" disabled={busy} aria-label="Следующее" onclick={() => change('sysDev', outs, 1)}><svg width="18" height="18"><use href="#ch" /></svg></button>
        </span>
      </div>
    {/if}
    <div class="sep"></div>
    <div class="r">
      <svg width="28" height="28"><use href="#fd" /></svg>
      <span class="t"><b>Место для роликов</b><span>{st.settings.limitGb ? 'Сверх — удаляются самые старые' : 'Ролики не удаляются'}</span></span>
      <span class="sel">
        <button class="ib sm" aria-label="Меньше" onclick={() => change('limitGb', LIMITS, -1)}><svg width="18" height="18"><use href="#lf" /></svg></button>
        <i>{st.settings.limitGb ? `${st.settings.limitGb} ГБ` : 'Без ограничения'}</i>
        <button class="ib sm" aria-label="Больше" onclick={() => change('limitGb', LIMITS, 1)}><svg width="18" height="18"><use href="#ch" /></svg></button>
      </span>
    </div>
    {#if st.settings.limitGb}<p class="note">Удаляются только ролики, сохранённые хелпером («Повтор …» и «Запись …»). Другие файлы в папке не трогаются, самый новый ролик остаётся всегда.</p>{/if}
    <div class="sep"></div>
    <p class="cap">Уведомления</p>
    {#each NOTES as n (n.k)}
      <button class="r" onclick={() => flip(n.k)}>
        <svg width="28" height="28"><use href="#{n.icon}" /></svg>
        <span class="t"><b>{n.name}</b><span>{n.what}</span></span>
        <span class="sel" class:on={st.settings[n.k]}><svg width="18" height="18"><use href="#lf" /></svg><i>{st.settings[n.k] ? 'Вкл' : 'Выкл'}</i><svg width="18" height="18"><use href="#ch" /></svg></span>
      </button>
    {/each}
    <p class="note">Предупреждения об ошибках показываются всегда.</p>
    <div class="sep"></div>
    <button class="r" onclick={() => open()}>
      <svg width="28" height="28"><use href="#fd" /></svg>
      <span class="t"><b>Папка с роликами</b><span title={st.folder}>{st.folder}</span></span>
      <svg class="go" width="22" height="22"><use href="#ch" /></svg>
    </button>
    <button class="r" onclick={() => (view = 'keys')}>
      <svg width="28" height="28"><use href="#ky" /></svg>
      <span class="t"><b>Клавиши</b><span>Нажмите, чтобы изменить</span></span>
      <svg class="go" width="22" height="22"><use href="#ch" /></svg>
    </button>
    {#if err}<p class="note warn">{err}</p>{/if}
  {:else if view === 'keys'}
    <div class="gap"></div>
    {#each KEY_ROWS as row, i (i)}
      <div class="r" class:on={capturing === i || keyErr?.i === i}>
        <svg width="28" height="28"><use href="#{row.icon}" /></svg>
        <span class="t"><b>{row.name}</b><span>{capturing === i ? 'Esc — отмена' : row.what}</span></span>
        <button class="kc" class:wait={capturing === i} class:bad={keyErr?.i === i} aria-label={capturing === i ? 'Нажмите новое сочетание' : `${row.name}: ${k(i)}. Нажмите, чтобы изменить`} onclick={() => captureKey(i)}>
          {#if capturing === i}Нажмите сочетание…{:else}{#each keyCaps(st.keys[i] ?? '') as c, j (j)}{#if j}<i>+</i>{/if}<kbd>{c}</kbd>{/each}{/if}
        </button>
      </div>
      {#if keyErr?.i === i}<p class="note warn">{keyErr.text}</p>{/if}
      {#if keyNote?.i === i}<p class="note">{keyNote.text}</p>{/if}
    {/each}
    <div class="sep"></div>
    <p class="note wide">Нажмите на сочетание, зажмите новые клавиши и отпустите. Подойдёт любая клавиша, нампад, несколько клавиш сразу или боковые кнопки мыши.</p>
    {#if keyErr?.i === -1}<p class="note warn wide">{keyErr.text}</p>{/if}
    <div class="bot">
      <button class="reset" onclick={resetKeys}>Вернуть стандартные</button>
    </div>
  {/if}
  </div>
</div>

<style>
  .vol input[type='range'] { appearance: none; width: 120px; height: 24px; flex-shrink: 0; background: transparent; cursor: pointer; margin: 0; }
  .vol input[type='range']::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(90deg, #ffc300 var(--p), #3a3a3a var(--p)); }
  .vol input[type='range']::-webkit-slider-thumb { appearance: none; width: 16px; height: 16px; border-radius: 50%; background: #f2f2f2; margin-top: -6px; box-shadow: 0 0 0 4px rgba(255, 195, 0, 0); transition: box-shadow 0.15s; }
  .vol input[type='range']:hover::-webkit-slider-thumb, .vol input[type='range']:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 5px rgba(255, 195, 0, 0.25); }
  .vol .t b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .vol input[type='range'] { background: linear-gradient(#777, #777) 50% 50% / 2px 10px no-repeat; }
  .vol .pct { font-style: normal; width: 76px; flex-shrink: 0; white-space: nowrap; text-align: right; color: #ddd; font-size: 15px; font-variant-numeric: tabular-nums; }
  .vol .pct.hot { color: #ffc300; }
  .vol { gap: 14px; }
  .vol input.free { background: none; }
  .r.locked { position: relative; }
  .r.locked > :not(svg:first-child, .t) { opacity: 0.35; pointer-events: none; }
  .r.locked .t b::after { content: ''; display: inline-block; width: 12px; height: 12px; margin-left: 8px; vertical-align: -1px; background: currentColor; opacity: 0.55;
    mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V7a3 3 0 0 0-6 0z'/%3E%3C/svg%3E") center / contain no-repeat; }
  .r.locked[data-tip]:hover::after { content: attr(data-tip); position: absolute; right: 16px; top: calc(100% - 10px); z-index: 5; padding: 8px 12px; border-radius: 8px;
    background: #2b2b2b; border: 1px solid #ffc300; color: #f2f2f2; font-size: 13px; white-space: nowrap; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.5); pointer-events: none; }
  .cap { margin: 10px 16px 2px; font-size: 13px; font-weight: 600; color: #9a9a9a; }
  .sel i.dev { max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  :global(.is-scrolling > *) { pointer-events: none; }
  :global(html), :global(body) { margin: 0; background: #151515; overflow: hidden; user-select: none; }
  svg { flex: none; }
  .p { width: 507px; background: #151515; display: flex; flex-direction: column; font-family: 'Manrope Variable', Manrope, 'Segoe UI', sans-serif; color: #eee; overflow: hidden; }
  button { font: inherit; color: inherit; background: none; border: 0; padding: 0; text-align: left; cursor: pointer; }
  button:disabled { cursor: default; }
  button:focus-visible { outline: 2px solid #ffc300; outline-offset: -2px; }
  .body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; will-change: scroll-position; display: flex; flex-direction: column; scrollbar-width: thin; scrollbar-color: #4a4a4a transparent; }
  .body::-webkit-scrollbar { width: 6px; }
  .body::-webkit-scrollbar-thumb { background: #4a4a4a; border-radius: 3px; }
  .hd { height: 56px; flex: none; background: #3a3a3a; display: flex; align-items: center; padding: 0 16px; font-size: 18px; font-weight: 600; }
  .hd .g { flex: 1; }
  .ib { display: grid; place-items: center; color: #ddd; border-radius: 6px; }
  .hd .ib { margin-left: 18px; width: 34px; height: 34px; }
  .hd .back { margin: 0 8px 0 -6px; }
  .ib:hover:not(:disabled) { background: rgba(255, 255, 255, 0.08); color: #fff; }
  .ib.sm { width: 26px; height: 26px; }
  .ib:disabled { opacity: 0.3; }
  .live { color: #ff6b6f; font-size: 14px; font-weight: 600; display: flex; align-items: center; gap: 7px; font-variant-numeric: tabular-nums; }
  .live::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: #ff5a5f; animation: blink 1.2s steps(2) infinite; }
  @keyframes blink { 50% { opacity: 0.25; } }
  .r { display: flex; align-items: center; gap: 18px; padding: 0 16px; min-height: 72px; width: 100%; box-sizing: border-box; }
  button.r:hover:not(:disabled) { background: rgba(255, 255, 255, 0.05); }
  .r > svg:first-child { color: #d8d8d8; }
  .r .t { flex: 1; min-width: 0; line-height: 1.35; }
  .r .t b { display: block; font-weight: 500; font-size: 16px; color: #f2f2f2; }
  .r .t span { display: block; font-size: 13.5px; color: #b9b9b9; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .r:disabled .t b { color: #8d8d8d; }
  .r:disabled > svg { opacity: 0.5; }
  .r.rec .t b { color: #ff6b6f; }
  .r2 { display: flex; align-items: center; padding-right: 16px; }
  .r2 .r { flex: 1; min-width: 0; padding-right: 8px; }
  .ib.act { width: 40px; height: 40px; color: #ffc300; border-radius: 10px; }
  .ib.act:disabled { color: #6b6b6b; }
  .go { color: #d8d8d8; }
  .stop { color: #ff6b6f; }
  .save { color: #ffc300; }
  .r:disabled .save { color: #6b6b6b; opacity: 1; }
  .sep { height: 1px; background: #2c2c2c; margin: 12px 16px; flex: none; }
  .sel { display: flex; align-items: center; gap: 12px; color: #ddd; font-size: 15px; }
  .sel i { font-style: normal; min-width: 56px; text-align: center; }
  .sel.on i { color: #ffc300; }
  .car { display: flex; align-items: center; gap: 12px; margin: 10px 0 0 28px; }
  .th { width: 92px; height: 92px; border-radius: 2px; position: relative; overflow: hidden; flex: none; }
  .th:hover { outline: 2px solid #ffc300; outline-offset: 1px; }
  .th img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .t0 { background: linear-gradient(135deg, #3b4a6b, #7a4b3a); }
  .t1 { background: linear-gradient(135deg, #2f4b45, #5a5a3a); }
  .t2 { background: linear-gradient(135deg, #4a3b5c, #2b3a55); }
  .t3 { background: linear-gradient(135deg, #4a4f3a, #35484f); }
  .th i { position: absolute; left: 5px; bottom: 5px; font-style: normal; font-size: 11px; font-weight: 600; background: rgba(0, 0, 0, 0.6); padding: 1px 5px; border-radius: 3px; }
  .bot { margin-top: auto; padding-bottom: 12px; }
  .note { margin: 4px 16px 4px 62px; font-size: 13px; line-height: 1.4; color: #9a9a9a; }
  .note.warn { color: #ff8a8d; }
  .note.wide { margin-left: 16px; }
  .gap { height: 8px; flex: none; }
  .r.on { background: rgba(255, 255, 255, 0.05); }
  .kc { display: flex; align-items: center; gap: 5px; padding: 6px 8px; border-radius: 8px; background: #232323; border: 1px solid #333; flex: none; max-width: 60%; flex-wrap: wrap; justify-content: flex-end; }
  .kc:hover { border-color: #555; }
  .kc kbd { font-family: inherit; font-size: 13px; font-weight: 600; background: #3a3a3a; border-radius: 5px; padding: 4px 8px; color: #f2f2f2; box-shadow: 0 2px 0 #0b0b0b; }
  .kc i { font-style: normal; color: #777; font-size: 12px; }
  .kc.wait { border-color: #ffc300; background: rgba(255, 195, 0, 0.1); color: #ffc300; font-size: 13.5px; font-weight: 600; padding: 9px 12px; }
  .kc.bad { border-color: #ff6b6f; }
  .reset { display: block; margin-left: auto; padding: 18px 16px; color: #ffc300; font-weight: 600; font-size: 15px; }
  .reset:hover { color: #ffd23d; }
  .setup { display: flex; flex-direction: column; gap: 10px; padding: 24px 16px; font-size: 14px; color: #b9b9b9; line-height: 1.4; }
  .setup b { color: #f2f2f2; font-size: 16px; font-weight: 600; }
  .btn { align-self: flex-start; margin-top: 6px; padding: 10px 18px; border-radius: 6px; background: #ffc300; color: #141414; font-weight: 700; }
  .btn:hover { background: #ffd23d; }
  .bar { height: 4px; background: #2c2c2c; border-radius: 2px; overflow: hidden; }
  .bar i { display: block; height: 100%; background: #ffc300; transition: width 0.2s; }
  @media (prefers-reduced-motion: reduce) { .live::before { animation: none; } }
</style>
