import { createHash, createPrivateKey, sign } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PARSER_VERSION, SCHEMA_VERSION, type RuleDocument, type RuleNode, type ServerInfo } from './types.js';
import type { Changelog, DocChange, Manifest, ManifestDoc, NodeChange } from './format.js';

export type { ChangeKind, Changelog, DocChange, Manifest, ManifestDoc, NodeChange } from './format.js';

/*
 * Формат публикации (папка out/, в CI — ветка data репозитория):
 *   manifest.json        — версия базы, список документов с sha256 (подписан: manifest.sig)
 *   docs/<id>.<hash>.json — документы; имя меняется вместе с содержимым → кэш не мешает
 *   changelog/<ver>.json — что изменилось в этой версии; changelog/index.json — последние версии
 *   status.json          — время последней проверки и предупреждения (меняется каждый прогон)
 */

export interface PublishInput {
  outDir: string;
  now: Date;
  servers: ServerInfo[];
  /** Свежесобранные документы */
  docs: RuleDocument[];
  /** ID документов, которые должны быть в базе, но в этом прогоне не загрузились */
  failedDocIds: string[];
  /** Сколько документов нашёл обход форума (для защиты от «обнуления») */
  discoveredCount: number;
  warnings: string[];
  minAppVersion?: string;
  signingKeyPem?: string;
  /**
   * Разрешить сильное уменьшение числа документов (только для ручного запуска, когда
   * уменьшение намеренное — например, перестали собирать какой-то раздел).
   */
  acceptShrink?: boolean;
  /** Сбор законов серверов выключен намеренно: серверы и их документы убираются сразу, без «трёх прогонов». */
  lawsDisabled?: boolean;
  /** Разделы, которые намеренно перестали собирать: их документы уходят из базы без записи «удалён с форума» */
  droppedCategories?: string[];
}

export interface PublishResult {
  changed: boolean;
  aborted?: string;
  manifest: Manifest;
  changelog?: Changelog;
  warnings: string[];
}

const MISSING_RUNS_TO_ARCHIVE = 3;

function readJson<T>(path: string): T | undefined {
  try { return JSON.parse(readFileSync(path, 'utf8')) as T; } catch { return undefined; }
}

const safeName = (id: string) => id.replace(/[^a-z0-9-]+/gi, '_');

function flatten(nodes: RuleNode[], out = new Map<string, RuleNode>()) {
  for (const n of nodes) { out.set(n.id, n); flatten(n.children, out); }
  return out;
}

export function plainNode(n: RuleNode): string {
  const parts = [n.number ? `${n.number} ${n.text}` : n.text];
  for (const p of n.punishments) parts.push(`Наказание: ${p.raw}`);
  for (const a of n.annotations) parts.push(a.text);
  return parts.join('\n');
}

export function diffDocuments(prev: RuleDocument | undefined, next: RuleDocument | undefined): DocChange | undefined {
  if (!prev && !next) return undefined;
  const base = (next ?? prev)!;
  if (!prev) return { docId: base.id, title: base.title, serverId: base.serverId, kind: 'added', nodes: [] };
  if (!next) return { docId: base.id, title: base.title, serverId: base.serverId, kind: 'removed', nodes: [] };
  if (prev.hash === next.hash) return undefined;
  const a = flatten(prev.children);
  const b = flatten(next.children);
  const nodes: NodeChange[] = [];
  for (const [id, n] of b) {
    const old = a.get(id);
    if (!old) nodes.push({ kind: 'added', nodeId: id, number: n.number, after: plainNode(n) });
    else if (old.hash !== n.hash) nodes.push({ kind: 'modified', nodeId: id, number: n.number, before: plainNode(old), after: plainNode(n) });
  }
  for (const [id, n] of a) if (!b.has(id)) nodes.push({ kind: 'removed', nodeId: id, number: n.number, before: plainNode(n) });
  return { docId: next.id, title: next.title, serverId: next.serverId, kind: 'modified', nodes };
}

/** Валидатор: свежий документ подозрительно «похудел» — вероятнее сбой разбора, чем реальная правка. */
export function suspiciousShrink(prev: RuleDocument | undefined, next: RuleDocument): string | undefined {
  if (next.stats.nodes === 0) return 'документ разобран пустым';
  if (!prev || prev.stats.nodes < 10) return undefined;
  // Пунктов меньше, но наказаний больше — это улучшение разбора (лишние «заголовки» ушли), а не сбой
  if (next.stats.punishments > prev.stats.punishments) return undefined;
  if (next.stats.nodes < prev.stats.nodes * 0.5) return `пунктов стало ${next.stats.nodes} вместо ${prev.stats.nodes}`;
  if (prev.stats.punishments >= 10 && next.stats.punishments < prev.stats.punishments * 0.5) {
    return `наказаний стало ${next.stats.punishments} вместо ${prev.stats.punishments}`;
  }
  return undefined;
}

