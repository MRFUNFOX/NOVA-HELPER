//! Плагин «Запись и откат» (дизайн утверждён 12.12.2026, спецификация — claude/recorder-spec.md).
//!
//! Экран пишет ffmpeg (сборка LGPL) отдельным процессом: его сбой не роняет ни хелпер, ни игру.
//! ffmpeg ставится по желанию из карточки «Плагины» (скачивание ~58 МБ из релиза rec-tools,
//! проверка SHA-256). Процесс привязан к объекту задания Windows: закрылся хелпер (даже аварийно) —
//! ffmpeg закрывается вместе с ним и не пишет экран «сиротой».
//!
//! Один процесс ffmpeg пишет куски по 2 секунды во временную папку. Откат — последние N минут кусков,
//! ручная запись — куски от нажатия до остановки. Сохранение склеивает куски без пережатия.
//! Сторож раз в секунду: перезапускает упавший или зависший ffmpeg, удаляет старые куски.
//! Звук (16.12.2026): микрофон и звук компьютера — rec_audio.rs; одной дорожкой или раздельно — по настройке.
//! «Откат» в интерфейсе теперь «Мгновенный повтор» (решение владельца 16.12.2026).

use crate::rec_core::{self as core, RecSettings, Source};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

/// Закреплённая копия ffmpeg в нашем релизе (BtbN N-129876-gaf226e2171-20261211, win64 LGPL, только ffmpeg.exe + LICENSE.txt)
const TOOLS_URL: &str = "https://github.com/MRFUNFOX/NOVA-HELPER/releases/download/rec-tools/ffmpeg-win64-lgpl.zip";
const TOOLS_SHA256: &str = "67e32dbcdfbd69acd34da09fc962c3442a70aef05321ec31c1271c37946146bf";
const TOOLS_SIZE: u64 = 58_411_934;
/// Метка установленной версии: сменилась — ffmpeg скачивается заново
const TOOLS_VERSION: &str = "N-129876-20261211";

const PANEL: &str = "rec";
/// Клавиши (этап 1 — постоянные; настройка — этап 3)
/// Номера клавиш в RecSettings.keys
const K_RECORD: usize = 0;
const K_SAVE: usize = 1;
const K_REPLAY: usize = 2;
const K_PANEL: usize = 3;
const K_MIC: usize = 4;
const K_SHOT: usize = 5;
/// Имена действий для общего механизма клавиш (hotkeys.rs)
const KEY_IDS: [&str; 6] = ["rec_record", "rec_save", "rec_replay", "rec_panel", "rec_mic", "rec_shot"];

struct Inner {
    child: Option<Child>,
    /// Когда запущен текущий ffmpeg
    started: Option<Instant>,
    /// Подряд неудачных запусков (ffmpeg закрылся быстрее 6 секунд)
    fails: u32,
    source: Source,
    encoder: Option<String>,
    /// Ручная запись: с какого куска и когда нажали
    record_from: Option<u64>,
    record_started: Option<Instant>,
    /// Для поиска зависания: последний кусок и когда он сменился
    last_newest: Option<u64>,
    last_progress: Instant,
    /// Запись не получается — сторож больше не пробует, пока игрок снова не включит
    broken: bool,
    /// Звук: поток хелпера и отдельный ffmpeg, который его сжимает (свои куски aud_*)
    audio: Option<crate::rec_audio::AudioRun>,
    achild: Option<Child>,
    /// Номер запуска звука (в именах кусков) и когда запущен
    arun: u64,
    astarted: Option<Instant>,
}

/// Отсчёт времени кусков: секунды Unix при старте хелпера (у видео и звука одна шкала)
static BASE: LazyLock<u64> = LazyLock::new(|| std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs()));

static REC: LazyLock<Mutex<Inner>> = LazyLock::new(|| {
    Mutex::new(Inner {
        child: None,
        started: None,
        fails: 0,
        source: Source::DdagrabGpu,
        encoder: None,
        record_from: None,
        record_started: None,
        last_newest: None,
        last_progress: Instant::now(),
        broken: false,
        audio: None,
        achild: None,
        arun: 0,
        astarted: None,
    })
});
/// Идёт склейка ролика — старые куски не удаляем
static SAVING: AtomicBool = AtomicBool::new(false);
static INSTALLING: AtomicBool = AtomicBool::new(false);
static WATCHING: AtomicBool = AtomicBool::new(false);
/// Доступ к плагину (решение владельца 17.12.2026: пока только команде). Его даёт окно программы через rec_allow:
/// пока не разрешили — плагин не пишет и не ловит клавиши, даже если установлен.
static ALLOWED: AtomicBool = AtomicBool::new(false);
static KEYS_ON: AtomicBool = AtomicBool::new(false);
/// Окно, активное до открытия панели (игра), — вернём ему фокус
static PREVIOUS: AtomicIsize = AtomicIsize::new(0);

fn lock() -> std::sync::MutexGuard<'static, Inner> {
    REC.lock().unwrap_or_else(|e| e.into_inner())
}

// ---------- пути и настройки ----------

fn data_dir(app: &AppHandle) -> PathBuf {
    app.path().app_local_data_dir().unwrap_or_else(|_| std::env::temp_dir().join("nova-helper"))
}
fn tools_dir(app: &AppHandle) -> PathBuf {
    data_dir(app).join("rec-tools")
}
fn ffmpeg(app: &AppHandle) -> PathBuf {
    tools_dir(app).join("ffmpeg.exe")
}
fn seg_dir(app: &AppHandle) -> PathBuf {
    data_dir(app).join("rec-temp")
}
fn thumbs_dir(app: &AppHandle) -> PathBuf {
    data_dir(app).join("rec-thumbs")
}
fn settings_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("rec.json"))
}

pub fn installed(app: &AppHandle) -> bool {
    ffmpeg(app).is_file() && fs::read_to_string(tools_dir(app).join("version.txt")).is_ok_and(|v| v.trim() == TOOLS_VERSION)
}

pub fn load(app: &AppHandle) -> RecSettings {
    let mut s = settings_path(app)
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str::<RecSettings>(&t).ok())
        .unwrap_or_default()
        .sanitized();
    // Сочетание, которое хелпер не понимает (руками правили файл) — стандартное
    for (k, d) in s.keys.iter_mut().zip(core::DEFAULT_KEYS) {
        if crate::hotkeys_core::parse(k).is_err() {
            *k = d.into();
        }
    }
    crate::rec_audio::MIC_ON.store(s.mic, Ordering::Relaxed);
    crate::rec_audio::SYS_ON.store(s.sys, Ordering::Relaxed);
    crate::rec_audio::MIC_VOL.store(s.mic_vol, Ordering::Relaxed);
    crate::rec_audio::SYS_VOL.store(s.sys_vol, Ordering::Relaxed);
    s
}

