//! Вики NOVA (статьи wiki.nova-rp.com): подписанный манифест в ветке data → один файл со всеми статьями.
//! Файл проверяется по SHA-256 из подписанного манифеста, поэтому подменить статьи нельзя.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{fs, path::PathBuf};
use tauri::{AppHandle, Manager};

use crate::sync::{fetch, fetch_from, verify_manifest};

#[derive(Deserialize)]
struct Signed {
    manifest: String,
    signature: String,
}

#[derive(Deserialize, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct WikiManifest {
    version: String,
    path: String,
    sha256: String,
    count: u32,
    /// Справочник (предметы, транспорт, каталоги) — отдельный файл, есть в манифестах с 11.12.2026
    #[serde(default, skip_serializing_if = "Option::is_none")]
    catalog: Option<FilePart>,
}

#[derive(Deserialize, Serialize, Clone, PartialEq)]
struct FilePart {
    path: String,
    sha256: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WikiSync {
    /// upToDate | updated
    status: String,
    version: String,
    count: u32,
}

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("wiki"))
}

fn sha(b: &[u8]) -> String {
    Sha256::digest(b).iter().map(|x| format!("{x:02x}")).collect()
}

fn local(dir: &std::path::Path) -> Option<WikiManifest> {
    serde_json::from_slice(&fs::read(dir.join("current.json")).ok()?).ok()
}

/// Статьи с диска (JSON как есть). Пусто, если вики ещё не скачана или файл испорчен.
#[tauri::command]
pub async fn wiki_load(app: AppHandle) -> Result<Option<String>, String> {
    let d = dir(&app)?;
    let Some(m) = local(&d) else { return Ok(None) };
    let Ok(bytes) = fs::read(d.join("wiki.json")) else { return Ok(None) };
    if sha(&bytes) != m.sha256 {
        let _ = fs::remove_file(d.join("current.json"));
        return Ok(None);
    }
    Ok(String::from_utf8(bytes).ok())
}

/// Проверить и при необходимости скачать новую версию вики
#[tauri::command]
pub async fn wiki_sync(app: AppHandle) -> Result<WikiSync, String> {
    let d = dir(&app)?;
    let (raw, mirror) = fetch("wiki/manifest.signed.json", 0).await?;
    let signed: Signed = serde_json::from_slice(&raw).map_err(|e| format!("Манифест вики не читается: {e}"))?;
    verify_manifest(signed.manifest.as_bytes(), &signed.signature)?;
    let remote: WikiManifest = serde_json::from_str(&signed.manifest).map_err(|e| e.to_string())?;
    let done = |status: &str| WikiSync { status: status.into(), version: remote.version.clone(), count: remote.count };

    let old = local(&d);
    let wiki_ok = old.as_ref().is_some_and(|l| l.sha256 == remote.sha256) && d.join("wiki.json").exists();
    let cat_ok = remote.catalog.is_none() || (old.as_ref().and_then(|l| l.catalog.as_ref()) == remote.catalog.as_ref() && d.join("catalog.json").exists());
    if wiki_ok && cat_ok {
        return Ok(done("upToDate"));
    }
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    if !wiki_ok {
        save(&d, "wiki.json", &remote.path, &remote.sha256, mirror).await?;
        // Статьи уже новые; справочник пока прежний — если он не скачается, статьи всё равно откроются
        let mid = WikiManifest { catalog: old.as_ref().and_then(|l| l.catalog.clone()), ..remote.clone() };
        fs::write(d.join("current.json"), serde_json::to_vec(&mid).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    }
    if let (false, Some(c)) = (cat_ok, &remote.catalog) {
        save(&d, "catalog.json", &c.path, &c.sha256, mirror).await?;
    }
    fs::write(d.join("current.json"), serde_json::to_vec(&remote).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    Ok(done("updated"))
}

/// Скачать файл, проверить SHA-256 из подписанного манифеста и записать (через временное имя —
/// оборванная запись не испортит рабочий файл)
async fn save(d: &std::path::Path, name: &str, path: &str, want: &str, mirror: usize) -> Result<(), String> {
    let (body, _) = fetch(path, mirror).await?;
    if sha(&body) != want {
        return Err("Файл вики пришёл повреждённым. Попробуйте позже.".into());
    }
    let tmp = d.join(format!("{name}.tmp"));
    fs::write(&tmp, &body).map_err(|e| e.to_string())?;
    fs::rename(&tmp, d.join(name)).map_err(|e| e.to_string())
}

/// Справочник с диска (JSON как есть). Пусто, если ещё не скачан или файл испорчен.
#[tauri::command]
pub async fn wiki_catalog_load(app: AppHandle) -> Result<Option<String>, String> {
    let d = dir(&app)?;
    let Some(c) = local(&d).and_then(|m| m.catalog) else { return Ok(None) };
    let Ok(bytes) = fs::read(d.join("catalog.json")) else { return Ok(None) };
    if sha(&bytes) != c.sha256 {
        let _ = fs::remove_file(d.join("catalog.json"));
        return Ok(None);
    }
    Ok(String::from_utf8(bytes).ok())
}

/// Ветка houses — отдельная: её каждый раз перезаписывают, чтобы не копить историю владельцев
const HOUSES: [&str; 2] = [
    "https://raw.githubusercontent.com/MRFUNFOX/NOVA-HELPER/houses/",
    "https://cdn.jsdelivr.net/gh/MRFUNFOX/NOVA-HELPER@houses/",
];

/// Список недвижимости: подписанный файл на каждый сервер в ветке houses, обновляется раз в 30 минут.
/// Нет сети или подпись не сошлась — отдаём последний сохранённый (в нём своё время обновления).
#[tauri::command]
pub async fn houses_load(app: AppHandle, server: u32) -> Result<String, String> {
    let d = dir(&app)?;
    let file = d.join(format!("houses-{server}.signed.json"));
    let open = |raw: &[u8]| -> Result<String, String> {
        let s: Signed = serde_json::from_slice(raw).map_err(|e| format!("Список недвижимости не читается: {e}"))?;
        verify_manifest(s.manifest.as_bytes(), &s.signature)?;
        Ok(s.manifest)
    };
    let fresh = match fetch_from(&HOUSES, &format!("houses-{server}.signed.json"), 0).await {
        Ok((raw, _)) => open(&raw).map(|m| (m, raw)),
        Err(e) => Err(e),
    };
    match fresh {
        Ok((m, raw)) => {
            let _ = fs::create_dir_all(&d);
            let tmp = d.join("houses.tmp");
            if fs::write(&tmp, &raw).is_ok() {
                let _ = fs::rename(&tmp, &file);
            }
            Ok(m)
        }
        Err(e) => fs::read(&file).ok().and_then(|raw| open(&raw).ok()).ok_or(e),
    }
}