export function publish(input: PublishInput): PublishResult {
  const { outDir, now } = input;
  const warnings = [...input.warnings];
  mkdirSync(join(outDir, 'docs'), { recursive: true });
  mkdirSync(join(outDir, 'changelog'), { recursive: true });

  const prevManifest = readJson<Manifest>(join(outDir, 'manifest.json'));
  const prevDocs = new Map<string, { meta: ManifestDoc; doc?: RuleDocument }>();
  for (const m of prevManifest?.documents ?? []) {
    prevDocs.set(m.id, { meta: m, doc: readJson<RuleDocument>(join(outDir, m.path)) });
  }

  // Защита от обнуления базы: форум отдал заглушки или поменялась структура
  const prevCount = prevManifest?.documents.length ?? 0;
  if (prevCount >= 10 && input.discoveredCount < prevCount * 0.7 && !input.acceptShrink) {
    const aborted = `Обход форума нашёл ${input.discoveredCount} документов вместо ${prevCount} — публикация отменена`;
    return { changed: false, aborted, manifest: prevManifest!, warnings: [...warnings, aborted] };
  }

  // ── Серверы: пропавший сервер архивируется только после нескольких прогонов подряд ──
  const servers: ServerInfo[] = [];
  const addedServers: string[] = [];
  const archivedServers: string[] = [];
  const seenIds = new Set(input.servers.map((s) => s.id));
  for (const s of input.servers) {
    const prev = prevManifest?.servers.find((p) => p.id === s.id);
    if (!prev) addedServers.push(s.name);
    servers.push({ ...s, missingRuns: 0, archived: false });
  }
  for (const prev of input.lawsDisabled ? [] : prevManifest?.servers ?? []) {
    if (seenIds.has(prev.id)) continue;
    const missingRuns = (prev.missingRuns ?? 0) + 1;
    const archived = missingRuns >= MISSING_RUNS_TO_ARCHIVE;
    if (archived && !prev.archived) archivedServers.push(prev.name);
    if (!archived) warnings.push(`Сервер ${prev.name} не найден на форуме (${missingRuns}/${MISSING_RUNS_TO_ARCHIVE})`);
    servers.push({ ...prev, missingRuns, archived });
  }
  const archivedIds = new Set(servers.filter((s) => s.archived).map((s) => s.id));
  const keptMissingServerIds = new Set(servers.filter((s) => !seenIds.has(s.id) && !s.archived).map((s) => s.id));

  // ── Документы ──
  const finalDocs: ManifestDoc[] = [];
  const changes: DocChange[] = [];
  // Парсер изменился — отличия от прошлой базы вызваны разбором, а не правкой правил на форуме
  const reparsed = !!prevManifest && prevManifest.parserVersion !== PARSER_VERSION;
  if (reparsed) warnings.push(`Парсер обновлён (версия ${PARSER_VERSION}) — изменения этого прогона не записаны в «Что изменилось»`);
  const freshIds = new Set(input.docs.map((d) => d.id));

  for (const doc of input.docs) {
    const prev = prevDocs.get(doc.id);
    let problem = input.acceptShrink && doc.stats.nodes > 0 ? undefined : suspiciousShrink(prev?.doc, doc);
    // Та же «похудевшая» редакция второй прогон подряд — сбой форума так не повторяется, это новая редакция.
    // (Законы Horizon 23.11.2026 три дня висели старыми, пока их не приняли вручную.) Пустой документ — никогда.
    if (problem && prev && doc.stats.nodes > 0 && prev.meta.heldHash === doc.hash) {
      warnings.push(`${doc.title}: ${problem} — второй прогон подряд та же редакция, принята как новая`);
      problem = undefined;
    }
    if (problem && prev) {
      warnings.push(`${doc.title}: ${problem} — оставлена прошлая версия, примем, если в следующем прогоне будет та же`);
      finalDocs.push({ ...prev.meta, stale: true, heldHash: doc.stats.nodes > 0 ? doc.hash : undefined });
      continue;
    }
    if (problem) { warnings.push(`${doc.title}: ${problem} — не опубликован`); continue; }

    // Имя файла — по хешу содержимого правил. Если такой файл уже опубликован (правила не менялись),
    // он остаётся как есть, а sha256 и размер в манифесте берутся с него — иначе хеш в манифесте
    // разойдётся с файлом на сервере (в новом JSON другое время сбора) и программа не обновится.
    const path = `docs/${safeName(doc.id)}.${doc.hash.slice(0, 12)}.json`;
    const file = join(outDir, path);
    if (!existsSync(file)) writeFileSync(file, JSON.stringify(doc));
    const json = readFileSync(file, 'utf8');
    const sha = createHash('sha256').update(json).digest('hex');
    finalDocs.push({
      id: doc.id, title: doc.title, scope: doc.scope, serverId: doc.serverId, category: doc.category,
      sourceUrl: doc.sourceUrl, sha256: sha, size: Buffer.byteLength(json), path, stats: doc.stats,
    });
    const change = diffDocuments(prev?.doc, doc);
    if (change && !reparsed) changes.push(change);
  }

  // Не загрузились в этом прогоне или сервер временно пропал → держим прошлую версию
  for (const [id, prev] of prevDocs) {
    if (freshIds.has(id)) continue;
    const serverId = prev.meta.serverId;
    const failed = input.failedDocIds.includes(id);
    const serverTemporarilyMissing = serverId !== undefined && keptMissingServerIds.has(serverId);
    if (failed || serverTemporarilyMissing) {
      finalDocs.push({ ...prev.meta, stale: true });
      if (failed) warnings.push(`${prev.meta.title}: не удалось загрузить — оставлена прошлая версия`);
      continue;
    }
    if (serverId && archivedIds.has(serverId)) continue; // сервер закрыт — документы уходят
    if (serverId && input.lawsDisabled) continue; // законы выключены — уходят без записи в журнал
    if (!serverId && input.droppedCategories?.includes(prev.meta.category)) continue; // раздел убран намеренно
    // Тема удалена с форума
    const change = diffDocuments(prev.doc, undefined);
    if (change) changes.push(change);
  }

  finalDocs.sort((a, b) => (a.scope + (a.serverId ?? '') + a.category + a.title).localeCompare(b.scope + (b.serverId ?? '') + b.category + b.title, 'ru'));

  const changed = !prevManifest
    || changes.length > 0
    || addedServers.length > 0
    || archivedServers.length > 0
    || JSON.stringify(prevManifest.documents.map((d) => d.path)) !== JSON.stringify(finalDocs.map((d) => d.path));

  const dbVersion = changed ? versionOf(now) : prevManifest!.dbVersion;
  const manifest: Manifest = {
    schema: SCHEMA_VERSION,
    dbVersion,
    generatedAt: changed ? now.toISOString() : prevManifest!.generatedAt,
    minAppVersion: input.minAppVersion ?? prevManifest?.minAppVersion ?? '0.1.0',
    parserVersion: PARSER_VERSION,
    servers,
    documents: finalDocs,
    // Ссылка на журнал — только если файл на месте (журнал могли очистить)
    changelog: prevManifest?.changelog && existsSync(join(outDir, prevManifest.changelog)) ? prevManifest.changelog : undefined,
  };

  let changelog: Changelog | undefined;
  const hasNews = changes.length > 0 || addedServers.length > 0 || archivedServers.length > 0;
  if (changed && hasNews) {
    changelog = {
      dbVersion,
      previousVersion: prevManifest?.dbVersion,
      generatedAt: now.toISOString(),
      documents: changes,
      servers: { added: addedServers, archived: archivedServers },
    };
    const clPath = `changelog/${dbVersion}.json`;
    writeFileSync(join(outDir, clPath), JSON.stringify(changelog));
    manifest.changelog = clPath;
    const index = readJson<{ versions: { dbVersion: string; path: string; generatedAt: string; summary: string }[] }>(join(outDir, 'changelog/index.json')) ?? { versions: [] };
    index.versions.unshift({ dbVersion, path: clPath, generatedAt: now.toISOString(), summary: summarize(changelog) });
    index.versions = index.versions.slice(0, 50);
    writeFileSync(join(outDir, 'changelog/index.json'), JSON.stringify(index, null, 1));
  }

  // Манифест пишем всегда (servers.missingRuns меняется), подпись — вместе с ним
  const manifestJson = JSON.stringify(manifest, null, 1);
  writeFileSync(join(outDir, 'manifest.json'), manifestJson);
  if (input.signingKeyPem) {
    const sig = sign(null, Buffer.from(manifestJson), createPrivateKey(input.signingKeyPem)).toString('base64');
    writeFileSync(join(outDir, 'manifest.sig'), sig);
    // Манифест и подпись в одном файле: CDN кэширует файлы по отдельности (до 5 минут),
    // и пара manifest.json + manifest.sig может прийти из разных версий — подпись «не сойдётся».
    // Программа читает этот файл; пара оставлена для совместимости и ручной проверки.
    writeFileSync(join(outDir, 'manifest.signed.json'), JSON.stringify({ manifest: manifestJson, signature: sig }));
  } else {
    warnings.push('Ключ подписи не задан (NOVA_SIGNING_KEY) — manifest.sig не создан');
  }
  writeFileSync(join(outDir, 'status.json'), JSON.stringify({ checkedAt: now.toISOString(), dbVersion, warnings }, null, 1));

  prune(outDir, manifest, prevManifest);
  return { changed, manifest, changelog, warnings };
}

