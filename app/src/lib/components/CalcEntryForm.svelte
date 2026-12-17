<script lang="ts">
  import { untrack } from 'svelte';
  // «Новая запись» калькулятора: одна форма для окна калькулятора и для быстрой записи у закреплённого «Итога».
  import { app } from '../state.svelte';
  import { calc } from '../calc.svelte';
  import { CATS, catOf, movDir, digits, groupDigits, money, short, type Kind, type Profile } from '../calc';
  import { catalog, lost, missing } from '../catalog.svelte';
  import { find, things, type Thing } from '../catalogPick';
  import { PRODUCT_ORDER, RAW_ORDER } from '../prices';
  import CatalogModal from './CatalogModal.svelte';

  let { prof, onclose, onsaved, title = 'Новая запись', closeIcon = 'back', start = 'inc' }: {
    prof: Profile; onclose: () => void; onsaved?: () => void; title?: string; closeIcon?: 'back' | 'close'; start?: Kind;
  } = $props();

  const GREEN = '#6fdc9a', RED = '#ff8a8a';
  const tint = (hex: string, a: string) => `background: ${hex}${a}; color: ${hex};`;

  let kind = $state<Kind>(untrack(() => start));
  let cat = $state(untrack(() => (start === 'mov' ? 'Добыл' : '')));
  let amount = $state('');
  let note = $state('');
  let when = $state<0 | 1>(0);
  // Вещь из каталога вики (необязательно): поиск с подсказками или кнопка-каталог
  void catalog.load();
  let picked = $state<Thing | null>(null);
  let color = $state(0);
  let qty = $state('1');
  let focus = $state(false);
  let showCat = $state(false);
  const list = $derived(catalog.data ? things(catalog.data) : []);
  const hints = $derived(focus && note.trim().length >= 2 && picked?.n !== note ? find(list, note, 'all', 6) : []);
  const pic = $derived(picked ? (picked.colors?.[color] ?? picked.img) : '');
  function pick(t: Thing, c?: string) {
    picked = t;
    color = c && t.colors ? Math.max(0, t.colors.indexOf(c)) : 0;
    note = t.n;
    focus = false;
    showCat = false;
    // Категорию подставляем, если игрок её не выбрал
    if (!cat && kind !== 'mov') {
      const buyer = RAW_ORDER.includes(t.n) || PRODUCT_ORDER.includes(t.n) || (t.n === 'Шкура животного');
      cat = kind === 'inc' ? (buyer ? 'Скупщик' : 'Рынок') : t.group === 'tuning' ? 'Тюнинг' : 'Покупка';
    }
  }
  function unpick() { picked = null; color = 0; qty = '1'; }
  const ok = (u: string | undefined) => !!u && !missing[u];
  const amt = $derived(digits(amount));
  /** «Повторить недавнее»: до трёх разных записей того же вида */
  const recent = $derived.by(() => {
    const seen = new Set<string>(), out: { name: string; cat: string; sum: number; note?: string }[] = [];
    for (const e of prof.entries) {
      if (e.k !== kind || out.length >= 3) continue;
      const key = e.cat + e.sum;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name: `${e.it?.n || e.note || e.cat} · ${money(e.sum)}`, cat: e.cat, sum: e.sum, note: e.it ? undefined : e.note });
    }
    return out;
  });

  function setKind(k: Kind) { kind = k; cat = k === 'mov' ? 'Добыл' : ''; }
  // Без денег: нужен предмет (из каталога или своими словами), сумма не нужна
  const mov = $derived(kind === 'mov');
  const what = $derived(picked ? picked.n : note.trim());
  const can = $derived(mov ? !!what : !!amt);
  const q = $derived(Math.max(1, digits(qty) || 1));
  function save(more: boolean) {
    if (!can) return;
    const d = mov ? movDir(cat || 'Добыл') : undefined;
    const it = picked ? { r: picked.r, n: picked.n, ...(pic ? { img: pic } : {}), q, ...(d ? { d } : {}) }
      : mov ? { r: `text:${what.toLowerCase()}`, n: what, q, d } : undefined;
    calc.add({ at: when ? Date.now() - 86400e3 : Date.now(), k: kind, cat: cat || (mov ? 'Добыл' : 'Другое'), sum: mov ? 0 : amt, note: it ? '' : note.trim(), ...(it ? { it } : {}) }, prof.id);
    app.notify(mov ? `На складе: ${d! > 0 ? '+' : '−'}${q} ${what}` : `${kind === 'inc' ? 'Записал доход' : 'Записал расход'} ${money(amt)}`);
    amount = ''; note = ''; unpick();
    if (!more) { cat = ''; onsaved?.(); onclose(); }
  }
  const fmtInput = (e: Event) => groupDigits(digits((e.currentTarget as HTMLInputElement).value));
