/** Запас для мгновенного открытия разделов: шрифты, картинки мероприятий, вики — в простое после запуска (просьба владельца 01.01.2027) */
import { whenIdle } from './idle';
import { eventArt } from './eventArt';
import { events } from './events.svelte';
import { wiki } from './wiki.svelte';

export function warmUp() {
  setTimeout(() => {
    whenIdle(
      () => { for (const f of ['Geologica', 'Montserrat W']) void document.fonts.load(`500 14px '${f}'`, 'Аа Aa').catch(() => {}); },
      () => void wiki.warm(),
      ...events.list.map((e) => () => { new Image().src = eventArt(e.id); }),
    );
  }, 2500);
}