fn store(app: &AppHandle, s: &RecSettings) -> Result<(), String> {
    let p = settings_path(app).ok_or("Нет папки настроек")?;
    if let Some(d) = p.parent() {
        let _ = fs::create_dir_all(d);
    }
    fs::write(p, serde_json::to_string_pretty(s).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

fn clips_dir(app: &AppHandle, s: &RecSettings) -> PathBuf {
    if !s.folder.trim().is_empty() {
        return PathBuf::from(s.folder.trim());
    }
    app.path()
        .video_dir()
        .or_else(|_| app.path().document_dir())
        .unwrap_or_else(|_| data_dir(app))
        .join("NOVA HELPER")
}

/// Скриншоты — рядом с роликами, в своей папке
fn shots_dir(app: &AppHandle) -> PathBuf {
    clips_dir(app, &load(app)).join("Скриншоты")
}

// ---------- состояние для интерфейса ----------

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Clip {
    pub name: String,
    /// Длина, секунды (0 — неизвестна)
    pub secs: u64,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RecState {
    pub installed: bool,
    pub installing: bool,
    pub replay_on: bool,
    /// ffmpeg сейчас пишет
    pub running: bool,
    pub recording: bool,
    pub rec_secs: u64,
    pub saving: bool,
    pub settings: RecSettings,
    pub folder: String,
    /// Сколько места займёт откат, МБ
    pub size_mb: u32,
    pub clips: Vec<Clip>,
    /// Клавиши записи (порядок как в настройках)
    pub keys: Vec<String>,
    /// Битрейт «Авто» для текущего разрешения и кадров, Мбит/с
    pub auto_mbps: u32,
    pub broken: bool,
}

fn state(app: &AppHandle) -> RecState {
    let s = load(app);
    let folder = clips_dir(app, &s);
    let (running, recording, rec_secs, broken) = {
        let mut g = lock();
        let running = g.child.as_mut().is_some_and(|c| matches!(c.try_wait(), Ok(None)));
        // Новый механизм: try_lock — сторож мог держать замок двигателя (без ожидания, чтобы не зависнуть)
        #[cfg(windows)]
        let running = running || ENGINE2.try_lock().map(|e| e.as_ref().is_some_and(|en| en.running())).unwrap_or(false);
        (running, g.record_from.is_some(), g.record_started.map_or(0, |t| t.elapsed().as_secs()), g.broken)
    };
    RecState {
        installed: installed(app),
        installing: INSTALLING.load(Ordering::Relaxed),
        replay_on: s.replay_on,
        running,
        recording,
        rec_secs,
        saving: SAVING.load(Ordering::Relaxed),
        size_mb: core::replay_size_mb(&s),
        auto_mbps: core::bitrate_kbps(&s.res, s.fps) / 1000,
        folder: folder.display().to_string(),
        clips: clips(app, &folder),
        keys: s.keys.clone(),
        broken,
        settings: s,
    }
}

fn changed(app: &AppHandle) {
    let _ = app.emit("rec-state", state(app));
}

/// Ограничение места: удалить самые старые свои ролики (и их превью), если включено
fn trim_clips(app: &AppHandle) {
    let s = load(app);
    if s.limit_gb == 0 {
        return;
    }
    let folder = clips_dir(app, &s);
    let files: Vec<(String, u64, u64)> = fs::read_dir(&folder)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let m = e.metadata().ok()?;
            let t = m.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs();
            m.is_file().then(|| (e.file_name().to_string_lossy().to_string(), m.len(), t))
        })
        .collect();
    for name in core::over_limit(&files, s.limit_gb as u64 * 1_000_000_000) {
        if fs::remove_file(folder.join(&name)).is_ok() {
            let _ = fs::remove_file(thumbs_dir(app).join(format!("{name}.jpg")));
            #[cfg(windows)]
            log2(app, &format!("Место для роликов: удалён старый {name}"));
        }
    }
}

fn clips(app: &AppHandle, folder: &Path) -> Vec<Clip> {
    let lens: serde_json::Value = fs::read_to_string(thumbs_dir(app).join("lengths.json"))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    let mut v: Vec<(std::time::SystemTime, String)> = fs::read_dir(folder)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            if !name.to_lowercase().ends_with(".mp4") {
                return None;
            }
            Some((e.metadata().and_then(|m| m.modified()).ok()?, name))
        })
        .collect();
    v.sort_by(|a, b| b.0.cmp(&a.0));
    v.into_iter().take(20).map(|(_, name)| Clip { secs: lens[&name].as_u64().unwrap_or(0), name }).collect()
}

// ---------- запуск ffmpeg ----------

fn command(app: &AppHandle, args: &[String]) -> Command {
    let mut c = Command::new(ffmpeg(app));
    c.args(args);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // Без чёрного окна консоли; приоритет выше обычного, чтобы игра не отнимала у записи время (кадры не пропадают)
        c.creation_flags(0x0800_0000 | 0x0000_8000);
    }
    c
}

/// Сегменты во временной папке: номера по возрастанию
fn segments(app: &AppHandle) -> Vec<u64> {
    let mut v: Vec<u64> = fs::read_dir(seg_dir(app))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| core::seg_index(&e.file_name().to_string_lossy()))
        .collect();
    v.sort_unstable();
    v
}

fn any_window(app: &AppHandle) -> Option<tauri::WebviewWindow> {
    app.get_webview_window("main").or_else(|| app.webview_windows().into_values().next())
}

/// Экран для записи — основной в настройках Windows, как у NVIDIA (решение владельца 16.12.2026).
/// Возвращает номер (для ddagrab), положение и размер (для gdigrab).
fn monitor(app: &AppHandle) -> (u32, (i32, i32), (u32, u32)) {
    let Some(w) = any_window(app) else { return (0, (0, 0), (1920, 1080)) };
    let Some(m) = w.primary_monitor().ok().flatten() else { return (0, (0, 0), (1920, 1080)) };
    let (p, s) = (*m.position(), *m.size());
    // Номер для ddagrab — по видеокарте (DXGI), как его считает ffmpeg, а не по списку мониторов Windows:
    // у владельца они не совпали, и записался второй монитор (16.12.2026). Не нашли — u32::MAX → gdigrab.
    let idx = dxgi::output_index(p.x, p.y).unwrap_or(u32::MAX);
    (idx, (p.x, p.y), (s.width, s.height))
}

#[cfg(windows)]
mod dxgi {
    use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1};
    /// Номер выхода (монитора) первой видеокарты, у которого левый верхний угол в (x, y).
    /// ffmpeg ddagrab берёт видеокарту по умолчанию (первую) и монитор по этому номеру.
    pub fn output_index(x: i32, y: i32) -> Option<u32> {
        unsafe {
            let f: IDXGIFactory1 = CreateDXGIFactory1().ok()?;
            let a = f.EnumAdapters1(0).ok()?;
            let mut i = 0;
            while let Ok(o) = a.EnumOutputs(i) {
                let r = o.GetDesc().ok()?.DesktopCoordinates;
                if r.left == x && r.top == y {
                    return Some(i);
                }
                i += 1;
            }
            None
        }
    }
}

#[cfg(not(windows))]
mod dxgi {
    pub fn output_index(_x: i32, _y: i32) -> Option<u32> {
        Some(0)
    }
}

/// Первый кодер, который работает на этом компьютере (видеокарта → Windows)
fn pick_encoder(app: &AppHandle) -> Option<String> {
    for enc in core::ENCODERS {
        let ok = command(app, &core::probe_args(enc))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .is_ok_and(|s| s.success());
        if ok {
            return Some(enc.to_string());
        }
    }
    None
}

