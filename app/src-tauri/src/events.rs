//! Напоминания о мероприятиях NOVA: часы идут в самой программе, а не в окне — свёрнутые окна Windows
//! «усыпляет», и таймер в них опаздывал бы. Расписание — src/lib/events.json, общее с интерфейсом.
//! Время мероприятий — по Москве (UTC+3 круглый год), день недели тоже по Москве.

use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

const DAY: i64 = 86_400;
const MSK: i64 = 3 * 3600;
/// Сколько секунд карточка на экране
const SHOW: u64 = 8;
/// Программа «проспала» дольше (компьютер спал) — пропущенное не догоняем
const GAP: i64 = 60;

#[derive(Deserialize)]
struct Item {
    id: String,
    name: String,
    times: Vec<String>,
    days: Option<Vec<i64>>,
}

static ITEMS: LazyLock<Vec<Item>> =
    LazyLock::new(|| serde_json::from_str(include_str!("../../src/lib/events.json")).unwrap_or_default());

/// Своё напоминание игрока (src/lib/mine.ts). Время, дни и дата — по Москве
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
struct Mine {
    id: String,
    name: String,
    time: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    days: Option<Vec<i64>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    date: Option<String>,
    leads: Vec<i64>,
    art: String,
    ink: u8,
    /// Номер своей картинки и её положение по высоте, 0–100
    #[serde(skip_serializing_if = "Option::is_none")]
    own: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    y: Option<u8>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(default)]
pub struct Saved {
    /// id мероприятия → за сколько минут напомнить
    on: HashMap<String, Vec<i64>>,
    sound: bool,
    /// Громкость звука, 0–100
    volume: u8,
    mine: Vec<Mine>,
}
impl Default for Saved {
    fn default() -> Self {
        Saved { on: HashMap::new(), sound: true, volume: 70, mine: Vec::new() }
    }
}
/// Номер карточки, чей звук ещё не сыгран (0 — нечего играть)
static WAITING: AtomicU64 = AtomicU64::new(0);
static COUNT: AtomicU64 = AtomicU64::new(0);
static SAVED: LazyLock<Mutex<Saved>> = LazyLock::new(|| Mutex::new(Saved::default()));

fn saved() -> Saved {
    SAVED.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

#[derive(Debug, PartialEq, Clone)]
struct Due {
    id: String,
    name: String,
    mins: i64,
    /// Начало, секунды UTC
    start: i64,
}

fn seconds(hhmm: &str) -> Option<i64> {
    let (h, m) = hhmm.split_once(':')?;
    Some(h.parse::<i64>().ok()? * 3600 + m.parse::<i64>().ok()? * 60)
}

/// «ГГГГ-ММ-ДД» → номер дня от 1 января 1970
fn day_number(date: &str) -> Option<i64> {
    let mut p = date.split('-').map(|x| x.parse::<i64>().ok());
    let (y, m, d) = (p.next()??, p.next()??, p.next()??);
    if !(1970..=9999).contains(&y) || !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    // Год считаем с марта: високосный день оказывается последним
    let (y, m) = if m > 2 { (y, m - 3) } else { (y - 1, m + 9) };
    Some(365 * y + y / 4 - y / 100 + y / 400 + (153 * m + 2) / 5 + d - 1 - 719_468)
}

fn on_weekday(days: Option<&Vec<i64>>, d: i64) -> bool {
    // 1 января 1970 — четверг; пн = 1 … вс = 7. Пустой список — каждый день
    days.is_none_or(|v| v.is_empty() || v.contains(&((d + 3).rem_euclid(7) + 1)))
}

/// Своих напоминаний это касается так же, но день может быть один-единственный
fn due_mine(mine: &[Mine], prev: i64, now: i64) -> Vec<(Mine, Due)> {
    let today = (now + MSK).div_euclid(DAY);
    let mut out = Vec::new();
    for r in mine {
        let Some(t) = seconds(&r.time) else { continue };
        for d in [today, today + 1] {
            let ok = match &r.date {
                Some(x) => day_number(x) == Some(d),
                None => on_weekday(r.days.as_ref(), d),
            };
            let start = d * DAY + t - MSK;
            for &mins in r.leads.iter().filter(|_| ok) {
                let at = start - mins * 60;
                if prev < at && at <= now {
                    out.push((r.clone(), Due { id: r.id.clone(), name: r.name.clone(), mins, start }));
                }
            }
        }
    }
    out
}

/// О чём пора напомнить: моменты напоминаний в промежутке (prev, now], секунды UTC
fn due(items: &[Item], on: &HashMap<String, Vec<i64>>, prev: i64, now: i64) -> Vec<Due> {
    let today = (now + MSK).div_euclid(DAY);
    let mut out = Vec::new();
    for e in items {
        let Some(leads) = on.get(&e.id) else { continue };
        // Завтра тоже: напоминание о мероприятии в 00:00 приходит ещё сегодня
        for d in [today, today + 1] {
            if !on_weekday(e.days.as_ref(), d) {
                continue;
            }
            for t in e.times.iter().filter_map(|t| seconds(t)) {
                let start = d * DAY + t - MSK;
                for &mins in leads {
                    let at = start - mins * 60;
                    if prev < at && at <= now {
                        out.push(Due { id: e.id.clone(), name: e.name.clone(), mins, start });
                    }
                }
            }
        }
    }
    out.sort_by_key(|d| d.start);
    out
}

fn path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("events.json"))
}

fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64)
}

pub fn start(app: &AppHandle) {
    if let Some(s) = path(app).and_then(|p| std::fs::read_to_string(p).ok()).and_then(|s| serde_json::from_str(&s).ok()) {
        *SAVED.lock().unwrap_or_else(|e| e.into_inner()) = s;
        // Только если настройки прочитались: иначе стёрли бы нужные картинки
        let used: Vec<String> = saved().mine.iter().filter_map(|r| r.own.clone()).collect();
        crate::event_art::tidy(app, &used);
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let mut prev = now();
        loop {
            std::thread::sleep(Duration::from_secs(1));
            let t = now();
            // Часы перевели назад — ждём с нового времени, второй раз то же самое не показываем
            let from = if t < prev || t - prev > GAP { t - 1 } else { prev };
            let s = saved();
            let mut list: Vec<(Option<Mine>, Due)> = due(&ITEMS, &s.on, from, t).into_iter().map(|d| (None, d)).collect();
            list.extend(due_mine(&s.mine, from, t).into_iter().map(|(r, d)| (Some(r), d)));
            list.sort_by_key(|(_, d)| d.start);
            prev = t;
            // Не в игре — молчим и потом не догоняем (решение владельца 31.12.2026: «как с меню»)
            if list.is_empty() || !playing(&app) {
                continue;
            }
            for (i, (r, d)) in list.iter().enumerate() {
                // Несколько сразу — по очереди
                if i > 0 {
                    std::thread::sleep(Duration::from_secs(SHOW + 1));
                    if !playing(&app) {
                        break;
                    }
                }
                remind(&app, d, r.as_ref(), s.sound);
            }
        }
    });
}

/// Игрок сейчас в игре: GTA открыта, не свёрнута, и впереди она или меню хелпера поверх неё.
/// Одного in_game мало: пока впереди наше окно, он помнит прошлое — и с открытым Центром считал бы, что идёт игра
fn playing(app: &AppHandle) -> bool {
    let center = app.get_webview_window("main").is_some_and(|w| w.is_focused().unwrap_or(false));
    crate::game::in_game() && !center && crate::game::running_window().is_some()
}

fn remind(app: &AppHandle, d: &Due, mine: Option<&Mine>, sound: bool) {
    // Игра в полноэкранном режиме: поверх неё ничего не видно, а окно может её свернуть — только звук
    if crate::game::fullscreen() {
        if sound {
            ding();
        }
        return;
    }
    // Звук запускает сама карточка на первом кадре — удары совпадают с анимацией.
    // Не отозвалась за полторы секунды — играем без неё: напоминание важнее красоты
    let k = COUNT.fetch_add(1, Ordering::Relaxed) + 1;
    WAITING.store(if sound { k } else { 0 }, Ordering::Relaxed);
    let mut card = json!({ "id": d.id, "name": d.name, "mins": d.mins, "start": d.start * 1000 });
    if let Some(r) = mine {
        card["art"] = json!(r.art);
        card["ink"] = json!(r.ink);
        card["own"] = json!(r.own);
        card["y"] = json!(r.y);
    }
    crate::notice::show_event(app, card, SHOW);
    if sound {
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(1500));
            if WAITING.compare_exchange(k, 0, Ordering::Relaxed, Ordering::Relaxed).is_ok() {
                ding();
            }
        });
    }
}

