//! Сочетания клавиш без привязки к Windows: разбор строки («Ctrl+Num 1»-подобной), сравнение и
//! проверка «зажато ли сочетание» по состоянию клавиш. Отдельно от hotkeys.rs, чтобы тестировать где угодно.
//!
//! Формат строки: модификаторы (Ctrl, Alt, Shift), затем любые клавиши через «+»:
//! «Alt+Q», «F8», «Numpad5», «Ctrl+Numpad1+Numpad3», «Mouse4», «Shift+Mouse5», «MouseMiddle».

pub const CTRL: u8 = 1;
pub const ALT: u8 = 2;
pub const SHIFT: u8 = 4;

pub const VK_SHIFT: u8 = 0x10;
pub const VK_CONTROL: u8 = 0x11;
pub const VK_MENU: u8 = 0x12;
pub const VK_LWIN: u8 = 0x5B;
pub const VK_RWIN: u8 = 0x5C;
const MOUSE: [u8; 3] = [0x04, 0x05, 0x06];

/// Сочетание: модификаторы и остальные клавиши (коды Windows, по возрастанию, без повторов)
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Combo {
    pub mods: u8,
    pub keys: Vec<u8>,
}

/// Код клавиши Windows по имени из настроек
pub fn vk(name: &str) -> Option<u8> {
    let n = name.trim().to_ascii_lowercase();
    let b = n.as_bytes();
    if b.len() == 1 && b[0].is_ascii_lowercase() {
        return Some(b[0] - b'a' + 0x41);
    }
    if b.len() == 1 && b[0].is_ascii_digit() {
        return Some(b[0] - b'0' + 0x30);
    }
    if let Some(d) = n.strip_prefix("digit").filter(|d| d.len() == 1) {
        return vk(d);
    }
    if let Some(l) = n.strip_prefix("key").filter(|l| l.len() == 1) {
        return vk(l);
    }
    if let Some(f) = n.strip_prefix('f').and_then(|f| f.parse::<u8>().ok()).filter(|f| (1..=24).contains(f)) {
        return Some(0x70 + f - 1);
    }
    if let Some(d) = n.strip_prefix("numpad").and_then(|d| d.parse::<u8>().ok()).filter(|d| *d <= 9) {
        return Some(0x60 + d);
    }
    Some(match n.as_str() {
        "numpadmultiply" => 0x6A,
        "numpadadd" => 0x6B,
        "numpadsubtract" => 0x6D,
        "numpaddecimal" => 0x6E,
        "numpaddivide" => 0x6F,
        "numpadenter" | "enter" => 0x0D,
        "space" => 0x20,
        "tab" => 0x09,
        "backspace" => 0x08,
        "insert" => 0x2D,
        "delete" => 0x2E,
        "home" => 0x24,
        "end" => 0x23,
        "pageup" => 0x21,
        "pagedown" => 0x22,
        "up" | "arrowup" => 0x26,
        "down" | "arrowdown" => 0x28,
        "left" | "arrowleft" => 0x25,
        "right" | "arrowright" => 0x27,
        "pause" => 0x13,
        "scrolllock" => 0x91,
        "capslock" => 0x14,
        "numlock" => 0x90,
        "printscreen" => 0x2C,
        "contextmenu" => 0x5D,
        "backquote" => 0xC0,
        "minus" => 0xBD,
        "equal" => 0xBB,
        "bracketleft" => 0xDB,
        "bracketright" => 0xDD,
        "semicolon" => 0xBA,
        "quote" => 0xDE,
        "comma" => 0xBC,
        "period" => 0xBE,
        "slash" => 0xBF,
        "backslash" => 0xDC,
        "mousemiddle" => 0x04,
        "mouse4" => 0x05,
        "mouse5" => 0x06,
        _ => return None,
    })
}

/// Разобрать сочетание из настроек. Ошибка — понятным текстом для игрока.
pub fn parse(s: &str) -> Result<Combo, String> {
    let mut c = Combo { mods: 0, keys: vec![] };
    for part in s.split('+').map(str::trim).filter(|p| !p.is_empty()) {
        match part.to_ascii_lowercase().as_str() {
            "ctrl" | "control" | "commandorcontrol" => c.mods |= CTRL,
            "alt" | "option" => c.mods |= ALT,
            "shift" => c.mods |= SHIFT,
            "win" | "super" | "meta" | "command" | "cmd" => return Err("Сочетания с клавишей Windows заняты системой.".into()),
            _ => match vk(part) {
                Some(k) => {
                    if !c.keys.contains(&k) {
                        c.keys.push(k);
                    }
                }
                None => return Err(format!("Клавишу «{part}» назначить нельзя.")),
            },
        }
    }
    if c.keys.is_empty() {
        return Err("Нужна хотя бы одна клавиша, кроме Ctrl, Alt и Shift.".into());
    }
    c.keys.sort_unstable();
    Ok(c)
}

/// Одно и то же сочетание (порядок и написание не важны)
pub fn same(a: &str, b: &str) -> bool {
    matches!((parse(a), parse(b)), (Ok(x), Ok(y)) if x == y)
}

/// Сочетание из модификаторов и одной клавиши клавиатуры — такое Windows умеет забирать у игры.
/// Остальные (кнопки мыши, несколько клавиш) хелпер узнаёт сам, игра их тоже получает.
pub fn windows_can(c: &Combo) -> bool {
    c.keys.len() == 1 && !MOUSE.contains(&c.keys[0])
}

