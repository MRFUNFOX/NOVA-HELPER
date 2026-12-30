<script lang="ts">
  // Напоминание о мероприятии поверх игры: карточка с картинкой и кольцом-таймером (выбор владельца 31.12.2026).
  // Кольцо — как минутная шкала: полное = 30 минут, 15 минут — половина.
  import { eventArt } from '../eventArt';
  let { id, name, mins, start, secs = 8 }: { id: string; name: string; mins: number; start: number; secs?: number } = $props();
  const S = 100, W = 8, R = (S - W) / 2 - 1, L = 2 * Math.PI * R;
  const part = $derived(Math.min(1, mins / 30));
  const time = $derived(new Date(start).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }));
</script>

<div class="n" role="status" style="--out: {secs - 0.35}s">
  <img src={eventArt(id)} alt="" />
  <div class="t"><b>{name}</b><small>Начало в {time}</small></div>
  <div class="ring">
    <svg width={S} height={S} viewBox="0 0 {S} {S}" aria-hidden="true">
      <circle cx={S / 2} cy={S / 2} r={R} stroke-width={W} />
      <circle class="p" cx={S / 2} cy={S / 2} r={R} stroke-width={W} stroke-dasharray="{part * L} {L}" transform="rotate(-90 {S / 2} {S / 2})" />
    </svg>
    <div class="num"><b>{mins}</b><span>мин</span></div>
  </div>
</div>

<style>
  .n { position: relative; display: flex; align-items: center; justify-content: space-between; width: 520px; height: 124px; overflow: hidden; border-radius: 22px; isolation: isolate; background: #0e0f13; color: #fff; font-family: var(--font, 'Manrope Variable', 'Segoe UI', sans-serif); line-height: 1.2; white-space: nowrap; box-shadow: 0 8px 22px rgb(0 0 0 / 0.5); animation: in 0.28s cubic-bezier(0.22, 0.7, 0.2, 1), out 0.3s ease-in var(--out) forwards; }
  img { position: absolute; inset: 0; z-index: -2; width: 100%; height: 100%; object-fit: cover; object-position: center 45%; }
  .n::before { content: ''; position: absolute; inset: 0; z-index: -1; background: linear-gradient(90deg, rgb(8 8 10 / 0.92), rgb(8 8 10 / 0.45) 46%, rgb(8 8 10 / 0.1) 60%, rgb(8 8 10 / 0.88) 84%); }
  .t { min-width: 0; flex: 1; padding: 0 14px 0 24px; }
  .t b { display: block; font-size: 26px; font-weight: 800; letter-spacing: -0.02em; overflow: hidden; text-overflow: ellipsis; }
  small { display: block; margin-top: 5px; font-size: 14px; font-weight: 600; color: #dedede; }
  .ring { position: relative; flex-shrink: 0; width: 100px; height: 100px; margin-right: 14px; border-radius: 50%; background: rgb(10 10 12 / 0.72); }
  svg { position: absolute; inset: 0; }
  circle { fill: none; stroke: rgb(255 255 255 / 0.17); }
  circle.p { stroke: #ffc300; stroke-linecap: round; filter: drop-shadow(0 0 7px rgb(255 195 0 / 0.45)); }
  .num { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .num b { font-size: 40px; font-weight: 800; line-height: 0.88; letter-spacing: -0.04em; }
  .num span { margin-top: 5px; font-size: 12.5px; font-weight: 700; color: #ffc300; }
  @keyframes in { from { opacity: 0; transform: translateY(-14px); } }
  @keyframes out { to { opacity: 0; transform: translateY(-10px); } }
  @media (prefers-reduced-motion: reduce) { .n { animation: none; } }
</style>
