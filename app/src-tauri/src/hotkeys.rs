//! Все клавиши хелпера в одном месте (16.12.2026, просьба владельца: «как обычно в программах» —
//! любая клавиша, нампад, сочетания из скольких угодно клавиш, кнопки мыши).
//!
//! Модификаторы + одна клавиша клавиатуры — через Windows (RegisterHotKey): так клавиша не уходит в игру.
//! Всё остальное (мышь, несколько клавиш) и сочетания, занятые другой программой, хелпер узнаёт сам,
//! опрашивая клавиши ~100 раз в секунду (как «нажми и говори» в Discord); игра такие нажатия тоже получает.
//!
//! Замки здесь никогда не держатся во время вызова плагина клавиш: он работает через главный поток
//! (урок взаимной блокировки 16.12.2026).

use crate::hotkeys_core::{self as core, Combo};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::AppHandle;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

type Handler = Arc<dyn Fn(&AppHandle, bool) + Send + Sync>;

struct Bind {
    id: &'static str,
    combo: String,
    parsed: Combo,
    /// Зарегистрирована в Windows (иначе — опрос)
    native: bool,
    h: Handler,
}

static BINDS: Mutex<Vec<Bind>> = Mutex::new(Vec::new());
static POLLING: AtomicBool = AtomicBool::new(false);
/// Игрок записывает новое сочетание в настройках: клавиши не срабатывают и не перехватываются
static PAUSED: AtomicBool = AtomicBool::new(false);

/// Как работает клавиша
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum How {
    /// Windows отдаёт её только хелперу
    Own,
    /// Хелпер узнаёт её сам — игра (и другая программа, если сочетание занято) её тоже получает
    Shared,
}

fn native_register(app: &AppHandle, combo: &str, h: Handler) -> bool {
    app.global_shortcut()
        .on_shortcut(combo, move |app, _s, e| {
            if !PAUSED.load(Ordering::Relaxed) {
                h(app, e.state == ShortcutState::Pressed);
            }
        })
        .is_ok()
}

/// Назначить клавишу действию `id` (прежняя клавиша этого действия снимается).
/// Обработчик получает true при нажатии и false при отпускании.
pub fn bind(app: &AppHandle, id: &'static str, combo: &str, h: impl Fn(&AppHandle, bool) + Send + Sync + 'static) -> Result<How, String> {
    unbind(app, id);
    let parsed = core::parse(combo)?;
    let h: Handler = Arc::new(h);
    let native = !PAUSED.load(Ordering::Relaxed) && core::windows_can(&parsed) && native_register(app, combo, h.clone());
    let shared = !native && !(PAUSED.load(Ordering::Relaxed) && core::windows_can(&parsed));
    BINDS.lock().unwrap().push(Bind { id, combo: combo.to_string(), parsed, native, h });
    start_polling(app);
    Ok(if shared { How::Shared } else { How::Own })
}

/// Снять клавишу действия
pub fn unbind(app: &AppHandle, id: &'static str) {
    let removed = {
        let mut b = BINDS.lock().unwrap();
        b.iter().position(|x| x.id == id).map(|i| b.remove(i))
    };
    if let Some(b) = removed.filter(|b| b.native) {
        let _ = app.global_shortcut().unregister(b.combo.as_str());
    }
}

/// Пауза на время записи нового сочетания: клавиши из Windows освобождаются (иначе окно настроек
/// не увидит нажатие), опрос молчит. После паузы всё возвращается.
pub fn pause(app: &AppHandle, on: bool) {
    if PAUSED.swap(on, Ordering::SeqCst) == on {
        return;
    }
    if on {
        let natives: Vec<String> = {
            let mut b = BINDS.lock().unwrap();
            b.iter_mut().filter(|x| x.native).map(|x| x.combo.clone()).collect()
        };
        for c in natives {
            let _ = app.global_shortcut().unregister(c.as_str());
        }
    } else {
        // Заново через Windows — то, что умеет Windows; сочетание могли занять за это время — тогда опрос
        let all: Vec<(&'static str, String, Handler, bool)> = BINDS.lock().unwrap().iter().map(|x| (x.id, x.combo.clone(), x.h.clone(), core::windows_can(&x.parsed))).collect();
        for (id, combo, h, can) in all {
            let native = can && native_register(app, &combo, h);
            if let Some(x) = BINDS.lock().unwrap().iter_mut().find(|x| x.id == id) {
                x.native = native;
            }
        }
    }
}

fn start_polling(app: &AppHandle) {
    if POLLING.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let mut ids: Vec<&'static str> = vec![];
        let mut prev: Vec<bool> = vec![];
        loop {
            let (now_ids, combos, hs): (Vec<&'static str>, Vec<Combo>, Vec<Handler>) = {
                let b = BINDS.lock().unwrap();
                let polled = b.iter().filter(|x| !x.native);
                let mut r = (vec![], vec![], vec![]);
                for x in polled {
                    r.0.push(x.id);
                    r.1.push(x.parsed.clone());
                    r.2.push(x.h.clone());
                }
                r
            };
            if combos.is_empty() {
                ids.clear();
                prev.clear();
                std::thread::sleep(Duration::from_millis(100));
                continue;
            }
            // Набор сочетаний поменялся — начинаем с чистого листа (без ложных «отпустил»)
            if now_ids != ids {
                prev = combos.iter().map(|c| core::held(c, &down)).collect();
                ids = now_ids;
            }
            if PAUSED.load(Ordering::Relaxed) {
                prev = combos.iter().map(|c| core::held(c, &down)).collect();
            } else {
                for (i, pressed) in core::step(&combos, &mut prev, &down) {
                    let h = hs[i].clone();
                    crate::on_main(&app, move |a| h(a, pressed));
                }
            }
            std::thread::sleep(Duration::from_millis(10));
        }
    });
}

#[cfg(windows)]
fn down(vk: u8) -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
    unsafe { (GetAsyncKeyState(vk as i32) as u16) & 0x8000 != 0 }
}

#[cfg(not(windows))]
fn down(_vk: u8) -> bool {
    false
}

/// Какое действие уже использует это сочетание (кроме `me`) — его название для игрока
pub fn taken(app: &AppHandle, combo: &str, me: &str) -> Option<String> {
    let s = crate::settings::load(app);
    let mut all: Vec<(&str, String, String)> = vec![
        ("menu", "Открыть меню".into(), s.hotkey.clone()),
        ("editor", "Редактор окон".into(), s.editor_hotkey.clone()),
        ("hide", "Скрыть окна".into(), s.hide_hotkey.clone()),
        ("ask", "Вопрос голосом".into(), s.ask_hotkey.clone()),
    ];
    for (id, name, c) in crate::recorder::configured_keys(app) {
        all.push((id, name.to_string(), c));
    }
    // Клавиши записи между собой проверяет сама запись (их можно менять местами разом)
    let rec = me.starts_with("rec_");
    all.into_iter().find(|(id, _, c)| *id != me && !(rec && id.starts_with("rec_")) && core::same(c, combo)).map(|(_, n, _)| n)
}

/// Проверить новое сочетание: понятная ошибка, если его нельзя поставить
pub fn check(app: &AppHandle, combo: &str, me: &str) -> Result<(), String> {
    core::parse(combo)?;
    if let Some(n) = taken(app, combo, me) {
        return Err(format!("Это сочетание уже стоит на «{n}». Выберите другое."));
    }
    Ok(())
}

/// Окно настроек начало или закончило запись нового сочетания
#[tauri::command]
pub fn hotkeys_pause(app: AppHandle, on: bool) {
    pause(&app, on);
}
