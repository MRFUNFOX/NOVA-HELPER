<script lang="ts">
  // Напоминание о мероприятии поверх игры: карточка с картинкой и кольцом-таймером (выбор владельца 31.12.2026 — C, вариант 2).
  // Кольцо — как минутная шкала: полное = 30 минут, 15 минут = половина.
  // v: 1 — крупное кольцо справа, 2 — деления секундомера, 3 — большой круг за краем карточки, 4 — кольцо слева.
  let { v = 1, art, name, mins, time }: { v?: 1 | 2 | 3 | 4; art: string; name: string; mins: number; time: string } = $props();
  const part = $derived(Math.min(1, mins / 30));
  const S = $derived(v === 3 ? 196 : 100), W = $derived(v === 3 ? 9 : 8);
  const R = $derived((S - W) / 2 - 1), L = $derived(2 * Math.PI * R);
  const TICKS = 30;
</script>

<div class="n v{v}">
  <img src={art} alt="" />
  <div class="t"><b>{name}</b><small>Начало в {time}</small></div>
  <div class="ring" style="width: {S}px; height: {S}px">
    <svg width={S} height={S} viewBox="0 0 {S} {S}" aria-hidden="true">
      {#if v === 2}
        {#each Array(TICKS) as _, i (i)}<line class:p={i < Math.round(part * TICKS)} x1={S / 2} y1="3" x2={S / 2} y2="14" transform="rotate({(i * 360) / TICKS} {S / 2} {S / 2})" />{/each}
      {:else}
        <circle cx={S / 2} cy={S / 2} r={R} stroke-width={W} />
        <!-- У круга за краем видна только дуга в 80° слева: вся шкала помещается на ней, снизу вверх -->
        <circle class="p" cx={S / 2} cy={S / 2} r={R} stroke-width={W} stroke-dasharray="{(v === 3 ? 80 / 360 : 1) * part * L} {L}" transform="rotate({v === 3 ? 140 : -90} {S / 2} {S / 2})" />
      {/if}
    </svg>
    <div class="num"><b>{mins}</b><span>мин</span></div>
  </div>
</div>

<style>
  .n { position: relative; display: flex; align-items: center; justify-content: space-between; width: 520px; height: 124px; overflow: hidden; border-radius: 22px; isolation: isolate; background: #0e0f13; color: #fff; font-family: var(--font, 'Manrope Variable', 'Segoe UI', sans-serif); line-height: 1.2; white-space: nowrap; box-shadow: 0 10px 32px rgb(0 0 0 / 0.5); }
  img { position: absolute; inset: 0; z-index: -2; width: 100%; height: 100%; object-fit: cover; object-position: center 45%; }
  .n::before { content: ''; position: absolute; inset: 0; z-index: -1; background: linear-gradient(90deg, rgb(8 8 10 / 0.92), rgb(8 8 10 / 0.45) 46%, rgb(8 8 10 / 0.1) 60%, rgb(8 8 10 / 0.88) 84%); }
  .t { min-width: 0; flex: 1; padding-left: 24px; }
  .t b { display: block; font-size: 26px; font-weight: 800; letter-spacing: -0.02em; overflow: hidden; text-overflow: ellipsis; }
  small { display: block; margin-top: 5px; font-size: 14px; font-weight: 600; color: #dedede; }

  .ring { position: relative; flex-shrink: 0; margin-right: 14px; border-radius: 50%; background: rgb(10 10 12 / 0.72); }
  svg { position: absolute; inset: 0; }
  circle { fill: none; stroke: rgb(255 255 255 / 0.17); }
  circle.p { stroke: #ffc300; stroke-linecap: round; filter: drop-shadow(0 0 7px rgb(255 195 0 / 0.45)); }
  line { stroke: rgb(255 255 255 / 0.24); stroke-width: 3.6; stroke-linecap: round; }
  line.p { stroke: #ffc300; }
  .num { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .num b { font-size: 40px; font-weight: 800; line-height: 0.88; letter-spacing: -0.04em; }
  .num span { margin-top: 5px; font-size: 12.5px; font-weight: 700; color: #ffc300; }

  .v3 .ring { margin-right: -72px; background: rgb(10 10 12 / 0.9); }
  .v3 .num { right: 70px; left: 8px; }
  .v3 .num b { font-size: 54px; }
  .v3 .num span { font-size: 14px; }
  .v3::before { background: linear-gradient(90deg, rgb(8 8 10 / 0.92), rgb(8 8 10 / 0.45) 50%, rgb(8 8 10 / 0.1)); }

  .v4 { flex-direction: row-reverse; }
  .v4 .ring { margin: 0 0 0 14px; }
  .v4 .t { padding-left: 18px; }
  .v4::before { background: linear-gradient(90deg, rgb(8 8 10 / 0.95) 24%, rgb(8 8 10 / 0.6) 58%, rgb(8 8 10 / 0.02)); }
</style>
