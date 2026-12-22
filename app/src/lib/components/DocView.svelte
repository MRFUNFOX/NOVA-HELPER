<script lang="ts">
  import type { RuleDocument, RuleNode } from '@shared/types';
  import Icon, { type IconName } from './Icon.svelte';
  import RuleItem from './RuleItem.svelte';
  import RichText from './RichText.svelte';
  import Lazy from './Lazy.svelte';
  import { contains, estimate } from '../tree';
  import { app, categoryLabel, docCategory, shortTitle } from '../state.svelte';
  import { backend } from '../backend';
  import { tameCaps } from '../search';
  import { onMount } from 'svelte';
  import { isStructural, matches, stats, type Filter } from '../punish';

  let { doc }: { doc: RuleDocument } = $props();

  // Сначала — шапка документа (отклик на нажатие сразу), текст — в следующем кадре
  let ready = $state(false);
  onMount(() => { const r = requestAnimationFrame(() => (ready = true)); return () => cancelAnimationFrame(r); });

  const law = $derived(doc.scope === 'server');
  /**
   * Многие законы начинаются одним общим заголовком («УГОЛОВНЫЙ КОДЕКС…», «Общая часть»), внутри
   * которого всё остальное. Отдельной карточкой он не нужен: показываем его текст вступлением,
   * а главы и разделы — карточками верхнего уровня.
   */
  const wrapper = $derived(
    doc.children.length === 1 && doc.children[0]!.kind === 'heading' && doc.children[0]!.children.some(isStructural)
      ? doc.children[0]! : null,
  );
  const roots = $derived(wrapper ? wrapper.children : doc.children);
  // Короткий заголовок вроде «Общая часть» вступлением не показываем — это просто подпись
  const preamble = $derived.by(() => { const t = wrapper?.text.trim() ?? ''; return t.includes('\n') || t.length > 60 ? t : ''; });
  const introLines = $derived(preamble.split('\n').map((l) => l.replace(/^\s*[-•]\s+/, '').trim()).filter(Boolean));
  const group = $derived(categoryLabel(docCategory(doc)));
  /** Сколько документов в том же разделе меню — если больше одного, «хлебная крошка» ведёт к ним */
  const siblings = $derived(app.categories.find((c) => c.category === docCategory(doc))?.docs.length ?? 0);
  const s = $derived(stats(roots, law));
  const warnings = $derived.by(() => {
    let n = 0;
    const walk = (ns: RuleNode[]) => ns.forEach((x) => { n += x.amendments.filter((a) => a.status === 'unmerged' || a.status === 'conflict' || a.status === 'pending').length; walk(x.children); });
    walk(doc.children);
    return n + doc.looseAmendments.length;
  });

  // Пункты верхнего уровня без раздела собираем в одну общую карточку
  const blocks = $derived.by(() => {
    const out: { kind: 'sec' | 'group'; nodes: RuleNode[] }[] = [];
    for (const n of roots) {
      if (!matches(n, app.filter, law)) continue;
      if (isStructural(n)) out.push({ kind: 'sec', nodes: [n] });
      else if (out.at(-1)?.kind === 'group') out.at(-1)!.nodes.push(n);
      else out.push({ kind: 'group', nodes: [n] });
    }
    return out;
  });
  /** Общий заголовок документа с пунктами без раздела показываем как «Раздел 1» — он сворачивается вместе с остальными */
  const lead = $derived(wrapper && !preamble && !law && roots.length > 0 && !isStructural(roots[0]!) ? wrapper : null);
  const sections = $derived([...(lead ? [lead] : []), ...roots.filter(isStructural)]);

  // Блок с пунктом, к которому перешли из поиска, строим сразу — чтобы к нему можно было прокрутить
  const focus = $derived(app.view.kind === 'doc' ? app.view.focus : undefined);

  const allCollapsed = $derived(sections.length > 0 && sections.every((n) => app.collapsed[n.id]));

  function toggleOne(id: string) {
    if (app.collapsed[id]) delete app.collapsed[id];
    else app.collapsed[id] = true;
  }

  function toggleAll() {
    const collapse = !allCollapsed;
    for (const n of sections) {
      if (collapse) app.collapsed[n.id] = true;
      else delete app.collapsed[n.id];
    }
  }

  const cards = $derived<{ id: Filter; label: string; icon: IconName; value: number }[]>([
    { id: 'all', label: law ? 'Всего статей' : 'Всего пунктов', icon: 'list', value: s.points },
    { id: 'punished', label: 'С наказанием', icon: 'gavel', value: s.punished },
    { id: 'severe', label: law ? 'Лишение свободы' : 'Бан навсегда и ЧС', icon: 'ban', value: s.severe },
  ]);
