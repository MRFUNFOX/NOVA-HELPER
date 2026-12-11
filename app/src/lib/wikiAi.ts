// ИИ-помощник отвечает по вики NOVA (решение владельца 11.12.2026: «научить ИИ отвечать на любую информацию из вики»,
// отдельная кнопка «Вики» рядом с «Правилами» и «Законами»). Здесь — поиск кусочков вики под вопрос:
// статьи режутся по заголовкам, справочник (предметы, транспорт, каталоги) — по одной записи.
import type { Article, Block, Run } from './wiki.svelte';
import { img, kg, money, priceText, rar, type CItem, type CVehicle, type Row, type WikiCatalog } from './catalog.svelte';
import { terms } from './search';
import { slangWords } from './wikiSlang';

/** Кусочек вики для ответа: заголовок, текст и куда открыть в программе */
/** img — картинка к ответу: фото из этого раздела статьи, обложка статьи или картинка предмета/машины */
export interface WikiChunk { title: string; where: string; route: string; text: string; img?: string }
interface Indexed extends WikiChunk { head: Set<string>; body: Set<string>; name: string }

const runs = (r: Run[]) => r.map((x) => x.t).join('');
const MAX = 900;

function blockText(b: Block): string {
  switch (b.k) {
    case 'p': case 'note': return runs(b.runs);
    case 'list': return b.items.map((x, i) => `${b.ordered ? `${i + 1}.` : '•'} ${runs(x)}`).join('\n');
    case 'step': return `Шаг ${b.n}. ${b.title}. ${runs(b.runs)}`;
    case 'table': return [b.head.join(' | '), ...b.rows.map((r) => r.join(' | '))].join('\n');
    case 'faq': return b.items.map((x) => `Вопрос: ${x.q}\nОтвет: ${runs(x.a)}`).join('\n');
    case 'facts': return b.items.map((x) => `${x.k}: ${x.v}`).join('; ');
    case 'route': return b.items.join(' → ');
    case 'img': return b.caption ?? '';
    default: return '';
  }
}

/** Статья — кусочками по заголовкам; длинный раздел — ещё на части */
export function articleChunks(a: Article): WikiChunk[] {
  const out: WikiChunk[] = [];
  const intro = [a.lead, ...a.facts.map((f) => `${f.k}: ${f.v}`)].filter(Boolean).join('\n');
  let head = '';
  let buf: string[] = intro ? [intro] : [];
  // Первая картинка раздела; у вступления — обложка статьи
  let pic: string | undefined = a.cover;
  const flush = () => {
    let text = buf.join('\n').trim();
    buf = [];
    while (text) {
      let cut = text.length <= MAX ? text.length : text.lastIndexOf('\n', MAX);
      if (cut < MAX / 2) cut = Math.min(text.length, MAX);
      out.push({ title: head ? `${a.title} › ${head}` : a.title, where: a.sectionName || 'Вики', route: a.id, text: text.slice(0, cut).trim(), ...(pic ? { img: pic } : {}) });
      text = text.slice(cut).trim();
    }
  };
  for (const b of a.blocks) {
    if (b.k === 'h2' || b.k === 'h3') { flush(); head = b.text; pic = undefined; continue; }
    if (b.k === 'img' && !pic && b.src.startsWith('https://')) pic = b.src;
    const t = blockText(b).trim();
    if (t) buf.push(t);
  }
  flush();
  return out;
}

function itemChunk(i: CItem): WikiChunk {
  const parts = [`Предмет «${i.n}»`, `Категория: ${i.c}`, `Редкость: ${i.r}`, `Вес: ${kg(i.w)}`];
  if (i.g) parts.push(`Пол: ${i.g === 'м' ? 'мужской' : 'женский'}`);
  if (i.v?.length) parts.push(`Расцветок: ${i.v.length}`);
  if (i.d) parts.push(i.d);
  if (i.mk?.length) parts.push(`Создаётся из: ${i.mk.map((x) => x.n).join(', ')}`);
  if (i.us?.length) parts.push(`Нужен для: ${i.us.map((x) => x.n).join(', ')}`);
  return { title: i.n, where: 'Предметы', route: `items/${i.i}`, text: parts.join('. '), ...(i.img ? { img: img(i.img) } : {}) };
}

function vehicleChunk(v: CVehicle): WikiChunk {
  const parts = [`Транспорт «${v.n}» (модель ${v.m})`];
  if (v.t) parts.push(`Тип: ${v.t}`);
  if (v.cl) parts.push(`Класс: ${v.cl}`);
  parts.push(v.p ? `${v.show ? 'Цена в автосалоне' : 'Цена'}: ${money(v.p)}` : 'Не продаётся');
  if (v.rent) parts.push(`Аренда: ${money(v.rent)}`);
  if (v.tank) parts.push(`Бак: ${v.tank} л`);
  if (v.cons) parts.push(`Расход: ${v.cons}`);
  if (v.trunk) parts.push(`Багажник: ${v.trunk} слотов`);
  if (v.kg) parts.push(`Грузоподъёмность: ${v.kg} кг`);
  if (v.cnt) parts.push(`Количество на сервере: ${v.cnt}`);
  if (v.el) parts.push('Электромобиль');
  if (v.td) parts.push('Только тест-драйв');
  parts.push(v.src === 'GTA' ? 'Машина из GTA' : 'Добавлена проектом');
  return { title: v.n, where: 'Транспорт', route: `vehicles/${v.i}`, text: parts.join('. '), ...(v.img ? { img: img(v.img) } : {}) };
}

