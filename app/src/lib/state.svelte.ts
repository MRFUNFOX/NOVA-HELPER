import type { RuleDocument } from '@shared/types';
import { backend, checkAppUpdate, type AppUpdate, type CheckResult, type Db, type Settings } from './backend';
import { buildIndex, search, warmDoc, type Hit, type Index } from './search';
import { whenIdle } from './idle';
import type { IconName } from './components/Icon.svelte';
import { AI_PAUSED, PUBLIC } from './features';
import { learn } from './learn.svelte';
import { PIN_LIMIT, pinFrom, sameContent, type Pin } from './pins';
import { changeCount } from './moves';
import { reportError, used } from './stats';
import { SERVER_KEY, SPLIT_SERVERS, docServer, serverById, serverDb } from './servers';

export type View =
  | { kind: 'home' }
  | { kind: 'doc'; docId: string; focus?: string }
  /** Раздел меню: карточки его документов */
  | { kind: 'category'; section: Section; category: string }
  | { kind: 'changes' }
  | { kind: 'buyers' }
  | { kind: 'calc' }
  /** Объявления: баннер для Discord (макет 19.12.2026) */
  | { kind: 'ads' }
  | { kind: 'events' }
  | { kind: 'settings' }
  /** Центр (основное окно с 0.9.14): вкладка «Плагины» */
  | { kind: 'plugins' }
  /** Центр: вкладка «ИИ» — чат помощника на весь экран */
  | { kind: 'ai' }
  /** Вики NOVA (статьи wiki.nova-rp.com); без article — обзор разделов */
  | { kind: 'wiki'; article?: string }
  /** «Управление»: доводы игроков, разъяснения, команда — только после скрытого входа */
  | { kind: 'admin' };

/** Короткие подписи разделов в левом меню (полное название — в заголовке документа) */
const CATEGORY_ORDER: [string, string, IconName][] = [
  ['Общие правила', 'Общие правила', 'book'],
  ['Общие правила мероприятий', 'Мероприятия', 'calendar'],
  ['Правила для криминальных организаций', 'Криминал', 'mask'],
  ['Правила для государственных структур', 'Госструктуры', 'building'],
  ['Правила неофициальных организаций', 'Семьи', 'users'],
];

/** Два раздела программы: правила проекта и законы сервера */
export type Section = 'project' | 'laws';

/**
 * Законы на форуме лежат одной кучей — в меню раскладываем их по смыслу.
 * Порядок здесь — порядок в меню.
 */
const LAW_GROUPS: [string, IconName, RegExp][] = [
  ['Конституция', 'shield', /конституц/i],
  ['Кодексы', 'gavel', /кодекс/i],
  ['Госструктуры', 'building', /о\s+статусе|national guard|сенат|правительств|прокурор|госслужащ|юрисдикц/i],
  ['Законы', 'layers', /./],
];

export function lawGroup(title: string): string {
  return LAW_GROUPS.find(([, , re]) => re.test(title))![0];
}

export const sectionOf = (d: RuleDocument): Section => (d.scope === 'server' ? 'laws' : 'project');

export function categoryIcon(c: string): IconName {
  return CATEGORY_ORDER.find(([k]) => k === c)?.[2] ?? LAW_GROUPS.find(([k]) => k === c)?.[1] ?? 'book';
}

export function categoryLabel(c: string): string {
  if (LAW_GROUPS.some(([k]) => k === c)) return c;
  return CATEGORY_ORDER.find(([k]) => k === c)?.[1] ?? c.replace(/^Правила\s+(для\s+)?/i, '').replace(/^./, (x) => x.toUpperCase());
}

/** Раздел меню, в котором лежит документ */
export function docCategory(d: RuleDocument): string {
  return d.scope === 'server' ? lawGroup(d.title) : d.category;
}

/**
 * «Правила мероприятия "Cбора общих кладов"» → «Сбор общих кладов»,
 * «Уголовный Кодекс Штата San-Andreas» → «Уголовный кодекс»
 */