/**
 * Удаляет файлы документов, на которые не ссылается ни текущий, ни прошлый манифест
 * (прошлый держим, чтобы клиент, начавший обновление минуту назад, не получил 404),
 * и журналы изменений старше последних 50 версий.
 */
function prune(outDir: string, manifest: Manifest, prev?: Manifest) {
  const keep = new Set([...manifest.documents, ...(prev?.documents ?? [])].map((d) => d.path));
  for (const f of readdirSync(join(outDir, 'docs'))) {
    if (!keep.has(`docs/${f}`)) rmSync(join(outDir, 'docs', f));
  }
  const index = readJson<{ versions: { path: string }[] }>(join(outDir, 'changelog/index.json'));
  if (index) {
    const keepCl = new Set(index.versions.map((v) => v.path));
    for (const f of readdirSync(join(outDir, 'changelog'))) {
      if (f !== 'index.json' && !keepCl.has(`changelog/${f}`)) rmSync(join(outDir, 'changelog', f));
    }
  }
}

function versionOf(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}

export function summarize(cl: Changelog): string {
  const nodes = cl.documents.reduce((a, d) => a + d.nodes.length, 0);
  const parts: string[] = [];
  if (nodes) parts.push(`изменено пунктов: ${nodes}`);
  const added = cl.documents.filter((d) => d.kind === 'added').length;
  const removed = cl.documents.filter((d) => d.kind === 'removed').length;
  if (added) parts.push(`новых документов: ${added}`);
  if (removed) parts.push(`удалено документов: ${removed}`);
  if (cl.servers.added.length) parts.push(`новые серверы: ${cl.servers.added.join(', ')}`);
  if (cl.servers.archived.length) parts.push(`закрыты серверы: ${cl.servers.archived.join(', ')}`);
  return parts.join('; ') || 'обновление базы';
}

