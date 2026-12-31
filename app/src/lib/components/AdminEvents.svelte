<script lang="ts">
  // «Управление → Мероприятия»: выключить мероприятие у всех игроков (совсем или на срок), вернуть обратно,
  // остановить обновление по вики и убрать записи, которые робот не понял.
  import { onMount } from 'svelte';
  import { nextStart, pauseAt, type GameEvent } from '../events';
  import { events } from '../events.svelte';
  import { eventArt } from '../eventArt';
  import { eventsAdmin as adm } from '../eventsAdmin.svelte';

  const MIN = 60_000, HOUR = 60 * MIN, MSK = 3 * HOUR;
  const shift = import.meta.env.DEV ? (Date.parse(new URLSearchParams(location.search).get('now') ?? '') || Date.now()) - Date.now() : 0;
  onMount(() => void adm.load());
  let now = $state(Date.now() + shift);
  $effect(() => { const t = setInterval(() => (now = Date.now() + shift), 30_000); return () => clearInterval(t); });

  const DAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
  const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' });
  const stamp = (t: number) => `${date.format(t).replace(' в ', ', ')} МСК`;
  const MAX = 160;

  function status(e: GameEvent): { on: boolean; by: 'you' | 'plan' | 'wiki' | null; text: string; end?: number } {
    const o = adm.over[e.id];
    if (o?.off && (!o.to || o.to > now)) {
      if (o.from && o.from > now) return { on: true, by: 'plan' as const, text: `Выключится с ${date.format(o.from).replace(' в ', ', ')} до ${stamp(o.to!)}` };
      return { on: false, by: 'you' as const, text: o.to ? `Выключено до ${stamp(o.to)}` : 'Выключено, пока не включите' };
    }
    const p = pauseAt(e, now, (x) => !x.team)?.end ?? 0;
    if (p > (o?.on ?? 0)) return { on: false, by: 'wiki' as const, end: p, text: `Пауза по вики до ${stamp(p)}` };
    return { on: true, by: null, text: '' };
  }
  const rank = (s: ReturnType<typeof status>) => (s.on ? (s.by ? 1 : 2) : 0);
  const list = $derived(events.list.map((e) => ({ e, s: status(e), at: nextStart(e, now) })).sort((a, b) => rank(a.s) - rank(b.s) || a.at - b.at));
  const off = $derived(list.filter((x) => !x.s.on).length);

  // Форма под мероприятием: у игроков меняется только после кнопки
  type Mode = 'open' | 'till' | 'span';
  const MODES: [Mode, string][] = [['open', 'Пока не включу'], ['till', 'До времени'], ['span', 'От и до']];
  let edit = $state<string | null>(null);
  let mode = $state<Mode>('open');
  let from = $state(''), to = $state(''), why = $state('');
  /** Поля даты — по МСК, как в игре */
  const field = (t: number) => new Date(t + MSK).toISOString().slice(0, 16);
  const ms = (v: string) => Date.parse(`${v}:00+03:00`);
  /** Ближайшие 04:00 МСК через столько-то суток: в это время на NOVA начинается новый день */
  const newDay = (days: number) => (Math.floor((now + MSK - 4 * HOUR) / (24 * HOUR)) + days) * 24 * HOUR + 4 * HOUR - MSK;
  function start(id: string) {
    const o = adm.over[id]?.off ? adm.over[id] : undefined;
    edit = id; mode = o?.from ? 'span' : o?.to ? 'till' : 'open'; why = o?.why ?? '';
    from = field(o?.from ?? newDay(1)); to = field(o?.to ?? newDay(o?.from ? 4 : 2));
  }
  const wrong = $derived(mode === 'open' ? '' : !ms(to) || (mode === 'span' && !ms(from)) ? 'Укажите дату и время' : ms(to) <= now ? 'Это время уже прошло' : mode === 'span' && ms(to) <= ms(from) ? 'Конец должен быть позже начала' : '');
  async function apply(id: string) {
    const ok = await adm.turnOff(id, { ...(mode === 'span' && { from: ms(from) }), ...(mode !== 'open' && { to: ms(to) }), ...(why.trim() && { why: why.trim() }) });
    if (ok) edit = null;
  }
</script>

