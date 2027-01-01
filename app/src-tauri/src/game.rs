//! Где сейчас игрок: в GTA или в другой программе.
//!
//! Раз в 0,4 секунды смотрим, какое окно активно, и по имени его процесса узнаём игру
//! (GTA5.exe — так же запускается и через RAGE MP / alt:V; у FiveM — …GTAProcess.exe).
//! В игру ничего не встраиваем: это обычный вопрос к Windows «какое окно сейчас впереди».
//!
//! Пока функция в разработке, поведение меняется только в режиме разработчика:
//! - программа поверх всех окон только в игре, вне игры — обычное окно;
//! - закреплённые пункты видны только в игре, на мониторе с игрой;
//! - подсказка в углу экрана — только в игре, но там всегда (окно программы ложится поверх неё);
//! - игра в полноэкранном режиме → программа подскажет включить «Оконный без рамки».

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

/// Игрок в игре (активна GTA или наше окно, открытое поверх игры)
static IN_GAME: AtomicBool = AtomicBool::new(false);
/// Игра запущена в полноэкранном режиме (поверх неё ничего не видно)
static FULLSCREEN: AtomicBool = AtomicBool::new(false);
/// Окно игры: левый верхний угол и размер, пиксели экрана
static RECT: Mutex<Option<(i32, i32, i32, i32)>> = Mutex::new(None);

pub fn in_game() -> bool {
    IN_GAME.load(Ordering::Relaxed)
}

pub fn fullscreen() -> bool {
    FULLSCREEN.load(Ordering::Relaxed)
}

pub fn rect() -> Option<(i32, i32, i32, i32)> {
    *RECT.lock().unwrap()
}

/// Новое поведение (зависимость от игры) включено? Пока — только в режиме разработчика.
pub fn aware(app: &AppHandle) -> bool {
    crate::pins::enabled(app)
}

fn is_game_exe(path: &str) -> bool {
    let name = path.rsplit(['\\', '/']).next().unwrap_or(path).to_ascii_lowercase();
    name == "gta5.exe" || name == "gta5_enhanced.exe" || name.ends_with("gtaprocess.exe")
}

