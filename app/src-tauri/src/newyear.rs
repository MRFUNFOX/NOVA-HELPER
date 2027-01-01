//! Новогоднее поздравление поверх игры (владелец, 01.01.2027): через 20 минут после запуска GTA, один раз,
//! по 7 января. Окно прозрачное, на весь монитор с игрой, мышь пропускает, фокус не берёт и после показа удаляется.
//! Сама картинка — src/newyear.ts.

use std::path::PathBuf;
use std::sync::atomic::{AtomicU8, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const LABEL: &str = "newyear";
/// GTA должна быть запущена хотя бы столько
const AFTER: u64 = 20 * 60;
/// 8 января 2027, 00:00 по МСК
const END: i64 = 1_799_355_600;
/// Длится 12,5 с — с запасом на запуск
const SHOW: Duration = Duration::from_millis(13_000);
/// Прервали позже — считаем, что поздравление увидели
const ENOUGH: Duration = Duration::from_secs(7);

/// 0 — окна нет, 1 — грузится, 2 — картинка готова, 3 — окно показано, 4 — пошёл первый кадр
static STAGE: AtomicU8 = AtomicU8::new(0);
static WAV: &[u8] = include_bytes!("../sounds/newyear.wav");

/// Сколько раз пробовать. Считаем в файле и до показа: даже если программа при показе упадёт, по кругу не пойдёт
const TRIES: u8 = 3;

fn mark(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("newyear-2027"))
}
fn tries(app: &AppHandle) -> u8 {
    mark(app).map_or(TRIES, |p| std::fs::read_to_string(p).map_or(0, |s| s.trim().parse().unwrap_or(TRIES)))
}
/// false — записать не вышло: тогда не показываем, иначе показали бы снова и снова
fn save(app: &AppHandle, n: u8) -> bool {
    let Some(p) = mark(app) else { return false };
    if let Some(dir) = p.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    std::fs::write(p, n.to_string()).is_ok()
}

/// Пора ли: игра идёт достаточно долго и праздники не кончились
fn due(now: i64, game: Option<u64>) -> bool {
    now < END && game.is_some_and(|s| s >= AFTER)
}

pub fn start(app: &AppHandle) {
    if crate::events::now() >= END || tries(app) >= TRIES {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        // Хелпер мог запуститься посреди игры (например, обновился) — даём игроку минуту
        std::thread::sleep(Duration::from_secs(8));
        let mut n = tries(&app);
        while crate::events::now() < END && n < TRIES {
            std::thread::sleep(Duration::from_secs(3));
            if !can_show(&app) || !due(crate::events::now(), Some(AFTER)) {
                continue;
            }
            n += 1;
            if !save(&app, n) {
                return;
            }
            if show(&app) {
                save(&app, TRIES);
                return;
            }
            // Свернул игру или окно не загрузилось — попробуем позже
            std::thread::sleep(Duration::from_secs(60));
        }
    });
}

/// Игрок в игре, её окно видно (не полный экран), и сейчас нет другой карточки сверху
fn can_show(app: &AppHandle) -> bool {
    true && !app.get_webview_window("notice").is_some_and(|w| w.is_visible().unwrap_or(false))
}

fn window(app: &AppHandle) -> Option<WebviewWindow> {
    // Размер монитора — сразу странице: окно встаёт на место чуть позже, чем она начинает считать
    let size = app.get_webview_window("main").and_then(|m| crate::pins::game_monitor(&m)).map(|m| *m.size())?;
    let w = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("newyear.html".into()))
        .title("NOVA HELPER — с Новым годом")
        .initialization_script(format!("window.__size=[{},{}]", size.width, size.height))
        .transparent(true)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .focused(false)
        .focusable(false)
        .visible(false)
        .build()
        .ok()?;
    let _ = w.set_ignore_cursor_events(true);
    crate::pins::cover(&w);
    Some(w)
}

/// Показать целиком. false — не вышло или игрок почти сразу ушёл из игры
fn show(app: &AppHandle) -> bool {
    STAGE.store(1, Ordering::Relaxed);
    let Some(w) = window(app) else { return false };
    let wait = |stage: u8, secs: u64| {
        for _ in 0..secs * 20 {
            if STAGE.load(Ordering::Relaxed) >= stage {
                return true;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        false
    };
    // Пока грузилось, игрок мог свернуть игру
    let mut shown = Duration::ZERO;
    if wait(2, 15) && can_show(app) {
        crate::pins::raise_window(&w);
        STAGE.store(3, Ordering::Relaxed);
        if wait(4, 3) {
            let began = std::time::Instant::now();
            while began.elapsed() < SHOW  {
                std::thread::sleep(Duration::from_millis(200));
            }
            shown = began.elapsed();
        }
    }
    if shown > Duration::ZERO && shown < SHOW {
        crate::events::hush();
    }
    crate::pins::hide_window(&w);
    let _ = w.destroy();
    let _ = std::fs::write(std::env::temp_dir().join("ny.txt"), format!("stage {} shown {:?}", STAGE.load(Ordering::Relaxed), shown));
    STAGE.store(0, Ordering::Relaxed);
    shown >= ENOUGH
}

/// Картинка готова. Ждёт, пока окно покажут: true — начинать
#[tauri::command]
pub async fn newyear_ready() -> bool {
    STAGE.store(2, Ordering::Relaxed);
    for _ in 0..60 {
        if STAGE.load(Ordering::Relaxed) == 3 {
            return true;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    false
}

/// Первый кадр на экране — отсюда звук, чтобы он совпал с картинкой
#[tauri::command]
pub fn newyear_shown() {
    if STAGE.compare_exchange(3, 4, Ordering::Relaxed, Ordering::Relaxed).is_ok() && crate::events::sound_on() {
        crate::events::play(WAV);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn через_двадцать_минут_и_только_в_праздники() {
        assert!(!due(END - 1, None));
        assert!(!due(END - 1, Some(AFTER - 1)));
        assert!(due(END - 1, Some(AFTER)));
        assert!(!due(END, Some(AFTER)));
    }

    #[test]
    fn конец_праздников_в_полночь_по_москве() {
        // 20 818 дней с 1970 года — 31.12.2026
        assert_eq!(END, (20_818 + 8) * 86_400 - 3 * 3600);
    }

    #[test]
    fn звук_читается() {
        assert_eq!(&WAV[..4], b"RIFF");
        assert_eq!(&WAV[36..40], b"data");
    }
}
