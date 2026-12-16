<script lang="ts">
  import { backend } from '../backend';
  import { app } from '../state.svelte';
  import { ComboCapture, keys, pretty, type Recorded } from '../hotkey';
  import { track } from '../stats';

  /** main — клавиша вызова программы, editor — клавиша редактора закреплённых окон, ask — «держи и говори» в игре */
  let { kind = 'main' }: { kind?: 'main' | 'editor' | 'ask' } = $props();
  const value = $derived(kind === 'editor' ? (app.settings?.editorHotkey ?? 'Alt+Shift+Z') : kind === 'ask' ? (app.settings?.askHotkey ?? 'Alt+E') : (app.settings?.hotkey ?? ''));
  let recording = $state(false);
  let error = $state('');
  let note = $state('');
  let saved = $state(false);
  let box: HTMLButtonElement | undefined = $state();
  let detach: (() => void) | null = null;

  async function start() {
    error = '';
    note = '';
    saved = false;
    recording = true;
    // Пока записываем, клавиши хелпера не срабатывают и не перехватываются (иначе окно не увидит нажатие)
    await backend.pauseHotkeys(true).catch(() => {});
    box?.focus();
    const cap = new ComboCapture((r) => void finish(r));
    const kd = (e: KeyboardEvent) => cap.key(e, true);
    const ku = (e: KeyboardEvent) => cap.key(e, false);
    const md = (e: MouseEvent) => cap.mouse(e, true);
    const mu = (e: MouseEvent) => cap.mouse(e, false);
    // Боковые кнопки мыши в окне — «назад/вперёд»: гасим
    const aux = (e: MouseEvent) => e.button !== 0 && e.button !== 2 && e.preventDefault();
    const list: [string, (e: never) => void][] = [['keydown', kd], ['keyup', ku], ['mousedown', md], ['mouseup', mu], ['auxclick', aux]];
    for (const [t, f] of list) window.addEventListener(t, f as EventListener, true);
    detach = () => list.forEach(([t, f]) => window.removeEventListener(t, f as EventListener, true));
  }

  async function stop() {
    detach?.();
    detach = null;
    recording = false;
    await backend.pauseHotkeys(false).catch(() => {});
  }

  async function finish(r: Recorded) {
    await stop();
    if (!r.ok) {
      if (!r.cancel) error = r.reason;
      return;
    }
    try {
      app.settings = kind === 'editor' ? await backend.setEditorHotkey(r.hotkey) : kind === 'ask' ? await backend.setAskHotkey(r.hotkey) : await backend.setHotkey(r.hotkey);
      track(kind === 'editor' ? 'editor_key' : kind === 'ask' ? 'ask_key' : 'main_key', { key: r.hotkey });
      if (kind === 'editor') app.editorKey = r.hotkey;
      saved = true;
      note = r.note ?? '';
    } catch (err) {
      error = String(err).replace(/^Error: /, '');
    }
  }

  $effect(() => () => detach?.());
</script>

<div class="field">
  <button
    bind:this={box}
    class="keys"
    class:recording
    onclick={() => (recording ? stop() : start())}
    onblur={() => recording && stop()}
    aria-label={recording ? 'Нажмите новое сочетание клавиш' : `${kind === 'editor' ? 'Клавиша редактора' : kind === 'ask' ? 'Клавиша вопроса голосом' : 'Клавиша вызова'}: ${pretty(value)}. Нажмите, чтобы изменить`}
  >
    {#if recording}
      <span class="wait">Нажмите сочетание…</span>
    {:else}
      {#each keys(value) as k, i (i)}{#if i}<span class="plus">+</span>{/if}<kbd>{k}</kbd>{/each}
    {/if}
  </button>
  <button class="btn" onclick={() => (recording ? stop() : start())}>{recording ? 'Отмена' : 'Изменить'}</button>
</div>
{#if error}<p class="msg error" role="alert">{error}</p>
{:else if saved}<p class="msg ok">Готово. {kind === 'ask' ? `Теперь вопрос голосом — держи ${pretty(value)}.` : `Теперь ${kind === 'editor' ? 'редактор окон' : 'окно'} открывается на ${pretty(value)}.`}{note ? ` ${note}` : ''}</p>
{:else if recording}<p class="msg muted">Зажмите любую клавишу, сочетание из нескольких клавиш или боковую кнопку мыши и отпустите. Esc — отмена.</p>{/if}

<style>
  .field { display: flex; gap: 8px; align-items: center; }
  .keys {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    padding: 0 12px;
    border-radius: var(--radius);
    border: 1px solid var(--border-strong);
    background: var(--bg);
    text-align: left;
  }
  .keys kbd { font-size: var(--fs-sm); padding: 2px 10px; }
  .keys.recording { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-tint); }
  .wait { color: var(--accent-soft); font-size: var(--fs-sm); font-weight: 600; }
  .plus { color: var(--text-muted); font-size: var(--fs-xs); }
  .msg { margin: 6px 0 0; font-size: var(--fs-xs); }
  .msg.error { color: var(--danger); }
  .msg.ok { color: var(--success); }
</style>
