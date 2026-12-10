import { describe, expect, it, vi } from 'vitest';

vi.mock('./state.svelte', () => ({ app: {} }));
vi.mock('./backend', () => ({ backend: {} }));
const { noticeDue } = await import('./updateNotice');

describe('уведомление о новой версии в игре', () => {
  it('показывается один раз в день для каждой версии', () => {
    expect(noticeDue('0.9.14', null, '2026-12-10')).toBe(true);
    expect(noticeDue('0.9.14', '0.9.14|2026-12-10', '2026-12-10')).toBe(false);
    // Не обновился — напомнить на следующий день
    expect(noticeDue('0.9.14', '0.9.14|2026-12-10', '2026-12-11')).toBe(true);
    // Вышла ещё новее — показать сразу
    expect(noticeDue('0.9.15', '0.9.14|2026-12-10', '2026-12-10')).toBe(true);
  });
});
