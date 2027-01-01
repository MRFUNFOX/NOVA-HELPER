// Вики NOVA в программе (решение владельца 10.12.2026: «брать всё, даже картинки, сверять раз в сутки»).
// Статьи собирает GitHub раз в сутки, программа скачивает их (подпись + SHA-256) и сверяет раз в сутки.
import { backend } from './backend';
import { catalog } from './catalog.svelte';

// Картинка раздела, которого нет на главной вики (Криминал, Семьи, Донат…): у сайта она лежит по тому же адресу, что и у остальных
const catArt = (id: string) => (/^[a-z0-9-]+$/.test(id) ? `https://wiki.nova-rp.com/img/wiki/categories/${id}.webp` : undefined);

export interface Run { t: string; b?: 1; i?: 1; href?: string }
export type Block =
  | { k: 'h2' | 'h3'; text: string }
  | { k: 'p'; runs: Run[] }
  | { k: 'list'; ordered?: 1; items: Run[][]; pics?: { src: string; alt: string; w?: number }[][] }
  | { k: 'step'; n: string; title: string; runs: Run[] }
  | { k: 'img'; src: string; alt: string; caption?: string }
  | { k: 'table'; head: string[]; rows: string[][] }
  | { k: 'faq'; items: { q: string; a: Run[] }[] }
  | { k: 'facts'; items: { k: string; v: string }[] }
  | { k: 'note'; tone: string; runs: Run[] }
  | { k: 'route'; items: string[] };

export interface Article {
  id: string; title: string; url: string; section: string; sectionName: string;
  lead: string; excerpt: string; cover?: string; updated: string;
  labels: string[]; facts: { k: string; v: string }[]; chips: string[]; blocks: Block[];
}
export interface WikiHome {
  popular: { id: string; title: string }[];
  resources: { url: string; title: string; text: string; chip: string; art?: string }[];
  catalogs: { url: string; title: string; text: string; icon?: string; bg?: string }[];
  sections: { id: string; name: string; text: string; art?: string }[];
}
export interface WikiDb { version: string; generatedAt: string; home?: WikiHome; articles: Article[] }
export interface Section { id: string; name: string; text: string; art?: string; articles: Article[] }

const CHECKED = 'nova.wikiChecked';
/** Порядок разделов как в меню сайта; новые разделы — в конце */
const ORDER = ['bystryi-start', 'osnovy-igry', 'personaz', 'obshhenie', 'jobs', 'ekonomika', 'nedvizimost', 'transport', 'meropriiatiia', 'kazino', 'frakcii', 'gosudarstvennye-organizacii', 'kriminalnye-organizacii', 'kriminal', 'semi', 'donat'];
const DAY = 24 * 3600e3;

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');
const runsText = (r: Run[]) => r.map((x) => x.t).join('');

/** Текст статьи для поиска */
export function plain(a: Article): string {
  const out = [a.lead, a.excerpt, ...a.chips, ...a.facts.map((f) => `${f.k} ${f.v}`)];
  for (const b of a.blocks) {
    if (b.k === 'h2' || b.k === 'h3') out.push(b.text);
    else if (b.k === 'p' || b.k === 'note') out.push(runsText(b.runs));
    else if (b.k === 'list') out.push(...b.items.map(runsText));
    else if (b.k === 'step') out.push(b.title, runsText(b.runs));
    else if (b.k === 'table') out.push(...b.head, ...b.rows.flat());
    else if (b.k === 'faq') out.push(...b.items.map((x) => `${x.q} ${runsText(x.a)}`));
    else if (b.k === 'facts') out.push(...b.items.map((x) => `${x.k} ${x.v}`));
    else if (b.k === 'route') out.push(...b.items);
    else if (b.k === 'img' && b.caption) out.push(b.caption);
  }
  return out.join('\n');
}

export interface Hit { a: Article; snippet: string }

