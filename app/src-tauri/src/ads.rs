//! Объявления: картинка баннера.
//! Картинки предметов берём с CDN NOVA через программу (в браузерной части их нельзя
//! «перерисовать» в PNG из-за правил CORS), готовый PNG сохраняем в «Загрузки».

use base64::Engine;
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

/// Только CDN картинок NOVA — команда не должна ходить куда попало
const CDN: &str = "https://ww-cdn.grandrp.site/images/";
const MAX_IMG: usize = 8 * 1024 * 1024;
const MAX_PNG: usize = 60 * 1024 * 1024;

/// Картинка предмета с CDN → data:URL
#[tauri::command]
pub async fn ads_image(url: String) -> Result<String, String> {
    if !url.starts_with(CDN) || url.contains("..") {
        return Err("Картинка не с CDN NOVA".into());
    }
    let http = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .user_agent(concat!("NOVA-HELPER/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| e.to_string())?;
    let r = http.get(&url).send().await.map_err(|e| e.to_string())?;
    if !r.status().is_success() {
        return Err(format!("CDN ответил {}", r.status()));
    }
    let ty = r.headers().get(reqwest::header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("image/png").to_string();
    if !ty.starts_with("image/") {
        return Err("Это не картинка".into());
    }
    let bytes = r.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() > MAX_IMG {
        return Err("Картинка слишком большая".into());
    }
    Ok(format!("data:{ty};base64,{}", base64::engine::general_purpose::STANDARD.encode(&bytes)))
}

/// Свободное имя файла: «NOVA объявление.png», «NOVA объявление (2).png»…
fn free_name(dir: &PathBuf, base: &str) -> PathBuf {
    let first = dir.join(format!("{base}.png"));
    if !first.exists() {
        return first;
    }
    (2..1000).map(|i| dir.join(format!("{base} ({i}).png"))).find(|p| !p.exists()).unwrap_or(first)
}

fn clean(name: &str) -> String {
    let s: String = name.chars().filter(|c| c.is_alphanumeric() || " -_".contains(*c)).collect();
    let s = s.trim().chars().take(60).collect::<String>();
    if s.is_empty() { "NOVA объявление".into() } else { s }
}

/// PNG (base64) → папка «Загрузки» (если её нет — рабочий стол). Возвращает путь.
#[tauri::command]
pub fn ads_save(app: AppHandle, name: String, png: String) -> Result<String, String> {
    let data = base64::engine::general_purpose::STANDARD.decode(png.trim_start_matches("data:image/png;base64,")).map_err(|e| e.to_string())?;
    if data.len() > MAX_PNG || !data.starts_with(b"\x89PNG") {
        return Err("Не получилось собрать картинку".into());
    }
    let dir = app.path().download_dir().or_else(|_| app.path().desktop_dir()).map_err(|e| e.to_string())?;
    let path = free_name(&dir, &clean(&name));
    std::fs::write(&path, data).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

/// Показать сохранённый файл в папке
#[tauri::command]
pub fn ads_reveal(app: AppHandle, path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    let dl = app.path().download_dir().ok();
    let desk = app.path().desktop_dir().ok();
    // Только наши файлы в «Загрузках» или на рабочем столе
    if !p.extension().is_some_and(|e| e == "png") || !(dl.is_some_and(|d| p.starts_with(d)) || desk.is_some_and(|d| p.starts_with(d))) {
        return Err("Не наш файл".into());
    }
    app.opener().reveal_item_in_dir(&p).map_err(|e| e.to_string())
}
