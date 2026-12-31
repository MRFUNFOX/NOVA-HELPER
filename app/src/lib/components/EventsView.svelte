<script lang="ts">
  // «Мероприятия»: ближайшее крупно, ниже — все мероприятия с выбором, за сколько минут напомнить.
  // Один компонент для Центра и окна в игре. Время — по часам игрока, рядом мелко МСК.
  import { FREE_EVENTS, LEADS, mskAt, nextStart, pauseAt, pausedAt, startsOn, type GameEvent } from '../events';
  import { eventArt as art } from '../eventArt';
  import { backend } from '../backend';
  import { events } from '../events.svelte';
  import { markSeen } from '../newmark.svelte';

  markSeen('events');


  // ?now= — только для макетов при разработке
  const shift = import.meta.env.DEV ? (Date.parse(new URLSearchParams(location.search).get('now') ?? '') || Date.now()) - Date.now() : 0;
  let now = $state(Date.now() + shift);
  $effect(() => { const t = setInterval(() => (now = Date.now() + shift), 1000); return () => clearInterval(t); });

  const hm = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const hmMsk = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' });
  const wd = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' });
  /** Запуски за сегодня: не больше четырёх, ближайший виден всегда */
  function near(today: number[], at: number) { const i = today.indexOf(at); const from = Math.max(0, Math.min((i < 0 ? today.length : i) - 1, today.length - 4)); return today.slice(from, from + 4); }
  /** Часы игрока совпадают с московскими — второе время не нужно */
  const sameTz = $derived(hm.format(now) === hmMsk.format(now));
  const day = (t: number) => { const a = new Date(now), b = new Date(t); return a.toDateString() === b.toDateString() ? '' : wd.format(b) + ' '; };

  let mine = $state(false);
  // Порядок пересчитываем, только когда началось очередное мероприятие, а не каждую секунду
  const list = $derived(events.list.map((e) => ({ e, at: nextStart(e, now) })).sort((a, b) => a.at - b.at));
  const first = $derived(list[0]!);
  const pair = $derived(list.filter((x) => x.at === first.at));
  const shown = $derived(mine ? list.filter((x) => events.leads(x.e.id).length) : list);
  const count = $derived(events.list.filter((e) => events.leads(e.id).length).length);

  const two = (n: number) => String(n).padStart(2, '0');
  function clock(ms: number) { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600); return `${h ? `${h}:` : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`; }
  function left(ms: number) { const m = Math.ceil(ms / 60_000), h = Math.floor(m / 60); if (h >= 24) return `через ${Math.floor(h / 24)} дн`; return h ? `через ${h} ч${m % 60 ? ` ${m % 60} мин` : ''}` : `через ${m} мин`; }
  const until = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
  /** Пауза без срока: «до» стоит в далёком будущем */
  const paused = (e: GameEvent) => { const p = pausedAt(e, now); return !p ? '' : p - now > 366 * 864e5 ? 'На паузе' : `На паузе до ${until.format(p)}, ${hm.format(p)}`; };
  const free = (f: (typeof FREE_EVENTS)[number]) => (f.from ? `${hm.format(mskAt(f.from, now))}–${hm.format(mskAt(f.to!, now))}, ${f.about}` : f.about);
</script>

