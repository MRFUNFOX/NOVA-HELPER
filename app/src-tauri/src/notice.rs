//! Короткое уведомление одной строкой сверху по центру экрана (утверждено 10.12.2026):
//! «Вышло обновление хелпера · 0.9.14» в игре и «NOVA HELPER работает в фоне» при первом уходе в трей.
//! Окно не берёт фокус и пропускает мышь — игре оно не мешает; само исчезает через несколько секунд.

use serde_json::{json, Value};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, Position, Size, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const LABEL: &str = "notice";
/// Ширина и высота окна (логические пиксели): строка с запасом под тень
const W: f64 = 560.0;
const H: f64 = 72.0;
/// Высота окна для карточки мероприятия
const H_EVENT: f64 = 168.0;

/// Последнее уведомление — его забирает окно, если оно только что создано и событие пришло раньше загрузки
static LAST: Mutex<Option<Value>> = Mutex::new(None);
/// Номер показа: старый таймер не прячет уведомление, показанное заново
static EPOCH: AtomicU64 = AtomicU64::new(0);

fn window(app: &AppHandle) -> Option<WebviewWindow> {
    if let Some(w) = app.get_webview_window(LABEL) {
        return Some(w);
    }
    let w = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("notice.html".into()))
        .title("NOVA HELPER — уведомление")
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
    let _ = w.set_ignore_cursor_events(true);
    Some(w)
}

/// Поставить окно сверху по центру монитора с игрой (не знаем — основного)
fn place(w: &WebviewWindow, height: f64) {
    let Some(m) = crate::pins::game_monitor(w) else { return };
    let scale = m.scale_factor();
    let x = m.position().x + ((m.size().width as f64 - W * scale) / 2.0) as i32;
    let y = m.position().y + (16.0 * scale) as i32;
    let _ = w.set_size(Size::Logical(LogicalSize::new(W, height)));
    let _ = w.set_position(Position::Physical(PhysicalPosition::new(x, y)));
}

/// Показать уведомление на `secs` секунд. `badge` — жёлтая плашка справа (номер версии), `icon` — значок слева.
pub fn show(app: &AppHandle, text: &str, badge: Option<&str>, icon: &str, secs: u64) {
    present(app, json!({ "text": text, "badge": badge, "icon": icon, "secs": secs }), H, secs);
}

/// Карточка «скоро мероприятие»: `event` — { id, name, mins, start (мс) }
pub fn show_event(app: &AppHandle, event: Value, secs: u64) {
    // Окно прячем на секунду позже: карточка сама исчезает к secs, а начинает чуть позже показа окна
    present(app, json!({ "event": event, "secs": secs }), H_EVENT, secs + 1);
}

fn present(app: &AppHandle, payload: Value, height: f64, secs: u64) {
    let Some(w) = window(app) else { return };
    *LAST.lock().unwrap_or_else(|e| e.into_inner()) = Some(payload.clone());
    place(&w, height);
    let _ = w.emit("notice", payload);
    // Показать, не забирая фокус у игры, и поднять выше закреплённых окон
    crate::pins::raise_window(&w);
    let epoch = EPOCH.fetch_add(1, Ordering::Relaxed) + 1;
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(secs.clamp(2, 30)));
        if EPOCH.load(Ordering::Relaxed) == epoch {
            if let Some(w) = app.get_webview_window(LABEL) {
                crate::pins::hide_window(&w);
            }
        }
    });
}

#[tauri::command]
pub fn notice_show(app: AppHandle, text: String, badge: Option<String>, icon: Option<String>, secs: Option<u64>) {
    let text: String = text.chars().take(80).collect();
    show(&app, &text, badge.as_deref(), icon.as_deref().unwrap_or("info"), secs.unwrap_or(8));
}

/// Окно загрузилось — отдать уведомление, которое пришло раньше
#[tauri::command]
pub fn notice_ready() -> Option<Value> {
    LAST.lock().unwrap_or_else(|e| e.into_inner()).clone()
}
