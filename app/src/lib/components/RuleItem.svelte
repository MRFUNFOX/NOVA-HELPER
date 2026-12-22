<script lang="ts">
  /**
   * Один узел дерева правил и законов. Уровни утверждены владельцем (claude/rules-laws-design.md):
   *  5 — раздел кодекса: по центру «Раздел II», название, число глав, по бокам тающие жёлтые линии;
   *  6 — глава / раздел правил: жёлтая подпись сверху, название, справа число статей/пунктов, тонкая линия;
   *  7 — статья с частями: строка заголовка на лёгкой подсветке, жёлтое «Статья 14» + название;
   *  8 — часть / пункт: номер жёлтым в своей колонке, текст ровным краем, при наведении — кнопки;
   *  9 — подпункт: под текстом пункта, своя короткая жёлтая полоса, номер подписью над текстом;
   *  10 — пометки плашкой; 11 — наказания плашками; 13 — картинки; 14 — поправки строкой над пунктом.
   */
  import { slide } from 'svelte/transition';
  import type { Amendment, RuleNode, RuleDocument } from '@shared/types';
  import Icon from './Icon.svelte';
  import RichText from './RichText.svelte';
  import RuleItem from './RuleItem.svelte';
  import Punishments from './Punishments.svelte';
  import Stars from './Stars.svelte';
  import { app, formatDate } from '../state.svelte';
  import { nodeBadge, nodeLabel, tameCaps } from '../search';
  import { isStructural, matches, stats } from '../punish';
  import { fold } from '../motion';
  import { pinnable } from '../pins';
  import Lazy from './Lazy.svelte';
  import { contains, estimate } from '../tree';
  import { lawMarks, docHasStars } from '../lawmarks';

  let { node, doc, depth = 0, inPoint = false, law = false }: { node: RuleNode; doc: RuleDocument; depth?: number; inPoint?: boolean; law?: boolean } = $props();

  const ANNOTATION: Record<string, { label: string; tone: string }> = {
    note: { label: 'Примечание', tone: 'info' },
    exception: { label: 'Исключение', tone: 'ok' },
    explanation: { label: 'Пояснение', tone: 'info' },
    clarification: { label: 'Уточнение', tone: 'info' },
    comment: { label: 'Комментарий', tone: 'mute' },
  };

  const structural = $derived(isStructural(node));
  const shown = $derived(matches(node, app.filter, law));
  // В законах части статьи показываем все, если сама статья подходит под фильтр
  const children = $derived(app.filter === 'all' || (law && node.kind === 'article') ? node.children : node.children.filter((c) => matches(c, app.filter, law)));
  /** Подпись номера: «4.1» в правилах, «ст. 12.1» и «ч. 2» в законах */
  const badge = $derived(nodeBadge(node, law));
  /** Статья с частями — строка заголовка (уровень 7), её первая строка — название */
  const headed = $derived(node.kind === 'article' && node.children.length > 0);
  const focusId = $derived(app.view.kind === 'doc' ? app.view.focus : undefined);
  const focused = $derived(focusId === node.id);
  /** Статья УК: звёзды и вид статьи — отдельно от текста */
  const marks = $derived(lawMarks(node, law && !structural));
  const starsShown = $derived(law && !structural && node.punishments.length > 0 && docHasStars(doc) ? marks.stars : undefined);
  const firstLine = $derived(structural ? tameCaps((node.text.split('\n')[0] ?? '').replace(/\s*:\s*$/, '')) : (marks.text.split('\n')[0] ?? ''));
  const restText = $derived(marks.text.split('\n').slice(1).join('\n'));
    const top = $derived(structural && depth === 0);
  /** Уровень 5 (по центру): раздел кодекса и любой раздел/глава верхнего уровня (решение владельца 22.12: «для всех») */
  const centered = $derived(structural && (node.kind === 'section' || top));
  /** Заголовок-абзац (длинное описание документа или раздела вместо названия) — показываем вступлением, уровень 4 */
  const prose = $derived(structural && node.kind === 'heading' && (node.text.split('\n')[0] ?? '').length > 110);
  /** Подпись над названием: «Глава I», «Раздел II»; у разделов правил — «Раздел 4» по номерам пунктов */
  const kicker = $derived.by(() => {
    if (node.kind !== 'heading') return nodeLabel(node);
    if (law || depth > 1) return '';
    const n = firstNumber(node);
    return n ? `Раздел ${n}` : '';
  });
  const count = $derived.by(() => {
    if (!structural) return '';
    if (centered) {
      const ch = node.children.filter(isStructural).length;
      if (ch) return `${ch} ${plural(ch, ['глава', 'главы', 'глав'])}`;
    }
    const st = stats(node.children, law);
    const n = app.filter === 'all' ? st.points : app.filter === 'severe' ? st.severe : st.punished;
    return n ? `${n} ${plural(n, law ? ['статья', 'статьи', 'статей'] : ['пункт', 'пункта', 'пунктов'])}` : '';
  });
  const collapsed = $derived(top && !!app.collapsed[node.id] && app.filter === 'all');

  // Поправки, которые игроку важно увидеть (давно применённые — не шумим)
  const visible = $derived(node.amendments.filter((a) => a.status !== 'applied' || isRecent(a)));
  let open = $state<Record<number, boolean>>({});
  let copied = $state(false);
  let hover = $state(false);
  let zoom = $state('');
  const canPin = $derived(app.pinsEnabled && pinnable(node));
  const pinned = $derived(canPin && app.isPinned(node.id));

  /** Под мышью именно этот пункт, а не его подпункт: у вложенного — свои кнопки */
  function own(e: MouseEvent) {
    clearTimeout(leaveT);
    hover = (e.target as Element).closest('article') === e.currentTarget;
  }
  // В окне поверх игры мышь иногда на миг «уходит» с пункта — кнопки не прячем сразу, иначе они моргают и не нажимаются
  let leaveT = 0;
  function enter() { clearTimeout(leaveT); hover = true; }
  function leave() { clearTimeout(leaveT); leaveT = window.setTimeout(() => (hover = false), 350); }

  function firstNumber(n: RuleNode): string {
    for (const c of n.children) {
      if (!isStructural(c) && c.number) return c.number.split('.')[0] ?? '';
      const d = firstNumber(c);
      if (d) return d;
    }
    return '';
  }

  function isRecent(a: Amendment) {
    return !!a.effectiveAt && Date.now() - new Date(a.effectiveAt).getTime() < 14 * 864e5;
  }

  function stripNumber(t?: string) {
    // В поправке текст начинается с номера пункта — он уже стоит слева
    return (t ?? '').replace(new RegExp(`^${(node.number ?? '').replace(/\./g, '\\.')}\\s*`), '');
  }

  function toggle() {
    if (!top) return;
    if (app.collapsed[node.id]) delete app.collapsed[node.id];
    else app.collapsed[node.id] = true;
  }

  function plural(n: number, w: [string, string, string]) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return w[0];
    return m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? w[1] : w[2];
  }

  function when(a: Amendment) { return a.effectiveAt ? formatDate(a.effectiveAt, false) : ''; }

  async function copy() {
    const where = node.number ? `${node.kind === 'article' ? 'ст.' : node.kind === 'part' && law ? 'ч.' : 'п.'} ${node.number} «${doc.title}»` : `«${doc.title}»`;
    const pun = node.punishments.map((p) => `Наказание: ${p.raw}`).join('\n');
    await navigator.clipboard.writeText([`${where}:`, node.text, pun].filter(Boolean).join('\n'));
    copied = true;
    setTimeout(() => (copied = false), 1600);
  }

  // Прокрутка к пункту, выбранному в поиске
  // Блоки выше пункта браузер раскладывает по мере прокрутки (content-visibility), и их высота уточняется —
  // поэтому доводим прокрутку ещё пару раз, пока пункт не встанет по центру
  function settle(el: HTMLElement, behavior: ScrollBehavior) {
    requestAnimationFrame(() => el.scrollIntoView({ block: 'center', behavior }));
    for (const t of [150, 400]) setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }), t);
  }
  function scrollTo(el: HTMLElement, isFocused: boolean) {
    if (isFocused) settle(el, 'instant' as ScrollBehavior);
    return { update(f: boolean) { if (f) settle(el, 'smooth'); } };
  }

  // Картинка загрузилась: широкие баннеры мероприятий (≈3:1) в тексте не показываем
  function loaded(e: Event) {
    const img = e.currentTarget as HTMLImageElement;
    const fig = img.closest('figure')!;
    if (img.naturalHeight && img.naturalWidth / img.naturalHeight >= 2.6) fig.classList.add('banner');
    else fig.classList.add('ready');
  }
