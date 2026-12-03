<script lang="ts">
  /**
   * Заметки (как Notes на Android) или напоминания (section). Один и тот же экран — в большом окне
   * и в окнах «Заметки» / «Напоминания» меню поверх игры (game = true: компактнее, без хлебных крошек).
   */
  import { tick, untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import { app } from '../state.svelte';
  import { notebook, NOTE_COLORS, TEMPLATES, agoText, colorHex, paperHex, leftText, nextAt, TAGS, tagOf, pieces, plain, FORMATS, type Fmt, type Note, type Reminder, type ReminderKind } from '../notes.svelte';

  let { game = false, section = 'notes' }: { game?: boolean; section?: 'notes' | 'reminders' } = $props();

  // Заметки и напоминания — два отдельных раздела «Инструментов» (04.12.2026: «это две разные функции»)
  const tab = $derived(section);
  /** Варианты вида заметок для выбора владельцем (03.12.2026): a — стикеры, b — список и страница, c — плитки.
   *  При разработке — game.html / ?nv=a|b|c */
  const NV = (import.meta.env.DEV && new URLSearchParams(location.search).get('nv')) || 'd';
  const pane = $derived(NV === 'b' && !game);
  // В виде «список и страница» всегда открыта какая-то заметка
  $effect(() => { if (pane && tab === 'notes' && !openId && notebook.sorted[0]) untrack(() => (openId = notebook.sorted[0]!.id)); });
  // ── Текст с форматами: поле, где номера/телефоны/суммы/ники видны плашками ──
  let rich: HTMLDivElement | undefined = $state();
  let richFor = '';
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const chip = (k: string, v: string) => `<span class="fmt fmt-${k}" contenteditable="false" data-k="${k}" title="Нажмите, чтобы убрать формат">${k === 'plate' ? '<small>SAN ANDREAS</small>' : ''}<b>${esc(v)}</b></span>`;
  const toHtml = (s: string) => pieces(s).map((pc) => (pc.marked ? chip(pc.t, pc.v) : esc(pc.v))).join('');
  // Открыли другую заметку — заполнить поле (при наборе не трогаем, иначе курсор прыгает)
  $effect(() => { if (!openId) richFor = ''; });
  $effect(() => {
    if (!rich || !open || open.kind !== 'text') return;
    if (richFor === open.id) return;
    richFor = open.id;
    rich.innerHTML = toHtml(open.text);
  });
  function serialize(el: HTMLElement): string {
    let out = '';
    const walk = (n: Node) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) out += c.textContent ?? '';
        else if (c instanceof HTMLElement) {
          if (c.dataset.k) out += `⟦${c.dataset.k}|${c.querySelector('b')?.textContent ?? c.textContent}⟧`;
          else if (c.tagName === 'BR') out += '\n';
          else { if (out && !out.endsWith('\n')) out += '\n'; walk(c); }
        }
      }
    };
    walk(el);
    return out.replace(/\n$/, '');
  }
  const syncRich = () => rich && set({ text: serialize(rich) });
  function richKey(e: KeyboardEvent) {
    if (e.key === 'Enter') { e.preventDefault(); document.execCommand('insertText', false, '\n'); }
  }
  function richPaste(e: ClipboardEvent) {
    e.preventDefault();
    document.execCommand('insertText', false, e.clipboardData?.getData('text/plain') ?? '');
  }
  // Нажали на плашку — убрать формат, оставить текст
  function richClick(e: MouseEvent) {
    const c = (e.target as HTMLElement).closest<HTMLElement>('.fmt');
    if (!c || !rich?.contains(c)) return;
    c.replaceWith(document.createTextNode(c.querySelector('b')?.textContent ?? ''));
    syncRich();
  }
  let paletteOpen = $state(false);
  /** Нажали формат, ничего не выделив — короткая подсказка */
  let fmtTip = $state(false);
  let tipTimer: ReturnType<typeof setTimeout> | undefined;
  /** Меню форматов над выделенным текстом */
  let menu = $state<{ x: number; y: number } | null>(null);
  function onSelect() {
    const sel = getSelection();
    if (!rich || !sel || sel.isCollapsed || !sel.rangeCount || !rich.contains(sel.anchorNode)) { menu = null; return; }
    const r = sel.getRangeAt(0).getBoundingClientRect();
    if (!r.width) { menu = null; return; }
    menu = { x: r.left + r.width / 2, y: r.top };
  }
  $effect(() => { document.addEventListener('selectionchange', onSelect); return () => document.removeEventListener('selectionchange', onSelect); });
  function applyFmt(k: Fmt) {
    const sel = getSelection();
    const tip = () => { fmtTip = true; clearTimeout(tipTimer); tipTimer = setTimeout(() => (fmtTip = false), 2600); };
    if (!rich || !sel?.rangeCount) { tip(); return; }
    const range = sel.getRangeAt(0);
    const text = range.toString().replace(/\s+/g, ' ').trim();
    if (!text || !rich.contains(range.commonAncestorContainer)) { tip(); return; }
    range.deleteContents();
    const tpl = document.createElement('template');
    tpl.innerHTML = chip(k, text);
    const node = tpl.content.firstChild!;
    range.insertNode(node);
    const after = document.createTextNode('\u00a0');
    node.parentNode!.insertBefore(after, node.nextSibling);
    sel.collapse(after, 1);
    menu = null;
    syncRich();
  }

  /** Переключить вид: строки текста ↔ пункты списка (ничего не теряется) */
  function toKind(kind: 'text' | 'list') {
    if (!open || open.kind === kind) return;
    if (kind === 'list') {
      const lines = plain(open.text).split('\n').map((s) => s.trim()).filter(Boolean);
      set({ kind, items: (lines.length ? lines : ['']).map((text) => ({ ...notebook.newItem(), text })) });
    } else {
      richFor = '';
      set({ kind, text: open.items.map((x) => x.text).filter((x) => x.trim()).join('\n') });
    }
  }
  async function addItem() {
    if (!open) return;
    set({ items: [...open.items, notebook.newItem()] });
    await tick();
    const all = document.querySelectorAll<HTMLInputElement>('.items input[type=text]');
    all[all.length - 1]?.focus();
  }

  function pick(id: string) { if (openId && openId !== id) notebook.dropIfEmpty(openId); openId = id; }
  let openId = $state<string | null>(null);
  let query = $state('');
  const open = $derived(notebook.notes.find((n) => n.id === openId) ?? null);

  const shown = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q) return notebook.sorted;
    return notebook.sorted.filter((n) => `${n.title} ${plain(n.text)} ${n.items.map((i) => i.text).join(' ')}`.toLowerCase().includes(q));
  });
  const activeReminders = $derived(notebook.reminders.filter((r) => r.on && !r.fired).length);
  const topNotes = $derived(shown.filter((n) => n.top));
  const restNotes = $derived(shown.filter((n) => !n.top));
  const live = $derived(notebook.upcoming.filter((r) => r.on && !r.fired));
  const idle = $derived(notebook.upcoming.filter((r) => !r.on || r.fired));

  const filled = (n: Note) => n.items.filter((i) => i.text.trim());
  const hm = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  function dayWord(at: number) {
    const d = new Date(at), n = new Date(notebook.now);
    const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(d) - day(n)) / 864e5);
    return diff === 0 ? 'сегодня' : diff === 1 ? 'завтра' : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  }
  /** Сколько прошло от постановки до срабатывания, 0–1 */
  const progress = (r: Reminder) => (r.start && r.next > r.start ? Math.min(1, Math.max(0, (notebook.now - r.start) / (r.next - r.start))) : 0);
  const notesWord = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'заметка' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'заметки' : 'заметок'}`;

  let titleField: HTMLInputElement | undefined = $state();
  async function create(kind: 'text' | 'list') {
    openId = notebook.add(kind).id;
    await tick();
    titleField?.focus();
  }
  function close() {
    paletteOpen = false;
    if (openId) notebook.dropIfEmpty(openId);
    openId = null;
  }
  const set = (patch: Partial<Note>) => open && notebook.update(open.id, patch);

  function setItem(i: number, patch: Partial<Note['items'][number]>) {
    if (!open) return;
    set({ items: open.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  }
  async function itemKey(e: KeyboardEvent, i: number) {
    if (!open) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      const items = [...open.items];
      items.splice(i + 1, 0, notebook.newItem());
      set({ items });
      await tick();
      (document.querySelectorAll<HTMLInputElement>('.items input[type=text]')[i + 1])?.focus();
    } else if (e.key === 'Backspace' && !open.items[i]!.text && open.items.length > 1) {
      e.preventDefault();
      set({ items: open.items.filter((_, j) => j !== i) });
      await tick();
      (document.querySelectorAll<HTMLInputElement>('.items input[type=text]')[Math.max(0, i - 1)])?.focus();
    }
  }

  // ── Новое напоминание ──
  let rText = $state('');
  let rKind = $state<ReminderKind>('in');
  let rMinutes = $state(30);
  let rTime = $state('20:00');
  let rMsk = $state(false);
  const QUICK = [5, 15, 30, 60, 120];
  function addReminder() {
    if (!rText.trim()) return;
    notebook.addReminder({ text: rText.trim(), kind: rKind, minutes: rMinutes, time: rTime, msk: rKind !== 'in' && rMsk });
    rText = '';
  }
  /** «2000», «20.00», «20 00», «9:5» → «20:00»; strict — только полностью набранное время */
  function normTime(s: string, strict = false): string {
    const m = s.replace(/[^0-9]/g, ' ').trim().match(/^(\d{1,2})\s*(\d{2})?$/) ?? s.replace(/\D/g, '').match(/^(\d{1,2})(\d{2})$/);
    if (!m) return strict ? '' : rTime;
    const h = Number(m[1]), mm = Number(m[2] ?? 0);
    if (h > 23 || mm > 59 || (strict && m[2] === undefined)) return strict ? '' : rTime;
    return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  /** ЧЧ:ММ по Москве → ЧЧ:ММ по часам компьютера */
  function localFromMsk(hm: string) {
    const d = new Date(nextAt(hm, true));
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  /** «Напомню через 30 мин», «Напомню сегодня в 20:00», «Каждый день в 04:00 МСК» */
  function summary() {
    if (rKind === 'in') return `Напомню ${leftText(rMinutes * 60e3)}`;
    const at = nextAt(rTime, rMsk);
    const when = `${dayWord(at)} в ${hm(at)}`;
    return rKind === 'daily' ? `Каждый день в ${rTime}${rMsk ? ' МСК' : ''}` : `Напомню ${when}`;
  }
  function useTemplate(t: (typeof TEMPLATES)[number]) {
    notebook.addReminder({ text: t.text, kind: t.kind, minutes: t.minutes, time: t.time, msk: t.msk });
  }
  const tplHint = (t: (typeof TEMPLATES)[number]) =>
    t.kind === 'in' ? (t.minutes! >= 60 ? `${t.minutes! / 60} ч` : `${t.minutes} мин`) : `${t.kind === 'daily' ? 'каждый день ' : ''}${t.time}${t.msk ? ' МСК' : ''}`;
  const plural = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'пункт' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'пункта' : 'пунктов');
</script>

<section class="notebook v-{NV}" class:game>
  {#if !game}<nav class="crumbs" aria-label="Где вы"><span>Инструменты</span><Icon name="chevron" size={13} /><span class="here">{tab === 'notes' ? 'Заметки' : 'Напоминания'}</span></nav>{/if}

  {#if !game}
    <header class="head">
      <div class="ttl">
        {#if tab === 'notes'}
          <h1>Заметки</h1>
          <p>{notesWord(notebook.notes.length)}</p>
        {:else}
          <h1>Напоминания</h1>
          <p>{#if activeReminders}{activeReminders} {activeReminders === 1 ? 'напоминание ждёт' : 'напоминания ждут'.replace('напоминания', activeReminders < 5 ? 'напоминания' : 'напоминаний')}{:else}Сейчас ничего не ждёт{/if}</p>
        {/if}
      </div>
    </header>
  {/if}

  {#if tab === 'notes'}
    <div class="bar">
      <label class="find"><Icon name="search" size={16} /><input type="search" bind:value={query} placeholder="Найти в заметках" aria-label="Найти в заметках" /></label>
      <button class="newnote" onclick={() => create('text')}><Icon name="plus" size={17} />Новая заметка</button>
    </div>

    {#if !notebook.notes.length}
      <div class="empty">
        <span class="empty-ico"><Icon name="note" size={24} /></span>
        <h2>Здесь будут ваши заметки</h2>
        <p>Номер дома, номер машины, телефон знакомого, кто сколько должен — запишите, чтобы не держать в голове. Нажмите «Новая заметка» — можно писать обычным текстом или сделать список с галочками.</p>
      </div>
    {:else if !shown.length}
      <p class="muted">Ничего не нашлось по «{query}».</p>
    {:else if pane}
      <div class="pane">
        <ul class="nlist" aria-label="Заметки">
          {#each [...topNotes, ...restNotes] as n (n.id)}
            {@const items = filled(n)}
            <li>
              <button class="nrow" class:sel={openId === n.id} style:--nc={colorHex(n.color)} class:tinted={n.color !== 'none'} onclick={() => pick(n.id)}>
                <span class="nr-main">
                  <b>{#if n.top}<Icon name="star" size={12} />{/if}{n.title || (n.kind === 'text' ? plain(n.text).split('\n')[0] : items[0]?.text) || 'Без названия'}</b>
                  <small>{#if n.kind === 'list'}{items.filter((i) => i.done).length} из {items.length}{' · '}{/if}{n.kind === 'text' ? (n.title ? plain(n.text).replace(/\n/g, ' ') : plain(n.text).split('\n').slice(1).join(' ')) : items.filter((i) => !i.done).map((i) => i.text).join(', ')}</small>
                </span>
                <span class="nr-side">
                  <span>{agoText(n.updated, notebook.now).replace('сегодня, ', '')}</span>
                  {#if app.isNotePinned(n.id)}<span class="ingame sm" title="Висит поверх игры"><Icon name="pin" size={11} /></span>{/if}
                </span>
              </button>
            </li>
          {/each}
        </ul>
        {#if open}
          <div class="editor inline" style:--nc={colorHex(open.color)} class:tinted={open.color !== 'none'}>{@render editorUI(true)}</div>
        {/if}
      </div>
    {:else}
      {#each NV === 'd' ? [{ key: 'all', label: '', list: [...topNotes, ...restNotes] }] : [{ key: 'top', label: 'Закреплённые', list: topNotes }, { key: 'rest', label: topNotes.length ? 'Остальные' : '', list: restNotes }] as sec (sec.key)}
        {#if sec.list.length}
          {#if sec.label}<p class="sec">{#if sec.key === 'top'}<Icon name="star" size={13} />{/if}{sec.label}</p>{/if}
          <div class="grid">
            {#each sec.list as n (n.id)}
              {@const items = filled(n)}
              {@const done = items.filter((i) => i.done).length}
              <div class="cw">
              <button class="card" style:--nc={colorHex(n.color)} style:--paper={paperHex(n.color)} class:tinted={n.color !== 'none'} class:bare={!n.title} onclick={() => (openId = n.id)}>

                {#if n.title || (NV !== 'd' && app.isNotePinned(n.id)) || (NV === 'd' && n.top)}
                  <span class="c-top">
                    {#if n.title}<b class="c-title">{n.title}</b>{/if}
                    {#if NV === 'd' && n.top}<span class="star" title="Закреплена наверху"><Icon name="star" size={14} /></span>{/if}
                    {#if NV !== 'd' && app.isNotePinned(n.id)}<span class="ingame" title="Висит окном поверх игры"><Icon name="pin" size={12} />В игре</span>{/if}
                  </span>
                {/if}
                {#if n.kind === 'text'}
                  {#if n.text}
                    {#if NV === 'd'}
                      <span class="c-body smart">{#each n.text.split('\n') as line, li (li)}<span class="ln">{#each pieces(line) as pc, pi (pi)}{#if pc.t === 'plate'}<span class="plate"><small>SAN ANDREAS</small>{pc.v}</span>{:else if pc.t === 'money'}<b class="money">{pc.v}</b>{:else if pc.t === 'nick'}<span class="nick">{pc.v}</span>{:else if pc.t === 'phone'}<span class="phone"><Icon name="phone" size={12} />{pc.v}</span>{:else}{pc.v}{/if}{/each}</span>{/each}</span>
                    {:else}<span class="c-body">{n.text}</span>{/if}
                  {/if}
                {:else}
                  <ul class="c-list">
                    {#each items.slice(0, 6) as i (i.id)}
                      <li class:done={i.done}><span class="tick">{#if i.done}<Icon name="check" size={11} />{/if}</span><span>{i.text}</span></li>
                    {/each}
                  </ul>
                  {#if items.length > 6}<span class="c-more">и ещё {items.length - 6}</span>{/if}
                {/if}
                <span class="c-foot">
                  <span>{agoText(n.updated, notebook.now)}</span>
                  {#if n.kind === 'list' && items.length}
                    <span class="prog"><i style:width="{(done / items.length) * 100}%"></i></span><span class="num">{done}/{items.length}</span>
                  {/if}
                </span>
              </button>
              {#if NV === 'd'}
                <button class="pinbtn" class:on={app.isNotePinned(n.id)} onclick={(e) => { e.stopPropagation(); void app.toggleNotePin(n.id, n.title); }}
                  title={app.isNotePinned(n.id) ? 'Убрать с экрана игры' : 'Закрепить поверх игры'} aria-label={app.isNotePinned(n.id) ? 'Убрать с экрана игры' : 'Закрепить поверх игры'} aria-pressed={app.isNotePinned(n.id)}><Icon name="pin" size={15} /></button>
              {/if}
              </div>
            {/each}
          </div>
        {/if}
      {/each}
    {/if}
  {:else}
    <div class="composer">
      <label class="rinput"><Icon name="bell" size={17} />
        <input type="text" bind:value={rText} placeholder="О чём напомнить?" maxlength="120" onkeydown={(e) => e.key === 'Enter' && addReminder()} aria-label="О чём напомнить" />
      </label>
      <div class="c-when">
        <div class="seg" role="radiogroup" aria-label="Когда">
          <button role="radio" aria-checked={rKind === 'in'} class:on={rKind === 'in'} onclick={() => (rKind = 'in')}>Через время</button>
          <button role="radio" aria-checked={rKind === 'at'} class:on={rKind === 'at'} onclick={() => (rKind = 'at')}>В точное время</button>
          <button role="radio" aria-checked={rKind === 'daily'} class:on={rKind === 'daily'} onclick={() => (rKind = 'daily')}>Каждый день</button>
        </div>
        {#if rKind === 'in'}
          <div class="opts">
            {#each QUICK as m (m)}<button class="opt" class:on={rMinutes === m} onclick={() => (rMinutes = m)}>{m >= 60 ? `${m / 60} ч` : `${m} мин`}</button>{/each}
            <label class="mins"><input type="number" min="1" max="1440" bind:value={rMinutes} aria-label="Минут" />мин</label>
          </div>
        {:else}
          <div class="opts">
            <input class="time" type="text" inputmode="numeric" maxlength="5" value={rTime} onblur={(e) => (e.currentTarget.value = rTime = normTime(e.currentTarget.value))} oninput={(e) => { const v = normTime(e.currentTarget.value, true); if (v) rTime = v; }} placeholder="20:00" aria-label="Время, часы и минуты" />
            <label class="msk"><input type="checkbox" bind:checked={rMsk} /><span class="sw"><i></i></span>по Москве</label>
            {#if rMsk && localFromMsk(rTime) !== rTime}<span class="conv">это {localFromMsk(rTime)} по вашим часам</span>{/if}
          </div>
        {/if}
      </div>
      <div class="c-go">
        <span class="c-sum">{rText.trim() ? summary() : 'Напишите, о чём напомнить'}</span>
        <button class="go" onclick={addReminder} disabled={!rText.trim()}><Icon name="bell" size={16} />Напомнить</button>
      </div>
    </div>

    <div class="quick">
      <span class="q-label">Частые:</span>
      {#each TEMPLATES as t (t.label)}
        <button class="qchip" onclick={() => useTemplate(t)} title="Напомнить: {t.text} — {tplHint(t)}"><Icon name={t.icon} size={14} />{t.label}<small>{tplHint(t)}</small></button>
      {/each}
    </div>
    <p class="works"><Icon name="info" size={14} />Напоминания срабатывают, пока NOVA HELPER запущен — можно свёрнутым в трее.</p>

    {#if !notebook.reminders.length}
      <div class="empty">
        <span class="empty-ico"><Icon name="bell" size={24} /></span>
        <h2>Напоминаний пока нет</h2>
        <p>Когда придёт время, программа покажет плашку прямо поверх игры и коротко прозвенит. Если игра не запущена — уведомление Windows.</p>
      </div>
    {:else}
      {#if live.length}
        <p class="sec">Скоро</p>
        <ul class="rems">
          {#each live as r (r.id)}
            <li class:daily={r.kind === 'daily'} style:--p={progress(r)}>
              <span class="when"><b>{hm(r.next)}</b><small>{dayWord(r.next)}</small></span>
              <span class="r-main">
                <b>{r.text}</b>
                <small>
                  <span class="left">{leftText(r.next - notebook.now)}</span>
                  {#if r.kind === 'daily'}<span class="tag"><Icon name="repeat" size={12} />каждый день</span>{/if}
                  {#if r.msk}<span class="tag">{r.time} МСК</span>{/if}
                </small>
              </span>
              <button class="switch" role="switch" aria-checked="true" aria-label="Выключить" title="Выключить" onclick={() => notebook.toggle(r.id)}><i></i></button>
              <button class="del" onclick={() => notebook.removeReminder(r.id)} aria-label="Удалить" title="Удалить"><Icon name="trash" size={16} /></button>
              <span class="track" aria-hidden="true"><i></i></span>
            </li>
          {/each}
        </ul>
      {/if}
      {#if idle.length}
        <p class="sec">Выключены и сработавшие</p>
        <ul class="rems idle">
          {#each idle as r (r.id)}
            <li>
              <span class="when"><Icon name={r.fired ? 'check' : 'clock'} size={18} /></span>
              <span class="r-main"><b>{r.text}</b><small>{r.fired ? 'Сработало' : 'Выключено'}</small></span>
              <button class="again" onclick={() => notebook.toggle(r.id)}><Icon name="refresh" size={14} />{r.fired ? 'Ещё раз' : 'Включить'}</button>
              <button class="del" onclick={() => notebook.removeReminder(r.id)} aria-label="Удалить" title="Удалить"><Icon name="trash" size={16} /></button>
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
  {/if}
</section>

{#snippet editorUI(inline: boolean)}
  {#if open}
    <div class="e-head">
      <input bind:this={titleField} class="e-title" type="text" value={open.title} oninput={(e) => set({ title: e.currentTarget.value })} placeholder="Заголовок" maxlength="80" />
      <button class="tg" class:on={open.top} aria-pressed={open.top} onclick={() => set({ top: !open.top })} title={open.top ? 'Убрать из закреплённых' : 'Закрепить наверху списка'}><Icon name="star" size={17} /></button>
      <button class="tg" class:on={app.isNotePinned(open.id)} aria-pressed={app.isNotePinned(open.id)} onclick={() => void app.toggleNotePin(open!.id, open!.title)} title={app.isNotePinned(open.id) ? 'Убрать с экрана игры' : 'Закрепить поверх игры'}><Icon name="pin" size={17} /></button>
    </div>

    {#if open.kind === 'text'}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <div class="e-text e-rich" bind:this={rich} contenteditable="true" role="textbox" tabindex="0" aria-multiline="true" aria-label="Текст заметки" data-ph="Напишите что-нибудь…"
        oninput={syncRich} onkeydown={richKey} onpaste={richPaste} onclick={richClick}></div>
    {:else}
      <ul class="items">
        {#each open.items as it, i (it.id)}
          <li class:done={it.done}>
            <button class="tick big" role="checkbox" aria-checked={it.done} aria-label="Выполнено" onclick={() => setItem(i, { done: !it.done })}>{#if it.done}<Icon name="check" size={13} />{/if}</button>
            <input type="text" value={it.text} oninput={(e) => setItem(i, { text: e.currentTarget.value })} onkeydown={(e) => itemKey(e, i)} placeholder="Пункт" />
            <button class="rm" onclick={() => set({ items: open!.items.length > 1 ? open!.items.filter((_, j) => j !== i) : [notebook.newItem()] })} title="Убрать пункт" aria-label="Убрать пункт"><Icon name="close" size={14} /></button>
          </li>
        {/each}
        <li class="add"><button onclick={addItem}><Icon name="plus" size={16} />Пункт</button></li>
      </ul>
    {/if}

    <div class="tools" role="toolbar" aria-label="Заметка">
      <div class="pop">
        <button class="tool" onclick={() => (paletteOpen = !paletteOpen)} aria-expanded={paletteOpen} title="Цвет заметки"><span class="cur" style:--dc={colorHex(open.color)} class:none={open.color === 'none'}></span></button>
        {#if paletteOpen}
          <div class="palette" role="radiogroup" aria-label="Цвет">
            {#each NOTE_COLORS as c (c.id)}
              <button role="radio" aria-checked={open.color === c.id} class="dot" class:on={open.color === c.id} class:none={c.id === 'none'} style:--dc={c.hex} title={c.label} aria-label={c.label} onclick={() => { set({ color: c.id }); paletteOpen = false; }}></button>
            {/each}
          </div>
        {/if}
      </div>
      <button class="tool" class:on={open.kind === 'list'} aria-pressed={open.kind === 'list'} onclick={() => toKind(open!.kind === 'list' ? 'text' : 'list')} title={open.kind === 'list' ? 'Сделать обычным текстом' : 'Сделать списком с галочками'}><Icon name="checklist" size={17} /><span>Список</span></button>
      {#if open.kind === 'text'}
        <span class="sep" aria-hidden="true"></span>
        {#each FORMATS as f (f.id)}
          <button class="tool" onmousedown={(e) => { e.preventDefault(); applyFmt(f.id); }} title="Выделите текст и нажмите — {f.id === 'plate' ? 'номер машины' : f.label.toLowerCase()}"><Icon name={f.icon} size={16} /><span>{f.label}</span></button>
        {/each}
      {/if}
      <span class="grow"></span>
      <button class="tool del" onclick={() => { if (app.isNotePinned(open!.id)) void app.toggleNotePin(open!.id, ''); notebook.remove(open!.id); openId = null; }} title="Удалить заметку" aria-label="Удалить заметку"><Icon name="trash" size={17} /></button>
      {#if !inline}<button class="done-btn" onclick={close}>Готово</button>{/if}
      {#if fmtTip}<span class="tip" role="status">Сначала выделите текст в заметке</span>{/if}
    </div>
  {/if}
{/snippet}


{#if open && !pane}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="scrim" onclick={close}></div>
  <div class="editor" role="dialog" aria-label="Заметка" style:--nc={colorHex(open.color)} class:tinted={open.color !== 'none'}
    onkeydown={(e) => e.key === 'Escape' && close()} tabindex="-1">
    {@render editorUI(false)}
  </div>
{/if}

<style>
  .notebook { --ease2: cubic-bezier(.16, 1, .3, 1); max-width: 1000px; padding: 22px 24px 64px; display: flex; flex-direction: column; gap: 14px; container-type: inline-size; }
  .notebook.game { padding: 14px 16px 18px; max-width: none; }
  .crumbs { display: flex; align-items: center; gap: 6px; font-size: var(--fs-xs); font-weight: 600; color: var(--text-muted); }
  .crumbs .here { color: var(--text-dim); }

  .head { display: flex; align-items: flex-end; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin-bottom: 4px; }
  .ttl h1 { margin: 0; font-size: 30px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.1; }
  .ttl p { margin: 6px 0 0; font-size: var(--fs-sm); color: var(--text-muted); }
  .tabs { display: inline-flex; gap: 4px; padding: 4px; border-radius: 14px; background: var(--bg); border: 1px solid var(--border); }
  .tabs button { display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 16px; border: 0; border-radius: 10px; background: none; color: var(--text-dim); font: inherit; font-size: var(--fs-sm); font-weight: 700; cursor: pointer; transition: background .2s var(--ease), color .2s var(--ease); }
  .tabs button:hover { color: var(--text); }
  .tabs button.on { background: var(--surface-2); color: var(--text); box-shadow: inset 0 0 0 1px var(--border-strong), 0 6px 16px -10px rgba(0, 0, 0, .8); }
  .tabs button.on :global(svg) { color: var(--accent); }
  .count { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; display: inline-grid; place-items: center; font-size: 11px; font-weight: 800; background: var(--accent); color: var(--on-accent); }

  .sec { display: flex; align-items: center; gap: 6px; margin: 8px 2px -2px; font-size: var(--fs-xs); font-weight: 700; color: var(--text-muted); }
  .sec :global(svg) { color: var(--accent); }
  .muted { color: var(--text-muted); font-size: var(--fs-sm); }

  /* ── Заметки ── */
  .bar { display: flex; gap: 10px; align-items: center; }
  .find { flex: 1; display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 14px; border-radius: 12px; background: var(--surface); border: 1px solid var(--border); color: var(--text-muted); transition: border-color .15s; }
  .find:focus-within { border-color: var(--border-strong); }
  .find input { flex: 1; min-width: 0; border: 0; background: none; color: var(--text); font: inherit; font-size: var(--fs-md); outline: none; }

  .grid { columns: 2 230px; column-gap: 12px; }
  .card { --nc: #3a3c42; break-inside: avoid; width: 100%; margin: 0 0 12px; display: flex; flex-direction: column; gap: 8px; text-align: left; position: relative; overflow: hidden;
    padding: 16px 16px 12px; border-radius: 16px; color: var(--text); font: inherit; cursor: pointer;
    background: var(--surface); border: 1px solid var(--border);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, .03);
    transition: border-color .2s var(--ease), transform .3s var(--ease2), box-shadow .3s var(--ease2); }
  .card.tinted { background: linear-gradient(155deg, color-mix(in oklab, var(--nc) 20%, var(--surface)) 0%, color-mix(in oklab, var(--nc) 6%, var(--surface)) 60%);
    border-color: color-mix(in oklab, var(--nc) 26%, var(--border)); }
  .card.tinted::before { content: ''; position: absolute; left: 16px; right: 16px; top: 0; height: 2px; border-radius: 0 0 2px 2px; background: var(--nc); opacity: .85; }
  .card:hover { border-color: color-mix(in oklab, var(--nc) 55%, var(--border-strong)); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .04), 0 18px 36px -24px color-mix(in oklab, var(--nc) 60%, #000); }
  :global(html.fx) .card:hover { transform: translateY(-2px); }
  .card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .c-top { display: flex; align-items: flex-start; gap: 10px; }
  .c-title { flex: 1; font-size: 16px; font-weight: 800; letter-spacing: -0.005em; line-height: 1.3; }
  .ingame { flex: none; display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px; border-radius: 999px; font-size: 11px; font-weight: 800; color: var(--on-accent); background: var(--accent); }
  .c-body { font-size: var(--fs-sm); color: color-mix(in oklab, var(--text-dim) 85%, var(--nc)); line-height: 1.55; white-space: pre-line; display: -webkit-box; -webkit-line-clamp: 8; line-clamp: 8; -webkit-box-orient: vertical; overflow: hidden; }
  .card.bare .c-body { font-size: var(--fs-md); color: var(--text); font-weight: 600; }
  .c-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: var(--fs-sm); color: var(--text-dim); }
  .c-list li { display: flex; align-items: center; gap: 9px; }
  .c-list li.done { color: var(--text-muted); }
  .c-list li.done span:last-child { text-decoration: line-through; text-decoration-color: color-mix(in oklab, var(--text-muted) 70%, transparent); }
  .tick { width: 16px; height: 16px; flex: none; border-radius: 5px; border: 1.6px solid color-mix(in oklab, var(--nc) 45%, var(--text-muted)); display: grid; place-items: center; color: var(--bg); background: none; padding: 0; }
  li.done .tick { background: color-mix(in oklab, var(--nc) 70%, var(--text-dim)); border-color: transparent; }
  .c-more { font-size: var(--fs-xs); color: var(--text-muted); padding-left: 25px; }
  .c-foot { display: flex; align-items: center; gap: 8px; margin-top: 2px; padding-top: 10px; border-top: 1px solid color-mix(in oklab, var(--nc) 14%, rgba(255, 255, 255, .05)); font-size: 11.5px; color: var(--text-muted); font-weight: 600; }
  .c-foot > span:first-child { flex: 1; }
  .prog { width: 46px; height: 4px; border-radius: 2px; background: rgba(255, 255, 255, .08); overflow: hidden; }
  .prog i { display: block; height: 100%; border-radius: inherit; background: color-mix(in oklab, var(--nc) 80%, var(--text-dim)); }
  .num { font-variant-numeric: tabular-nums; color: var(--text-dim); }

  .empty { display: grid; justify-items: center; text-align: center; gap: 8px; padding: 48px 20px; border-radius: 18px; background: radial-gradient(420px 180px at 50% 0%, var(--accent-tint), transparent 70%), var(--surface); border: 1px solid var(--border); }
  .empty-ico { width: 52px; height: 52px; border-radius: 16px; display: grid; place-items: center; background: var(--accent); color: var(--on-accent); box-shadow: 0 12px 30px -12px rgba(255, 195, 0, .6); }
  .empty h2 { margin: 8px 0 0; font-size: var(--fs-lg); font-weight: 800; }
  .empty p { margin: 0; max-width: 440px; color: var(--text-dim); font-size: var(--fs-sm); line-height: 1.6; }

  /* ── Редактор ── */
  .scrim { position: fixed; inset: 0; background: rgba(8, 9, 11, .62); backdrop-filter: blur(3px); z-index: 400; animation: fadein .2s var(--ease) backwards; }
  @keyframes fadein { from { opacity: 0; } }
  .editor { position: fixed; z-index: 401; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(560px, calc(100vw - 32px)); max-height: calc(100vh - 80px); overflow: auto;
    display: flex; flex-direction: column; gap: 12px; padding: 20px 20px 14px; border-radius: 22px; outline: none;
    background: var(--surface); border: 1px solid var(--border-strong); box-shadow: 0 40px 100px -30px rgba(0, 0, 0, .85), inset 0 1px 0 rgba(255, 255, 255, .04);
    animation: pop .35s var(--ease2) backwards; }
  @keyframes pop { from { opacity: 0; transform: translate(-50%, -48%) scale(.97); } }
  .editor.tinted { background: linear-gradient(160deg, color-mix(in oklab, var(--nc) 17%, var(--surface)) 0%, color-mix(in oklab, var(--nc) 5%, var(--surface)) 55%); border-color: color-mix(in oklab, var(--nc) 34%, var(--border-strong)); }
  .e-head { display: flex; align-items: center; gap: 6px; }
  .e-title { flex: 1; min-width: 0; border: 0; background: none; color: var(--text); font: inherit; font-size: 21px; font-weight: 800; letter-spacing: -0.01em; outline: none; padding: 2px 0; }
  .tg { width: 36px; height: 36px; border-radius: 10px; border: 0; background: none; color: var(--text-muted); display: grid; place-items: center; cursor: pointer; transition: background .15s, color .15s; }
  .tg:hover { background: rgba(255, 255, 255, .06); color: var(--text); }
  .tg.on { color: var(--accent); background: var(--accent-tint); }
  .e-text { border: 0; background: none; color: var(--text); font: inherit; font-size: var(--fs-md); line-height: 1.6; resize: vertical; min-height: 150px; outline: none; }
  .e-title::placeholder, .e-text::placeholder, .items input::placeholder { color: var(--text-muted); }
  .items { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  .items li { display: flex; align-items: center; gap: 12px; padding: 2px 0; }
  .tick.big { width: 20px; height: 20px; border-radius: 6px; cursor: pointer; }
  .items li.done .tick.big { background: var(--accent); color: var(--on-accent); }
  .items input { flex: 1; border: 0; background: none; color: var(--text); font: inherit; font-size: var(--fs-md); padding: 7px 0; outline: none; border-bottom: 1px solid transparent; }
  .items input:focus { border-bottom-color: color-mix(in oklab, var(--nc) 35%, var(--border-strong)); }
  .items li.done input { color: var(--text-muted); text-decoration: line-through; }
  .dot { width: 22px; height: 22px; border-radius: 50%; border: 0; background: var(--dc); cursor: pointer; padding: 0; transition: transform .2s var(--ease2), box-shadow .2s; }
  .dot:hover { transform: scale(1.12); }
  .dot.none { background: var(--surface-2); box-shadow: inset 0 0 0 1.5px var(--border-strong); }
  .dot.on { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--dc); }
  .dot.none.on { box-shadow: inset 0 0 0 1.5px var(--border-strong), 0 0 0 2px var(--surface), 0 0 0 4px var(--text-muted); }
  .grow { flex: 1; }
  .done-btn { height: 38px; padding: 0 20px; border-radius: 10px; border: 0; background: var(--accent); color: var(--on-accent); font: inherit; font-size: var(--fs-sm); font-weight: 800; cursor: pointer; }
  .done-btn:hover { background: var(--accent-soft); }

  /* ── Напоминания ── */
  .composer { display: grid; gap: 14px; padding: 16px; border-radius: 18px; background: var(--surface); border: 1px solid var(--border); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .03); }
  .rinput { flex: 1; display: flex; align-items: center; gap: 10px; height: 48px; padding: 0 14px; border-radius: 12px; background: var(--bg); border: 1px solid var(--border-strong); color: var(--accent); transition: border-color .15s, box-shadow .15s; }
  .rinput:focus-within { border-color: var(--accent-line); box-shadow: 0 0 0 4px rgba(255, 195, 0, .08); }
  .rinput input { flex: 1; min-width: 0; border: 0; background: none; color: var(--text); font: inherit; font-size: var(--fs-md); font-weight: 600; outline: none; }
  .rinput input::placeholder { color: var(--text-muted); font-weight: 500; }
  .go { height: 48px; padding: 0 22px; border-radius: 12px; border: 0; background: var(--accent); color: var(--on-accent); font: inherit; font-size: var(--fs-sm); font-weight: 800; cursor: pointer; transition: background .15s, opacity .15s; }
  .go:hover { background: var(--accent-soft); }
  .go:disabled { opacity: .4; cursor: default; }
  .c-when { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .seg { display: inline-flex; gap: 2px; padding: 3px; border-radius: 11px; background: var(--bg); border: 1px solid var(--border); }
  .seg button { height: 32px; padding: 0 13px; border: 0; border-radius: 8px; background: none; color: var(--text-dim); font: inherit; font-size: var(--fs-xs); font-weight: 700; cursor: pointer; }
  .seg button.on { background: var(--surface-3); color: var(--text); }
  .opts { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .opt { height: 32px; padding: 0 12px; border-radius: 9px; border: 1px solid transparent; background: none; color: var(--text-dim); font: inherit; font-size: var(--fs-xs); font-weight: 700; cursor: pointer; font-variant-numeric: tabular-nums; }
  .opt:hover { color: var(--text); background: var(--surface-2); }
  .opt.on { color: var(--accent); border-color: var(--accent-line); background: var(--accent-tint); }
  .mins { display: inline-flex; align-items: center; gap: 6px; margin-left: 4px; font-size: var(--fs-xs); color: var(--text-muted); font-weight: 600; }
  .mins input, .time { height: 32px; width: 58px; padding: 0 8px; border-radius: 9px; border: 1px solid var(--border-strong); background: var(--bg); color: var(--text); font: inherit; font-size: var(--fs-sm); font-weight: 700; font-variant-numeric: tabular-nums; color-scheme: dark; outline: none; }
  .time { width: 96px; }
  .msk { display: inline-flex; align-items: center; gap: 8px; font-size: var(--fs-xs); color: var(--text-dim); font-weight: 700; cursor: pointer; }
  .msk input { position: absolute; opacity: 0; pointer-events: none; }
  .sw { width: 30px; height: 18px; border-radius: 9px; background: var(--surface-3); position: relative; transition: background .15s; }
  .sw i { position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--text-dim); transition: transform .2s var(--ease2), background .15s; }
  .msk input:checked + .sw { background: var(--accent); }
  .msk input:checked + .sw i { transform: translateX(12px); background: var(--on-accent); }

  .rems { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .rems li { --rc: var(--accent); position: relative; overflow: hidden; display: flex; align-items: center; gap: 16px; padding: 14px 14px 16px 18px; border-radius: 16px; background: var(--surface); border: 1px solid var(--border); }
  .rems li.daily { --rc: var(--info); }
  .when { width: 64px; flex: none; display: grid; justify-items: start; gap: 1px; color: var(--text-muted); }
  .when b { font-size: 22px; font-weight: 800; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; color: var(--text); line-height: 1.1; }
  .when small { font-size: 11px; font-weight: 700; color: var(--rc); }
  .r-main { flex: 1; min-width: 0; display: grid; gap: 4px; padding-left: 16px; border-left: 1px solid var(--border); }
  .r-main b { font-size: var(--fs-md); font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .r-main small { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: var(--fs-xs); color: var(--text-muted); font-weight: 600; }
  .left { color: var(--text-dim); }
  .tag { display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 7px; border-radius: 6px; background: var(--surface-2); color: var(--text-dim); font-size: 11px; }
  .track { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: rgba(255, 255, 255, .04); }
  .track i { display: block; height: 100%; width: calc(var(--p) * 100%); background: linear-gradient(90deg, color-mix(in oklab, var(--rc) 40%, transparent), var(--rc)); border-radius: 0 2px 2px 0; transition: width 1s linear; }
  .switch { width: 40px; height: 24px; flex: none; border-radius: 12px; border: 0; background: var(--surface-3); position: relative; cursor: pointer; padding: 0; }
  .switch i { position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: var(--text-dim); transition: transform .2s var(--ease2), background .15s; }
  .switch[aria-checked='true'] { background: var(--rc); }
  .switch[aria-checked='true'] i { transform: translateX(16px); background: var(--bg); }
  .del { border: 0; background: none; color: var(--text-muted); padding: 7px; border-radius: 9px; cursor: pointer; display: grid; opacity: .5; transition: opacity .15s, color .15s, background .15s; }
  .rems li:hover .del { opacity: 1; }
  .del:hover { color: var(--danger); background: var(--danger-tint); }
  .rems.idle li { padding: 10px 14px 10px 18px; background: transparent; border-style: dashed; }
  .rems.idle .when { width: 64px; color: var(--text-muted); justify-items: center; }
  .rems.idle .r-main b { color: var(--text-dim); font-weight: 600; }
  .again { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 9px; border: 1px solid var(--border-strong); background: var(--surface); color: var(--text-dim); font: inherit; font-size: var(--fs-xs); font-weight: 700; cursor: pointer; }
  .again:hover { color: var(--text); border-color: var(--text-muted); }

  /* ── Вариант D (основной): в стиле NOVA — тема заметки косой плашкой, номера/деньги/ники подсвечены ── */
  .v-d .grid { columns: 2 250px; }
  .v-d .card { background: linear-gradient(180deg, color-mix(in oklab, var(--nc) 9%, var(--surface)) 0%, var(--surface) 90px); border-color: var(--border); padding-top: 14px; }
  .v-d .card.tinted::before { left: 0; right: 0; top: 0; height: 3px; border-radius: 0; background: linear-gradient(90deg, var(--nc), color-mix(in oklab, var(--nc) 0%, transparent)); }
  .v-d .card:hover { border-color: color-mix(in oklab, var(--nc) 45%, var(--border-strong)); }
  .theme { display: flex; align-items: center; gap: 8px; margin-bottom: 2px; }
  .slant { display: inline-flex; align-items: center; gap: 5px; height: 21px; padding: 0 12px 0 9px; font-family: 'NovaWord', var(--font); font-style: italic; font-weight: 900; font-size: 10.5px; letter-spacing: .04em; text-transform: uppercase; color: #121212; background: var(--nc); clip-path: polygon(6px 0, 100% 0, calc(100% - 6px) 100%, 0 100%); }
  .slant :global(svg) { transform: skewX(-8deg); }
  .c-top .star { color: var(--accent); display: grid; flex: none; padding-top: 3px; }
  .v-d .c-top + .c-body, .v-d .c-top + .c-list { margin-top: 0; }
  .smart { display: grid; gap: 6px; white-space: normal; -webkit-line-clamp: unset; line-clamp: unset; }
  .ln { display: block; line-height: 1.6; }
  .plate { display: inline-flex; flex-direction: column; align-items: center; vertical-align: middle; margin: -2px 2px; padding: 1px 7px 2px; border-radius: 4px; background: #f4f3ee; color: #1d3a8a; font-family: 'Manrope Variable', monospace; font-weight: 800; font-size: 12.5px; letter-spacing: .06em; line-height: 1.1; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .25), 0 0 0 1px rgba(255, 255, 255, .06); }
  .plate small { font-family: 'NovaWord', var(--font); font-style: italic; font-size: 5.5px; letter-spacing: .12em; color: #c0392b; font-weight: 900; }
  .money { color: var(--success); font-weight: 800; font-variant-numeric: tabular-nums; }
  .nick { display: inline-flex; align-items: center; height: 21px; padding: 0 7px; border-radius: 6px; background: var(--surface-3); color: var(--text); font-weight: 700; font-size: 12.5px; vertical-align: 1px; }
  .phone { display: inline-flex; align-items: center; gap: 4px; height: 21px; padding: 0 7px; border-radius: 6px; background: var(--info-tint); color: var(--info); font-weight: 700; font-size: 12.5px; font-variant-numeric: tabular-nums; vertical-align: 1px; }
  .v-d .card.bare .c-body { font-size: var(--fs-sm); font-weight: 500; color: var(--text-dim); }

  .cw { position: relative; break-inside: avoid; margin: 0 0 12px; }
  .v-d .cw .card { margin: 0; }
  .v-d .c-top { padding-right: 34px; }
  .pinbtn { position: absolute; top: 12px; right: 10px; display: grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: var(--radius-sm); background: none; color: var(--text-muted); opacity: 0; cursor: pointer; transition: background .15s var(--ease), color .15s var(--ease), opacity .15s var(--ease); }
  .cw:hover .pinbtn, .pinbtn:focus-visible, .pinbtn.on { opacity: 1; }
  .pinbtn:hover { background: var(--surface-2); color: var(--text); }
  .pinbtn.on { background: var(--accent); color: var(--on-accent); }
  .pinbtn.on:hover { background: var(--accent-soft); color: var(--on-accent); }
  .c-top .star { margin-left: auto; }

  .e-rich { white-space: pre-wrap; word-break: break-word; min-height: 160px; cursor: text; }
  .e-rich:empty::before { content: attr(data-ph); color: var(--text-muted); }
  .e-rich :global(.fmt) { cursor: pointer; user-select: all; }
  .e-rich :global(.fmt:hover) { outline: 1px dashed var(--text-muted); outline-offset: 2px; }
  .e-rich :global(.fmt-plate) { display: inline-flex; flex-direction: column; align-items: center; vertical-align: middle; margin: 0 2px; padding: 1px 7px 2px; border-radius: 4px; background: #f4f3ee; color: #1d3a8a; font-weight: 800; font-size: 13px; letter-spacing: .06em; line-height: 1.1; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .25); }
  .e-rich :global(.fmt-plate small) { font-family: 'NovaWord', var(--font); font-style: italic; font-size: 5.5px; letter-spacing: .12em; color: #c0392b; font-weight: 900; }
  .e-rich :global(.fmt-money b) { color: var(--success); font-weight: 800; }
  .e-rich :global(.fmt-nick) { display: inline-flex; align-items: center; height: 22px; padding: 0 7px; border-radius: 6px; background: var(--surface-3); font-weight: 700; font-size: 13.5px; vertical-align: 1px; }
  .e-rich :global(.fmt-phone) { display: inline-flex; align-items: center; height: 22px; padding: 0 7px; border-radius: 6px; background: var(--info-tint); color: var(--info); font-weight: 700; font-size: 13.5px; vertical-align: 1px; }
  .fmenu { position: fixed; z-index: 500; transform: translate(-50%, calc(-100% - 10px)); display: flex; gap: 2px; padding: 4px; border-radius: 12px; background: #0f1012; border: 1px solid var(--border-strong); box-shadow: 0 14px 36px -10px rgba(0, 0, 0, .8); animation: fm .18s var(--ease2) backwards; }
  @keyframes fm { from { opacity: 0; transform: translate(-50%, calc(-100% - 4px)); } }
  .fmenu::after { content: ''; position: absolute; left: 50%; bottom: -6px; width: 10px; height: 10px; background: #0f1012; border-right: 1px solid var(--border-strong); border-bottom: 1px solid var(--border-strong); transform: translateX(-50%) rotate(45deg); }
  .fmenu button { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 10px; border: 0; border-radius: 8px; background: none; color: var(--text); font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; white-space: nowrap; }
  .fmenu button:hover { background: var(--surface-2); }
  .fmenu button :global(svg) { color: var(--accent); }

  .newnote { display: inline-flex; align-items: center; gap: 8px; height: 44px; padding: 0 20px; border-radius: 12px; border: 0; background: var(--accent); color: var(--on-accent); font: inherit; font-size: var(--fs-sm); font-weight: 800; cursor: pointer; white-space: nowrap; }
  .newnote:hover { background: var(--accent-soft); }
  .items .rm { width: 28px; height: 28px; flex: none; border: 0; border-radius: 7px; background: none; color: var(--text-muted); display: grid; place-items: center; cursor: pointer; opacity: 0; transition: opacity .15s; }
  .items li:hover .rm, .items li:focus-within .rm { opacity: 1; }
  .items .rm:hover { color: var(--danger); background: var(--danger-tint); }

  .editor { width: min(680px, calc(100vw - 32px)); gap: 14px; }
  .e-rich { min-height: 180px; font-size: 15.5px; }
  .items .add button { display: inline-flex; align-items: center; gap: 12px; height: 36px; padding: 0; border: 0; background: none; color: var(--text-muted); font: inherit; font-size: var(--fs-md); cursor: pointer; }
  .items .add button :global(svg) { width: 20px; color: var(--text-muted); }
  .items .add button:hover, .items .add button:hover :global(svg) { color: var(--text); }
  .tools { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 2px; padding-top: 12px; border-top: 1px solid color-mix(in oklab, var(--nc, #3a3c42) 18%, var(--border)); }
  .tool { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 9px; border: 0; border-radius: 9px; background: none; color: var(--text-dim); font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; white-space: nowrap; transition: background .15s, color .15s; }
  .tool:hover { background: rgba(255, 255, 255, .06); color: var(--text); }
  .tool.on { color: var(--accent); background: var(--accent-tint); }
  .tool.del:hover { color: var(--danger); background: var(--danger-tint); }
  .sep { width: 1px; height: 20px; margin: 0 6px; background: var(--border-strong); }
  .cur { width: 18px; height: 18px; border-radius: 50%; background: var(--dc); box-shadow: 0 0 0 2px var(--surface), 0 0 0 3px rgba(255, 255, 255, .18); }
  .cur.none { background: var(--surface-3); }
  .pop { position: relative; }
  .palette { position: absolute; left: -4px; bottom: calc(100% + 8px); display: flex; gap: 8px; padding: 10px 12px; border-radius: 14px; background: #0f1012; border: 1px solid var(--border-strong); box-shadow: 0 16px 40px -12px rgba(0, 0, 0, .8); z-index: 2; }
  .tip { position: absolute; left: 50%; bottom: calc(100% + 6px); transform: translateX(-50%); padding: 7px 12px; border-radius: 9px; background: #0f1012; border: 1px solid var(--accent-line); color: var(--text); font-size: 12.5px; font-weight: 700; white-space: nowrap; pointer-events: none; animation: fadein .2s var(--ease) backwards; }
  .tools .done-btn { margin-left: 6px; }
  @container (max-width: 520px) { .tool span { display: none; } }

  .composer { gap: 12px; }
  .c-go { display: flex; align-items: center; gap: 12px; padding-top: 12px; border-top: 1px solid var(--border); }
  .c-sum { flex: 1; font-size: var(--fs-sm); color: var(--text-dim); font-weight: 600; }
  .go { display: inline-flex; align-items: center; gap: 8px; height: 42px; }
  .conv { font-size: var(--fs-xs); color: var(--text-muted); font-weight: 600; }
  .quick { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: -2px; }
  .q-label { font-size: var(--fs-xs); color: var(--text-muted); font-weight: 700; margin-right: 2px; }
  .qchip { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 11px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface); color: var(--text-dim); font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; }
  .qchip :global(svg) { color: var(--accent); }
  .qchip small { color: var(--text-muted); font-weight: 600; }
  .qchip:hover { color: var(--text); border-color: var(--accent-line); }

  .time { width: 76px; text-align: center; font-size: 15px; letter-spacing: .02em; }
  @container (max-width: 560px) {
    .c-go { flex-direction: column; align-items: stretch; gap: 10px; }
    .c-sum { text-align: center; }
  }

  .works { display: flex; align-items: center; gap: 8px; margin: 0; font-size: var(--fs-xs); color: var(--text-muted); font-weight: 600; }

  /* ── Вариант A: стикеры — заметки как цветная бумага ── */
  .v-a .card { background: var(--paper); border-color: transparent; color: #1b1a17; box-shadow: 0 1px 0 rgba(255, 255, 255, .25) inset, 0 14px 30px -18px rgba(0, 0, 0, .9); border-radius: 6px 6px 18px 6px; }
  .v-a .card:not(.tinted) { color: var(--text); background: var(--paper); box-shadow: inset 0 0 0 1px var(--border-strong); }
  .v-a .card.tinted::before { display: none; }
  .v-a .card.tinted::after { content: ''; position: absolute; right: 0; bottom: 0; width: 22px; height: 22px; background: linear-gradient(135deg, transparent 50%, rgba(0, 0, 0, .16) 50%); border-radius: 0 0 18px 0; }
  .v-a .card.tinted .c-title { color: #14130f; }
  .v-a .card.tinted .c-body, .v-a .card.tinted .c-list { color: rgba(20, 19, 15, .78); }
  .v-a .card.tinted .c-list li.done { color: rgba(20, 19, 15, .45); }
  .v-a .card.tinted .tick { border-color: rgba(20, 19, 15, .45); }
  .v-a .card.tinted li.done .tick { background: rgba(20, 19, 15, .7); color: var(--paper); }
  .v-a .card.tinted .c-foot { color: rgba(20, 19, 15, .55); border-top-color: rgba(20, 19, 15, .12); }
  .v-a .card.tinted .ingame { background: #14130f; color: var(--paper); }
  .v-a .card.tinted .prog { background: rgba(20, 19, 15, .12); }
  .v-a .card.tinted .prog i { background: rgba(20, 19, 15, .7); }
  .v-a .card.tinted .num { color: rgba(20, 19, 15, .7); }
  .v-a .card:hover { box-shadow: 0 1px 0 rgba(255, 255, 255, .25) inset, 0 22px 40px -18px rgba(0, 0, 0, .95); }

  /* ── Вариант C: плитки — тёмные, одинаковой высоты, цвет только точкой ── */
  .v-c .grid { columns: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
  .v-c .card { margin: 0; height: 196px; background: var(--surface); border-color: var(--border); }
  .v-c .card.tinted { background: var(--surface); border-color: var(--border); }
  .v-c .card.tinted::before { left: 16px; right: auto; top: 20px; width: 8px; height: 8px; border-radius: 50%; }
  .v-c .card.tinted .c-top { padding-left: 16px; }
  .v-c .c-body { -webkit-line-clamp: 4; line-clamp: 4; color: var(--text-dim); }
  .v-c .c-list li:nth-child(n + 4) { display: none; }
  .v-c .c-foot { margin-top: auto; }
  .v-c .card:hover { border-color: color-mix(in oklab, var(--nc) 60%, var(--border-strong)); }

  /* ── Вариант B: список слева, заметка справа (как Notes на компьютере) ── */
  .pane { display: grid; grid-template-columns: minmax(240px, 34%) 1fr; gap: 0; min-height: 460px; border-radius: 18px; border: 1px solid var(--border); background: var(--surface); overflow: hidden; }
  .nlist { list-style: none; margin: 0; padding: 8px; display: grid; align-content: start; gap: 2px; border-right: 1px solid var(--border); background: var(--bg); overflow: auto; max-height: 640px; }
  .nrow { --nc: #3a3c42; width: 100%; display: flex; gap: 10px; align-items: flex-start; padding: 11px 12px 11px 14px; border: 0; border-radius: 12px; background: none; color: var(--text); font: inherit; text-align: left; cursor: pointer; position: relative; }
  .nrow.tinted::before { content: ''; position: absolute; left: 4px; top: 13px; bottom: 13px; width: 3px; border-radius: 2px; background: var(--nc); }
  .nrow:hover { background: var(--surface); }
  .nrow.sel { background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--border-strong); }
  .nr-main { flex: 1; min-width: 0; display: grid; gap: 3px; }
  .nr-main b { display: flex; align-items: center; gap: 5px; font-size: var(--fs-sm); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nr-main b :global(svg) { color: var(--accent); flex: none; }
  .nr-main small { font-size: 12px; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nr-side { display: grid; justify-items: end; gap: 5px; font-size: 11px; color: var(--text-muted); font-weight: 600; flex: none; }
  .ingame.sm { height: 18px; padding: 0 5px; }
  .editor.inline { position: static; transform: none; width: auto; max-height: none; border: 0; border-radius: 0; box-shadow: none; animation: none; padding: 22px 26px 16px; background: var(--surface); }
  .editor.inline.tinted { background: linear-gradient(180deg, color-mix(in oklab, var(--nc) 12%, var(--surface)) 0%, var(--surface) 240px); }
  .editor.inline .e-text { flex: 1; min-height: 260px; resize: none; }
  @container (max-width: 620px) { .pane { grid-template-columns: 1fr; } .nlist { border-right: 0; border-bottom: 1px solid var(--border); max-height: 240px; } }

  @container (max-width: 560px) {
    .go { width: 100%; }
    .when { width: 54px; }
    .when b { font-size: 19px; }
    .r-main { padding-left: 12px; }
  }
  @media (prefers-reduced-motion: reduce) { .editor, .scrim { animation: none; } .track i { transition: none; } }
</style>
