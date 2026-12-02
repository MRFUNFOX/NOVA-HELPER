<script lang="ts">
  import { fade, scale } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import Logo from './Logo.svelte';
  import { app } from '../state.svelte';
  import { ease, ms } from '../motion';

  const pop = { start: 0.96, duration: ms(220), easing: ease };

  const c = $derived(app.check);
  // В описании релиза первый абзац — «что нового», дальше инструкция для скачивания с сайта
  const whatsNew = $derived(app.appUpdate?.notes?.replace(/\[обязательное\]/gi, '').trim().split(/\n\s*\n/)[0]?.replace(/^Скачайте[\s\S]*/, '').trim() ?? '');
  // «Что нового» списком: строки с • или - становятся пунктами
  const whatsList = $derived(whatsNew.split('\n').map((l) => l.trim()).filter(Boolean));
  const listed = $derived(whatsList.length > 1 && whatsList.slice(1).every((l) => /^[•\-–—]/.test(l)));
  const loading = $derived(app.appUpdateProgress !== null);
  const total = $derived((c?.changedDocs ?? 0) + (c?.addedDocs ?? 0) + (c?.removedDocs ?? 0));

  function plural(n: number, one: string, few: string, many: string) {
    const m10 = n % 10, m100 = n % 100;
    return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
  }
</script>

