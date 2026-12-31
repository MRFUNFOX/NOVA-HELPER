// Свои картинки к напоминаниям. Файл выбирают в окне Windows (event_art.rs проверяет его там же),
// здесь перерисовываем: уменьшаем и сохраняем уже новую картинку — без геометки и чужих данных внутри.
import { backend } from './backend';
import { eventArt } from './eventArt';

const SIDE = 1440;
const cache = $state<Record<string, string>>({});
const wait = new Map<string, Promise<string>>();

/** Загрузить свою картинку; нет её (удалили файл) — пустая строка, и покажется обычная обложка */
export function loadOwn(id: string): Promise<string> {
  if (cache[id] !== undefined) return Promise.resolve(cache[id]);
  let p = wait.get(id);
  if (!p) {
    p = backend.eventArtLoad(id).catch(() => '').then((v) => { cache[id] = v; wait.delete(id); return v; });
    wait.set(id, p);
  }
  return p;
}
/** Адрес картинки для <img>: своя, если есть, иначе обложка */
export function picOf(r: { art: string; own?: string }): string {
  if (!r.own) return eventArt(r.art);
  if (cache[r.own] === undefined) { const id = r.own; queueMicrotask(() => void loadOwn(id)); }
  return cache[r.own] || eventArt(r.art);
}

/** Выбрать картинку на компьютере. null — передумал; ошибка — её текст показать игроку */
export async function pickOwn(): Promise<string | null> {
  const src = await backend.eventArtPick();
  if (!src) return null;
  const img = new Image();
  img.src = src;
  try { await img.decode(); } catch { throw new Error('Картинка повреждена и не открывается. Выберите другую'); }
  const k = Math.min(1, SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const x = c.getContext('2d')!;
  // Прозрачный PNG — на тёмном, как сами карточки
  x.fillStyle = '#141416'; x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
  const id = crypto.randomUUID(), data = c.toDataURL('image/jpeg', 0.84);
  await backend.eventArtSave(id, data);
  cache[id] = data;
  return id;
}