/// `mon` — монитор игры, узнанный ДО блокировки: размеры мониторов спрашиваются через главный поток,
/// а главный поток (клавиши Alt+F9/F10) сам ждёт этот замок — иначе взаимная блокировка
fn spawn(app: &AppHandle, g: &mut Inner, mon: (u32, (i32, i32), (u32, u32))) -> Result<(), String> {
    let s = load(app);
    let dir = seg_dir(app);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let next = segments(app).last().map_or(0, |n| n + 1);
    let (idx, origin, size) = mon;
    // Монитор игры не на первой видеокарте — быстрый захват его не видит, пишем запасным способом
    let source = if idx == u32::MAX { Source::Gdigrab } else { g.source };
    let enc = g.encoder.clone().unwrap_or_else(|| "h264_mf".into());
    let mut args = core::capture_args(source, &enc, &s, idx.min(15), origin, size, &dir.display().to_string(), next, *BASE);
    // Для разбора проблем: раз в 2 секунды ffmpeg пишет, сколько кадров повторил и выбросил (progress.txt)
    let progress = dir.join("progress.txt").display().to_string();
    args.splice(0..0, ["-progress".to_string(), progress, "-stats_period".into(), "2".into()]);
    // Прошлый лог не затираем: если запуск упал и мы перешли на запасной способ, причина останется в ffmpeg-prev.log
    let _ = fs::rename(dir.join("ffmpeg.log"), dir.join("ffmpeg-prev.log"));
    let mut log = fs::File::create(dir.join("ffmpeg.log")).map_err(|e| e.to_string())?;
    {
        use std::io::Write;
        let _ = writeln!(log, "NOVA HELPER {} · источник {source:?} · кодер {enc} · монитор {idx} {}x{} · {} {} к/с · битрейт {} кбит/с\nffmpeg {}\n",
            app.package_info().version, size.0, size.1, s.res, s.fps, core::video_kbps(&s), args.join(" "));
    }
    let child = command(app, &args).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(log).spawn().map_err(|e| e.to_string())?;
    job::attach(&child);
    g.child = Some(child);
    // Звук — заново вместе с видео (дорожки могли поменяться)
    spawn_audio(app, g, &s);
    g.started = Some(Instant::now());
    g.last_newest = None;
    g.last_progress = Instant::now();
    Ok(())
}

/// Запустить звук: поток хелпера + отдельный ffmpeg. Не вышло — запись идёт без звука, сторож попробует ещё.
fn spawn_audio(app: &AppHandle, g: &mut Inner, s: &RecSettings) {
    // Сначала ffmpeg: тогда поток звука не ждёт записи в закрытое соединение
    let (old, oldc) = (g.audio.take(), g.achild.take());
    if let Some(mut c) = oldc {
        let _ = c.kill();
        let _ = c.wait();
    }
    if let Some(a) = old {
        a.stop();
    }
    g.astarted = Some(Instant::now());
    let dir = seg_dir(app);
    let Ok(listener) = std::net::TcpListener::bind(("127.0.0.1", 0)) else { return };
    let Ok(port) = listener.local_addr().map(|a| a.port()) else { return };
    // Первый отсчёт звука — этот момент: смещение от BASE по часам компьютера, дальше время идёт по отсчётам
    let t0 = Instant::now();
    let offset = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64()) - *BASE as f64;
    g.arun += 1;
    let args = core::audio_args(s, port, offset, &dir.display().to_string(), g.arun);
    let log = fs::File::create(dir.join("ffmpeg-audio.log")).map(Stdio::from).unwrap_or_else(|_| Stdio::null());
    let Ok(child) = command(app, &args).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(log).spawn() else { return };
    job::attach(&child);
    g.achild = Some(child);
    g.audio = Some(crate::rec_audio::start(listener, t0));
}

/// Остановить звук (после видео; замок не держим во время ожидания)
fn end_audio() {
    let (a, c) = {
        let mut g = lock();
        (g.audio.take(), g.achild.take())
    };
    if let Some(mut c) = c {
        let _ = c.kill();
        let _ = c.wait();
    }
    if let Some(a) = a {
        a.stop();
    }
}

/// Остановить ffmpeg бережно («q»), чтобы он дописал последний кусок
fn stop_child(mut c: Child) {
    if let Some(mut i) = c.stdin.take() {
        let _ = i.write_all(b"q");
    }
    for _ in 0..40 {
        if matches!(c.try_wait(), Ok(Some(_))) {
            return;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    let _ = c.kill();
    let _ = c.wait();
}

fn clear_segments(app: &AppHandle) {
    for i in segments(app) {
        let _ = fs::remove_file(seg_dir(app).join(core::seg_name(i)));
    }
    for (_, p) in audio_files(app) {
        let _ = fs::remove_file(p);
    }
}

/// Куски звука: (когда последний раз писались, путь)
fn audio_files(app: &AppHandle) -> Vec<(std::time::SystemTime, PathBuf)> {
    fs::read_dir(seg_dir(app))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| core::is_aud(&e.file_name().to_string_lossy()))
        .filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path())))
        .collect()
}

// ---------- сторож ----------

pub fn start(app: &AppHandle) {
    if !ALLOWED.load(Ordering::SeqCst) || !installed(app) {
        return;
    }
    keys(app, true);
    if WATCHING.swap(true, Ordering::SeqCst) {
        return;
    }
    // Куски от прошлого запуска хелпера не нужны
    if !SAVING.load(Ordering::Relaxed) {
        clear_segments(app);
    }
    let app = app.clone();
    std::thread::spawn(move || loop {
        if !WATCHING.load(Ordering::SeqCst) {
            break;
        }
        tick(&app);
        std::thread::sleep(Duration::from_secs(1));
    });
}

// ---------- новый механизм (v2, проверка командой) ----------

#[cfg(windows)]
static ENGINE2: Mutex<Option<crate::rec2::Engine>> = Mutex::new(None);

/// Сторож для нового механизма: держим двигатель запущенным, пока включён повтор; старый ffmpeg не нужен
#[cfg(windows)]
fn tick2(app: &AppHandle, s: &RecSettings) {
    // Старый механизм мог работать до переключения — останавливаем
    let old = lock().child.take();
    if let Some(c) = old {
        stop_child(c);
        end_audio();
        clear_segments(app);
    }
    // Повтор сохраняется из файла буфера: новый запуск двигателя его обнулил бы — подождём секунду-другую
    if SAVING.load(Ordering::SeqCst) { return; }
    let mut e = ENGINE2.lock().unwrap();
    let want = s.replay_on && WATCHING.load(Ordering::SeqCst) && !lock().broken;
    if !want {
        let en = e.take();
        drop(e);
        if let Some(en) = en { en.stop(); changed(app); }
        return;
    }
    if let Some(en) = e.as_ref() {
        if en.running() { return; }
        let err = en.error.lock().unwrap().clone().unwrap_or_else(|| "остановился".into());
        e.take();
        log2(app, &format!("Двигатель остановился: {err}"));
        let mut g = lock();
        g.fails += 1;
        if g.fails >= 3 {
            g.broken = true;
            drop(g);
            give_up(app, &format!("Новая запись не работает: {err}"));
            return;
        }
    }
    let dir = seg_dir(app);
    let _ = fs::create_dir_all(&dir);
    let cfg = crate::rec2::Cfg { res: s.res.clone(), fps: s.fps, minutes: s.minutes, dir, split: s.tracks == "split", mic_dev: s.mic_dev.clone(), sys_dev: s.sys_dev.clone(), mbps: s.mbps };
    match crate::rec2::Engine::start(cfg) {
        Ok(en) => {
            let info = en.info.lock().unwrap().clone();
            log2(app, &format!("NOVA HELPER {} · новый механизм · {info}", app.package_info().version));
            *e = Some(en);
            drop(e);
            changed(app);
        }
        Err(err) => {
            drop(e);
            log2(app, &format!("Не запустился: {err}"));
            let mut g = lock();
            g.fails += 1;
            if g.fails >= 3 {
                g.broken = true;
                drop(g);
                give_up(app, &format!("Новая запись не запускается: {err}"));
            }
        }
    }
}