/** Строка каталога: название, описание и все понятные поля (у каждого каталога свои) */
function rowChunk(kind: string, name: string, cats: Record<string, string>, r: Row): WikiChunk {
  const parts = [`${name}: «${r.name}»`];
  if (cats[r.category]) parts.push(`Раздел: ${cats[r.category]}`);
  if (r.description) parts.push(String(r.description));
  const rr = rar(r.rarity);
  if (rr) parts.push(`Редкость: ${rr}`);
  const add = (k: string, v: unknown) => { if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) parts.push(`${k}: ${Array.isArray(v) ? v.join('; ') : v}`); };
  add('Цена', priceText(r.price) || undefined);
  add('Где сделать', r.price?.where);
  add('Броня', r.armor);
  add('Вес', typeof r.weight === 'number' ? kg(r.weight) : undefined);
  add('Слотов', r.slots);
  add('Вместимость, кг', r.capacity_kg);
  add('Уровень', r.level);
  add('Максимальный уровень', r.max_level);
  add('Деталь', r.part);
  add('Машина', r.vehicle?.name ?? (r.vehicle_classes ?? []).join(', '));
  add('Станция', r.station);
  add('Коллекция', r.collection);
  add('Цель', r.goal);
  add('Метки', r.tags);
  add('Как прокачать', r.how_to);
  if (Array.isArray(r.levels)) add('Уровни', r.levels.map((l: Row) => (typeof l === 'string' ? l : [l.level ? `${l.level} ур.` : '', l.description ?? l.text ?? l.name ?? ''].filter(Boolean).join(' — '))));
  if (Array.isArray(r.rewards)) add('Награда', r.rewards.map((w: Row) => w.name));
  if (Array.isArray(r.stats)) for (const x of r.stats as Row[]) add(String(x.label ?? x.key ?? ''), x.value);
  if (r.item?.name) add('Выдаётся в предмете', r.item.name);
  if (r.unavailable) parts.push('Сейчас недоступно');
  if (Array.isArray(r.ingredients)) add('Ингредиенты', r.ingredients.map((w: Row) => `${w.name}${w.count ? ` ×${w.count}` : ''}`));
  return { title: String(r.name), where: name, route: `catalog/${kind}/${r.id}`, text: parts.join('. ').slice(0, MAX), ...(typeof r.image === 'string' && r.image ? { img: img(r.image) } : {}) };
}

let cache: { key: string; list: Indexed[]; df: Map<string, number>; vocab: string[] } | null = null;

function build(articles: Article[], cat: WikiCatalog | null): { list: Indexed[]; df: Map<string, number>; vocab: string[] } {
  const raw: WikiChunk[] = articles.flatMap(articleChunks);
  if (cat) {
    // Одежда повторяется по полу и стилям с одинаковым названием — одна запись на название и раздел
    const seen = new Set<string>();
    for (const i of cat.items) { const k = `${i.n}|${i.c}`; if (!seen.has(k)) { seen.add(k); raw.push(itemChunk(i)); } }
    raw.push(...cat.vehicles.map(vehicleChunk));
    for (const [kind, c] of Object.entries(cat.catalogs)) for (const r of c.rows) raw.push(rowChunk(kind, c.name, c.cats, r));
    for (const rel of cat.changelog.slice(0, 5)) raw.push({ title: `Изменения проекта ${rel.at.slice(0, 10)}`, where: 'Изменения проекта', route: 'changelog', text: rel.entries.map((e) => `${e.t === 'added' ? 'Добавлено' : e.t === 'fixed' ? 'Исправлено' : 'Изменено'}: ${e.s}`).join('\n').slice(0, MAX) });
  }
  const df = new Map<string, number>();
  const list = raw.map((c) => {
    // Раздел тоже считаем заголовком: «вступить в семью» → раздел «Семьи», «навык …» → «Навыки»
    const head = new Set(terms(`${c.title} ${c.where}`));
    const body = new Set(terms(c.text));
    for (const t of new Set([...head, ...body])) df.set(t, (df.get(t) ?? 0) + 1);
    // Имя — без подраздела: «Лесоруб › Оплата» тоже считается «Лесорубом»
    return { ...c, head, body, name: c.title.split(' › ')[0]!.toLowerCase().replace(/ё/g, 'е') };
  });
  // Слова из заголовков — для неточных слов в вопросе («лесорубка» → «лесоруб»)
  const vocab = [...new Set(list.flatMap((c) => [...c.head]))].filter((t) => t.length >= 4);
  return { list, df, vocab };
}

