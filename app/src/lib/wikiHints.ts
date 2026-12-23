// Подсказки из вики NOVA к вопросу по правилам (решение владельца 23.12.2026): помощник видит, как работает механика игры
// (мешок, заложники, капт, больница), чтобы правильно понять ситуацию. Вики — не правило: наказаний и разрешений из неё не берём.
import type { Article, Block, Run } from './wiki.svelte';
import { terms } from './search';

export interface WikiChunk { title: string; route: string; text: string }
interface Indexed extends WikiChunk { head: Set<string>; body: Set<string> }

const runs = (r: Run[]) => r.map((x) => x.t).join('');
const MAX = 700;
/** Разделы вики, где нет механик, важных для правил */
const SKIP = /казино|донат|кейс|рулетк|промокод|реферал|достижен|ежедневн|prime|лотере|покер|блэкджек|скачки|слоты|колесо удачи|кости|автомат с игрушками|биржа|инвестиц|парикмахер|тату|мебель|питомц/i;

function blockText(b: Block): string {
  switch (b.k) {
    case 'p': case 'note': return runs(b.runs);
    case 'list': return b.items.map((x, i) => `${b.ordered ? `${i + 1}.` : '•'} ${runs(x)}`).join('\n');
    case 'step': return `Шаг ${b.n}. ${b.title}. ${runs(b.runs)}`;
    case 'table': return [b.head.join(' | '), ...b.rows.map((r) => r.join(' | '))].join('\n');
    case 'faq': return b.items.map((x) => `Вопрос: ${x.q}\nОтвет: ${runs(x.a)}`).join('\n');
    case 'facts': return b.items.map((x) => `${x.k}: ${x.v}`).join('; ');
    case 'route': return b.items.join(' → ');
    default: return '';
  }
}

/** Статья — кусочками по заголовкам; длинный раздел — ещё на части */
export function articleChunks(a: Article): WikiChunk[] {
  const out: WikiChunk[] = [];
  const intro = [a.lead, ...a.facts.map((f) => `${f.k}: ${f.v}`)].filter(Boolean).join('\n');
  let head = '';
  let buf: string[] = intro ? [intro] : [];
  const flush = () => {
    let text = buf.join('\n').trim();
    buf = [];
    while (text) {
      let cut = text.length <= MAX ? text.length : text.lastIndexOf('\n', MAX);
      if (cut < MAX / 2) cut = Math.min(text.length, MAX);
      out.push({ title: head ? `${a.title} › ${head}` : a.title, route: a.id, text: text.slice(0, cut).trim() });
      text = text.slice(cut).trim();
    }
  };
  for (const b of a.blocks) {
    if (b.k === 'h2' || b.k === 'h3') { flush(); head = b.text; continue; }
    const t = blockText(b).trim();
    if (t) buf.push(t);
  }
  flush();
  return out;
}

let cache: { n: number; list: Indexed[]; df: Map<string, number> } | null = null;

function build(articles: Article[]) {
  const df = new Map<string, number>();
  const list = articles.filter((a) => !SKIP.test(a.title)).flatMap(articleChunks).map((c) => {
    const head = new Set(terms(c.title));
    const body = new Set(terms(c.text));
    for (const t of new Set([...head, ...body])) df.set(t, (df.get(t) ?? 0) + 1);
    return { ...c, head, body };
  });
  return { n: articles.length, list, df };
}

/** До `k` кусочков вики, явно подходящих к вопросу. Слабое совпадение — ничего: лишний текст сбивает помощника */
export function wikiHints(q: string, articles: Article[], k = 2): WikiChunk[] {
  if (!articles.length) return [];
  if (cache?.n !== articles.length) cache = build(articles);
  const { list, df } = cache;
  const words = [...new Set(terms(q))].filter((w) => w.length > 2 && df.has(w));
  if (words.length < 2) return [];
  const idf = (w: string) => Math.log(1 + list.length / (1 + df.get(w)!));
  const total = words.reduce((s, w) => s + idf(w), 0);
  const scored = list.map((c) => {
    let s = 0, headHit = 0;
    for (const w of words) {
      if (c.head.has(w)) { s += idf(w) * 2; headHit++; } else if (c.body.has(w)) s += idf(w);
    }
    return { c, s: s / total, headHit };
  }).filter((x) => x.s >= 0.55 && x.headHit > 0).sort((a, b) => b.s - a.s);
  const out: WikiChunk[] = [];
  const best = scored[0]?.s ?? 0;
  for (const { c, s: sc } of scored) {
    if (out.length >= k || sc < best * 0.75) break;
    if (out.some((x) => x.route === c.route)) continue;
    out.push({ title: c.title, route: c.route, text: c.text });
  }
  return out;
}
