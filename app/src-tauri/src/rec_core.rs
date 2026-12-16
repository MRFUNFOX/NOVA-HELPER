//! «Запись и откат»: чистая логика без окон и процессов — настройки, битрейт, выбор кусков, аргументы ffmpeg.
//! Вынесена отдельно, чтобы проверяться тестами без Windows (проверено: `rustc --test`).
//!
//! Устройство: ffmpeg одним процессом пишет экран в куски по 2 секунды `seg_000123.ts`.
//! Откат — последние N минут кусков; ручная запись — куски от момента старта до остановки.
//! Сохранение склеивает куски без пережатия (`-c copy`).
//! Звук (16.12.2026): хелпер сам пишет микрофон и звук компьютера и отдаёт их ffmpeg одним потоком
//! на 4 канала (48 кГц, f32): 0–1 — микрофон, 2–3 — звук компьютера — через локальное соединение
//! 127.0.0.1 (ffmpeg подключается к хелперу). ffmpeg смешивает их в одну дорожку или раскладывает на две.
//! stdin остаётся для «q» — бережной остановки (с фильтрами `-shortest` по концу звука не срабатывает).

use serde::{Deserialize, Serialize};

/// Длина одного куска, секунды
pub const SEG_SECS: u32 = 2;
/// Допустимая длина отката, минуты
pub const MIN_MINUTES: u32 = 5;
pub const MAX_MINUTES: u32 = 20;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct RecSettings {
    /// Откат включён (идёт запись «в запас»)
    pub replay_on: bool,
    /// Сколько минут держать наготове
    pub minutes: u32,
    /// «720p» | «1080p» | «1440p» | «native»
    pub res: String,
    /// 30 или 60
    pub fps: u32,
    /// Папка для роликов; пусто — «Видео/NOVA HELPER»
    pub folder: String,
    /// Писать микрофон
    pub mic: bool,
    /// Писать звук компьютера (игра, Discord, музыка)
    pub sys: bool,
    /// «mix» — одной дорожкой, «split» — две дорожки: звук компьютера и микрофон
    pub tracks: String,
    /// Битрейт видео, Мбит/с; 0 — подобрать по разрешению и кадрам
    pub mbps: u32,
    /// Клавиши в порядке KEY_NAMES: запись, сохранить повтор, повтор вкл/выкл, панель, микрофон
    pub keys: Vec<String>,
}

/// Клавиши записи по умолчанию (порядок как в RecSettings.keys)
pub const DEFAULT_KEYS: [&str; 5] = ["Alt+F9", "Alt+F10", "Alt+Shift+F10", "Alt+X", "Ctrl+Alt+M"];
/// Названия действий для игрока
pub const KEY_NAMES: [&str; 5] = ["Запись", "Сохранить повтор", "Мгновенный повтор", "Панель записи", "Микрофон"];

impl Default for RecSettings {
    fn default() -> Self {
        Self { replay_on: false, minutes: 15, res: "1080p".into(), fps: 60, folder: String::new(), mic: true, sys: true, tracks: "mix".into(), mbps: 0, keys: DEFAULT_KEYS.map(String::from).to_vec() }
    }
}

impl RecSettings {
    /// Привести к допустимым значениям (файл могли править руками)
    pub fn sanitized(mut self) -> Self {
        self.minutes = self.minutes.clamp(MIN_MINUTES, MAX_MINUTES);
        if !["720p", "1080p", "1440p", "native"].contains(&self.res.as_str()) {
            self.res = "1080p".into();
        }
        if self.fps != 30 && self.fps != 60 {
            self.fps = 60;
        }
        if self.tracks != "split" {
            self.tracks = "mix".into();
        }
        if !MBPS.contains(&self.mbps) {
            self.mbps = 0;
        }
        // Пусто или старые настройки без клавиш — стандартные
        self.keys.resize(DEFAULT_KEYS.len(), String::new());
        for (k, d) in self.keys.iter_mut().zip(DEFAULT_KEYS) {
            if k.trim().is_empty() {
                *k = d.into();
            }
        }
        self
    }
}

