<script lang="ts">
  // Напоминание о мероприятии поверх игры. Три варианта на выбор владельца: a — строка, b — карточка, c — широкая с картинкой.
  let { v = 'b', art, name, mins, time, extra = '' }: { v?: 'a' | 'b' | 'c'; art: string; name: string; mins: number; time: string; extra?: string } = $props();
</script>

{#if v === 'a'}
  <div class="n a"><i class="pic"><img src={art} alt="" /></i><b>{name}</b><span class="badge">через {mins} мин</span><i class="tm"></i></div>
{:else if v === 'b'}
  <div class="n b"><img src={art} alt="" /><div><b>{name}</b><span>Начало в {time}{extra ? ` · ${extra}` : ''}</span></div><p><b>{mins}</b><span>мин</span></p><i class="tm"></i></div>
{:else}
  <div class="n c"><img src={art} alt="" /><div><span>Через {mins} минут</span><b>{name}</b><small>Начало в {time}{extra ? ` · ${extra}` : ''}</small></div><i class="tm"></i></div>
{/if}

<style>
  .n { position: relative; display: flex; align-items: center; overflow: hidden; color: #fff; font-family: var(--font, 'Manrope Variable', 'Segoe UI', sans-serif); line-height: 1.25; background: rgb(14 15 19 / 0.94); box-shadow: 0 8px 28px rgb(0 0 0 / 0.45); white-space: nowrap; }
  .tm { position: absolute; left: 0; bottom: 0; height: 3px; width: 62%; background: #ffc300; }
  p { margin: 0; }
  .a { gap: 11px; height: 46px; padding: 0 9px 0 7px; border-radius: 999px; font-size: 14px; }
  .a .pic { width: 34px; height: 34px; border-radius: 50%; overflow: hidden; } .a .pic img { width: 100%; height: 100%; object-fit: cover; }
  .a .badge { padding: 5px 11px; border-radius: 999px; background: #ffc300; color: #141414; font-weight: 800; font-size: 12.5px; }
  .a .tm { height: 2px; }
  .b { gap: 16px; height: 78px; width: 430px; padding-right: 20px; border-radius: 18px; }
  .b > img { width: 122px; height: 100%; object-fit: cover; -webkit-mask-image: linear-gradient(90deg, #000 60%, transparent); mask-image: linear-gradient(90deg, #000 60%, transparent); }
  .b > div { flex: 1; min-width: 0; } .b > div b { display: block; font-size: 16.5px; font-weight: 800; overflow: hidden; text-overflow: ellipsis; } .b > div span { font-size: 13px; color: #b8b8b8; font-weight: 600; }
  .b > p { text-align: center; color: #ffc300; } .b > p b { display: block; font-size: 32px; font-weight: 800; line-height: 0.95; letter-spacing: -0.03em; } .b > p span { font-size: 12px; font-weight: 700; }
  .c { width: 520px; height: 132px; border-radius: 20px; align-items: flex-end; isolation: isolate; }
  .c > img { position: absolute; inset: 0; z-index: -1; width: 100%; height: 100%; object-fit: cover; object-position: center 45%; }
  .c::before { content: ''; position: absolute; inset: 0; z-index: -1; background: linear-gradient(90deg, rgb(8 8 10 / 0.92), rgb(8 8 10 / 0.6) 50%, rgb(8 8 10 / 0.05)); }
  .c > div { padding: 0 22px 18px; } .c span { padding: 4px 9px; border-radius: 7px; background: #ffc300; color: #141414; font-size: 12.5px; font-weight: 800; } .c b { display: block; margin-top: 8px; font-size: 25px; font-weight: 800; letter-spacing: -0.02em; } .c small { font-size: 13px; color: #d6d6d6; font-weight: 600; }
</style>
