//! Плашка сработавшего напоминания из Блокнота (03.12.2026).
//!
//! Одно маленькое окно поверх всего, фокус у игры не забирает:
//! - игра запущена — вверху по центру монитора игры; мышь проходит в игру (кнопки нажать нельзя),
//!   плашка висит, пока игрок не откроет меню (Alt+Q) — тогда окно ловит мышь и стоит выше меню;
//! - игры нет — в правом нижнем углу рабочего стола, кнопки работают сразу.
//! Что показывать, окно читает само из общего хранилища (`nova.ringing`), здесь — только место и показ.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Position, Size, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const LABEL: &str = "remind";
/// Логический размер окна (плашки + место под тень и подсказку)
const W: f64 = 600.0;
const H: f64 = 260.0;
/// Сейчас показано поверх игры (а не на рабочем столе)
static IN_GAME: AtomicBool = AtomicBool::new(false);
static MENU: AtomicBool = AtomicBool::new(false);
/// Что сейчас звенит — окно плашки получает список и событием, и при загрузке (не только через общее хранилище)
static ITEMS: std::sync::Mutex<Option<serde_json::Value>> = std::sync::Mutex::new(None);

#[cfg(windows)]
mod win {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::*;
    fn hwnd(h: isize) -> HWND {
        HWND(h as *mut core::ffi::c_void)
    }
    pub fn tool(h: isize) {
        unsafe {
            let ex = GetWindowLongPtrW(hwnd(h), GWL_EXSTYLE);
            SetWindowLongPtrW(hwnd(h), GWL_EXSTYLE, ex | WS_EX_TOOLWINDOW.0 as isize);
        }
    }
    pub fn show_quiet(h: isize) {
        unsafe {
            let _ = ShowWindow(hwnd(h), SW_SHOWNOACTIVATE);
            let _ = SetWindowPos(hwnd(h), Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
        }
    }
}

#[cfg(not(windows))]
mod win {
    pub fn tool(_h: isize) {}
    pub fn show_quiet(_h: isize) {}
}

fn window(app: &AppHandle) -> Option<WebviewWindow> {
    if let Some(w) = app.get_webview_window(LABEL) {
        return Some(w);
    }
    let w = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("remind.html".into()))
        .title("NOVA HELPER — напоминание")
        .transparent(true)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .focused(false)
        .focusable(false)
        .visible(false)
        .inner_size(W, H)
        .build()
        .ok()?;
    win::tool(crate::pins::hwnd_of(&w));
    Some(w)
}

/// Поставить окно: в игре — вверху по центру монитора игры, иначе — в правый нижний угол рабочей области
fn place(w: &WebviewWindow, in_game: bool) {
    let m = if in_game { crate::pins::game_monitor(w) } else { None }.or_else(|| w.primary_monitor().ok().flatten());
    let Some(m) = m else { return };
    let s = m.scale_factor();
    let (pw, ph) = ((W * s) as i32, (H * s) as i32);
    let (x, y) = if in_game {
        (m.position().x + (m.size().width as i32 - pw) / 2, m.position().y)
    } else {
        let wa = m.work_area();
        (wa.position.x + wa.size.width as i32 - pw, wa.position.y + wa.size.height as i32 - ph)
    };
    let _ = w.set_size(Size::Physical(PhysicalSize::new(pw as u32, ph as u32)));
    let _ = w.set_position(Position::Physical(PhysicalPosition::new(x, y)));
}

/// Мышь: в игре — только когда открыто меню; на рабочем столе — всегда
fn clickable(w: &WebviewWindow) {
    let on = !IN_GAME.load(Ordering::Relaxed) || MENU.load(Ordering::Relaxed);
    let _ = w.set_ignore_cursor_events(!on);
    if on && IN_GAME.load(Ordering::Relaxed) {
        crate::pins::raise_window(w);
    }
    let _ = w.emit("remind-mode", serde_json::json!({ "inGame": IN_GAME.load(Ordering::Relaxed), "menu": MENU.load(Ordering::Relaxed) }));
}

/// Меню в игре открылось или закрылось
pub fn menu(app: &AppHandle, open: bool) {
    MENU.store(open, Ordering::Relaxed);
    if let Some(w) = app.get_webview_window(LABEL) {
        if w.is_visible().unwrap_or(false) {
            clickable(&w);
        }
    }
}

#[tauri::command]
pub fn remind_show(app: AppHandle, items: serde_json::Value) {
    *ITEMS.lock().unwrap() = Some(items.clone());
    let Some(w) = window(&app) else { return };
    let _ = w.emit("remind-items", &items);
    let in_game = crate::game::in_game();
    IN_GAME.store(in_game, Ordering::Relaxed);
    place(&w, in_game);
    win::show_quiet(crate::pins::hwnd_of(&w));
    clickable(&w);
}

#[tauri::command]
pub fn remind_hide(app: AppHandle) {
    *ITEMS.lock().unwrap() = None;
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.hide();
        let _ = w.set_ignore_cursor_events(true);
    }
}

/// Часы напоминаний живут в главном окне, но спрятанное в трей окно браузерный движок «усыпляет»:
/// его таймеры могут сработать с опозданием до минуты и больше. Программа сама будит его каждые
/// 2 секунды — событие доходит и до спрятанного окна (04.12.2026: в 0.9.11 плашка не появилась).
pub fn start_clock(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_secs(2));
        let _ = app.emit_to("main", "notebook-tick", ());
    });
}

/// Окно только что загрузилось — в каком оно режиме
#[tauri::command]
pub fn remind_mode() -> serde_json::Value {
    serde_json::json!({ "inGame": IN_GAME.load(Ordering::Relaxed), "menu": MENU.load(Ordering::Relaxed), "items": ITEMS.lock().unwrap().clone() })
}