/// Варианты битрейта в настройках, Мбит/с (0 — авто)
pub const MBPS: [u32; 7] = [0, 10, 15, 20, 30, 40, 50];

/// Битрейт видео с учётом настройки, кбит/с
pub fn video_kbps(s: &RecSettings) -> u32 {
    if s.mbps > 0 { s.mbps * 1000 } else { bitrate_kbps(&s.res, s.fps) }
}

/// Размер картинки в ролике по выбору; `None` — как в игре (без масштабирования)
pub fn target_size(res: &str) -> Option<(u32, u32)> {
    match res {
        "720p" => Some((1280, 720)),
        "1080p" => Some((1920, 1080)),
        "1440p" => Some((2560, 1440)),
        _ => None,
    }
}

/// Битрейт видео, кбит/с: хватает для чёткой картинки без лишнего веса файлов
pub fn bitrate_kbps(res: &str, fps: u32) -> u32 {
    let base = match res {
        "720p" => 6000,
        "1440p" => 24000,
        "native" => 20000,
        _ => 14000,
    };
    if fps >= 60 { base * 3 / 2 } else { base }
}

/// Сколько места займёт мгновенный повтор, МБ (для строки в настройках)
pub fn replay_size_mb(s: &RecSettings) -> u32 {
    (video_kbps(s) as u64 * 60 * s.minutes as u64 / 8 / 1000) as u32
}

/// Номер куска из имени `seg_000123.ts`
pub fn seg_index(name: &str) -> Option<u64> {
    name.strip_prefix("seg_")?.strip_suffix(".ts")?.parse().ok()
}

pub fn seg_name(i: u64) -> String {
    format!("seg_{i:06}.ts")
}

/// Сколько кусков держит откат длиной `minutes` минут
pub fn keep_count(minutes: u32) -> u64 {
    (minutes.clamp(MIN_MINUTES, MAX_MINUTES) * 60 / SEG_SECS) as u64
}

/// Какие куски можно удалить: всё старше окна отката (с запасом на склейку) и старше начала ручной записи.
/// `newest` — номер последнего (пишущегося) куска. `record_from` — с какого куска идёт ручная запись.
pub fn stale(indices: &[u64], newest: u64, minutes: u32, record_from: Option<u64>) -> Vec<u64> {
    let window = keep_count(minutes) + 3;
    let floor = newest.saturating_sub(window);
    indices
        .iter()
        .copied()
        .filter(|&i| i < floor && record_from.map_or(true, |r| i < r))
        .collect()
}

/// Куски для сохранения отката: последние `minutes` минут, без последнего (он ещё пишется),
/// подряд без дыр (после перезапуска записи старше разрыва не берём).
pub fn pick_replay(indices: &[u64], minutes: u32) -> Vec<u64> {
    let mut v: Vec<u64> = indices.to_vec();
    v.sort_unstable();
    v.pop(); // самый новый ещё пишется
    let n = keep_count(minutes) as usize;
    let start = v.len().saturating_sub(n);
    let tail = &v[start..];
    contiguous_tail(tail)
}

/// Куски ручной записи: от `from` до последнего закрытого; `finished` — запись остановлена и ffmpeg дописал последний
pub fn pick_record(indices: &[u64], from: u64, finished: bool) -> Vec<u64> {
    let mut v: Vec<u64> = indices.iter().copied().filter(|&i| i >= from).collect();
    v.sort_unstable();
    if !finished {
        v.pop();
    }
    v
}

/// Оставить хвост без дыр: идём с конца, пока номера идут подряд
fn contiguous_tail(v: &[u64]) -> Vec<u64> {
    if v.is_empty() {
        return vec![];
    }
    let mut start = v.len() - 1;
    while start > 0 && v[start - 1] + 1 == v[start] {
        start -= 1;
    }
    v[start..].to_vec()
}