{#snippet leads(e: GameEvent, big = false)}
  {@const on = events.leads(e.id)}
  <div class="leads" class:big role="group" aria-label="За сколько минут напомнить: {e.name}">
    <button class="all" class:on={on.length > 0} aria-pressed={on.length > 0} title={on.length ? 'Не напоминать' : 'Напоминать за 30, 15, 10 и 5 минут'} aria-label={on.length ? `Не напоминать: ${e.name}` : `Напоминать: ${e.name}`} onclick={() => events.toggleAll(e.id)}>
      <svg width="17" height="17" viewBox="0 0 20 20" fill={on.length ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.2 8.4a4.8 4.8 0 0 1 9.6 0c0 4 1.7 5.2 1.7 5.2h-13s1.7-1.2 1.7-5.2Z" /><path d="M8.5 16.4a1.7 1.7 0 0 0 3 0" fill="none" /></svg>
    </button>
    {#each LEADS as m (m)}
      <button class:on={on.includes(m)} aria-pressed={on.includes(m)} title="Напомнить за {m} минут" onclick={() => events.toggle(e.id, m)}>{m}{#if big}<small>мин</small>{/if}</button>
    {/each}
  </div>
{/snippet}

<div class="ev">
  <section class="hero">
    <img class="cover" src={art(first.e.id)} alt="" />
    <div class="info">
      <p class="tags"><span class="tag y">Ближайшее</span><span class="tag">{first.e.about}</span></p>
      <h2>{pair.map((x) => x.e.name).join(' и ')}</h2>
      <p class="when">Начало в <b>{hm.format(first.at)}</b>{#if !sameTz}<span>{hmMsk.format(first.at)} МСК</span>{/if}</p>
      {#if first.e.note}<p class="note">{first.e.note}</p>{/if}
      {@render leads(first.e, true)}
    </div>
    <div class="count" role="timer" aria-label="До начала"><b>{clock(first.at - now)}</b><span>до начала</span></div>
  </section>

  <div class="bar">
    <div class="tabs" role="tablist" aria-label="Какие показать">
      <button role="tab" aria-selected={!mine} class:on={!mine} onclick={() => (mine = false)}>Все мероприятия</button>
      <button role="tab" aria-selected={mine} class:on={mine} onclick={() => (mine = true)}>С напоминанием <em>{count}</em></button>
    </div>
    <div class="vol" class:off={!events.sound}>
      <button aria-pressed={events.sound} aria-label="Звук напоминаний" title={events.sound ? 'Выключить звук' : 'Включить звук'} onclick={() => events.setSound(!events.sound)}><svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.6h2.8l4-3.3v11.4l-4-3.3H3.5V7.6Z" />{#if events.sound}<path d="M13.3 7.4a3.6 3.6 0 0 1 0 5.2M15.4 5.3a6.6 6.6 0 0 1 0 9.4" />{:else}<path d="m13.5 8 4 4M17.5 8l-4 4" />{/if}</svg></button>
      <input type="range" min="0" max="100" step="5" value={events.sound ? events.volume : 0} aria-label="Громкость напоминаний" style="--p: {events.sound ? events.volume : 0}%"
        oninput={(e) => events.setVolume(Number(e.currentTarget.value))} onchange={(e) => events.setVolume(Number(e.currentTarget.value), true)} />
      <b>{events.sound ? `${events.volume}%` : 'выкл'}</b>
    </div>
    <button class="snd on" title="Так напоминание выглядит поверх игры" onclick={() => void backend.eventsExample(first.e.id).catch(() => {})}>Показать пример</button>
    <span class="cap">Напомнить за, минут</span>
  </div>

  <p class="hint">Напоминания приходят только в игре: когда GTA открыта и её окно активно. Расписание обновляется само по вики NOVA, учтены изменения по {until.format(new Date(events.upTo))}.</p>

  {#each events.notices as n (n.at + n.text)}
    <div class="news" role="note"><b>Вики, {until.format(new Date(n.at))}</b><span>{n.text}</span><small>Эту запись программа не смогла учесть сама. Проверьте время в игре.</small></div>
  {/each}

  {#if !shown.length}
    <div class="empty"><b>Пока ничего не выбрано</b><span>Нажмите колокольчик или нужные минуты у мероприятия, и оно появится здесь.</span><button onclick={() => (mine = false)}>Показать все</button></div>
  {/if}
  <ul class="rows">
    {#each shown as { e, at } (e.id)}
      {@const today = startsOn(e, now)}
      <li class="row" class:on={events.leads(e.id).length > 0}>
        <img class="cover" src={art(e.id)} alt="" loading="lazy" />
        <div class="time"><b>{at === Infinity ? 'Пауза' : day(at) + hm.format(at)}</b><small>{sameTz || at === Infinity ? '' : `${hmMsk.format(at)} МСК`}</small></div>
        <div class="name">
          <b>{e.name}</b>
          <small>{#if pausedAt(e, now)}<em class="pz">{paused(e)}</em>{pauseAt(e, now)?.why ? `. ${pauseAt(e, now)!.why}` : ''}{:else}{e.note && at - now < 3 * 3600e3 ? e.note : e.about}{/if}</small>
        </div>
        <div class="next">
          <b class:soon={at - now < 30 * 60e3}>{at === Infinity ? 'не проводится' : left(at - now)}</b>
          {#if today.length > 1}<small>{#each near(today, at) as t (t)}<i class:past={t <= now} class:cur={t === at}>{hm.format(t)}</i>{/each}</small>
          {:else if e.days}<small>{e.days.map((d) => ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'][d - 1]).join(', ')}</small>
          {:else}<small>раз в день</small>{/if}
        </div>
        {@render leads(e)}
      </li>
    {/each}
  </ul>

  {#if !mine}
    <div class="free">
      <h3>Без точного времени</h3>
      <p>Их начинают игроки или они идут по своему расписанию, поэтому напомнить нельзя.</p>
      <ul>{#each FREE_EVENTS as f (f.id)}<li><b>{f.name}</b><span>{free(f)}</span></li>{/each}</ul>
    </div>
  {/if}
</div>

<style>
  .ev { --e-card: #181818; --e-in: #262626; --e-mute: #9a9a9a; container-type: inline-size; flex: 1; min-height: 0; overflow-y: auto; padding: 14px 16px 18px; font-size: 14px; color: #fff; }
  button { font: inherit; color: inherit; border: 0; cursor: pointer; }
  button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  p, h2, h3, ul { margin: 0; padding: 0; list-style: none; }
  small { font-size: 12px; }

  .hero { position: relative; display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; min-height: 252px; padding: 24px 28px; border-radius: 22px; overflow: hidden; background: var(--e-card); isolation: isolate; }
  .hero .cover { position: absolute; inset: 0; z-index: -1; width: 100%; height: 100%; object-fit: cover; object-position: center 45%; }
  .hero::before { content: ''; position: absolute; inset: 0; z-index: -1; background: linear-gradient(90deg, rgb(10 10 11 / 0.9), rgb(10 10 11 / 0.55) 45%, rgb(10 10 11 / 0.1) 72%), linear-gradient(0deg, rgb(10 10 11 / 0.75), transparent 55%); }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; }
  .tag { padding: 4px 9px; border-radius: 7px; background: rgb(0 0 0 / 0.55); font-size: 12px; font-weight: 700; }
  .tag.y { background: var(--accent); color: var(--on-accent); }
  h2 { margin: 12px 0 8px; font-size: clamp(26px, 4.4cqw, 40px); font-weight: 800; line-height: 1.05; letter-spacing: -0.02em; text-wrap: balance; }
  .when { font-size: 15px; color: #dcdcdc; }
  .when b { color: #fff; font-weight: 800; }
  .when span { margin-left: 8px; padding: 3px 8px; border-radius: 7px; background: rgb(0 0 0 / 0.6); font-size: 12.5px; font-weight: 600; }
  .note { margin-top: 4px; color: var(--accent-soft); font-size: 13px; font-weight: 600; }
  .count { flex-shrink: 0; text-align: right; font-variant-numeric: tabular-nums; }
  .count b { display: block; font-size: clamp(44px, 8.6cqw, 84px); font-weight: 800; line-height: 0.95; letter-spacing: -0.04em; text-shadow: 0 4px 30px rgb(0 0 0 / 0.7); }
  .count span { font-size: 13px; font-weight: 600; color: #e2e2e2; text-shadow: 0 1px 8px #000; }

  .leads { display: flex; gap: 4px; flex-shrink: 0; }
  .leads button { min-width: 38px; height: 38px; padding: 0; border-radius: 11px; background: var(--e-in); color: #c9c9c9; font-size: 13.5px; font-weight: 700; font-variant-numeric: tabular-nums; transition: background-color 0.14s; }
  .leads button:hover { background: #363636; color: #fff; }
  .leads button.on { background: var(--accent); color: var(--on-accent); }
  .leads .all { display: grid; place-items: center; background: transparent; color: #8c8c8c; }
  .leads .all.on { background: transparent; color: var(--accent); }
  .leads.big { margin-top: 16px; }
  .leads.big small { margin-left: 4px; }
  .leads.big button:not(.all) { padding: 0 13px; background: rgb(0 0 0 / 0.6); }
  .leads.big button:not(.all).on { background: var(--accent); }
  .leads.big .all { background: rgb(0 0 0 / 0.6); color: #fff; }
  .leads.big .all.on { color: var(--accent); }

  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 14px 0 8px; }
  .tabs { display: flex; gap: 2px; padding: 4px; border-radius: 999px; background: #1b1b1b; }
  .tabs button { height: 34px; padding: 0 15px; border-radius: 999px; background: none; color: #dedede; font-size: 13px; font-weight: 700; white-space: nowrap; }
  .tabs button:hover { background: rgb(255 255 255 / 0.06); }
  .tabs button.on { background: var(--accent); color: var(--on-accent); }
  .tabs em { font-style: normal; margin-left: 3px; opacity: 0.7; }
  .vol { display: flex; align-items: center; gap: 8px; height: 42px; padding: 0 14px 0 5px; border-radius: 999px; background: #1b1b1b; }
  .vol button { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; background: none; color: var(--accent); }
  .vol button:hover { background: #2a2a2a; }
  .vol.off button { color: #8c8c8c; }
  .vol b { width: 36px; text-align: right; font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .vol.off b { color: #8c8c8c; }
  .vol input { appearance: none; width: 110px; height: 24px; margin: 0; padding: 0; background: transparent; cursor: pointer; }
  .vol input::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(90deg, #ffc300 var(--p), #3a3a3a var(--p)); }
  .vol input::-webkit-slider-thumb { appearance: none; width: 16px; height: 16px; margin-top: -6px; border-radius: 50%; background: #f2f2f2; transition: box-shadow 0.15s; }
  .vol input:hover::-webkit-slider-thumb, .vol input:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 5px rgb(255 195 0 / 0.25); }
  .snd { display: inline-flex; align-items: center; gap: 7px; height: 42px; padding: 0 15px; border-radius: 999px; background: #1b1b1b; color: #9a9a9a; font-size: 13px; font-weight: 700; white-space: nowrap; }
  .snd.on { color: #fff; }
  .snd:hover { background: #262626; }
  .cap { margin-left: auto; width: 164px; margin-right: 14px; text-align: center; font-size: 12px; font-weight: 600; color: var(--e-mute); white-space: nowrap; }

  .hint { margin: 0 4px 10px; font-size: 12.5px; color: var(--e-mute); }
  .rows { display: flex; flex-direction: column; gap: 6px; }
  .row { position: relative; display: grid; grid-template-columns: 170px minmax(0, 1fr) 210px auto; align-items: center; gap: 16px; height: 74px; padding-right: 14px; border-radius: 16px; overflow: hidden; background: var(--e-card); isolation: isolate; }
  .row .cover { position: absolute; left: 0; top: 0; z-index: -1; width: 270px; height: 100%; object-fit: cover; object-position: center 45%; -webkit-mask-image: linear-gradient(90deg, #000 30%, transparent); mask-image: linear-gradient(90deg, #000 30%, transparent); filter: brightness(0.62); transition: filter 0.2s; }
  .row:hover { background: #1f1f1f; }
  .row:hover .cover { filter: brightness(0.85); }
  .row::before { content: ''; position: absolute; inset: 0 auto 0 0; z-index: -1; width: 150px; background: linear-gradient(90deg, rgb(8 8 10 / 0.6), transparent); }
  .time { padding-left: 18px; text-shadow: 0 1px 10px #000, 0 0 3px rgb(0 0 0 / 0.7); font-variant-numeric: tabular-nums; }
  .time b { display: block; font-size: 23px; font-weight: 800; line-height: 1.15; letter-spacing: -0.02em; white-space: nowrap; }
  .time small { color: #e4e4e4; font-weight: 600; }
  .name { min-width: 0; }
  .name b { display: block; font-size: 15.5px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .name small { display: block; color: var(--e-mute); font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .next b { font-size: 13.5px; font-weight: 700; color: #dcdcdc; }
  .next b.soon { color: var(--accent); }
  .next small { display: flex; flex-wrap: wrap; column-gap: 8px; height: 18px; overflow: hidden; color: var(--e-mute); font-variant-numeric: tabular-nums; }
  .next i { font-style: normal; }
  .next i.past { color: #666; text-decoration: line-through; }
  .next i.cur { color: #fff; font-weight: 700; }

  .pz { font-style: normal; color: var(--accent); }
  .news { display: grid; gap: 3px; margin: 0 0 10px; padding: 12px 16px; border-radius: 14px; background: color-mix(in srgb, var(--accent) 10%, var(--e-card)); font-size: 13.5px; line-height: 1.4; overflow-wrap: anywhere; }
  .news b { color: var(--accent); font-size: 12.5px; }
  .news small { color: var(--e-mute); }
  .empty { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 44px 20px; border-radius: 16px; background: var(--e-card); text-align: center; color: var(--e-mute); }
  .empty b { color: #fff; font-size: 16px; }
  .empty button { margin-top: 10px; height: 38px; padding: 0 18px; border-radius: 999px; background: var(--accent); color: var(--on-accent); font-weight: 700; }

  .free { margin-top: 18px; padding: 0 4px; }
  .free h3 { font-size: 15px; font-weight: 800; }
  .free p { margin: 2px 0 10px; font-size: 12.5px; color: var(--e-mute); }
  .free ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 6px; }
  .free li { padding: 11px 14px; border-radius: 14px; background: var(--e-card); }
  .free li b { display: block; font-size: 13.5px; }
  .free li span { font-size: 12px; color: var(--e-mute); }

  @container (max-width: 860px) {
    .row { grid-template-columns: 128px minmax(0, 1fr) 132px auto; gap: 10px; }
    .row .cover { width: 200px; }
    .time { padding-left: 14px; }
    .leads:not(.big) button { min-width: 34px; }
    .leads:not(.big) .all { min-width: 30px; }
    .cap { display: none; }
  }
  @container (max-width: 700px) {
    .row { grid-template-columns: 116px minmax(0, 1fr) auto; }
    .next { display: none; }
    .cap { display: none; }
    .hero { padding: 20px; min-height: 220px; }
  }
  /* Широкое окно Центра: два столбца, чтобы список не растягивался пустотой */
  @container (min-width: 1500px) { .rows { display: grid; grid-template-columns: 1fr 1fr; } .cap { display: none; } .hero { min-height: 300px; } }
  @media (prefers-reduced-motion: reduce) { .row .cover, .leads button { transition: none; } }
</style>
