<script lang="ts">
  // «Управление → Онлайн» (макет «Онлайн — итог», утверждён 23.12.2026): карта, регионы с флагами,
  // журнал сессий с сортировкой по любому столбцу, время начала — дд.мм.гггг | чч:мм:сс по МСК.
  import { onDestroy } from 'svelte';
  import { geoConicConformal } from 'd3-geo';
  import mapUrl from '../../assets/stats-map.svg?url';
  import Icon from './Icon.svelte';
  import { statsApi, StatsError, msk, dur, flagUrl, type Online, type Sess } from '../statsApi';

  let data = $state<Online | null>(null);
  let error = $state('');

  async function load() {
    try { data = await statsApi.online(); error = ''; } catch (e) { error = e instanceof StatsError ? e.message : 'Не удалось загрузить'; }
  }
  void load();
  const timer = setInterval(() => { if (!document.hidden) void load(); }, 15_000);
  onDestroy(() => clearInterval(timer));

  // Та же проекция, что у картинки карты (собрана заранее: d3-geo, Natural Earth 1:50m)
  const W = 1160, H = 600;
  const proj = geoConicConformal().rotate([-50, 0]).parallels([45, 65]).scale(880.7184714749728).translate([522.0763035096495, 1273.9752973346633]);
  const dots = $derived((data?.regions ?? []).flatMap((r) => {
    if (r.lat == null || r.lon == null) return [];
    const p = proj([r.lon, r.lat]);
    if (!p || p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H) return [];
    return [{ ...r, x: p[0], y: p[1], rad: 5 + Math.min(r.n, 30) * 1.6 }];
  }));
  const rMax = $derived(Math.max(1, ...(data?.regions.map((r) => r.n) ?? [1])));

  // Флаги: url по коду страны (подгружаются по мере надобности)
  let flags = $state<Record<string, string | null>>({});
  $effect(() => {
    const need = new Set([...(data?.regions ?? []), ...(data?.sessions ?? [])].map((r) => r.cc || 'xx'));
    for (const cc of need) if (!(cc in flags)) { flags[cc] = null; void flagUrl(cc).then((u) => (flags[cc] = u)); }
  });

  // Журнал: фильтр и сортировка
  type Col = 'started' | 'who' | 'region' | 'v' | 'sec' | 'state';
  let filter = $state<'all' | 'live' | 'new'>('all');
  let sort = $state<{ col: Col; desc: boolean }>({ col: 'started', desc: true });
  const COLS: [Col, string][] = [['started', 'Начало, МСК'], ['who', 'Игрок'], ['region', 'Регион'], ['v', 'Версия'], ['sec', 'Длительность'], ['state', 'Сейчас']];
  const vNum = (v: string) => v.split('.').reduce((a, n) => a * 1000 + (+n || 0), 0);
  const ORDER = { game: 0, center: 1, left: 2 };
  function key(s: Sess, c: Col): string | number {
    if (c === 'v') return vNum(s.v);
    if (c === 'sec') return s.sec;
    if (c === 'state') return s.isNew && s.state !== 'left' ? -1 : ORDER[s.state];
    return s[c];
  }
  const rows = $derived.by(() => {
    let list = data?.sessions ?? [];
    if (filter === 'live') list = list.filter((s) => s.state !== 'left');
    if (filter === 'new') list = list.filter((s) => s.isNew);
    const { col, desc } = sort;
    return [...list].sort((a, b) => {
      const x = key(a, col), y = key(b, col);
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'ru');
      return desc ? -r : r;
    });
  });
  function by(col: Col) { sort = sort.col === col ? { col, desc: !sort.desc } : { col, desc: col === 'started' || col === 'sec' }; }
  const sortName = $derived(COLS.find(([c]) => c === sort.col)![1].replace(', МСК', '').toLowerCase());
  const ST = { game: ['В игре', '#0aac23'], center: ['В Центре', '#338ced'], left: ['Вышел', '#6f6f76'], fresh: ['Новый', '#00a888'] } as const;
  const st = (s: Sess) => ST[s.isNew && s.state !== 'left' ? 'fresh' : s.state];
</script>

