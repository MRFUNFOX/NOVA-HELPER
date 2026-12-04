<script lang="ts">
  import { serverById } from '../servers';
  import { sound, SOUNDS } from '../sound.svelte';
  import Icon from './Icon.svelte';
  import HotkeyField from './HotkeyField.svelte';
  import { app, formatDate } from '../state.svelte';
  import { backend, checkAppUpdate, type HintMode } from '../backend';
  import { ai } from '../ai.svelte';
  import { PUBLIC, checkDevCode } from '../features';

  import { learn, LearnError } from '../learn.svelte';

  let autostart = $state<boolean | null>(null);
  let appCheck = $state<'idle' | 'checking' | 'latest' | 'error'>('idle');
  $effect(() => { backend.autostart().then((v) => (autostart = v)).catch(() => (autostart = null)); });

  const HINTS: { value: HintMode; label: string }[] = [
    { value: 'always', label: 'Всегда' },
    { value: 'timed', label: '10 секунд' },
    { value: 'off', label: 'Не показывать' },
  ];

  async function save(patch: Partial<NonNullable<typeof app.settings>>) {
    if (!app.settings) return;
    app.settings = await backend.saveSettings({ ...app.settings, ...patch });
  }

  // ── Вопрос помощнику голосом в игре ──
  let voice = $state<{ installed: boolean; sizeMb: number } | null>(null);
  let voiceLoad = $state<number | null>(null);
  $effect(() => {
    backend.voiceStatus().then((v) => (voice = v)).catch(() => (voice = null));
    let off: (() => void) | undefined;
    backend.on('voice-install', (p) => {
      const v = p as { stage: string; done: number; total: number };
      if (v.stage === 'done') { voiceLoad = null; if (voice) voice.installed = true; }
      else if (v.stage === 'error') voiceLoad = null;
      else voiceLoad = v.total ? Math.round((v.done / v.total) * 100) : 0;
    }).then((u) => (off = u));
    return () => off?.();
  });
  async function installVoice() {
    voiceLoad = 0;
    try { await backend.voiceInstall(); if (voice) voice.installed = true; } catch (e) { app.notify(String(e), 'error'); }
    voiceLoad = null;
  }
  async function setAskOn(on: boolean) {
    try { app.settings = await backend.setAskOn(on); } catch (e) { app.notify(String(e), 'error'); }
  }
  const ASK_SHOW = [{ v: 0, l: 'Авто' }, { v: 30, l: '30 с' }, { v: 60, l: '1 мин' }, { v: 120, l: '2 мин' }];

  async function toggleAutostart() {
    autostart = await backend.autostart(!autostart);
  }

  // Скрытый вход: 7 нажатий по версии программы → поле для личного кода.
  // Код разработчика включает режим разработчика и «Управление», код админа — только «Управление».
  let taps = 0;
  let devAsk = $state(false);
  let devCode = $state('');
  let devError = $state('');
  let devBusy = $state(false);
  function tapVersion() {
    if (learn.staff) return;
    if (++taps >= 7) devAsk = true;
  }
  async function unlock() {
    if (!devCode.trim() || devBusy) return;
    devError = '';
    devBusy = true;
    try {
      const me = await learn.login(devCode);
      if (me.role === 'dev') await app.setDevMode(true);
      devAsk = false; devCode = ''; taps = 0;
      app.notify(me.role === 'dev' ? 'Вход выполнен: Dev. Раздел «Управление» — в меню слева' : `Вход выполнен: ${me.name}. Раздел «Управление» — в меню слева`, 'ok');
    } catch (e) {
      if (e instanceof LearnError && e.code === 'network' && (await checkDevCode(devCode))) {
        // Нет связи с сервером: режим разработчика всё равно включаем, «Управление» — когда появится связь
        await app.setDevMode(true);
        devAsk = false; devCode = '';
        app.notify('Режим разработчика включён. «Управление» откроется, когда будет связь с сервером', 'ok');
      } else if (e instanceof LearnError && e.status === 429) {
        const until = typeof e.data.until === 'string' ? new Date(e.data.until).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '';
        devError = `Слишком много неверных попыток. Вход с этого компьютера закрыт${until ? ` до ${until}` : ''}.`;
      } else if (e instanceof LearnError && e.status === 401) {
        const left = Number(e.data.left);
        devError = left > 0 ? `Код не подходит. Осталось попыток: ${left}, потом вход закроется на 15 минут.` : 'Код не подходит';
      } else if (e instanceof LearnError && e.code === 'network') devError = 'Нет связи с сервером. Проверьте интернет.';
      else devError = 'Сервер не ответил. Попробуйте ещё раз.';
    }
    devBusy = false;
  }


  // Контакт автора программы (значок Discord — официальный, от владельца)
  import dsIcon from '../../assets/brand/discord-icon.png';
  const DISCORD = 'badalastor';
  let discordCopied = $state(false);
  async function copyDiscord() {
    try { await navigator.clipboard.writeText(DISCORD); discordCopied = true; setTimeout(() => (discordCopied = false), 1800); } catch { /* без буфера обмена */ }
  }

  async function checkProgram() {
    appCheck = 'checking';
    try {
      const u = await checkAppUpdate(learn.staff);
      if (u) { app.appUpdate = u; app.appUpdateDialog = true; appCheck = 'idle'; }
      else appCheck = 'latest';
    } catch { appCheck = 'error'; }
  }
  // Звуки — только у включённых функций
  const sounds = $derived(SOUNDS.filter((x) => (x.id === 'remind' ? app.notesEnabled : app.buyersEnabled)));
