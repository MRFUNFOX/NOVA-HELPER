<script lang="ts">
  /**
   * Блокнот: заметки (как Notes на Android) и напоминания. Один и тот же экран — в большом окне
   * и в окне «Блокнот» меню поверх игры (game = true: компактнее, без хлебных крошек).
   */
  import { tick, untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import { notebook, NOTE_COLORS, TEMPLATES, colorHex, leftText, whenText, type Note, type ReminderKind } from '../notes.svelte';

  let { game = false, initialTab = 'notes' }: { game?: boolean; initialTab?: 'notes' | 'reminders' } = $props();

  let tab = $state<'notes' | 'reminders'>(untrack(() => initialTab));
  let openId = $state<string | null>(null);
  let query = $state('');
  const open = $derived(notebook.notes.find((n) => n.id === openId) ?? null);

  const shown = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q) return notebook.sorted;
    return notebook.sorted.filter((n) => `${n.title} ${n.text} ${n.items.map((i) => i.text).join(' ')}`.toLowerCase().includes(q));
  });
  const activeReminders = $derived(notebook.reminders.filter((r) => r.on && !r.fired).length);

  let titleField: HTMLInputElement | undefined = $state();
  async function create(kind: 'text' | 'list') {
    openId = notebook.add(kind).id;
    await tick();
    titleField?.focus();
  }
  function close() {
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
  function useTemplate(t: (typeof TEMPLATES)[number]) {
    notebook.addReminder({ text: t.text, kind: t.kind, minutes: t.minutes, time: t.time, msk: t.msk });
  }
  const tplHint = (t: (typeof TEMPLATES)[number]) =>
    t.kind === 'in' ? (t.minutes! >= 60 ? `${t.minutes! / 60} ч` : `${t.minutes} мин`) : `${t.kind === 'daily' ? 'каждый день ' : ''}${t.time}${t.msk ? ' МСК' : ''}`;
  const plural = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'пункт' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'пункта' : 'пунктов');
</script>