/// Лог нового механизма: rec-temp/rec2.log (дописываем, раз в минуту — счётчики кадров)
#[cfg(windows)]
fn log2(app: &AppHandle, line: &str) {
    use std::io::Write;
    let p = seg_dir(app).join("rec2.log");
    if fs::metadata(&p).is_ok_and(|m| m.len() > 2_000_000) { let _ = fs::remove_file(&p); }
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(&p) {
        let (y, mo, d, h, mi, se) = local_now();
        let _ = writeln!(f, "{y}-{mo:02}-{d:02} {h:02}:{mi:02}:{se:02} {line}");
    }
}

#[cfg(windows)]
fn save2(app: &AppHandle) -> Result<(String, u64), String> {
    let s = load(app);
    let out_dir = clips_dir(app, &s);
    fs::create_dir_all(&out_dir).map_err(|_| format!("Не могу создать папку {}", out_dir.display()))?;
    let (y, mo, d, h, mi, se) = local_now();
    let out = out_dir.join(core::clip_name("Повтор", y, mo, d, h, mi, se));
    let began = Instant::now();
    // Замок — только чтобы узнать, что сохранять: запись продолжается, пока ролик пишется на диск
    let (pending, st) = {
        let g = ENGINE2.lock().unwrap();
        let en = g.as_ref().ok_or("Повтор ещё не готов — подождите пару секунд")?;
        let n = |x: &std::sync::atomic::AtomicU64| x.load(Ordering::Relaxed);
        (en.pending(s.minutes * 60)?, (n(&en.stats.frames), n(&en.stats.repeats), n(&en.stats.dropped)))
    };
    // Недописанный ролик не должен попасть в список: пишем под временным именем
    let part = out.with_extension("part");
    let secs = pending.write(&part).and_then(|t| fs::rename(&part, &out).map(|_| t)).map_err(|e| {
        let _ = fs::remove_file(&part);
        if e.kind() == std::io::ErrorKind::StorageFull { "Не хватает места на диске для ролика".to_string() } else { format!("Не удалось сохранить повтор: {e}") }
    })?;
    // Сразу после запуска в буфере меньше, чем просили, — говорим настоящую длину
    let secs = (secs.round() as u64).min(s.minutes as u64 * 60);
    let mb = fs::metadata(&out).map_or(0, |m| m.len() / 1_000_000);
    log2(app, &format!("Сохранён повтор {} · {secs} с, {mb} МБ за {:.1} с · кадров {} · повторов (игра не менялась) {} · не успел кодер {}", out.display(), began.elapsed().as_secs_f64(), st.0, st.1, st.2));
    remember_clip(app, &out, secs);
    Ok((out.display().to_string(), secs))
}

fn tick(app: &AppHandle) {
    let s = load(app);
    #[cfg(windows)]
    if s.engine2 {
        tick2(app, &s);
        return;
    }
    #[cfg(windows)]
    if let Some(en) = ENGINE2.lock().unwrap().take() { en.stop(); }
    let need_encoder = lock().encoder.is_none();
    if need_encoder && (s.replay_on || lock().record_from.is_some()) {
        // Проверка кодеров — до секунды на каждый, без блокировки
        let enc = pick_encoder(app);
        let mut g = lock();
        match enc {
            Some(e) => g.encoder = Some(e),
            None => {
                g.broken = true;
                drop(g);
                give_up(app, "Не нашёл способ сжимать видео на этом компьютере");
                return;
            }
        }
    }
    // Нужен ли новый запуск ffmpeg — тогда заранее, без замка, узнаём монитор игры
    let need_spawn = {
        let mut g = lock();
        let want = (s.replay_on || g.record_from.is_some()) && !g.broken;
        want && g.child.as_mut().map_or(true, |c| !matches!(c.try_wait(), Ok(None)))
    };
    let mon = if need_spawn { Some(monitor(app)) } else { None };
    let mut g = lock();
    let want = (s.replay_on || g.record_from.is_some()) && !g.broken;
    if !want {
        if let Some(c) = g.child.take() {
            drop(g);
            stop_child(c);
            end_audio();
            if !SAVING.load(Ordering::Relaxed) {
                clear_segments(app);
            }
            changed(app);
        }
        return;
    }
    let exited = match g.child.as_mut() {
        None => true,
        Some(c) => !matches!(c.try_wait(), Ok(None)),
    };
    if exited {
        let had = g.child.take().is_some();
        let ran = g.started.map_or(Duration::ZERO, |t| t.elapsed());
        // Уведомление — после замка (окно уведомления тоже работает через главный поток)
        let mut restarted = false;
        if had {
            if ran < Duration::from_secs(6) {
                g.fails += 1;
            } else {
                g.fails = 0;
                restarted = true;
            }
        }
        if g.fails >= 2 && g.source == Source::DdagrabGpu {
            // Захват с уменьшением на видеокарте не идёт — пробуем без уменьшения (в размере монитора), кадр всё так же не покидает видеокарту
            g.source = Source::DdagrabGpuNative;
            g.fails = 0;
        } else if g.fails >= 2 && g.source == Source::DdagrabGpuNative {
            // Захват прямо в кодер видеокарты не идёт — через память компьютера
            g.source = Source::Ddagrab;
            g.fails = 0;
        } else if g.fails >= 2 && g.source == Source::Ddagrab {
            // Быстрый захват не работает на этом компьютере — запасной
            g.source = Source::Gdigrab;
            g.fails = 0;
        } else if g.fails >= 2 && g.encoder.as_deref() != Some("h264_mf") {
            // Кодер видеокарты сбоит — программный Windows
            g.encoder = Some("h264_mf".into());
            g.fails = 0;
        } else if g.fails >= 3 {
            g.broken = true;
            drop(g);
            give_up(app, "Не получается записывать экран");
            return;
        }
        let Some(mon) = mon else {
            // Процесс закрылся между проверками — запустим на следующем шаге
            return;
        };
        if let Err(e) = spawn(app, &mut g, mon) {
            g.broken = true;
            drop(g);
            give_up(app, &format!("Запись не запускается: {e}"));
            return;
        }
        drop(g);
        if restarted {
            crate::notice::show(app, "Мгновенный повтор остановился — перезапускаю", None, "warn", 6);
        }
        changed(app);
        return;
    }
    // Зависание: новый кусок не появлялся 12 секунд — перезапуск
    let segs = segments(app);
    let newest = segs.last().copied();
    if newest != g.last_newest {
        g.last_newest = newest;
        g.last_progress = Instant::now();
    } else if g.last_progress.elapsed() > Duration::from_secs(12) {
        if let Some(mut c) = g.child.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
        g.started = Some(Instant::now());
        drop(g);
        crate::notice::show(app, "Мгновенный повтор завис — перезапускаю", None, "warn", 6);
        return;
    }
    // Звук закрылся сам (видео идёт) — перезапуск, не чаще раза в 10 секунд
    let audio_dead = g.achild.as_mut().map_or(true, |c| !matches!(c.try_wait(), Ok(None)));
    if audio_dead && g.astarted.map_or(true, |t| t.elapsed() > Duration::from_secs(10)) {
        spawn_audio(app, &mut g, &s);
    }
    let record_from = g.record_from;
    let recording = g.record_from.is_some();
    drop(g);
    if !SAVING.load(Ordering::Relaxed) {
        if let Some(n) = newest {
            let old = core::stale(&segs, n, s.minutes, record_from);
            for &i in &old {
                let _ = fs::remove_file(seg_dir(app).join(core::seg_name(i)));
            }
            // Звук старше самого старого оставшегося куска видео (с запасом) не нужен
            let oldest = segs.iter().find(|i| !old.contains(i)).and_then(|i| fs::metadata(seg_dir(app).join(core::seg_name(*i))).ok()?.modified().ok());
            if let Some(oldest) = oldest {
                for (t, p) in audio_files(app) {
                    if t + Duration::from_secs(10) < oldest {
                        let _ = fs::remove_file(p);
                    }
                }
            }
        }
    }
    if recording {
        changed(app);
    }
}

