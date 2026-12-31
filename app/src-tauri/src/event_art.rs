//! Свои картинки к напоминаниям. Картинка — чужой файл, поэтому:
//! - путь выбирает только игрок в окне Windows, страница не может попросить прочитать файл сама;
//! - берём только PNG и JPG и узнаём их по содержимому, а не по названию;
//! - размеры читаем из заголовка до распаковки: маленький файл не развернётся в гигабайты памяти;
//! - сохраняем не сам файл, а перерисованную страницей копию — без геометки и всего, что было спрятано внутри;
//! - имя файла — только наш номер, чужие пути в него не попадут.
//! В коды, которыми делятся, картинки не попадают.

use base64::{engine::general_purpose::STANDARD, Engine};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const MAX_FILE: u64 = 15 * 1024 * 1024;
const MAX_SIDE: u32 = 10_000;
const MAX_PIXELS: u64 = 40_000_000;
/// Перерисованная копия: до 1440 точек по длинной стороне
const MAX_COPY: usize = 900 * 1024;

#[derive(Debug, PartialEq, Clone, Copy)]
enum Kind {
    Png,
    Jpeg,
}

/// Вид и размер картинки по её заголовку. Не PNG и не JPG или заголовок битый — None
fn probe(b: &[u8]) -> Option<(Kind, u32, u32)> {
    if b.starts_with(b"\x89PNG\r\n\x1a\n") {
        let h = b.get(8..24)?;
        (&h[4..8] == b"IHDR").then_some(())?;
        let n = |i: usize| u32::from_be_bytes([h[i], h[i + 1], h[i + 2], h[i + 3]]);
        return Some((Kind::Png, n(8), n(12)));
    }
    if !b.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return None;
    }
    let mut i = 2;
    loop {
        if *b.get(i)? != 0xFF {
            return None;
        }
        let m = *b.get(i + 1)?;
        if m == 0xFF {
            i += 1; // заполнитель
            continue;
        }
        // Метки без длины
        if m == 0x01 || (0xD0..=0xD7).contains(&m) {
            i += 2;
            continue;
        }
        let len = usize::from(u16::from_be_bytes([*b.get(i + 2)?, *b.get(i + 3)?]));
        if len < 2 {
            return None;
        }
        if (0xC0..=0xCF).contains(&m) && !matches!(m, 0xC4 | 0xC8 | 0xCC) {
            let s = b.get(i + 5..i + 9)?;
            return Some((Kind::Jpeg, u32::from(u16::from_be_bytes([s[2], s[3]])), u32::from(u16::from_be_bytes([s[0], s[1]]))));
        }
        // Дошли до самих точек, а размера не было
        if m == 0xDA || m == 0xD9 {
            return None;
        }
        i += 2 + len;
    }
}

fn check(b: &[u8]) -> Result<Kind, String> {
    let (kind, w, h) = probe(b).ok_or("Это не PNG и не JPG. Выберите другую картинку")?;
    if w == 0 || h == 0 || w > MAX_SIDE || h > MAX_SIDE || u64::from(w) * u64::from(h) > MAX_PIXELS {
        return Err(format!("Картинка слишком большая: {w}×{h}. Подойдёт до 40 мегапикселей"));
    }
    Ok(kind)
}

/// Номер картинки — как его выдаёт crypto.randomUUID. Ничего другого в имя файла не пускаем
fn good_id(id: &str) -> bool {
    id.len() == 36 && id.bytes().enumerate().all(|(i, c)| if matches!(i, 8 | 13 | 18 | 23) { c == b'-' } else { c.is_ascii_hexdigit() })
}

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_config_dir().map(|d| d.join("event-art")).map_err(|e| e.to_string())
}

fn file(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    if !good_id(id) {
        return Err("Неизвестная картинка".into());
    }
    Ok(dir(app)?.join(format!("{}.jpg", id.to_ascii_lowercase())))
}

/// Окно Windows «выбрать картинку». None — игрок передумал
#[tauri::command]
pub async fn event_art_pick(window: tauri::WebviewWindow) -> Result<Option<String>, String> {
    let owner = owner(&window);
    let (tx, rx) = std::sync::mpsc::channel();
    // Своему окну Windows нужен свой поток: главный на это время не занимаем
    std::thread::spawn(move || {
        let _ = tx.send(pick(owner));
    });
    let path = tauri::async_runtime::spawn_blocking(move || rx.recv()).await.map_err(|e| e.to_string())?.map_err(|e| e.to_string())??;
    let Some(path) = path else { return Ok(None) };
    let size = std::fs::metadata(&path).map_err(|_| "Не удалось открыть картинку")?.len();
    if size > MAX_FILE {
        return Err("Файл больше 15 МБ. Выберите картинку поменьше".into());
    }
    let bytes = std::fs::read(&path).map_err(|_| "Не удалось открыть картинку")?;
    let ty = match check(&bytes)? {
        Kind::Png => "png",
        Kind::Jpeg => "jpeg",
    };
    Ok(Some(format!("data:image/{ty};base64,{}", STANDARD.encode(&bytes))))
}

