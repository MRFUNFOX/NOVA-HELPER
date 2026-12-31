// Обложки мероприятий (картинки статей wiki.nova-rp.com, уменьшенные)
const ART = import.meta.glob<string>('../assets/events/*.webp', { eager: true, query: '?url', import: 'default' });
export const eventArt = (id: string) => ART[`../assets/events/${id}.webp`] ?? ART['../assets/events/control.webp'] ?? ''; // мероприятие появилось после выпуска программы