fn give_up(app: &AppHandle, why: &str) {
    let child = lock().child.take();
    if let Some(c) = child {
        stop_child(c);
    }
    end_audio();
    {
        let mut g = lock();
        g.record_from = None;
        g.record_started = None;
    }
    let mut s = load(app);
    s.replay_on = false;
    let _ = store(app, &s);
    crate::notice::show(app, &format!("{why} · запись выключена"), None, "warn", 10);
    changed(app);
}

// ---------- действия ----------

fn local_now() -> (i32, u32, u32, u32, u32, u32) {
    #[cfg(windows)]
    {
        let t = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
        (t.wYear as i32, t.wMonth as u32, t.wDay as u32, t.wHour as u32, t.wMinute as u32, t.wSecond as u32)
    }
    #[cfg(not(windows))]
    {
        let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let (d, r) = (secs / 86400, secs % 86400);
        // Дни от 1970 → дата (алгоритм Хиннанта)
        let z = d as i64 + 719_468;
        let era = z.div_euclid(146_097);
        let doe = z - era * 146_097;
        let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153;
        let day = (doy - (153 * mp + 2) / 5 + 1) as u32;
        let month = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
        let year = (yoe + era * 400 + if month <= 2 { 1 } else { 0 }) as i32;
        (year, month, day, (r / 3600) as u32, (r % 3600 / 60) as u32, (r % 60) as u32)
    }
}

/// Превью для ленты «Ролики» и длина ролика
fn remember_clip(app: &AppHandle, out: &Path, secs: u64) {
    let name = out.file_name().unwrap_or_default().to_string_lossy().to_string();
    let td = thumbs_dir(app);
    let _ = fs::create_dir_all(&td);
    let thumb = td.join(format!("{name}.jpg"));
    let _ = command(app, &["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-ss", "1", "-i"].iter().map(|x| x.to_string()).chain([
        out.display().to_string(), "-frames:v".into(), "1".into(), "-vf".into(), "scale=184:-2".into(), "-q:v".into(), "5".into(), thumb.display().to_string(),
    ]).collect::<Vec<_>>())
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::null())
    .status();
    let lp = td.join("lengths.json");
    let mut lens: serde_json::Map<String, serde_json::Value> = fs::read_to_string(&lp).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    lens.insert(name, secs.into());
    let _ = fs::write(&lp, serde_json::Value::Object(lens).to_string());
}

/// Склеить куски в ролик; вернуть его длину, секунды
fn glue(app: &AppHandle, kind: &str, idx: &[u64]) -> Result<(String, u64), String> {
    if idx.is_empty() {
        return Err("Записалось слишком мало — подождите пару секунд".into());
    }
    let s = load(app);
    let out_dir = clips_dir(app, &s);
    fs::create_dir_all(&out_dir).map_err(|_| format!("Не могу создать папку {}", out_dir.display()))?;
    let (y, mo, d, h, mi, se) = local_now();
    let name = core::clip_name(kind, y, mo, d, h, mi, se);
    let out = out_dir.join(&name);
    let dir = seg_dir(app);
    let list = dir.join("list.txt");
    // Метки времени кусков: по ним точные длины и совмещение звука с картинкой
    let pts = |p: &Path| fs::File::open(p).ok().and_then(|f| {
        use std::io::Read;
        let mut b = vec![0u8; 188 * 64];
        let n = f.take(b.len() as u64).read(&mut b).ok()?;
        core::first_pts(&b[..n])
    });
    let vids: Vec<(String, Option<f64>)> = idx.iter().map(|&i| (core::seg_name(i), pts(&dir.join(core::seg_name(i))))).collect();
    fs::write(&list, core::concat_list_timed(&dir.display().to_string(), &vids)).map_err(|e| e.to_string())?;
    let v0 = vids.first().and_then(|v| v.1);
    let v1 = vids.last().and_then(|v| v.1).map(|t| t + core::SEG_SECS as f64);
    let parts: Vec<(f64, String)> = audio_files(app).into_iter().filter_map(|(_, p)| Some((pts(&p)?, p.file_name()?.to_string_lossy().to_string()))).collect();
    let audio = match (v0, v1) {
        (Some(v0), Some(v1)) => core::pick_audio(parts.clone(), v0, v1),
        _ => None,
    };
    let alist = dir.join("list-audio.txt");
    let audio = audio.and_then(|(names, off)| {
        let items: Vec<(String, Option<f64>)> = names.into_iter().map(|n| {
            let t = parts.iter().find(|p| p.1 == n).map(|p| p.0);
            (n, t)
        }).collect();
        fs::write(&alist, core::concat_list_timed(&dir.display().to_string(), &items)).ok()?;
        Some(off)
    });
    let alist_s = alist.display().to_string();
    let ok = command(app, &core::concat_args(&list.display().to_string(), audio.map(|off| (alist_s.as_str(), off)), &out.display().to_string()))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|st| st.success());
    if !ok || !out.is_file() {
        return Err("Не получилось сохранить ролик".into());
    }
    let secs = idx.len() as u64 * core::SEG_SECS as u64;
    remember_clip(app, &out, secs);
    Ok((name, secs))
}

fn minutes_text(secs: u64) -> String {
    let m = secs.div_ceil(60);
    let w = match (m % 10, m % 100) {
        (1, x) if x != 11 => "минуту",
        (2..=4, x) if !(12..=14).contains(&x) => "минуты",
        _ => "минут",
    };
    if m <= 1 { "последнюю минуту".into() } else { format!("последние {m} {w}") }
}

/// Alt+F10: сохранить мгновенный повтор
pub fn save_replay(app: &AppHandle) {
    if !installed(app) {
        return;
    }
    if !load(app).replay_on {
        crate::notice::show(app, &format!("Мгновенный повтор выключен · включить: {}", key(app, K_REPLAY)), None, "warn", 6);
        return;
    }
    if SAVING.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    changed(&app);
    std::thread::spawn(move || {
        #[cfg(windows)]
        let r = if load(&app).engine2 { save2(&app) } else { glue(&app, "Повтор", &core::pick_replay(&segments(&app), load(&app).minutes)) };
        #[cfg(not(windows))]
        let r = glue(&app, "Повтор", &core::pick_replay(&segments(&app), load(&app).minutes));
        SAVING.store(false, Ordering::SeqCst);
        match r {
            Ok((_, secs)) => {
                trim_clips(&app);
                if load(&app).n_saved {
                    crate::notice::show(&app, &format!("Сохранено: {}", minutes_text(secs)), Some(key(&app, K_PANEL).as_str()), "check", 6);
                }
            }
            Err(e) => crate::notice::show(&app, &e, None, "warn", 6),
        }
        changed(&app);
    });
}