/// Карточка нарисовала первый кадр
#[tauri::command]
pub fn events_shown() {
    if WAITING.swap(0, Ordering::Relaxed) != 0 {
        ding();
    }
}

/// Тот же звук с другой громкостью. Слух воспринимает громкость не линейно, поэтому доля в квадрате: 50 % на слух — вдвое тише
fn louder(wav: &[u8], volume: u8) -> Vec<u8> {
    const HEAD: usize = 44;
    let k = (f32::from(volume.min(100)) / 100.0).powi(2);
    let mut out = wav.to_vec();
    for s in out[HEAD..].chunks_exact_mut(2) {
        let v = (f32::from(i16::from_le_bytes([s[0], s[1]])) * k) as i16;
        s.copy_from_slice(&v.to_le_bytes());
    }
    out
}

fn ding() {
    let volume = saved().volume;
    if volume == 0 {
        return;
    }
    #[cfg(windows)]
    {
        use windows::core::PCWSTR;
        use windows::Win32::Media::Audio::{PlaySoundW, SND_ASYNC, SND_FLAGS, SND_MEMORY, SND_NODEFAULT};
        static WAV: &[u8] = include_bytes!("../sounds/event.wav");
        // Windows играет прямо из этой памяти — держим её, пока звук не остановлен
        static PLAYING: Mutex<Vec<u8>> = Mutex::new(Vec::new());
        let next = louder(WAV, volume);
        let mut buf = PLAYING.lock().unwrap_or_else(|e| e.into_inner());
        unsafe {
            // Прошлый звук остановить до того, как его память освободится
            let _ = PlaySoundW(PCWSTR::null(), None, SND_FLAGS(0));
            *buf = next;
            let _ = PlaySoundW(PCWSTR(buf.as_ptr() as *const u16), None, SND_MEMORY | SND_ASYNC | SND_NODEFAULT);
        }
    }
}

/// Послушать, как звучит с выбранной громкостью
#[tauri::command]
pub async fn events_sound() {
    ding();
}

#[tauri::command]
pub fn events_get() -> Saved {
    saved()
}

