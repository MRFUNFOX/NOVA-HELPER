// Плавная прокрутка: пока колесо крутится, содержимое прокручиваемого блока не реагирует на мышь.
// Иначе под курсором один за другим «загораются» карточки и кнопки (наведение, тени, переходы),
// и браузер перерисовывает их на каждом кадре — прокрутка дёргается. Через 150 мс после остановки всё как было.
const T = new WeakMap<Element, number>();

export function scrollCalm() {
  addEventListener(
    'scroll',
    (e) => {
      const el = e.target instanceof Element ? e.target : document.scrollingElement;
      if (!el) return;
      const t = T.get(el);
      if (t) clearTimeout(t);
      else el.classList.add('is-scrolling');
      T.set(el, window.setTimeout(() => { el.classList.remove('is-scrolling'); T.delete(el); }, 150));
    },
    { capture: true, passive: true },
  );
}
