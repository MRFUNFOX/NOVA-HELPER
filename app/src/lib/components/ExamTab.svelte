<script lang="ts">
  import Icon from './Icon.svelte';
  import { ai } from '../ai.svelte';
  import { EXAM, EXAM_SHORT, examScore } from '../exam';

  const x = $derived(ai.exam);
  const score = $derived(examScore(x.results));
  const counts = $derived({
    yes: x.results.filter((r) => r.match === 'yes').length,
    partly: x.results.filter((r) => r.match === 'partly').length,
    no: x.results.filter((r) => r.match === 'no').length,
    error: x.results.filter((r) => r.match === 'error').length,
    stale: x.results.filter((r) => r.match === 'stale').length,
  });
  const item = (id: string) => EXAM.find((e) => e.id === id);
  const LABEL = { yes: 'Верно', partly: 'Частично', no: 'Неверно', error: 'Ошибка', stale: 'Эталон устарел' } as const;
  const when = (t: number) => new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const time = (t: number) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  // «Ждёт» — лимит, сеть или игра; иначе идёт / на паузе / сдан
  const st = $derived.by(() => {
    if (x.running && x.wait?.why === 'limit') return { tone: 'wait', title: `Ждёт сброса лимита ${x.provider || 'ключа'}`, sub: `Следующая попытка примерно в ${time(x.wait.until)}. Компьютер можно не трогать.` };
    if (x.running && x.wait?.why === 'error') return { tone: 'wait', title: 'Нет связи с нейросетью', sub: `Попробует снова в ${time(x.wait.until)}.` };
    if (x.running && x.wait?.why === 'game') return { tone: 'wait', title: 'Пауза: открыта игра', sub: 'Продолжит, когда вы закроете GTA, — чтобы не мешать игре.' };
    if (x.running) return { tone: 'run', title: 'Идёт экзамен', sub: 'Можно свернуть программу и заниматься своими делами. Свои вопросы помощнику задавать можно.' };
    if (x.unfinished) return { tone: 'pause', title: 'Экзамен на паузе', sub: `Пройдено ${x.results.length} из ${x.total}. Нажмите «Продолжить» — начнёт с того же места.` };
    if (x.results.length) return { tone: 'done', title: 'Экзамен сдан', sub: `${x.results.length} вопросов · ${when(x.at)}` };
    return null;
  });
  const KINDS = [
    { short: true, title: 'Короткий', n: EXAM_SHORT.length, sub: 'Все разделы, включая законы. На бесплатном Groq — за один день.' },
    { short: false, title: 'Полный', n: EXAM.length, sub: 'Большая проверка. На бесплатном Groq — 3–4 дня.' },
  ];
  let short = $state(true);
  let saved = $state('');
  let saveErr = $state('');
  async function save() {
    saved = ''; saveErr = '';
    try { saved = await ai.saveExamReport(); } catch (e) { saveErr = String(e); }
  }
</script>

