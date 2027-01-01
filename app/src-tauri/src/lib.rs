mod ads;
mod ai;
mod ask;
mod game;
mod events;
mod gamemenu;
mod stats;
mod overlay;
mod pins;

static MAIN_THREAD: std::sync::OnceLock<std::thread::ThreadId> = std::sync::OnceLock::new();

/// Сделать в главном потоке: окна и клавиши меняются только там. Из фонового потока — не ждём результата,
/// чтобы фоновый поток никогда не стоял в ожидании главного (так программа однажды перестала закрываться, 16.12.2026)
pub fn on_main(app: &AppHandle, f: impl FnOnce(&AppHandle) + Send + 'static) {
    if MAIN_THREAD.get() == Some(&std::thread::current().id()) {
        f(app);
        return;
    }
    let a = app.clone();
    let _ = app.run_on_main_thread(move || f(&a));
}
mod hotkeys;
mod hotkeys_core;
mod rec_audio;
mod rec_core;
mod rec2_core;
#[cfg_attr(not(windows), allow(dead_code))]
mod rec_mp4;
#[cfg(windows)]
mod rec2;
mod recorder;
mod settings;
mod sync;
mod update;
mod names;
mod newyear;
mod notice;
mod voice;
mod wiki;

use overlay::OverlayState;
use settings::Settings;
use sync::SyncState;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WindowEvent,
};

/// Клавиша вызова меню сейчас работает (зарегистрирована). Нет — её заняла другая программа:
/// Центр показывает это на главной, а не молчит (проверка 10.12.2026).
static HOTKEY_OK: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(true);

/// Назначить клавишу вызова меню (любая клавиша, сочетание или кнопка мыши — см. hotkeys.rs)
fn register_hotkey(app: &AppHandle, hotkey: &str) -> Result<(), String> {
    let r = hotkeys::bind(app, "menu", hotkey, |app, pressed| {
        if pressed {
            overlay::toggle(app);
        }
    })
    .map(|_| ());
    HOTKEY_OK.store(r.is_ok(), std::sync::atomic::Ordering::Relaxed);
    let _ = app.emit("hotkey-status", r.is_ok());
    r
}

/// Работает ли клавиша вызова меню
#[tauri::command]
fn hotkey_status() -> bool {
    HOTKEY_OK.load(std::sync::atomic::Ordering::Relaxed)
}

/// Кнопка «Меню игры» в Центре: открыть то же меню, что по клавише в игре, поверх экрана
#[tauri::command]
fn game_menu_open(app: AppHandle) {
    gamemenu::show(&app);
}

/// Отчёт экзамена помощника — файлом на рабочий стол (или в «Документы»), чтобы разработчик прислал его Claude
#[tauri::command]
fn save_exam_report(app: AppHandle, name: String, text: String) -> Result<String, String> {
    let dir = app.path().desktop_dir().or_else(|_| app.path().document_dir()).map_err(|e| e.to_string())?;
    let safe: String = name.chars().filter(|c| c.is_alphanumeric() || "-_. ".contains(*c)).collect();
    let path = dir.join(if safe.trim().is_empty() { "nova-exam.json".to_string() } else { safe });
    std::fs::write(&path, text).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

#[tauri::command]
fn get_settings(app: AppHandle) -> Settings {
    settings::load(&app)
}

#[tauri::command]
fn save_settings(app: AppHandle, new: Settings) -> Result<Settings, String> {
    let old = settings::load(&app);
    // Клавишу меняем через set_hotkey; здесь сохраняем остальное, не трогая геометрию окна
    let merged = Settings { hotkey: old.hotkey.clone(), editor_hotkey: old.editor_hotkey.clone(), hide_hotkey: old.hide_hotkey.clone(), window: old.window.clone(), hint_pos: old.hint_pos,
        ask_hotkey: old.ask_hotkey.clone(), ask_on: old.ask_on, ask_layout: old.ask_layout, ..new };
    settings::save(&app, &merged)?;
    let _ = app.emit("settings-changed", merged.clone());
    // Режим разработчика включили или выключили — меню поверх игры появляется или пропадает
    if old.dev_mode != merged.dev_mode {
        gamemenu::prepare(&app);
    }
    Ok(merged)
}

/// Сменить клавишу вызова. Старая остаётся, если новую поставить нельзя.
#[tauri::command]
fn set_hotkey(app: AppHandle, hotkey: String) -> Result<Settings, String> {
    let mut s = settings::load(&app);
    if s.hotkey == hotkey {
        return Ok(s);
    }
    hotkeys::check(&app, &hotkey, "menu")?;
    if let Err(e) = register_hotkey(&app, &hotkey) {
        let _ = register_hotkey(&app, &s.hotkey);
        return Err(e);
    }
    s.hotkey = hotkey;
    settings::save(&app, &s)?;
    let _ = app.emit("settings-changed", s.clone());
    Ok(s)
}

/// Крестик Центра: всегда в трей (решение владельца 10.12.2026, «как у NVIDIA»). Выход — из меню значка.
#[tauri::command]
fn hide_main(app: AppHandle) {
    overlay::hide_main(&app);
}

#[tauri::command]
fn minimize_main(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.minimize();
        let prev = app.state::<OverlayState>().previous.swap(0, std::sync::atomic::Ordering::Relaxed);
        let _ = prev; // фокус Windows вернёт сам при сворачивании
    }
}

