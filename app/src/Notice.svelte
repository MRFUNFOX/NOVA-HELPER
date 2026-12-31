<script lang="ts">
  import EventNotice from './lib/components/EventNotice.svelte';
  // Уведомление одной строкой сверху по центру (утверждено 10.12.2026, без обводки): значок, текст, жёлтый номер,
  // тонкая полоска времени снизу. Окно не берёт фокус и пропускает мышь; прячет его программа.
  type Ev = { id: string; name: string; mins: number; start: number; art?: string; ink?: number; };
  type N = { event?: Ev; text?: string; badge?: string | null; icon?: string; secs?: number };
  const q = new URLSearchParams(location.search);
  let n = $state<N | null>(q.get('text') ? { text: q.get('text')!, badge: q.get('badge'), icon: q.get('icon') ?? 'download', secs: 8 } : null);
  let run = $state(0);
  if (import.meta.env.DEV && q.has('event')) n = { event: { id: q.get('event')!, name: q.get('name') ?? '', mins: Number(q.get('mins') ?? 15), start: Date.now() + 900_000, art: q.get('art') ?? undefined, ink: Number(q.get('ink') ?? 0) }, secs: 8 };

  $effect(() => {
    if (!('__TAURI_INTERNALS__' in window)) return;
    let off: (() => void) | undefined;
    void import('@tauri-apps/api/core').then(({ invoke }) => invoke<N | null>('notice_ready')).then((p) => { if (p) { n = p; run++; } }).catch(() => {});
    void import('@tauri-apps/api/event')
      .then(({ listen }) => listen<N>('notice', (e) => { n = e.payload; run++; }))
      .then((u) => (off = u));
    return () => off?.();
  });
</script>

{#if n?.event}
  {#key run}<EventNotice {...n.event} secs={n.secs} onstart={() => { if ('__TAURI_INTERNALS__' in window) void import('@tauri-apps/api/core').then(({ invoke }) => invoke('events_shown')).catch(() => {}); }} at={import.meta.env.DEV && q.has('at') ? Number(q.get('at')) : undefined} />{/key}
{:else if n}
  {#key run}
    <div class="n" role="status">
      <span class="ic" class:red={n.icon === 'rec' || n.icon === 'warn'} aria-hidden="true">
        {#if n.icon === 'tray'}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6" /></svg>
        {:else if n.icon === 'rec'}
          <svg width="16" height="16" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="#ff5a5f" /></svg>
        {:else if n.icon === 'warn'}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 7v6" /><path d="M12 17h.01" /></svg>
        {:else if n.icon === 'info'}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 11v6" /><path d="M12 7h.01" /></svg>
        {:else if n.icon === 'check'}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        {:else}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11" /><path d="M7 10l5 5 5-5" /><path d="M5 20h14" /></svg>
        {/if}
      </span>
      <b>{n.text}</b>
      {#if n.badge}<span class="badge">{n.badge}</span>{/if}
      <i class="tm" style="animation-duration: {n.secs ?? 8}s"></i>
    </div>
  {/key}
{/if}

<style>
  :global(html), :global(body) { background: transparent !important; overflow: hidden; margin: 0; }
  :global(body) { display: flex; justify-content: center; padding-top: 6px; }
  .n { position: relative; display: inline-flex; align-items: center; gap: 10px; padding: 9px 12px 9px 10px; border-radius: 999px; background: rgba(14, 15, 19, 0.92); box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35); color: #fff; font-size: 13.5px; white-space: nowrap; overflow: hidden; max-width: calc(100vw - 24px); }
  .ic { width: 26px; height: 26px; flex: none; border-radius: 50%; display: grid; place-items: center; background: rgba(255, 195, 0, 0.16); color: #ffc300; }
  .ic.red { background: rgba(255, 90, 95, 0.16); color: #ff6b6f; }
  b { font-weight: 700; overflow: hidden; text-overflow: ellipsis; }
  .badge { flex: none; padding: 2px 9px; border-radius: 999px; background: #ffc300; color: #141414; font-weight: 800; font-size: 12px; }
  .tm { position: absolute; left: 0; bottom: 0; height: 2px; width: 100%; background: #ffc300; transform-origin: left; animation: shrink linear forwards; }
  @keyframes shrink { from { transform: scaleX(1); } to { transform: scaleX(0); } }
  @media (prefers-reduced-motion: reduce) { .tm { animation: none; } }
</style>
