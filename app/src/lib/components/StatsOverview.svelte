<script lang="ts">
  // «Управление → Обзор» (макет «Обзор — цвета по смыслу», утверждён 23.12.2026).
  // Цвета по смыслу: зелёный — рост и хорошее, красный — падение и плохое, белый/серый — нейтральное,
  // синий — все игроки, бирюзовый — новые. Красный и зелёный всегда со значком ▲▼ / ✓✕ (их путают при дальтонизме).
  import Icon from './Icon.svelte';
  import { statsApi, StatsError, type Overview } from '../statsApi';
  import { APP_CHANGELOG } from '../changelog';

  let days = $state<7 | 30 | 90>(7);
  let data = $state<Overview | null>(null);
  let error = $state('');
  let loading = $state(false);

  async function load() {
    loading = true; error = '';
    try { data = await statsApi.overview(days); } catch (e) { error = e instanceof StatsError ? e.message : 'Не удалось загрузить статистику'; }
    loading = false;
  }
  $effect(() => { void days; void load(); });

  const delta = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : a ? 100 : 0);
  const kpis = $derived(data ? [
    { label: 'Игроков', icon: 'users' as const, v: data.kpi.users, d: delta(data.kpi.users, data.prev.users) },
    { label: 'Новых', icon: 'spark' as const, v: data.kpi.new, d: delta(data.kpi.new, data.prev.new) },
    { label: 'Запусков', icon: 'refresh' as const, v: data.kpi.sessions, d: delta(data.kpi.sessions, data.prev.sessions) },
    { label: 'Средняя сессия', icon: 'history' as const, v: `${Math.round(data.kpi.avgMin)} мин`, d: delta(data.kpi.avgMin, data.prev.avgMin) },
  ] : []);

  // График: все игроки и новые по дням (МСК), пропущенные дни — нулём
  let cw = $state(900);
  const W = $derived(Math.max(300, cw - 44)), H = 200;
  const series = $derived.by(() => {
    if (!data) return [];
    const map = new Map(data.series.map((s) => [s.d, s]));
    const out: { d: string; users: number; new: number }[] = [];
    const end = new Date(Date.now() + 3 * 3600e3);
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(end.getTime() - i * 864e5).toISOString().slice(0, 10);
      out.push(map.get(d) ?? { d, users: 0, new: 0 });
    }
    return out;
  });
  const max = $derived(Math.max(4, ...series.map((s) => s.users)) * 1.15);
  const x = (i: number) => (series.length > 1 ? (i * W) / (series.length - 1) : 0);
  const y = (v: number) => H - (v / max) * H;
  const line = (k: 'users' | 'new') => series.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(s[k]).toFixed(1)}`).join(' ');
  const releases = $derived(series.flatMap((s, i) => {
    const r = APP_CHANGELOG.find((c) => !c.test && c.date === s.d);
    return r ? [{ i, v: r.version }] : [];
  }));
  let hover = $state<number | null>(null);
  const hv = $derived(hover !== null ? series[hover] : undefined);
  const label = (d: string) => { const [, m = '', day = ''] = d.split('-'); return `${+day}.${m}`; };

  // Версии: самая свежая — актуальная, предыдущая — прошлая, дальше — устарела, ещё старше — очень старая
  const vRank = (v: string) => v.split('.').reduce((a, n) => a * 1000 + (+n || 0), 0);
  const versions = $derived.by(() => {
    if (!data) return [];
    const sorted = [...new Set(data.versions.map((v) => v.v))].sort((a, b) => vRank(b) - vRank(a));
    const total = data.versions.reduce((a, v) => a + v.n, 0) || 1;
    return data.versions.map((v) => {
      const r = sorted.indexOf(v.v);
      const kind = r === 0 ? 'ok' : r === 1 ? 'prev' : r <= 3 ? 'old' : 'bad';
      return { ...v, pct: Math.round((v.n / total) * 100), kind };
    }).sort((a, b) => vRank(b.v) - vRank(a.v));
  });
  const VK = { ok: ['актуальная'], prev: ['прошлая'], old: ['устарела'], bad: ['очень старая'] } as const;
  const fMax = $derived(Math.max(1, ...(data?.features.map((f) => f.n) ?? [1])));
  const hMax = $derived(Math.max(1, ...(data?.hours ?? [1])));
</script>

{#snippet mark(kind: string)}
  <!-- Значки рисуем сами: символы ✓ ✕ Windows превращает в цветные эмодзи -->
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {#if kind === 'ok'}<path d="M2.8 5.9 5.1 8.1 9.2 3.8" />
    {:else if kind === 'prev'}<circle cx="6" cy="6" r="1.6" fill="currentColor" stroke="none" />
    {:else if kind === 'old'}<path d="M6 2.5v4.2M6 9.3v.1" />
    {:else}<path d="m3 3 6 6M9 3 3 9" />{/if}
  </svg>
{/snippet}

<div class="bar">
  {#each [7, 30, 90] as d (d)}<button class="chip" class:on={days === d} onclick={() => (days = d as 7 | 30 | 90)}>{d} дней</button>{/each}
  <button class="chip ghost" disabled={loading} onclick={load}><Icon name="refresh" size={14} />Обновить</button>
</div>

{#if error}<p class="err"><Icon name="alert" size={16} />{error}</p>
{:else if !data}<p class="empty">Загружаю…</p>
{:else}
  <div class="kpis">
    {#each kpis as k (k.label)}
      <div class="kpi">
        <span class="ki"><Icon name={k.icon} size={17} /></span>
        <small>{k.label}</small>
        <b>{k.v}</b>
        <em class:up={k.d > 0} class:down={k.d < 0}>{k.d > 0 ? '▲\uFE0E' : k.d < 0 ? '▼\uFE0E' : '–'} {Math.abs(k.d)}% <i>к прошлым {days} дням</i></em>
      </div>
    {/each}
  </div>

  <div class="card chart">
    <div class="ttl"><h3>Игроки по дням</h3><span class="lg"><i style="background:#338ced"></i>Все игроки</span><span class="lg"><i style="background:#00a888"></i>Новые</span><small>по МСК</small></div>
    <svg bind:clientWidth={cw} width="100%" height={H + 40} viewBox="0 -12 {W + 44} {H + 40}" role="img" aria-label="Игроки по дням" onmouseleave={() => (hover = null)}>
      <defs><linearGradient id="ov-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#338ced" stop-opacity=".28" /><stop offset="1" stop-color="#338ced" stop-opacity="0" /></linearGradient></defs>
      {#each [0, 1, 2, 3] as k (k)}
        <line x1="0" x2={W} y1={(H * k) / 4} y2={(H * k) / 4} stroke="rgba(255,255,255,.06)" />
        <text x={W + 8} y={(H * k) / 4 + 4} class="ax">{Math.round(max * (1 - k / 4))}</text>
      {/each}
      <path d="{line('users')} L{W},{H} L0,{H} Z" fill="url(#ov-g)" />
      <path d={line('users')} fill="none" stroke="#338ced" stroke-width="2.5" stroke-linejoin="round" />
      <path d={line('new')} fill="none" stroke="#00a888" stroke-width="2" stroke-linejoin="round" />
      {#each releases as r (r.i)}
        <line x1={x(r.i)} x2={x(r.i)} y1="0" y2={H} stroke="rgba(255,255,255,.35)" stroke-dasharray="3 4" />
        <rect x={Math.min(Math.max(x(r.i) - 44, 0), W - 88)} y="2" width="88" height="22" rx="11" fill="#efefef" />
        <text x={Math.min(Math.max(x(r.i), 44), W - 44)} y="17" text-anchor="middle" class="rel">{r.v} вышла</text>
      {/each}
      {#each series as s, i (s.d)}
        {#if i === 0 || i === series.length - 1 || i % Math.ceil(series.length / 6) === 0}
          <text x={x(i)} y={H + 20} class="ax" text-anchor={i === 0 ? 'start' : i === series.length - 1 ? 'end' : 'middle'}>{label(s.d)}</text>
        {/if}
        <rect x={x(i) - W / series.length / 2} y="0" width={W / series.length} height={H} fill="transparent" onmouseenter={() => (hover = i)} role="presentation" />
      {/each}
      {#if hover !== null && hv}
        <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} stroke="rgba(255,255,255,.25)" />
        <circle cx={x(hover)} cy={y(hv.users)} r="4.5" fill="#338ced" stroke="#161618" stroke-width="2" />
        <circle cx={x(hover)} cy={y(hv.new)} r="4" fill="#00a888" stroke="#161618" stroke-width="2" />
      {/if}
    </svg>
    {#if hover !== null && hv}
      <div class="tip" style="left: {(x(hover) / (W + 44)) * 100}%">
        <b>{label(hv.d)}</b><span><i style="background:#338ced"></i>{hv.users} игроков</span><span><i style="background:#00a888"></i>{hv.new} новых</span>
      </div>
    {/if}
  </div>

  <div class="grid">
    <div class="card">
      <div class="ttl"><h3>Чем пользуются</h3><small>игроков за {days} дней</small></div>
      {#each data.features as f (f.k)}
        <div class="row"><span>{f.k}</span><i class="bar-t"><b style="width:{(f.n / fMax) * 100}%"></b></i><em>{f.n}</em></div>
      {:else}<p class="empty">Пока нет данных</p>{/each}
    </div>
    <div class="card">
      <div class="ttl"><h3>Версии</h3><small>игроки за 7 дней</small></div>
      {#each versions as v (v.v)}
        <div class="ver"><span class="vk {v.kind}">{@render mark(v.kind)}</span><b>{v.v}</b><small>{VK[v.kind as keyof typeof VK][0]}</small><i class="bar-t"><b class={v.kind} style="width:{v.pct}%"></b></i><em>{v.pct}%</em></div>
      {:else}<p class="empty">Пока нет данных</p>{/each}
    </div>
    <div class="card">
      <div class="ttl"><h3>Ошибки</h3><small>за {days} дней</small></div>
      {#each data.errors as e (e.k)}
        <div class="row err-r"><span title={e.k}><i class="dot"></i>{e.k}</span><em>{e.n}</em></div>
      {:else}<p class="ok"><span>{@render mark('ok')}</span>Ошибок нет</p>{/each}
    </div>
    <div class="card">
      <div class="ttl"><h3>Когда заходят</h3><small>запуски по часам, МСК</small></div>
      <div class="hours">
        {#each data.hours as n, h (h)}<div class="hr" title="{h}:00 — {n}"><i style="height:{Math.max(4, (n / hMax) * 100)}%; opacity:{0.25 + (n / hMax) * 0.75}"></i>{#if h % 6 === 0}<small>{h}</small>{/if}</div>{/each}
      </div>
    </div>
  </div>
{/if}

<style>
  .bar { display: flex; gap: 8px; margin-bottom: 14px; }
  .chip { height: 34px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface); color: var(--text-dim); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
  .chip.on { background: #efefef; color: #111; border-color: #efefef; }
  .chip.ghost { margin-left: auto; }
  .err { display: flex; gap: 8px; align-items: center; color: #ff8a8a; }
  .empty { color: var(--text-dim); font-size: 13px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 10px; }
  .kpi { position: relative; padding: 16px 18px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); }
  .kpi .ki { position: absolute; right: 16px; top: 16px; color: var(--text-dim); }
  .kpi small { display: block; font-size: 12.5px; color: var(--text-dim); font-weight: 700; }
  .kpi b { display: block; font-size: 28px; font-weight: 800; margin: 4px 0; }
  .kpi em { font-style: normal; font-size: 12.5px; font-weight: 800; color: #9a9aa2; }
  .kpi em.up { color: #3ddc84; } .kpi em.down { color: #ff6b6b; }
  .kpi em i { font-style: normal; font-weight: 500; color: #7a7a82; margin-left: 4px; }
  .card { position: relative; padding: 18px 20px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); }
  .ttl { display: flex; align-items: baseline; gap: 14px; margin-bottom: 12px; }
  .ttl h3 { font-size: 15px; } .ttl small { color: #7a7a82; font-size: 12px; margin-left: auto; }
  .lg { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--text-dim); }
  .lg i, .tip i { width: 10px; height: 3px; border-radius: 2px; display: inline-block; }
  .chart svg { width: 100%; display: block; }
  .ax { fill: #6f6f76; font-size: 11px; }
  .rel { fill: #1c1917; font-size: 11px; font-weight: 800; }
  .tip { position: absolute; top: 52px; transform: translateX(-50%); background: #0f0f12; border: 1px solid var(--border-strong); border-radius: 10px; padding: 8px 12px; font-size: 12.5px; pointer-events: none; display: flex; flex-direction: column; gap: 2px; white-space: nowrap; }
  .tip span { display: flex; align-items: center; gap: 6px; color: var(--text-dim); }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px; }
  .row { display: grid; grid-template-columns: 150px 1fr 40px; gap: 10px; align-items: center; padding: 6px 0; font-size: 13.5px; }
  .row span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bar-t { height: 6px; border-radius: 3px; background: rgba(255, 255, 255, 0.05); overflow: hidden; }
  .bar-t b { display: block; height: 100%; border-radius: 3px; background: #338ced; }
  .row em, .ver em { font-style: normal; font-weight: 800; text-align: right; }
  .ver { display: grid; grid-template-columns: 22px 60px 96px 1fr 44px; gap: 8px; align-items: center; padding: 6px 0; font-size: 13.5px; }
  .ver small { color: #8a8a92; font-size: 12px; }
  .vk { width: 20px; height: 20px; border-radius: 6px; display: grid; place-items: center; font-size: 11px; font-weight: 900; }
  .vk.ok, .bar-t b.ok { background: #0aac23; color: #fff; } .vk.prev, .bar-t b.prev { background: #6f6f76; color: #fff; }
  .vk.old, .bar-t b.old { background: #fbb315; color: #111; } .vk.bad, .bar-t b.bad { background: #dc3c3d; color: #fff; }
  .err-r { grid-template-columns: 1fr 40px; }
  .err-r span { display: flex; align-items: center; gap: 8px; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: #dc3c3d; flex: none; }
  .ok { display: flex; align-items: center; gap: 8px; color: #3ddc84; font-weight: 700; font-size: 13.5px; }
  .ok span { width: 20px; height: 20px; border-radius: 6px; background: #0aac23; color: #fff; display: grid; place-items: center; font-size: 12px; }
  .hours { display: grid; grid-template-columns: repeat(24, 1fr); gap: 4px; height: 140px; align-items: end; padding-bottom: 18px; }
  .hr { position: relative; height: 100%; display: flex; align-items: flex-end; }
  .hr i { display: block; width: 100%; border-radius: 4px 4px 2px 2px; background: #338ced; }
  .hr small { position: absolute; bottom: -18px; left: 0; font-size: 11px; color: #6f6f76; }
  @container (max-width: 900px) { .kpis { grid-template-columns: 1fr 1fr; } .grid { grid-template-columns: 1fr; } }
</style>