</script>

<article class="doc">
  <header>
    <nav class="crumbs" aria-label="Где вы">
      <span>{law ? `Законы ${app.serverName}` : 'Правила проекта'}</span>
      <Icon name="chevron" size={13} />
      {#if group !== shortTitle(doc.title)}
        {#if siblings > 1}<button class="crumb" onclick={() => app.openCategory(docCategory(doc))}>{group}</button>{:else}<span>{group}</span>{/if}
        <Icon name="chevron" size={13} />
      {/if}
      <span class="here">{shortTitle(doc.title)}</span>
    </nav>
    <div class="title-row">
      <h1 class="selectable">{doc.title}</h1>
      <button class="btn sm" onclick={() => app.openLink(doc.sourceUrl)} title="Открыть тему на форуме NOVA RP">
        <Icon name="external" size={15} />Тема на форуме
      </button>
    </div>
    {#if law}<p class="server-note"><Icon name="info" size={13} />Законы сервера {app.serverName}. На других серверах NOVA RP законы могут отличаться.</p>{/if}
  </header>

  {#if s.punished}
    <div class="stats" role="radiogroup" aria-label="Какие пункты показывать">
      {#each cards as c (c.id)}
        {@const v = c.value}
        <button class="stat" class:on={app.filter === c.id} class:severe={c.id === 'severe'} role="radio" aria-checked={app.filter === c.id}
          disabled={!v && c.id !== 'all'} onclick={() => (app.filter = app.filter === c.id ? 'all' : c.id)}>
          <span class="stat-ico"><Icon name={c.icon} size={17} /></span>
          <span class="stat-label">{c.label}</span>
          <span class="stat-value">{v}</span>
        </button>
      {/each}
    </div>
  {/if}

  {#if preamble}
    <!-- Уровень 4: вступление — без рамки, жёлтая полоса, подпись; несколько строк — список -->
    <div class="intro selectable">
      <div class="intro-lb">О документе</div>
      {#if introLines.length > 1}
        <ul>{#each introLines as l, i (i)}<li><RichText text={l} /></li>{/each}</ul>
      {:else}<RichText text={preamble} />{/if}
    </div>
  {/if}

  {#if warnings}
    <p class="note"><Icon name="alert" size={15} /> В документе {warnings} {warnings === 1 ? 'пункт' : warnings < 5 ? 'пункта' : 'пунктов'} с поправками, которые ещё не внесены в основной текст на форуме. Они отмечены жёлтым.</p>
  {/if}

  {#if sections.length > 1 && app.filter === 'all'}
    <div class="toolbar">
      <button class="btn ghost sm" onclick={toggleAll}>
        <Icon name={allCollapsed ? 'layers' : 'collapse'} size={15} />{allCollapsed ? 'Развернуть все разделы' : 'Свернуть все разделы'}
      </button>
    </div>
  {:else if app.filter !== 'all'}
    <div class="toolbar">
      <span class="filter-note">Показаны только {law ? 'статьи' : 'пункты'} {app.filter === 'severe' ? (law ? 'с лишением свободы' : 'с баном навсегда или ЧС') : 'с наказанием'}</span>
      <button class="btn ghost sm" onclick={() => (app.filter = 'all')}><Icon name="close" size={14} />Показать все</button>
    </div>
  {/if}

  <div class="col">
  {#if ready}
  {#each blocks as b, i (b.kind === 'sec' ? b.nodes[0]!.id : `g${i}`)}
    <Lazy eager={i < 2 || b.nodes.some((n) => contains(n, focus))} estimate={estimate(b.nodes, b.nodes.length === 1 && !!app.collapsed[b.nodes[0]!.id])}>
      {#if b.kind === 'sec'}
        <RuleItem node={b.nodes[0]!} {doc} {law} />
      {:else}
        <div class="group">
          {#if lead && i === 0}
            <!-- Общий заголовок документа на форуме — это на деле первый раздел («Общее положение»): показываем как раздел -->
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <div class="l5" role="button" tabindex="0" aria-expanded={!app.collapsed[lead.id]} onclick={() => toggleOne(lead.id)}
              onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggleOne(lead.id))}>
              <div class="c"><small>Раздел {b.nodes[0]?.number?.split('.')[0] ?? 1}</small><h2>{tameCaps(lead.text.split('\n')[0] ?? '')}</h2><span class="n">{b.nodes.length} {b.nodes.length % 10 === 1 && b.nodes.length % 100 !== 11 ? 'пункт' : [2, 3, 4].includes(b.nodes.length % 10) && ![12, 13, 14].includes(b.nodes.length % 100) ? 'пункта' : 'пунктов'}</span></div>
            </div>
          {/if}
          {#if !(lead && i === 0 && app.collapsed[lead.id] && app.filter === 'all')}{#each b.nodes as n (n.id)}<RuleItem node={n} {doc} depth={1} {law} />{/each}{/if}
        </div>
      {/if}
    </Lazy>
  {/each}
  {/if}
  </div>

  {#each doc.looseAmendments as a, i (i)}
    <p class="note"><Icon name="alert" size={15} /> {a.message} <button class="link" onclick={() => app.openLink(a.postUrl)}>Поправка на форуме</button></p>
  {/each}
</article>

<style>
  .server-note { display: flex; align-items: center; gap: 6px; margin: 8px 0 0; font-size: var(--fs-xs); color: var(--text-muted); }
  .server-note :global(svg) { flex-shrink: 0; }
  .doc { padding: 22px 24px 64px; container: doc / inline-size; }
  /* Текст документа — не шире 1100px: длинную строку тяжело читать (утверждено на Full HD) */
  .col { max-width: 1100px; }
  .crumbs { display: flex; align-items: center; gap: 6px; font-size: var(--fs-xs); font-weight: 600; color: var(--text-muted); margin-bottom: 8px; min-width: 0; }
  .crumbs span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .crumbs .here { color: var(--text-dim); }
  .crumb { border: 0; background: none; padding: 2px 4px; margin: -2px -4px; border-radius: 5px; font: inherit; color: var(--accent-soft); white-space: nowrap; }
  .crumb:hover { background: var(--accent-tint); color: var(--accent); }
  .title-row { display: flex; align-items: flex-start; gap: 16px; }
  h1 { flex: 1; margin: 0; font-size: var(--fs-2xl); font-weight: 800; line-height: 1.2; letter-spacing: -0.01em; }
  .title-row .btn { flex-shrink: 0; margin-top: 2px; }

  .stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 20px; }
  .stat {
    position: relative;
    display: grid;
    grid-template-columns: auto 1fr;
    grid-template-areas: 'ico label' 'value value';
    align-items: center;
    gap: 10px 10px;
    padding: 14px 16px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--border);
    background: var(--surface);
    text-align: left;
    transition: border-color 0.2s var(--ease), background 0.2s var(--ease), transform 0.12s var(--ease);
  }
  .stat:hover:not(:disabled) { border-color: var(--border-strong); }
  .stat:active:not(:disabled) { transform: scale(0.985); }
  .stat:disabled { opacity: 0.5; cursor: default; }
  .stat.on { background: var(--accent-glow), var(--surface); border-color: var(--accent-line); }
  .stat.severe.on { background: linear-gradient(140deg, rgba(255, 90, 95, 0.16), rgba(255, 90, 95, 0) 65%), var(--surface); border-color: color-mix(in srgb, var(--danger-line) 45%, transparent); }
  .stat-ico { grid-area: ico; display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--radius-sm); background: var(--surface-2); color: var(--text-dim); transition: background 0.2s, color 0.2s; }
  .stat.on .stat-ico { background: var(--accent); color: var(--on-accent); }
  .stat.severe .stat-ico { color: var(--danger); }
  .stat.severe.on .stat-ico { background: var(--danger-line); color: #fff; }
  .stat-label { grid-area: label; font-size: var(--fs-xs); font-weight: 600; color: var(--text-dim); line-height: 1.3; }
  .stat-value { grid-area: value; font-size: var(--fs-2xl); font-weight: 800; line-height: 1; font-variant-numeric: tabular-nums; }

  .intro { max-width: 1100px; margin-top: 20px; padding: 2px 0 2px 16px; border-left: 3px solid rgba(255, 195, 0, 0.5); }
  .intro-lb { font-size: 13px; font-weight: 700; color: var(--text-dim); padding-bottom: 8px; margin-bottom: 6px; border-bottom: 1px solid var(--border); }
  .intro, .intro li { font-size: 15px; line-height: 1.65; color: var(--text-dim); }
  .intro ul { list-style: none; margin: 0; padding: 0; }
  .intro li { display: flex; gap: 10px; padding: 3px 0; }
  .intro li::before { content: ''; flex: none; width: 5px; height: 5px; border-radius: 50%; background: var(--text-muted); margin-top: 11px; }
  .toolbar { display: flex; align-items: center; justify-content: flex-end; gap: 10px; margin-top: 16px; margin-bottom: -6px; }
  .filter-note { flex: 1; font-size: var(--fs-sm); color: var(--text-dim); }

  .group { margin-top: 12px; }
  .l5[role='button'] { cursor: pointer; }
  .l5[role='button']:hover h2 { color: #fff; }
  .l5 { display: flex; align-items: center; gap: 18px; margin: 30px 0 10px; text-align: center; }
  .l5::before, .l5::after { content: ''; flex: 1; height: 1px; }
  .l5::before { background: linear-gradient(90deg, transparent, rgba(255, 195, 0, 0.45)); }
  .l5::after { background: linear-gradient(90deg, rgba(255, 195, 0, 0.45), transparent); }
  .l5 .c { max-width: 70%; }
  .l5 small { display: block; font-size: 12.5px; font-weight: 700; color: var(--accent-soft); margin-bottom: 2px; }
  .l5 h2 { margin: 0; font-size: 16.5px; font-weight: 700; line-height: 1.35; color: var(--text); }
  .l5 .n { display: block; margin-top: 3px; font-size: 12px; color: var(--text-muted); }

  .note { display: flex; gap: 8px; align-items: flex-start; margin: 16px 0 0; padding: 10px 12px; border-radius: var(--radius); background: var(--accent-tint); color: var(--accent-soft); font-size: var(--fs-sm); }
  .note :global(svg) { flex-shrink: 0; margin-top: 3px; }
  .link { border: 0; background: none; padding: 0; color: var(--accent-soft); text-decoration: underline; font-size: inherit; }

  @media (max-width: 639px) {
    .doc { padding: 16px 14px 48px; }
    h1 { font-size: var(--fs-xl); }
    .title-row { flex-direction: column; gap: 10px; }
  }
  /* Карточки статистики смотрят на ширину самого документа (рядом может быть меню и ИИ-панель) */
  @container doc (max-width: 560px) {
    .stats { gap: 8px; }
    .stat { padding: 10px 12px; gap: 8px; grid-template-areas: 'ico ico' 'value value' 'label label'; }
    .stat-ico { width: 28px; height: 28px; }
    .stat-value { font-size: var(--fs-xl); }
  }
</style>