#[tauri::command]
pub fn events_save(app: AppHandle, state: Saved) -> Result<(), String> {
    *SAVED.lock().unwrap_or_else(|e| e.into_inner()) = state.clone();
    let _ = app.emit("events-changed", &state);
    let p = path(&app).ok_or("Не найдена папка настроек")?;
    if let Some(dir) = p.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let tmp = p.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_vec(&state).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

/// Кнопка «Показать пример». async — создавать окно из обычной команды на Windows нельзя: зависнет
#[tauri::command]
pub async fn events_example(app: AppHandle, id: String) {
    if let Some(e) = ITEMS.iter().find(|e| e.id == id) {
        remind(&app, &Due { id, name: e.name.clone(), mins: 15, start: now() + 900 }, None, saved().sound);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 31.12.2026 (четверг), время по Москве
    fn msk(day: i64, h: i64, m: i64, s: i64) -> i64 {
        20_818 * DAY + (day - 31) * DAY + h * 3600 + m * 60 + s - MSK
    }
    fn on(id: &str, leads: &[i64]) -> HashMap<String, Vec<i64>> {
        HashMap::from([(id.to_string(), leads.to_vec())])
    }
    fn mins(v: Vec<Due>) -> Vec<i64> {
        v.into_iter().map(|d| d.mins).collect()
    }

    #[test]
    fn расписание_читается() {
        assert_eq!(ITEMS.len(), 18);
        assert!(ITEMS.iter().flat_map(|e| &e.times).all(|t| seconds(t).is_some()));
    }

    #[test]
    fn напоминает_ровно_один_раз() {
        // Цех в 15:15, шаг часов — секунда: за час перед началом по одному разу на каждую отметку
        let o = on("ceh", &[30, 15, 10, 5]);
        let mut got = Vec::new();
        for t in msk(31, 14, 30, 0)..msk(31, 15, 20, 0) {
            got.extend(due(&ITEMS, &o, t - 1, t));
        }
        assert!(got.iter().all(|d| d.start == msk(31, 15, 15, 0)));
        assert_eq!(mins(got), [30, 15, 10, 5]);
    }

    #[test]
    fn пропущенная_секунда_не_теряет_напоминание() {
        let t = msk(31, 15, 0, 0);
        assert_eq!(mins(due(&ITEMS, &on("ceh", &[15]), t - 2, t + 3)), [15]);
    }

    #[test]
    fn полночь_напоминает_накануне() {
        let t = msk(31, 23, 45, 0);
        let d = due(&ITEMS, &on("resources", &[15]), t - 1, t);
        assert_eq!(d.len(), 1);
        assert_eq!(d[0].start, msk(32, 0, 0, 0));
    }

    #[test]
    fn только_в_свои_дни() {
        let t = |day| msk(day, 21, 50, 0);
        // Четверг — авианосец, банка нет; суббота — наоборот
        assert_eq!(due(&ITEMS, &on("bank", &[5]), t(31) - 1, t(31)).len(), 0);
        assert_eq!(due(&ITEMS, &on("carrier", &[5]), t(31) - 1, t(31)).len(), 1);
        assert_eq!(due(&ITEMS, &on("bank", &[5]), t(33) - 1, t(33)).len(), 1);
        assert_eq!(due(&ITEMS, &on("carrier", &[5]), t(33) - 1, t(33)).len(), 0);
    }

    #[test]
    fn громкость() {
        let mut wav = vec![7u8; 44];
        wav.extend(1000i16.to_le_bytes());
        wav.extend((-20000i16).to_le_bytes());
        let half = louder(&wav, 50);
        assert_eq!(half[..44], wav[..44]);
        assert_eq!(i16::from_le_bytes([half[44], half[45]]), 250);
        assert_eq!(i16::from_le_bytes([half[46], half[47]]), -5000);
        assert_eq!(louder(&wav, 100), wav);
        // Настройки из 0.9.69, где громкости не было, читаются и получают обычную
        let old: Saved = serde_json::from_str(r#"{"on":{"ceh":[15]},"sound":true}"#).unwrap();
        assert_eq!((old.volume, old.on["ceh"].clone()), (70, vec![15]));
    }

    #[test]
    fn свои_напоминания() {
        let r = |date: Option<&str>, days: Option<Vec<i64>>| vec![Mine { id: "a".into(), name: "Сбор".into(), time: "20:00".into(), leads: vec![15, 0], date: date.map(Into::into), days, ..Default::default() }];
        let hits = |m: &[Mine], day| {
            let mut v = Vec::new();
            for t in msk(day, 19, 30, 0)..msk(day, 20, 10, 0) {
                v.extend(due_mine(m, t - 1, t).into_iter().map(|(_, d)| d.mins));
            }
            v
        };
        assert_eq!(day_number("2026-12-31"), Some(20_818));
        assert_eq!(day_number("2028-02-29").map(|d| d + 1), day_number("2028-03-01"));
        assert_eq!(day_number("чушь"), None);
        // Каждый день: за 15 минут и в самый момент начала, по одному разу
        assert_eq!(hits(&r(None, None), 31), [15, 0]);
        // Один раз: только в свою дату
        assert_eq!(hits(&r(Some("2026-12-31"), None), 31), [15, 0]);
        assert!(hits(&r(Some("2026-12-31"), None), 32).is_empty());
        // По дням: 31.12.2026 — четверг
        assert_eq!(hits(&r(None, Some(vec![4])), 31), [15, 0]);
        assert!(hits(&r(None, Some(vec![5])), 31).is_empty());
        // Настройки сохраняются и читаются без потерь
        let s = Saved { mine: r(None, Some(vec![1])), ..Default::default() };
        let back: Saved = serde_json::from_str(&serde_json::to_string(&s).unwrap()).unwrap();
        assert_eq!((back.mine[0].name.as_str(), back.mine[0].days.clone()), ("Сбор", Some(vec![1])));
    }

    #[test]
    fn не_выбрано_молчит() {
        let t = msk(31, 15, 0, 0);
        assert!(due(&ITEMS, &on("ceh", &[]), t - 1, t).is_empty());
        assert!(due(&ITEMS, &HashMap::new(), t - 1, t).is_empty());
    }
}
