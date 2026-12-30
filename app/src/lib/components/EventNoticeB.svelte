<script lang="ts">
  // Черновик: ещё восемь видов таймера для напоминания (5–12). Лишнее удалить после выбора.
  let { v, art, name, mins, time }: { v: number; art: string; name: string; mins: number; time: string } = $props();
  const part = $derived(mins / 30);
  const two = $derived(String(mins).padStart(2, '0'));
  const STEPS = [30, 15, 10, 5, 0];
</script>

{#snippet title()}<div class="t"><b>{name}</b><small>Начало в {time}</small></div>{/snippet}

<div class="n v{v}">
  {#if v !== 10}<img src={art} alt="" />{/if}
  {#if v === 5}
    {@render title()}<div class="flip"><i>{two[0]}</i><i>{two[1]}</i><em>:</em><i>0</i><i>0</i></div>
  {:else if v === 6}
    {@render title()}<div class="big"><b>{mins}</b><span>мин</span></div>
    <div class="cells">{#each [30, 25, 20, 15, 10, 5] as c (c)}<i class:p={mins >= c}></i>{/each}</div>
  {:else if v === 7}
    {@render title()}
    <div class="sq"><svg width="96" height="96" viewBox="0 0 96 96"><rect x="5" y="5" width="86" height="86" rx="22" /><path class="p" pathLength="100" stroke-dasharray="{part * 100} 100" d="M48 5h21a22 22 0 0 1 22 22v42a22 22 0 0 1-22 22H27A22 22 0 0 1 5 69V27A22 22 0 0 1 27 5h21" /></svg><div class="num"><b>{mins}</b><span>мин</span></div></div>
  {:else if v === 8}
    {@render title()}<div class="big"><b>{mins}</b><span>мин</span></div>
    <svg class="edge" width="520" height="124" viewBox="0 0 520 124"><path class="bg" d="M260 2.5h237.5a20 20 0 0 1 20 20v79a20 20 0 0 1-20 20h-475a20 20 0 0 1-20-20v-79a20 20 0 0 1 20-20H260" /><path class="p" pathLength="100" stroke-dasharray="{part * 100} 100" d="M260 2.5h237.5a20 20 0 0 1 20 20v79a20 20 0 0 1-20 20h-475a20 20 0 0 1-20-20v-79a20 20 0 0 1 20-20H260" /></svg>
  {:else if v === 9}
    {@render title()}
    <div class="gauge"><svg width="140" height="84" viewBox="0 0 140 84"><path d="M12 74a58 58 0 0 1 116 0" /><path class="p" pathLength="100" stroke-dasharray="{part * 100} 100" d="M12 74a58 58 0 0 1 116 0" /></svg><b>{mins}</b><span>минут</span></div>
  {:else if v === 10}
    <div class="ph"><img src={art} alt="" /><svg width="104" height="104" viewBox="0 0 104 104"><circle cx="52" cy="52" r="48" /><circle class="p" cx="52" cy="52" r="48" pathLength="100" stroke-dasharray="{part * 100} 100" transform="rotate(-90 52 52)" /></svg></div>
    {@render title()}<div class="big"><b>{mins}</b><span>мин</span></div>
  {:else if v === 11}
    <div class="top">{@render title()}<div class="big"><b>{mins}</b><span>мин</span></div></div>
    <div class="line"><i class="bar" style="width: {(1 - part) * 100}%"></i>{#each STEPS as s (s)}<em class:cur={s === mins} class:done={s > mins} style="left: {(1 - s / 30) * 100}%"><u></u>{s || 'старт'}</em>{/each}</div>
  {:else}
    <div class="mid"><div class="num"><b>{mins}</b><span>мин</span></div></div>
    <div class="ct"><b>{name}</b><small>Начало в {time}</small></div>
    <div class="wing l"><i style="width: {part * 100}%"></i></div><div class="wing r"><i style="width: {part * 100}%"></i></div>
  {/if}
</div>

<style>
  .n { position: relative; display: flex; align-items: center; justify-content: space-between; width: 520px; height: 124px; overflow: hidden; border-radius: 22px; isolation: isolate; background: #0e0f13; color: #fff; font-family: var(--font); line-height: 1.2; white-space: nowrap; box-shadow: 0 10px 32px rgb(0 0 0 / 0.5); }
  .n > img { position: absolute; inset: 0; z-index: -2; width: 100%; height: 100%; object-fit: cover; object-position: center 45%; }
  .n::before { content: ''; position: absolute; inset: 0; z-index: -1; background: linear-gradient(90deg, rgb(8 8 10 / 0.92), rgb(8 8 10 / 0.45) 46%, rgb(8 8 10 / 0.12) 60%, rgb(8 8 10 / 0.9) 86%); }
  i, em, u { font-style: normal; text-decoration: none; }
  .t { min-width: 0; padding-left: 24px; }
  .t b, .ct b { display: block; font-size: 26px; font-weight: 800; letter-spacing: -0.02em; }
  small { display: block; margin-top: 5px; font-size: 14px; font-weight: 600; color: #dedede; }
  svg path, svg rect, svg circle { fill: none; stroke: rgb(255 255 255 / 0.2); stroke-width: 7; stroke-linecap: round; }
  svg .p { stroke: #ffc300; }
  .big { padding-right: 26px; text-align: center; }
  .big b { display: block; font-size: 50px; font-weight: 800; line-height: 0.88; letter-spacing: -0.04em; }
  .big span, .num span, .gauge span { font-size: 13px; font-weight: 700; color: #ffc300; }
  .big span { display: block; margin-top: 6px; }
  .num { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; }
  .num b { font-size: 40px; font-weight: 800; line-height: 0.88; letter-spacing: -0.04em; }

  .flip { display: flex; align-items: center; gap: 4px; padding-right: 20px; }
  .flip i { position: relative; display: grid; place-items: center; width: 40px; height: 60px; border-radius: 10px; background: linear-gradient(#2c2d33 50%, #1d1e22 50%); font-size: 38px; font-weight: 800; box-shadow: 0 4px 12px rgb(0 0 0 / 0.5); }
  .flip i::after { content: ''; position: absolute; left: 0; right: 0; top: calc(50% - 1px); height: 2px; background: rgb(0 0 0 / 0.55); }
  .flip em { color: #ffc300; font-size: 32px; font-weight: 800; padding-bottom: 4px; }

  .v6 .big { margin-left: auto; padding-right: 18px; }
  .cells { display: flex; flex-direction: column; gap: 5px; align-self: stretch; padding: 14px 16px 14px 0; }
  .cells i { flex: 1; width: 34px; border-radius: 4px; background: rgb(255 255 255 / 0.2); transform: skewX(-14deg); }
  .cells i.p { background: #ffc300; }

  .sq { position: relative; width: 96px; height: 96px; margin-right: 15px; border-radius: 24px; background: rgb(10 10 12 / 0.75); }
  .sq svg { position: absolute; inset: 0; }

  .edge { position: absolute; inset: 0; }
  .edge path { stroke-width: 5; }
  .edge .p { filter: drop-shadow(0 0 6px rgb(255 195 0 / 0.6)); }

  .gauge { position: relative; width: 140px; margin-right: 18px; text-align: center; height: 104px; }
  .gauge svg path { stroke-width: 11; }
  .gauge b { position: absolute; left: 0; right: 0; top: 36px; font-size: 44px; font-weight: 800; line-height: 1; letter-spacing: -0.04em; }
  .gauge span { position: absolute; left: 0; right: 0; bottom: 4px; }

  .v10 { height: 124px; border-radius: 62px 26px 26px 62px; justify-content: flex-start; }
  .v10::before { background: linear-gradient(90deg, #17181c, #0c0d10); }
  .ph { position: relative; width: 104px; height: 104px; margin-left: 10px; flex-shrink: 0; }
  .ph img { position: absolute; inset: 10px; width: 84px; height: 84px; border-radius: 50%; object-fit: cover; }
  .v10 .t { padding-left: 20px; } .v10 .big { margin-left: auto; padding-right: 30px; } .v10 .big b { color: #ffc300; } .v10 .big span { color: #fff; }

  .v11 { flex-direction: column; align-items: stretch; justify-content: center; gap: 12px; height: 136px; }
  .v11::before { background: linear-gradient(0deg, rgb(8 8 10 / 0.94) 30%, transparent 100%), linear-gradient(90deg, rgb(8 8 10 / 0.85), rgb(8 8 10 / 0.25) 60%, rgb(8 8 10 / 0.8)); }
  .top { display: flex; align-items: center; justify-content: space-between; }
  .v11 .big { display: flex; align-items: baseline; gap: 6px; } .v11 .big b { font-size: 42px; }
  .line { position: relative; height: 4px; margin: 0 40px 20px; border-radius: 4px; background: rgb(255 255 255 / 0.25); }
  .bar { position: absolute; inset: 0 auto 0 0; border-radius: 4px; background: #ffc300; }
  .line em { position: absolute; top: -4px; display: flex; flex-direction: column; align-items: center; gap: 5px; transform: translateX(-50%); font-size: 12px; font-weight: 700; color: #c9c9c9; }
  .line u { width: 12px; height: 12px; border-radius: 50%; background: #55565c; }
  .line .done u, .line .cur u { background: #ffc300; } .line .cur { color: #ffc300; } .line .cur u { box-shadow: 0 0 0 4px rgb(255 195 0 / 0.3); }

  .v12 { flex-direction: column; justify-content: flex-end; height: 148px; padding-bottom: 14px; }
  .v12::before { background: radial-gradient(ellipse at 50% 60%, rgb(8 8 10 / 0.9), rgb(8 8 10 / 0.35) 75%); }
  .mid { position: absolute; top: 12px; left: calc(50% - 34px); width: 68px; height: 68px; }
  .mid::before { content: ''; position: absolute; inset: 8px; border-radius: 12px; background: #ffc300; transform: rotate(45deg); }
  .mid .num { gap: 2px; color: #141414; } .mid .num b { font-size: 29px; } .mid .num span { color: #141414; font-size: 11.5px; font-weight: 800; }
  .ct { text-align: center; } .ct small { margin-top: 2px; } .ct b { font-size: 23px; }
  .wing { position: absolute; top: 44px; width: 180px; height: 4px; border-radius: 4px; background: rgb(255 255 255 / 0.22); }
  .wing i { position: absolute; top: 0; height: 100%; border-radius: 4px; background: #ffc300; }
  .wing.l { left: 28px; } .wing.l i { right: 0; } .wing.r { right: 28px; } .wing.r i { left: 0; }
</style>
