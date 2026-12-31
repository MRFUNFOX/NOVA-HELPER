/*
 * Расписание мероприятий для раздела «Мероприятия»: `tsx src/events-cli.ts --out ../out`.
 * Каждые полчаса (workflow events.yml) читает одну страницу — «Изменения проекта» wiki.nova-rp.com — и накладывает
 * всё, что вышло после `upTo`, на основу app/src/lib/events.json. Памяти между запусками нет: ответ всегда
 * считается заново, поэтому поправить ошибку можно правкой основы (и сдвигом `upTo`).
 *
 * Правило: применяем только то, что прочитано однозначно. Запись похожа на смену расписания, но не понята —
 * расписание не трогаем, а саму запись показываем игрокам дословно (notices).
 */
import { createPrivateKey, sign } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { nuxtData } from './wiki.js';

const PAGE = 'https://wiki.nova-rp.com/changelog';
/** Что команда выключила в «Управлении» (stats-server/events.php) */
const TEAM = 'https://mihail.ee/stats/events.php';
const UA = 'NovaHelperWiki/1.0 (+https://github.com/MRFUNFOX/NOVA-HELPER)';
/** Сколько дней показывать непонятую запись */
const NOTICE_DAYS = 7;

export interface Event { id: string; name: string; about: string; times: string[]; days?: number[]; note?: string; pauses?: Pause[] }
/** МСК, «ГГГГ-ММ-ДДTЧЧ:ММ». team — выключила команда, иначе пауза с вики */
export interface Pause { from: string; to: string; why?: string; team?: true }
/** Время — миллисекунды. on — до этого момента пауза с вики снята */
export interface Team { rev: number; freeze: string | null; over: Record<string, { off?: true; from?: number; to?: number; why?: string; on?: number }>; hidden: string[] }
export interface Release { at: string; lines: string[] }
export interface Notice { at: string; text: string }
export interface Base { upTo: string; events: Event[] }
export interface Schedule extends Base { schema: 1; notices: Notice[] }