{#if app.updateDialog && c}
  <div class="backdrop" transition:fade={{ duration: ms(160) }}>
    <div class="dialog" transition:scale={pop} role="alertdialog" aria-modal="true" aria-labelledby="upd-title">
      {#if c.status === 'appTooOld'}
        <h2 id="upd-title">Нужна новая версия программы</h2>
        <p>Правила на сервере обновились в новом формате, который эта версия не понимает. Обновите программу — правила подтянутся после перезапуска.</p>
        <div class="actions">
          <button class="btn ghost" onclick={() => (app.updateDialog = false)}>Позже</button>
        </div>
      {:else}
        <div class="icon"><Icon name="book" size={22} /></div>
        <h2 id="upd-title">Правила проекта обновились</h2>
        <p>Администрация изменила правила на форуме. Обновление касается только базы правил в программе — сама программа и ваши настройки не меняются.</p>
        {#if total || c.summary[0]}
          <p class="what">
            {#if total}Затронуто {total} {plural(total, 'документ', 'документа', 'документов')}.{/if}
            {#if c.summary[0]}<br />{c.summary[0].charAt(0).toUpperCase() + c.summary[0].slice(1)}.{/if}
          </p>
        {/if}
        <p class="warn"><Icon name="alert" size={15} /> Пока не обновите, программа показывает старую редакцию — за нарушение новой можно получить наказание.</p>
        {#if app.updateError}<p class="error" role="alert">{app.updateError}</p>{/if}
        <div class="actions">
          <button class="btn ghost" onclick={() => (app.updateDialog = false)} disabled={app.updating}>Позже</button>
          <button class="btn primary" onclick={async () => { if (await app.applyUpdate()) app.view = { kind: 'changes' }; }} disabled={app.updating}>
            {#if app.updating}<span class="spinner" aria-hidden="true"></span>Обновляю…{:else}<Icon name="download" size={16} />Обновить правила{/if}
          </button>
        </div>
      {/if}
    </div>
  </div>
{/if}

{#if app.appUpdateDialog && app.appUpdate}
  {@const u = app.appUpdate}
  <div class="backdrop" transition:fade={{ duration: ms(160) }}>
    <!-- Окно новой версии в стиле окон программы (дизайн 30.11.2026); пока качается — прогресс, окно можно свернуть -->
    <div class="dialog app" transition:scale={pop} role="alertdialog" aria-modal="true" aria-labelledby="app-title">
      <div class="ver">
        <span class="badge"><Logo size={40} /></span>
        <div>
          <span class="chip" class:blue={u.test}>{u.test ? 'Тестовая версия' : 'Обновление'}</span>
          <h2 id="app-title">{loading ? `Скачиваю ${u.version}…` : `NOVA HELPER ${u.version}`}</h2>
        </div>
      </div>
      {#if loading}
        <div class="prog-row"><span>Скачивается обновление</span><span>{Math.round((app.appUpdateProgress ?? 0) * 100)}%</span></div>
        <div class="bar" role="progressbar" aria-valuenow={Math.round((app.appUpdateProgress ?? 0) * 100)}><span style="width: {Math.max(4, (app.appUpdateProgress ?? 0) * 100)}%"></span></div>
        <p class="note">Можно продолжать пользоваться программой. Когда скачается — она перезапустится сама.</p>
        <div class="actions"><span class="sp"></span><button class="btn ghost" onclick={() => (app.appUpdateDialog = false)}>Свернуть</button></div>
      {:else}
        {#if u.test}<p class="test"><Icon name="shield" size={15} />Видна только команде (Dev и Admin). Игрокам не приходит.</p>{/if}
        {#if whatsNew}
          <div class="whats">
            <b>Что нового</b>
            {#if listed}
              {#if !/^[•\-–—]/.test(whatsList[0] ?? "")}<p>{whatsList[0]}</p>{/if}
              <ul>{#each whatsList.filter((l) => /^[•\-–—]/.test(l)) as l, i (i)}<li>{l.replace(/^[•\-–—]\s*/, '')}</li>{/each}</ul>
            {:else}
              <p>{whatsNew}</p>
            {/if}
          </div>
        {/if}
        <p class="note">Программа обновится сама и перезапустится — удалять и ставить заново не нужно. Правила и настройки сохранятся.</p>
        <div class="actions">
          <button class="btn ghost" onclick={() => (app.appUpdateDialog = false)}>Позже</button>
          <span class="sp"></span>
          <button class="btn primary" onclick={() => app.installAppUpdate()}><Icon name="download" size={16} />Обновить и перезапустить</button>
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .backdrop { position: absolute; inset: 0; z-index: 50; display: grid; place-items: center; padding: 16px; background: rgba(10, 10, 12, 0.66); backdrop-filter: blur(2px); }
  .dialog { width: 100%; max-width: 440px; padding: 24px; border-radius: var(--radius-lg); background: var(--surface); border: 1px solid var(--border-strong); box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55); }
  .icon { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 10px; background: var(--accent-tint); color: var(--accent); margin-bottom: 14px; }
  h2 { margin: 0 0 8px; font-size: var(--fs-lg); font-weight: 800; line-height: 1.3; }
  p { margin: 0 0 10px; font-size: var(--fs-sm); color: var(--text-dim); }
  .what { color: var(--text); font-weight: 600; }
  .test { margin-top: -4px; padding: 8px 12px; border-radius: 10px; background: rgba(255, 195, 0, 0.1); color: var(--accent-soft); font-size: 13px; }
  .warn { display: flex; gap: 8px; align-items: flex-start; color: var(--accent-soft); }
  .warn :global(svg) { flex-shrink: 0; margin-top: 2px; }
  .error { color: var(--danger); }
  .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }

  /* Новая версия программы — как окна программы */
  .dialog.app { max-width: 520px; padding: 26px 28px 22px; border-radius: 20px; background: radial-gradient(520px 220px at 0% -20%, rgba(255, 195, 0, 0.12), transparent 70%), var(--bg); box-shadow: 0 40px 100px rgba(0, 0, 0, 0.65); }
  .ver { display: flex; align-items: center; gap: 14px; margin-bottom: 18px; }
  /* Знак сам в рамке — без второй плашки вокруг, только мягкое свечение. Тень у квадрата — box-shadow:
     фильтр drop-shadow заставлял рисовать знак картинкой и мягчил его (02.12.2026) */
  .badge { display: grid; place-items: center; flex-shrink: 0; }
  .badge :global(.logo) { box-shadow: 0 10px 24px rgba(255, 195, 0, 0.28); }
  .chip { display: inline-flex; align-items: center; height: 24px; padding: 0 10px; border-radius: 999px; background: var(--accent-tint); color: var(--accent-soft); font-size: var(--fs-xs); font-weight: 700; }
  .chip.blue { background: var(--info-tint); color: var(--info); }
  .dialog.app h2 { margin: 6px 0 0; font-size: var(--fs-xl); letter-spacing: -0.015em; }
  .dialog.app .test { display: flex; gap: 8px; align-items: center; margin: 0 0 12px; padding: 10px 14px; border-radius: 12px; background: var(--info-tint); border: 1px solid color-mix(in srgb, var(--info) 30%, transparent); color: var(--info); font-size: var(--fs-sm); }
  .whats { padding: 14px 16px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); font-size: var(--fs-sm); color: var(--text-dim); }
  .whats b { display: block; margin-bottom: 6px; color: var(--text); font-size: var(--fs-sm); }
  .whats p { margin: 0 0 6px; color: var(--text-dim); white-space: pre-line; }
  .whats ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; }
  .note { margin: 14px 0 0; color: var(--text-muted); font-size: var(--fs-xs); line-height: 1.5; }
  .dialog.app .actions { justify-content: flex-start; margin-top: 20px; }
  .dialog.app .actions .sp { flex: 1; }
  .dialog.app .actions .btn { height: 42px; }
  .dialog.app .actions .btn.primary { box-shadow: 0 10px 28px -12px rgba(255, 195, 0, 0.8); }
  .prog-row { display: flex; justify-content: space-between; color: var(--text-dim); font-size: var(--fs-sm); }
  .bar { height: 6px; border-radius: 6px; background: var(--surface-3); overflow: hidden; margin: 12px 0 4px; }
  .bar span { display: block; height: 100%; background: var(--accent); transition: width 0.2s; }
  .spinner { width: 14px; height: 14px; border-radius: 50%; border: 2px solid rgba(0, 0, 0, 0.25); border-top-color: var(--on-accent); animation: spin 0.8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