#[cfg(windows)]
mod win {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::{CloseHandle, HWND, RECT};
    use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
    use windows::Win32::UI::Shell::{SHQueryUserNotificationState, QUNS_RUNNING_D3D_FULL_SCREEN};
    use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId, IsIconic, IsWindowVisible};
    use windows::Win32::Foundation::LPARAM;
    use windows::core::BOOL;

    pub struct Fg {
        pub hwnd: isize,
        pub pid: u32,
    }

    pub fn foreground() -> Option<Fg> {
        unsafe {
            let h = GetForegroundWindow();
            if h.0.is_null() {
                return None;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(h, Some(&mut pid as *mut u32));
            Some(Fg { hwnd: h.0 as isize, pid })
        }
    }

    pub fn exe(pid: u32) -> Option<String> {
        unsafe {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let mut buf = [0u16; 520];
            let mut len = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
            let _ = CloseHandle(h);
            ok.then(|| String::from_utf16_lossy(&buf[..len as usize]))
        }
    }

    pub fn rect(hwnd: isize) -> Option<(i32, i32, i32, i32)> {
        unsafe {
            let h = HWND(hwnd as *mut core::ffi::c_void);
            if IsIconic(h).as_bool() {
                return None;
            }
            let mut r = RECT::default();
            GetWindowRect(h, &mut r).ok()?;
            Some((r.left, r.top, r.right - r.left, r.bottom - r.top))
        }
    }

    /// Окно запущенной игры (видимое и не свёрнутое), если есть. Перебираем окна верхнего уровня —
    /// это один вопрос к Windows, делаем его только при запуске программы и по клавише.
    pub fn find_game(is_game: fn(&str) -> bool, minimized: bool) -> Option<isize> {
        struct Ctx { is_game: fn(&str) -> bool, minimized: bool, found: isize, seen: Vec<(u32, bool)> }
        unsafe extern "system" fn each(h: HWND, lp: LPARAM) -> BOOL {
            let ctx = unsafe { &mut *(lp.0 as *mut Ctx) };
            unsafe {
                let iconic = IsIconic(h).as_bool();
                if !IsWindowVisible(h).as_bool() || (iconic && !ctx.minimized) {
                    return BOOL(1);
                }
                let mut r = RECT::default();
                // У свёрнутого окна размер условный — его не проверяем
                if !iconic && (GetWindowRect(h, &mut r).is_err() || r.right - r.left < 320 || r.bottom - r.top < 240) {
                    return BOOL(1);
                }
                let mut pid = 0u32;
                GetWindowThreadProcessId(h, Some(&mut pid as *mut u32));
                let game = match ctx.seen.iter().find(|(p, _)| *p == pid) {
                    Some(&(_, g)) => g,
                    None => {
                        let g = exe(pid).is_some_and(|p| (ctx.is_game)(&p));
                        ctx.seen.push((pid, g));
                        g
                    }
                };
                if game {
                    ctx.found = h.0 as isize;
                    return BOOL(0); // нашли — дальше не перебираем
                }
            }
            BOOL(1)
        }
        let mut ctx = Ctx { is_game, minimized, found: 0, seen: Vec::new() };
        unsafe {
            let _ = EnumWindows(Some(each), LPARAM(&mut ctx as *mut Ctx as isize));
        }
        (ctx.found != 0).then_some(ctx.found)
    }

    /// Сколько секунд работает программа, которой принадлежит окно
    pub fn age(hwnd: isize) -> Option<u64> {
        use windows::Win32::Foundation::FILETIME;
        use windows::Win32::System::SystemInformation::GetSystemTimeAsFileTime;
        use windows::Win32::System::Threading::GetProcessTimes;
        unsafe {
            let mut pid = 0u32;
            GetWindowThreadProcessId(HWND(hwnd as *mut core::ffi::c_void), Some(&mut pid as *mut u32));
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let (mut born, mut a, mut b, mut c) = (FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default());
            let ok = GetProcessTimes(h, &mut born, &mut a, &mut b, &mut c).is_ok();
            let _ = CloseHandle(h);
            let t = |f: FILETIME| (u64::from(f.dwHighDateTime) << 32) | u64::from(f.dwLowDateTime);
            // Единица — 100 наносекунд
            ok.then(|| t(GetSystemTimeAsFileTime()).saturating_sub(t(born)) / 10_000_000)
        }
    }

    /// Активное приложение работает в исключительном полноэкранном режиме (Direct3D)
    pub fn exclusive_fullscreen() -> bool {
        unsafe { SHQueryUserNotificationState().map(|s| s == QUNS_RUNNING_D3D_FULL_SCREEN).unwrap_or(false) }
    }
}

#[cfg(not(windows))]
mod win {
    pub struct Fg {
        pub hwnd: isize,
        pub pid: u32,
    }
    pub fn foreground() -> Option<Fg> { None }
    pub fn exe(_pid: u32) -> Option<String> { None }
    pub fn rect(_hwnd: isize) -> Option<(i32, i32, i32, i32)> { None }
    pub fn exclusive_fullscreen() -> bool { false }
    pub fn age(_hwnd: isize) -> Option<u64> { None }
    pub fn find_game(_is_game: fn(&str) -> bool, _minimized: bool) -> Option<isize> { None }
}

/// Запущена ли игра в окне (не свёрнута) — тогда при запуске программы не открываем большое окно,
/// а клавиша сразу ведёт в меню поверх игры. Возвращает окно игры.
pub fn running_window() -> Option<isize> {
    win::find_game(is_game_exe, false)
}

/// Сколько секунд назад запустили игру (окно видимо и не свёрнуто)
pub fn running_secs() -> Option<u64> {
    win::age(running_window()?)
}

/// Игра запущена (и свёрнутая тоже) — для главной Центра: «Игра найдена» или «Ждём игру».
/// Игры нет — забываем и про полный экран, иначе Центр помнил бы его до следующего запуска игры.
pub fn running() -> bool {
    let on = win::find_game(is_game_exe, true).is_some();
    if !on {
        FULLSCREEN.store(false, Ordering::Relaxed);
    }
    on
}

/// Перейти в игру: сразу считаем, что игрок в игре (не ждать 0,4 с наблюдателя), и готовим окна поверх игры.
/// `hwnd` — окно игры из `running_window`; его активирует вызывающий.
pub fn enter(app: &AppHandle, hwnd: isize) {
    *RECT.lock().unwrap() = win::rect(hwnd).or(rect());
    if !IN_GAME.swap(true, Ordering::Relaxed) {
        apply(app);
    }
}

