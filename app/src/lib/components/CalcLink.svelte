<script lang="ts">
  // «Учёт обновился — теперь есть склад»: один раз после обновления просим указать предметы в старых записях.
  // Где по тексту записи предмет угадан — он уже подставлен и отмечен; игрок проверяет, меняет или пропускает.
  import { app } from '../state.svelte';
  import { calc } from '../calc.svelte';
  import { dayMonth, digits, money } from '../calc';
  import { catalog, lost, missing } from '../catalog.svelte';
  import { guess, things, type Thing } from '../catalogPick';
  import { doneLink, toLink } from '../calcLink';
  import CatalogModal from './CatalogModal.svelte';

  let { onclose }: { onclose: () => void } = $props();

  interface Row { prof: string; pname: string; id: string; k: 'inc' | 'exp'; sum: number; at: number; text: string; t: Thing | null; q: string; on: boolean }
  void catalog.load();
  const list = $derived(catalog.data ? things(catalog.data) : []);
  let rows = $state<Row[]>([]);
  let ready = $state(false);
  $effect(() => {
    if (ready || !list.length) return;
    rows = toLink(calc.profiles).map(({ prof, e }) => {
      const g = guess(list, e.note!);
      return { prof: prof.id, pname: prof.name, id: e.id, k: e.k as 'inc' | 'exp', sum: e.sum, at: e.at, text: e.note!.trim(), t: g?.t ?? null, q: String(g?.q ?? 1), on: !!g?.sure };
    });
    sure = rows.filter((r) => r.on).length;
    ready = true;
  });
  const many = $derived(new Set(rows.map((r) => r.prof)).size > 1);
  const chosen = $derived(rows.filter((r) => r.on && r.t));
  let sure = $state(0);
  let pickFor = $state(-1);

  function pick(t0: Thing, color?: string) {
    const ci = color && t0.colors ? t0.colors.indexOf(color) : -1;
    const t: Thing = ci >= 0 ? { ...t0, img: color!, n: `${t0.n} (цвет ${ci + 1})`, colors: undefined } : t0;
    const r = rows[pickFor]; if (r) { r.t = t; r.on = true; } pickFor = -1;
  }
  function save() {
    calc.attach(chosen.map((r) => ({ prof: r.prof, id: r.id, it: { r: r.t!.r, n: r.t!.n, ...(r.t!.img ? { img: r.t!.img } : {}), q: Math.max(1, digits(r.q) || 1) } })));
    doneLink();
    app.notify(chosen.length ? `На склад попало записей: ${chosen.length}` : 'Готово');
    onclose();
  }
  function never() { doneLink(); onclose(); }
  const pic = (t: Thing | null) => (t?.img && !missing[t.img] ? t.img : '');
</script>