<div class="ae">
  {#if adm.error}<p class="err" role="alert">{adm.error} <button class="btn sm" onclick={() => adm.load()}>Повторить</button></p>{/if}
  <div class="card top">
    <div><b>Обновлять расписание по вики</b><small>Робот проверяет вики каждые полчаса. Выключено: время у игроков остаётся таким, как сейчас.</small></div>
    <button class="sw" role="switch" aria-checked={adm.wiki} aria-label="Обновлять расписание по вики" disabled={adm.locked} onclick={() => adm.setWiki(!adm.wiki)}><i></i></button>
  </div>

  {#each events.notices.filter((n) => !adm.hidden.includes(n.text)) as n (n.text)}
    <div class="card odd"><div><b>Робот не понял запись</b><p>{n.text}</p><small>Игроки видят её в «Мероприятиях».</small></div><button class="btn sm" disabled={adm.locked} onclick={() => adm.hide(n.text)}>Убрать у игроков</button></div>
  {/each}

  <p class="cap"><b>Мероприятия</b><span>{off ? `Выключено ${off} из ${list.length}` : 'Все включены'}</span></p>
  <ul>
    {#each list as { e, s } (e.id)}
      <li class:off={!s.on} class:open={edit === e.id}>
        <img src={eventArt(e.id)} alt="" loading="lazy" />
        <div class="nm"><b>{e.name}</b><small>{#if s.on && !s.by}{e.times.join(', ')} МСК{#if e.days}, {e.days.map((d) => DAYS[d - 1]).join(' ')}{/if}{:else}<em class={s.by}>{s.text}</em>{/if}</small>{#if s.by && s.by !== 'wiki' && adm.over[e.id]?.why}<small class="q">«{adm.over[e.id]!.why}»</small>{/if}</div>
        {#if s.by === 'you' || s.by === 'plan'}<button class="btn sm" disabled={adm.locked} onclick={() => (edit === e.id ? (edit = null) : start(e.id))}>Изменить</button>{/if}
        <button class="sw" role="switch" aria-checked={s.on} aria-label={e.name} disabled={adm.locked} onclick={() => (s.on ? start(e.id) : ((edit = null), adm.turnOn(e.id, s.end)))}><i></i></button>
        {#if edit === e.id}
          <div class="form">
            <div class="when">
              <div class="term" role="group" aria-label="На какое время выключить">
                {#each MODES as [m, label] (m)}<button class:on={mode === m} aria-pressed={mode === m} onclick={() => (mode = m)}>{label}</button>{/each}
              </div>
              {#if mode === 'span'}<label>С<input type="datetime-local" bind:value={from} /></label>{/if}
              {#if mode !== 'open'}<label>До<input type="datetime-local" bind:value={to} /></label><span class="tz">по МСК</span>{/if}
            </div>
            <label class="why"><span>Пояснение для игроков <small>необязательно, {why.length} из {MAX}</small></span>
              <input bind:value={why} maxlength={MAX} placeholder="Например: на праздники не проводится" /></label>
            <div class="go">
              {#if wrong}<p class="bad">{wrong}</p>{:else}<p class="sum">{mode === 'open' ? 'Выключится сразу, пока не включите' : mode === 'till' ? `Выключится сразу, до ${stamp(ms(to))}` : `С ${date.format(ms(from)).replace(' в ', ', ')} до ${stamp(ms(to))}`}</p>{/if}
              {#if s.by === 'plan'}<button class="btn" disabled={adm.locked} onclick={() => { edit = null; adm.turnOn(e.id); }}>Не выключать</button>{/if}
              <button class="btn" onclick={() => (edit = null)}>Отмена</button>
              <button class="btn primary" disabled={adm.locked || !!wrong} onclick={() => apply(e.id)}>{mode === 'span' && ms(from) > now ? 'Запланировать' : 'Выключить у всех'}</button>
            </div>
          </div>
        {/if}
      </li>
    {/each}
  </ul>
  <p class="foot">Выключенное мероприятие видно игрокам с пометкой «На паузе» и вашим пояснением, напоминания о нём не приходят. Изменения доходят до всех за 10–15 минут.</p>
  {#if adm.slow}<p class="foot">Робот не запустился сразу. Изменение сохранено и дойдёт до игроков в течение часа.</p>{/if}
</div>

<style>
  .ae { container-type: inline-size; color: var(--text); font-size: 14px; }
  p, ul { margin: 0; padding: 0; list-style: none; }
  small { display: block; font-size: 12.5px; line-height: 1.45; color: var(--text-muted); }
  .card { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 16px 18px; margin-bottom: 8px; border-radius: 16px; background: var(--surface); }
  .card b { font-size: 14.5px; }
  .card small { margin-top: 3px; }
  .odd { background: color-mix(in srgb, var(--accent) 10%, var(--surface)); }
  .odd b { color: var(--accent); }
  .odd p { margin-top: 4px; line-height: 1.45; overflow-wrap: anywhere; }
  .odd .btn { flex-shrink: 0; }
  .cap { display: flex; align-items: baseline; justify-content: space-between; margin: 18px 4px 10px; font-size: 13px; color: var(--text-muted); }
  .cap b { font-size: 16px; color: var(--text); }
  .err { margin-bottom: 8px; padding: 10px 14px; border-radius: 12px; background: var(--danger-tint); color: var(--danger); font-size: 13px; }
  ul { display: grid; gap: 6px; }
  li { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 16px; min-height: 62px; padding: 8px 18px 8px 8px; border-radius: 16px; background: var(--surface); }
  img { width: 92px; height: 46px; flex-shrink: 0; border-radius: 10px; object-fit: cover; }
  .off img { filter: grayscale(1) brightness(0.55); }
  .nm { flex: 1; min-width: 0; }
  .nm b { font-size: 14.5px; }
  .off .nm b { color: var(--text-dim); }
  em { font-style: normal; }
  em.you, em.plan { color: var(--accent); }
  .q { color: var(--text-dim); overflow-wrap: anywhere; }
  .open { background: var(--surface-2); }
  .form { width: 100%; display: grid; gap: 14px; padding: 6px 0 10px 10px; }
  .when { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; }
  .when label { display: flex; align-items: center; gap: 8px; color: var(--text-dim); font-size: 13px; }
  .form input { height: 36px; box-sizing: border-box; padding: 0 12px; border: 1px solid var(--border-strong); border-radius: 10px; background: var(--bg); color: var(--text); font: inherit; font-size: 13.5px; color-scheme: dark; }
  .form input:focus { outline: 0; border-color: var(--accent); }
  .tz { font-size: 12.5px; color: var(--text-muted); }
  .why { display: grid; gap: 6px; font-size: 13px; font-weight: 600; }
  .why small { display: inline; margin-left: 6px; font-weight: 400; }
  .why input { width: 100%; font-weight: 400; }
  .go { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; }
  .sum { margin-right: auto; font-size: 13px; color: var(--text-dim); }
  .bad { margin-right: auto; color: var(--danger); font-size: 13px; }
  .term { display: flex; gap: 4px; padding: 3px; border-radius: 999px; background: var(--surface-3); }
  .term button { height: 28px; padding: 0 12px; border: 0; border-radius: 999px; background: none; color: var(--text-dim); font: inherit; font-size: 12.5px; font-weight: 600; white-space: nowrap; cursor: pointer; }
  .term button:hover { color: var(--text); }
  .term button.on { background: var(--accent); color: var(--on-accent); }
  .sw { position: relative; flex-shrink: 0; width: 44px; height: 26px; padding: 0; border: 0; border-radius: 999px; background: var(--surface-3); cursor: pointer; transition: background 0.15s; }
  .sw i { position: absolute; top: 4px; left: 4px; width: 18px; height: 18px; border-radius: 50%; background: var(--text-dim); transition: transform 0.2s var(--ease), background 0.15s; }
  .sw[aria-checked='true'] { background: var(--accent); }
  .sw[aria-checked='true'] i { transform: translateX(18px); background: var(--on-accent); }
  button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  button:disabled { opacity: 0.6; cursor: default; }
  .foot { margin: 14px 4px 0; font-size: 12.5px; line-height: 1.5; color: var(--text-muted); }
  @container (max-width: 560px) { li { gap: 10px 12px; } img { width: 60px; } .nm { flex: 1 1 110px; } li > .btn { padding: 0 10px; } .term { width: 100%; } .term button { flex: 1; padding: 0 6px; } .form { padding-left: 2px; } .sum, .bad { width: 100%; } }
</style>