</script>

{#snippet annotations(list: RuleNode['annotations'])}
  {#each list as a, i (i)}
    {@const m = ANNOTATION[a.type] ?? ANNOTATION.note!}
    <div class="ann {m.tone} selectable">
      <b>{m.label}</b>
      <RichText text={a.text} />
    </div>
  {/each}
{/snippet}

<!-- Картинки с форума: у пунктов, заголовков и описаний разделов (карты зон, схемы) -->
{#snippet pictures()}
  {#each node.images as img (img.src)}
    <figure class="sk still">
      <img src={img.url ?? img.src} alt={img.alt ?? 'Иллюстрация к пункту'} loading="lazy" onload={loaded}
        onerror={(e) => (e.currentTarget as HTMLImageElement).closest('figure')!.classList.add('broken')} />
      <button class="zoom" onclick={() => (zoom = img.url ?? img.src)} title="Открыть крупнее" aria-label="Открыть картинку крупнее"><Icon name="external" size={14} /></button>
      <figcaption><button class="link" onclick={() => app.openLink(img.src)}>Картинка не загрузилась — открыть на форуме</button></figcaption>
    </figure>
  {/each}
{/snippet}

<!-- Поправки: бледная строка над пунктом; не внесённые — жёлтая с «Показать редакцию» -->
{#snippet amendments()}
  {#each visible as a, i (i)}
    {@const warn = a.status !== 'applied' && a.status !== 'notice'}
    <div class="am" class:warn>
      <div class="am-line">
        <Icon name={a.status === 'pending' ? 'history' : warn ? 'alert' : 'history'} size={14} />
        <span class="am-t">
          {#if a.status === 'overlaid'}Изменён поправкой{when(a) ? ` от ${when(a)}` : ''} — на форуме в основном тексте ещё старая редакция
          {:else if a.status === 'unmerged' || a.status === 'conflict'}Есть поправка{when(a) ? ` от ${when(a)}` : ''}, основной текст на форуме ещё не обновлён
          {:else if a.status === 'pending'}С {formatDate(a.effectiveAt)} вступает новая редакция
          {:else if a.status === 'notice'}<RichText text={a.message ?? ''} />
          {:else}Изменён {when(a)}{/if}
        </span>
        {#if warn}<button class="am-btn" onclick={() => (open[i] = !open[i])}>{open[i] ? 'Скрыть' : a.status === 'overlaid' ? 'Показать старую' : 'Показать редакцию'}</button>{/if}
      </div>
      {#if warn && open[i]}
        <div class="am-more" transition:slide={fold}>
          <div class="ed selectable" class:old={a.status === 'overlaid'}><RichText text={stripNumber(a.status === 'overlaid' ? a.previousText : a.newText)} /></div>
          <button class="link" onclick={() => app.openLink(a.postUrl)}>Поправка на форуме</button>
        </div>
      {/if}
    </div>
  {/each}
{/snippet}

{#snippet tools()}
  <!-- Кнопки появляются только под мышью: тысячи невидимых кнопок замедляют прокрутку -->
  {#if hover || copied || pinned}
    <span class="tools">
      {#if hover || copied}
        <button class="tb" onpointerdown={(e) => { if (e.button) return; e.preventDefault(); void copy(); }} onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), void copy())} title="Скопировать с наказанием — например, для жалобы" aria-label="Скопировать"><Icon name={copied ? 'check' : 'copy'} size={15} /></button>
      {/if}
      {#if canPin}
        <button class="tb" class:on={pinned} onpointerdown={(e) => { if (e.button) return; e.preventDefault(); app.togglePin(node.id); }} onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), app.togglePin(node.id))}
          title={pinned ? 'Открепить с экрана' : 'Закрепить на экране поверх игры'} aria-label={pinned ? 'Открепить с экрана' : 'Закрепить на экране'} aria-pressed={pinned}><Icon name="pin" size={15} /></button>
      {/if}
    </span>
  {/if}
{/snippet}

{#snippet details()}
  {@render annotations(node.annotations)}
  {@render pictures()}
  {#if node.punishments.length}<Punishments items={node.punishments} stars={headed ? undefined : starsShown} {law} bare />{/if}
{/snippet}

{#if shown}
  {#if prose}
    <div class="blk" id={node.id}>
      <div class="intro lead selectable">
        {#if depth === 0 && doc.children[0] === node}<div class="intro-lb">О документе</div>{/if}
        <RichText text={node.text} />
      </div>
      {@render annotations(node.annotations)}
      {#if node.images.length}{@render pictures()}{/if}
      {#each children as child (child.id)}<RuleItem node={child} {doc} depth={depth + 1} {law} />{/each}
    </div>
  {:else if structural}
    <!-- Уровни 5 и 6: раздел кодекса / глава / раздел правил -->
    <section class="blk" class:top id={node.id}>
      <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events, a11y_no_noninteractive_tabindex -->
      <div class="head" class:l5={centered} class:l6={!centered} class:deep={!centered && depth > 1 && !kicker}
        role={top ? 'button' : undefined} tabindex={top ? 0 : undefined} aria-expanded={top ? !collapsed : undefined}
        onclick={toggle} onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggle())}>
        {#if centered}
          <div class="c">
            {#if kicker}<small>{kicker}</small>{/if}
            <h2>{firstLine || nodeLabel(node)}</h2>
            {#if count}<span class="n">{count}</span>{/if}
          </div>
        {:else}
          {#if kicker}<small>{kicker}</small>{/if}
          <div class="r">
            <h3>{firstLine || nodeLabel(node)}</h3>
            {#if count}<span class="n">{count}</span>{/if}
            {#if top}<span class="chev" class:up={!collapsed}><Icon name="chevron" size={14} /></span>{/if}
          </div>
        {/if}
      </div>
      {#if !collapsed}
        <div class="blk-body" transition:slide={fold}>
          {#if restText}<div class="intro selectable"><RichText text={restText} /></div>{/if}
          {@render annotations(node.annotations)}
          {#if node.images.length}{@render pictures()}{/if}
          {#each children as child, i (child.id)}
            {#if top}
              <!-- Большие разделы достраиваются по главам, чтобы не подвешивать окно -->
              <Lazy eager={i < 3 || contains(child, focusId)} estimate={estimate([child])} bare>
                <RuleItem node={child} {doc} depth={depth + 1} {law} />
              </Lazy>
            {:else}
              <RuleItem node={child} {doc} depth={depth + 1} {law} />
            {/if}
          {/each}
        </div>
      {/if}
    </section>
  {:else if headed && !inPoint}
    <!-- Уровень 7: статья с частями -->
    <article class="art" class:focused id={node.id} use:scrollTo={focused}>
      <!-- Кнопки статьи — только под мышью на строке заголовка, а не на её частях -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="art-head" onmouseenter={enter} onmouseleave={leave}>
        <small>Статья{node.number ? ` ${node.number}` : ''}</small>
        <h4 class="selectable">{firstLine}</h4>
        {#if marks.jur}<span class="jur" data-j={marks.jur}>{marks.jur}</span>{/if}
        {#if starsShown}<span class="stars"><Stars n={starsShown} size={13} /></span>{/if}
        {@render tools()}
      </div>
      <div class="art-body">
        {@render amendments()}
        {#if restText}<div class="text selectable"><RichText text={restText} /></div>{/if}
        {@render details()}
        {#each children as child (child.id)}
          <RuleItem node={child} {doc} depth={depth + 1} {law} />
        {/each}
      </div>
    </article>
  {:else if inPoint}
    <!-- Уровень 9: подпункт -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_mouse_events_have_key_events -->
    <article class="sub" class:focused id={node.id} use:scrollTo={focused} onmouseover={own} onmouseleave={leave}>
      {#if badge}<b class="sn">{badge}</b>{/if}
      {@render tools()}
      {@render amendments()}
      <div class="text selectable" class:has-jur={!!marks.jur}>{#if marks.jur}<span class="jur" data-j={marks.jur}>{marks.jur}</span> {/if}<RichText text={marks.text} /></div>
      {@render details()}
      {#each children as child (child.id)}
        <RuleItem node={child} {doc} depth={depth + 1} inPoint {law} />
      {/each}
    </article>
  {:else}
    <!-- Уровень 8: часть статьи / пункт -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_mouse_events_have_key_events -->
    <article class="pt" class:focused class:hov={hover} id={node.id} use:scrollTo={focused} onmouseover={own} onmouseleave={leave}>
      <span class="num" class:empty={!badge} class:wide={law && node.kind === 'article'}>{badge || '•'}</span>
      <div class="body">
        {@render amendments()}
        <div class="text selectable" class:has-jur={!!marks.jur}>{#if marks.jur}<span class="jur" data-j={marks.jur}>{marks.jur}</span> {/if}<RichText text={marks.text} /></div>
        {@render details()}
        {#if children.length}
          <div class="subs">
            {#each children as child (child.id)}
              <RuleItem node={child} {doc} depth={depth + 1} inPoint {law} />
            {/each}
          </div>
        {/if}
      </div>
      {@render tools()}
    </article>
  {/if}
{/if}

{#if zoom}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="lightbox" onclick={() => (zoom = '')}>
    <img src={zoom} alt="Картинка крупно" />
    <button class="tb close" aria-label="Закрыть"><Icon name="close" size={18} /></button>
  </div>
{/if}

<style>
  /* Блоки за пределами экрана браузер не раскладывает и не рисует — прокрутка легче, особенно поверх игры */
  .blk.top, .art, .pt { content-visibility: auto; contain-intrinsic-size: auto 160px; }
  .blk.top { contain-intrinsic-size: auto 900px; }

  /* ── Уровни 5 и 6 ── */
  .head { scroll-margin: 80px; }
  .head[role='button'] { cursor: pointer; }
  .head small { display: block; font-size: 12.5px; font-weight: 700; color: var(--accent-soft); margin-bottom: 2px; }
  .head .n { font-size: 12px; color: var(--text-muted); white-space: nowrap; }

  .l5 { display: flex; align-items: center; gap: 18px; margin: 30px 0 10px; text-align: center; }
  .l5::before, .l5::after { content: ''; flex: 1; height: 1px; }
  .l5::before { background: linear-gradient(90deg, transparent, rgba(255, 195, 0, 0.45)); }
  .l5::after { background: linear-gradient(90deg, rgba(255, 195, 0, 0.45), transparent); }
  .l5 .c { max-width: 70%; }
  .l5 h2 { margin: 0; font-size: 16.5px; font-weight: 700; line-height: 1.35; color: var(--text); }
  .l5 .n { display: block; margin-top: 3px; }

  .l6 { margin: 24px 0 6px; }
  .l6 .r { display: flex; align-items: baseline; gap: 10px; padding-bottom: 8px; border-bottom: 1px solid var(--border); }
  .l6 h3 { flex: 1; min-width: 0; margin: 0; font-size: 15.5px; font-weight: 700; line-height: 1.35; color: var(--text); }
  .l6.deep { margin-top: 18px; }
  .l6.deep h3 { font-size: 14.5px; color: var(--text-dim); }
  .chev { display: grid; align-self: center; color: var(--text-muted); transition: transform 0.2s var(--ease); }
  .chev.up { transform: rotate(90deg); }
  .head[role='button']:hover h3, .head[role='button']:hover h2 { color: #fff; }

  .intro.lead { margin: 20px 0 8px; font-size: 15px; }
  .intro-lb { font-size: 13px; font-weight: 700; color: var(--text-dim); padding-bottom: 8px; margin-bottom: 6px; border-bottom: 1px solid var(--border); }
  .intro { margin: 10px 0 6px; padding: 2px 0 2px 16px; border-left: 3px solid rgba(255, 195, 0, 0.5); color: var(--text-dim); font-size: 14.5px; line-height: 1.65; }

  /* ── Уровень 7: статья ── */
  .art { margin-top: 16px; scroll-margin: 140px; }
  .art-head { position: relative; display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 9px; background: rgba(255, 255, 255, 0.035); }
  .art-head small { font-size: 12px; font-weight: 700; color: var(--accent-soft); white-space: nowrap; }
  .art-head h4 { flex: 1; min-width: 0; margin: 0; font-size: 14.5px; font-weight: 700; line-height: 1.4; color: var(--text); }
  .art-head .tools { position: static; }
  .stars { display: inline-flex; flex-shrink: 0; }
  .art-body { margin: 4px 0 0 10px; }
  .art-body > .text { margin: 6px 0 0; line-height: 1.6; }

  /* ── Уровень 8: часть / пункт ── */
  .pt {
    position: relative;
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0 10px;
    margin-top: 10px;
    padding: 9px 68px 9px 8px;
    border-radius: 9px;
    scroll-margin: 140px;
    transition: background 0.15s var(--ease);
  }
  .pt.hov { background: rgba(255, 255, 255, 0.05); }
  .num { min-width: 34px; color: var(--accent-soft); font-weight: 700; font-size: 14.3px; line-height: 1.6; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .num.empty { color: var(--text-muted); }
  .num.wide { min-width: 58px; }
  .body { min-width: 0; }
  .text { font-size: 14.3px; line-height: 1.6; color: #dfe1e5; }
  .text.has-jur :global(p:first-child) { display: inline; }
  .jur { display: inline-block; flex-shrink: 0; vertical-align: 1px; margin-right: 2px; padding: 1px 7px; border-radius: 6px; font-size: 11.5px; font-weight: 700; background: var(--info-tint); color: var(--info); }
  .jur[data-j='Региональная'] { background: var(--success-tint, rgba(111, 220, 154, 0.12)); color: var(--success, #6fdc9a); }
  .jur[data-j='Финансовая'] { background: var(--accent-tint); color: var(--accent-soft); }

  /* ── Уровень 9: подпункт ── */
  .subs { margin-top: 4px; }
  .sub { position: relative; margin: 16px 0; padding: 2px 60px 2px 12px; border-left: 2px solid rgba(255, 195, 0, 0.4); scroll-margin: 140px; }
  .sub:last-child { margin-bottom: 4px; }
  .sn { display: block; font-size: 12px; font-weight: 700; color: var(--accent-soft); margin-bottom: 1px; }
  .sub > .text { font-size: 14px; line-height: 1.55; color: #d9dbe0; }

  /* ── Кнопки копировать / закрепить ── */
  .tools { position: absolute; top: 6px; right: 6px; display: flex; gap: 4px; }
  .sub > .tools { top: 0; right: 0; }
  /* Кнопки должны быть видны и в полупрозрачном окне поверх игры: светлый фон, светлая иконка, тонкая рамка */
  .tb { display: grid; place-items: center; width: 30px; height: 30px; border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 8px; background: rgba(255, 255, 255, 0.1); color: #ecebef; cursor: pointer; animation: tb-in 0.12s var(--ease); }
  .tb:hover { color: #fff; background: rgba(255, 255, 255, 0.18); border-color: rgba(255, 255, 255, 0.2); }
  .tb.on { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .tb.on:hover { background: var(--accent-soft); }
  @keyframes tb-in { from { opacity: 0; } }

  /* Переход из поиска: пункт мягко подсвечивается */
  .focused { animation: focus-pulse 2.4s var(--ease) both; }
  .sub.focused { border-radius: 0 8px 8px 0; }
  @keyframes focus-pulse {
    0%, 30% { background: rgba(255, 195, 0, 0.14); }
    100% { background: rgba(255, 195, 0, 0.04); }
  }

  /* ── Уровень 10: пометки плашкой ── */
  .ann { --k: #4da3ff; margin: 10px 0 4px; padding: 8px 12px; border-radius: 8px; background: color-mix(in srgb, var(--k) 8%, transparent); font-size: 13.6px; line-height: 1.55; color: var(--text-dim); }
  .ann.ok { --k: #3ddc84; }
  .ann.mute { --k: #8d939c; }
  .ann > b { display: block; font-size: 12px; font-weight: 700; color: var(--k); margin-bottom: 1px; }
  .blk-body > .ann { margin-bottom: 8px; }

  /* ── Уровень 14: поправки строкой ── */
  .am { margin-bottom: 6px; border-radius: 8px; background: rgba(255, 255, 255, 0.035); color: var(--text-muted); font-size: 12.5px; line-height: 1.45; }
  .am.warn { background: rgba(255, 195, 0, 0.06); color: #e9c766; }
  .am-line { display: flex; align-items: center; gap: 8px; padding: 5px 10px; }
  .am-line :global(svg) { flex-shrink: 0; }
  .am-t { flex: 1; min-width: 0; }
  .am-btn { flex-shrink: 0; border: 0; background: none; padding: 0; font: inherit; font-weight: 700; color: var(--accent-soft); cursor: pointer; white-space: nowrap; }
  .am-btn:hover { color: var(--accent); }
  .am-more { padding: 0 10px 8px; }
  .ed { margin-bottom: 6px; padding: 6px 10px; border-left: 2px solid var(--accent); border-radius: 0 6px 6px 0; background: rgba(0, 0, 0, 0.25); color: var(--text); font-size: 13.6px; line-height: 1.55; }
  .ed.old { border-left-color: var(--text-muted); color: var(--text-dim); text-decoration: line-through; text-decoration-color: rgba(255, 255, 255, 0.25); }
  .link { border: 0; background: none; padding: 0; color: var(--accent-soft); text-decoration: underline; text-underline-offset: 2px; font-size: inherit; cursor: pointer; }

  /* ── Уровень 13: картинки во всю ширину ── */
  figure { position: relative; margin: 12px 0 0; min-height: 140px; border-radius: 10px; overflow: hidden; }
  figure img { width: 100%; display: block; opacity: 0; transition: opacity 0.25s var(--ease); }
  .zoom { position: absolute; top: 8px; right: 8px; display: none; place-items: center; width: 30px; height: 30px; border: 0; border-radius: 8px; background: rgba(0, 0, 0, 0.6); color: #fff; cursor: pointer; }
  :global(figure.ready) { min-height: 0; background: none; }
  :global(figure.ready) img { opacity: 1; }
  :global(figure.ready) .zoom { display: grid; }
  :global(figure.banner) { display: none; }
  figcaption { display: none; font-size: var(--fs-xs); padding: 10px; }
  :global(figure.broken) { min-height: 0; background: var(--surface-2); }
  :global(figure.broken) img { display: none; }
  :global(figure.broken) figcaption { display: block; }
  .lightbox { position: fixed; inset: 0; z-index: 100; display: grid; place-items: center; padding: 40px; background: rgba(0, 0, 0, 0.85); cursor: zoom-out; }
  .lightbox img { max-width: 100%; max-height: 100%; border-radius: 10px; }
  .lightbox .close { position: absolute; top: 16px; right: 16px; }

  /* Узкое окно в игре: кнопки друг под другом, текст шире */
  @container doc (max-width: 760px) {
    .pt { padding-right: 42px; }
    .sub { padding-right: 36px; }
    .pt > .tools, .sub > .tools { flex-direction: column; }
  }
  @media (max-width: 479px) {
    .pt { padding-right: 8px; }
    .sub { padding-right: 8px; }
  }
</style>
