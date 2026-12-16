/**
 * Запись сочетания клавиш, как в обычных программах: игрок зажимает что угодно — одну клавишу,
 * нампад, несколько клавиш сразу, боковые кнопки мыши или колёсико — и отпускает. Записывается всё,
 * что было зажато одновременно. Формат строки понимает программа (hotkeys_core.rs):
 * «Alt+Q», «F8», «Numpad5», «Ctrl+Numpad1+Numpad3», «Shift+Mouse4».
 */
export type Recorded = { ok: true; hotkey: string; note?: string } | { ok: false; reason: string; cancel?: boolean };

const MODS: Record<string, string> = {
  ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt', ShiftLeft: 'Shift', ShiftRight: 'Shift', MetaLeft: 'Win', MetaRight: 'Win',
};
const MOD_ORDER = ['Ctrl', 'Alt', 'Shift'];
const NAMED: Record<string, string> = {
  Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Delete: 'Delete',
  Backquote: 'Backquote', Minus: 'Minus', Equal: 'Equal', BracketLeft: 'BracketLeft', BracketRight: 'BracketRight',
  Semicolon: 'Semicolon', Quote: 'Quote', Comma: 'Comma', Period: 'Period', Slash: 'Slash', Backslash: 'Backslash',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Pause: 'Pause', ScrollLock: 'ScrollLock',
  CapsLock: 'CapsLock', NumLock: 'NumLock', PrintScreen: 'PrintScreen', ContextMenu: 'ContextMenu',
  NumpadAdd: 'NumpadAdd', NumpadSubtract: 'NumpadSubtract', NumpadMultiply: 'NumpadMultiply', NumpadDivide: 'NumpadDivide',
  NumpadDecimal: 'NumpadDecimal', NumpadEnter: 'NumpadEnter',
};
const BLOCKED = new Set(['Alt+Tab', 'Alt+F4', 'Ctrl+Alt+Delete', 'Alt+Space', 'Ctrl+Shift+Escape', 'Alt+Escape', 'Ctrl+Escape']);
/** Клавиши, которые печатают текст: одна такая без Ctrl/Alt сработает и при наборе в чате */
const TYPING = /^([A-Z0-9]|Space|Backquote|Minus|Equal|BracketLeft|BracketRight|Semicolon|Quote|Comma|Period|Slash|Backslash|Enter|Backspace)$/;

function keyName(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1\d|2[0-4])$/.test(code)) return code;
  if (/^Numpad\d$/.test(code)) return code;
  return NAMED[code] ?? null;
}

const mouseName = (button: number) => (button === 1 ? 'MouseMiddle' : button === 3 ? 'Mouse4' : button === 4 ? 'Mouse5' : null);

/** Собрать и проверить сочетание из зажатых клавиш */
export function combo(pressed: string[]): Recorded {
  if (pressed.includes('Win')) return { ok: false, reason: 'Сочетания с клавишей Windows заняты системой.' };
  const mods = MOD_ORDER.filter((m) => pressed.includes(m));
  const rest = pressed.filter((k) => !MOD_ORDER.includes(k));
  if (!rest.length) return { ok: false, reason: 'Нужна хотя бы одна клавиша, кроме Ctrl, Alt и Shift.' };
  const hotkey = [...mods, ...rest].join('+');
  if (BLOCKED.has(hotkey)) return { ok: false, reason: `«${pretty(hotkey)}» занято Windows. Выберите другое сочетание.` };
  let note: string | undefined;
  if (rest.length > 1 || rest.some((k) => k.startsWith('Mouse'))) note = 'Игра это нажатие тоже получит.';
  else if (!mods.length && TYPING.test(rest[0] ?? "")) note = 'Одна клавиша без Ctrl и Alt сработает и в игре, и при наборе в чате.';
  return { ok: true, hotkey, note };
}

/**
 * Запись сочетания: передавайте сюда нажатия клавиш и кнопок мыши, пока идёт запись.
 * Готово, когда игрок отпустил всё; Esc (без других клавиш) — отмена.
 */
export class ComboCapture {
  private held: string[] = [];
  private best: string[] = [];
  private finished = false;
  constructor(private done: (r: Recorded) => void) {}

  key(e: Pick<KeyboardEvent, 'code' | 'repeat' | 'preventDefault' | 'stopPropagation'>, down: boolean) {
    if (this.finished) return;
    e.preventDefault();
    e.stopPropagation();
    if (down && e.repeat) return;
    if (down && e.code === 'Escape' && !this.held.length) return this.finish({ ok: false, reason: 'Запись отменена.', cancel: true });
    const name = MODS[e.code] ?? keyName(e.code);
    if (!name) {
      if (down) this.finish({ ok: false, reason: 'Эту клавишу назначить нельзя. Выберите другую.' });
      return;
    }
    if (down) this.press(name);
    else this.release(name);
  }

  mouse(e: Pick<MouseEvent, 'button' | 'preventDefault' | 'stopPropagation'>, down: boolean) {
    if (this.finished) return;
    const name = mouseName(e.button);
    if (!name) return; // левая и правая кнопки — для интерфейса, не для клавиш
    e.preventDefault();
    e.stopPropagation();
    if (down) this.press(name);
    else this.release(name);
  }

  private press(name: string) {
    if (!this.held.includes(name)) this.held.push(name);
    if (this.held.length >= this.best.length) this.best = [...this.held];
  }

  private release(name: string) {
    this.held = this.held.filter((k) => k !== name);
    if (!this.held.length && this.best.length) this.finish(combo(this.best));
  }

  private finish(r: Recorded) {
    this.finished = true;
    this.done(r);
  }
}

const SHOW: Record<string, string> = {
  Space: 'Пробел', Backquote: 'Ё', Mouse4: 'Мышь 4', Mouse5: 'Мышь 5', MouseMiddle: 'Колёсико',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', NumpadEnter: 'Num Enter',
};

/** «Ctrl+Numpad1+Mouse4» → ["Ctrl", "Num 1", "Мышь 4"] для отрисовки клавиш */
export function keys(hotkey: string): string[] {
  return hotkey.split('+').filter(Boolean).map((k) => SHOW[k] ?? k.replace(/^Numpad/, 'Num '));
}

export function pretty(hotkey: string): string {
  return keys(hotkey).join(' + ');
}