#[tauri::command]
fn finish_first_run(app: AppHandle) -> Result<(), String> {
    let mut s = settings::load(&app);
    s.first_run_done = true;
    settings::save(&app, &s)
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// Окно создано с прозрачным фоном (режим разработчика при запуске) — можно двигать ползунок прозрачности
static GLASS: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[tauri::command]
fn window_glass() -> bool {
    GLASS.load(std::sync::atomic::Ordering::Relaxed)
}

#[tauri::command]
fn app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

/// Значок у часов — картинка ровно того размера, что рисует Windows (16 px при 100 %, 24 при 150 %…).
/// Раньше брался значок окна (32–64 px), и Windows уменьшала его — звезда расплывалась (10.12.2026).
fn tray_icon(app: &AppHandle) -> tauri::image::Image<'static> {
    #[cfg(windows)]
    {
        use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSMICON};
        let n = match unsafe { GetSystemMetrics(SM_CXSMICON) } { n if n > 0 => n as u32, _ => 16 };
        if let Ok(img) = tauri::image::Image::from_icon_resource(32512u16, n, n) {
            return img;
        }
    }
    app.default_window_icon().cloned().expect("иконка программы").to_owned()
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Открыть Центр", true, None::<&str>)?;
    let game = MenuItem::with_id(app, "game", "Меню игры", true, None::<&str>)?;
    let check = MenuItem::with_id(app, "check", "Проверить обновление правил", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Выход", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &game, &check, &quit])?;
    TrayIconBuilder::with_id("main")
        .tooltip("NOVA HELPER")
        .icon(tray_icon(app))
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id.as_ref() {
            "open" => overlay::show_main(app),
            "game" => gamemenu::show(app),
            "check" => {
                overlay::show_main(app);
                let _ = app.emit("check-updates", ());
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            // Значок у часов всегда открывает Центр (решение владельца 10.12.2026)
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                overlay::show_main(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Второй запуск программы просто открывает уже работающую
        // Второй запуск (ярлык, «Пуск») всегда открывает Центр. Раньше при открытой игре окно не появлялось
        // вовсе — игроки думали, что программа не запустилась (проверка 10.12.2026).
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            overlay::show_main(app);
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .manage(OverlayState::default())
        .manage(SyncState::default())
        .manage(voice::VoiceState::default())
        .invoke_handler(tauri::generate_handler![
            sync::db_load,
            sync::db_version,
            sync::db_check,
            sync::db_update,
            wiki::wiki_load,
            wiki::wiki_sync,
            wiki::wiki_catalog_load,
            wiki::houses_load,
            get_settings,
            save_settings,
            set_hotkey,
            hotkeys::hotkeys_pause,
            hide_main,
            minimize_main,
            finish_first_run,
            quit_app,
            app_version,
            hotkey_status,
            game_menu_open,
            notice::notice_show,
            notice::notice_ready,
            events::events_get,
            events::events_save,
            events::events_example,
            events::events_shown,
            events::events_sound,
            events::events_schedule,
            newyear::newyear_ready,
            newyear::newyear_shown,
            update::update_check,
            update::update_install,
            names::name_count,
            voice::voice_status,
            voice::voice_install,
            voice::voice_remove,
            voice::voice_start,
            voice::voice_stop,
            voice::voice_cancel,
            window_glass,
            ai::ai_status,
            ai::ai_set_key,
            ai::ai_clear_key,
            ai::ai_use,
            stats::stat,
            pins::pins_get,
            pins::pins_set,
            pins::pins_layout,
            pins::pins_remove,
            pins::pins_editor,
            pins::pins_sync,
            game::game_state,
            save_exam_report,
            ads::ads_image,
            ads::ads_save,
            ads::ads_reveal,
            gamemenu::game_menu_layout,
            gamemenu::game_menu_save,
            gamemenu::game_menu_hide,
            pins::set_editor_hotkey,
            pins::set_hide_hotkey,
            overlay::hint_move,
            ai::ai_complete,
            ai::ai_chat,
            ask::ask_show,
            ask::ask_hide,
            ask::ask_paused,
            ask::ask_size,
            ask::ask_layout,
            ask::ask_layout_save,
            ask::set_ask_hotkey,
            ask::set_ask_on,
            recorder::rec_state,
            recorder::rec_install,
            recorder::rec_remove,
            recorder::rec_allow,
            recorder::rec_devices,
            recorder::rec_save_settings,
            recorder::rec_action,
            recorder::rec_set_key,
            recorder::rec_open,
            recorder::rec_thumb,
        ])
        .setup(|app| {
            let _ = MAIN_THREAD.set(std::thread::current().id());
            let handle = app.handle().clone();
            let mut s = settings::load(&handle);
            if settings::restore_keys(&mut s) {
                let _ = settings::save(&handle, &s);
            }
            if let Err(e) = register_hotkey(&handle, &s.hotkey) {
                eprintln!("{e}");
            }
            build_tray(&handle)?;
            // Главное окно создаём сами: с прозрачным фоном, когда открыты окна поверх игры
            // (ползунок прозрачности в заголовке программы).
            if let Some(cfg) = app.config().app.windows.iter().find(|w| w.label == "main") {
                // Прозрачное окно WebView2 рисуется заметно медленнее (дёрганая прокрутка и наведение в Центре,
                // 11.12.2026). Ползунок прозрачности остался только в старом окне, в Центре его нет — окно обычное
                let glass = false;
                let mut cfg = cfg.clone();
                cfg.transparent = glass;
                tauri::WebviewWindowBuilder::from_config(&handle, &cfg)?.build()?;
                GLASS.store(glass, std::sync::atomic::Ordering::Relaxed);
            }
            if let Some(win) = app.get_webview_window("main") {
                overlay::restore_geometry(&handle, &win);
                // Крестик системы (Alt+F4) тоже прячет в трей
                let h = handle.clone();
                win.on_window_event(move |e| {
                    if let WindowEvent::CloseRequested { api, .. } = e {
                        api.prevent_close();
                        overlay::hide_main(&h);
                    }
                });
            }
            // Закреплённые пункты (только в режиме разработчика, пока функция в работе)
            pins::sync(&handle);
            // Следим, в игре ли игрок (тоже пока только в режиме разработчика)
            game::watch(handle.clone());
            // Напоминания о мероприятиях
            events::start(&handle);
            // Новогоднее поздравление (по 7 января)
            newyear::start(&handle);
            // Плагин «Запись и откат»: клавиши и сторож, если установлен
            recorder::start(&handle);
            // Меню поверх игры создаётся, когда игрок заходит в GTA (game::watch → gamemenu::game_changed)
            // Автозапуск с Windows — тихо в трей (ждём игру); любой другой запуск — Центр
            let minimized = std::env::args().any(|a| a == "--minimized");
            if minimized && s.first_run_done {
                overlay::show_hint(&handle);
            } else if game::running_window().is_some() {
                // Игра уже открыта (обновились во время игры, поставили программу поверх игры): игру не трогаем —
                // Центр ждёт за ней, а сверху короткая строка, что программа работает
                overlay::show_main_quiet(&handle);
                overlay::show_hint(&handle);
                let h = handle.clone();
                let (text, first) = if s.first_run_done {
                    (format!("NOVA HELPER запущен · меню в игре — {}", s.hotkey), false)
                } else {
                    ("NOVA HELPER установлен · сверните игру, чтобы его настроить".to_string(), true)
                };
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(3));
                    notice::show(&h, &text, None, "check", if first { 12 } else { 8 });
                });
            } else {
                overlay::show_main(&handle);
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("ошибка запуска NOVA HELPER");
}
