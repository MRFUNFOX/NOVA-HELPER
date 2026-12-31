<script lang="ts">
  // «Мои напоминания»: свои события игрока. Создать, изменить, поделиться кодом (одним или всеми), вставить чужой код.
  import EventNotice from './EventNotice.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../state.svelte';
  import { events } from '../events.svelte';
  import { eventArt } from '../eventArt';
  import { picOf, pickOwn } from '../ownArt.svelte';
  import { ARTS, INKS, MINE_LEADS, MINE_MAX, NAME_MAX, clean, decode, encode, nextMine, same, todayLocal, toLocal, toMsk, type Mine } from '../mine';

  let { now }: { now: number } = $props();
  const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const hm = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const dm = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });

  const list = $derived(events.mine.map((r) => ({ r, at: nextMine(r, now) })).sort((a, b) => a.at - b.at));
  function left(ms: number) { if (ms === Infinity) return 'прошло'; const m = Math.ceil(ms / 60_000), h = Math.floor(m / 60); if (h >= 24) return `через ${Math.floor(h / 24)} дн`; return h ? `через ${h} ч${m % 60 ? ` ${m % 60} мин` : ''}` : `через ${m} мин`; }
  function repeat(r: Pick<Mine, 'time' | 'days' | 'date'>) {
    const l = toLocal(r, now);
    if (l.date) return dm.format(new Date(`${l.date}T12:00:00`));
    return l.days?.length ? l.days.map((d) => DAYS[d - 1]!.toLowerCase()).join(', ') : 'каждый день';
  }

  // ── Создать или изменить ──
  type Draft = { id: string; name: string; time: string; mode: 'day' | 'week' | 'once'; days: number[]; date: string; leads: number[]; art: string; ink: number; own?: string; y: number };
  let draft = $state<Draft | null>(null);
  let nameBad = $state(false);
  function create() {
    if (events.mine.length >= MINE_MAX) { app.notify(`Больше ${MINE_MAX} напоминаний не создать. Удалите ненужные`, 'error'); return; }
    paste = null; nameBad = false;
    draft = { id: '', name: '', time: '20:00', mode: 'day', days: [], date: todayLocal(now), leads: [15, 5], art: 'cayo', ink: 0, y: 50 };
  }
  function edit(r: Mine) {
    const l = toLocal(r, now); paste = null; nameBad = false;
    draft = { id: r.id, name: r.name, time: l.time, mode: l.date ? 'once' : l.days?.length ? 'week' : 'day', days: l.days ?? [], date: l.date ?? todayLocal(now), leads: [...r.leads], art: r.art, ink: r.ink, own: r.own, y: r.y ?? 50 };
  }
  const when = $derived(draft ? toMsk({ time: draft.time || '00:00', ...(draft.mode === 'once' ? { date: draft.date || todayLocal(now) } : draft.mode === 'week' && draft.days.length ? { days: draft.days } : {}) }, now) : null);
  const next = $derived(when ? nextMine(when, now) : Infinity);
  // Свои два поля вместо системного: оно показывало бы «08:00 PM» на английской Windows
  const part = (k: 0 | 1) => Number(draft?.time.split(':')[k] ?? 0);
  function setPart(k: 0 | 1, v: number) { const n = k ? 60 : 24, two = String(((v % n) + n) % n).padStart(2, '0'); draft!.time = k ? `${draft!.time.slice(0, 2)}:${two}` : `${two}:${draft!.time.slice(3)}`; }
  const flip = <T,>(a: T[], x: T) => (a.includes(x) ? a.filter((y) => y !== x) : [...a, x]);
  function store() {
    if (!draft || !when) return;
    const name = clean(draft.name);
    if (!name) { nameBad = true; return; }
    if (draft.mode === 'week' && !draft.days.length) { app.notify('Выберите хотя бы один день', 'error'); return; }
    if (next === Infinity) { app.notify('Это время уже прошло. Выберите другое', 'error'); return; }
    const r: Mine = { id: draft.id || crypto.randomUUID(), name, ...when, leads: MINE_LEADS.filter((m) => draft!.leads.includes(m)), art: draft.art, ink: draft.ink, ...(draft.own ? { own: draft.own, y: draft.y } : {}) };
    events.setMine(draft.id ? events.mine.map((x) => (x.id === r.id ? r : x)) : [...events.mine, r]);
    draft = null;
  }

  // ── Своя картинка ──
  /** Уже загруженные: стоят у других напоминаний или только что выбраны */
  let fresh = $state<string[]>([]);
  const owns = $derived([...new Set([...fresh, ...events.mine.flatMap((r) => (r.own ? [r.own] : []))])]);
  let picking = $state(false);
  /** Двигают картинку — показываем сразу готовую карточку, без проявления */
  let dragging = $state(false);
  async function upload() {
    if (picking) return;
    picking = true;
    try { const id = await pickOwn(); if (id && draft) { fresh = [id, ...fresh]; draft.own = id; draft.y = 50; } }
    catch (e) { app.notify(e instanceof Error ? e.message : String(e), 'error'); }
    picking = false;
  }

  // ── Удалить: сразу, но с возвратом ──
  let gone = $state<Mine | null>(null);
  let goneT: ReturnType<typeof setTimeout> | undefined;
  function remove(r: Mine) {
    events.setMine(events.mine.filter((x) => x.id !== r.id));
    gone = $state.snapshot(r) as Mine; clearTimeout(goneT); goneT = setTimeout(() => (gone = null), 7000);
  }
  function lead(r: Mine, m: number) { events.setMine(events.mine.map((x) => (x.id === r.id ? { ...x, leads: MINE_LEADS.filter((l) => (l === m ? !x.leads.includes(l) : x.leads.includes(l))) } : x))); }

  // ── Коды ──
  let copied = $state('');
  async function share(rs: Mine[], key: string) {
    try { await navigator.clipboard.writeText(encode(rs)); copied = key; setTimeout(() => { if (copied === key) copied = ''; }, 1800); app.notify(rs.length > 1 ? 'Код всех напоминаний скопирован. Отправьте его друзьям' : `Код «${rs[0]!.name}» скопирован. Отправьте его друзьям`); }
    catch { app.notify('Не удалось скопировать код', 'error'); }
  }
  let paste = $state<string | null>(null);
  const found = $derived(paste?.trim() ? decode(paste) : null);
  const isDup = (f: Omit<Mine, 'id'>) => events.mine.some((r) => same(r, f));
  let skip = $state<number[]>([]);
  $effect(() => { void found; skip = []; });
  const adding = $derived((found ?? []).filter((f, i) => !skip.includes(i) && !isDup(f)));
  function add() {
    const room = MINE_MAX - events.mine.length;
    events.setMine([...events.mine, ...adding.slice(0, room).map((f) => ({ ...f, id: crypto.randomUUID() }))]);
    app.notify(`Добавлено: ${Math.min(room, adding.length)}`); paste = null;
  }