export function shortTitle(t: string): string {
  const s = t
    .replace(/\s*штата\s+San[\s-]*Andreas\b/gi, '')
    // «О ЗАКРЫТЫХ, ОХРАНЯЕМЫХ…» → «о закрытых, охраняемых…» (аббревиатуры латиницей не трогаем)
    .replace(/(?<!\p{L})[А-ЯЁ]{4,}(?!\p{L})/gu, (w) => w.toLowerCase())
    .replace(/(?<=\s)(О|И|В|ОБ)(?=\s+[а-яё])/gu, (m) => m.toLowerCase())
    .replace(/^Закон\s+штата\s+San[\s-]*Andreas\s+/i, 'Закон ')
    .replace(/^(Уголовный|Административный|Процессуальный|Дорожный|Гражданский|Трудовой|Этический)\s+Кодекс$/i, (_, a: string) => `${a} кодекс`)
    .replace(/^Закон\s+["«“„](.+?)["»”“]*$/i, '$1')
    .replace(/^(?:ВАЖНО\s*[-–]\s*)?/i, '')
    .replace(/^(?:Правила\s+(?:мероприяти[ея]|события|проведения)\s*[:–-]?\s*)/i, '')
    .replace(/^["«“„](.*?)["»”“]*$/, '$1')
    .replace(/C(?=[а-яё])/g, 'С') // латинская C в кириллическом слове встречается на форуме
    .trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Версия условий статистики: при новой версии тех, кто разрешал раньше, спрашиваем снова */
export const CONSENT_V = 2;

class AppState {
  /** База как скачана: основная (правила проекта + Horizon) и база выбранного сервера (Mirage, New Era) */
  private all: Db = { manifest: null, docs: [], changelogs: [] };
  private base: Db = { manifest: null, docs: [], changelogs: [] };
  /** Базы серверов в памяти: все сразу, чтобы переключение было мгновенным (просьба владельца 01.01.2027) */
  private extras = new Map<string, Db>();
  private get extra(): Db | undefined { return this.extras.get(serverDb(this.server) ?? ''); }
  /** Уже собранное для каждого сервера — второй раз не собираем */
  private built = new Map<string, { base: Db; extra?: Db; all: Db; db: Db; index: Index }>();
  private syncing = new Map<string, Promise<void>>();
  /** Законы выбранного сервера скачиваются (первый раз после выбора) */
  serverLoading = $state(false);
  private quiet = false;
  /** То, с чем работает программа: правила проекта + законы выбранного сервера (и «Что изменилось» — только по ним) */
  // raw: база только читается, заменяется целиком. С обычным $state каждое обращение к пункту шло через обёртку — заметно медленнее
  db = $state.raw<Db>({ manifest: null, docs: [], changelogs: [] });
  /** Выбранный сервер для «Законов» и помощника (id, '' — ещё не выбран). Общий для всех окон программы. */
  server = $state(readStr('server'));
  /** Открыт экран выбора сервера (кнопка «сменить» в «Законах» или в Настройках) */
  pickServer = $state(false);
  index = $state.raw<Index>({ entries: [], byId: new Map() });
  settings = $state<Settings | null>(null);
  view = $state<View>({ kind: 'home' });
  query = $state('');
  sidebarOpen = $state(false);
  /** Меню свёрнуто до колонки иконок (запоминается между запусками) */
  sidebarCollapsed = $state(readFlag('sidebarCollapsed'));
  aiOpen = $state(false);
  /** Свёрнутые разделы документа: id узла → true */
  collapsed = $state<Record<string, boolean>>({});
  /** Фильтр пунктов в документе */
  filter = $state<'all' | 'punished' | 'severe'>('all');
  /** База ещё ни разу не загружалась в этом запуске — показываем скелет */
  loaded = $state(false);
  /** Какой раздел открыт в меню: правила проекта или законы сервера */
  section = $state<Section>('project');
  /** Последний открытый экран в каждом разделе — чтобы при переключении вернуться туда же */
  private lastView: Partial<Record<Section, View>> = {};
  version = $state('');

  /** Обновление базы правил */
  check = $state<CheckResult | null>(null);
  checking = $state(false);
  updating = $state(false);
  updateDialog = $state(false);
  private tooOldShown = false;
  updateError = $state('');
  lastChecked = $state<Date | null>(null);

  /** Обновление самой программы */
  appUpdate = $state.raw<AppUpdate | null>(null);
  appUpdateDialog = $state(false);
  /** Основное окно — Центр (с 0.9.14): правил и поиска в нём нет, новая версия — карточкой на главной, а не окном */
  center = false;
  /** Центр: какой раздел открыть внутри вкладки (настройки — «keys», обновления — «app»), задаёт кнопка на главной */
  centerPart = $state('');
  appUpdateProgress = $state<number | null>(null);

  toast = $state<{ text: string; tone: 'ok' | 'error' } | null>(null);
  /** Закреплённые поверх игры пункты */
  pins = $state<Pin[]>([]);
  editorKey = $state('Alt+Shift+Z');
  /** Непрозрачность фона программы, 30–100. При запуске всегда 100 — сплошное окно. */
  glass = $state(100);
  /** Окно создано прозрачным — ползунок работает; иначе нужен перезапуск программы */
  glassReady = $state(false);
  /** GTA запущена в полноэкранном режиме — окна поверх неё не видны (подсказываем включить «Оконный без рамки») */
  gameFullscreen = $state(false);
  /** Гайд «Пункты поверх игры» открыт из настроек */
  guideOpen = $state(false);
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  /** Поиск — только в открытом разделе: в правилах или в законах */
  hits = $derived.by<Hit[]>(() => (this.query.trim() ? search(this.index, this.query, 60, (d) => sectionOf(d) === this.section) : []));
  /** Сколько нашлось бы в другом разделе — чтобы подсказать переключиться, если здесь пусто или мало */
  otherHits = $derived.by(() => {
    if (!this.query.trim() || !this.hasLaws) return 0;
    const other: Section = this.section === 'laws' ? 'project' : 'laws';
    return search(this.index, this.query, 60, (d) => sectionOf(d) === other).filter((h) => sectionOf(h.entry.doc) === other).length;
  });

  /** Есть ли в базе законы (у старой базы их нет — тогда переключатель разделов не нужен) */
  hasLaws = $state(false);
  /** Сервер ещё не выбран — раздел «Законы» и помощник по законам сначала просят выбрать */
  needServer = $derived(this.hasLaws && !serverById(this.server));
  /** Сервер выбран, но его законов в базе пока нет (Mirage, New Era до отдельных баз) */
  get noServerLaws() { return this.hasLaws && !this.needServer && !this.serverLoading && !this.db.docs.some((d) => d.scope === 'server'); }
  /** Название сервера для подписи раздела законов */
  serverName = $derived(serverById(this.server)?.name ?? 'сервера');

  /** Выбрать сервер: законы и помощник переключаются сразу, во всех окнах программы */
  setServer(id: string) {
    if (!serverById(id)) return;
    const changed = id !== this.server;
    this.server = id;
    this.pickServer = false;
    try { localStorage.setItem(SERVER_KEY, id); } catch { /* хранилище недоступно — выбор живёт до перезапуска */ }
    if (!changed) return;
    this.lastView.laws = undefined;
    this.mergeDb();
    // Сервер могли сменить и в настройках, и в другом окне — с открытого экрана не уводим
    if (this.section === 'laws' && !this.query.trim() && (this.view.kind === 'doc' || this.view.kind === 'category' || !this.center)) this.open(this.mainDocId('laws'));
    void this.switchServerDb();
  }

  /** Сменили сервер: его база обычно уже в памяти; нет — взять с диска, а основное окно ещё и скачает */
  private async switchServerDb() {
    const sub = serverDb(this.server);
    this.serverLoading = !!sub && !this.extra?.docs.length;
    if (!sub) return;
    if (this.serverLoading) await this.loadServerDb(sub);
    if (this.quiet) {
      // Меню в игре: скачивает основное окно и сообщает через хранилище (nova.serverDb); ждём не дольше 40 с
      if (this.serverLoading) setTimeout(() => { if (serverDb(this.server) === sub) this.serverLoading = false; }, 40_000);
      return;
    }
    await this.syncServerDb(sub, false);
  }

  /** Положить базу сервера в память; открыт этот сервер — сразу показать */
  private keepServerDb(sub: string, db: Db) {
    this.extras.set(sub, db);
    this.warm(db);
    if (serverDb(this.server) !== sub) return;
    this.mergeDb();
    if (db.docs.length) this.serverLoading = false;
  }

  /** База сервера с диска (у Horizon её нет — его законы в основной базе) */
  private async loadServerDb(sub = serverDb(this.server)) {
    if (!sub) return;
    try { this.keepServerDb(sub, await backend.loadDb(sub)); } catch { /* ещё не скачана */ }
  }

  /** Разобрать документы заранее, в простое */
  private warm(db: Db) {
    whenIdle(...db.docs.map((d) => () => warmDoc(d)));
  }

  /** Остальные серверы — про запас: с диска, а основное окно ещё и скачает */
  private async warmServers(sync: boolean) {
    for (const sub of SPLIT_SERVERS) {
      if (!this.extras.get(sub)?.docs.length) await this.loadServerDb(sub);
      if (sync) await this.syncServerDb(sub, false);
    }
  }

  /** Скачать или обновить базу сервера (только основное окно). Ещё не опубликована — молча «скоро появятся». */
  private syncServerDb(sub: string | undefined, manual: boolean): Promise<void> {
    if (!sub) { this.serverLoading = false; return Promise.resolve(); }
    const now = this.syncing.get(sub);
    if (now) return now;
    const p = this.fetchServerDb(sub, manual).finally(() => this.syncing.delete(sub));
    this.syncing.set(sub, p);
    return p;
  }

  private async fetchServerDb(sub: string, manual: boolean) {
    const open = () => serverDb(this.server) === sub;
    const first = !this.extras.get(sub)?.docs.length;
    if (first && open()) this.serverLoading = true;
    try {
      const check = await backend.checkDb(sub);
      if (check.status === 'appTooOld') {
        if (!open()) return;
        if (manual || !this.tooOldShown) this.updateDialog = true;
        this.tooOldShown = true;
      } else if (check.status === 'available' || check.status === 'firstInstall') {
        const db = await backend.updateDb(sub);
        const waited = open() && this.serverLoading;
        this.keepServerDb(sub, db);
        try { localStorage.setItem('nova.serverDb', `${sub}@${Date.now()}`); } catch { /* меню в игре перечитает при открытии */ }
        // О серверах, скачанных про запас, не сообщаем
        if (waited && db.docs.length) this.notify(`Законы ${this.serverName} загружены`, 'ok');
        else if (!first && open() && check.summary[0]) this.notify(`Законы ${this.serverName} обновлены с форума (${check.summary[0]})`, 'ok', 7000);
      }
    } catch (e) {
      // Базы сервера ещё нет на сервере или нет сети: остаётся то, что на диске («скоро появятся», если пусто)
      if (manual && open() && !first) this.notify(`Не удалось обновить законы ${this.serverName}: ${String(e)}`, 'error');
    } finally {
      if (open()) this.serverLoading = false;
    }
  }

  /** Основная база + база сервера → законы выбранного сервера и правила проекта */
  private mergeDb() {
    const base = this.base, x = this.extra;
    let m = this.built.get(this.server);
    if (!m || m.base !== base || m.extra !== x) {
      const all: Db = x?.docs.length
        ? { ...base, docs: [...base.docs, ...x.docs], // Первая публикация базы сервера — «все документы новые» — для игрока не новость
          changelogs: [...base.changelogs, ...x.changelogs.filter((c) => !c.servers.added.length)].sort((a, b) => b.dbVersion.localeCompare(a.dbVersion)) }
        : base;
      const mine = (d: { serverId?: string; id?: string; docId?: string }) => {
        const s = docServer(d);
        return !s || s === this.server;
      };
      const db: Db = {
        ...all,
        docs: all.docs.filter(mine),
        changelogs: all.changelogs.map((c) => ({ ...c, documents: c.documents.filter(mine) })),
      };
      m = { base, extra: x, all, db, index: buildIndex(db.docs) };
      this.built.set(this.server, m);
      // Словарь поиска — в простое, чтобы первая буква в поиске не ждала
      const index = m.index;
      whenIdle(() => void index.vocab);
    }
    this.all = m.all;
    this.hasLaws = m.all.docs.some((d) => d.scope === 'server');
    this.db = m.db;
    this.index = m.index;
    // Открыт документ чужого сервера (сменили сервер) — вернуться к главному
    if (this.view.kind === 'doc' && !this.doc(this.view.docId)) this.view = this.center && this.section === 'laws' ? { kind: 'doc', docId: '' } : { kind: 'home' };
    // В Центре «home» — это его главная страница, оттуда не уводим; ждём законы на пустом экране раздела (docId '')
    const waiting = this.center ? this.view.kind === 'doc' && !this.view.docId : this.view.kind === 'home';
    if (this.section === 'laws' && waiting && !this.query.trim()) {
      const id = this.mainDocId('laws');
      if (id) this.open(id);
    }
  }

  categories = $derived.by(() => this.categoriesOf(this.section));

  /** Разделы меню для правил или законов (меню в игре показывает оба сразу, в разных окнах) */
  categoriesOf(section: Section) {
    const groups = new Map<string, RuleDocument[]>();
    for (const d of this.db.docs) {
      if (sectionOf(d) !== section) continue;
      const c = docCategory(d);
      const list = groups.get(c) ?? [];
      list.push(d);
      groups.set(c, list);
    }
    const order = (c: string) => {
      const i = CATEGORY_ORDER.findIndex(([k]) => k === c);
      const j = LAW_GROUPS.findIndex(([k]) => k === c);
      return i >= 0 ? i : j >= 0 ? j : 99;
    };
    // Внутри групп законов — по алфавиту короткого названия
    if (section === 'laws') for (const list of groups.values()) list.sort((a, b) => shortTitle(a.title).localeCompare(shortTitle(b.title), 'ru'));
    return [...groups.entries()]
      .sort((a, b) => order(a[0]) - order(b[0]))
      .map(([category, docs]) => ({ category, label: categoryLabel(category), icon: categoryIcon(category), docs }));
  }

  /** Последнее обновление правил, которое игрок уже видел в «Что изменилось» */
  seenChanges = $state(readStr('seenChanges'));
  /** Бейдж «Что изменилось»: сколько пунктов изменилось с прошлого просмотра. Посмотрел — бейдж пропал,
   *  пришли новые правки — появился снова (решение владельца 29.11.2026: раньше горел всегда) */
  recentChanges = $derived.by(() => {
    let n = 0;
    for (const c of this.db.changelogs) {
      if (c.dbVersion === this.seenChanges) break;
      n += c.documents.reduce((a, d) => a + (d.kind === 'modified' ? changeCount(d.nodes) : 1), 0);
      // Раньше не смотрел ни разу — считаем только последнее обновление, как было
      if (!this.seenChanges) break;
    }
    return n;
  });
  /** Открыли «Что изменилось» — всё нынешнее просмотрено */
  markChangesSeen() {
    const v = this.db.changelogs[0]?.dbVersion;
    if (!v || v === this.seenChanges) return;
    this.seenChanges = v;
    try { localStorage.setItem('nova.seenChanges', v); } catch { /* не страшно */ }
  }

  get ready() { return this.db.docs.length > 0; }

  /** Режим разработчика включён кодом в настройках */
  get devMode() { return !!this.settings?.devMode; }
  /** ИИ-помощник виден: открыт для всех или включён режим разработчика */
  get aiEnabled() { return PUBLIC.ai || this.devMode; }
  /** Помощник на технических работах (у команды — нет) */
  get aiPaused() { return AI_PAUSED && !this.devMode && !learn.staffHere; }
  /** Закрепление пунктов, редактор окон и прозрачный фон: открыто всем или режим разработчика */
  get pinsEnabled() { return PUBLIC.pins || this.devMode; }
  /** Цены скупщиков: открыто всем или режим разработчика (нужны и окна поверх игры) */
  get buyersEnabled() { return this.pinsEnabled && (PUBLIC.buyers || this.devMode); }
  /** Калькулятор прибыли (экспериментально): открыт всем или режим разработчика */
  get calcEnabled() { return PUBLIC.calc || this.devMode; }
  /** Установка плагинов: игрокам пока «Скоро», команда продолжает тестировать */
  get pluginsEnabled() { return PUBLIC.plugins || this.devMode || learn.can('plugins'); }
  isPinned(nodeId: string) { return this.pins.some((p) => !p.kind && p.nodeId === nodeId); }
  /** Закреплённые пункты правил (без окон скупщика и калькулятора) */
  get rulePins() { return this.pins.filter((p) => !p.kind); }

  /** Булавка у пункта: закрепить поверх игры или открепить */
  /** Анонимная статистика — только с разрешения игрока (как track в stats.ts) */
  private stat(name: string, props: Record<string, string | number>) {
    if (this.settings?.analytics === true) void backend.stat(name, props).catch(() => {});
  }

  async togglePin(nodeId: string) {
    const e = this.index.byId.get(nodeId);
    if (!e) return;
    const was = this.pins.find((p) => !p.kind && p.nodeId === nodeId);
    if (was) {
      await backend.pinsRemove(was.key).catch(() => {});
      this.pins = this.pins.filter((p) => p !== was);
      this.stat('pin_remove', { how: 'app', left: this.pins.length });
      return;
    }
    if (this.rulePins.length >= PIN_LIMIT) {
      this.stat('pin_limit', { count: this.rulePins.length });
      this.notify(`Можно закрепить не больше ${PIN_LIMIT} пунктов — открепите какой-нибудь`, 'error');
      return;
    }
    const next = [...this.pins, pinFrom(e, shortTitle(e.doc.title), categoryLabel(docCategory(e.doc)))];
    try {
      await backend.pinsSet(next);
      this.pins = next;
      const added = next[next.length - 1]!;
      this.stat('pin_add', { section: added.law ? 'laws' : 'rules', item: `${added.doc} ${added.badge}`.slice(0, 80), count: next.length });
      used('Окна поверх игры');
      this.notify(this.pins.length === 1 ? `Закреплено поверх игры. Двигать и настраивать окна — ${this.editorKey.replaceAll('+', ' + ')}` : 'Закреплено поверх игры');
    } catch (err) { this.notify(String(err), 'error'); }
  }

  /** После обновления правил: тексты закреплённых пунктов — свежие, удалённые с форума — открепить */
  async reconcilePins() {
    if (!this.rulePins.length) return;
    const removed: Pin[] = [];
    const next: Pin[] = [];
    // Закреплён закон другого сервера (или сервер ещё не выбран) — сверяем со всей скачанной базой, а не только со своей.
    // Базы того сервера на диске нет — окно не трогаем: иначе живой пункт «удалялся с форума» при смене сервера
    const have = new Set(this.all.docs.map((d) => docServer(d)));
    const index = this.pins.some((p) => !p.kind && docServer(p) && docServer(p) !== this.server) ? buildIndex(this.all.docs) : this.index;
    for (const p of this.pins) {
      // Окна скупщика сверяет и обновляет prices.svelte.ts, окна калькулятора берут данные сами
      if (p.kind) { next.push(p); continue; }
      if (!have.has(docServer(p))) { next.push(p); continue; }
      const e = index.byId.get(p.nodeId);
      if (!e || e.doc.id !== p.docId) { removed.push(p); continue; }
      const fresh = pinFrom(e, shortTitle(e.doc.title), categoryLabel(docCategory(e.doc)));
      next.push(sameContent(fresh, p) ? p : { ...p, ...fresh });
    }
    const changed = removed.length || next.some((p, i) => p !== this.pins.filter((x) => !removed.includes(x))[i]);
    if (!changed) return;
    await backend.pinsSet(next).catch(() => {});
    this.pins = next;
    if (removed.length) {
      this.stat('pin_remove', { how: 'forum', removed: removed.length, left: next.length });
      const names = removed.map((p) => `${p.badge} (${p.doc})`).join(', ');
      this.notify(removed.length === 1 ? `Пункт ${names} удалён с форума — окно откреплено` : `Пункты удалены с форума и откреплены: ${names}`);
      try {
        const key = 'nova.unpinned';
        const list = JSON.parse(localStorage.getItem(key) ?? '[]') as { badge: string; doc: string; date: string }[];
        const date = new Date().toISOString();
        localStorage.setItem(key, JSON.stringify([...removed.map((p) => ({ badge: p.badge, doc: p.doc, date })), ...list].slice(0, 20)));
      } catch { /* не страшно */ }
    }
  }

  async loadPins() {
    try {
      const s = await backend.pinsGet();
      this.editorKey = s.editorKey;
      this.pins = s.enabled ? s.pins : [];
      if (s.enabled) await this.reconcilePins();
    } catch { this.pins = []; }
  }

  async setDevMode(on: boolean) {
    if (!this.settings) return;
    this.settings = await backend.saveSettings({ ...this.settings, devMode: on });
    if (!on) { this.aiOpen = false; this.glass = 100; }
    // Закреплённые окна появляются или прячутся вместе с режимом разработчика
    await backend.pinsSync().catch(() => {});
    await this.loadPins();
  }

  doc(id: string) { return this.db.docs.find((d) => d.id === id); }

  setDb(db: Db) {
    this.base = db;
    this.mergeDb();
    this.warm(db);
    this.loaded = true;
  }

  /** Меню поверх игры — отдельное окно: правила могли скачаться или обновиться в основном окне.
   *  Перечитать с диска и заменить, только если они правда изменились. */
  async reloadDbIfChanged() {
    try {
      // Сначала только версия (маленький файл): сами правила — несколько мегабайт, читаем их лишь при изменении
      // База сервера (Mirage, New Era) — своя версия
      const sub = serverDb(this.server);
      if (sub) {
        const v = await backend.dbVersion(sub);
        if (v && v !== (this.extra?.manifest?.generatedAt ?? '')) await this.loadServerDb();
      }
      const now = await backend.dbVersion();
      const was = this.base.manifest?.generatedAt ?? '';
      if (now && now === was && this.ready) return;
      const db = await backend.loadDb();
      if ((db.manifest?.generatedAt ?? '') && (db.manifest?.generatedAt !== was || !this.ready)) {
        // Закрепки после обновления правил поправляет основное окно — здесь только показываем
        this.setDb(db);
      }
    } catch { /* оставляем то, что есть */ }
  }

  /** quiet — для меню поверх игры: без проверки обновлений (её делает основное окно) */
  async start(quiet = false) {
    const [settings, db, version] = await Promise.all([backend.getSettings(), backend.loadDb(), backend.version()]);
    this.settings = settings;
    this.version = version;
    this.quiet = quiet;
    this.setDb(db);
    await this.loadServerDb();
    // Не мешаем запуску: остальные серверы — чуть позже
    setTimeout(() => void this.warmServers(!quiet && !!this.settings?.firstRunDone), 4000);
    if (this.ready && this.view.kind === 'home' && !this.center) this.open(this.mainDocId());
    backend.on('overlay-shown', () => focusSearch());
    // Сервер выбрали в другом окне программы (меню в игре или большое окно) — переключиться и здесь
    window.addEventListener('storage', (e) => {
      if (e.key === SERVER_KEY && e.newValue && e.newValue !== this.server && serverById(e.newValue)) this.setServer(e.newValue);
      // Основное окно скачало базу сервера — перечитать (меню в игре)
      const sub = e.key === 'nova.serverDb' ? e.newValue?.split('@')[0] : undefined;
      if (sub && SPLIT_SERVERS.includes(sub)) void this.loadServerDb(sub);
    });
    if (!quiet) backend.on('check-updates', () => this.analyze(true));
    backend.on('settings-changed', (s) => { this.settings = s as Settings; if (this.settings?.editorHotkey) this.editorKey = this.settings.editorHotkey; });
    // Слой окон сообщает об откреплении крестиком
    backend.on('pins-changed', (p) => { if (this.pinsEnabled) this.pins = p as Pin[]; });
    void this.loadPins();
    backend.windowGlass().then((g) => (this.glassReady = g)).catch(() => {});
    backend.gameState().then((g) => (this.gameFullscreen = g.fullscreen)).catch(() => {});
    backend.on('game-fullscreen', (f) => { this.gameFullscreen = !!f; });
    // Мастер первого запуска сам скачает базу; иначе — тихая проверка при старте
    if (settings.firstRunDone && !quiet) {
      this.analyze(false);
      // Сборщик обновляет базу с форума каждые несколько часов, а программа неделями висит в трее —
      // сверяться и дальше, раз в 30 минут; новая редакция ставится сама
      setInterval(() => void this.analyze(false), 30 * 60e3);
      checkAppUpdate(learn.can('tests')).then((u) => this.offerAppUpdate(u)).catch(() => {});
      // Программа часто неделями висит в трее — проверять новую версию и дальше, раз в 30 минут.
      // Команде (Dev/Admin) приходят и тестовые сборки — до того, как их опубликуют игрокам.
      setInterval(() => { checkAppUpdate(learn.can('tests')).then((u) => this.offerAppUpdate(u, true)).catch(() => {}); }, 30 * 60e3);
    }
    // Только для разработки в браузере: открыть нужный экран по адресу (?q=дм, ?view=changes, ?ai)
    if (import.meta.env.DEV) {
      const p = new URLSearchParams(location.search);
      if (p.get('q')) this.query = p.get('q')!;
      if (p.get('view') === 'changes' || p.get('view') === 'settings' || p.get('view') === 'buyers' || p.get('view') === 'admin' || p.get('view') === 'calc' || p.get('view') === 'wiki' || p.get('view') === 'ads' || p.get('view') === 'events') this.view = { kind: p.get('view') as 'changes' };
      if (p.get('doc')) { const d = this.db.docs.find((x) => x.title.includes(p.get('doc')!)); if (d) this.open(d.id, this.index.entries.find((e) => e.doc.id === d.id && e.node.number === p.get('focus'))?.node.id); }
      if (p.get('wiki')) this.view = { kind: 'wiki', article: p.get('wiki')! };
      if (p.has('laws')) this.setSection('laws');
      if (p.has('ai')) this.aiOpen = true;
      if (p.has('menu')) this.sidebarOpen = true;
    }
  }

  mainDocId(section: Section = 'project'): string {
    const docs = this.db.docs.filter((d) => sectionOf(d) === section);
    const main = section === 'laws'
      ? docs.find((d) => /уголовный\s+кодекс/i.test(d.title))
      : docs.find((d) => /общие правила проекта/i.test(d.title));
    return (main ?? docs[0] ?? (section === 'laws' ? undefined : this.db.docs[0]))?.id ?? '';
  }

  /** Переключить раздел меню и открыть последний документ в нём */
  setSection(section: Section) {
    if (section !== 'laws') this.pickServer = false;
    if (section === this.section && this.view.kind === 'doc') return;
    this.section = section;
    // Сервер ещё не выбран (или нет его законов) — App покажет выбор; документ не открываем
    if (section === 'laws' && !this.mainDocId('laws')) { this.view = { kind: 'home' }; return; }
    // Во время поиска только меняем, где искать, — результаты сразу пересчитаются
    if (this.query.trim()) return;
    const last = this.lastView[section];
    if (last?.kind === 'category' && this.categories.some((c) => c.category === last.category)) this.openCategory(last.category);
    else if (last?.kind === 'doc' && this.doc(last.docId)) this.open(last.docId);
    else this.open(this.mainDocId(section));
  }

  /** Открыть раздел меню: справа карточки его документов (если документ один — сразу его) */
  openCategory(category: string) {
    const group = this.categories.find((c) => c.category === category);
    if (!group) return;
    this.pickServer = false;
    if (group.docs.length === 1) { this.open(group.docs[0]!.id); return; }
    this.view = { kind: 'category', section: this.section, category };
    this.lastView[this.section] = this.view;
    this.sidebarOpen = false;
  }

  /**
   * «Анализ правил»: сверить базу с сервером. Новая редакция ставится сама, без вопроса
   * (решение владельца 29.11.2026: «глупо об этом спрашивать» — обновляется только база правил).
   * `manual` — пользователь нажал кнопку сам: тогда сообщаем и «всё актуально», и ошибки;
   * при автопроверке молчим, если нового нет или сеть недоступна (попробуем в следующий раз).
   */
  async analyze(manual: boolean) {
    if (this.checking || this.updating) return;
    this.checking = true;
    this.updateError = '';
    try {
      this.check = await backend.checkDb();
      this.lastChecked = new Date();
      if (this.check.status === 'appTooOld') {
        // Новый формат базы — без новой версии программы не поставить; напоминаем один раз за запуск
        if (manual || !this.tooOldShown) this.updateDialog = true;
        this.tooOldShown = true;
      } else if (this.check.status === 'available' || this.check.status === 'firstInstall') {
        this.checking = false;
        await this.applyUpdate(manual);
      } else if (manual) {
        this.notify('Правила актуальны — изменений на форуме нет', 'ok');
      }
      // База выбранного сервера (Mirage, New Era) — отдельно
      this.checking = false;
      await this.syncServerDb(serverDb(this.server), manual);
      if (this.extras.size) void this.warmServers(true);
    } catch (e) {
      if (manual) this.notify(String(e), 'error');
    } finally {
      this.checking = false;
    }
  }

  /** Поставить новую редакцию правил. `loud` — сообщить и об ошибке (пользователь сам нажал «Анализ правил») */
  async applyUpdate(loud = true) {
    this.updating = true;
    this.updateError = '';
    try {
      if (!this.check) this.check = await backend.checkDb();
      const what = this.check.summary[0];
      const db = await backend.updateDb();
      this.setDb(db);
      void this.reconcilePins();
      this.updateDialog = false;
      this.check = { ...this.check, status: 'upToDate' };
      this.lastChecked = new Date();
      if (!this.center && (this.view.kind === 'home' || (this.view.kind === 'doc' && !this.doc(this.view.docId)))) {
        this.open(this.mainDocId(this.section));
      }
      this.notify(what ? `Правила обновлены с форума (${what}). Подробно — в «Что изменилось»` : 'Правила обновлены с форума', 'ok', 7000);
      return true;
    } catch (e) {
      this.updateError = String(e);
      reportError('Обновление правил', e);
      if (loud) this.notify(`Не удалось обновить правила: ${String(e)}`, 'error');
      return false;
    } finally {
      this.updating = false;
    }
  }

  /** Новая версия программы: обычная — окно с «Обновить / Позже» (при повторной проверке не надоедаем),
   *  обязательная («[обязательное]» в описании или отметка при публикации) — ставится сразу сама. */
  private offerAppUpdate(u: AppUpdate | null, periodic = false) {
    if (!u || this.appUpdateProgress !== null) return;
    if (u.mandatory) {
      this.appUpdate = u;
      this.appUpdateDialog = true;
      this.notify(`Обязательное обновление ${u.version}: программа обновится и перезапустится сама`);
      void this.installAppUpdate();
      return;
    }
    if (periodic && this.appUpdate?.version === u.version) return;
    this.appUpdate = u;
    // В Центре новая версия — жёлтая карточка на главной (решение владельца 10.12.2026), без всплывающего окна
    if (!this.center) this.appUpdateDialog = true;
  }

  async installAppUpdate() {
    if (!this.appUpdate) return;
    this.appUpdateProgress = 0;
    try {
      await this.appUpdate.install((p) => { this.appUpdateProgress = p; });
    } catch (e) {
      this.appUpdateProgress = null;
      reportError('Обновление программы', e);
      this.notify(`Не удалось обновить программу: ${e}`, 'error');
    }
  }

  open(docId: string, focus?: string) {
    this.pickServer = false;
    if (this.view.kind !== 'doc' || this.view.docId !== docId) this.filter = 'all';
    const d = this.doc(docId);
    if (d) { this.section = sectionOf(d); this.lastView[this.section] = { kind: 'doc', docId }; }
    if (focus) this.revealNode(docId, focus);
    this.view = { kind: 'doc', docId, focus };
    this.sidebarOpen = false;
  }

  /** Раскрыть свёрнутые разделы, внутри которых лежит пункт */
  revealNode(docId: string, nodeId: string) {
    const doc = this.doc(docId);
    if (!doc) return;
    const path: string[] = [];
    const find = (ns: typeof doc.children): boolean => ns.some((n) => {
      path.push(n.id);
      if (n.id === nodeId || find(n.children)) return true;
      path.pop();
      return false;
    });
    find(doc.children);
    for (const id of path) if (this.collapsed[id]) delete this.collapsed[id];
    // Пункт должен быть виден и при включённом фильтре
    this.filter = 'all';
  }

  /** Игрок увидел настройку ИИ-помощника (настроил или пропустил) — больше не показываем */
  /** Ответ на вопрос о статистике (окно при запуске или переключатель в настройках) */
  async setAnalytics(on: boolean) {
    if (!this.settings) return;
    try { this.settings = await backend.saveSettings({ ...this.settings, analytics: on, analyticsV: on ? CONSENT_V : this.settings.analyticsV ?? 0 }); } catch { /* не страшно */ }
  }

  async markAiSetupDone() {
    // Пока помощник скрыт, игрок настройку не видел — не отмечаем, иначе потом она ему не покажется
    if (!this.settings || this.settings.aiSetupDone || !this.aiEnabled || this.aiPaused) return;
    try { this.settings = await backend.saveSettings({ ...this.settings, aiSetupDone: true }); } catch { /* не страшно: покажем ещё раз */ }
  }

  /** Открыть ссылку (форум, поправка, картинка); не открылась — она уже в буфере обмена */
  async openLink(url: string) {
    if (!(await backend.openUrl(url))) this.notify('Браузер не открылся — ссылка скопирована, вставьте её в браузер (Ctrl+V)', 'error');
  }

  toggleSidebar() {
    this.sidebarCollapsed = !this.sidebarCollapsed;
    writeFlag('sidebarCollapsed', this.sidebarCollapsed);
  }

  notify(text: string, tone: 'ok' | 'error' = 'ok', ms?: number) {
    this.toast = { text, tone };
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toast = null), ms ?? (tone === 'error' ? 7000 : 3500));
  }
}

function readStr(key: string): string {
  try { return localStorage.getItem(`nova.${key}`) ?? ''; } catch { return ''; }
}

function readFlag(key: string): boolean {
  try { return localStorage.getItem(`nova.${key}`) === '1'; } catch { return false; }
}
function writeFlag(key: string, v: boolean) {
  try { localStorage.setItem(`nova.${key}`, v ? '1' : '0'); } catch { /* хранилище недоступно — не страшно */ }
}

export const app = new AppState();

export function focusSearch() {
  const el = document.getElementById('search') as HTMLInputElement | null;
  el?.focus();
  el?.select();
}

/** «2026-11-09T19:43:00Z» → «9 ноября, 22:43» (по времени компьютера игрока) */
export function formatDate(iso?: string | null, withTime = true): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  return withTime ? `${date}, ${d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : date;
}

/** Версия базы «2026.11.09-1943» → ISO-время её выпуска */
export function versionDate(v?: string | null): string | undefined {
  const m = v && /^(\d{4})\.(\d{2})\.(\d{2})-(\d{2})(\d{2})$/.exec(v);
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00Z` : undefined;
}
