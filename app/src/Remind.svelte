<script lang="ts">
  /**
   * Окно плашки напоминания (remind.html). Что показывать — общее хранилище `nova.ringing`
   * (его пишет главное окно, когда напоминание сработало). Закрыли все — окно прячется.
   * Звук играет главное окно через Windows (sound.svelte.ts) — у этого окна звук без клика не включается.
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

  // Прячем окно, только когда игрок закрыл все плашки (а не сразу при загрузке, пока список ещё не пришёл)
  let had = false;
  $effect(() => {
    if (notebook.ringing.length) had = true;
    else if (had) void backend.remindHide().catch(() => {});
  });
  type R = typeof notebook.ringing;

  onMount(() => {
    backend.remindMode().then((m) => {
      mode = { inGame: m.inGame, menu: m.menu };
      if (m.items?.length && !notebook.ringing.length) notebook.ringing = m.items as R;
    }).catch(() => {});
    void backend.on('remind-items', (items) => { if (Array.isArray(items)) notebook.ringing = items as R; });
    backend.getSettings().then((s) => (hotkey = s.hotkey || 'Alt+Q')).catch(() => {});
    void backend.on('remind-mode', (m) => (mode = m as typeof mode));
  });
</script>

<ReminderToast items={notebook.ringing} {interactive} corner={!mode.inGame} {hotkey}
  onsnooze={(id) => notebook.snooze(id)} ondismiss={(id) => notebook.dismiss(id)} />

<style>
  :global(html), :global(body) { background: transparent !important; overflow: hidden; margin: 0; }
</style>
