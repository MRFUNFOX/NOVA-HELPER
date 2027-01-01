<script lang="ts" module>
  export type Part = 'main' | 'keys' | 'sound' | 'ai' | 'rules' | 'windows' | 'privacy' | 'about' | 'contact';
</script>

<script lang="ts">
<<<<<<< ours
  // Карточки одного раздела настроек. Список разделов и оформление — SettingsPanel.
=======
  import { serverById } from '../servers';
>>>>>>> theirs
  import Icon from './Icon.svelte';
  import HotkeyField from './HotkeyField.svelte';
  import { app, formatDate } from '../state.svelte';
  import { backend, checkAppUpdate, type HintMode } from '../backend';
  import { ai } from '../ai.svelte';
  import { PUBLIC, checkDevCode } from '../features';
  import { learn, LearnError } from '../learn.svelte';
  import { prices } from '../prices.svelte';
  import { events } from '../events.svelte';
  import { gm } from '../gamemenu.svelte';

  let { only, inGame = false }: { only: Part; inGame?: boolean } = $props();
  const show = (k: Part) => only === k;
  let statsReset = $state(false);
  async function resetStatsId() {
    if (!app.settings) return;
    try { app.settings = await backend.saveSettings({ ...app.settings, statsId: '' }); statsReset = true; } catch { app.notify('Не удалось сбросить', 'error'); }
  }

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
      app.notify(me.role === 'dev' ? 'Вход выполнен: Dev. «Управление» — щит вверху окна' : `Вход выполнен: ${me.name}. «Управление» — щит вверху окна`, 'ok');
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
      // staffHere, как в Центре: в окне игры вход команды подхватывается не сразу, и без этого тестовые версии там не находились
      const u = await checkAppUpdate(learn.can('tests'));
      if (u) { app.appUpdate = u; app.appUpdateDialog = true; appCheck = 'idle'; }
      else appCheck = 'latest';
    } catch { appCheck = 'error'; }
  }
</script>