/// Зажато ли сочетание: все его клавиши и ровно его модификаторы (лишний Ctrl/Alt/Shift/Win — нет)
pub fn held(c: &Combo, down: &dyn Fn(u8) -> bool) -> bool {
    if down(VK_LWIN) || down(VK_RWIN) {
        return false;
    }
    let mods = (down(VK_CONTROL) as u8 * CTRL) | (down(VK_MENU) as u8 * ALT) | (down(VK_SHIFT) as u8 * SHIFT);
    mods == c.mods && c.keys.iter().all(|k| down(*k))
}

/// Опрос: какие сочетания нажали (true) и отпустили (false) с прошлого раза
pub fn step(combos: &[Combo], prev: &mut Vec<bool>, down: &dyn Fn(u8) -> bool) -> Vec<(usize, bool)> {
    prev.resize(combos.len(), false);
    let mut ev = vec![];
    for (i, c) in combos.iter().enumerate() {
        let now = held(c, down);
        if now != prev[i] {
            prev[i] = now;
            ev.push((i, now));
        }
    }
    ev
}

/// Как показать сочетание игроку: «Alt+Мышь 4», «Ctrl+Num 1+Num 3»
pub fn pretty(s: &str) -> String {
    s.split('+')
        .map(|k| {
            let k = k.trim();
            match k {
                "Mouse4" => "Мышь 4".into(),
                "Mouse5" => "Мышь 5".into(),
                "MouseMiddle" => "Колёсико".into(),
                "Space" => "Пробел".into(),
                "Backquote" => "Ё".into(),
                "NumpadAdd" => "Num +".into(),
                "NumpadSubtract" => "Num -".into(),
                "NumpadMultiply" => "Num *".into(),
                "NumpadDivide" => "Num /".into(),
                "NumpadDecimal" => "Num .".into(),
                "NumpadEnter" => "Num Enter".into(),
                _ => match k.strip_prefix("Numpad") {
                    Some(d) => format!("Num {d}"),
                    None => k.to_string(),
                },
            }
        })
        .collect::<Vec<_>>()
        .join("+")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn downs(keys: &[u8]) -> impl Fn(u8) -> bool + '_ {
        move |k| keys.contains(&k)
    }

    #[test]
    fn parses_old_and_new_formats() {
        assert_eq!(parse("Alt+Q").unwrap(), Combo { mods: ALT, keys: vec![0x51] });
        assert_eq!(parse("F8").unwrap().keys, vec![0x77]);
        assert_eq!(parse("Ctrl+Shift+F10").unwrap(), Combo { mods: CTRL | SHIFT, keys: vec![0x79] });
        assert_eq!(parse("Numpad5").unwrap().keys, vec![0x65]);
        assert_eq!(parse("Ctrl+Numpad3+Numpad1").unwrap(), Combo { mods: CTRL, keys: vec![0x61, 0x63] });
        assert_eq!(parse("Shift+Mouse4").unwrap(), Combo { mods: SHIFT, keys: vec![0x05] });
        assert_eq!(parse("1").unwrap().keys, vec![0x31]);
        assert_eq!(parse("Backquote").unwrap().keys, vec![0xC0]);
        assert!(parse("Alt").is_err());
        assert!(parse("Super+A").is_err());
        assert!(parse("Alt+Непонятно").is_err());
        assert!(parse("").is_err());
    }

    #[test]
    fn pretty_names() {
        assert_eq!(pretty("Alt+Mouse4"), "Alt+Мышь 4");
        assert_eq!(pretty("Ctrl+Numpad1+NumpadAdd"), "Ctrl+Num 1+Num +");
        assert_eq!(pretty("Alt+F10"), "Alt+F10");
    }

    #[test]
    fn same_ignores_order() {
        assert!(same("Alt+Ctrl+M", "Ctrl+Alt+M"));
        assert!(same("Numpad1+Numpad3", "Numpad3+Numpad1"));
        assert!(!same("Alt+F10", "Alt+Shift+F10"));
        assert!(!same("Alt+F10", "мусор"));
    }

    #[test]
    fn windows_only_for_one_keyboard_key() {
        assert!(windows_can(&parse("Alt+Shift+F10").unwrap()));
        assert!(windows_can(&parse("F9").unwrap()));
        assert!(!windows_can(&parse("Mouse4").unwrap()));
        assert!(!windows_can(&parse("Ctrl+Numpad1+Numpad3").unwrap()));
    }

    #[test]
    fn held_needs_exact_modifiers() {
        let c = parse("Alt+F10").unwrap();
        assert!(held(&c, &downs(&[VK_MENU, 0x79])));
        assert!(!held(&c, &downs(&[VK_MENU, VK_SHIFT, 0x79])));
        assert!(!held(&c, &downs(&[0x79])));
        assert!(!held(&c, &downs(&[VK_MENU, VK_LWIN, 0x79])));
        let m = parse("Mouse5").unwrap();
        assert!(held(&m, &downs(&[0x06])));
        assert!(!held(&m, &downs(&[VK_CONTROL, 0x06])));
    }

    #[test]
    fn step_reports_press_and_release_once() {
        let cs = [parse("Numpad1+Numpad3").unwrap(), parse("Mouse4").unwrap()];
        let mut prev = vec![];
        assert!(step(&cs, &mut prev, &downs(&[0x61])).is_empty());
        assert_eq!(step(&cs, &mut prev, &downs(&[0x61, 0x63])), vec![(0, true)]);
        assert!(step(&cs, &mut prev, &downs(&[0x61, 0x63])).is_empty());
        assert_eq!(step(&cs, &mut prev, &downs(&[0x63, 0x05])), vec![(0, false), (1, true)]);
        assert_eq!(step(&cs, &mut prev, &downs(&[])), vec![(1, false)]);
    }
}
