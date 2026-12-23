//! Анонимная статистика — только если игрок разрешил (настройка `analytics`).
//!
//! Свой сборщик на хостинге владельца (mihail.ee/stats). Уходит: случайный идентификатор установки,
//! случайный номер сеанса, версия программы, где игрок сейчас (в игре или в Центре), какими разделами
//! пользовался и короткие названия ошибок. Ник, аккаунт, ключи нейросетей и тексты вопросов не уходят;
//! IP-адрес сборщик не сохраняет — по нему один раз определяется регион.

use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::AppHandle;

const URL: &str = "https://mihail.ee/stats/ingest";
/// Отметка «я онлайн» — раз в минуту, вместе с накопившимися событиями
const BEAT: Duration = Duration::from_secs(60);

static QUEUE: Mutex<Vec<Value>> = Mutex::new(Vec::new());
/// (идентификатор установки, номер сеанса): сброс идентификатора начинает новый сеанс
static SESSION: Mutex<Option<(String, String)>> = Mutex::new(None);
static RUNNING: AtomicBool = AtomicBool::new(false);

fn short(v: &Value, max: usize) -> String {
    v.as_str().unwrap_or("").chars().filter(|c| !c.is_control()).take(max).collect::<String>().trim().to_string()
}

/// Событие программы → запись для сборщика. Остальные события больше не собираем.
fn convert(name: &str, props: &Value) -> Option<Value> {
    match name {
        "feature" => {
            let n = short(&props["name"], 60);
            (!n.is_empty()).then(|| json!({ "k": "f", "n": n }))
        }
        "error" => {
            let kind = short(&props["kind"], 30);
            let msg = short(&props["message"], 40);
            let n = if msg.is_empty() { kind } else { format!("{kind}: {msg}") };
            (!n.is_empty()).then(|| json!({ "k": "err", "n": n }))
        }
        _ => None,
    }
}

/// Идентификатор установки и номер сеанса; при первом разе — создаём и запоминаем
fn ids(app: &AppHandle) -> (String, String) {
    let mut s = crate::settings::load(app);
    if s.stats_id.len() < 16 {
        s.stats_id = uuid::Uuid::new_v4().to_string();
        let _ = crate::settings::save(app, &s);
    }
    let mut cur = SESSION.lock().unwrap();
    match cur.as_ref() {
        Some((id, sid)) if *id == s.stats_id => (id.clone(), sid.clone()),
        _ => {
            let pair = (s.stats_id.clone(), uuid::Uuid::new_v4().to_string());
            *cur = Some(pair.clone());
            pair
        }
    }
}

/// Разрешил по нынешним условиям (2 — свой сборщик). Разрешал по старым — ждём, пока примет новые.
fn allowed(app: &AppHandle) -> bool {
    let s = crate::settings::load(app);
    s.analytics == Some(true) && s.analytics_v >= 2
}

async fn send(app: &AppHandle, http: &reqwest::Client) {
    if !allowed(app) {
        QUEUE.lock().unwrap().clear();
        return;
    }
    let ev: Vec<Value> = std::mem::take(&mut *QUEUE.lock().unwrap());
    let (id, sid) = ids(app);
    let body = json!({
        "id": id, "s": sid, "v": env!("CARGO_PKG_VERSION"),
        "st": if crate::game::in_game() { "game" } else { "center" },
        "ev": ev,
    });
    // Статистика не должна мешать: ошибки отправки молча пропускаем (события этой минуты теряются)
    let _ = http.post(URL).json(&body).send().await;
}

fn start(app: &AppHandle) {
    if RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let Ok(http) = reqwest::Client::builder().timeout(Duration::from_secs(10)).build() else { return };
        loop {
            send(&app, &http).await;
            tokio::time::sleep(BEAT).await;
        }
    });
}

#[tauri::command]
pub async fn stat(app: AppHandle, name: String, props: Option<Value>, locale: String, os_version: String) -> Result<(), String> {
    let _ = (locale, os_version); // больше не собираем
    if !allowed(&app) {
        return Ok(());
    }
    if let Some(e) = convert(&name, &props.unwrap_or(Value::Null)) {
        let mut q = QUEUE.lock().unwrap();
        if q.len() < 40 {
            q.push(e);
        }
    }
    start(&app);
    Ok(())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    #[test]
    fn converts_only_known_events() {
        assert_eq!(super::convert("feature", &json!({ "name": "Правила" })), Some(json!({ "k": "f", "n": "Правила" })));
        assert_eq!(super::convert("error", &json!({ "kind": "Сбой программы", "message": "x" })), Some(json!({ "k": "err", "n": "Сбой программы: x" })));
        assert_eq!(super::convert("ai_answer", &json!({ "total": 3 })), None);
        assert_eq!(super::convert("feature", &json!({})), None);
    }
}