</script>

<div class="settings">
  <h1>Настройки</h1>

  <section class="toggles">
    <h2>Оформление</h2>
    <label class="toggle">
      <input type="checkbox" checked={app.settings?.effects !== false} onchange={(e) => save({ effects: e.currentTarget.checked })} />
      <span><b>Премиум-эффекты</b><span class="hint">Подсветка за курсором, плавные появления и переходы. Выключите, если компьютер слабый или анимация отвлекает — программа станет простой и строгой. В игре эффектов и так меньше.</span></span>
    </label>
    <label class="toggle">
      <input type="checkbox" checked={app.settings?.festive !== false} onchange={(e) => save({ festive: e.currentTarget.checked })} />
      <span><b>Праздничная гирлянда</b><span class="hint">Висит под строкой поиска с 1 декабря по 14 января. Огоньки мерцают, только когда включены премиум-эффекты.</span></span>
    </label>
    <label class="toggle">
      <input type="checkbox" checked={app.settings?.menuIcons === true} onchange={(e) => save({ menuIcons: e.currentTarget.checked })} />
      <span><b>Меню в игре — только иконки</b><span class="hint">Меню становится короче и меньше закрывает игру. Название кнопки видно, если навести на неё мышь. Левое меню этого окна сворачивается стрелкой рядом с логотипом.</span></span>
    </label>
  </section>

  <section>
    <h2>Клавиша вызова</h2>
    <p class="hint">Открывает и прячет окно прямо в игре. Если сочетание нужно в игре — назначьте другое.</p>
    <HotkeyField />
  </section>

  {#if app.pinsEnabled}
    <section>
      <h2>Окна поверх игры</h2>
      <p class="hint">Закрепляйте пункты булавкой — они появятся поверх игры. Эта клавиша открывает редактор: двигать окна, менять ширину, фон и шрифт.</p>
      <HotkeyField kind="editor" />
      <div class="pins-row">
        <span class="hint">{app.pins.length ? `Закреплено: ${app.pins.length} из 8` : 'Пока ничего не закреплено'}</span>
        <span class="pins-btns">
          <button class="btn sm ghost" onclick={() => (app.guideOpen = true)}>Как это работает</button>
          {#if app.pins.length}<button class="btn sm" onclick={() => backend.pinsEditor(true)}>Открыть редактор</button>{/if}
        </span>
      </div>
    </section>
  {/if}

  <section>
    <h2>Подсказка в углу экрана</h2>
    <p class="hint">Маленькая надпись с клавишами, пока вы в игре (по умолчанию — справа внизу; переставить можно в редакторе окон). Окно программы открывается поверх неё, клики сквозь неё проходят в игру.</p>
    <div class="segmented" role="radiogroup" aria-label="Подсказка в углу экрана">
      {#each HINTS as h (h.value)}
        <button role="radio" aria-checked={app.settings?.hint === h.value} class:on={app.settings?.hint === h.value} onclick={() => save({ hint: h.value })}>{h.label}</button>
      {/each}
    </div>
  </section>

  <section class="toggles">
    <label class="toggle">
      <input type="checkbox" checked={app.settings?.closeToTray} onchange={(e) => save({ closeToTray: e.currentTarget.checked })} />
      <span><b>Крестик прячет окно</b><span class="hint">Программа остаётся в трее и открывается по клавише. Выйти — через значок в трее.</span></span>
    </label>
    {#if autostart !== null}
      <label class="toggle">
        <input type="checkbox" checked={autostart} onchange={toggleAutostart} />
        <span><b>Запускать вместе с Windows</b><span class="hint">Окно не откроется само — только подсказка с клавишей.</span></span>
      </label>
    {/if}
    <label class="toggle">
      <input type="checkbox" checked={app.settings?.analytics === true} onchange={(e) => app.setAnalytics(e.currentTarget.checked)} />
      <span><b>Анонимная статистика</b><span class="hint">Какими разделами пользуются, скорость ответов помощника, сбои и ошибки, поиски без результата — чтобы улучшать программу. Ники, ключи, IP и тексты вопросов не отправляются.</span></span>
    </label>
  </section>

  {#if app.aiEnabled}
  <section>
    <h2>ИИ-помощник</h2>
    <div class="row">
      <div>
        <p class="value">{ai.ready ? `Нейросеть ${ai.status?.provider ?? 'Groq'} ${ai.status?.provider === 'Z.ai' ? '(Россия и СНГ)' : '(Европа)'}, ключ ${ai.status?.keyHint}` : 'Не настроен'}</p>
        <p class="hint">{ai.ready ? 'Ключ хранится только на этом компьютере.' : 'Нужен бесплатный ключ: Groq для Европы или Z.ai для России и СНГ. Программа проведёт по шагам.'}</p>
      </div>
      <div class="btns">
        <button class="btn" onclick={() => (ai.setupOpen = true)}><Icon name="spark" size={16} />{ai.ready ? 'Сменить нейросеть' : 'Настроить'}</button>
        {#if ai.ready}<button class="btn ghost" onclick={() => ai.clearKey()}>Удалить</button>{/if}
      </div>
    </div>
    {#if ai.ready}
      <div class="aiopts">
        <label class="toggle">
          <input type="checkbox" checked={ai.confirmSend} onchange={(e) => ai.setConfirm(e.currentTarget.checked)} />
          <span><b>Спрашивать перед отправкой</b><span class="hint">Первый Enter покажет «Отправить вопрос?», второй — отправит. Чтобы случайное нажатие не отправило недописанный вопрос.</span></span>
        </label>
        <div class="row">
          <div>
            <p class="value">История вопросов: {ai.history.length}</p>
            <p class="hint">Только на этом компьютере, последние 200. Открыть — часы в окне помощника.</p>
          </div>
          {#if ai.history.length}<button class="btn ghost" onclick={() => ai.forgetAll()}>Очистить</button>{/if}
        </div>
      </div>
    {/if}
  </section>
  {/if}

  {#if app.aiEnabled}
  <section>
    <label class="toggle">
      <input type="checkbox" checked={!!app.settings?.askOn} onchange={(e) => setAskOn(e.currentTarget.checked)} />
      <span><b>Вопрос помощнику голосом в игре</b><span class="hint">Зажми клавишу, задай вопрос и отпусти — ответ появится поверх игры и сам исчезнет. Окно программы открывать не нужно.</span></span>
    </label>
    {#if app.settings?.askOn}
      <div class="aiopts">
        {#if !ai.ready}
          <div class="row"><p class="hint">Сначала подключи ИИ-помощника — без него отвечать некому.</p><button class="btn" onclick={() => (ai.setupOpen = true)}><Icon name="spark" size={16} />Подключить</button></div>
        {/if}
        {#if voice && !voice.installed}
          <div class="row">
            <div><p class="value">Нужно распознавание речи</p><p class="hint">Скачивается один раз ({voice.sizeMb} МБ) и работает на этом компьютере — голос никуда не отправляется.</p></div>
            <button class="btn" onclick={installVoice} disabled={voiceLoad !== null}><Icon name="download" size={16} />{voiceLoad !== null ? `Скачиваю… ${voiceLoad}%` : 'Скачать'}</button>
          </div>
        {/if}
        <div>
          <p class="value">Клавиша: держи и говори</p>
          <p class="hint">Работает только в игре. Пока функция включена, это сочетание не доходит до самой игры.</p>
          <HotkeyField kind="ask" />
        </div>
        <div>
          <p class="value">Сколько показывать ответ</p>
          <div class="segmented" role="radiogroup" aria-label="Сколько показывать ответ">
            {#each ASK_SHOW as o (o.v)}
              <button role="radio" aria-checked={(app.settings?.askShow ?? 0) === o.v} class:on={(app.settings?.askShow ?? 0) === o.v} onclick={() => save({ askShow: o.v })}>{o.l}</button>
            {/each}
          </div>
          <p class="hint after">«Авто» — по длине ответа: короткий около 30 секунд, длинный до 2 минут. Пока открыто меню ({app.settings?.hotkey ?? 'Alt+Q'}), время стоит на паузе, а у ответа есть кнопки «закрыть» и «закрепить».</p>
        </div>
        <div class="row">
          <div><p class="value">Место, ширина, фон и шрифт</p><p class="hint">Как у закреплённых окон — в редакторе окон.</p></div>
          <button class="btn" onclick={() => backend.pinsEditor(true)}><Icon name="window" size={16} />Настроить</button>
        </div>
        <p class="warn"><Icon name="alert" size={15} /><span>Если голосовой чат в GTA включается голосом, а не по кнопке, вопрос услышат игроки рядом. Лучше включить в игре «нажми и говори».</span></p>
      </div>
    {/if}
  </section>
  {/if}

  {#if sounds.length}
  <section>
    <h2>Звук</h2>
    <p class="hint">Громкость сигналов программы. Ползунок до упора влево — без звука.</p>
    <div class="vols">
      {#each sounds as s (s.id)}
        <div class="vol">
          <div class="vl"><p class="value">{s.label}</p><p class="hint">{s.sub}</p></div>
          <input type="range" min="0" max="100" step="5" value={sound.volume[s.id]} style="--p: {sound.volume[s.id]}%"
            oninput={(e) => sound.set(s.id, +e.currentTarget.value)} onchange={() => sound.play(s.id)} aria-label="Громкость: {s.label}" />
          <span class="pct">{sound.volume[s.id] ? `${sound.volume[s.id]}%` : 'Выкл.'}</span>
          <button class="btn sm ghost" disabled={!sound.volume[s.id]} onclick={() => sound.play(s.id)} title="Послушать" aria-label="Послушать: {s.label}"><Icon name="speaker" size={15} /></button>
        </div>
      {/each}
    </div>
  </section>
  {/if}

  {#if app.hasLaws}
  <section>
    <h2>Сервер</h2>
    <div class="row">
      <div class="srv">
        {#if serverById(app.server)}<img src={serverById(app.server)!.logo} alt="" width="30" height="30" />{/if}
        <div>
          <p class="value">{serverById(app.server)?.name ?? 'Не выбран'}</p>
          <p class="hint">По его законам работают раздел «Законы» и ИИ-помощник</p>
        </div>
      </div>
      <button class="btn" onclick={() => { app.setSection('laws'); app.pickServer = true; }}><Icon name="scale" size={16} />{app.server ? 'Сменить' : 'Выбрать'}</button>
    </div>
  </section>
  {/if}

  <section>
    <h2>Правила</h2>
    <div class="row">
      <div>
        <p class="value">{app.db.manifest ? `Версия от ${formatDate(app.db.manifest.generatedAt)}` : 'Не загружены'}</p>
        <p class="hint">{app.db.docs.length} документов · проверка форума каждые 3 часа{app.lastChecked ? `, последняя — ${formatDate(app.lastChecked.toISOString())}` : ''}</p>
      </div>
      <button class="btn" onclick={() => app.analyze(true)} disabled={app.checking}><Icon name="refresh" size={16} />Анализ правил</button>
    </div>
  </section>

  <section>
    <h2>Программа</h2>
    <div class="row">
      <div>
        <!-- 7 нажатий по версии — поле для кода разработчика -->
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
        <p class="value" onclick={tapVersion}>NOVA HELPER {app.version}</p>
        <p class="hint">
          {#if appCheck === 'latest'}Установлена последняя версия.
          {:else if appCheck === 'error'}Не удалось проверить — нет связи с сервером обновлений.
          {:else}Обновления программы ставятся сами, без переустановки.{/if}
        </p>
      </div>
      <button class="btn" onclick={checkProgram} disabled={appCheck === 'checking'}><Icon name="download" size={16} />{appCheck === 'checking' ? 'Проверяю…' : 'Проверить'}</button>
    </div>
  </section>

  {#if app.devMode}
    <section class="dev">
      <h2>Режим разработчика</h2>
      <div class="row">
        <p class="hint">Включён: видны функции, которые игрокам ещё не показываются{PUBLIC.ai ? '' : ' (ИИ-помощник)'}.</p>
        <div class="dev-btns">
          {#if !learn.staff && !devAsk}<button class="btn" onclick={() => (devAsk = true)}>Войти в «Управление»</button>{/if}
          <button class="btn" onclick={() => app.setDevMode(false)}>Выключить</button>
        </div>
      </div>
    </section>
  {/if}
  {#if devAsk && !learn.staff}
    <section class="dev">
      <h2>Вход</h2>
      <div class="row">
        <input class="code" type="password" placeholder="NOVA-…" spellcheck="false" autocomplete="off" bind:value={devCode}
          onkeydown={(e) => { if (e.key === 'Enter') unlock(); }} />
        <button class="btn primary" onclick={unlock} disabled={devBusy || !devCode.trim()}>{devBusy ? 'Проверяю…' : 'Войти'}</button>
      </div>
      {#if devError}<p class="hint bad">{devError}</p>{/if}
    </section>
  {/if}

  <section class="ds">
    <img class="ds-ico" src={dsIcon} alt="Discord" width="42" height="42" />
    <div class="grow">
      <b>Нашли ошибку или есть идея?</b>
      <p>Напишите автору программы в Discord — так NOVA HELPER становится лучше.</p>
    </div>
    <button class="ds-btn" onclick={copyDiscord} title="Скопировать ник"><Icon name={discordCopied ? 'check' : 'copy'} size={16} />{discordCopied ? 'Ник скопирован' : DISCORD}</button>
  </section>

  <section class="game">
    <Icon name="window" size={18} />
    <p>Окно видно поверх игры, только если в настройках GTA 5 выбран режим экрана <b>«Оконный»</b> или <b>«Без рамки»</b>. В полноэкранном режиме Windows не может показать другое окно поверх игры.</p>
  </section>

  <button class="btn ghost quit" onclick={() => backend.quit()}>Выйти из программы</button>
</div>

<style>
  .srv { display: flex; align-items: center; gap: 12px; }
  .srv img { display: block; flex: none; }
  .pins-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 12px; }
  .pins-row .hint { margin: 0; }
  .pins-btns { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
  .settings { max-width: 680px; padding: 22px 24px 64px; display: flex; flex-direction: column; gap: 12px; }
  h1 { margin: 0 0 8px; font-size: var(--fs-2xl); font-weight: 800; letter-spacing: -0.01em; }
  section { padding: 18px 20px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg); }
  h2 { margin: 0 0 2px; font-size: var(--fs-md); font-weight: 800; }
  .hint { display: block; margin: 0 0 10px; font-size: var(--fs-xs); color: var(--text-muted); line-height: 1.45; }
  .segmented { display: inline-flex; padding: 3px; gap: 2px; border-radius: var(--radius); background: var(--bg); border: 1px solid var(--border-strong); }
  .segmented button { border: 0; background: none; padding: 7px 14px; transition: background 0.15s var(--ease), color 0.15s var(--ease); border-radius: var(--radius-sm); font-size: var(--fs-sm); font-weight: 600; color: var(--text-dim); }
  .segmented button.on { background: var(--accent); color: var(--on-accent); }
  .aiopts { display: flex; flex-direction: column; gap: 14px; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--border); }
  .toggles { display: flex; flex-direction: column; gap: 14px; }
  .toggle { display: flex; gap: 12px; align-items: flex-start; cursor: pointer; }
  .toggle b { display: block; font-size: var(--fs-sm); }
  .toggle .hint { margin: 2px 0 0; }
  .toggle input { appearance: none; flex-shrink: 0; width: 36px; height: 20px; margin: 1px 0 0; border-radius: 999px; background: var(--surface-3); position: relative; cursor: pointer; transition: background 0.15s; }
  .toggle input::after { content: ''; position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: var(--text-dim); transition: transform 0.2s var(--ease), background 0.15s; }
  .toggle input:checked { background: var(--accent); }
  .toggle input:checked::after { transform: translateX(16px); background: var(--on-accent); }
  .hint.after { margin: 8px 0 0; }
  .warn { display: flex; gap: 9px; margin: 0; padding: 10px 12px; border-radius: var(--radius); background: var(--orange-tint); font-size: var(--fs-xs); line-height: 1.5; color: var(--text-dim); }
  .warn :global(svg) { flex-shrink: 0; margin-top: 1px; color: var(--orange); }
  .vols { display: grid; gap: 4px; }
  .vol { display: grid; grid-template-columns: minmax(150px, 1fr) minmax(120px, 220px) 46px auto; align-items: center; gap: 12px; padding: 8px 0; }
  .vol + .vol { border-top: 1px solid var(--border); }
  .vol .value { margin: 0; }
  .vol .hint { margin: 0; }
  .pct { font-size: var(--fs-xs); font-weight: 700; color: var(--text-dim); text-align: right; font-variant-numeric: tabular-nums; }
  input[type=range] { -webkit-appearance: none; appearance: none; width: 100%; height: 6px; border-radius: 999px; cursor: pointer;
    background: linear-gradient(90deg, var(--accent) var(--p), var(--surface-3) var(--p)); }
  input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 18px; height: 18px; border-radius: 50%; background: var(--text); border: 3px solid var(--accent); box-shadow: 0 2px 6px rgba(0,0,0,.4); }
  input[type=range]:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; }
  @container (max-width: 520px) { .vol { grid-template-columns: 1fr 46px auto; } .vol .vl { grid-column: 1 / -1; } }
  .row { display: flex; align-items: center; gap: 12px; justify-content: space-between; flex-wrap: wrap; }
  .value { margin: 4px 0 2px; font-size: var(--fs-sm); font-weight: 700; }
  .row .hint { margin: 0; }
  .game { display: flex; gap: 12px; align-items: flex-start; color: var(--text-dim); font-size: var(--fs-sm); background: var(--accent-glow), var(--surface); border-color: var(--accent-line); }
  .game p { margin: 0; }
  .game :global(svg) { flex-shrink: 0; margin-top: 2px; color: var(--accent); }
  .dev { border-color: var(--accent-line); }
  .dev-btns { display: flex; gap: 8px; flex-wrap: wrap; }
  .code { flex: 1; min-width: 0; height: 36px; padding: 0 12px; border-radius: var(--radius); border: 1px solid var(--border-strong); background: var(--bg); color: var(--text); font-family: ui-monospace, Consolas, monospace; }
  .code:focus { outline: 0; border-color: var(--accent-line); }
  .bad { color: var(--danger); margin-top: 8px; }
  .btns { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
  .quit { align-self: flex-start; margin-top: 4px; color: var(--danger); }
  /* Связь с автором — в цвете Discord */
  .ds { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; background: linear-gradient(140deg, rgba(88, 101, 242, 0.22) 0%, rgba(88, 101, 242, 0.06) 50%, rgba(88, 101, 242, 0) 75%), var(--surface); border-color: rgba(88, 101, 242, 0.5); }
  .ds-ico { width: 42px; height: 42px; border-radius: 11px; flex-shrink: 0; }
  .ds .grow { flex: 1; min-width: 220px; }
  .ds b { display: block; font-size: var(--fs-md); }
  .ds p { margin: 3px 0 0; font-size: var(--fs-sm); color: var(--text-dim); }
  .ds-btn { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 18px 0 14px; border: 0; border-radius: var(--radius); background: #5865f2; color: #fff; font: inherit; font-size: var(--fs-md); font-weight: 700; cursor: pointer; transition: background 0.15s; }
  .ds-btn:hover { background: #4752c4; }
  .quit:hover { background: var(--danger-tint); color: var(--danger); }
  @media (max-width: 639px) { .settings { padding: 16px 14px 48px; } section { padding: 16px; } }
</style>
