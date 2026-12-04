import type { Fetcher } from './fetcher.js';
import { pageUrl, parseNodeList, parseThreadList, slugify, type NodeLink, type ThreadListItem } from './forum.js';
import { norm } from './structure.js';
import type { DocMeta } from './document.js';
import type { ServerInfo } from './types.js';

export const CONFIG = {
  /** Собирать ли законодательство серверов (выключить — останутся только правила проекта) */
  collectLaws: true,
  /**
   * С каких серверов берём законы. Чтобы добавить сервер — дописать его название сюда,
   * а новый сервер (кроме Horizon) — ещё и в splitServers: у каждого из них своя отдельная база.
   */
  lawServers: [/horizon/i, /mirage/i, /new\s*era/i] as RegExp[],
  /**
   * Серверы с отдельной базой (04.12.2026, решение владельца: «отдельно New Era, отдельно Mirage»).
   * Их законы лежат не в основной базе, а рядом — servers/<id>/ со своим подписанным манифестом.
   * Основная база (правила проекта + Horizon) остаётся прежней: её по-прежнему читают версии
   * программы до 0.9.11, которые не различают серверы, — у них ничего не смешается.
   */
  splitServers: ['mirage', 'new-era'] as string[],
  base: 'https://forum.nova-rp.com',
  /** Страница со списком серверов: блок категории 21 «Раздел игровых серверов» */
  serversPage: 'https://forum.nova-rp.com/categories/21/',
  serversScope: '.block--category21',
  serverTitle: /^сервер\s*\|\s*(.+)$/i,
  /**
   * Путь внутри каждого сервера — сопоставляется по названию, а не по адресу.
   * На разных серверах названия различаются: у Horizon и New Era «Законодательная база»,
   * у Mirage — «Законодательство» с подразделами «Нормативно-правовые акты», «Указы Губернатора»…
   */
  lawPath: [['Государственные организации'], ['Правительство'], ['Законодательная база', 'Законодательство']],
  /** Глубина вложенных подразделов внутри законодательного раздела */
  lawSubforumDepth: 2,
  /**
   * Подразделы законодательства, которые не берём: указы и постановления — в основном кадровые
   * назначения и созывы заседаний (на Mirage их ~400), игроку они не нужны и засоряют поиск и ИИ.
   */
  lawSkipForums: [/архив/i, /указ/i, /постановлен/i],
  rulesForum: 'https://forum.nova-rp.com/forums/893/',
  /** Подразделы, которые не являются действующими документами */
  skipForums: [/архив/i],
  /**
   * Темы в самом разделе 893 (раздел «Правила форума» в программе) не берём — решение владельца
   * 22.11.2026: правила форума игроку в игре не нужны.
   */
  rootThreads: false,
  maxListPages: 10,
};

/** Категория тем из самого раздела 893 (в программе — «Правила форума») */
export const ROOT_CATEGORY = 'Правила проекта';

export interface Discovery {
  servers: ServerInfo[];
  docs: (DocMeta & { listItem: ThreadListItem })[];
  warnings: string[];
  /** Номера служебных страниц, которые удалось получить (для отчёта) */
  pagesFetched: number;
}

/** Нестрогое сравнение названий: регистр, «ё», кавычки, лишние слова. */
export function titleMatches(actual: string, wanted: string): boolean {
  const a = norm(actual);
  const w = norm(wanted);
  return a === w || a.includes(w) || (w.includes(a) && a.length >= 5);
}

export async function discover(
  fetcher: Fetcher,
  log: (s: string) => void = () => {},
  opts: { collectLaws?: boolean; lawServers?: RegExp[] } = {},
): Promise<Discovery> {
  const collectLaws = opts.collectLaws ?? CONFIG.collectLaws;
  const lawServers = opts.lawServers ?? CONFIG.lawServers;
  const out: Discovery = { servers: [], docs: [], warnings: [], pagesFetched: 0 };
  const get = async (url: string) => { out.pagesFetched++; return fetcher.get(url); };

  /** Все темы раздела со всех страниц */
  async function listThreads(forumUrl: string, firstHtml?: string): Promise<ThreadListItem[]> {
    const first = firstHtml ?? (await get(forumUrl));
    const { threads, lastPage } = parseThreadList(first);
    for (let p = 2; p <= Math.min(lastPage, CONFIG.maxListPages); p++) {
      threads.push(...parseThreadList(await get(pageUrl(forumUrl, p))).threads);
    }
    return threads;
  }

  // ── Правила проекта: сам раздел 893 и его подразделы ──
  log('Правила проекта…');
  const rulesHtml = await get(CONFIG.rulesForum);
  const addRules = (threads: ThreadListItem[], category: string) => {
    for (const t of threads) {
      out.docs.push({ scope: 'project', category, threadId: t.id, sourceUrl: t.url, listTitle: t.title, listItem: t });
    }
  };
  if (CONFIG.rootThreads) addRules(await listThreads(CONFIG.rulesForum, rulesHtml), ROOT_CATEGORY);
  for (const sub of parseNodeList(rulesHtml)) {
    if (CONFIG.skipForums.some((re) => re.test(sub.title))) continue;
    const html = await get(sub.url);
    addRules(await listThreads(sub.url, html), sub.title);
  }

  // ── Серверы ──
  if (!collectLaws) return out;
  log('Серверы…');
  const serverNodes = parseNodeList(await get(CONFIG.serversPage), CONFIG.serversScope)
    .filter((n) => CONFIG.serverTitle.test(n.title))
    .filter((n) => !lawServers.length || lawServers.some((re) => re.test(n.title)));
  if (!serverNodes.length) out.warnings.push(`Не найдено разделов серверов${lawServers.length ? ` (${lawServers.join(', ')})` : ''} — структура форума изменилась?`);

  for (const node of serverNodes) {
    const name = CONFIG.serverTitle.exec(node.title)![1]!.trim();
    const server: ServerInfo = { id: slugify(name), name, forumUrl: node.url };
    out.servers.push(server);
    log(`  ${name}`);
    try {
      let current: NodeLink = node;
      let html = await get(node.url);
      for (const variants of CONFIG.lawPath) {
        const nodes = parseNodeList(html);
        const next = variants.map((v) => nodes.find((n) => titleMatches(n.title, v))).find(Boolean);
        if (!next) throw new Error(`в «${current.title}» нет подраздела «${variants.join('» или «')}»`);
        current = next;
        html = await get(next.url);
      }
      server.lawBaseUrl = current.url;

      // Темы самого раздела и всех вложенных подразделов (кроме архива)
      let count = 0;
      const collect = async (forum: NodeLink, forumHtml: string, category: string, depth: number) => {
        const threads = await listThreads(forum.url, forumHtml);
        for (const t of threads) {
          out.docs.push({
            scope: 'server', serverId: server.id, category,
            threadId: t.id, sourceUrl: t.url, listTitle: t.title, listItem: t,
          });
        }
        count += threads.length;
        if (depth >= CONFIG.lawSubforumDepth) return;
        for (const sub of parseNodeList(forumHtml)) {
          if (CONFIG.lawSkipForums.some((re) => re.test(sub.title))) continue;
          await collect(sub, await get(sub.url), sub.title, depth + 1);
        }
      };
      await collect(current, html, 'Законодательная база', 0);
      if (!count) out.warnings.push(`Сервер ${name}: в «${current.title}» не найдено ни одной темы`);
      log(`    законов: ${count}`);
    } catch (e) {
      out.warnings.push(`Сервер ${name}: ${(e as Error).message}`);
    }
  }
  return out;
}