/** Как мероприятие называют в вики. Сверяем с названием целиком (без «захват», «ограбление» в разных падежах) */
const NAMES: Record<string, RegExp> = {
  airdrop: /аирдроп\p{L}*/u,
  ceh: /подпольн\p{L}+ цех\p{L}*/u,
  cayo: /(?:захват\p{L}* )?аванпост\p{L}* (?:на )?кайо[ -]перико/u,
  foundry: /(?:захват\p{L}* )?литейн\p{L}+ завод\p{L}*/u,
  parts: /оставленн\p{L}+ компонент\p{L}*/u,
  tickets: /(?:захват\p{L}* )?завод\p{L}* рп[ -]тикетов/u,
  dealers: /вербовк\p{L}+ дилеров/u,
  armory: /(?:ограблени\p{L}+ )?оружейн\p{L}+ завод\p{L}*/u,
  sea: /морско\p{L}+ бо\p{L}+/u,
  lab: /тенев\p{L}+ лаборатори\p{L}+/u,
  cash: /(?:ограблени\p{L}+ )?инкассаци\p{L}+/u,
  trucks: /войн\p{L}* за грузовики/u,
  bank: /ограблени\p{L}+ банка/u,
  carrier: /(?:захват\p{L}* )?авианосц\p{L}+/u,
  business: /захват\p{L}* бизнес\p{L}*/u,
  sub: /субмарин\p{L}+/u,
  resources: /войн\p{L}* за ресурсы/u,
  control: /(?:нападени\p{L}+ в )?контрол\p{L}+ штата/u,
};
const MONTHS = ['январ', 'феврал', 'март', 'апрел', 'ма', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
const DAYS: [RegExp, number][] = [[/^(пн|понедельник)/, 1], [/^(вт|вторник)/, 2], [/^(ср|сред)/, 3], [/^(чт|четверг)/, 4], [/^(пт|пятниц)/, 5], [/^(сб|суббот)/, 6], [/^(вс|воскресень)/, 7]];
const TIME = '([01]?\\d|2[0-3]):([0-5]\\d)';
const LIST = `${TIME}(?:(?:, | и |, и )${TIME})*`;

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/[«»"]/g, '').replace(/[–−]/g, '—').replace(/\s+/g, ' ').trim();
const times = (s: string) => [...s.matchAll(new RegExp(TIME, 'g'))].map((m) => `${m[1]!.padStart(2, '0')}:${m[2]}`);
const uniq = (t: string[]) => [...new Set(t)].sort();
const idOf = (name: string) => Object.keys(NAMES).find((id) => new RegExp(`^${NAMES[id]!.source}$`, 'u').test(name.trim()));
const mentions = (s: string) => Object.keys(NAMES).filter((id) => NAMES[id]!.test(s));

/** «вт, чт, пт, вс» / «вторникам, четвергам и субботам» → номера. Лишние слова — не дни */
function daysOf(s: string): number[] | undefined {
  const out = s.split(/, | и /).map((w) => DAYS.find(([re]) => re.test(w.trim()))?.[1]);
  return out.length && out.every(Boolean) ? (out as number[]).sort() : undefined;
}

/** «Ограбление банка (пн, ср, сб) и захват авианосца (вт, чт)» → мероприятия с днями. Хоть одно не узнали — ничего */
function subjects(s: string): { id: string; days?: number[] }[] | undefined {
  const out: { id: string; days?: number[] }[] = [];
  for (const part of s.split(/ \/ | и /)) {
    const m = /^([^()]+?)(?: \(([^()]+)\))?$/.exec(part.trim());
    const id = m && idOf(m[1]!);
    const days = m?.[2] ? daysOf(m[2]) : undefined;
    if (!id || (m?.[2] && !days)) return undefined;
    out.push({ id, ...(days && { days }) });
  }
  return out;
}

/** «04:00 3 января» → «2027-01-03T04:00». Год — ближайший к дате записи */
function stamp(h: string, mi: string, d: string, mon: string, at: string): string | undefined {
  const m = MONTHS.findIndex((x, i) => (i === 4 ? /^ма[йея]/.test(mon) : mon.startsWith(x)));
  if (m < 0) return undefined;
  const base = Date.parse(at);
  const best = [-1, 0, 1].map((k) => new Date(base).getUTCFullYear() + k)
    .sort((a, b) => Math.abs(Date.UTC(a, m, +d) - base) - Math.abs(Date.UTC(b, m, +d) - base))[0]!;
  return `${best}-${String(m + 1).padStart(2, '0')}-${d.padStart(2, '0')}T${h.padStart(2, '0')}:${mi}`;
}

type Change = { id: string; times?: string[]; days?: number[]; add?: boolean; pause?: [string, string]; gone?: true; until?: string };

/** Одна строка записи: понятые изменения, «не про расписание» (пусто) или null — похоже на расписание, но не поняли */
export function readLine(raw: string, at: string): Change[] | null {
  const s = norm(raw).replace(/[.;]$/, '');
  // Очки, рейтинг и регистрация идут по своим часам — это не начало мероприятия
  if (/рейтингов|^регистраци/.test(s)) return [];

  // «11:00 — Аирдроп», «15:00 — Аирдроп и Война за грузовики»
  let m = new RegExp(`^${TIME} — (.+)$`).exec(s);
  if (m) {
    const who = subjects(m[3]!);
    return who ? who.map((w) => ({ ...w, times: [`${m![1]!.padStart(2, '0')}:${m![2]}`], add: true })) : null;
  }
  // «Морской бой — 18:25 (было 17:40)»
  m = new RegExp(`^(.+?) — (${LIST})(?: \\([^()]*\\))?$`).exec(s);
  if (m) { const who = subjects(m[1]!); if (who) return who.map((w) => ({ ...w, times: uniq(times(m![2]!)) })); }
  // «Изменено расписание аирдропа (МСК): 11:00, 15:40 вместо …. Убран запуск в 19:15»
  m = new RegExp(`^изменен\\p{L}* расписание (.+?)(?: \\(мск\\))?: (${LIST})(?: вместо .+|\\. убран\\p{L}* запуск\\p{L}* в .+)?$`, 'u').exec(s);
  if (m) { const id = idOf(m[1]!); if (id) return [{ id, times: uniq(times(m[2]!)) }]; }
  // «Война за ресурсы проходит 8 раз в день (раньше один) — в 00:00, 02:00 и 17:15»
  m = new RegExp(`^(.+?) проход\\p{L}+ (?:\\d+ раза? в день|ежедневно|каждый день)(?: \\([^()]*\\))?(?: —)? в (${LIST})$`, 'u').exec(s);
  if (m) { const id = idOf(m[1]!); if (id) return [{ id, times: uniq(times(m[2]!)) }]; }
  // «В Контроле штата нападать на территории можно только по вторникам, четвергам и субботам с 17:00 до 21:30»
  m = new RegExp(`^в контроле штата нападать на территории можно(?: только)? (?:по ([^\\d]+?) )?с ${TIME} до ${TIME}(?: \\(?мск\\)?)?$`).exec(s);
  if (m) {
    const days = m[1] ? daysOf(m[1]) : [1, 2, 3, 4, 5, 6, 7];
    if (days) return [{ id: 'control', days, times: [`${m[2]!.padStart(2, '0')}:${m[3]}`], until: `${m[4]!.padStart(2, '0')}:${m[5]}` }];
  }
  // Дальше — по предложениям: пауза и уборка из расписания бывают внутри длинной записи
  const out: Change[] = [];
  let odd = false;
  for (const p of s.split(/\. (?=\p{L})/u)) {
    const who = mentions(p);
    const word = /приостан|на паузе|не провод|не проход|отмен|перенес|расписани|возобнов|времен\p{L}* (?:начала|проведения)/u.test(p);
    m = new RegExp(`^с ${TIME} (\\d{1,2}) (\\p{L}+) до ${TIME} (\\d{1,2}) (\\p{L}+)(?: \\(?мск\\)?)?,? (?:временно )?(?:приостановлен\\p{L}*|отменен\\p{L}*|не провод\\p{L}+|не проход\\p{L}+) (.+)$`, 'u').exec(p);
    if (m && !/кроме|за исключением/.test(p)) {
      const from = stamp(m[1]!, m[2]!, m[3]!, m[4]!, at), to = stamp(m[5]!, m[6]!, m[7]!, m[8]!, at);
      const all = /^все мероприятия/.test(m[9]!);
      if (from && to && from < to && (who.length || all)) { out.push(...(all ? Object.keys(NAMES) : who).map((id) => ({ id, pause: [from, to] as [string, string] }))); continue; }
    }
    m = /^(.+?) (?:убра\p{L}+|исключ\p{L}+) из расписания/u.exec(p);
    const gone = m && idOf(m[1]!);
    if (gone) { out.push({ id: gone, gone: true }); continue; }
    // Знакомое мероприятие и речь о времени, но фраза новая
    if (who.length && (word || new RegExp(TIME).test(p))) odd = true;
    if (/(?:^| )(?:все|остальные) мероприятия/.test(p) && /приостан|отмен|не провод/.test(p)) odd = true;
  }
  return odd ? null : out;
}

const NOBODY: Team = { rev: 0, freeze: null, over: {}, hidden: [] };
const toMsk = (t: number) => new Date(t + 3 * 3600e3).toISOString().slice(0, 16);
/** Пауза без срока */
export const FOREVER = '2099-01-01T00:00';

export function build(base: Base, releases: Release[], now: Date, team: Team = NOBODY): Schedule {
  const events = new Map(base.events.map((e) => [e.id, structuredClone(e)]));
  const notices: Notice[] = [];
  let upTo = base.upTo;
  for (const r of releases.filter((r) => Date.parse(r.at) > Date.parse(base.upTo) && (!team.freeze || Date.parse(r.at) <= Date.parse(team.freeze))).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    upTo = r.at;
    // Список «время — мероприятие» идёт строка за строкой: первая заменяет старое время, следующие добавляют
    const fresh = new Set<string>();
    for (const line of r.lines) {
      const got = readLine(line, r.at);
      const known = got?.every((c) => events.has(c.id));
      if (!got || !known) { notices.push({ at: r.at, text: line }); continue; }
      for (const c of got) {
        const e = events.get(c.id)!;
        if (c.gone) { events.delete(c.id); continue; }
        if (c.pause) { e.pauses = [{ from: c.pause[0], to: c.pause[1] }]; continue; }
        e.times = c.add && fresh.has(c.id) ? uniq([...e.times, ...c.times!]) : c.times!;
        fresh.add(c.id);
        if (c.days) { if (c.days.length < 7) e.days = c.days; else delete e.days; }
        if (c.until) e.about = e.about.replace(/до \d\d:\d\d/, `до ${c.until}`);
      }
    }
  }
  const nowMsk = toMsk(now.getTime());
  for (const e of events.values()) {
    const o = team.over[e.id];
    let p = (e.pauses ?? []).filter((x) => x.to > nowMsk && !(o?.on && x.to <= toMsk(o.on)));
    if (o?.off && (!o.to || o.to > now.getTime())) p = [...p, { from: o.from ? toMsk(o.from) : '2026-01-01T00:00', to: o.to ? toMsk(o.to) : FOREVER, ...(o.why && { why: o.why }), team: true }];
    if (p.length) e.pauses = p; else delete e.pauses;
  }
  const out = [...events.values()];
  // Предохранитель: сломанный разбор не должен оставить игроков без расписания
  if (out.length < base.events.length - 3) throw new Error(`Из расписания пропало слишком много: ${base.events.length} → ${out.length}`);
  for (const e of out) if (!e.times.length || e.times.length > 24 || !e.times.every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))) throw new Error(`Время «${e.name}» прочитано неверно: ${e.times}`);
  return { schema: 1, upTo, events: out, notices: notices.filter((n) => now.getTime() - Date.parse(n.at) < NOTICE_DAYS * 864e5).map((n) => ({ ...n, text: n.text.length > 400 ? `${n.text.slice(0, 397)}…` : n.text })).filter((n) => !team.hidden.includes(n.text)).reverse().slice(0, 3) };
}

