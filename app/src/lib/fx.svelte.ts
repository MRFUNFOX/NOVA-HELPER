// Премиум-эффекты оформления (Настройки → Оформление). Сами эффекты — в fx.css (окно) и gfx.css (игра),
// здесь только то, что нельзя сделать стилями: включение по настройке, свет за курсором, подсветка
// выбранного пункта меню и «набегающие» числа. Ничего не крутится в покое — только по событиям.
import { app } from './state.svelte';

const on = () => document.documentElement.classList.contains('fx');

export function initFx(kind: 'desk' | 'game') {
  const root = document.documentElement;
  // Пока настройки не прочитаны — без эффектов, чтобы у выключивших ничего не мигнуло при запуске
  $effect.root(() => {
    $effect(() => {
      root.classList.toggle('fx', !!app.settings && app.settings.effects !== false);
    });
  });
  if (kind === 'desk') {
    cursorLight();
    menuGlide();
  }
}

/** Свет за курсором на карточках, пунктах и меню. Не чаще одного раза за кадр. */
function cursorLight() {
  const HOST = '.stat, .card.doc, .pt, .hit, .tile, .sidebar .item';
  let last: PointerEvent | null = null;
  addEventListener('pointermove', (e) => {
    if (!on()) return;
    const waiting = last !== null;
    last = e;
    if (waiting) return;
    requestAnimationFrame(() => {
      const ev = last!;
      last = null;
      const el = (ev.target as Element | null)?.closest?.(HOST) as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${ev.clientX - r.left}px`);
      el.style.setProperty('--my', `${ev.clientY - r.top}px`);
      if (el.matches('.stat, .card.doc') && !el.querySelector(':scope > .fx-edge')) {
        const edge = document.createElement('span');
        edge.className = 'fx-edge';
        edge.setAttribute('aria-hidden', 'true');
        el.appendChild(edge);
      }
    });
  }, { passive: true });
}

/** Подсветка выбранного пункта меню плавно перетекает к новому. Пересчёт — только когда меняется само меню
 *  и только при включённых эффектах (01.12.2026: раньше следила за всей страницей и при каждой прокрутке
 *  заставляла пересчитывать раскладку — программа отвечала с задержкой даже без эффектов). */
function menuGlide() {
  let glide: HTMLElement | null = null;
  let queued = false;
  let watched: Element | null = null;
  const sync = () => {
    queued = false;
    const scroll = document.querySelector<HTMLElement>('.sidebar .scroll');
    if (!scroll || !on()) return;
    if (!glide || !scroll.contains(glide)) {
      glide = document.createElement('i');
      glide.className = 'fx-glide';
      glide.setAttribute('aria-hidden', 'true');
      scroll.prepend(glide);
    }
    const it = scroll.querySelector<HTMLElement>('.item.active');
    if (!it) { glide.style.opacity = '0'; return; }
    Object.assign(glide.style, { top: `${it.offsetTop}px`, height: `${it.offsetHeight}px`, left: `${it.offsetLeft}px`, width: `${it.offsetWidth}px`, opacity: '1' });
  };
  const queue = () => { if (!queued && on()) { queued = true; requestAnimationFrame(sync); } };
  // Следим только за меню (<nav class="sidebar">), а не за всей страницей
  const menu = new MutationObserver((list) => {
    if (list.every((m) => m.target === glide)) return; // свои изменения не считаем
    queue();
  });
  const attach = () => {
    const side = document.querySelector('.sidebar');
    if (side === watched) return;
    menu.disconnect();
    watched = side;
    if (side) { menu.observe(side, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); queue(); }
  };
  // Меню может появиться позже (после первого запуска) или пересоздаться. Здесь только поиск по селектору,
  // без пересчёта раскладки — это дёшево даже при прокрутке
  new MutationObserver(attach).observe(document.getElementById('app') ?? document.body, { childList: true, subtree: true });
  // Включили эффекты — поставить подсветку на место
  new MutationObserver(() => { attach(); queue(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', queue);
  attach();
  queue();
}

/** Число на карточке документа набегает от нуля: use:countUp={число} */
export function countUp(node: HTMLElement, value: number) {
  const set = (v: number) => {
    node.style.setProperty('--fx-to', String(v));
    node.classList.remove('fx-c');
    void node.offsetWidth; // перезапуск анимации при смене числа
    node.classList.add('fx-c');
  };
  set(value);
  return { update: set };
}