/// Файл списка для склейки ffmpeg (`-f concat`): путь в одинарных кавычках, обратная косая — в прямую
pub fn concat_list(dir: &str, indices: &[u64]) -> String {
    let d = dir.replace('\\', "/").replace('\'', "'\\''");
    indices.iter().map(|&i| format!("file '{}/{}'\n", d, seg_name(i))).collect()
}

/// Видеокодеры по порядку предпочтения: сначала блок видеокарты, потом программный Windows
/// Звук, который хелпер отдаёт ffmpeg: частота и число каналов (микрофон L R, компьютер L R)
pub const AUDIO_RATE: u32 = 48_000;
pub const AUDIO_CH: usize = 4;

pub const ENCODERS: [&str; 4] = ["h264_nvenc", "h264_amf", "h264_qsv", "h264_mf"];

/// Источник захвата экрана
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Source {
    /// Duplication API, и кадр не покидает видеокарту: захват → (уменьшение) → кодер видеокарты.
    /// Без копирования в память компьютера — иначе игра и запись ждут друг друга и видео дёргается (16.12.2026)
    DdagrabGpu,
    /// Duplication API (Windows 8+), кадр копируется в память компьютера
    Ddagrab,
    /// Запасной вариант
    Gdigrab,
}

/// Кодер видеокарты: принимает кадры прямо с видеокарты
pub fn gpu_encoder(encoder: &str) -> bool {
    matches!(encoder, "h264_nvenc" | "h264_amf" | "h264_qsv")
}

/// Аргументы ffmpeg: захват → куски по 2 секунды. `segment_start` — с какого номера продолжать нумерацию.
/// `monitor` — номер монитора (для ddagrab), `origin`/`size` — его положение и размер (для gdigrab).
#[allow(clippy::too_many_arguments)]
pub fn capture_args(
    src: Source,
    encoder: &str,
    s: &RecSettings,
    monitor: u32,
    origin: (i32, i32),
    size: (u32, u32),
    dir: &str,
    segment_start: u64,
    audio_port: u16,
) -> Vec<String> {
    let fps = s.fps.to_string();
    let mut a: Vec<String> = ["-hide_banner", "-loglevel", "error", "-y"].iter().map(|x| x.to_string()).collect();
    let scale = target_size(&s.res).map(|(w, h)| format!("scale={w}:{h}:flags=fast_bilinear,")).unwrap_or_default();
    // Кодер Windows (h264_mf) кадры с видеокарты не берёт — для него обычный путь
    let src = if src == Source::DdagrabGpu && !gpu_encoder(encoder) { Source::Ddagrab } else { src };
    let vf = match src {
        Source::DdagrabGpu => {
            a.extend(["-f", "lavfi", "-i"].map(String::from));
            a.push(format!("ddagrab=output_idx={monitor}:framerate={}:draw_mouse=0", s.fps));
            let scale = target_size(&s.res).filter(|t| *t != size).map(|(w, h)| format!("scale_d3d11=width={w}:height={h},")).unwrap_or_default();
            if encoder == "h264_qsv" {
                format!("[0:v]{scale}hwmap=derive_device=qsv,format=qsv[v]")
            } else {
                format!("[0:v]{scale}null[v]")
            }
        }
        Source::Ddagrab => {
            a.extend(["-f", "lavfi", "-i"].map(String::from));
            a.push(format!("ddagrab=output_idx={monitor}:framerate={}:draw_mouse=0", s.fps));
            format!("[0:v]hwdownload,format=bgra,{scale}format=yuv420p[v]")
        }
        Source::Gdigrab => {
            a.extend(["-f", "gdigrab", "-framerate"].map(String::from));
            a.push(fps.clone());
            a.extend(["-draw_mouse", "0", "-offset_x"].map(String::from));
            a.push(origin.0.to_string());
            a.push("-offset_y".into());
            a.push(origin.1.to_string());
            a.push("-video_size".into());
            a.push(format!("{}x{}", size.0, size.1));
            a.push("-i".into());
            a.push("desktop".into());
            format!("[0:v]{scale}format=yuv420p[v]")
        }
    };
    // Звук от хелпера по локальному соединению: 4 канала — микрофон (0, 1) и компьютер (2, 3)
    a.extend(["-f", "f32le", "-ar"].map(String::from));
    a.push(AUDIO_RATE.to_string());
    a.push("-ac".into());
    a.push(AUDIO_CH.to_string());
    a.push("-i".into());
    a.push(format!("tcp://127.0.0.1:{audio_port}"));
    let af = if s.tracks == "split" {
        // Дорожка 1 — звук компьютера, дорожка 2 — микрофон
        "[1:a]pan=stereo|c0=c2|c1=c3[a1];[1:a]pan=stereo|c0=c0|c1=c1[a2]".to_string()
    } else {
        "[1:a]pan=stereo|c0=c0+c2|c1=c1+c3,alimiter=limit=0.95[a1]".to_string()
    };
    a.push("-filter_complex".into());
    a.push(format!("{vf};{af}"));
    a.extend(["-map", "[v]", "-map", "[a1]"].map(String::from));
    if s.tracks == "split" {
        a.extend(["-map", "[a2]"].map(String::from));
    }
    a.push("-c:v".into());
    a.push(encoder.into());
    if encoder == "h264_nvenc" {
        a.extend(["-preset", "p3", "-tune", "ll"].map(String::from));
    }
    a.push("-b:v".into());
    a.push(format!("{}k", video_kbps(s)));
    // Ключевой кадр в начале каждого куска — каждый кусок можно склеивать отдельно
    let gop = (s.fps * SEG_SECS).to_string();
    a.extend(["-g".into(), gop.clone(), "-keyint_min".into(), gop]);
    a.extend(["-c:a", "aac", "-b:a", "160k", "-ar"].map(String::from));
    a.push(AUDIO_RATE.to_string());
    a.extend(["-f", "segment", "-segment_time"].map(String::from));
    a.push(SEG_SECS.to_string());
    a.extend(["-segment_format", "mpegts", "-reset_timestamps", "1", "-segment_start_number"].map(String::from));
    a.push(segment_start.to_string());
    a.push(format!("{}/seg_%06d.ts", dir.replace('\\', "/")));
    a
}

