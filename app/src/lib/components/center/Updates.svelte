<script lang="ts">
  // «Обновления» в Центре (макеты 24-updates и 24-updates-empty, утверждены 10.12.2026):
  // правки правил «было | стало», слева документы, кнопка «Отметить всё прочитанным» и экран «Всё прочитано».
  import Icon from '../Icon.svelte';
  import { app, formatDate, shortTitle } from '../../state.svelte';
  import { isRewrite, wordDiff } from '../../diff';
  import { relink, stripNum as strip } from '../../moves';
  import { visibleChangelog, withKey } from '../../changelog';

  let mode = $state<'rules' | 'app'>(app.centerPart === 'app' ? 'app' : 'rules');
  $effect(() => { app.centerPart = ''; });
  let docFilter = $state<string>('');
  let past = $state(false);

  type Item = { key: string; doc: string; docId: string; kind: 'modified' | 'added' | 'removed' | 'newdoc' | 'gonedoc'; num?: string; before?: string; after?: string; from?: string };
  type Day = { id: string; date: string; items: Item[] };

  // Новые правки — обновления базы после последнего просмотра (как счётчик на вкладке); «прошлые» — все
  const freshIds = $derived.by(() => {
    const ids = new Set<string>();
    for (const c of app.db.changelogs) {
      if (c.dbVersion === app.seenChanges) break;
      ids.add(c.dbVersion);
      if (!app.seenChanges) break;
    }
    return ids;
  });
  // Правки по дням: каждый пункт — своя карточка
  const days = $derived.by<Day[]>(() => app.db.changelogs.filter((c) => past || freshIds.has(c.dbVersion)).map((c) => {
    const items: Item[] = [];
    for (const d of c.documents) {
      const doc = shortTitle(d.title);
      if (d.kind === 'added') { items.push({ key: `${c.dbVersion}:${d.docId}`, doc, docId: d.docId, kind: 'newdoc' }); continue; }
      if (d.kind === 'removed') { items.push({ key: `${c.dbVersion}:${d.docId}`, doc, docId: d.docId, kind: 'gonedoc' }); continue; }
      const r = relink(d.nodes);
      for (const n of r.changes) items.push({ key: `${c.dbVersion}:${n.nodeId}:${n.kind}`, doc, docId: d.docId, kind: n.kind, num: n.number ?? undefined, before: strip(n.before, n.number), after: strip(n.after, n.number) });
      for (const m of r.moved.filter((x) => !x.same)) items.push({ key: `${c.dbVersion}:${m.nodeId}:mv`, doc, docId: d.docId, kind: 'modified', num: m.to, before: m.before, after: m.after, from: m.from });
    }
    return { id: c.dbVersion, date: formatDate(c.generatedAt, false), items };
  }).filter((d) => d.items.length));

  // Документы слева: сколько правок в каждом
  const docs = $derived.by(() => {
    const m = new Map<string, { title: string; n: number }>();
    for (const d of days) for (const it of d.items) {
      const x = m.get(it.docId) ?? { title: it.doc, n: 0 };
      x.n++; m.set(it.docId, x);
    }
    return [...m.entries()].map(([id, x]) => ({ id, ...x }));
  });
  const total = $derived(docs.reduce((a, d) => a + d.n, 0));
  // Карточек может быть больше тысячи (первое появление законов) — показываем частями
  // Сначала — то, что видно на экране, остальное в следующих кадрах: вкладка открывается без заминки
  let limit = $state(10);
  $effect(() => {
    void docFilter; void past; limit = 10;
    let r = 0;
    const more = () => { limit = Math.min(60, limit + 10); if (limit < 60) r = requestAnimationFrame(more); };
    r = requestAnimationFrame(more);
    return () => cancelAnimationFrame(r);
  });
  const shownAll = $derived(days.map((d) => ({ ...d, items: d.items.filter((it) => !docFilter || it.docId === docFilter) })).filter((d) => d.items.length));
  const shownCount = $derived(shownAll.reduce((a, d) => a + d.items.length, 0));
  const shown = $derived.by(() => {
    let left = limit;
    const out: Day[] = [];
    for (const d of shownAll) {
      if (left <= 0) break;
      out.push({ ...d, items: d.items.slice(0, left) });
      left -= d.items.length;
    }
    return out;
  });
  const fresh = $derived(app.recentChanges);
  const empty = $derived(!fresh && !past);
  const anyChanges = $derived(app.db.changelogs.some((c) => c.documents.length));

  function markRead() { app.markChangesSeen(); past = false; }
  const LABEL = { modified: 'Изменён текст', added: 'Новый пункт', removed: 'Пункт удалён', newdoc: 'Новый документ', gonedoc: 'Документ удалён' } as const;
  const TONE = { modified: 'y', added: 'g', removed: 'r', newdoc: 'g', gonedoc: 'r' } as const;
  const appDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