/// Сохранить перерисованную копию
#[tauri::command]
pub fn event_art_save(app: AppHandle, id: String, data: String) -> Result<(), String> {
    let p = file(&app, &id)?;
    let b64 = data.strip_prefix("data:image/jpeg;base64,").ok_or("Картинка не прочиталась")?;
    if b64.len() > MAX_COPY * 4 / 3 + 4 {
        return Err("Картинка слишком большая".into());
    }
    let bytes = STANDARD.decode(b64).map_err(|_| "Картинка не прочиталась")?;
    if check(&bytes)? != Kind::Jpeg {
        return Err("Картинка не прочиталась".into());
    }
    std::fs::create_dir_all(dir(&app)?).map_err(|e| e.to_string())?;
    let tmp = p.with_extension("tmp");
    std::fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn event_art_load(app: AppHandle, id: String) -> Result<String, String> {
    let bytes = std::fs::read(file(&app, &id)?).map_err(|_| "Картинки нет")?;
    // Файл в папке могли подменить
    if bytes.len() > MAX_COPY || check(&bytes)? != Kind::Jpeg {
        return Err("Картинка повреждена".into());
    }
    Ok(format!("data:image/jpeg;base64,{}", STANDARD.encode(bytes)))
}

/// При запуске: убрать картинки, которые больше ни у какого напоминания не стоят
pub fn tidy(app: &AppHandle, used: &[String]) {
    let Ok(d) = dir(app) else { return };
    for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        let id = name.split('.').next().unwrap_or("");
        // Только свои файлы: постороннее в папке не трогаем
        if good_id(id) && !used.iter().any(|u| u.eq_ignore_ascii_case(id)) {
            let _ = std::fs::remove_file(e.path());
        }
    }
}

#[cfg(windows)]
fn owner(w: &tauri::WebviewWindow) -> isize {
    w.hwnd().map_or(0, |h| h.0 as isize)
}
#[cfg(not(windows))]
fn owner(_w: &tauri::WebviewWindow) -> isize {
    0
}

#[cfg(windows)]
fn pick(owner: isize) -> Result<Option<PathBuf>, String> {
    use windows::core::w;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Shell::Common::COMDLG_FILTERSPEC;
    use windows::Win32::UI::Shell::{FileOpenDialog, IFileOpenDialog, FOS_FILEMUSTEXIST, FOS_FORCEFILESYSTEM, SIGDN_FILESYSPATH};
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok().map_err(|e| e.message())?;
        let r = (|| -> windows::core::Result<Option<PathBuf>> {
            let d: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
            d.SetTitle(w!("Картинка для напоминания"))?;
            d.SetFileTypes(&[COMDLG_FILTERSPEC { pszName: w!("Картинки PNG и JPG"), pszSpec: w!("*.png;*.jpg;*.jpeg") }])?;
            d.SetOptions(d.GetOptions()? | FOS_FORCEFILESYSTEM | FOS_FILEMUSTEXIST)?;
            // «Отмена» приходит как ошибка — это не сбой
            if d.Show(Some(HWND(owner as *mut core::ffi::c_void))).is_err() {
                return Ok(None);
            }
            let name = d.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
            let path = name.to_string().ok().map(PathBuf::from);
            CoTaskMemFree(Some(name.0 as *const core::ffi::c_void));
            Ok(path)
        })();
        CoUninitialize();
        r.map_err(|e| e.message())
    }
}
#[cfg(not(windows))]
fn pick(_owner: isize) -> Result<Option<PathBuf>, String> {
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png(w: u32, h: u32) -> Vec<u8> {
        let mut b = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".to_vec();
        b.extend(w.to_be_bytes());
        b.extend(h.to_be_bytes());
        b.extend([8, 6, 0, 0, 0]);
        b
    }
    fn jpg(w: u16, h: u16) -> Vec<u8> {
        let mut b = vec![0xFF, 0xD8, 0xFF, 0xE1, 0, 6, 1, 2, 3, 4, 0xFF, 0xC2, 0, 17, 8];
        b.extend(h.to_be_bytes());
        b.extend(w.to_be_bytes());
        b.extend([3; 12]);
        b
    }

    #[test]
    fn узнаёт_по_содержимому() {
        assert_eq!(probe(&png(1920, 1080)), Some((Kind::Png, 1920, 1080)));
        assert_eq!(probe(&jpg(1920, 1080)), Some((Kind::Jpeg, 1920, 1080)));
        for bad in [&b"MZ\x90\0 program"[..], b"<svg onload=alert(1)>", b"GIF89a", b"RIFF....WEBP", b"", b"\x89PNG", b"%PDF-1.7", &[0xFF, 0xD8, 0xFF]] {
            assert!(check(bad).is_err());
        }
    }
    #[test]
    fn бомбы_не_проходят() {
        assert!(check(&png(60_000, 60_000)).is_err());
        assert!(check(&png(9_000, 9_000)).is_err());
        assert!(check(&png(0, 100)).is_err());
        assert!(check(&jpg(65_535, 65_535)).is_err());
        assert!(check(&png(3840, 2160)).is_ok());
    }
    #[test]
    fn битые_заголовки_не_роняют_программу() {
        for full in [png(100, 100), jpg(100, 100)] {
            for n in 0..full.len() {
                let _ = probe(&full[..n]);
                let mut x = full.clone();
                x[n] = 0xFF;
                let _ = probe(&x);
                x[n] = 0;
                let _ = probe(&x);
            }
        }
    }
    #[test]
    fn имя_файла_только_номер() {
        assert!(good_id("7b2845b1-083e-428a-8750-3981a6022b36"));
        for bad in ["", "..", "../../settings", "7b2845b1-083e-428a-8750-3981a6022b3/", "C:\\Windows\\system32\\drivers\\etc\\ho", "7b2845b1/083e-428a-8750-3981a6022b36", "7b2845b1-083e-428a-8750-3981a6022b36.exe"] {
            assert!(!good_id(bad), "{bad}");
        }
    }
}