<section class="exam">
  <div class="intro">
    <p><b>Экзамен помощника.</b> Хелпер сам задаёт вопросы языком игроков, на которые мы заранее знаем правильный ответ, а вторая нейросеть сравнивает ответ с эталоном.</p>
    <p class="small">Идёт сам, пока программа открыта (даже свёрнутая в трей): кончился лимит ключа {ai.status?.provider ?? 'Groq'} — ждёт и продолжает. Лимит общий с вашими вопросами. В истории и статистике экзамен не появится.</p>
    {#if !x.running}
      <div class="kinds" role="radiogroup" aria-label="Какой экзамен">
        {#each KINDS as k (k.title)}
          <button class="kind" class:on={short === k.short} role="radio" aria-checked={short === k.short} onclick={() => (short = k.short)}>
            <span class="top"><b>{k.title}</b>{#if k.short}<span class="nw">NEW</span>{/if}<span class="n">{k.n} вопросов</span></span>
            <span class="small">{k.sub}</span>
          </button>
        {/each}
      </div>
    {/if}
    <div class="btns">
      {#if x.running}
        <button class="btn primary" onclick={() => ai.stopExam()}><Icon name="close" size={14} />Пауза</button>
      {:else}
        {#if x.unfinished}
          <button class="btn primary" disabled={!ai.ready} onclick={() => ai.runExam()}><Icon name="spark" size={14} />Продолжить {x.short ? 'короткий' : 'полный'}</button>
          <button class="btn" disabled={!ai.ready} onclick={() => ai.runExam(true, short)}>Начать заново</button>
        {:else}
          <button class="btn primary" disabled={!ai.ready} onclick={() => ai.runExam(true, short)}><Icon name="spark" size={14} />{x.results.length ? 'Сдать заново' : 'Начать экзамен'}</button>
        {/if}
        {#if !ai.ready}<span class="small">Сначала подключите нейросеть в панели помощника.</span>{/if}
      {/if}
      {#if x.results.length}<button class="btn" onclick={save}>Сохранить отчёт для Claude</button>{/if}
    </div>
    {#if saved}<p class="small ok">Отчёт сохранён: <span class="selectable">{saved}</span> — пришлите этот файл Claude.</p>{/if}
    {#if saveErr}<p class="small err">Не получилось сохранить отчёт: {saveErr}</p>{/if}
    <label class="opt"><input type="checkbox" checked={ai.examOpts.resume} onchange={(e) => ai.setExamOpt('resume', e.currentTarget.checked)} />Продолжать сам после перезапуска программы или компьютера</label>
    <label class="opt"><input type="checkbox" checked={ai.examOpts.gamePause} onchange={(e) => ai.setExamOpt('gamePause', e.currentTarget.checked)} />Не мешать игре — пауза, пока открыта GTA</label>
  </div>

  {#if st}
    <div class="state {st.tone}" role="status"><i></i><div><b>{st.title}</b><span>{st.sub}</span></div></div>
  {/if}

  {#if x.running || x.results.length}
    <div class="summary">
      <div class="score" class:good={score >= 80} class:bad={score < 60}>
        <b>{score}%</b>
        <span>Пройдено {x.results.length} из {x.total}{x.provider ? ` · ${x.provider}` : ''}</span>
      </div>
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax={x.total} aria-valuenow={x.done}>
        {#each x.results as r (r.id)}<i class={r.match}></i>{/each}
        {#if x.running}<i class="now"></i>{/if}
      </div>
      <p class="legend"><span class="yes">Верно {counts.yes}</span><span class="partly">Частично {counts.partly}</span><span class="no">Неверно {counts.no}</span>{#if counts.error}<span class="error">Ошибка {counts.error}</span>{/if}{#if counts.stale}<span class="stale" title="Правило изменилось — эти вопросы не входят в итог">Эталон устарел {counts.stale}</span>{/if}</p>
    </div>

    <ol class="list">
      {#if x.running && !x.wait}
        {@const it = item(x.current ?? '')}
        <li class="pending"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="q">{it?.q ?? 'Готовлю вопрос…'}</span></li>
      {/if}
      {#each [...x.results].reverse() as r (r.id)}
        {@const it = item(r.id)}
        <li>
          <details>
            <summary>
              <span class="badge {r.match}">{LABEL[r.match]}</span>
              <span class="q">{it?.q ?? r.id}</span>
              {#if r.match !== 'error' && r.match !== 'stale'}<span class="ref" class:miss={!r.citedOk} title={r.citedOk ? 'Сослался на нужный пункт' : `Не сослался на ${it?.refs.join(' или ')}`}>{r.citedOk ? 'пункт верный' : 'не тот пункт'}</span>{/if}
            </summary>
            <dl>
              <dt>Ответ помощника{r.fixed ? ' (поправлен перепроверкой)' : ''}</dt><dd class="selectable">{r.answer || '—'}</dd>
              {#if r.cited.length}<dt>Сослался на</dt><dd>{r.cited.join('; ')}</dd>{/if}
              {#if it}<dt>Эталон</dt><dd class="exp">{it.verdict}<br /><span class="small">{it.points.join(' · ')}</span></dd>{/if}
              <dt>Оценка</dt><dd>{r.why || '—'}</dd>
              <dd class="small">{[r.model, r.seconds !== undefined ? `${r.seconds} с` : ''].filter(Boolean).join(' · ')}</dd>
            </dl>
          </details>
        </li>
      {/each}
    </ol>
  {/if}
</section>

<style>
  .kinds { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; margin: 12px 0 4px; max-width: 760px; }
  .kind { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; text-align: left; font: inherit; color: var(--text); background: var(--bg); border: 1px solid var(--border-strong); border-radius: 12px; cursor: pointer; }
  .kind:hover { border-color: var(--text-muted); }
  .kind.on { border-color: var(--accent-line); box-shadow: inset 0 0 0 1px var(--accent-line); }
  .kind:focus-visible { outline: 2px solid var(--accent-line); outline-offset: 2px; }
  .kind .top { display: flex; align-items: center; gap: 8px; font-size: 14px; }
  .kind .n { margin-left: auto; font-size: 12.5px; font-weight: 700; color: var(--text-dim); }
  .kind .nw { padding: 1px 7px; border-radius: 99px; background: #ffc300; color: #111; font-size: 10.5px; font-weight: 800; }
  .opt { display: flex; align-items: center; gap: 8px; margin-top: 8px; font-size: 12.5px; color: var(--text-dim); cursor: pointer; }
  .ok { color: var(--success); margin-top: 8px; }
  .err { color: var(--danger); margin-top: 8px; }
  .state { display: flex; gap: 12px; align-items: center; margin-top: 12px; padding: 12px 14px; border-radius: 12px; background: var(--surface); border: 1px solid var(--border); }
  .state i { flex-shrink: 0; width: 10px; height: 10px; border-radius: 50%; background: var(--text-muted); }
  .state.run i { background: var(--success); }
  .state.wait i { background: var(--orange); }
  .state.done i { background: var(--accent-line); }
  .state b { display: block; font-size: 14px; color: var(--text); }
  .state span { font-size: 12.5px; color: var(--text-muted); line-height: 1.45; }
  .intro { padding: 14px 16px; border-radius: 12px; background: var(--surface); border: 1px solid var(--border); }
  .intro p { margin: 0 0 6px; font-size: 13px; line-height: 1.5; color: var(--text-dim); }
  .intro b { color: var(--text); }
  .small { font-size: 12px; color: var(--text-muted); line-height: 1.45; }
  .btns { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-top: 10px; }

  .summary { margin: 14px 0 10px; }
  .score { display: flex; align-items: baseline; gap: 10px; }
  .score b { font-size: 28px; font-weight: 800; font-variant-numeric: tabular-nums; }
  .score.good b { color: var(--success); }
  .score.bad b { color: var(--danger); }
  .score span { font-size: 12.5px; color: var(--text-muted); }
  .bar { display: flex; gap: 3px; height: 8px; margin: 8px 0 6px; }
  .bar i { flex: 1; border-radius: 3px; background: var(--surface-3); max-width: 40px; }
  .bar i.yes { background: var(--success); }
  .bar i.partly { background: var(--orange); }
  .bar i.no { background: var(--danger); }
  .bar i.error, .bar i.stale { background: var(--text-muted); }
  .bar i.stale { opacity: 0.45; }
  .bar i.now { background: var(--accent-line); animation: pulse 1.2s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: 0.4; } }
  @media (prefers-reduced-motion: reduce) { .bar i.now { animation: none; } }
  .legend { display: flex; gap: 14px; margin: 0; font-size: 12px; font-weight: 700; }
  .legend .yes { color: var(--success); }
  .legend .partly { color: var(--orange); }
  .legend .no { color: var(--danger); }
  .legend .error, .legend .stale { color: var(--text-muted); }

  .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .list li { border-radius: 10px; background: var(--surface); border: 1px solid var(--border); }
  summary { display: flex; align-items: center; gap: 10px; padding: 10px 12px; cursor: pointer; list-style: none; }
  summary::-webkit-details-marker { display: none; }
  summary:focus-visible { outline: 2px solid var(--accent-line); outline-offset: -2px; border-radius: 10px; }
  .q { flex: 1; min-width: 0; font-size: 13px; color: var(--text); line-height: 1.4; }
  .badge { flex-shrink: 0; min-width: 70px; text-align: center; padding: 2px 8px; border-radius: 5px; font-size: 11.5px; font-weight: 800; }
  .badge.yes { background: var(--success-tint); color: var(--success); }
  .badge.partly { background: var(--orange-tint); color: var(--orange); }
  .badge.no { background: var(--danger-tint); color: var(--danger); }
  .badge.error, .badge.stale { background: var(--surface-3); color: var(--text-muted); }
  .ref { flex-shrink: 0; font-size: 11.5px; color: var(--text-muted); }
  .ref.miss { color: var(--danger); font-weight: 700; }
  dl { margin: 0; padding: 0 12px 12px 92px; }
  dt { font-size: 11.5px; font-weight: 800; color: var(--text-muted); margin: 8px 0 2px; }
  dd { margin: 0; font-size: 13px; line-height: 1.5; color: var(--text-dim); white-space: pre-wrap; overflow-wrap: anywhere; }
  dd.exp { padding: 8px 10px; border-radius: var(--radius-sm); background: var(--bg); border: 1px solid var(--border-strong); color: var(--text); }
  dd.small { margin-top: 8px; }
  .pending { display: flex; align-items: center; gap: 10px; padding: 10px 12px; }
  .pending .q { color: var(--text-muted); }
  .dots { display: inline-flex; gap: 3px; width: 70px; justify-content: center; }
  .dots i { width: 5px; height: 5px; border-radius: 50%; background: var(--text-muted); animation: pulse 1s ease-in-out infinite; }
  .dots i:nth-child(2) { animation-delay: 0.15s; }
  .dots i:nth-child(3) { animation-delay: 0.3s; }
  @media (max-width: 640px) { dl { padding-left: 12px; } }
</style>