/// Alt+F9: начать или остановить запись
pub fn toggle_record(app: &AppHandle) {
    if !installed(app) {
        return;
    }
    if load(app).engine2 {
        crate::notice::show(app, "В новом механизме пока есть только повтор — обычная запись будет в следующей версии", None, "warn", 6);
        return;
    }
    let mut g = lock();
    match g.record_from {
        None => {
            if g.broken {
                g.broken = false;
                g.fails = 0;
            }
            let next = segments(app).last().map_or(0, |n| n + 1);
            g.record_from = Some(next);
            g.record_started = Some(Instant::now());
            drop(g);
            if load(app).n_record {
                crate::notice::show(app, &format!("Запись идёт · остановить: {}", key(app, K_RECORD)), None, "rec", 5);
            }
            changed(app);
        }
        Some(from) => {
            g.record_from = None;
            let secs = g.record_started.take().map_or(0, |t| t.elapsed().as_secs());
            let replay = load(app).replay_on;
            // Мгновенный повтор выключен — ffmpeg больше не нужен: останавливаем сами, чтобы он дописал последний кусок
            let child = if replay { None } else { g.child.take() };
            let to = segments(app).last().copied();
            drop(g);
            SAVING.store(true, Ordering::SeqCst);
            let app = app.clone();
            changed(&app);
            std::thread::spawn(move || {
                let idx = match child {
                    Some(c) => {
                        stop_child(c);
                        end_audio();
                        core::pick_record(&segments(&app), from, true)
                    }
                    None => {
                        // Ждём, пока закроется кусок, который писался в момент нажатия
                        let to = to.unwrap_or(from);
                        for _ in 0..30 {
                            if segments(&app).last().is_some_and(|&n| n > to) {
                                break;
                            }
                            std::thread::sleep(Duration::from_millis(200));
                        }
                        segments(&app).into_iter().filter(|&i| i >= from && i <= to).collect()
                    }
                };
                let r = glue(&app, "Запись", &idx);
                SAVING.store(false, Ordering::SeqCst);
                match r {
                    Ok(_) => {
                        trim_clips(&app);
                        if load(&app).n_saved {
                            crate::notice::show(&app, &format!("Запись сохранена · {}", core::clock(secs)), Some(key(&app, K_PANEL).as_str()), "check", 6);
                        }
                    }
                    Err(e) => crate::notice::show(&app, &e, None, "warn", 6),
                }
                changed(&app);
            });
        }
    }
}

/// Alt+F1: снимок игры в PNG. Работает и при выключенном повторе
pub fn screenshot(app: &AppHandle) {
    static BUSY: AtomicBool = AtomicBool::new(false);
    if !installed(app) || BUSY.swap(true, Ordering::SeqCst) {
        return;
    }
    // Нажали в самой панели — убираем её, чтобы не попала на снимок
    let panel_open = app.get_webview_window(PANEL).is_some_and(|w| w.is_visible().unwrap_or(false));
    if panel_open {
        hide_panel(app);
    }
    let app = app.clone();
    std::thread::spawn(move || {
        if panel_open {
            std::thread::sleep(Duration::from_millis(300));
        }
        let r = take_shot(&app);
        BUSY.store(false, Ordering::SeqCst);
        match r {
            Ok(()) if load(&app).n_shot => crate::notice::show(&app, "Скриншот сохранён", None, "check", 3),
            Ok(()) => {}
            Err(e) => crate::notice::show(&app, &format!("Скриншот не получился: {e}"), None, "warn", 6),
        }
    });
}

#[cfg(windows)]
fn take_shot(app: &AppHandle) -> Result<(), String> {
    // Повтор включён — берём кадр у него: вторую копию экрана Windows той же программе не даёт
    let asked = ENGINE2.lock().unwrap().as_ref().filter(|e| e.running()).map(|e| e.ask_shot());
    let shot = match asked {
        Some(rx) => rx.recv_timeout(Duration::from_secs(2)).map_err(|_| "игра не отдала кадр".to_string())??,
        None => crate::rec2::snapshot()?,
    };
    let dir = shots_dir(app);
    fs::create_dir_all(&dir).map_err(|_| format!("не могу создать папку {}", dir.display()))?;
    let (y, mo, d, h, mi, s) = local_now();
    let path = (1..100).map(|n| dir.join(core::shot_name(y, mo, d, h, mi, s, n))).find(|p| !p.exists()).ok_or("слишком много снимков")?;
    core::write_png(&path, shot.w, shot.h, &shot.bgra).map_err(|e| {
        let _ = fs::remove_file(&path);
        e
    })
}
#[cfg(not(windows))]
fn take_shot(_app: &AppHandle) -> Result<(), String> {
    Err("только на Windows".into())
}

/// Ctrl+Alt+M: микрофон в записи вкл/выкл (на лету, без перезапуска)
pub fn toggle_mic(app: &AppHandle) {
    if !installed(app) {
        return;
    }
    let mut s = load(app);
    s.mic = !s.mic;
    let _ = store(app, &s);
    let _ = load(app);
    let text = if s.mic { "Микрофон в записи включён" } else { "Микрофон в записи выключен" };
    if s.n_mic {
        crate::notice::show(app, text, None, if s.mic { "check" } else { "info" }, 4);
    }
    changed(app);
}

/// Alt+Shift+F10: включить или выключить мгновенный повтор
pub fn toggle_replay(app: &AppHandle) {
    if !installed(app) {
        return;
    }
    let mut s = load(app);
    s.replay_on = !s.replay_on;
    let _ = store(app, &s);
    if s.replay_on {
        let mut g = lock();
        g.broken = false;
        g.fails = 0;
    }
    let text = if s.replay_on {
        format!("Мгновенный повтор включён · сохранить: {}", key(app, K_SAVE))
    } else {
        "Мгновенный повтор выключен".to_string()
    };
    if s.n_replay {
        crate::notice::show(app, &text, None, if s.replay_on { "rec" } else { "info" }, 5);
    }
    changed(app);
}

// ---------- клавиши ----------

/// Клавиша действия, как её показать игроку
fn key(app: &AppHandle, i: usize) -> String {
    crate::hotkeys_core::pretty(&load(app).keys[i])
}

/// Клавиши и названия записи — для проверки, не занято ли сочетание (только когда запись установлена)
pub fn configured_keys(app: &AppHandle) -> Vec<(&'static str, &'static str, String)> {
    if !installed(app) {
        return vec![];
    }
    let s = load(app);
    KEY_IDS.iter().zip(core::KEY_NAMES).zip(s.keys).map(|((id, n), k)| (*id, n, k)).collect()
}

/// Назначить клавишу действия; false — сочетание заняла другая программа (сработают обе)
fn bind_key(app: &AppHandle, i: usize, combo: &str) -> bool {
    let r = crate::hotkeys::bind(app, KEY_IDS[i], combo, move |app, pressed| {
        if !pressed {
            return;
        }
        match i {
            K_RECORD => toggle_record(app),
            K_SAVE => save_replay(app),
            K_REPLAY => toggle_replay(app),
            K_MIC => toggle_mic(app),
            K_SHOT => screenshot(app),
            _ => toggle_panel(app),
        }
    });
    let windows_can = crate::hotkeys_core::parse(combo).is_ok_and(|c| crate::hotkeys_core::windows_can(&c));
    !(windows_can && r == Ok(crate::hotkeys::How::Shared))
}