/** Похожие слова из заголовков вики: общее начало не короче 5 букв и разница в конце не больше 3 букв */
function near(w: string, vocab: string[]): string[] {
  const out: string[] = [];
  for (const t of vocab) {
    let i = 0;
    while (i < w.length && i < t.length && w[i] === t[i]) i++;
    if (i >= 5 && w.length - i <= 3 && t.length - i <= 3) out.push(t);
    if (out.length >= 3) break;
  }
  return out;
}

/** Как игроки говорят → как написано в вики (основной список — wikiSlang.ts) */
const SYN: [RegExp, string][] = [
  [/скрафт|крафтит|сделать|изготов/i, 'крафт рецепт ингредиенты'],
  [/тачк|машин|авто(?!бус)/i, 'транспорт'],
  [/бабк|бабл|зарпл|платят|получа/i, 'зарплата деньги оплата'],
  [/устроит|работать/i, 'устроиться работа'],
  [/шмот|одежд|прикид/i, 'одежда'],
  [/хп|здоровь|вылечит/i, 'здоровье аптечка'],
  [/прокач|качать/i, 'навык уровень'],
  [/где|добрат|доехат|доеду|найти|метк|маршрут|дорог/i, 'gps навигатор'],
];

/** Лучшие кусочки вики под вопрос, не больше `budget` знаков */
export function wikiChunks(q: string, articles: Article[], cat: WikiCatalog | null, budget = 7000, k = 12): WikiChunk[] {
  const key = `${articles.length}|${cat?.items.length ?? 0}|${cat?.vehicles.length ?? 0}`;
  if (cache?.key !== key) cache = { key, ...build(articles, cat) };
  const { list, df, vocab } = cache;
  const more = [...SYN.filter(([re]) => re.test(q)).map(([, w]) => w), slangWords(q)].join(' ');
  const base = [...new Set(terms(`${q} ${more}`))].filter((w) => w.length > 1 || /\d/.test(w));
  // Слова, которых в вики нет как есть, — ищем похожие по началу: «лесорубка», «лесорубом» → «лесоруб»
  const fuzzy = base.filter((w) => w.length >= 5 && !df.has(w)).flatMap((w) => near(w, vocab));
  const words = [...new Set([...base, ...fuzzy])];
  if (!words.length) return [];
  const n = list.length;
  const idf = (w: string) => Math.log(1 + n / (1 + (df.get(w) ?? 0)));
  const ql = q.toLowerCase().replace(/ё/g, 'е');
  const scored: { c: Indexed; s: number }[] = [];
  for (const c of list) {
    let s = 0;
    let hit = 0;
    for (const w of words) {
      const h = c.head.has(w), b = c.body.has(w);
      if (h || b) { hit++; s += idf(w) * (h ? 3 : 1); }
    }
    if (!hit) continue;
    // Название целиком в вопросе («сколько стоит Issi», «где взять аптечку») — почти наверняка оно
    if (c.name.length > 2 && ql.includes(c.name)) s += 12;
    s *= 0.5 + hit / words.length;
    scored.push({ c, s });
  }
  scored.sort((a, b) => b.s - a.s);
  const out: WikiChunk[] = [];
  const seen = new Set<string>();
  let size = 0;
  for (const { c } of scored) {
    if (out.length >= k) break;
    // Одинаковые записи (рюкзак одного уровня в разных цветах) — один раз
    // и одинаковый текст в разных статьях (у всех банд «Как вступить» одними словами) — тоже один раз
    const key = c.where === 'Рюкзаки' || c.where === 'Тату' ? c.title + c.text : c.text.slice(0, 70);
    if (seen.has(key)) continue;
    seen.add(key);
    // Не больше трёх кусочков из одной статьи — чтобы влезли и другие
    const art = c.route;
    const perArt = out.filter((x) => x.route === art).length;
    if (perArt >= 3) continue;
    if (size + c.text.length > budget && out.length) continue;
    out.push({ title: c.title, where: c.where, route: c.route, text: c.text, ...(c.img ? { img: c.img } : {}) });
    size += c.text.length;
  }
  return out;
}

/** Путь к метке в телефоне: «K → GPS → Работы → Лесоруб» → ['K', 'GPS', 'Работы', 'Лесоруб'] */
export function gpsPath(...texts: string[]): string[] | null {
  for (const t of texts) {
    const m = t.match(/(?:^|[^A-Za-zА-Яа-я])[KК]\s*(?:→|->|>)\s*(?:GPS|Навигатор|«Навигатор»)((?:\s*(?:→|->|>)\s*[^→>\n.;,\[\]]{2,40}){1,3})/i);
    if (!m) continue;
    const rest = m[1]!.split(/→|->|>/).map((x) => x.replace(/[«»"*]/g, '').trim()).filter(Boolean);
    if (rest.length) return ['K', 'GPS', ...rest];
  }
  return null;
}