/** Записи со страницы «Изменения проекта» */
export function releasesOf(html: string): Release[] {
  const data = (nuxtData(html)?.data ?? {}) as Record<string, { data?: { published_at?: string; entries?: { content?: string }[] }[] }>;
  const feed = Object.entries(data).find(([k]) => k.startsWith('wiki-changelog-feed'))?.[1]?.data;
  if (!Array.isArray(feed) || !feed.length) throw new Error('На странице изменений нет записей — сайт изменился');
  return feed.filter((r) => r.published_at && !Number.isNaN(Date.parse(r.published_at))).map((r) => ({
    at: r.published_at!,
    lines: (r.entries ?? []).flatMap((e) => String(e.content ?? '').split(/\n|<br ?\/?>|<\/li>|<\/p>/))
      .map((l) => l.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/^\s*[-•*]\s+/, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean),
  }));
}

/** Выключения команды. Сервер не ответил — ошибка: пусть у игроков останется прошлый файл, а не вернутся выключенные мероприятия */
async function teamState(): Promise<Team> {
  let last = '';
  for (let k = 0; k < 3; k++) {
    if (k) await new Promise((ok) => setTimeout(ok, 5000));
    try {
      const r = await fetch(TEAM, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(15e3) });
      const t = (await r.json()) as Team;
      if (r.ok && Number.isInteger(t.rev) && t.over && typeof t.over === 'object' && Array.isArray(t.hidden)) return t;
      last = `HTTP ${r.status}`;
    } catch (e) { last = String((e as Error).message); }
  }
  throw new Error(`Не удалось узнать, что выключено в «Управлении»: ${last}`);
}

