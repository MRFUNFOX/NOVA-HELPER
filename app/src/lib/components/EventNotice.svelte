<script lang="ts">
  // Напоминание о мероприятии поверх игры: широкая карточка с картинкой (выбор владельца 31.12.2026 — C).
  // v — где стоит время: 1 — крупно справа, 2 — в кольце, 3 — строкой под названием, 4 — жёлтый скошенный край.
  let { v = 1, art, name, mins, time }: { v?: 1 | 2 | 3 | 4; art: string; name: string; mins: number; time: string } = $props();
  const R = 37, L = 2 * Math.PI * R;
  const word = $derived(mins === 1 ? 'минута' : 'минут');
</script>

<div class="n v{v}">
  <img src={art} alt="" />
  <div class="t">
    <b>{name}</b>
    {#if v === 3}<p><em>Через {mins} {word}</em><span>в {time}</span></p>{:else}<small>Начало в {time}</small>{/if}
  </div>
  {#if v === 1}<div class="big"><b>{mins}</b><span>{word}</span></div>
  {:else if v === 2}
    <div class="ring"><svg width="86" height="86" viewBox="0 0 86 86" aria-hidden="true"><circle cx="43" cy="43" r={R} /><circle class="p" cx="43" cy="43" r={R} stroke-dasharray={L} stroke-dashoffset={L * 0.38} /></svg><div><b>{mins}</b><span>мин</span></div></div>
  {:else if v === 4}<div class="slab"><div><b>{mins}</b><span>{word}</span></div></div>{/if}
  {#if v !== 2}<i class="tm"></i>{/if}
</div>

<style>
  .n { position: relative; display: flex; align-items: center; justify-content: space-between; width: 520px; height: 124px; overflow: hidden; border-radius: 20px; isolation: isolate; background: #0e0f13; color: #fff; font-family: var(--font, 'Manrope Variable', 'Segoe UI', sans-serif); line-height: 1.2; white-space: nowrap; box-shadow: 0 10px 32px rgb(0 0 0 / 0.5); }
  img { position: absolute; inset: 0; z-index: -2; width: 100%; height: 100%; object-fit: cover; object-position: center 45%; }
  .n::before { content: ''; position: absolute; inset: 0; z-index: -1; background: linear-gradient(90deg, rgb(8 8 10 / 0.92), rgb(8 8 10 / 0.5) 48%, rgb(8 8 10 / 0.12) 66%, rgb(8 8 10 / 0.8)); }
  .t { min-width: 0; padding-left: 24px; }
  .t > b { display: block; font-size: 26px; font-weight: 800; letter-spacing: -0.02em; overflow: hidden; text-overflow: ellipsis; }
  small { display: block; margin-top: 5px; font-size: 14px; font-weight: 600; color: #d6d6d6; }
  .tm { position: absolute; left: 0; bottom: 0; width: 62%; height: 3px; background: #ffc300; }

  .big { padding-right: 26px; text-align: center; text-shadow: 0 2px 16px #000; }
  .big b { display: block; font-size: 58px; font-weight: 800; line-height: 0.9; letter-spacing: -0.04em; color: #ffc300; }
  .big span { display: block; margin-top: 6px; font-size: 13.5px; font-weight: 700; }

  .ring { position: relative; margin-right: 20px; width: 86px; height: 86px; border-radius: 50%; background: rgb(8 8 10 / 0.7); }
  .ring circle { fill: none; stroke: rgb(255 255 255 / 0.16); stroke-width: 5; }
  .ring .p { stroke: #ffc300; stroke-linecap: round; transform: rotate(-90deg); transform-origin: center; }
  .ring div { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .ring b { font-size: 30px; font-weight: 800; line-height: 0.95; letter-spacing: -0.03em; }
  .ring span { font-size: 12px; font-weight: 700; color: #d6d6d6; }

  .v3::before { background: linear-gradient(90deg, rgb(8 8 10 / 0.92), rgb(8 8 10 / 0.5) 55%, rgb(8 8 10 / 0.05)); }
  .v3 p { display: flex; align-items: baseline; gap: 10px; margin: 6px 0 0; }
  .v3 em { font-style: normal; font-size: 19px; font-weight: 800; color: #ffc300; }
  .v3 span { font-size: 15px; font-weight: 600; color: #d6d6d6; }

  .slab { align-self: stretch; display: grid; place-items: center; width: 148px; padding-left: 26px; background: #ffc300; color: #141414; clip-path: polygon(34px 0, 100% 0, 100% 100%, 0 100%); text-align: center; }
  .slab b { display: block; font-size: 54px; font-weight: 800; line-height: 0.9; letter-spacing: -0.04em; }
  .slab span { display: block; margin-top: 5px; font-size: 14px; font-weight: 800; }
  .v4 .tm { width: 48%; }
</style>