{#if error && !data}<p class="err"><Icon name="alert" size={16} />{error}</p>
{:else if !data}<p class="empty">Загружаю…</p>
{:else}
  <div class="lg2">
    <div class="card map">
      <svg viewBox="0 0 {W} {H}" role="img" aria-label="Карта игроков онлайн">
        <defs><radialGradient id="on-glow"><stop offset="0" stop-color="#0aac23" stop-opacity=".45" /><stop offset="1" stop-color="#0aac23" stop-opacity="0" /></radialGradient></defs>
        <image href={mapUrl} width={W} height={H} />
        {#each dots as d (d.cc + d.region)}
          <g><title>{d.region}: {d.n}</title>
            <circle cx={d.x} cy={d.y} r={d.rad * 2.6} fill="url(#on-glow)" />
            <circle cx={d.x} cy={d.y} r={d.rad} fill="#0aac23" stroke="#0a0a0c" stroke-width="2" />
            {#if d.n >= 3}<text x={d.x} y={d.y + 4} text-anchor="middle" class="dn">{d.n}</text>{/if}
          </g>
        {/each}
        {#each dots.filter((d) => d.n >= 6) as d (d.cc + d.region)}
          <text x={d.x + d.rad + 6} y={d.y - 6} class="dl">{d.region}</text>
        {/each}
      </svg>
      <div class="ov">
        <div class="pill"><small>Сейчас в хелпере</small><b><i></i>{data.now}</b></div>
        <div class="pill"><small>Из них в игре</small><b>{data.game}</b></div>
      </div>
      <div class="upd">{error ? 'нет связи — показаны прошлые данные' : 'обновляется каждые 15 секунд'}</div>
    </div>
    <div class="card side">
      <div class="ttl"><h3>По регионам</h3><small>сейчас</small></div>
      {#each data.regions.slice(0, 10) as r (r.cc + r.region)}
        <div class="rg"><span class="rn">{#if flags[r.cc || 'xx']}<img class="fl" src={flags[r.cc || 'xx']} alt="" />{:else}<span class="fl"></span>{/if}{r.region || 'Не определён'}</span><i><b style="width:{(r.n / rMax) * 100}%"></b></i><em>{r.n}</em></div>
      {:else}<p class="empty">Сейчас никого нет</p>{/each}
      <div class="split">
        <div><small>Средняя сессия сегодня</small><b>{data.avgMin} мин</b></div>
        <div><small>Пик сегодня</small><b>{data.peak.n}{#if data.peak.at} · {msk(data.peak.at, false)}{/if}</b></div>
      </div>
    </div>
  </div>

  <div class="card log">
    <div class="ttl"><h3>Сессии</h3><small class="l">последние запуски хелпера · сортировка: {sortName}, {sort.desc ? 'по убыванию' : 'по возрастанию'} · время московское</small>
      <div class="flt">
        {#each [['all', 'Все'], ['live', 'Сейчас онлайн'], ['new', 'Новые']] as [f, l] (f)}<button class:on={filter === f} onclick={() => (filter = f as typeof filter)}>{l}</button>{/each}
      </div>
    </div>
    <div class="sh">
      {#each COLS as [c, l] (c)}
        <button class="so" class:on={sort.col === c} onclick={() => by(c)} aria-pressed={sort.col === c}>
          {l}<svg width="10" height="12" viewBox="0 0 10 12">{#if sort.col !== c}<path d="M5 1 2 4.5h6zM5 11 2 7.5h6z" fill="currentColor" />{:else if sort.desc}<path d="M5 11 1.5 6.5h7z" fill="currentColor" />{:else}<path d="M5 1 1.5 5.5h7z" fill="currentColor" />{/if}</svg>
        </button>
      {/each}
      <span>Что открывал</span>
    </div>
    {#each rows as s (s.id)}
      <div class="sr">
        <span class="tm">{msk(s.started).split(' | ')[0]}<i>|</i>{msk(s.started).split(' | ')[1]}</span>
        <span class="id">#{s.who}</span>
        <span class="rn">{#if flags[s.cc || 'xx']}<img class="fl" src={flags[s.cc || 'xx']} alt="" />{:else}<span class="fl"></span>{/if}{s.region || 'Не определён'}</span>
        <span class="v">{s.v}</span>
        <span>{dur(s.sec)}</span>
        <span class="st"><i style="background:{st(s)[1]}"></i>{st(s)[0]}</span>
        <span class="ch">{#each s.feats as f (f)}<em>{f}</em>{/each}</span>
      </div>
    {:else}<p class="empty pad">Нет сессий</p>{/each}
  </div>
  <p class="attr">Регион определяется по базе <a href="https://db-ip.com" target="_blank" rel="noreferrer">IP Geolocation by DB-IP</a> (CC BY 4.0). IP-адреса не сохраняются.</p>
{/if}

<style>
  .err { display: flex; gap: 8px; align-items: center; color: #ff8a8a; }
  .empty { color: var(--text-dim); font-size: 13px; } .empty.pad { padding: 14px 0; }
  .card { position: relative; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); }
  .lg2 { display: grid; grid-template-columns: 1fr 340px; gap: 10px; }
  .map { overflow: hidden; background: #0f0f12; }
  .map svg { display: block; width: 100%; }
  .dn { fill: #fff; font-size: 11px; font-weight: 800; }
  .dl { fill: #d3d2d6; font-size: 12px; font-weight: 700; paint-order: stroke; stroke: #0a0a0c; stroke-width: 3; }
  .ov { position: absolute; left: 16px; top: 14px; display: flex; gap: 8px; }
  .pill { background: rgba(10, 10, 12, 0.82); border: 1px solid var(--border); border-radius: 14px; padding: 10px 14px; }
  .pill small { display: block; font-size: 12px; color: var(--text-dim); font-weight: 700; }
  .pill b { font-size: 24px; font-weight: 800; }
  .pill b i { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: #3ddc84; box-shadow: 0 0 10px #3ddc84; margin-right: 8px; vertical-align: 4px; }
  .upd { position: absolute; right: 14px; top: 16px; font-size: 12px; color: #7a7a82; background: rgba(10, 10, 12, 0.82); padding: 5px 10px; border-radius: 8px; }
  .side { padding: 18px 20px; display: flex; flex-direction: column; }
  .ttl { display: flex; align-items: baseline; gap: 12px; margin-bottom: 10px; }
  .ttl h3 { font-size: 15px; } .ttl small { color: #7a7a82; font-size: 12px; } .ttl small.l { flex: 1; }
  .fl { width: 20px; height: 15px; border-radius: 3px; flex: none; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.12); object-fit: cover; background: rgba(255, 255, 255, 0.06); display: inline-block; }
  .rn { display: flex; align-items: center; gap: 9px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .rg { display: grid; grid-template-columns: 170px 1fr 30px; gap: 10px; align-items: center; padding: 6px 0; font-size: 13.5px; }
  .rg i { height: 6px; border-radius: 3px; background: rgba(255, 255, 255, 0.05); overflow: hidden; } .rg i b { display: block; height: 100%; background: #338ced; border-radius: 3px; }
  .rg em { font-style: normal; font-weight: 800; text-align: right; }
  .split { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: auto; padding-top: 12px; }
  .split div { border-radius: 12px; background: var(--surface-2); padding: 10px 12px; } .split small { display: block; font-size: 11.5px; color: #7a7a82; } .split b { font-size: 18px; font-weight: 800; }
  .log { margin-top: 10px; padding: 18px 20px; }
  .flt { display: flex; gap: 6px; }
  .flt button { font: inherit; font-size: 12.5px; font-weight: 700; padding: 6px 12px; border-radius: 9px; border: 0; background: var(--surface-2); color: var(--text-dim); cursor: pointer; }
  .flt button.on { background: #efefef; color: #111; }
  .sh, .sr { display: grid; grid-template-columns: 180px 64px 200px 64px 100px 110px 1fr; gap: 12px; align-items: center; }
  .sh { font-size: 12px; color: #7a7a82; font-weight: 700; padding: 0 0 8px; border-bottom: 1px solid var(--border); }
  .so { display: inline-flex; align-items: center; gap: 6px; width: max-content; padding: 4px 8px; margin: -4px -8px; border: 0; border-radius: 8px; background: none; color: inherit; font: inherit; cursor: pointer; }
  .so svg { opacity: 0.35; } .so:hover { background: var(--surface-2); color: var(--text-dim); }
  .so.on { color: #efefef; background: var(--surface-2); } .so.on svg { opacity: 1; }
  .sr { font-size: 13.5px; height: 46px; border-bottom: 1px solid var(--border); } .sr:last-child { border-bottom: 0; }
  .tm { white-space: nowrap; color: var(--text-dim); font-variant-numeric: tabular-nums; } .tm i { font-style: normal; color: #6f6f76; margin: 0 5px; }
  .id { font-weight: 800; color: #efefef; font-variant-numeric: tabular-nums; } .v { color: var(--text-dim); }
  .st { display: flex; align-items: center; gap: 8px; font-weight: 700; } .st i { width: 8px; height: 8px; border-radius: 50%; }
  .ch { display: flex; gap: 6px; overflow: hidden; } .ch em { font-style: normal; font-size: 12px; font-weight: 700; padding: 3px 9px; border-radius: 8px; background: var(--surface-2); color: var(--text-dim); white-space: nowrap; }
  .attr { margin-top: 10px; font-size: 11.5px; color: #6f6f76; } .attr a { color: #8a8a92; }
  @container (max-width: 1000px) { .lg2 { grid-template-columns: 1fr; } .sh, .sr { grid-template-columns: 170px 60px 1fr 60px 90px 100px; } .sh > span:last-child, .sr .ch { display: none; } }
</style>