async function main() {
  const args = process.argv.slice(2);
  const out = args[args.indexOf('--out') + 1]!;
  const key = process.env.NOVA_SIGNING_KEY;
  if (!key) throw new Error('Ключ подписи не задан (NOVA_SIGNING_KEY)');
  const base = JSON.parse(readFileSync(new URL('../../app/src/lib/events.json', import.meta.url), 'utf8')) as Base;
  const r = await fetch(PAGE, { headers: { 'user-agent': UA, accept: 'text/html' }, signal: AbortSignal.timeout(60e3) });
  if (!r.ok) throw new Error(`${PAGE}: HTTP ${r.status}`);
  const s = build(base, releasesOf(await r.text()), new Date(), await teamState());
  const manifest = JSON.stringify(s);
  const signature = sign(null, Buffer.from(manifest), createPrivateKey(key)).toString('base64');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'events.signed.json'), JSON.stringify({ manifest, signature }));
  console.log(`Расписание на ${s.upTo}: ${s.events.length} мероприятий, непонятых записей ${s.notices.length}`);
  for (const n of s.notices) console.log(`::warning::Не понял запись о расписании: ${n.text}`);
}

if (process.argv[1]?.endsWith('events-cli.ts')) main().catch((e) => { console.error(String(e?.message ?? e)); process.exit(1); });