</script>

{#if draft}
  {@const ink = INKS[draft.ink]!}
  <form class="edit" style="--ink: {ink.css}" onsubmit={(e) => { e.preventDefault(); store(); }}>
    <div class="scene">
      <img src={picOf(draft)} alt="" />
      {#key `${draft.own ?? draft.art}${draft.ink}${draft.own ? draft.y : ''}`}<EventNotice id={draft.art} art={draft.art} own={draft.own} y={draft.y} at={dragging ? 3 : undefined} ink={draft.ink} name={clean(draft.name) || 'Название'} mins={draft.leads.length ? Math.max(...draft.leads) : 15} start={next === Infinity ? now : next} secs={99999} />{/key}
      {#if draft.own}
        <label class="pos"><span>Сдвинуть картинку</span><input type="range" min="0" max="100" value={draft.y} style="--p: {draft.y}%" oninput={(e) => { dragging = true; draft!.y = Number(e.currentTarget.value); }} onchange={() => (dragging = false)} /></label>
      {:else}<p>Так напоминание появится поверх игры</p>{/if}
    </div>
    <div class="cols">
      <div class="col">
        <label class="f"><span>Название</span><input class="txt" class:bad={nameBad} type="text" maxlength={NAME_MAX} placeholder="Например, сбор семьи" bind:value={draft.name} oninput={() => (nameBad = false)} />{#if nameBad}<em>Напишите название</em>{/if}</label>
        <div class="f"><span>Когда</span>
          <div class="line">
            <div class="time" role="group" aria-label="Время начала по вашим часам">
              {#each [0, 1] as const as k (k)}{#if k}<i>:</i>{/if}<input type="text" inputmode="numeric" maxlength="2" value={draft.time.split(':')[k]} aria-label={k ? 'Минуты' : 'Часы'} onfocus={(e) => e.currentTarget.select()} onchange={(e) => { setPart(k, Number(e.currentTarget.value.replace(/\D/g, ''))); e.currentTarget.value = draft!.time.split(':')[k]!; }} onkeydown={(e) => { const d = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0; if (d) { e.preventDefault(); setPart(k, part(k) + d * (k ? 5 : 1)); } }} />{/each}
            </div>
            <div class="seg" role="radiogroup" aria-label="Повтор">
              {#each [['day', 'Каждый день'], ['week', 'По дням'], ['once', 'Один раз']] as const as [k, t] (k)}<button type="button" role="radio" aria-checked={draft.mode === k} class:on={draft.mode === k} onclick={() => (draft!.mode = k)}>{t}</button>{/each}
            </div>
          </div>
          {#if draft.mode === 'week'}<div class="line days">{#each DAYS as d, i (d)}<button type="button" class="chip" aria-pressed={draft.days.includes(i + 1)} class:on={draft.days.includes(i + 1)} onclick={() => (draft!.days = flip(draft!.days, i + 1))}>{d}</button>{/each}</div>{/if}
          {#if draft.mode === 'once'}<div class="line"><input class="date" type="date" required min={todayLocal(now)} bind:value={draft.date} aria-label="Дата" /></div>{/if}
          <small>По вашим часам. {draft.mode === 'week' && !draft.days.length ? 'Выберите дни' : next === Infinity ? 'Это время уже прошло' : `Ближайшее ${left(next - now)}, ${when!.time} МСК`}</small>
        </div>
        <div class="f"><span>Напомнить</span>
          <div class="line">{#each MINE_LEADS as m (m)}<button type="button" class="chip wide" aria-pressed={draft.leads.includes(m)} class:on={draft.leads.includes(m)} onclick={() => (draft!.leads = flip(draft!.leads, m))}>{m ? `${m} мин` : 'В начале'}</button>{/each}</div>
        </div>
      </div>
      <div class="col">
        <div class="f"><span>Краска</span><div class="line inks">{#each INKS as c, i (c.name)}<button type="button" class:on={draft.ink === i} style="--c: {c.css}" aria-pressed={draft.ink === i} aria-label={c.name} title={c.name} onclick={() => (draft!.ink = i)}></button>{/each}</div></div>
        <div class="f"><span>Картинка</span>          {#if draft.own}
            <small>Картинка остаётся на вашем компьютере. Если поделитесь кодом, друзья увидят вместо неё обычную.</small>
          {/if}
          <div class="arts">
            <button type="button" class="up" disabled={picking} onclick={upload} title="PNG или JPG, до 15 МБ"><Icon name="download" size={16} />Своя</button>
            {#each owns as o, i (o)}<button type="button" class:on={draft.own === o} aria-pressed={draft.own === o} aria-label="Своя картинка {i + 1}" onclick={() => { draft!.own = o; }}><img src={picOf({ art: draft.art, own: o })} alt="" /></button>{/each}
            {#each ARTS as a (a)}<button type="button" class:on={!draft.own && draft.art === a} aria-pressed={!draft.own && draft.art === a} aria-label="Картинка {ARTS.indexOf(a) + 1}" onclick={() => { draft!.art = a; draft!.own = undefined; }}><img src={eventArt(a)} alt="" loading="lazy" /></button>{/each}
          </div>
        </div>
      </div>
    </div>
    <div class="end"><button class="y" type="submit">{draft.id ? 'Сохранить' : 'Создать напоминание'}</button><button class="g" type="button" onclick={() => (draft = null)}>Отмена</button></div>
  </form>
{:else}
  <div class="acts">
    <button class="y" onclick={create}>Создать напоминание</button>
    <button class="g" aria-expanded={paste !== null} onclick={() => (paste = paste === null ? '' : null)}><Icon name="download" size={16} />Вставить код</button>
    {#if list.length > 1}<button class="g" onclick={() => share(events.mine, 'all')}><Icon name={copied === 'all' ? 'check' : 'copy'} size={16} />{copied === 'all' ? 'Код скопирован' : 'Поделиться всеми'}</button>{/if}
  </div>

  {#if paste !== null}
    <div class="paste">
      <!-- svelte-ignore a11y_autofocus -->
      <input class="txt code" type="text" autofocus spellcheck="false" autocomplete="off" placeholder="Вставьте код, который вам прислали: NOVA1…" bind:value={paste} aria-label="Код напоминаний" />
      {#if paste.trim() && !found}<p class="err">Код не читается. Скопируйте его целиком, от NOVA1 до последнего знака.</p>{/if}
      {#if found}
        <ul>
          {#each found as f, i (i)}
            {@const dup = isDup(f)}
            <li class:off={dup || skip.includes(i)} style="--ink: {INKS[f.ink]!.css}">
              <img src={eventArt(f.art)} alt="" /><b>{f.name}</b><span>{toLocal(f, now).time}, {repeat(f)}</span>
              {#if dup}<i>Уже есть</i>{:else}<button class="chip wide" class:on={!skip.includes(i)} aria-pressed={!skip.includes(i)} onclick={() => (skip = flip(skip, i))}>{skip.includes(i) ? 'Не добавлять' : 'Добавить'}</button>{/if}
            </li>
          {/each}
        </ul>
        <div class="end"><button class="y" disabled={!adding.length} onclick={add}>{adding.length ? `Добавить: ${adding.length}` : 'Нечего добавлять'}</button><small>Время уже пересчитано на ваши часы</small></div>
      {/if}
    </div>
  {/if}

  {#if gone}<div class="undo"><span>«{gone.name}» удалено</span><button onclick={() => { events.setMine([...events.mine, gone!]); gone = null; }}>Вернуть</button></div>{/if}

  {#if list.length}
    <ul class="cards">
      {#each list as { r, at } (r.id)}
        <li style="--ink: {INKS[r.ink]?.css ?? INKS[0]!.css}" class:past={at === Infinity}>
          <img class="bg" src={picOf(r)} alt="" loading="lazy" style:object-position={r.own ? `center ${r.y ?? 50}%` : undefined} />
          <div class="top">
            <div class="who"><b>{r.name}</b><small>{repeat(r)}</small></div>
            <div class="tools">
              <button aria-label="Поделиться: {r.name}" title="Скопировать код" onclick={() => share([r], r.id)}><Icon name={copied === r.id ? 'check' : 'copy'} size={16} /></button>
              <button aria-label="Изменить: {r.name}" title="Изменить" onclick={() => edit(r)}><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12.5 4.5 3 3L7 16H4v-3l8.5-8.5Z" /></svg></button>
              <button aria-label="Удалить: {r.name}" title="Удалить" onclick={() => remove(r)}><Icon name="close" size={16} /></button>
            </div>
          </div>
          <div class="bot">
            <div class="clock"><b>{toLocal(r, now).time}</b><small>{at === Infinity ? 'прошло' : left(at - now)}</small></div>
            <div class="leads" role="group" aria-label="За сколько минут напомнить">{#each MINE_LEADS as m (m)}<button class:on={r.leads.includes(m)} aria-pressed={r.leads.includes(m)} title={m ? `Напомнить за ${m} минут` : 'Напомнить в момент начала'} onclick={() => lead(r, m)}>{m || 'Старт'}</button>{/each}</div>
          </div>
        </li>
      {/each}
    </ul>
  {:else if paste === null}
    <div class="empty">
      <img src={eventArt('cayo')} alt="" />
      <div><b>Напоминайте себе о чём угодно</b><p>Сбор семьи, тренировка, встреча фракции. Придумайте название, поставьте время, а потом отправьте код друзьям: у них появится такое же напоминание.</p></div>
    </div>
  {/if}
{/if}

<style>
  button { font: inherit; color: inherit; border: 0; cursor: pointer; }
  button:focus-visible, input:focus-visible { outline: 2px solid #ffc300; outline-offset: 2px; }
  ul, p { margin: 0; padding: 0; list-style: none; }
  small { font-size: 12.5px; color: #a4a4a4; }
  .y, .g { display: inline-flex; align-items: center; gap: 8px; height: 42px; padding: 0 18px; border-radius: 999px; font-size: 14px; font-weight: 700; white-space: nowrap; }
  .y { background: #ffc300; color: #141210; font-weight: 800; } .y:hover { background: #ffd23f; } .y:disabled { background: #2a2a2a; color: #888; cursor: default; }
  .g { background: #212121; } .g:hover { background: #2e2e2e; }
  .acts { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
  .chip { min-width: 42px; height: 38px; padding: 0; border-radius: 11px; background: #262626; color: #cfcfcf; font-size: 13.5px; font-weight: 700; } .chip:hover { background: #363636; color: #fff; }
  .chip.wide { padding: 0 13px; } .chip.on { background: var(--ink, #ffc300); color: #101010; }

  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(430px, 1fr)); gap: 10px; }
  .cards li { position: relative; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; height: 156px; padding: 14px 16px; border-radius: 20px; background: #161616; }
  .bg { position: absolute; inset: 0; z-index: -2; width: 100%; height: 100%; object-fit: cover; object-position: center 42%; transition: transform 0.5s cubic-bezier(0.22, 0.7, 0.2, 1); } .cards li:hover .bg { transform: scale(1.04); }
  .cards li::before { content: ''; position: absolute; inset: 0; z-index: -1; background: linear-gradient(0deg, rgb(8 8 10 / 0.9), transparent 70%), linear-gradient(90deg, rgb(8 8 10 / 0.85), rgb(8 8 10 / 0.25)); }
  .cards li::after { content: ''; position: absolute; left: 0; top: 18px; bottom: 18px; width: 4px; border-radius: 0 4px 4px 0; background: var(--ink); }
  .cards li.past { filter: grayscale(1); opacity: 0.6; }
  .top, .bot { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; } .bot { align-items: flex-end; }
  .who { min-width: 0; } .who b { display: block; font-size: 19px; font-weight: 800; letter-spacing: -0.01em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .who small, .clock small { color: #dedede; font-weight: 600; }
  .tools { display: flex; gap: 4px; flex-shrink: 0; } .tools button { width: 34px; height: 34px; display: grid; place-items: center; border-radius: 50%; background: rgb(10 10 12 / 0.65); } .tools button:hover { background: #000; }
  .clock { font-variant-numeric: tabular-nums; } .clock b { display: block; font-size: 36px; font-weight: 800; line-height: 1; letter-spacing: -0.03em; }
  .leads { display: flex; gap: 4px; } .leads button { min-width: 36px; height: 36px; padding: 0 9px; border-radius: 10px; background: rgb(10 10 12 / 0.68); color: #d0d0d0; font-size: 13px; font-weight: 700; } .leads button:hover { background: #000; } .leads button.on { background: var(--ink); color: #101010; }

  .empty { position: relative; isolation: isolate; overflow: hidden; display: flex; align-items: flex-end; min-height: 300px; padding: 28px; border-radius: 22px; } .empty img { position: absolute; inset: 0; z-index: -2; width: 100%; height: 100%; object-fit: cover; } .empty::before { content: ''; position: absolute; inset: 0; z-index: -1; background: linear-gradient(0deg, rgb(8 8 10 / 0.92), transparent 85%); }
  .empty b { font-size: 26px; font-weight: 800; letter-spacing: -0.02em; } .empty p { margin-top: 6px; max-width: 560px; font-size: 14.5px; line-height: 1.5; color: #dcdcdc; }

  .txt { width: 100%; height: 46px; padding: 0 16px; border: 0; border-radius: 14px; background: #232323; color: #fff; font: inherit; font-size: 15px; font-weight: 600; } .txt::placeholder { color: #909090; font-weight: 500; } .txt.bad { box-shadow: inset 0 0 0 2px #ff5a5f; }
  .code { font-size: 14px; }
  .paste { margin-bottom: 14px; padding: 14px; border-radius: 18px; background: #181818; } .paste ul { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; }
  .paste li { display: flex; align-items: center; gap: 12px; height: 56px; padding-right: 9px; overflow: hidden; border-radius: 13px; background: #222; } .paste li img { width: 92px; height: 100%; object-fit: cover; border-right: 3px solid var(--ink); } .paste li b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14.5px; } .paste li span { margin-right: auto; font-size: 13px; color: #b0b0b0; white-space: nowrap; } .paste li i { padding-right: 8px; font-style: normal; font-size: 13px; color: #a0a0a0; } .paste li.off img, .paste li.off b { opacity: 0.45; }
  .err, em { margin-top: 8px; font-style: normal; font-size: 13px; color: #ff8a8a; }
  .end { display: flex; align-items: center; gap: 12px; margin-top: 14px; }
  .edit .end { position: sticky; bottom: -18px; z-index: 2; margin: 14px -16px -18px; padding: 12px 16px 16px; background: linear-gradient(0deg, var(--c-bg, #101011) 72%, transparent); }
  .undo { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; padding: 9px 10px 9px 16px; border-radius: 14px; background: #222; font-size: 13.5px; } .undo button { height: 34px; padding: 0 14px; border-radius: 999px; background: #353535; font-weight: 700; }

  .scene { position: relative; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 214px; border-radius: 22px; background: #111; } .scene > img { position: absolute; inset: -20px; z-index: -1; width: calc(100% + 40px); height: calc(100% + 40px); object-fit: cover; filter: blur(9px) brightness(0.55); } .scene p { margin-top: 18px; font-size: 13px; font-weight: 600; color: #e0e0e0; text-shadow: 0 1px 8px #000; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 26px; margin-top: 18px; } .col { display: flex; flex-direction: column; gap: 18px; min-width: 0; }
  .f { display: flex; flex-direction: column; gap: 8px; } .f > span { font-size: 13.5px; font-weight: 700; } .line { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
  .time { display: flex; align-items: center; } .time i { font-style: normal; color: #8c8c8c; } .time input { width: 34px; height: 34px; padding: 0; border: 0; border-radius: 9px; background: none; color: #fff; text-align: center; font: inherit; } .time input:hover, .time input:focus { background: #363636; outline: 0; }
  .time, .date { height: 46px; padding: 0 12px; border: 0; border-radius: 14px; background: #232323; color: #fff; font: inherit; font-weight: 800; font-size: 20px; font-variant-numeric: tabular-nums; } .date { font-size: 15px; }
  .seg { display: flex; padding: 4px; border-radius: 14px; background: #1c1c1c; } .seg button { height: 38px; padding: 0 12px; border-radius: 10px; background: none; color: #cfcfcf; font-size: 13px; font-weight: 700; white-space: nowrap; } .seg button.on { background: #363636; color: #fff; }
  .inks button { width: 40px; height: 40px; border-radius: 47% 53% 44% 56% / 55% 46% 54% 45%; background: radial-gradient(circle at 38% 34%, color-mix(in srgb, var(--c) 70%, #fff), var(--c) 58%, color-mix(in srgb, var(--c) 62%, #000)); } .inks { gap: 11px; padding: 4px; } .inks button.on { box-shadow: 0 0 0 3px #111, 0 0 0 5px #fff; }
  .arts { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; } .arts button { position: relative; padding: 0; aspect-ratio: 16 / 10; overflow: hidden; border-radius: 10px; background: #222; } .arts img { display: block; width: 100%; height: 100%; object-fit: cover; opacity: 0.75; } .arts button:hover img, .arts .on img { opacity: 1; } .arts .on::after { content: ''; position: absolute; inset: 0; border-radius: 10px; box-shadow: inset 0 0 0 3px var(--ink); }
  .arts .up { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; background: #232323; color: #fff; font-size: 12px; font-weight: 700; } .arts .up:hover { background: #343434; } .arts .up :global(svg) { transform: rotate(180deg); color: #ffc300; }
  .pos { position: relative; margin-top: 14px; width: min(100%, 420px); padding: 2px 16px; border-radius: 99px; background: rgb(12 12 12 / 0.72); display: flex; align-items: center; gap: 12px; font-size: 13px; font-weight: 600; } .pos input { flex: 1; appearance: none; height: 24px; margin: 0; padding: 0; background: transparent; cursor: pointer; }
  .pos input::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(90deg, var(--ink) var(--p), #3a3a3a var(--p)); } .pos input::-webkit-slider-thumb { appearance: none; width: 16px; height: 16px; margin-top: -6px; border-radius: 50%; background: #f2f2f2; }
  @container (max-width: 860px) { .cards { grid-template-columns: 1fr; } .cols { grid-template-columns: 1fr; } .arts { grid-template-columns: repeat(8, 1fr); } }
</style>