/** Поиск: все слова запроса должны найтись; выше — совпадения в названии */
export function searchWiki(articles: Article[], query: string, texts: Map<string, string>): Hit[] {
  const words = norm(query).split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return [];
  const scored: { a: Article; score: number; snippet: string }[] = [];
  for (const a of articles) {
    const title = norm(a.title);
    const raw = texts.get(a.id) ?? '';
    const body = norm(raw);
    if (!words.every((w) => title.includes(w) || body.includes(w))) continue;
    const score = words.reduce((s, w) => s + (title.includes(w) ? 10 : 0) + (title.startsWith(w) ? 5 : 0), 0);
    const at = body.indexOf(words[0]!);
    let from = Math.max(0, at - 40);
    if (from) { const sp = raw.indexOf(' ', from); if (sp > 0 && sp < at) from = sp + 1; }
    const snippet = at < 0 ? a.excerpt || a.lead : (from ? '…' : '') + raw.slice(from, from + 140).replace(/\s+/g, ' ').trim() + '…';
    scored.push({ a, score, snippet });
  }
  return scored.sort((x, y) => y.score - x.score).slice(0, 40).map(({ a, snippet }) => ({ a, snippet }));
}

class Wiki {
  db = $state.raw<WikiDb | null>(null);
  /** idle | loading | error */
  status = $state<'idle' | 'loading' | 'error'>('idle');
  error = $state('');
  #texts = new Map<string, string>();
  #started = false;

  sections = $derived.by<Section[]>(() => {
    const m = new Map<string, Section>();
    for (const a of this.db?.articles ?? []) {
      const meta = this.db?.home?.sections.find((x) => x.id === a.section);
      const s = m.get(a.section) ?? { id: a.section, name: meta?.name || a.sectionName || a.section, text: meta?.text ?? '', art: meta?.art ?? catArt(a.section), articles: [] };
      s.articles.push(a);
      m.set(a.section, s);
    }
    const rank = (id: string) => { const i = ORDER.indexOf(id); return i < 0 ? ORDER.length : i; };
    return [...m.values()].sort((x, y) => rank(x.id) - rank(y.id));
  });

  article(id: string | undefined) {
    return id ? this.db?.articles.find((a) => a.id === id) : undefined;
  }

  search(q: string) {
    return searchWiki(this.db?.articles ?? [], q, this.#texts);
  }

  #set(json: string | null) {
    if (!json) return;
    const db = JSON.parse(json) as WikiDb;
    this.#texts = new Map(db.articles.map((a) => [a.id, plain(a)]));
    this.db = db;
  }

  /** Заранее, в простое: статьи и справочник с диска — чтобы «Вики» открывалась сразу. Сеть не трогаем */
  async warm() {
    if (this.#started || this.db) return;
    try { const json = await backend.wikiLoad(); if (!this.db) this.#set(json); } catch { /* скачается при открытии */ }
    await catalog.load();
  }

  /** Первый показ раздела: статьи с диска, затем сверка (не чаще раза в сутки или если статей нет) */
  async start(force = false) {
    if (this.#started && !force) return;
    this.#started = true;
    try { if (!this.db) this.#set(await backend.wikiLoad()); } catch { /* испорченный файл — скачаем заново */ }
    await catalog.load();
    let last = 0;
    try { last = Number(localStorage.getItem(CHECKED)) || 0; } catch { /* нет хранилища */ }
    // Справочника нет (появился 11.12.2026 или файл испорчен) — сверяем сразу, не дожидаясь суток
    if (!force && this.db && catalog.data && Date.now() - last < DAY) return;
    this.status = 'loading';
    this.error = '';
    try {
      const r = await backend.wikiSync();
      if (r.status === 'updated' || !this.db) this.#set(await backend.wikiLoad());
      if (r.status === 'updated' || !catalog.data) await catalog.load(true);
      try { localStorage.setItem(CHECKED, String(Date.now())); } catch { /* нет хранилища */ }
      this.status = 'idle';
    } catch (e) {
      this.error = String(e);
      this.status = 'error';
    }
  }
}

export const wiki = new Wiki();

/** Ссылка внутри статьи на другую статью вики → её id («jobs/lesorub»), иначе undefined */
export function wikiId(href: string): string | undefined {
  try {
    const u = new URL(href);
    if (u.hostname !== 'wiki.nova-rp.com') return undefined;
    const p = u.pathname.split('/').filter(Boolean);
    return p.length === 2 ? p.join('/') : undefined;
  } catch { return undefined; }
}
