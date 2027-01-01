//! Напоминания о мероприятиях NOVA: часы идут в самой программе, а не в окне — свёрнутые окна Windows
//! «усыпляет», и таймер в них опаздывал бы.
//! Расписание: робот раз в полчаса собирает его из «Изменений проекта» вики (parser/src/events-cli.ts) и кладёт
//! подписанным файлом в ветку schedule. Нет связи — работает последнее скачанное, не было — встроенное events.json.
//! Время мероприятий — по Москве (UTC+3 круглый год), день недели тоже по Москве.

use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, LazyLock, Mutex, RwLock};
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
    /// Когда не проводится
    #[serde(default)]
    pauses: Vec<Pause>,
}

/// «ГГГГ-ММ-ДДTЧЧ:ММ» по МСК
#[derive(Deserialize)]
struct Pause {
    from: String,
    to: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Plan {
    /// Дата последней учтённой записи вики
    up_to: String,
    events: Vec<Item>,
    /// Весь файл как есть — для интерфейса
    #[serde(skip)]
    json: serde_json::Value,
}

/// Прочитать расписание. Что-то не так (нет мероприятий, непонятное время) — не берём совсем
fn plan(raw: &str) -> Option<Plan> {
    let mut p: Plan = serde_json::from_str(raw).ok()?;
    p.json = serde_json::from_str(raw).ok()?;
    if p.json["schema"].as_i64().unwrap_or(1) != 1 {
        return None;
    }
    let ok = |e: &Item| e.pauses.iter().all(|p| moment(&p.from).is_some() && moment(&p.to).is_some()) && !e.times.is_empty() && e.times.iter().all(|t| seconds(t).is_some_and(|s| (0..DAY).contains(&s)));
    (p.events.len() >= 10 && p.events.iter().all(ok) && upto(&p.up_to).is_some()).then_some(p)
}

/// «2026-12-31T04:00:00+03:00» → сравнимое число. Вики всегда пишет по МСК
fn upto(s: &str) -> Option<i64> {
    moment(s.get(..16)?)
}

static PLAN: LazyLock<RwLock<Arc<Plan>>> =
    LazyLock::new(|| RwLock::new(Arc::new(plan(include_str!("../../src/lib/events.json")).expect("встроенное расписание"))));

fn current() -> Arc<Plan> {
    PLAN.read().unwrap_or_else(|e| e.into_inner()).clone()
}

/// Взять расписание, если оно не старше нынешнего. true — оно поменялось
fn adopt(p: Plan) -> bool {
    let mut cur = PLAN.write().unwrap_or_else(|e| e.into_inner());
    if upto(&p.up_to) < upto(&cur.up_to) || p.json == cur.json {
        return false;
    }
    *cur = Arc::new(p);
    true
}

const SOURCES: [&str; 2] = [
    "https://raw.githubusercontent.com/MRFUNFOX/NOVA-HELPER/schedule/",
    "https://cdn.jsdelivr.net/gh/MRFUNFOX/NOVA-HELPER@schedule/",
];
/// Как часто спрашивать новое расписание
const CHECK: Duration = Duration::from_secs(10 * 60);

#[derive(Deserialize)]
struct Signed {
    manifest: String,
    signature: String,
}

/// Подписанный файл → расписание. Чужая или испорченная подпись — не берём
fn open(raw: &[u8]) -> Option<Plan> {
    let s: Signed = serde_json::from_slice(raw).ok()?;
    crate::sync::verify_manifest(s.manifest.as_bytes(), &s.signature).ok()?;
    plan(&s.manifest)
}

fn cache(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join("events-schedule.json"))
}

/// Скачать свежее расписание; поменялось — сказать окнам и сохранить на случай, если не будет связи
async fn refresh(app: &AppHandle) {
    let Ok((raw, _)) = crate::sync::fetch_from(&SOURCES, "events.signed.json", 0).await else { return };
    if !open(&raw).is_some_and(adopt) {
        return;
    }
    let _ = app.emit("events-schedule", &current().json);
    if let Some(p) = cache(app) {
        if let Some(dir) = p.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let tmp = p.with_extension("json.tmp");
        if std::fs::write(&tmp, &raw).is_ok() {
            let _ = std::fs::rename(&tmp, &p);
        }
    }
}