fn keys(app: &AppHandle, on: bool) {
    if KEYS_ON.swap(on, Ordering::SeqCst) == on {
        return;
    }
    if !on {
        for id in KEY_IDS {
            crate::hotkeys::unbind(app, id);
        }
        return;
    }
    let s = load(app);
    let busy: Vec<String> = (0..KEY_IDS.len()).filter(|&i| !bind_key(app, i, &s.keys[i])).map(|i| crate::hotkeys_core::pretty(&s.keys[i])).collect();
    if !busy.is_empty() {
        let app = app.clone();
        let text = format!("{} заняты другой программой — сработают обе. Сменить: Настройки → Клавиши", busy.join(", "));
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(4));
            crate::notice::show(&app, &text, None, "warn", 10);
        });
    }
}

// ---------- панель слева ----------

fn panel(app: &AppHandle) -> Option<tauri::WebviewWindow> {
    if let Some(w) = app.get_webview_window(PANEL) {
        return Some(w);
    }
    WebviewWindowBuilder::new(app, PANEL, WebviewUrl::App("rec.html".into()))
        .title("NOVA HELPER — запись и откат")
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .visible(false)
        .build()
        .ok()
}

/// Слева на мониторе игры, на всю высоту, ~26% ширины (как 507 px на 1920)
fn place(w: &tauri::WebviewWindow) {
    use tauri::{PhysicalPosition, PhysicalSize, Position, Size};
    if let Some(m) = crate::pins::game_monitor(w) {
        let (p, s) = (m.position(), m.size());
        let width = (s.width as f64 * 507.0 / 1920.0).round().max(380.0) as u32;
        let _ = w.set_position(Position::Physical(PhysicalPosition::new(p.x, p.y)));
        // На 1 пиксель ниже экрана — иначе Windows сочтёт окно полноэкранным
        let _ = w.set_size(Size::Physical(PhysicalSize::new(width, s.height.saturating_sub(1))));
    }
}

pub fn toggle_panel(app: &AppHandle) {
    if app.get_webview_window(PANEL).is_some_and(|w| w.is_visible().unwrap_or(false)) {
        hide_panel(app);
        return;
    }
    let Some(w) = panel(app) else { return };
    let fg = crate::gamemenu::win::foreground();
    if fg != 0 && fg != crate::pins::hwnd_of(&w) {
        PREVIOUS.store(fg, Ordering::Relaxed);
    }
    place(&w);
    let _ = w.show();
    crate::pins::raise_window(&w);
    let _ = w.set_focus();
    let _ = w.emit("rec-panel-shown", ());
    // Esc закрывает панель (или возвращает на шаг назад), даже если окно игры перехватило фокус
    let _ = crate::hotkeys::bind(app, "rec_esc", "Escape", |app, pressed| {
        if pressed {
            if let Some(w) = app.get_webview_window(PANEL) {
                let _ = w.emit("rec-esc", ());
            }
        }
    });
    changed(app);
}

pub fn hide_panel(app: &AppHandle) {
    let Some(w) = app.get_webview_window(PANEL) else { return };
    if !w.is_visible().unwrap_or(false) {
        return;
    }
    crate::hotkeys::unbind(app, "rec_esc");
    crate::pins::hide_window(&w);
    crate::gamemenu::win::activate(PREVIOUS.swap(0, Ordering::Relaxed));
    crate::pins::raise_overlays_soon(app);
}

// ---------- установка ----------