/// Запустить наблюдение за активным окном
pub fn watch(app: AppHandle) {
    std::thread::spawn(move || {
        let own = std::process::id();
        // Последний проверенный процесс — чтобы не открывать его каждые 0,4 секунды
        let mut cache: (u32, bool) = (0, false);
        let mut tick: u32 = 0;
        loop {
            std::thread::sleep(Duration::from_millis(400));
            if !aware(&app) {
                if IN_GAME.swap(false, Ordering::Relaxed) {
                    crate::on_main(&app, apply);
                }
                continue;
            }
            let Some(fg) = win::foreground() else { continue };
            let game = if fg.pid == own {
                None // наше окно впереди — состояние не меняем (открыли программу поверх игры)
            } else {
                if cache.0 != fg.pid {
                    cache = (fg.pid, win::exe(fg.pid).is_some_and(|p| is_game_exe(&p)));
                }
                Some(cache.1)
            };
            let Some(is_game) = game else { continue };
            if is_game {
                *RECT.lock().unwrap() = win::rect(fg.hwnd).or(rect());
                let fs = win::exclusive_fullscreen();
                if fs && !FULLSCREEN.swap(true, Ordering::Relaxed) {
                    let _ = app.emit("game-fullscreen", true);
                } else if !fs && FULLSCREEN.swap(false, Ordering::Relaxed) {
                    let _ = app.emit("game-fullscreen", false);
                }
            }
            if IN_GAME.swap(is_game, Ordering::Relaxed) != is_game {
                // Окна и клавиши — в главном потоке (см. on_main)
                crate::on_main(&app, apply);
            } else if is_game {
                // В игре раз в ~2 с проверяем, что закреплённые окна и подсказка не ушли под игру
                tick = tick.wrapping_add(1);
                if tick % 5 == 0 {
                    crate::on_main(&app, crate::pins::raise_overlays);
                }
            }
        }
    });
}

/// Игрок вошёл в игру или вышел из неё: поверх ли программа, видны ли окна и подсказка
fn apply(app: &AppHandle) {
    let game = in_game();
    // Открытый Центр не выталкиваем поверх игры, когда игрок в неё вернулся: «поверх всех» он станет,
    // когда игрок сам его откроет (show_main). Иначе окно, открытое за игрой, вылезало бы на неё
    // Центр отдельно от игры (второй монитор): никогда не «поверх всех», чтобы не лезть на игру
    if crate::settings::load(app).center_apart {
        if let Some(m) = app.get_webview_window("main") {
            let _ = m.set_always_on_top(false);
        }
    } else if let Some(m) = app.get_webview_window("main").filter(|m| !(game && m.is_visible().unwrap_or(false))) {
        let _ = m.set_always_on_top(game || !aware(app));
    }
    // Ушли из игры — меню поверх игры прячем; закреплённое вернётся, когда игрок вернётся
    crate::gamemenu::game_changed(app, game);
    crate::pins::sync(app);
    crate::ask::sync(app);
    crate::overlay::show_hint_if_hidden(app);
    let _ = app.emit("game-state", json_state());
}

fn json_state() -> serde_json::Value {
    serde_json::json!({ "inGame": in_game(), "fullscreen": fullscreen() })
}

/// Для окон программы. `running` — запущена ли игра вообще (перебор окон — только по запросу Центра)
#[tauri::command]
pub fn game_state() -> serde_json::Value {
    let running = running();
    serde_json::json!({ "inGame": in_game(), "fullscreen": fullscreen(), "running": running })
}

#[cfg(test)]
mod tests {
    #[test]
    fn game_exe() {
        assert!(super::is_game_exe(r"C:\Games\Grand Theft Auto V\GTA5.exe"));
        assert!(super::is_game_exe(r"D:\Steam\steamapps\common\Grand Theft Auto V Enhanced\GTA5_Enhanced.exe"));
        assert!(super::is_game_exe(r"C:\Users\a\AppData\Local\FiveM\FiveM.app\data\cache\subprocess\FiveM_b2944_GTAProcess.exe"));
        assert!(!super::is_game_exe(r"C:\Program Files\Discord\Discord.exe"));
        assert!(!super::is_game_exe(r"C:\RAGEMP\ragemp_v.exe"));
    }
}