</script>

<header class="c-head">
  <h1 class="c-h1">Обновления</h1>
  <p>Что поменялось в правилах NOVA и в самом хелпере</p>
  <div class="c-seg" role="tablist" aria-label="Что показывать">
    <button role="tab" aria-selected={mode === 'rules'} class:on={mode === 'rules'} onclick={() => (mode = 'rules')}>Правила и законы{#if fresh}<em>{fresh > 99 ? '99+' : fresh}</em>{/if}</button>
    <button role="tab" aria-selected={mode === 'app'} class:on={mode === 'app'} onclick={() => (mode = 'app')}>Программа</button>
  </div>
</header>

{#if mode === 'app'}
  <div class="one">
    {#each visibleChangelog() as r (r.version)}
      <article class="c-card rel">
        <div class="rh"><b>Версия {r.version}</b><small>{appDate(r.date)}</small>{#if r.version === app.version}<span class="chip g">у вас сейчас</span>{/if}</div>
        <ul>{#each r.items as it (it)}<li>{withKey(it, app.settings?.hotkey)}</li>{/each}</ul>
      </article>
    {/each}
  </div>
{:else}
  <div class="c-wrap">
    <nav class="c-card c-side" aria-label="Документы">
      <h4>Документы</h4>
      <button class:on={!docFilter} onclick={() => (docFilter = '')}>Все изменения{#if !empty}<span>{total}</span>{/if}</button>
      {#if !empty}
        {#each docs as d (d.id)}
          <button class:on={docFilter === d.id} onclick={() => (docFilter = d.id)}>{d.title}<span>{d.n}</span></button>
        {/each}
      {/if}
    </nav>
    <div class="list">
      {#if !anyChanges}
        <div class="c-card empty">
          <span class="okb"><Icon name="check" size={26} /></span>
          <b>Изменений пока не было</b>
          <p>Когда администрация поправит правила на форуме, здесь появится, что именно поменялось.</p>
        </div>
      {:else if empty}
        <div class="c-card empty">
          <span class="okb"><Icon name="check" size={26} /></span>
          <b>Всё прочитано</b>
          <p>Новых изменений в правилах и законах нет. Когда NOVA что-то поменяет, здесь появится список, а на вкладке — число.</p>
          <button class="c-ghost" onclick={() => (past = true)}>Показать прошлые изменения</button>
        </div>
      {:else}
        <div class="lh">
          <span>{fresh ? `Новых изменений с прошлого раза: ${fresh}` : 'Прошлые изменения'}</span>
          {#if fresh}<button class="c-ghost mk" onclick={markRead}><Icon name="check" size={14} />Отметить всё прочитанным</button>{/if}
        </div>
        {#each shown as d, i (d.id)}
          {#if i === 0 || shown[i - 1]!.date !== d.date}<div class="day">{d.date}</div>{/if}
          {#each d.items as it (it.key)}
            <article class="c-card ch">
              <div class="chh">
                <span class="c-tile sm"><Icon name={it.kind === 'newdoc' || it.kind === 'gonedoc' ? 'book' : 'list'} size={16} /></span>
                <div><small>{it.doc}</small><b>{#if it.kind === 'newdoc' || it.kind === 'gonedoc'}{it.doc}{:else}{it.num ? `п. ${it.num}` : 'Пункт'}{#if it.from} <em>· раньше был {it.from}</em>{/if}{/if}</b></div>
                <span class="chip {TONE[it.kind]}">{LABEL[it.kind]}</span>
              </div>
              {#if it.kind === 'modified'}
                {@const parts = wordDiff(it.before ?? '', it.after ?? '')}
                <div class="diff selectable">
                  {#if isRewrite(parts)}
                    <div class="was"><i>Было</i><s>{it.before}</s></div>
                    <div class="now"><i>Стало</i>{it.after}</div>
                  {:else}
                    <div class="was"><i>Было</i>{#each parts as p, i (i)}{#if p.op === 'same'}{p.s}{:else if p.op === 'del'}<s>{p.s}</s>{/if}{/each}</div>
                    <div class="now"><i>Стало</i>{#each parts as p, i (i)}{#if p.op === 'same'}{p.s}{:else if p.op === 'add'}<mark>{p.s}</mark>{/if}{/each}</div>
                  {/if}
                </div>
              {:else if it.kind === 'added'}
                <p class="txt selectable">{it.after}</p>
              {:else if it.kind === 'removed'}
                <p class="txt selectable"><s>{it.before}</s></p>
              {/if}
            </article>
          {/each}
        {/each}
        {#if shownCount > limit && limit >= 60}<button class="c-ghost more" onclick={() => (limit += 60)}>Показать ещё ({shownCount - limit})</button>{/if}
      {/if}
    </div>
  </div>
{/if}

<style>
  .one { display: flex; flex-direction: column; gap: 12px; padding: 0 56px 28px; max-width: 900px; }
  .rel { padding: 16px 20px; }
  .rh { display: flex; align-items: center; gap: 10px; }
  .rh b { font-size: 15px; }
  .rh small { color: var(--c-mute); font-size: 12px; }
  .rel ul { margin: 10px 0 0; padding-left: 18px; color: #d9d8dc; font-size: 13.5px; line-height: 1.55; display: grid; gap: 4px; }
  .more { align-self: center; }
  .c-side button { line-height: 1.3; }
  .list { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .lh { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 12.5px; color: var(--c-mute); }
  .mk { height: 32px; padding: 0 14px; font-size: 12.5px; }
  .mk :global(svg) { color: var(--accent); }
  .day { font-size: 12px; font-weight: 700; color: var(--c-mute); margin-top: 4px; }
  .ch { padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; }
  .chh { display: flex; align-items: center; gap: 12px; }
  .chh > div { flex: 1; min-width: 0; }
  .chh small { display: block; color: var(--c-mute); font-size: 11.5px; }
  .chh b { font-size: 14px; }
  .chh em { font-style: normal; font-weight: 600; color: var(--c-mute); }
  .c-tile.sm { width: 32px; height: 32px; border-radius: 9px; }
  .chip { flex: none; height: 24px; padding: 0 10px; border-radius: 999px; display: inline-flex; align-items: center; font-size: 11.5px; font-weight: 800; white-space: nowrap; }
  .chip.y { background: rgba(255, 195, 0, 0.14); color: var(--accent); }
  .chip.g { background: rgba(60, 207, 122, 0.14); color: #6fe0a0; }
  .chip.r { background: rgba(255, 77, 77, 0.14); color: #ff8a8a; }
  .diff { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .diff > div { background: var(--c-card2); border-radius: 10px; padding: 10px 12px; font-size: 13px; line-height: 1.5; color: #d9d8dc; overflow-wrap: anywhere; }
  .diff i { display: block; font-style: normal; font-size: 10.5px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; margin-bottom: 4px; }
  .was i { color: #ff8a8a; }
  .now i { color: #6fe0a0; }
  .diff s, .txt s { color: #ff9a9a; text-decoration-color: rgba(255, 120, 120, 0.7); }
  .diff mark { background: rgba(60, 207, 122, 0.18); color: #b9f2cf; border-radius: 3px; padding: 0 2px; }
  .txt { margin: 0; background: var(--c-card2); border-radius: 10px; padding: 10px 12px; font-size: 13px; line-height: 1.5; color: #d9d8dc; }
  .empty { flex: 1; min-height: 300px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 10px; padding: 40px; }
  .okb { width: 56px; height: 56px; border-radius: 16px; display: grid; place-items: center; background: rgba(60, 207, 122, 0.12); color: #6fe0a0; }
  .empty b { font-size: 17px; }
  .empty p { margin: 0; color: var(--c-mute); font-size: 13px; line-height: 1.5; max-width: 420px; }
</style>
