//! Окно поверх игры: показ/скрытие по клавише, возврат фокуса в игру, подсказка в углу экрана.
//! Никаких инъекций в игру: это обычное окно Windows поверх окна игры в режиме «без рамки».

use crate::settings::{self, HintMode, WindowGeom};
use std::sync::{
    atomic::{AtomicIsize, AtomicU64, Ordering},
    Arc,
};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, Position, Size, WebviewWindow};

/// Окно, которое было активным до показа программы (обычно — игра). Ему вернём фокус при скрытии.
#[derive(Default)]
pub struct OverlayState {
    pub previous: AtomicIsize,
    /// Счётчик для «временной» подсказки: старый таймер не прячет подсказку, показанную заново
    pub hint_epoch: Arc<AtomicU64>,
}

#[cfg(windows)]
mod win {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, IsWindow, SetForegroundWindow};

    pub fn foreground() -> isize {
        unsafe { GetForegroundWindow().0 as isize }
    }

    /// Показать окно, не забирая фокус (игра остаётся активной)
    pub fn show_no_activate(h: isize) {
        use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNOACTIVATE};
        unsafe {
            let _ = ShowWindow(HWND(h as *mut core::ffi::c_void), SW_SHOWNOACTIVATE);
        }
    }

    pub fn activate(h: isize) {
        if h == 0 {
            return;
        }
        unsafe {
            let hwnd = HWND(h as *mut core::ffi::c_void);
            if IsWindow(Some(hwnd)).as_bool() {
                let _ = SetForegroundWindow(hwnd);
            }
        }
    }
}

#[cfg(not(windows))]
mod win {
    pub fn foreground() -> isize {
        0
    }
    pub fn activate(_h: isize) {}
    pub fn show_no_activate(_h: isize) {}
}

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

fn hint_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("hint")
}

/// По умолчанию Центр — 1120×720 по центру экрана (на маленьком экране — сколько влезет)
pub fn place_default(win: &WebviewWindow) {
    let Ok(Some(mon)) = win.primary_monitor() else { return };
    let scale = mon.scale_factor();
    let area = mon.work_area();
    let width = ((1120.0 * scale) as u32).min(area.size.width.saturating_sub((32.0 * scale) as u32));
    let height = ((720.0 * scale) as u32).min(area.size.height.saturating_sub((32.0 * scale) as u32));
    let x = area.position.x + ((area.size.width - width) / 2) as i32;
    let y = area.position.y + ((area.size.height - height) / 2) as i32;
    let _ = win.set_size(Size::Physical(PhysicalSize::new(width, height)));
    let _ = win.set_position(Position::Physical(PhysicalPosition::new(x, y)));
}

/// Восстановить размер и место окна, если они сохранены и окно помещается на каком-то мониторе
pub fn restore_geometry(app: &AppHandle, win: &WebviewWindow) {
    let s = settings::load(app);
    // Старое место (узкая колонка 560 px до Центра) не подходит — ставим по центру
    let Some(g) = s.window.filter(|g| g.width >= 860 && g.height >= 560) else {
        place_default(win);
        return;
    };
    let visible = win.available_monitors().unwrap_or_default().iter().any(|m| {
        let p = m.position();
        let sz = m.size();
        g.x + 100 > p.x && g.x < p.x + sz.width as i32 && g.y >= p.y - 20 && g.y < p.y + sz.height as i32
    });
    if !visible {
        place_default(win);
        return;
    }
    let _ = win.set_size(Size::Physical(PhysicalSize::new(g.width, g.height)));
    let _ = win.set_position(Position::Physical(PhysicalPosition::new(g.x, g.y)));
}

fn save_geometry(app: &AppHandle, win: &WebviewWindow) {
    if win.is_maximized().unwrap_or(false) || win.is_minimized().unwrap_or(false) {
        return;
    }
    if let (Ok(pos), Ok(size)) = (win.outer_position(), win.inner_size()) {
        let mut s = settings::load(app);
        s.window = Some(WindowGeom { x: pos.x, y: pos.y, width: size.width, height: size.height });
        let _ = settings::save(app, &s);
    }
}