async fn install(app: &AppHandle) -> Result<(), String> {
    let net = |e: reqwest::Error| -> String {
        if e.is_timeout() || e.is_connect() { "Нет связи с GitHub. Проверьте интернет и попробуйте ещё раз.".into() } else { format!("Не удалось скачать: {e}") }
    };
    let http = reqwest::Client::builder().timeout(Duration::from_secs(60 * 20)).build().map_err(|e| e.to_string())?;
    let root = tools_dir(app);
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let tmp = root.join("ffmpeg.zip.part");
    let mut out = fs::File::create(&tmp).map_err(|e| e.to_string())?;
    let mut resp = http.get(TOOLS_URL).send().await.map_err(net)?.error_for_status().map_err(net)?;
    let mut hasher = Sha256::new();
    let (mut got, mut last) = (0u64, Instant::now());
    while let Some(chunk) = resp.chunk().await.map_err(net)? {
        out.write_all(&chunk).map_err(|e| e.to_string())?;
        hasher.update(&chunk);
        got += chunk.len() as u64;
        if last.elapsed() > Duration::from_millis(150) {
            last = Instant::now();
            let _ = app.emit("rec-install", (got, TOOLS_SIZE));
        }
    }
    drop(out);
    if got != TOOLS_SIZE || format!("{:x}", hasher.finalize()) != TOOLS_SHA256 {
        let _ = fs::remove_file(&tmp);
        return Err("Файл скачался не полностью или повреждён. Попробуйте ещё раз.".into());
    }
    let (t2, r2) = (tmp.clone(), root.clone());
    tokio::task::spawn_blocking(move || -> Result<(), String> {
        let f = fs::File::open(&t2).map_err(|e| e.to_string())?;
        let mut z = zip::ZipArchive::new(f).map_err(|e| e.to_string())?;
        z.extract(&r2).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;
    let _ = fs::remove_file(&tmp);
    fs::write(root.join("version.txt"), TOOLS_VERSION).map_err(|e| e.to_string())?;
    Ok(())
}

// ---------- команды интерфейса ----------

/// Микрофоны и устройства вывода — для выбора в настройках
#[tauri::command]
pub async fn rec_devices() -> (Vec<String>, Vec<String>) {
    crate::rec_audio::devices()
}

#[tauri::command]
pub async fn rec_state(app: AppHandle) -> RecState {
    state(&app)
}

#[tauri::command]
pub async fn rec_install(app: AppHandle) -> Result<RecState, String> {
    if !ALLOWED.load(Ordering::SeqCst) {
        return Err("Плагин пока доступен только команде".into());
    }
    if INSTALLING.swap(true, Ordering::SeqCst) {
        return Err("Установка уже идёт".into());
    }
    changed(&app);
    let r = install(&app).await;
    INSTALLING.store(false, Ordering::SeqCst);
    if let Err(e) = r {
        changed(&app);
        return Err(e);
    }
    start(&app);
    crate::notice::show(&app, &format!("Запись и откат установлены · панель: {}", key(&app, K_PANEL)), None, "check", 8);
    changed(&app);
    Ok(state(&app))
}

/// Остановить плагин, не удаляя его: сторож, клавиши, запись, звук
fn pause(app: &AppHandle) {
    WATCHING.store(false, Ordering::SeqCst);
    #[cfg(windows)]
    if let Some(en) = ENGINE2.lock().unwrap().take() { en.stop(); }
    keys(app, false);
    hide_panel(app);
    let child = {
        let mut g = lock();
        g.record_from = None;
        g.record_started = None;
        g.child.take()
    };
    if let Some(c) = child {
        stop_child(c);
    }
    end_audio();
}

/// Разрешить или запретить плагин (окно программы знает, в команде ли игрок). Запрет — плагин сразу замолкает.
#[tauri::command]
pub fn rec_allow(app: AppHandle, on: bool) -> RecState {
    let was = ALLOWED.swap(on, Ordering::SeqCst);
    if on && !was {
        start(&app);
        changed(&app);
    } else if !on && was {
        pause(&app);
        changed(&app);
    }
    state(&app)
}

#[tauri::command]
pub fn rec_remove(app: AppHandle) -> Result<RecState, String> {
    WATCHING.store(false, Ordering::SeqCst);
    #[cfg(windows)]
    if let Some(en) = ENGINE2.lock().unwrap().take() { en.stop(); }
    keys(&app, false);
    hide_panel(&app);
    let child = {
        let mut g = lock();
        g.record_from = None;
        g.record_started = None;
        g.child.take()
    };
    if let Some(c) = child {
        stop_child(c);
    }
    end_audio();
    let mut s = load(&app);
    s.replay_on = false;
    let _ = store(&app, &s);
    clear_segments(&app);
    fs::remove_dir_all(tools_dir(&app)).map_err(|e| format!("Не удалось удалить: {e}"))?;
    changed(&app);
    Ok(state(&app))
}

#[tauri::command]
pub async fn rec_save_settings(app: AppHandle, settings: RecSettings) -> Result<RecState, String> {
    let old = load(&app);
    // Клавиши меняются только через rec_set_key (с проверкой)
    let mut new = RecSettings { replay_on: old.replay_on, keys: old.keys.clone(), ..settings }.sanitized();
    // Пока идёт повтор или запись, то, что потребовало бы перезапуска, не меняем (в интерфейсе эти пункты закрыты)
    if old.replay_on || lock().record_from.is_some() {
        new.res = old.res.clone();
        new.fps = old.fps;
        new.minutes = old.minutes;
        new.mbps = old.mbps;
        new.tracks = old.tracks.clone();
        new.engine2 = old.engine2;
        new.mic_dev = old.mic_dev.clone();
        new.sys_dev = old.sys_dev.clone();
    }
    store(&app, &new)?;
    // Громкость — сразу, без перезапуска записи
    crate::rec_audio::MIC_VOL.store(new.mic_vol, Ordering::Relaxed);
    crate::rec_audio::SYS_VOL.store(new.sys_vol, Ordering::Relaxed);
    // Качество или дорожки изменились — ffmpeg перезапускается с новыми настройками (повтор начнётся заново).
    // Микрофон и звук компьютера включаются на лету, без перезапуска.
    if (old.res.as_str(), old.fps, old.tracks.as_str(), old.mbps) != (new.res.as_str(), new.fps, new.tracks.as_str(), new.mbps) {
        let c = lock().child.take();
        if let Some(c) = c {
            stop_child(c);
        }
    }
    // Новый механизм: размер, кадры, длина или сам механизм поменялись — двигатель перезапустится на следующем шаге сторожа
    #[cfg(windows)]
    if (old.res.as_str(), old.fps, old.minutes, old.engine2, old.tracks.as_str(), old.mic_dev.as_str(), old.sys_dev.as_str(), old.mbps) != (new.res.as_str(), new.fps, new.minutes, new.engine2, new.tracks.as_str(), new.mic_dev.as_str(), new.sys_dev.as_str(), new.mbps) {
        if let Some(en) = ENGINE2.lock().unwrap().take() { en.stop(); }
        let mut g = lock();
        g.fails = 0;
        g.broken = false;
    }
    changed(&app);
    Ok(state(&app))
}

/// Сменить клавишу действия (номер — как в настройках); `None` — вернуть все стандартные
#[tauri::command]
pub fn rec_set_key(app: AppHandle, index: Option<usize>, combo: String) -> Result<RecState, String> {
    let mut s = load(&app);
    let new: Vec<String> = match index {
        Some(i) if i < s.keys.len() => {
            let mut k = s.keys.clone();
            k[i] = combo;
            k
        }
        Some(_) => return Err("Нет такого действия".into()),
        None => core::DEFAULT_KEYS.map(String::from).to_vec(),
    };
    // Внутри записи — без повторов; с остальными клавишами хелпера — через общую проверку
    for (i, c) in new.iter().enumerate() {
        crate::hotkeys::check(&app, c, KEY_IDS[i])?;
        if let Some(j) = new.iter().position(|x| crate::hotkeys_core::same(x, c)).filter(|&j| j != i) {
            return Err(format!("{} уже стоит на «{}». Выберите другое сочетание.", crate::hotkeys_core::pretty(c), core::KEY_NAMES[j]));
        }
    }
    s.keys = new;
    store(&app, &s)?;
    if KEYS_ON.load(Ordering::SeqCst) {
        for i in 0..KEY_IDS.len() {
            bind_key(&app, i, &s.keys[i]);
        }
    }
    changed(&app);
    Ok(state(&app))
}

#[tauri::command]
pub fn rec_action(app: AppHandle, action: String) -> RecState {
    if !ALLOWED.load(Ordering::SeqCst) {
        return state(&app);
    }
    match action.as_str() {
        "record" => toggle_record(&app),
        "save" => save_replay(&app),
        "replay" => toggle_replay(&app),
        "hide" => hide_panel(&app),
        "panel" => toggle_panel(&app),
        "mic" => toggle_mic(&app),
        "shot" => screenshot(&app),
        "shots" => {
            let d = shots_dir(&app);
            let _ = fs::create_dir_all(&d);
            let _ = app.opener().open_path(d.display().to_string(), None::<&str>);
        }
        _ => {}
    }
    state(&app)
}

#[tauri::command]
pub async fn rec_open(app: AppHandle, clip: Option<String>) -> Result<(), String> {
    let folder = clips_dir(&app, &load(&app));
    let _ = fs::create_dir_all(&folder);
    match clip {
        // Только имя файла из папки роликов — никаких путей извне
        Some(name) if !name.contains(['/', '\\']) && name.to_lowercase().ends_with(".mp4") => {
            app.opener().open_path(folder.join(name).display().to_string(), None::<&str>).map_err(|e| e.to_string())
        }
        Some(_) => Err("Нет такого ролика".into()),
        None => app.opener().open_path(folder.display().to_string(), None::<&str>).map_err(|e| e.to_string()),
    }
}

/// Превью ролика: маленькая картинка как data:URL
#[tauri::command]
pub async fn rec_thumb(app: AppHandle, clip: String) -> Option<String> {
    use base64::Engine;
    if clip.contains(['/', '\\']) {
        return None;
    }
    let bytes = fs::read(thumbs_dir(&app).join(format!("{clip}.jpg"))).ok()?;
    Some(format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

// ---------- ffmpeg закрывается вместе с хелпером ----------

#[cfg(windows)]
mod job {
    use std::sync::OnceLock;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation, SetInformationJobObject,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    static JOB: OnceLock<isize> = OnceLock::new();

    fn job() -> isize {
        *JOB.get_or_init(|| unsafe {
            let Ok(h) = CreateJobObjectW(None, PCWSTR::null()) else { return 0 };
            let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let _ = SetInformationJobObject(
                h,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const core::ffi::c_void,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            h.0 as isize
        })
    }

    pub fn attach(child: &std::process::Child) {
        use std::os::windows::io::AsRawHandle;
        let j = job();
        if j != 0 {
            unsafe {
                let _ = AssignProcessToJobObject(HANDLE(j as *mut core::ffi::c_void), HANDLE(child.as_raw_handle()));
            }
        }
    }
}

#[cfg(not(windows))]
mod job {
    pub fn attach(_child: &std::process::Child) {}
}

#[cfg(test)]
mod tests {
    use super::minutes_text;

    #[test]
    fn minutes_words() {
        assert_eq!(minutes_text(30), "последнюю минуту");
        assert_eq!(minutes_text(120), "последние 2 минуты");
        assert_eq!(minutes_text(900), "последние 15 минут");
        assert_eq!(minutes_text(21 * 60), "последние 21 минуту");
        assert_eq!(minutes_text(11 * 60), "последние 11 минут");
    }
}