<section class="notebook" class:game>
  {#if !game}<nav class="crumbs" aria-label="Где вы"><span>Инструменты</span><Icon name="chevron" size={13} /><span class="here">Блокнот</span></nav>{/if}

  <div class="head">
    {#if !game}<h1>Блокнот</h1>{/if}
    <div class="segmented" role="tablist" aria-label="Раздел блокнота">
      <button role="tab" aria-selected={tab === 'notes'} class:on={tab === 'notes'} onclick={() => (tab = 'notes')}><Icon name="note" size={15} />Заметки</button>
      <button role="tab" aria-selected={tab === 'reminders'} class:on={tab === 'reminders'} onclick={() => (tab = 'reminders')}><Icon name="bell" size={15} />Напоминания{#if activeReminders}<span class="count">{activeReminders}</span>{/if}</button>
    </div>
  </div>

  {#if tab === 'notes'}
    <div class="bar">
      <label class="find"><Icon name="search" size={15} /><input type="search" bind:value={query} placeholder="Найти в заметках" aria-label="Найти в заметках" /></label>
      <button class="btn primary" onclick={() => create('text')}><Icon name="plus" size={16} />Заметка</button>
      <button class="btn" onclick={() => create('list')}><Icon name="checklist" size={16} />Список</button>
    </div>

    {#if !notebook.notes.length}
      <div class="empty">
        <span class="empty-ico"><Icon name="note" size={22} /></span>
        <h2>Здесь будут ваши заметки</h2>
        <p>Номер дома, номер машины, телефон знакомого, кто сколько должен — запишите, чтобы не держать в голове. Любую заметку можно повесить окном поверх игры.</p>
      </div>
    {:else if !shown.length}
      <p class="muted">Ничего не нашлось по «{query}».</p>
    {:else}
      <div class="grid">
        {#each shown as n (n.id)}
          <button class="card" style:--nc={colorHex(n.color)} class:tinted={n.color !== 'none'} onclick={() => (openId = n.id)}>
            <span class="marks">
              {#if n.top}<span title="Сверху"><Icon name="star" size={13} /></span>{/if}
              {#if n.overGame}<span class="over" title="Поверх игры"><Icon name="pin" size={13} /></span>{/if}
            </span>
            {#if n.title}<b class="t">{n.title}</b>{/if}
            {#if n.kind === 'text'}
              {#if n.text}<span class="body">{n.text}</span>{/if}
            {:else}
              <ul class="mini">
                {#each n.items.filter((i) => i.text).slice(0, 6) as i (i.id)}
                  <li class:done={i.done}><span class="box">{#if i.done}<Icon name="check" size={10} />{/if}</span>{i.text}</li>
                {/each}
              </ul>
              {#if n.items.filter((i) => i.text).length > 6}<span class="more">ещё {n.items.filter((i) => i.text).length - 6}</span>{/if}
            {/if}
          </button>
        {/each}
      </div>
    {/if}
  {:else}
    <div class="new">
      <input class="rtext" type="text" bind:value={rText} placeholder="О чём напомнить? Например: забрать машину со штрафстоянки" maxlength="120"
        onkeydown={(e) => e.key === 'Enter' && addReminder()} aria-label="О чём напомнить" />
      <div class="when">
        <div class="segmented sm" role="radiogroup" aria-label="Когда">
          <button role="radio" aria-checked={rKind === 'in'} class:on={rKind === 'in'} onclick={() => (rKind = 'in')}>Через</button>
          <button role="radio" aria-checked={rKind === 'at'} class:on={rKind === 'at'} onclick={() => (rKind = 'at')}>В время</button>
          <button role="radio" aria-checked={rKind === 'daily'} class:on={rKind === 'daily'} onclick={() => (rKind = 'daily')}>Каждый день</button>
        </div>
        {#if rKind === 'in'}
          <div class="chips">
            {#each QUICK as m (m)}<button class="chip" class:on={rMinutes === m} onclick={() => (rMinutes = m)}>{m >= 60 ? `${m / 60} ч` : `${m} мин`}</button>{/each}
            <label class="minutes"><input type="number" min="1" max="1440" bind:value={rMinutes} aria-label="Минут" /><span>мин</span></label>
          </div>
        {:else}
          <div class="chips">
            <input class="time" type="time" bind:value={rTime} aria-label="Время" />
            <label class="msk"><input type="checkbox" bind:checked={rMsk} />по Москве</label>
          </div>
        {/if}
        <button class="btn primary add" onclick={addReminder} disabled={!rText.trim()}><Icon name="bell" size={16} />Напомнить</button>
      </div>
      <div class="tpl">
        <span class="tpl-label">Быстро:</span>
        {#each TEMPLATES as t (t.label)}
          <button class="chip ghost" onclick={() => useTemplate(t)} title="{t.text} — {tplHint(t)}">{t.label}<small>{tplHint(t)}</small></button>
        {/each}
      </div>
    </div>

    {#if !notebook.reminders.length}
      <div class="empty">
        <span class="empty-ico"><Icon name="bell" size={22} /></span>
        <h2>Напоминаний пока нет</h2>
        <p>Когда придёт время, программа покажет плашку прямо поверх игры и коротко прозвенит. Если игра не запущена — уведомление Windows.</p>
      </div>
    {:else}
      <ul class="rems">
        {#each notebook.upcoming as r (r.id)}
          {@const live = r.on && !r.fired}
          <li class:off={!live}>
            <span class="r-ico" class:daily={r.kind === 'daily'}><Icon name={r.kind === 'daily' ? 'repeat' : 'clock'} size={17} /></span>
            <span class="r-main">
              <b>{r.text}</b>
              <small>
                {#if r.fired}Сработало
                {:else if !r.on}Выключено
                {:else}{whenText(r.next, notebook.now)}{r.msk ? ` (${r.time} МСК)` : ''} · {leftText(r.next - notebook.now)}{/if}
                {#if r.kind === 'daily'} · каждый день{/if}
              </small>
            </span>
            <button class="switch" role="switch" aria-checked={live} aria-label={live ? 'Выключить' : 'Включить'} onclick={() => notebook.toggle(r.id)} title={r.fired ? 'Запустить снова' : live ? 'Выключить' : 'Включить'}><i></i></button>
            <button class="del" onclick={() => notebook.removeReminder(r.id)} aria-label="Удалить" title="Удалить"><Icon name="trash" size={16} /></button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</section>

{#if open}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="scrim" onclick={close}></div>
  <div class="editor" role="dialog" aria-label="Заметка" style:--nc={colorHex(open.color)} class:tinted={open.color !== 'none'}
    onkeydown={(e) => e.key === 'Escape' && close()} tabindex="-1">
    <input bind:this={titleField} class="e-title" type="text" value={open.title} oninput={(e) => set({ title: e.currentTarget.value })} placeholder="Заголовок" maxlength="80" />
    {#if open.kind === 'text'}
      <textarea class="e-text" value={open.text} oninput={(e) => set({ text: e.currentTarget.value })} placeholder="Заметка…" rows="8"></textarea>
    {:else}
      <ul class="items">
        {#each open.items as it, i (it.id)}
          <li class:done={it.done}>
            <input type="checkbox" checked={it.done} onchange={(e) => setItem(i, { done: e.currentTarget.checked })} aria-label="Готово" />
            <input type="text" value={it.text} oninput={(e) => setItem(i, { text: e.currentTarget.value })} onkeydown={(e) => itemKey(e, i)} placeholder="Пункт списка" />
          </li>
        {/each}
      </ul>
      <p class="e-hint">Enter — новый пункт · {open.items.filter((x) => x.done).length} из {open.items.length} {plural(open.items.length)} готово</p>
    {/if}
    <div class="e-colors" role="radiogroup" aria-label="Цвет">
      {#each NOTE_COLORS as c (c.id)}
        <button role="radio" aria-checked={open.color === c.id} class="dot" class:on={open.color === c.id} class:none={c.id === 'none'} style:--dc={c.hex} title={c.label} aria-label={c.label} onclick={() => set({ color: c.id })}></button>
      {/each}
    </div>
    <div class="e-actions">
      <button class="btn sm" class:active={open.top} onclick={() => set({ top: !open.top })}><Icon name="star" size={14} />{open.top ? 'Сверху' : 'Наверх'}</button>
      <button class="btn sm" class:active={open.overGame} onclick={() => set({ overGame: !open.overGame })}><Icon name="pin" size={14} />{open.overGame ? 'Висит поверх игры' : 'Поверх игры'}</button>
      <span class="grow"></span>
      <button class="btn sm ghost" onclick={() => { notebook.remove(open.id); openId = null; }} title="Удалить заметку"><Icon name="trash" size={14} />Удалить</button>
      <button class="btn sm primary" onclick={close}>Готово</button>
    </div>
  </div>
{/if}

<style>
  .notebook { max-width: 980px; padding: 22px 24px 64px; display: flex; flex-direction: column; gap: 14px; container-type: inline-size; }
  .notebook.game { padding: 14px 16px 18px; max-width: none; }
  .crumbs { display: flex; align-items: center; gap: 6px; font-size: var(--fs-xs); font-weight: 600; color: var(--text-muted); }
  .crumbs .here { color: var(--text-dim); }
  .head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .game .head { justify-content: flex-start; }
  h1 { margin: 0; font-size: var(--fs-2xl); font-weight: 800; letter-spacing: -0.01em; }
  .segmented { display: inline-flex; padding: 3px; gap: 2px; border-radius: var(--radius); background: var(--bg); border: 1px solid var(--border-strong); }
  .segmented button { display: inline-flex; align-items: center; gap: 7px; border: 0; background: none; padding: 7px 14px; border-radius: var(--radius-sm); font-size: var(--fs-sm); font-weight: 600; color: var(--text-dim); transition: background .15s var(--ease), color .15s var(--ease); }
  .segmented button.on { background: var(--accent); color: var(--on-accent); }
  .segmented.sm button { padding: 6px 11px; font-size: var(--fs-xs); }
  .count { min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; display: inline-grid; place-items: center; font-size: 11px; font-weight: 800; background: rgba(0, 0, 0, .18); }
  .segmented button:not(.on) .count { background: var(--accent-tint); color: var(--accent); }

  /* ── Заметки ── */
  .bar { display: flex; gap: 8px; align-items: center; }
  .find { flex: 1; display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 12px; border-radius: var(--radius); background: var(--surface); border: 1px solid var(--border); color: var(--text-muted); }
  .find input { flex: 1; min-width: 0; border: 0; background: none; color: var(--text); font: inherit; font-size: var(--fs-sm); outline: none; }
  .bar .btn { height: 38px; }

  .grid { columns: 2 220px; column-gap: 12px; }
  .card { break-inside: avoid; width: 100%; margin: 0 0 12px; display: flex; flex-direction: column; gap: 6px; text-align: left; position: relative;
    padding: 14px 16px 15px; border-radius: 14px; color: var(--text); font: inherit; cursor: pointer;
    background: var(--surface); border: 1px solid var(--border); transition: border-color .15s var(--ease), transform .15s var(--ease), background .15s var(--ease); }
  .card.tinted { background: color-mix(in oklab, var(--nc) 13%, var(--surface)); border-color: color-mix(in oklab, var(--nc) 32%, transparent); }
  .card:hover { border-color: color-mix(in oklab, var(--nc) 60%, var(--border-strong)); }
  .card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .marks { position: absolute; top: 12px; right: 12px; display: flex; gap: 6px; color: var(--text-muted); }
  .marks .over { color: var(--accent); }
  .t { font-size: var(--fs-md); font-weight: 700; padding-right: 40px; line-height: 1.3; }
  .body { font-size: var(--fs-sm); color: var(--text-dim); line-height: 1.5; white-space: pre-line; display: -webkit-box; -webkit-line-clamp: 8; line-clamp: 8; -webkit-box-orient: vertical; overflow: hidden; }
  .mini { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; font-size: var(--fs-sm); color: var(--text-dim); }
  .mini li { display: flex; align-items: center; gap: 8px; }
  .mini li.done { color: var(--text-muted); text-decoration: line-through; }
  .box { width: 14px; height: 14px; flex: none; border-radius: 4px; border: 1.5px solid var(--text-muted); display: grid; place-items: center; }
  .mini li.done .box { background: var(--text-muted); border-color: transparent; color: var(--bg); }
  .more { font-size: var(--fs-xs); color: var(--text-muted); }

  .empty { display: grid; justify-items: center; text-align: center; gap: 8px; padding: 40px 20px; border: 1px dashed var(--border-strong); border-radius: var(--radius-lg); }
  .empty-ico { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; background: var(--accent-tint); color: var(--accent); }
  .empty h2 { margin: 6px 0 0; font-size: var(--fs-lg); }
  .empty p { margin: 0; max-width: 430px; color: var(--text-dim); font-size: var(--fs-sm); line-height: 1.55; }
  .muted { color: var(--text-muted); font-size: var(--fs-sm); }

  /* Редактор */
  .scrim { position: fixed; inset: 0; background: rgba(0, 0, 0, .5); z-index: 40; }
  .editor { position: fixed; z-index: 41; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(520px, calc(100vw - 32px)); max-height: calc(100vh - 80px); overflow: auto;
    display: flex; flex-direction: column; gap: 10px; padding: 18px 18px 14px; border-radius: 18px; outline: none;
    background: var(--surface); border: 1px solid var(--border-strong); box-shadow: 0 30px 80px -20px rgba(0, 0, 0, .7); }
  .editor.tinted { background: color-mix(in oklab, var(--nc) 12%, var(--surface)); border-color: color-mix(in oklab, var(--nc) 40%, transparent); }
  .e-title { border: 0; background: none; color: var(--text); font: inherit; font-size: var(--fs-lg); font-weight: 800; outline: none; padding: 2px 0; }
  .e-text { border: 0; background: none; color: var(--text); font: inherit; font-size: var(--fs-md); line-height: 1.55; resize: vertical; min-height: 140px; outline: none; }
  .e-title::placeholder, .e-text::placeholder, .items input[type=text]::placeholder { color: var(--text-muted); }
  .items { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .items li { display: flex; align-items: center; gap: 10px; }
  .items input[type=checkbox] { width: 17px; height: 17px; accent-color: var(--accent); flex: none; }
  .items input[type=text] { flex: 1; border: 0; background: none; color: var(--text); font: inherit; font-size: var(--fs-md); padding: 5px 0; outline: none; border-bottom: 1px solid transparent; }
  .items input[type=text]:focus { border-bottom-color: var(--border-strong); }
  .items li.done input[type=text] { color: var(--text-muted); text-decoration: line-through; }
  .e-hint { margin: 0; font-size: var(--fs-xs); color: var(--text-muted); }
  .e-colors { display: flex; gap: 8px; padding-top: 4px; }
  .dot { width: 24px; height: 24px; border-radius: 50%; border: 2px solid transparent; background: var(--dc); cursor: pointer; padding: 0; box-shadow: inset 0 0 0 2px var(--surface); }
  .dot.none { background: var(--surface-2); border-color: var(--border-strong); box-shadow: none; }
  .dot.on { border-color: var(--text); }
  .e-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding-top: 6px; border-top: 1px solid color-mix(in oklab, var(--nc) 20%, var(--border)); }
  .e-actions .grow { flex: 1; }
  .e-actions .btn.active { border-color: var(--accent-line); color: var(--accent); background: var(--accent-tint); }

  /* ── Напоминания ── */
  .new { display: grid; gap: 12px; padding: 16px; border-radius: var(--radius-lg); background: var(--surface); border: 1px solid var(--border); }
  .rtext { height: 42px; padding: 0 14px; border-radius: var(--radius); border: 1px solid var(--border-strong); background: var(--bg); color: var(--text); font: inherit; font-size: var(--fs-md); outline: none; }
  .rtext:focus { border-color: var(--accent-line); }
  .when { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .chip { height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--border-strong); background: var(--bg); color: var(--text-dim); font: inherit; font-size: var(--fs-xs); font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
  .chip:hover { color: var(--text); border-color: var(--text-muted); }
  .chip.on { background: var(--accent-tint); border-color: var(--accent-line); color: var(--accent); }
  .chip small { font-weight: 600; color: var(--text-muted); }
  .minutes { display: inline-flex; align-items: center; gap: 6px; font-size: var(--fs-xs); color: var(--text-muted); }
  .minutes input, .time { height: 32px; width: 64px; padding: 0 8px; border-radius: var(--radius-sm); border: 1px solid var(--border-strong); background: var(--bg); color: var(--text); font: inherit; font-size: var(--fs-sm); color-scheme: dark; }
  .time { width: 100px; }
  .msk { display: inline-flex; align-items: center; gap: 6px; font-size: var(--fs-xs); color: var(--text-dim); font-weight: 600; }
  .msk input { accent-color: var(--accent); }
  .add { margin-left: auto; height: 36px; }
  .tpl { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding-top: 10px; border-top: 1px solid var(--border); }
  .tpl-label { font-size: var(--fs-xs); color: var(--text-muted); font-weight: 600; margin-right: 2px; }

  .rems { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .rems li { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); }
  .rems li.off { opacity: .55; }
  .r-ico { width: 36px; height: 36px; flex: none; border-radius: 11px; display: grid; place-items: center; background: var(--accent-tint); color: var(--accent); }
  .r-ico.daily { background: var(--info-tint); color: var(--info); }
  .r-main { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .r-main b { font-size: var(--fs-md); font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .r-main small { font-size: var(--fs-xs); color: var(--text-muted); }
  .switch { width: 38px; height: 22px; flex: none; border-radius: 11px; border: 0; background: var(--surface-3); position: relative; cursor: pointer; padding: 0; transition: background .15s var(--ease); }
  .switch i { position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: var(--text-dim); transition: transform .18s var(--ease), background .15s; }
  .switch[aria-checked='true'] { background: var(--accent); }
  .switch[aria-checked='true'] i { transform: translateX(16px); background: var(--on-accent); }
  .del { border: 0; background: none; color: var(--text-muted); padding: 6px; border-radius: 8px; cursor: pointer; display: grid; }
  .del:hover { color: var(--danger); background: var(--danger-tint); }

  @container (max-width: 520px) {
    .add { margin-left: 0; width: 100%; }
    .bar .btn { padding: 0 10px; }
  }
</style>
