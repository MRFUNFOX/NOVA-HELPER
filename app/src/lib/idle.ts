/** Работа про запас — мелкими порциями, пока программа простаивает: нажатия игрока она не задерживает */
type Deadline = { timeRemaining: () => number };
const idle = (cb: (d?: Deadline) => void) =>
  typeof requestIdleCallback === 'function' ? requestIdleCallback(cb, { timeout: 1500 }) : setTimeout(cb, 60);

const jobs: (() => void)[] = [];
let busy = false;

function run(d?: Deadline) {
  const t = performance.now();
  // Простоя мало (или окно скрыто и его не бывает) — не дольше 12 мс за раз
  const more = () => jobs.length && (d ? d.timeRemaining() > 6 : false || performance.now() - t < 12);
  do { try { jobs.shift()?.(); } catch { /* запас не собрался — соберётся при открытии */ } } while (more());
  if (jobs.length) idle(run);
  else busy = false;
}

export function whenIdle(...list: (() => void)[]) {
  jobs.push(...list);
  if (!busy && jobs.length) { busy = true; idle(run); }
}
