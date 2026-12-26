import { beforeEach, expect, it, vi } from 'vitest';

// Основное окно и меню в игре — два экземпляра, но память (localStorage) у них общая
const mem = new Map<string, string>();
const valid = new Set<string>();
let n = 0;

async function win() {
  vi.resetModules();
  return (await import('./learn.svelte')).learn;
}
const tick = () => new Promise((r) => setTimeout(r, 5));

beforeEach(() => {
  mem.clear(); valid.clear(); n = 0;
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) });
  vi.stubGlobal('fetch', async (url: string, o: { headers: Record<string, string> }) => {
    const me = { id: 'dev', role: 'dev', name: 'Dev', perms: [], learning: true };
    const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
    if (url.endsWith('/login')) { valid.clear(); const token = `t${++n}`; valid.add(token); return reply(200, { ...me, token }); }
    if (url.endsWith('/notes')) return reply(200, { learning: true, notes: [] });
    const t = (o.headers.Authorization ?? '').replace('Bearer ', '');
    return valid.has(t) ? reply(200, url.endsWith('/queue') ? { items: [] } : me) : reply(401, { error: 'auth' });
  });
});

it('меню в игре, открытое до входа, не стирает вход и подхватывает его', async () => {
  const menu = await win(); menu.init();
  const main = await win(); main.init();
  await main.login('x'); await menu.checkSession(); await tick();
  expect(mem.get('nh-staff-token')).toBe('t1');
  expect(menu.staff).toBe(true);
});

it('меню со старым входом не стирает новый', async () => {
  const main = await win(); main.init(); await main.login('x');
  const menu = await win(); menu.init(); await tick();
  await main.login('x'); await menu.checkSession(); await tick();
  expect(mem.get('nh-staff-token')).toBe('t2');
});

it('отозванный вход закрывается во всех окнах', async () => {
  const main = await win(); main.init(); await main.login('x');
  const menu = await win(); menu.init(); await tick();
  valid.clear(); await menu.checkSession(); await main.checkSession();
  expect(mem.has('nh-staff-token')).toBe(false);
  expect(main.staff).toBe(false);
});