pub fn show_main(app: &AppHandle) {
    let Some(win) = main_window(app) else { return };
    let state = app.state::<OverlayState>();
    let fg = win::foreground();
    // Запоминаем, только если активно чужое окно (не сама программа)
    let own = win.hwnd_raw();
    if fg != 0 && fg != own {
        state.previous.store(fg, Ordering::Relaxed);
    }
    let _ = win.unminimize();
    let _ = win.show();
    // Поверх всех окон — только в игре; вне игры (в режиме разработчика) — обычное окно
    let apart = settings::load(app).center_apart;
    let _ = win.set_always_on_top(!apart && (crate::game::in_game() || !crate::game::aware(app)));
    let _ = win.set_focus();
    let _ = win.emit("overlay-shown", ());
    // В игре подсказка в углу остаётся на экране — окно программы просто ложится поверх неё
    if crate::game::aware(app) {
        show_hint(app);
    } else {
        hide_hint(app);
    }
}

/// Программа запустилась сама, пока игрок в игре (после обновления, первый запуск из установщика):
/// Центр открываем ЗА игрой — без захвата фокуса и не поверх всех. Иначе `set_focus` у tao, когда Windows
/// не отдаёт фокус, жмёт за игрока Alt (SendInput) и выдёргивает игру — она зависала или вылетала.
pub fn show_main_quiet(app: &AppHandle) {
    let Some(win) = main_window(app) else { return };
    let _ = win.set_always_on_top(false);
    win::show_no_activate(win.hwnd_raw());
    let _ = win.emit("overlay-shown", ());
}

pub fn hide_main(app: &AppHandle) {
    let Some(win) = main_window(app) else { return };
    save_geometry(app, &win);
    crate::pins::hide_window(&win);
    // Возвращаем фокус в игру — иначе мышь и клавиатура остаются «у нас»
    let prev = app.state::<OverlayState>().previous.swap(0, Ordering::Relaxed);
    win::activate(prev);
    show_hint(app);
}

pub fn toggle(app: &AppHandle) {
    // Игра на полный экран: поверх неё меню не видно, а захват фокуса сворачивает игру. Вместо невидимого
    // меню открываем Центр — на главной он объясняет, что переключить (проверка 10.12.2026).
    if crate::game::in_game() && crate::game::fullscreen() && !crate::gamemenu::visible(app) {
        show_main(app);
        return;
    }
    // В игре — меню поверх игры; вне игры — обычное окно программы
    if crate::gamemenu::enabled(app) && (crate::game::in_game() || crate::gamemenu::visible(app)) {
        crate::gamemenu::toggle(app);
        return;
    }
    let Some(win) = main_window(app) else { return };
    let visible = win.is_visible().unwrap_or(false) && !win.is_minimized().unwrap_or(false);
    // Большое окно открыто поверх запущенной игры (только что запустили программу, обновились, открыли
    // из трея): клавиша сразу ведёт в меню поверх игры, а не только прячет окно (02.12.2026: «надо дважды
    // комбинацию прожать»)
    if visible && crate::gamemenu::enabled(app) && crate::game::aware(app) {
        if let Some(game) = crate::game::running_window() {
            save_geometry(app, &win);
            let apart = settings::load(app).center_apart;
            if apart {
                // Центр отдельно: остаётся где был, но не поверх игры
                let _ = win.set_always_on_top(false);
            } else {
                crate::pins::hide_window(&win);
            }
            app.state::<OverlayState>().previous.store(0, Ordering::Relaxed);
            win::activate(game);
            crate::game::enter(app, game);
            crate::gamemenu::toggle(app);
            return;
        }
    }
    if visible {
        hide_main(app);
    } else {
        show_main(app);
    }
}

