<script lang="ts">
  /**
   * Окно плашки напоминания (remind.html). Что показывать — общее хранилище `nova.ringing`
   * (его пишет главное окно, когда напоминание сработало). Закрыли все — окно прячется.
   * В игре кнопки появляются, только когда открыто меню (мышь у игрока); на рабочем столе — сразу.
   */
  import { onMount } from 'svelte';
  import ReminderToast from './lib/components/game/ReminderToast.svelte';
  import { notebook } from './lib/notes.svelte';
  import { backend } from './lib/backend';

  notebook.start();
  let mode = $state({ inGame: false, menu: false });
  let hotkey = $state('Alt+Q');
  const interactive = $derived(!mode.inGame || mode.menu);

  // Звонок на каждое новое напоминание (два коротких тона, без файлов — как у целей скупщиков)
  let heard = new Set<string>();
  function chime() {
    try {
      const ctx = new AudioContext();
      void ctx.resume();
      const t = ctx.currentTime + 0.02;
      for (const [f, d] of [[988, 0], [1318.5, 0.14], [988, 0.42], [1318.5, 0.56]] as const) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + d);
        g.gain.exponentialRampToValueAtTime(0.28, t + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.5);
        o.connect(g).connect(ctx.destination);
        o.start(t + d);
        o.stop(t + d + 0.55);
      }
      setTimeout(() => void ctx.close(), 1500);
    } catch { /* звук не поддерживается */ }
  }
  $effect(() => {
    const fresh = notebook.ringing.filter((r) => !heard.has(`${r.id}@${r.next}`));
    for (const r of notebook.ringing) heard.add(`${r.id}@${r.next}`);
    if (fresh.some((r) => !r.missedAt)) chime();
    if (!notebook.ringing.length) void backend.remindHide().catch(() => {});
  });

  onMount(() => {
    backend.remindMode().then((m) => (mode = m)).catch(() => {});
    backend.getSettings().then((s) => (hotkey = s.hotkey || 'Alt+Q')).catch(() => {});
    void backend.on('remind-mode', (m) => (mode = m as typeof mode));
  });
</script>

<ReminderToast items={notebook.ringing} {interactive} corner={!mode.inGame} {hotkey}
  onsnooze={(id) => notebook.snooze(id)} ondismiss={(id) => notebook.dismiss(id)} />

<style>
  :global(html), :global(body) { background: transparent !important; overflow: hidden; margin: 0; }
</style>