</script>

{#snippet ico(path: string, size = 18)}
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={path} /></svg>
{/snippet}

{#if showCat}<CatalogModal query={picked ? '' : note} onpick={pick} onclose={() => (showCat = false)} />{/if}

<div class="form">
  <div class="shead">
    {#if closeIcon === 'back'}<button class="ib" aria-label="Назад" onclick={onclose}>{@render ico('M15 6l-6 6 6 6')}</button>{/if}
    <b class="grow">{title}</b>
    {#if closeIcon === 'close'}<button class="ib" aria-label="Закрыть" onclick={onclose}>{@render ico('M6 6l12 12M18 6L6 18', 16)}</button>{/if}
  </div>
  <div class="scroll">
    <div class="sw">
      <button class="inc" class:on={kind === 'inc'} onclick={() => setKind('inc')}>{@render ico('M12 19V5M6 11l6-6 6 6', 16)}Заработал</button>
      <button class="exp" class:on={kind === 'exp'} onclick={() => setKind('exp')}>{@render ico('M12 5v14M6 13l6 6 6-6', 16)}Потратил</button>
      <button class="mv" class:on={mov} onclick={() => setKind('mov')} title="Нашёл, добыл, использовал, потерял — без денег">{@render ico('M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8', 16)}Без денег</button>
    </div>
    {#if mov}
    <p class="mhint">Только склад: предмет прибавится или убавится, деньги не меняются.</p>
    {:else}
    <div class="lbl"><span>Сколько</span></div>
    <div class="mbox">
      <span class="dollar" style="color: {amt ? (kind === 'inc' ? GREEN : RED) : '#55585f'}">$</span>
      <!-- svelte-ignore a11y_autofocus -->
      <input type="text" inputmode="numeric" placeholder="0" value={amount} oninput={(e) => (amount = fmtInput(e))} onkeydown={(e) => { if (e.key === 'Enter') save(false); }} aria-label="Сумма" autofocus />
      {#if amt}<button class="ib" aria-label="Стереть сумму" onclick={() => (amount = '')}>{@render ico('M6 6l12 12M18 6L6 18', 16)}</button>{/if}
    </div>
    <div class="quick">
      {#each [10000, 50000, 100000, 500000] as q (q)}<button onclick={() => (amount = groupDigits(amt + q))}>+{short(q)}</button>{/each}
    </div>
    {/if}
    <div class="lbl"><span>{mov ? 'Какой предмет' : kind === 'inc' ? 'Что продали' : 'Что купили'} <span class="muted">— из каталога NOVA или своими словами</span></span></div>
    <div class="what">
      {#if picked}
        <div class="pk">
          {#if ok(pic)}<img src={pic} alt="" onerror={() => lost(pic)} />{:else}<span class="noimg"></span>{/if}
          <span class="grow"><b>{picked.n}</b><small>{picked.sub}{picked.colors ? ` · цвет ${color + 1} из ${picked.colors.length}` : ''}</small></span>
          <label class="qty"><small>Сколько шт.</small><input type="text" inputmode="numeric" value={qty} oninput={(e) => (qty = String(digits((e.currentTarget as HTMLInputElement).value) || ''))} aria-label="Количество" /></label>
          <button class="ib" aria-label="Убрать вещь" onclick={() => { unpick(); note = ''; }}>{@render ico('M6 6l12 12M18 6L6 18', 16)}</button>
        </div>
        {#if picked.colors}
          <div class="cols" role="radiogroup" aria-label="Цвет">
            {#each picked.colors as c, i (c)}<button class="cl" class:on={color === i} role="radio" aria-checked={color === i} aria-label="Цвет {i + 1}" onclick={() => (color = i)}>{#if ok(c)}<img src={c} alt="" onerror={() => lost(c)} />{/if}</button>{/each}
          </div>
        {/if}
      {:else}
        <div class="srow">
          <input class="txt grow" type="text" maxlength="80" placeholder="Например: алмаз, Zonda, куртка" bind:value={note} onfocus={() => (focus = true)} onblur={() => setTimeout(() => (focus = false), 150)} aria-label="Что" />
          <button class="catbtn" title="Открыть каталог NOVA" aria-label="Открыть каталог NOVA" onclick={() => (showCat = true)}>{@render ico('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', 18)}</button>
        </div>
        {#if hints.length}
          <div class="hints">
            {#each hints as t (t.r)}
              <button class="hint" onmousedown={(e) => e.preventDefault()} onclick={() => pick(t)}>
                {#if ok(t.img)}<img src={t.img} alt="" onerror={() => lost(t.img)} />{:else}<span class="noimg"></span>{/if}
                <span class="grow"><b>{t.n}</b><small>{t.sub}</small></span>{#if t.price}<span class="pr">{money(t.price)}</span>{/if}
              </button>
            {/each}
            <div class="hint plain">Нет в списке — запишется «{note.trim()}» как есть</div>
          </div>
        {/if}
      {/if}
    </div>
    {#if mov && !picked && what}
      <label class="lbl qrow"><span>Сколько шт.</span><input class="txt qn" type="text" inputmode="numeric" value={qty} oninput={(e) => (qty = String(digits((e.currentTarget as HTMLInputElement).value) || ''))} aria-label="Количество" /></label>
    {/if}
    {#if recent.length && !mov}
      <div class="lbl"><span>Повторить недавнее</span></div>
      <div class="recent">
        {#each recent as r (r.name)}
          {@const c = catOf(kind, r.cat)}
          <button onclick={() => { amount = groupDigits(r.sum); cat = r.cat; note = r.note ?? ''; }}><i style={tint(c.color, '2a')}>{@render ico(c.icon, 13)}</i>{r.name}</button>
        {/each}
      </div>
    {/if}
    <div class="lbl"><span>{mov ? 'Что случилось' : kind === 'inc' ? 'Откуда деньги' : 'На что потратил'}</span>{#if !mov}<span class="muted">не выбрали — будет «Другое»</span>{/if}</div>
    <div class="cats">
      {#each CATS[kind].filter((c) => c.name !== 'Изменено') as c (c.name)}
        <button class="cat" style={cat === c.name ? `border-color: ${c.color}; background: ${c.color}14; color: var(--text);` : ''} aria-pressed={cat === c.name} onclick={() => (cat = mov ? c.name : cat === c.name ? '' : c.name)}>
          <span class="ico" style={tint(c.color, cat === c.name ? '33' : '1c')}>{@render ico(c.icon, 17)}</span>{c.name}
        </button>
      {/each}
    </div>
    <div class="nrow">
      <span class="grow"></span>
      <div class="seg">
        <button class="chip" class:on={when === 0} onclick={() => (when = 0)}>Сегодня</button>
        <button class="chip" class:on={when === 1} onclick={() => (when = 1)}>Вчера</button>
      </div>
    </div>
  </div>
  <div class="foot">
    <button class="go" class:mvgo={mov} disabled={!can} onclick={() => save(false)}>{mov ? (what ? `На склад: ${movDir(cat || 'Добыл') > 0 ? '+' : '−'}${q} ${what}` : 'Выберите предмет') : amt ? `${kind === 'inc' ? 'Записать доход +' : 'Записать расход −'}${money(amt)}` : 'Введите сумму'}</button>
    <button class="ghost" disabled={!can} title="Записать и сразу ввести следующую" onclick={() => save(true)}>Записать и ещё</button>
  </div>
</div>

<style>
  .form { flex: 1; min-height: 0; height: 100%; display: flex; flex-direction: column; color: var(--text); --g: #6fdc9a; --r: #ff8a8a; }
  button { font-family: inherit; }
  .grow { flex: 1; min-width: 0; }
  .muted { font-weight: 600; color: #6c7078; }
  .ib { width: 34px; height: 34px; flex-shrink: 0; border: 0; border-radius: 8px; background: transparent; color: var(--text-dim); display: grid; place-items: center; cursor: pointer; }
  .ib:hover { background: var(--surface-2); color: var(--text); }
  .shead { display: flex; align-items: center; gap: 6px; padding: 10px 10px 0 8px; flex-shrink: 0; }
  .shead b { font-size: 15px; padding-left: 4px; }
  .scroll { flex: 1; min-height: 0; overflow: auto; padding: 10px 18px 14px; }
  .sw { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 4px; padding: 4px; border-radius: 13px; background: #111214; }
  .sw button { height: 44px; border: 0; border-radius: 10px; background: transparent; color: var(--text-muted); font-size: 14px; font-weight: 800; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; }
  .sw .inc.on { background: var(--g); color: #0d2416; }
  .sw .exp.on { background: var(--r); color: #2b0d0d; }
  .sw .mv.on { background: #8fb0ff; color: #0d1730; }
  .mhint { margin: 10px 2px 0; font-size: 12.5px; color: var(--text-muted); }
  .qrow { align-items: center; } .qn { width: 90px; height: 38px; text-align: center; }
  .lbl { display: flex; justify-content: space-between; font-size: 12px; font-weight: 800; color: var(--text-dim); margin: 16px 0 8px; }
  .mbox { display: flex; align-items: center; gap: 4px; height: 72px; padding: 0 18px; border-radius: 14px; background: #111214; border: 1px solid var(--border-strong); }
  .mbox:focus-within { border-color: rgba(255, 195, 0, 0.7); }
  .mbox input { flex: 1; min-width: 0; height: 100%; border: 0; background: transparent; color: var(--text); font: inherit; font-size: 34px; font-weight: 800; outline: none; font-variant-numeric: tabular-nums; }
  .dollar { font-size: 34px; font-weight: 800; }
  .quick { display: flex; gap: 6px; margin-top: 8px; }
  .quick button { flex: 1; height: 32px; border: 1px solid var(--border-strong); border-radius: 9px; background: transparent; color: #d5d7dc; font-size: 12.5px; font-weight: 700; cursor: pointer; }
  .quick button:hover, .recent button:hover { background: var(--surface-2); }
  .recent { display: flex; gap: 6px; flex-wrap: wrap; }
  .recent button { height: 34px; padding: 0 12px 0 6px; border: 1px solid var(--border-strong); border-radius: 99px; background: transparent; color: #d5d7dc; font-size: 12.5px; font-weight: 700; cursor: pointer; display: flex; align-items: center; gap: 7px; }
  .recent i { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; }
  .cats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .cat { height: 66px; border: 1px solid var(--border); border-radius: 12px; background: var(--bg); color: #d5d7dc; font-size: 12px; font-weight: 700; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 0 4px; }
  .cat:hover { border-color: #44464d; }
  .ico { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; flex-shrink: 0; }
  .nrow { display: flex; gap: 10px; align-items: flex-end; }
  .what { display: flex; flex-direction: column; gap: 8px; }
  .srow { display: flex; gap: 8px; }
  .catbtn { width: 46px; height: 46px; flex-shrink: 0; border: 0; border-radius: 12px; background: #26262a; color: var(--accent); display: grid; place-items: center; cursor: pointer; }
  .catbtn:hover { background: #2e2e33; }
  .hints { background: #111214; border: 1px solid var(--border-strong); border-radius: 14px; padding: 6px; display: flex; flex-direction: column; }
  .hint { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border: 0; border-radius: 10px; background: transparent; color: var(--text); text-align: left; font: inherit; cursor: pointer; }
  .hint:hover { background: #1f1f22; }
  .hint img, .hint .noimg, .pk img, .pk .noimg { width: 40px; height: 40px; flex-shrink: 0; border-radius: 10px; background: #202024; object-fit: contain; padding: 3px; }
  .hint b, .pk b { display: block; font-size: 13.5px; } .hint small, .pk small { display: block; color: var(--text-muted); font-size: 11.5px; }
  .hint .pr { color: var(--accent-soft); font-weight: 700; font-size: 12.5px; white-space: nowrap; }
  .hint.plain { color: var(--text-muted); font-size: 12.5px; cursor: default; }
  .pk { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 14px; background: #111214; border: 1px solid var(--accent); }
  .qty { display: flex; flex-direction: column; gap: 2px; } .qty small { color: var(--text-muted); font-size: 10.5px; font-weight: 700; }
  .qty input { width: 70px; height: 32px; border-radius: 8px; border: 1px solid var(--border-strong); background: #18191c; color: var(--text); text-align: center; font: inherit; font-weight: 800; }
  .cols { display: flex; gap: 6px; flex-wrap: wrap; }
  .cl { width: 38px; height: 38px; border-radius: 50%; border: 0; background: #202024; padding: 3px; cursor: pointer; }
  .cl img { width: 100%; height: 100%; object-fit: contain; } .cl.on { outline: 2px solid var(--accent); }
  .txt { width: 100%; box-sizing: border-box; height: 42px; padding: 0 14px; border-radius: 10px; background: #111214; border: 1px solid var(--border-strong); color: var(--text); font: inherit; font-size: 14px; outline: none; }
  .txt:focus { border-color: rgba(255, 195, 0, 0.7); }
  .seg { display: flex; gap: 2px; padding: 3px; border-radius: 10px; background: rgba(0, 0, 0, 0.3); flex-shrink: 0; }
  .chip { height: 30px; padding: 0 12px; border: 0; border-radius: 8px; background: transparent; color: var(--text-dim); font-size: 12.5px; font-weight: 700; cursor: pointer; }
  .chip.on { background: var(--surface-3); color: var(--text); }
  .foot { display: flex; gap: 8px; padding: 12px 18px 16px; border-top: 1px solid var(--border); flex-shrink: 0; }
  .go { flex: 1; height: 50px; border: 0; border-radius: 12px; background: var(--accent); color: var(--on-accent); font-size: 15px; font-weight: 800; cursor: pointer; }
  .go:disabled, .ghost:disabled { opacity: 0.35; cursor: default; }
  .ghost { height: 50px; padding: 0 16px; border: 1px solid var(--border-strong); border-radius: 12px; background: transparent; color: #d5d7dc; font-size: 13.5px; font-weight: 700; cursor: pointer; white-space: nowrap; }
</style>
