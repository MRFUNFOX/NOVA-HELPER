import { describe, expect, it } from 'vitest';
import { clean, cleanBiz, openServers } from '../src/houses-cli.js';
const names = ['id', 'x', 'y', 'owner', 'state_price', 'is_available', 'family', 'house_class', 'sale_price', 'sale_days', 'apartment_floor', 'is_garden', 'on_auction', 'auction_price', 'auction_bidder', 'image', 'days', 'extra'];
const raw = (over: object = {}) => ({ refreshed_at: '2026-12-25T16:00:01+03:00', image_base: 'https://cdn.nova-gamecloud.com/images/houses/', server: { id: 2, name: 'NewEra' }, columns: Object.fromEntries(names.map((k) => [k, [1, 2]])), ...over });
describe('сбор недвижимости', () => {
  it('оставляет только нужные столбцы', () => { const c = clean(raw(), 2); expect(c.columns.extra).toBeUndefined(); expect(c.columns.days).toEqual([1, 2]); expect(c.columns.id).toEqual([1, 2]); });
  it('берёт только открытые серверы', () => { const s = { id: 6, name: 'Horizon', is_active: true, is_public: true, status: 'open' }; expect(openServers([s, { ...s, id: 9, status: 'closed' }, { ...s, id: 8, is_public: false }])).toEqual([{ id: 6, name: 'Horizon' }]); expect(() => openServers([])).toThrow(); });
  it('не публикует обрезанный или чужой ответ', () => {
    expect(() => clean(raw(), 3)).toThrow(/мало/); expect(() => clean({}, 1)).toThrow();
    expect(() => clean(raw({ columns: { id: [1, 2] } }), 2)).toThrow(/столбца/); expect(() => clean(raw({ image_base: 'https://x.example/' }), 2)).toThrow(/картинок/);
  });
  it('бизнесы: номер, владелец, свободен ли; чужой сервер и обрезанный ответ не берёт', () => {
    const b = { server: { id: 6 }, refreshed_at: '2027-01-01T22:00:01+03:00', data: [{ id: 1, owner: 'A B', is_available: false, name: 'x' }, { id: 2, owner: null, is_available: true }] };
    expect(cleanBiz(b, 6, 2)).toEqual({ refreshed_at: b.refreshed_at, id: [1, 2], owner: ['A B', ''], free: [0, 1] });
    expect(() => cleanBiz(b, 5, 2)).toThrow(/сервер/); expect(() => cleanBiz(b, 6, 3)).toThrow(/мало/); expect(() => cleanBiz({ ...b, data: [{ id: 1 }, { id: 2 }] }, 6, 2)).toThrow(/формат/);
  });
});