<div class="settings">
  {#if show('keys')}
  <section>
    <h2>Клавиша вызова</h2>
    <p class="hint">Открывает и прячет меню прямо в игре. Если сочетание нужно в игре — назначьте другое.</p>
    <HotkeyField />
  </section>
  {#if app.pinsEnabled}
  <section>
    <h2>Редактор окон поверх игры</h2>
    <p class="hint">Двигать закреплённые окна, менять их ширину, фон и шрифт. Работает, когда что-то закреплено.</p>
    <HotkeyField kind="editor" />
  </section>
  <section>
    <h2>Скрыть окна поверх игры</h2>
    <p class="hint">Разом прячет и возвращает все закреплённые окна, не открепляя их. По умолчанию клавиши нет — назначьте, если удобно прятать окна одной кнопкой в игре.</p>
    <HotkeyField kind="hide" />
  </section>
  {/if}
  {#if app.aiEnabled}
  <section>
    <h2>Вопрос голосом</h2>
    {#if app.aiPaused}<p class="hint">Голосовой помощник временно недоступен.</p>{:else}
    <p class="hint">{app.settings?.askOn ? 'Зажми, задай вопрос и отпусти — ответ появится поверх игры. Работает только в игре.' : 'Сейчас выключено — включить можно в разделе «ИИ-помощник».'}</p>
    <HotkeyField kind="ask" />
    {/if}
  </section>
  {/if}
  {/if}

  {#if app.buyersEnabled && show('sound')}
  <section class="toggles">
    <h2>Скупщики</h2>
    <label class="toggle">
      <input type="checkbox" checked={prices.sound} onchange={(e) => prices.setSound(e.currentTarget.checked)} />
      <span><b>Сигнал скупщика</b><span class="hint">Два коротких звука, когда цена у скупщика дошла до вашей цели. Цели ставятся в разделе «Скупщики» в меню в игре.</span></span>
    </label>
    <div class="vol" class:off={!prices.sound}>
      <span class="value">Громкость</span>
      <input type="range" min="0" max="100" step="5" value={prices.volume} disabled={!prices.sound} aria-label="Громкость сигнала скупщика"
        oninput={(e) => prices.setVolume(Number(e.currentTarget.value))} onchange={() => prices.chime()} style="--p: {prices.volume}%" />
      <b class="pct">{prices.volume}%</b>
      <button class="btn sm ghost" onclick={() => prices.chime()} disabled={!prices.sound} aria-label="Послушать сигнал"><Icon name="speaker" size={14} />Послушать</button>
    </div>
  </section>
  {/if}

  {#if show('sound')}
  <section class="toggles">
    <h2>Мероприятия</h2>
    <label class="toggle">
      <input type="checkbox" checked={events.sound} onchange={(e) => events.setSound(e.currentTarget.checked)} />
      <span><b>Звук напоминания</b><span class="hint">Играет вместе с карточкой, когда скоро начнётся выбранное мероприятие. Выбрать их можно в разделе «Мероприятия».</span></span>
    </label>
    <div class="vol" class:off={!events.sound}>
      <span class="value">Громкость</span>
      <input type="range" min="0" max="100" step="5" value={events.volume} disabled={!events.sound} aria-label="Громкость напоминания о мероприятии"
        oninput={(e) => events.setVolume(Number(e.currentTarget.value))} onchange={(e) => events.setVolume(Number(e.currentTarget.value), true)} style="--p: {events.volume}%" />
      <b class="pct">{events.volume}%</b>
      <button class="btn sm ghost" onclick={() => void backend.eventsSound().catch(() => {})} disabled={!events.sound} aria-label="Послушать напоминание"><Icon name="speaker" size={14} />Послушать</button>
    </div>
  </section>
  {/if}

  {#if inGame && show('windows')}
    <section>
      <h2>Прозрачность меню в игре</h2>
      <p class="hint">Для меню и всех окон. Отдельному окну — значок с полукругом в его заголовке.</p>
      <div class="vol glass">
        <Icon name="contrast" size={17} />
        <input type="range" min="0" max="80" value={gm.layout.glass} aria-label="Прозрачность меню в игре" style="--p: {gm.layout.glass / 0.8}%"
          oninput={(e) => { gm.layout.glass = Number(e.currentTarget.value); gm.save(); }} />
        <b class="pct">{gm.layout.glass}%</b>
      </div>
    </section>
  {/if}
  {#if app.pinsEnabled && show('windows')}
    <section>
      <h2>Окна поверх игры</h2>
      <p class="hint">Закрепляйте пункты булавкой — они появятся поверх игры. Эта клавиша открывает редактор: двигать окна, менять ширину, фон и шрифт.</p>
      <HotkeyField kind="editor" />
      <p class="hint" style="margin-top:14px">Отдельная клавиша, чтобы разом скрыть и вернуть все окна (не открепляя их). По умолчанию не назначена.</p>
      <HotkeyField kind="hide" />
      <div class="pins-row">
        <span class="hint">{app.pins.length ? `Закреплено: ${app.pins.length} из 8` : 'Пока ничего не закреплено'}</span>
        <span class="pins-btns">
          <button class="btn sm ghost" onclick={() => (app.guideOpen = true)}>Как это работает</button>
          {#if app.pins.length}<button class="btn sm" onclick={() => backend.pinsEditor(true)}>Открыть редактор</button>{/if}
        </span>
      </div>
    </section>
  {/if}

  {#if show('main')}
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
    <h2>Центр и игра</h2>
    <label class="toggle">
      <input type="checkbox" checked={app.settings?.centerApart === true} onchange={(e) => save({ centerApart: e.currentTarget.checked })} />
      <span><b>Держать Центр отдельно от игры</b><span class="hint">Центр остаётся открытым на рабочем столе, пока вы пользуетесь меню в игре, — удобно на втором мониторе. Меню в игре его не прячет, и он не встаёт поверх игры.</span></span>
    </label>
  </section>

  <!-- «Крестик прячет окно» убран в 0.9.14: крестик всегда прячет в трей, выход — из меню значка у часов -->
  <section class="toggles">
    {#if autostart !== null}
      <label class="toggle">
        <input type="checkbox" checked={autostart} onchange={toggleAutostart} />
        <span><b>Запускать вместе с Windows</b><span class="hint">При включении компьютера окно не откроется — хелпер тихо ждёт игру в трее, у часов.</span></span>
      </label>
    {/if}
  </section>
  {/if}

  {#if show('privacy')}
  <section>
    <h2>Конфиденциальность</h2>
    <label class="toggle">
      <input type="checkbox" checked={app.settings?.analytics === true} onchange={(e) => app.setAnalytics(e.currentTarget.checked)} />
      <span><b>Анонимная статистика</b><span class="hint">Обезличенные сведения о работе программы и использовании её функций — чтобы исправлять ошибки и развивать программу. Персональные данные не собираются. Согласие можно отозвать в любой момент — просто выключите.</span></span>
    </label>
    <div class="sid">
      <span><b>Идентификатор установки</b><span class="hint">Случайный номер: по нему статистика отличает одну установку от другой. Он не связан с ником и аккаунтом. После сброса программа будет считаться новой установкой.</span></span>
      <button class="btn" disabled={!app.settings?.statsId || statsReset} onclick={resetStatsId}>{statsReset ? 'Сброшен' : !app.settings?.statsId ? 'Ещё не создан' : 'Сбросить'}</button>
    </div>
  </section>
  {/if}

  {#if app.aiEnabled && app.aiPaused && show('ai')}
  <section>
    <h2>ИИ-помощник</h2>
    <p class="value">Технические работы</p>
    <p class="hint">Помощник временно недоступен. Ключ и история вопросов сохранятся.</p>
  </section>
  <section>
    <h2>Вопрос голосом в игре</h2>
    <p class="hint">Голосовой помощник временно недоступен.</p>
  </section>
  {/if}
  {#if app.aiEnabled && !app.aiPaused && show('ai')}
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

  {#if app.aiEnabled && !app.aiPaused && show('ai')}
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

<<<<<<< ours
  {#if show('rules')}
=======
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

>>>>>>> theirs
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
  {/if}

  {#if show('about')}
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
  {/if}

  {#if show('contact')}
  <section class="ds">
    <img class="ds-ico" src={dsIcon} alt="Discord" width="42" height="42" />
    <div class="grow">
      <b>Нашли ошибку или есть идея?</b>
      <p>Напишите автору программы в Discord — так NOVA HELPER становится лучше.</p>
    </div>
    <button class="ds-btn" onclick={copyDiscord} title="Скопировать ник"><Icon name={discordCopied ? 'check' : 'copy'} size={16} />{discordCopied ? 'Ник скопирован' : DISCORD}</button>
  </section>
  {/if}

  {#if show('main')}
  <section class="game">
    <Icon name="window" size={18} />
    <p>Окно видно поверх игры, только если в настройках GTA 5 выбран режим экрана <b>«Оконный»</b> или <b>«Без рамки»</b>. В полноэкранном режиме Windows не может показать другое окно поверх игры.</p>
  </section>
  {/if}

  {#if show('about')}<button class="btn ghost quit" onclick={() => backend.quit()}>Выйти из программы</button>{/if}
</div>

<style>
<<<<<<< ours
  .vol { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding-left: 48px; }
  .vol.off { opacity: 0.5; }
  .vol .value { margin: 0; min-width: 80px; }
  .vol input[type='range'] { flex: 1; min-width: 160px; height: 6px; appearance: none; border-radius: 999px; background: linear-gradient(90deg, var(--accent) var(--p), var(--surface-3) var(--p)); cursor: pointer; }
  .vol input[type='range']::-webkit-slider-thumb { appearance: none; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5); }
  .vol input[type='range']:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; }
  .pct { min-width: 40px; text-align: right; font-size: var(--fs-sm); }
=======
  .srv { display: flex; align-items: center; gap: 12px; }
  .srv img { display: block; flex: none; }
>>>>>>> theirs
  .pins-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 12px; }
  .pins-row .hint { margin: 0; }
  .pins-btns { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
  .settings { display: flex; flex-direction: column; gap: 12px; }
  .vol.glass { padding-left: 0; color: var(--text-dim); }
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
  .sid { display: flex; align-items: center; gap: 16px; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--border); }
  .sid > span { flex: 1; display: flex; flex-direction: column; gap: 2px; }
  .sid .btn { flex: none; }
</style>