pub fn show_hint(app: &AppHandle) {
    let s = settings::load(app);
    let Some(hint) = hint_window(app) else { return };
    // В режиме разработчика подсказка видна только в игре
    if s.hint == HintMode::Off || !s.first_run_done || (crate::game::aware(app) && !crate::game::in_game()) {
        let _ = hint.hide();
        return;
    }
    // Есть закреплённые окна — во второй строке подсказка, как открыть их редактор
    let editor = crate::pins::active_editor_key(app);
    let lh = if editor.is_some() { 82.0 } else { 44.0 };
    if let Some(mon) = crate::pins::game_monitor(&hint) {
        let scale = mon.scale_factor();
        let w = (300.0 * scale) as i32;
        let h = (lh * scale) as i32;
        let (right, bottom) = hint_offset(&mon, s.hint_pos);
        let x = mon.position().x + mon.size().width as i32 - w - (right * scale) as i32;
        let y = mon.position().y + mon.size().height as i32 - h - (bottom * scale) as i32;
        let _ = hint.set_size(Size::Logical(LogicalSize::new(300.0, lh)));
        let _ = hint.set_position(Position::Physical(PhysicalPosition::new(x, y)));
    }
    // Подсказка не перехватывает мышь: клики проходят в игру
    let _ = hint.set_ignore_cursor_events(true);
    let _ = hint.emit("hint-update", serde_json::json!({ "hotkey": s.hotkey, "editor": editor }));
    let _ = hint.show();
    // Окно программы открыто — оно поверх подсказки
    if let Some(m) = main_window(app).filter(|m| m.is_visible().unwrap_or(false)) {
        crate::pins::raise_window(&m);
    }

    let epoch = app.state::<OverlayState>().hint_epoch.fetch_add(1, Ordering::Relaxed) + 1;
    if s.hint == HintMode::Timed {
        let app = app.clone();
        let counter = app.state::<OverlayState>().hint_epoch.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(10));
            if counter.load(Ordering::Relaxed) == epoch {
                hide_hint(&app);
            }
        });
    }
}

/// Обновить подсказку: в игре она видна всегда, вне режима «окна поверх игры» — пока окно скрыто
pub fn show_hint_if_hidden(app: &AppHandle) {
    if crate::game::aware(app) || main_window(app).is_some_and(|m| !m.is_visible().unwrap_or(true)) {
        show_hint(app);
    }
}

/// Отступ подсказки от правого нижнего угла монитора (логические пиксели).
/// Не двигали — 16 пикселей от края рабочей области (над панелью задач), как раньше.
pub fn hint_offset(mon: &tauri::Monitor, pos: Option<settings::HintPos>) -> (f64, f64) {
    if let Some(p) = pos {
        return (p.right.max(0.0), p.bottom.max(0.0));
    }
    let scale = mon.scale_factor();
    let area = mon.work_area();
    let right = (mon.position().x + mon.size().width as i32) - (area.position.x + area.size.width as i32);
    let bottom = (mon.position().y + mon.size().height as i32) - (area.position.y + area.size.height as i32);
    (right.max(0) as f64 / scale + 16.0, bottom.max(0) as f64 / scale + 16.0)
}

/// Редактор окон: подсказку перетащили (None — вернуть на место по умолчанию)
#[tauri::command]
pub async fn hint_move(app: AppHandle, pos: Option<settings::HintPos>) -> Result<(), String> {
    let mut s = settings::load(&app);
    s.hint_pos = pos.map(|p| settings::HintPos { right: p.right.max(0.0).round(), bottom: p.bottom.max(0.0).round() });
    settings::save(&app, &s)?;
    let _ = app.emit("settings-changed", s);
    Ok(())
}

pub fn hide_hint(app: &AppHandle) {
    app.state::<OverlayState>().hint_epoch.fetch_add(1, Ordering::Relaxed);
    if let Some(h) = hint_window(app) {
        let _ = h.hide();
    }
}

trait RawHandle {
    fn hwnd_raw(&self) -> isize;
}

impl RawHandle for WebviewWindow {
    #[cfg(windows)]
    fn hwnd_raw(&self) -> isize {
        self.hwnd().map(|h| h.0 as isize).unwrap_or(0)
    }
    #[cfg(not(windows))]
    fn hwnd_raw(&self) -> isize {
        0
    }
}