/// Действующее расписание — для списка мероприятий
#[tauri::command]
pub fn events_schedule() -> serde_json::Value {
    current().json.clone()
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(default)]
pub struct Saved {
    /// id мероприятия → за сколько минут напомнить
    on: HashMap<String, Vec<i64>>,
    sound: bool,
    /// Громкость звука, 0–100
    volume: u8,
}
impl Default for Saved {
    fn default() -> Self {
        Saved { on: HashMap::new(), sound: true, volume: 70 }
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

/// «ГГГГ-ММ-ДДTЧЧ:ММ» по МСК → секунды
fn moment(s: &str) -> Option<i64> {
    let (date, time) = s.split_once('T')?;
    let mut p = date.split('-').map(|x| x.parse::<i64>().ok());
    let (y, m, d) = (p.next()??, p.next()??, p.next()??);
    // Год считаем с марта: високосный день оказывается последним
    let (y, m) = if m > 2 { (y, m - 3) } else { (y - 1, m + 9) };
    let day = 365 * y + y / 4 - y / 100 + y / 400 + (153 * m + 2) / 5 + d - 1 - 719_468;
    Some(day * DAY + seconds(time)? - MSK)
}

/// Начало попадает на паузу
fn paused(e: &Item, start: i64) -> bool {
    e.pauses.iter().any(|p| moment(&p.from).zip(moment(&p.to)).is_some_and(|(a, b)| (a..b).contains(&start)))
}

/// О чём пора напомнить: моменты напоминаний в промежутке (prev, now], секунды UTC
fn due(items: &[Item], on: &HashMap<String, Vec<i64>>, prev: i64, now: i64) -> Vec<Due> {
    let today = (now + MSK).div_euclid(DAY);
    let mut out = Vec::new();
    for e in items {
        let Some(leads) = on.get(&e.id) else { continue };
        // Завтра тоже: напоминание о мероприятии в 00:00 приходит ещё сегодня
        for d in [today, today + 1] {
            // 1 января 1970 — четверг; пн = 1 … вс = 7
            if e.days.as_ref().is_some_and(|days| !days.contains(&((d + 3).rem_euclid(7) + 1))) {
                continue;
            }
            for t in e.times.iter().filter_map(|t| seconds(t)) {
                let start = d * DAY + t - MSK;
                if paused(e, start) {
                    continue;
                }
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

pub(crate) fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64)
}

pub fn start(app: &AppHandle) {
    if let Some(s) = path(app).and_then(|p| std::fs::read_to_string(p).ok()).and_then(|s| serde_json::from_str(&s).ok()) {
        *SAVED.lock().unwrap_or_else(|e| e.into_inner()) = s;
    }
    if let Some(p) = cache(app).and_then(|p| std::fs::read(p).ok()).and_then(|raw| open(&raw)) {
        adopt(p);
    }
    let net = app.clone();
    std::thread::spawn(move || loop {
        tauri::async_runtime::block_on(refresh(&net));
        std::thread::sleep(CHECK);
    });
    let app = app.clone();
    std::thread::spawn(move || {
        let mut prev = now();
        loop {
            std::thread::sleep(Duration::from_secs(1));
            let t = now();
            // Часы перевели назад — ждём с нового времени, второй раз то же самое не показываем
            let from = if t < prev || t - prev > GAP { t - 1 } else { prev };
            let s = saved();
            let list = due(&current().events, &s.on, from, t);
            prev = t;
            // Не в игре — молчим и потом не догоняем (решение владельца 31.12.2026: «как с меню»)
            if list.is_empty() || !playing(&app) {
                continue;
            }
            for (i, d) in list.iter().enumerate() {
                // Несколько сразу — по очереди
                if i > 0 {
                    std::thread::sleep(Duration::from_secs(SHOW + 1));
                    if !playing(&app) {
                        break;
                    }
                }
                remind(&app, d, s.sound);
            }
        }
    });
}

/// Игрок сейчас в игре: GTA открыта, не свёрнута, и впереди она или меню хелпера поверх неё.
/// Одного in_game мало: пока впереди наше окно, он помнит прошлое — и с открытым Центром считал бы, что идёт игра
pub(crate) fn playing(app: &AppHandle) -> bool {
    let center = app.get_webview_window("main").is_some_and(|w| w.is_focused().unwrap_or(false));
    crate::game::in_game() && !center && crate::game::running_window().is_some()
}

fn remind(app: &AppHandle, d: &Due, sound: bool) {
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
    crate::notice::show_event(app, json!({ "id": d.id, "name": d.name, "mins": d.mins, "start": d.start * 1000 }), SHOW);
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
    play(include_bytes!("../sounds/event.wav"));
}

/// Включён ли звук в «Мероприятиях»
pub(crate) fn sound_on() -> bool {
    saved().sound
}

/// Сыграть звук с громкостью из «Мероприятий»
pub(crate) fn play(wav: &'static [u8]) {
    let volume = saved().volume;
    if volume == 0 {
        return;
    }
    #[cfg(windows)]
    {
        use windows::core::PCWSTR;
        use windows::Win32::Media::Audio::{PlaySoundW, SND_ASYNC, SND_FLAGS, SND_MEMORY, SND_NODEFAULT};
        // Windows играет прямо из этой памяти — держим её, пока звук не остановлен
        static PLAYING: Mutex<Vec<u8>> = Mutex::new(Vec::new());
        let next = louder(wav, volume);
        let mut buf = PLAYING.lock().unwrap_or_else(|e| e.into_inner());
        unsafe {
            // Прошлый звук остановить до того, как его память освободится
            let _ = PlaySoundW(PCWSTR::null(), None, SND_FLAGS(0));
            *buf = next;
            let _ = PlaySoundW(PCWSTR(buf.as_ptr() as *const u16), None, SND_MEMORY | SND_ASYNC | SND_NODEFAULT);
        }
    }
}

/// Остановить звук
pub(crate) fn hush() {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::Media::Audio::{PlaySoundW, SND_FLAGS};
        let _ = PlaySoundW(windows::core::PCWSTR::null(), None, SND_FLAGS(0));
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
    if let Some(e) = current().events.iter().find(|e| e.id == id) {
        remind(&app, &Due { id, name: e.name.clone(), mins: 15, start: now() + 900 }, saved().sound);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Встроенное расписание
    static ITEMS: LazyLock<Vec<Item>> = LazyLock::new(|| plan(include_str!("../../src/lib/events.json")).unwrap().events);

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
    fn чужое_или_битое_расписание_не_берём() {
        let good = include_str!("../../src/lib/events.json");
        assert!(plan(good).is_some());
        assert!(plan("{}").is_none());
        assert!(plan(r#"{"upTo":"2027-01-05T04:00:00+03:00","events":[]}"#).is_none());
        assert!(plan(&good.replace("\"22:30\"", "\"25:30\"")).is_none());
        assert!(plan(&good.replacen('{', "{\"schema\":2,", 1)).is_none());
        // Подписи нет — даже правильное расписание не примем
        let fake = json!({ "manifest": good, "signature": "AAAA" }).to_string();
        assert!(open(fake.as_bytes()).is_none());
    }

    #[test]
    fn старое_расписание_не_вытесняет_новое() {
        let good = include_str!("../../src/lib/events.json");
        let at = |d: &str| plan(&good.replace("2026-12-31T04:00:00", d).replace("Субмарина", d)).unwrap();
        assert!(adopt(at("2027-01-05T04:00:00")));
        assert!(!adopt(at("2027-01-05T04:00:00")), "то же самое — не изменение");
        assert!(!adopt(at("2027-01-04T04:00:00")));
        assert_eq!(current().up_to, "2027-01-05T04:00:00+03:00");
    }

    #[test]
    fn праздничная_пауза() {
        // Вики, 31.12.2026: с 04:00 31 декабря до 04:00 3 января бизнес и «Контроль штата» не проводятся
        assert!(ITEMS.iter().flat_map(|e| &e.pauses).all(|p| moment(&p.from) < moment(&p.to)));
        assert_eq!(moment("2026-12-31T04:00"), Some(msk(31, 4, 0, 0)));
        assert_eq!(moment("2027-01-03T04:00"), Some(msk(34, 4, 0, 0)));
        let n = |id: &str, day, h, m| due(&ITEMS, &on(id, &[15]), msk(day, h, m, 0) - 1, msk(day, h, m, 0)).len();
        assert_eq!([n("business", 31, 22, 15), n("business", 33, 22, 15), n("business", 34, 22, 15)], [0, 0, 1]);
        // Суббота 2 января — пауза, вторник 5 января — уже нет
        assert_eq!([n("control", 33, 16, 45), n("control", 36, 16, 45)], [0, 1]);
        // Выключение командой: запланированное и без срока, вместе с чужой паузой
        let raw = include_str!("../../src/lib/events.json").replacen(
            "\"times\": [\"23:35\"]",
            "\"times\": [\"23:35\"], \"pauses\": [{\"from\": \"2027-01-01T04:00\", \"to\": \"2027-01-02T04:00\", \"why\": \"Ремонт\", \"team\": true}, {\"from\": \"2027-01-05T00:00\", \"to\": \"2099-01-01T00:00\"}]",
            1,
        );
        let items = plan(&raw).unwrap().events;
        let sub = |day| due(&items, &on("sub", &[15]), msk(day, 23, 20, 0) - 1, msk(day, 23, 20, 0)).len();
        assert_eq!([sub(31), sub(32), sub(33), sub(37), sub(60)], [1, 0, 1, 0, 0]);
        // Остальные идут как обычно
        assert_eq!(n("sub", 31, 23, 20), 1);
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
    fn не_выбрано_молчит() {
        let t = msk(31, 15, 0, 0);
        assert!(due(&ITEMS, &on("ceh", &[]), t - 1, t).is_empty());
        assert!(due(&ITEMS, &HashMap::new(), t - 1, t).is_empty());
    }
}
