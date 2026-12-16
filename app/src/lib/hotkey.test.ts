import { describe, expect, it } from 'vitest';
import { ComboCapture, combo, keys, pretty, type Recorded } from './hotkey';

const ev = (code: string, repeat = false) => ({ code, repeat, preventDefault() {}, stopPropagation() {} });
const mev = (button: number) => ({ button, preventDefault() {}, stopPropagation() {} });

function run(steps: [string | number, boolean][]): Recorded | null {
  let out: Recorded | null = null;
  const c = new ComboCapture((r) => (out = r));
  for (const [k, down] of steps) {
    if (typeof k === 'number') c.mouse(mev(k), down);
    else c.key(ev(k), down);
  }
  return out;
}

describe('запись сочетания', () => {
  it('обычное сочетание', () => {
    expect(run([['AltLeft', true], ['KeyQ', true], ['KeyQ', false], ['AltLeft', false]])).toEqual({ ok: true, hotkey: 'Alt+Q', note: undefined });
  });

  it('одна клавиша нампада', () => {
    expect(run([['Numpad5', true], ['Numpad5', false]])).toMatchObject({ ok: true, hotkey: 'Numpad5' });
  });

  it('несколько клавиш — записывается всё, что было зажато вместе', () => {
    const r = run([['ControlLeft', true], ['Numpad1', true], ['Numpad3', true], ['Numpad1', false], ['Numpad3', false], ['ControlLeft', false]]);
    expect(r).toMatchObject({ ok: true, hotkey: 'Ctrl+Numpad1+Numpad3', note: 'Игра это нажатие тоже получит.' });
  });

  it('боковая кнопка мыши и колёсико, левая кнопка не считается', () => {
    expect(run([['ShiftLeft', true], [3, true], [3, false], ['ShiftLeft', false]])).toMatchObject({ ok: true, hotkey: 'Shift+Mouse4' });
    expect(run([[0, true], [1, true], [1, false], [0, false]])).toMatchObject({ ok: true, hotkey: 'MouseMiddle' });
  });

  it('Esc — отмена, одни модификаторы и Win — нельзя', () => {
    expect(run([['Escape', true]])).toMatchObject({ ok: false, cancel: true });
    expect(run([['AltLeft', true], ['AltLeft', false]])).toMatchObject({ ok: false });
    expect(run([['MetaLeft', true], ['KeyD', true], ['KeyD', false], ['MetaLeft', false]])).toMatchObject({ ok: false });
    expect(combo(['Alt', 'F4'])).toMatchObject({ ok: false });
  });

  it('одна буква предупреждает про чат, повтор клавиши не мешает', () => {
    expect(run([['KeyE', true], ['KeyE', true], ['KeyE', false]])).toMatchObject({ ok: true, hotkey: 'E', note: expect.stringContaining('чате') });
  });

  it('показ клавиш', () => {
    expect(keys('Ctrl+Numpad1+Mouse4')).toEqual(['Ctrl', 'Num 1', 'Мышь 4']);
    expect(pretty('Alt+Shift+F10')).toBe('Alt + Shift + F10');
  });
});