/// Короткая проверка: кодер работает на этом компьютере (1 секунда тестовой картинки в никуда)
pub fn probe_args(encoder: &str) -> Vec<String> {
    ["-hide_banner", "-loglevel", "error", "-nostdin", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30", "-t", "1", "-c:v", encoder, "-b:v", "2000k", "-pix_fmt", "yuv420p", "-f", "null", "-"]
        .iter()
        .map(|x| x.to_string())
        .collect()
}

/// Аргументы склейки кусков в mp4 без пережатия
pub fn concat_args(list_path: &str, out_path: &str) -> Vec<String> {
    ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-f", "concat", "-safe", "0", "-i", list_path, "-map", "0", "-c", "copy", "-bsf:a", "aac_adtstoasc", "-movflags", "+faststart", out_path]
        .iter()
        .map(|x| x.to_string())
        .collect()
}

/// Имя ролика: «Откат 2026-12-12 00-15-30.mp4» (без двоеточий — Windows их не принимает)
pub fn clip_name(kind: &str, y: i32, mo: u32, d: u32, h: u32, mi: u32, s: u32) -> String {
    format!("{kind} {y:04}-{mo:02}-{d:02} {h:02}-{mi:02}-{s:02}.mp4")
}

/// Время «02:14» / «1:02:14» для таймера записи
pub fn clock(secs: u64) -> String {
    let (h, m, s) = (secs / 3600, secs % 3600 / 60, secs % 60);
    if h > 0 { format!("{h}:{m:02}:{s:02}") } else { format!("{m:02}:{s:02}") }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Настоящий ffmpeg (тот же, что скачивает хелпер): проверка, что он принимает наши параметры.
    /// Запускается, только если задан NOVA_FFMPEG (проверка сборки на GitHub). Экран заменён тестовой картинкой.
    #[test]
    fn real_ffmpeg_accepts_args() {
        use std::io::Write;
        let Ok(bin) = std::env::var("NOVA_FFMPEG") else { return };
        // Фильтры и кодеры для захвата прямо с видеокарты есть в этой сборке
        let filters = std::process::Command::new(&bin).args(["-hide_banner", "-filters"]).output().unwrap();
        let filters = String::from_utf8_lossy(&filters.stdout);
        for f in ["ddagrab", "scale_d3d11", "hwmap", "hwdownload"] {
            assert!(filters.lines().any(|l| l.split_whitespace().nth(1) == Some(f)), "нет фильтра {f}");
        }
        for enc in ["h264_nvenc", "h264_amf", "h264_qsv"] {
            let h = std::process::Command::new(&bin).args(["-hide_banner", "-h", &format!("encoder={enc}")]).output().unwrap();
            let h = String::from_utf8_lossy(&h.stdout);
            assert!(h.contains("d3d11") || h.contains("qsv"), "{enc} не берёт кадры с видеокарты: {h}");
        }
        for tracks in ["mix", "split"] {
            let dir = std::env::temp_dir().join(format!("nova-rec-test-{tracks}"));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).unwrap();
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            let port = listener.local_addr().unwrap().port();
            let feeder = std::thread::spawn(move || {
                if let Ok((mut c, _)) = listener.accept() {
                    let chunk = vec![0u8; (AUDIO_RATE as usize / 100) * AUDIO_CH as usize * 4];
                    for _ in 0..600 {
                        if c.write_all(&chunk).is_err() { break }
                        std::thread::sleep(std::time::Duration::from_millis(10));
                    }
                }
            });
            let s = RecSettings { tracks: tracks.into(), fps: 30, res: "720p".into(), ..Default::default() }.sanitized();
            let mut a = capture_args(Source::Gdigrab, "mpeg4", &s, 0, (0, 0), (1280, 720), dir.to_str().unwrap(), 0, port);
            let from = a.iter().position(|x| x == "gdigrab").unwrap() - 1;
            let to = a.iter().position(|x| x == "desktop").unwrap();
            a.splice(from..=to, ["-f", "lavfi", "-i", "testsrc=size=1280x720:rate=30"].map(String::from));
            let mut child = std::process::Command::new(&bin).args(&a)
                .stdin(std::process::Stdio::piped()).stderr(std::process::Stdio::piped()).spawn().unwrap();
            std::thread::sleep(std::time::Duration::from_secs(5));
            let _ = child.stdin.take().unwrap().write_all(b"q");
            let out = child.wait_with_output().unwrap();
            let err = String::from_utf8_lossy(&out.stderr);
            assert!(out.status.success(), "ffmpeg ({tracks}): {err}");
            let segs = std::fs::read_dir(&dir).unwrap().filter(|e| e.as_ref().unwrap().path().extension().map_or(false, |x| x == "ts")).count();
            assert!(segs >= 2, "ffmpeg ({tracks}) записал кусков: {segs}; {err}");
            let _ = feeder.join();
        }
    }

    #[test]
    fn settings_are_clamped() {
        let s = RecSettings { minutes: 99, res: "4k".into(), fps: 144, ..Default::default() }.sanitized();
        assert_eq!((s.minutes, s.res.as_str(), s.fps), (20, "1080p", 60));
        let s = RecSettings { minutes: 1, ..Default::default() }.sanitized();
        assert_eq!(s.minutes, 5);
    }

    #[test]
    fn sizes_and_bitrates() {
        assert_eq!(target_size("1080p"), Some((1920, 1080)));
        assert_eq!(target_size("native"), None);
        assert_eq!(bitrate_kbps("1080p", 30), 14000);
        assert_eq!(bitrate_kbps("1080p", 60), 21000);
        // 15 минут 1080p60 ≈ 2,3 ГБ
        let mb = replay_size_mb(&RecSettings::default());
        assert!((2200..2400).contains(&mb), "{mb}");
    }

    #[test]
    fn seg_names_roundtrip() {
        assert_eq!(seg_name(123), "seg_000123.ts");
        assert_eq!(seg_index("seg_000123.ts"), Some(123));
        assert_eq!(seg_index("list.txt"), None);
        assert_eq!(seg_index("seg_abc.ts"), None);
        assert_eq!(keep_count(15), 450);
    }

    #[test]
    fn stale_keeps_window_and_recording() {
        let all: Vec<u64> = (0..1000).collect();
        // откат 5 минут = 150 кусков (+3 запаса): от 999 держим 846..
        let old = stale(&all, 999, 5, None);
        assert_eq!(*old.last().unwrap(), 845);
        assert_eq!(old.len(), 846);
        // ручная запись с 500: ничего свежее 500 не удаляем
        let old = stale(&all, 999, 5, Some(500));
        assert_eq!(*old.last().unwrap(), 499);
        // запись началась давно, окно отката уже уехало — всё равно держим от начала записи
        let old = stale(&all, 999, 5, Some(100));
        assert_eq!(*old.last().unwrap(), 99);
        // нечего удалять
        assert!(stale(&[0, 1, 2], 2, 15, None).is_empty());
    }

    #[test]
    fn replay_picks_last_closed_without_gaps() {
        let v: Vec<u64> = (10..20).collect();
        // последний (19) ещё пишется
        assert_eq!(pick_replay(&v, 5), (10..19).collect::<Vec<_>>());
        // короткий откат: хватает последних
        let long: Vec<u64> = (0..1000).collect();
        let p = pick_replay(&long, 5);
        assert_eq!((p.len(), p[0], *p.last().unwrap()), (150, 849, 998));
        // дыра после перезапуска записи: берём только то, что после дыры
        let gap = vec![1, 2, 3, 4, 10, 11, 12, 13];
        assert_eq!(pick_replay(&gap, 5), vec![10, 11, 12]);
        assert!(pick_replay(&[7], 5).is_empty());
        assert!(pick_replay(&[], 5).is_empty());
    }

    #[test]
    fn record_picks_from_start() {
        let v: Vec<u64> = (0..30).collect();
        assert_eq!(pick_record(&v, 25, false), vec![25, 26, 27, 28]);
        assert_eq!(pick_record(&v, 25, true), vec![25, 26, 27, 28, 29]);
        assert!(pick_record(&v, 40, true).is_empty());
    }

    #[test]
    fn concat_list_escapes_path() {
        let t = concat_list("C:\\Users\\O'Neil\\seg", &[1, 2]);
        assert_eq!(t, "file 'C:/Users/O'\\''Neil/seg/seg_000001.ts'\nfile 'C:/Users/O'\\''Neil/seg/seg_000002.ts'\n");
    }

    #[test]
    fn ddagrab_args() {
        let s = RecSettings::default();
        let a = capture_args(Source::Ddagrab, "h264_nvenc", &s, 1, (0, 0), (1920, 1080), "C:\\tmp\\rec", 5, 50123);
        let j = a.join(" ");
        assert!(j.contains("ddagrab=output_idx=1:framerate=60:draw_mouse=0"), "{j}");
        assert!(j.contains("[0:v]hwdownload,format=bgra,scale=1920:1080:flags=fast_bilinear,format=yuv420p[v]"), "{j}");
        assert!(j.contains("-f f32le -ar 48000 -ac 4 -i tcp://127.0.0.1:50123"), "{j}");
        assert!(j.contains("pan=stereo|c0=c0+c2|c1=c1+c3"), "{j}");
        assert!(j.contains("-map [v] -map [a1] -c:v"), "{j}");
        assert!(!j.contains("[a2]"), "{j}");
        assert!(j.contains("-c:a aac -b:a 160k"), "{j}");
        assert!(j.contains("-c:v h264_nvenc -preset p3 -tune ll -b:v 21000k"), "{j}");
        assert!(j.contains("-g 120 -keyint_min 120"), "{j}");
        assert!(j.contains("-segment_start_number 5"), "{j}");
        assert!(j.ends_with("C:/tmp/rec/seg_%06d.ts"), "{j}");
    }

    #[test]
    fn gpu_path_keeps_frames_on_card() {
        let s = RecSettings::default();
        let j = capture_args(Source::DdagrabGpu, "h264_nvenc", &s, 0, (0, 0), (1920, 1080), "d", 0, 1).join(" ");
        assert!(j.contains("[0:v]null[v]"), "{j}");
        assert!(!j.contains("hwdownload"), "{j}");
        let j = capture_args(Source::DdagrabGpu, "h264_amf", &s, 0, (0, 0), (2560, 1440), "d", 0, 1).join(" ");
        assert!(j.contains("[0:v]scale_d3d11=width=1920:height=1080,null[v]"), "{j}");
        let j = capture_args(Source::DdagrabGpu, "h264_qsv", &s, 0, (0, 0), (1920, 1080), "d", 0, 1).join(" ");
        assert!(j.contains("[0:v]hwmap=derive_device=qsv,format=qsv[v]"), "{j}");
        // Кодер Windows — обычный путь через память
        let j = capture_args(Source::DdagrabGpu, "h264_mf", &s, 0, (0, 0), (1920, 1080), "d", 0, 1).join(" ");
        assert!(j.contains("hwdownload,format=bgra"), "{j}");
    }

    #[test]
    fn gdigrab_and_native_args() {
        let s = RecSettings { res: "native".into(), fps: 30, ..Default::default() };
        let j = capture_args(Source::Gdigrab, "h264_mf", &s, 0, (-1920, 0), (1920, 1080), "d", 0, 50123).join(" ");
        assert!(j.contains("-f gdigrab -framerate 30 -draw_mouse 0 -offset_x -1920 -offset_y 0 -video_size 1920x1080 -i desktop"), "{j}");
        assert!(j.contains("[0:v]format=yuv420p[v]"), "{j}");
        assert!(!j.contains("nvenc"), "{j}");
    }

    #[test]
    fn bitrate_setting() {
        let s = RecSettings { mbps: 30, ..Default::default() };
        assert_eq!(video_kbps(&s), 30_000);
        assert!(capture_args(Source::Ddagrab, "h264_mf", &s, 0, (0, 0), (1920, 1080), "d", 0, 1).join(" ").contains("-b:v 30000k"));
        assert_eq!(video_kbps(&RecSettings::default()), 21_000);
        assert_eq!(RecSettings { mbps: 33, ..Default::default() }.sanitized().mbps, 0);
    }

    #[test]
    fn split_tracks() {
        let s = RecSettings { tracks: "split".into(), ..Default::default() };
        let j = capture_args(Source::Ddagrab, "h264_mf", &s, 0, (0, 0), (1920, 1080), "d", 0, 50123).join(" ");
        assert!(j.contains("[1:a]pan=stereo|c0=c2|c1=c3[a1];[1:a]pan=stereo|c0=c0|c1=c1[a2]"), "{j}");
        assert!(j.contains("-map [v] -map [a1] -map [a2]"), "{j}");
        let s = RecSettings { tracks: "abc".into(), ..Default::default() }.sanitized();
        assert_eq!(s.tracks, "mix");
        let j = concat_args("l.txt", "o.mp4").join(" ");
        assert!(j.contains("-map 0 -c copy -bsf:a aac_adtstoasc"), "{j}");
    }

    #[test]
    fn names_and_clock() {
        assert_eq!(clip_name("Повтор", 2026, 12, 12, 0, 5, 9), "Повтор 2026-12-12 00-05-09.mp4");
        assert_eq!(clock(134), "02:14");
        assert_eq!(clock(3734), "1:02:14");
    }
}