{#snippet ico(path: string, size = 16)}
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={path} /></svg>
{/snippet}

{#if pickFor >= 0}<CatalogModal query={rows[pickFor]?.t ? '' : (rows[pickFor]?.text ?? '')} onpick={pick} onclose={() => (pickFor = -1)} />{/if}

<div class="form">
  <div class="shead">
    <button class="ib" aria-label="Позже" title="Позже" onclick={onclose}>{@render ico('M15 6l-6 6 6 6', 18)}</button>
    <b class="grow">Учёт обновился — теперь есть склад</b>
  </div>
  <div class="scroll">
    <div class="intro">
      <span class="big">{@render ico('M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8', 26)}</span>
      <p>Купил — предмет прибавится на складе, продал — убавится. Чтобы старые записи тоже попали на склад, укажите, какой в них был предмет.
        {#if ready}<b>Уверенно угадали {sure} из {rows.length}</b> — они отмечены. Остальные проверьте: включите галочку или выберите другой предмет.{/if}</p>
    </div>
    {#if !ready}
      <div class="empty">Загружаем каталог NOVA…</div>
    {:else}
      {#each rows as r, i (r.id)}
        {#if many && (i === 0 || rows[i - 1]!.prof !== r.prof)}<div class="pname">{r.pname}</div>{/if}
        <div class="row" class:off={!r.on || !r.t}>
          <div class="src">
            <b>«{r.text}»</b>
            <small><span style="color: {r.k === 'inc' ? '#6fdc9a' : '#ff8a8a'}">{r.k === 'inc' ? 'Продал +' : 'Купил −'}{money(r.sum)}</span> · {dayMonth(new Date(r.at))}</small>
          </div>
          <span class="arr">{@render ico('M5 12h14M13 6l6 6-6 6', 16)}</span>
          {#if r.t}
            <div class="pk" class:dim={!r.on}>
              {#if pic(r.t)}<img src={pic(r.t)} alt="" onerror={() => lost(r.t?.img)} />{:else}<span class="noimg"></span>{/if}
              <span class="grow nm"><b>{r.t.n}</b><button class="lnk" onclick={() => (pickFor = i)}>другой</button></span>
              <label class="qty"><small>шт.</small><input type="text" inputmode="numeric" value={r.q} disabled={!r.on} oninput={(e) => (r.q = String(digits((e.currentTarget as HTMLInputElement).value) || ''))} aria-label="Сколько штук" /></label>
              <button class="tg" class:on={r.on} aria-pressed={r.on} title={r.on ? 'Пропустить' : 'Вернуть'} aria-label={r.on ? 'Пропустить запись' : 'Вернуть запись'} onclick={() => (r.on = !r.on)}>{@render ico(r.on ? 'M4 12l5 5L20 6' : 'M12 5v14M5 12h14')}</button>
            </div>
          {:else}
            <div class="pk none">
              <span class="grow">Не нашли предмет</span>
              <button class="choose" onclick={() => (pickFor = i)}>{@render ico('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', 14)}Выбрать</button>
            </div>
          {/if}
        </div>
      {/each}
    {/if}
  </div>
  <div class="foot">
    <button class="go" disabled={!ready} onclick={save}>{chosen.length ? `На склад: ${chosen.length} ${chosen.length === 1 ? 'запись' : chosen.length < 5 ? 'записи' : 'записей'}` : 'Ничего не добавлять'}</button>
    <button class="ghost" onclick={onclose}>Позже</button>
    <button class="ghost" title="Окно больше не появится. Привязать старые записи можно во вкладке «Склад»" onclick={never}>Не нужно</button>
  </div>
</div>

<style>
  .form { flex: 1; min-height: 0; height: 100%; display: flex; flex-direction: column; color: var(--text); container-type: inline-size; }
  button { font-family: inherit; }
  .grow { flex: 1; min-width: 0; }
  .ib { width: 34px; height: 34px; flex-shrink: 0; border: 0; border-radius: 8px; background: transparent; color: var(--text-dim); display: grid; place-items: center; cursor: pointer; }
  .ib:hover { background: var(--surface-2); color: var(--text); }
  .shead { display: flex; align-items: center; gap: 6px; padding: 10px 10px 0 8px; flex-shrink: 0; }
  .shead b { font-size: 15px; padding-left: 4px; }
  .scroll { flex: 1; min-height: 0; overflow: auto; padding: 10px 18px 14px; }
  .intro { display: flex; gap: 14px; align-items: flex-start; padding: 14px 16px; border-radius: 16px; background: rgba(143, 176, 255, 0.1); margin-bottom: 12px; }
  .intro .big { display: grid; place-items: center; width: 44px; height: 44px; flex-shrink: 0; border-radius: 50%; background: rgba(143, 176, 255, 0.18); color: #b8ccff; }
  .intro p { margin: 0; font-size: 13.5px; line-height: 1.5; color: var(--text-dim); }
  .intro b { color: var(--text); }
  .empty { padding: 30px 0; text-align: center; color: var(--text-muted); font-size: 13px; }
  .pname { margin: 14px 2px 6px; font-size: 12px; font-weight: 800; color: var(--text-dim); }
  .row { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1.25fr); align-items: center; gap: 10px; padding: 6px 0; }
  .src { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .src b { font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .src small { font-size: 11.5px; color: var(--text-muted); }
  .arr { color: var(--text-muted); }
  .row.off .arr { opacity: 0.4; }
  .pk { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 6px 8px 6px 10px; box-sizing: border-box; border-radius: 14px; background: #111214; border: 1px solid rgba(255, 195, 0, 0.55); }
  .pk.dim { border-color: transparent; opacity: 0.5; }
  .pk.none { border: 1px dashed var(--border-strong); color: var(--text-muted); font-size: 13px; }
  .pk img, .noimg { width: 36px; height: 36px; flex-shrink: 0; object-fit: contain; border-radius: 10px; background: rgba(255, 255, 255, 0.04); }
  .nm { display: flex; flex-direction: column; align-items: flex-start; }
  .nm b { font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
  .lnk { padding: 0; border: 0; background: none; color: var(--text-muted); font-size: 11.5px; text-decoration: underline; cursor: pointer; }
  .lnk:hover { color: var(--accent); }
  .qty { display: flex; align-items: center; gap: 4px; } .qty small { font-size: 11px; color: var(--text-muted); }
  .qty input { width: 54px; height: 32px; border-radius: 99px; border: 1px solid var(--border-strong); background: transparent; color: var(--text); text-align: center; font: inherit; font-size: 14px; font-weight: 800; outline: none; }
  .qty input:focus { border-color: var(--accent); }
  .tg { width: 32px; height: 32px; flex-shrink: 0; border: 0; border-radius: 50%; display: grid; place-items: center; background: var(--surface-2); color: var(--text-muted); cursor: pointer; }
  .tg.on { background: var(--accent); color: var(--on-accent); }
  .choose { display: flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border: 0; border-radius: 99px; background: var(--surface-2); color: var(--text-dim); font-size: 12.5px; font-weight: 700; cursor: pointer; }
  .choose:hover { color: var(--text); }
  .foot { display: flex; gap: 8px; padding: 12px 18px 16px; border-top: 1px solid var(--border); flex-shrink: 0; }
  .go { flex: 1; height: 50px; border: 0; border-radius: 99px; background: var(--accent); color: var(--on-accent); font-size: 15px; font-weight: 800; cursor: pointer; }
  .go:disabled { opacity: 0.35; cursor: default; }
  .ghost { height: 50px; padding: 0 16px; border: 0; border-radius: 99px; background: var(--surface); color: #d5d7dc; font-size: 13.5px; font-weight: 700; cursor: pointer; white-space: nowrap; }
  /* Узкое окно в игре: предмет под текстом записи */
  @container (max-width: 520px) {
    .row { grid-template-columns: minmax(0, 1fr); gap: 6px; padding: 8px 0; border-bottom: 1px solid var(--border); }
    .arr { display: none; }
  }
</style>
