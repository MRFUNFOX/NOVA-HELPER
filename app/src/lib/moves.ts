/**
 * «Что изменилось»: пункты, которые не изменились, а сдвинулись (решение владельца 30.11.2026).
 * Сборщик сравнивает пункты по номеру. Убрали на форуме пункт 2.2 — все ниже поднялись на один номер,
 * и сборщик видит «2.2 изменён, 2.3 изменён, …, 2.6 удалён», хотя текст у них прежний.
 * Здесь пункты сопоставляются по тексту: прежний текст 2.3 = нынешний 2.2 → «2.3 стал 2.2».
 */
import type { NodeChange } from '@shared/format';
import { wordDiff } from './diff';

/** Пункт сдвинулся: был `from`, стал `to`. `before`/`after` — тексты без номера; `same` — текст не менялся */
export interface Moved { from: string; to: string; nodeId: string; before: string; after: string; same: boolean }
export interface Relinked {
  /** Настоящие правки — как у сборщика, но без сдвигов */
  changes: NodeChange[];
  /** Сдвинутые пункты, по порядку нынешних номеров */
  moved: Moved[];
}

/** Убрать номер пункта из начала текста — он и так на плашке */
export function stripNum(t: string | undefined | null, num?: string | null) {
  return num ? (t ?? '').replace(new RegExp(`^${num.replace(/\./g, '\\.')}\\.?\\s*`), '') : (t ?? '');
}

const norm = (t: string) => t.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
/** Похожесть двух текстов по словам: 1 — одинаковые, 0 — ничего общего */
export function similarity(a: string, b: string) {
  const words = (s: string) => s.match(/\S+/g)?.length ?? 0;
  const all = words(a) + words(b);
  if (!all) return 1;
  const same = wordDiff(norm(a), norm(b)).filter((p) => p.op === 'same').reduce((n, p) => n + words(p.s), 0);
  return (2 * same) / all;
}

/** С какой похожести считаем, что это тот же пункт (поправили слово-другое — всё ещё он) */
const SAME_POINT = 0.85;

const byNumber = (a: string, b: string) => {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? -1) - (pb[i] ?? -1);
    if (d) return d;
  }
  return 0;
};

/** Слова текста и сколько раз каждое встречается — для быстрой отсечки явно разных пунктов */
function bag(text: string) {
  const words = norm(text).match(/\S+/g) ?? [];
  const count = new Map<string, number>();
  for (const w of words) count.set(w, (count.get(w) ?? 0) + 1);
  return { n: words.length, count, key: words.join(' ') };
}
type Bag = ReturnType<typeof bag>;

/** Похожесть не может быть выше, чем доля общих слов без учёта порядка. Если даже так не дотягивает до
 *  SAME_POINT — медленное пословное сравнение не нужно (01.12.2026: без этой отсечки большие кодексы
 *  сравнивались каждый пункт с каждым, и «Что изменилось» зависало на десятки секунд). */
function couldBeSame(a: Bag, b: Bag) {
  const all = a.n + b.n;
  if (!all) return true;
  if ((2 * Math.min(a.n, b.n)) / all < SAME_POINT) return false;
  const [small, big] = a.count.size <= b.count.size ? [a, b] : [b, a];
  let common = 0;
  for (const [w, k] of small.count) common += Math.min(k, big.count.get(w) ?? 0);
  return (2 * common) / all >= SAME_POINT;
}

// Один и тот же список правок разбирается и для счётчика в меню, и для экрана — считаем один раз
const cache = new WeakMap<NodeChange[], Relinked>();

export function relink(nodes: NodeChange[]): Relinked {
  const hit = cache.get(nodes);
  if (hit) return hit;
  const r = relinkNow(nodes);
  cache.set(nodes, r);
  return r;
}

function relinkNow(nodes: NodeChange[]): Relinked {
  type Side = { i: number; num: string; text: string; bag: Bag };
  const olds: Side[] = [], news: Side[] = [];
  nodes.forEach((n, i) => {
    if (!n.number) return;
    if (n.before !== undefined && n.kind !== 'added') { const text = stripNum(n.before, n.number); olds.push({ i, num: n.number, text, bag: bag(text) }); }
    if (n.after !== undefined && n.kind !== 'removed') { const text = stripNum(n.after, n.number); news.push({ i, num: n.number, text, bag: bag(text) }); }
  });
  // Пары «прежний текст под одним номером ≈ нынешний под другим», самые похожие — первыми
  const pairs: { o: Side; n: Side; s: number }[] = [];
  for (const o of olds) for (const n of news) {
    if (o.num === n.num || !couldBeSame(o.bag, n.bag)) continue;
    const s = o.bag.key === n.bag.key ? 1 : similarity(o.text, n.text);
    if (s >= SAME_POINT) pairs.push({ o, n, s });
  }
  pairs.sort((a, b) => b.s - a.s);
  const usedOld = new Set<number>(), usedNew = new Set<number>();
  const moved: Moved[] = [];
  for (const p of pairs) {
    if (usedOld.has(p.o.i) || usedNew.has(p.n.i)) continue;
    usedOld.add(p.o.i); usedNew.add(p.n.i);
    moved.push({ from: p.o.num, to: p.n.num, nodeId: nodes[p.n.i]!.nodeId, before: p.o.text, after: p.n.text, same: norm(p.o.text) === norm(p.n.text) });
  }
  if (!moved.length) return { changes: nodes, moved };
  // Что осталось от каждой записи сборщика после того, как сдвиги разобраны
  const changes: NodeChange[] = [];
  nodes.forEach((n, i) => {
    const oldGone = usedOld.has(i), newGone = usedNew.has(i);
    if (n.kind === 'modified') {
      if (oldGone && newGone) return; // ушёл на другой номер, а на его место пришёл другой пункт
      if (newGone) changes.push({ kind: 'removed', nodeId: n.nodeId, number: n.number, before: n.before }); // его текст исчез
      else if (oldGone) changes.push({ kind: 'added', nodeId: n.nodeId, number: n.number, after: n.after }); // тут новый текст
      else changes.push(n);
    } else if (n.kind === 'added' ? !newGone : !oldGone) changes.push(n);
  });
  moved.sort((a, b) => byNumber(a.to, b.to));
  return { changes, moved };
}

/** Сколько настоящих правок в документе: сдвиг без правки текста — не правка */
export function changeCount(nodes: NodeChange[]) {
  const r = relink(nodes);
  return r.changes.length + r.moved.filter((m) => !m.same).length;
}