/**
 * Основная база + отдельные базы серверов (04.12.2026). Законы серверов из `splitServers`
 * публикуются в servers/<id>/ — со своим манифестом, подписью, журналом и защитой от «похудения».
 * Основная база (правила проекта и остальные серверы) — как раньше, в корне.
 */
export function publishSplit(input: Omit<PublishInput, 'discoveredCount'> & {
  discovered: { serverId?: string }[];
  splitServers: string[];
  log?: (s: string) => void;
}): PublishResult {
  const { splitServers, discovered, log = () => {} } = input;
  const of = (id: string) => (x: { id?: string; serverId?: string }) => x.serverId === id || (x.id ?? '').startsWith(`server/${id}/`);
  const isSplit = (x: { id?: string; serverId?: string }) => splitServers.some((id) => of(id)(x));
  const failedOf = (id: string) => input.failedDocIds.filter((f) => f.startsWith(`server/${id}/`));
  const named = (w: string) => input.servers.find((s) => splitServers.includes(s.id) && w.includes(s.name));
  const parts: PublishResult[] = [];
  const splitWarnings: string[] = [];
  for (const server of input.servers.filter((s) => splitServers.includes(s.id))) {
    const part = publish({
      outDir: join(input.outDir, 'servers', server.id),
      now: input.now,
      servers: [server],
      docs: input.docs.filter(of(server.id)),
      failedDocIds: failedOf(server.id),
      discoveredCount: discovered.filter((m) => m.serverId === server.id).length,
      warnings: input.warnings.filter((w) => named(w) === server),
      signingKeyPem: input.signingKeyPem,
      acceptShrink: input.acceptShrink,
    });
    log(`  ${server.name}: ${part.changed ? `новая версия базы ${part.manifest.dbVersion}` : `изменений нет, ${part.manifest.dbVersion}`}`);
    splitWarnings.push(...part.warnings.map((w) => (w.includes(server.name) ? w : `${server.name}: ${w}`)));
    parts.push(part);
  }
  const base = publish({
    ...input,
    servers: input.servers.filter((s) => !splitServers.includes(s.id)),
    docs: input.docs.filter((d) => !isSplit(d)),
    failedDocIds: input.failedDocIds.filter((f) => !splitServers.some((id) => f.startsWith(`server/${id}/`))),
    discoveredCount: discovered.filter((m) => !splitServers.includes(m.serverId ?? '')).length,
    warnings: [...input.warnings.filter((w) => !named(w)), ...splitWarnings],
  });
  return { ...base, changed: base.changed || parts.some((p) => p.changed), aborted: base.aborted ?? parts.find((p) => p.aborted)?.aborted };
}
