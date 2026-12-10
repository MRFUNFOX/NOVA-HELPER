//! Вики NOVA (статьи wiki.nova-rp.com): подписанный манифест в ветке data → один файл со всеми статьями.
//! Файл проверяется по SHA-256 из подписанного манифеста, поэтому подменить статьи нельзя.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{fs, path::PathBuf};
use tauri::{AppHandle, Manager};

use crate::sync::{fetch, verify_manifest};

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
pub fn wiki_load(app: AppHandle) -> Result<Option<String>, String> {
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

    if local(&d).is_some_and(|l| l.sha256 == remote.sha256) && d.join("wiki.json").exists() {
        return Ok(done("upToDate"));
    }
    let (body, _) = fetch(&remote.path, mirror).await?;
    if sha(&body) != remote.sha256 {
        return Err("Файл вики пришёл повреждённым. Попробуйте позже.".into());
    }
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    // Сначала файл во временное имя, потом замена — оборванная запись не испортит рабочий файл
    let tmp = d.join("wiki.json.tmp");
    fs::write(&tmp, &body).map_err(|e| e.to_string())?;
    fs::rename(&tmp, d.join("wiki.json")).map_err(|e| e.to_string())?;
    fs::write(d.join("current.json"), serde_json::to_vec(&remote).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    Ok(done("updated"))
}
