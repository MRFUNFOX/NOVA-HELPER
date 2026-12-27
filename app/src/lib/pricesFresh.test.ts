import { describe, it, expect } from 'vitest';
import { inFreshWindow, reserveApiCall, API_MAX_PER_HOUR, type PricesFile } from './prices';

const fileAt = (iso: string): PricesFile =>
  ({ v: 1, updatedAt: iso, time: iso, raw: [], products: {}, prev: null, rareFrom: {}, rareHours: 0 });

// 15:00 UTC = 18:00 МСК; новые цены «выходят» в :05
const H = Date.UTC(2026, 11, 27, 15, 0, 0);
const at = (min: number, sec = 0) => H + min * 60e3 + sec * 1e3;
const prevHour = fileAt('2026-12-27T17:05:00+03:00'); // 14:05 UTC — прошлый час
const thisHour = fileAt('2026-12-27T18:05:00+03:00'); // 15:05 UTC — текущий час

describe('inFreshWindow — когда нужен «живой» API', () => {
  it('прошлый час, первые минуты после :05 — да', () => {
    expect(inFreshWindow(prevHour, at(8))).toBe(true);
  });
  it('уже свежие (текущий час) — нет', () => {
    expect(inFreshWindow(thisHour, at(8))).toBe(false);
  });
  it('позже 12 минут после :05 — нет (raw уже подтянет сам)', () => {
    expect(inFreshWindow(prevHour, at(20))).toBe(false);
  });
  it('до :05 (новые ещё не вышли) — нет', () => {
    expect(inFreshWindow(prevHour, at(2))).toBe(false);
  });
  it('без кэша, но в окне — да', () => {
    expect(inFreshWindow(null, at(8))).toBe(true);
  });
});

describe('reserveApiCall — строгий лимит на API', () => {
  it('реже 25 с подряд нельзя', () => {
    const r = reserveApiCall(at(8), { h: 0, n: 0 }, at(8, 10));
    expect(r.ok).toBe(false);
  });
  it('первый заход в час — можно, счётчик растёт', () => {
    const hour = Math.floor(at(8) / 3600e3);
    const r = reserveApiCall(0, { h: hour, n: 0 }, at(8));
    expect(r.ok).toBe(true);
    expect(r.used).toEqual({ h: hour, n: 1 });
    expect(r.apiAt).toBe(at(8));
  });
  it('лимит за час исчерпан — нельзя', () => {
    const hour = Math.floor(at(8) / 3600e3);
    const r = reserveApiCall(0, { h: hour, n: API_MAX_PER_HOUR }, at(8));
    expect(r.ok).toBe(false);
  });
  it('новый час — счётчик сбрасывается', () => {
    const prev = Math.floor(at(8) / 3600e3) - 1;
    const r = reserveApiCall(0, { h: prev, n: API_MAX_PER_HOUR }, at(8));
    expect(r.ok).toBe(true);
    expect(r.used.n).toBe(1);
  });
});
