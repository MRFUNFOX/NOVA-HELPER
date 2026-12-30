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
    /// Клавиши в порядке KEY_NAMES: запись, сохранить повтор, повтор вкл/выкл, панель, микрофон, скриншот
    pub keys: Vec<String>,
    /// Новый механизм записи (v2, проверка командой): захват Windows + кодер видеокарты, один файл буфера
    pub engine2: bool,
    /// Микрофон и устройство, с которого берём звук компьютера (название; пусто — по умолчанию Windows)
    pub mic_dev: String,
    pub sys_dev: String,
    /// Громкость микрофона и звука компьютера в записи, % (0–200; 100 — как есть)
    pub mic_vol: u32,
    pub sys_vol: u32,
    /// Сколько места могут занять ролики хелпера, ГБ; 0 — без ограничения. Сверх — самые старые удаляются
    pub limit_gb: u32,
    /// Какие уведомления показывать (предупреждения об ошибках — всегда)
    pub n_saved: bool,
    pub n_record: bool,
    pub n_replay: bool,
    pub n_mic: bool,
    pub n_shot: bool,
}

/// Варианты ограничения места под ролики, ГБ (0 — без ограничения)
pub const LIMITS_GB: [u32; 7] = [0, 10, 20, 50, 100, 200, 500];
/// Ручной битрейт, Мбит/с (0 — авто)
pub const MBPS_MIN: u32 = 0;
pub const MBPS_MAX: u32 = 80;

/// Предел усиления звука, %
pub const MAX_VOL: u32 = 200;

/// Клавиши записи по умолчанию (порядок как в RecSettings.keys)
pub const DEFAULT_KEYS: [&str; 6] = ["Alt+F9", "Alt+F10", "Alt+Shift+F10", "Alt+X", "Ctrl+Alt+M", "Alt+F1"];
/// Названия действий для игрока
pub const KEY_NAMES: [&str; 6] = ["Запись", "Сохранить повтор", "Мгновенный повтор", "Панель записи", "Микрофон", "Скриншот"];

impl Default for RecSettings {
    fn default() -> Self {
        Self { replay_on: false, minutes: 15, res: "1080p".into(), fps: 60, folder: String::new(), mic: true, sys: true, tracks: "mix".into(), mbps: 0, keys: DEFAULT_KEYS.map(String::from).to_vec(), engine2: false, mic_dev: String::new(), sys_dev: String::new(), mic_vol: 100, sys_vol: 100, limit_gb: 0, n_saved: true, n_record: true, n_replay: true, n_mic: true, n_shot: true }
    }
}

impl RecSettings {
    /// Привести к допустимым значениям (файл могли править руками)
    pub fn sanitized(mut self) -> Self {
        self.minutes = self.minutes.clamp(MIN_MINUTES, MAX_MINUTES);
        self.mic_vol = self.mic_vol.min(MAX_VOL);
        self.sys_vol = self.sys_vol.min(MAX_VOL);
        if !LIMITS_GB.contains(&self.limit_gb) {
            self.limit_gb = 0;
        }
        if !(MBPS_MIN..=MBPS_MAX).contains(&self.mbps) {
            self.mbps = 0;
        }
        if !["360p", "480p", "720p", "1080p", "1440p", "native"].contains(&self.res.as_str()) {
            self.res = "1080p".into();
        }
        if self.fps != 30 && self.fps != 60 {
            self.fps = 60;
        }
        if self.tracks != "split" {
            self.tracks = "mix".into();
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


/// Битрейт видео с учётом настройки, кбит/с
pub fn video_kbps(s: &RecSettings) -> u32 {
    if s.mbps > 0 { s.mbps * 1000 } else { bitrate_kbps(&s.res, s.fps) }
}

/// Размер картинки в ролике по выбору; `None` — как в игре (без масштабирования)
pub fn target_size(res: &str) -> Option<(u32, u32)> {
    match res {
        "360p" => Some((640, 360)),
        "480p" => Some((854, 480)),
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

/// Файл списка для склейки ffmpeg (`-f concat`): путь в одинарных кавычках, обратная косая — в прямую.
/// С началом каждого куска (из меток времени): длина куска = до начала следующего. Иначе ffmpeg
/// сам оценивает длину и на каждом стыке ошибается на миллисекунды — звук и картинка расходятся.
pub fn concat_list_timed(dir: &str, items: &[(String, Option<f64>)]) -> String {
    let d = dir.replace('\\', "/").replace('\'', "'\\''");
    let mut out = String::new();
    for (k, (name, t)) in items.iter().enumerate() {
        out += &format!("file '{d}/{name}'\n");
        if let (Some(t), Some((_, Some(next)))) = (t, items.get(k + 1)) {
            if next > t {
                out += &format!("duration {:.6}\n", next - t);
            }
        }
    }
    out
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
    /// То же, но без уменьшения на видеокарте — в размере монитора. Запасной шаг, если уменьшение не идёт
    /// (17.12.2026: монитор 2560×1440 + RTX 3070 — путь с уменьшением упал, а через память компьютера видео почти стояло)
    DdagrabGpuNative,
    /// Duplication API (Windows 8+), кадр копируется в память компьютера
    Ddagrab,
    /// Запасной вариант
    Gdigrab,
}

/// Кодер видеокарты: принимает кадры прямо с видеокарты
pub fn gpu_encoder(encoder: &str) -> bool {
    matches!(encoder, "h264_nvenc" | "h264_amf" | "h264_qsv")
}

/// Аргументы ffmpeg для видео: захват → куски по 2 секунды. `segment_start` — с какого номера продолжать нумерацию.
/// `monitor` — номер монитора (для ddagrab), `origin`/`size` — его положение и размер (для gdigrab).
///
/// Звук пишет отдельный ffmpeg (audio_args): в одном процессе живой звук тормозил захват экрана — ffmpeg ждал
/// звук и пропускал кадры, видео дёргалось (проверено 16.12.2026: 16 настоящих кадров из 60). Чтобы потом
/// совместить дорожки, у кусков время «от `base`» (секунды Unix): видео — по часам компьютера в момент кадра.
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
    base: u64,
) -> Vec<String> {
    let fps = s.fps.to_string();
    let mut a: Vec<String> = ["-hide_banner", "-loglevel", "error", "-y", "-copyts", "-use_wallclock_as_timestamps", "1", "-itsoffset"].iter().map(|x| x.to_string()).collect();
    a.push(format!("-{base}"));
    let scale = target_size(&s.res).map(|(w, h)| format!("scale={w}:{h}:flags=fast_bilinear,")).unwrap_or_default();
    // Кодер Windows (h264_mf) кадры с видеокарты не берёт — для него обычный путь
    let src = if matches!(src, Source::DdagrabGpu | Source::DdagrabGpuNative) && !gpu_encoder(encoder) { Source::Ddagrab } else { src };
    let vf = match src {
        Source::DdagrabGpu | Source::DdagrabGpuNative => {
            a.extend(["-f", "lavfi", "-i"].map(String::from));
            a.push(format!("ddagrab=output_idx={monitor}:framerate={}:draw_mouse=0", s.fps));
            let scale = if src == Source::DdagrabGpuNative { String::new() } else {
                target_size(&s.res).filter(|t| *t != size).map(|(w, h)| format!("scale_d3d11=width={w}:height={h},")).unwrap_or_default()
            };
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
    a.push("-filter_complex".into());
    a.push(vf);
    a.extend(["-map", "[v]"].map(String::from));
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
    a.extend(["-f", "segment", "-segment_time"].map(String::from));
    a.push(SEG_SECS.to_string());
    a.extend(["-segment_format", "mpegts", "-segment_start_number"].map(String::from));
    a.push(segment_start.to_string());
    a.push(format!("{}/seg_%06d.ts", dir.replace('\\', "/")));
    a
}

/// Аргументы ffmpeg для звука: поток хелпера по локальному соединению (4 канала: микрофон 0–1, компьютер 2–3)
/// → AAC кусками по 2 секунды. `offset` — секунды от `base` до первого отсчёта звука: время звука идёт по
/// его отсчётам (ровно), а не по моменту прихода — так дорожка не плывёт и совпадает с видео.
pub fn audio_args(s: &RecSettings, port: u16, offset: f64, dir: &str, run: u64) -> Vec<String> {
    let mut a: Vec<String> = ["-hide_banner", "-loglevel", "error", "-y", "-copyts", "-f", "f32le", "-ar"].iter().map(|x| x.to_string()).collect();
    a.push(AUDIO_RATE.to_string());
    a.push("-ac".into());
    a.push(AUDIO_CH.to_string());
    a.push("-i".into());
    a.push(format!("tcp://127.0.0.1:{port}"));
    let af = if s.tracks == "split" {
        // Дорожка 1 — звук компьютера, дорожка 2 — микрофон
        "[0:a]pan=stereo|c0=c2|c1=c3[a1];[0:a]pan=stereo|c0=c0|c1=c1[a2]"
    } else {
        "[0:a]pan=stereo|c0=c0+c2|c1=c1+c3,alimiter=limit=0.95[a1]"
    };
    a.push("-filter_complex".into());
    a.push(af.into());
    a.extend(["-map", "[a1]"].map(String::from));
    if s.tracks == "split" {
        a.extend(["-map", "[a2]"].map(String::from));
    }
    a.extend(["-c:a", "aac", "-b:a", "160k", "-ar"].map(String::from));
    a.push(AUDIO_RATE.to_string());
    a.push("-output_ts_offset".into());
    a.push(format!("{offset:.6}"));
    a.extend(["-f", "segment", "-segment_time"].map(String::from));
    a.push(SEG_SECS.to_string());
    a.extend(["-segment_format", "mpegts"].map(String::from));
    a.push(format!("{}/{}", dir.replace('\\', "/"), aud_pattern(run)));
    a
}

/// Куски звука: «aud_<запуск>_<номер>.ts»
pub fn aud_pattern(run: u64) -> String {
    format!("aud_{run}_%06d.ts")
}
pub fn is_aud(name: &str) -> bool {
    name.starts_with("aud_") && name.ends_with(".ts")
}

/// Время (секунды) первого кадра или отсчёта в куске MPEG-TS — по первой метке PTS
pub fn first_pts(ts: &[u8]) -> Option<f64> {
    for p in ts.chunks_exact(188) {
        if p[0] != 0x47 || p[1] & 0x40 == 0 {
            continue;
        }
        let mut i = 4;
        match (p[3] >> 4) & 3 {
            1 => {}
            3 => i += 1 + p[4] as usize,
            _ => continue,
        }
        let h = p.get(i..i + 14)?;
        // Начало PES: 00 00 01, поток звука (0xC0–0xDF) или видео (0xE0–0xEF), есть PTS
        if h[0] != 0 || h[1] != 0 || h[2] != 1 || h[3] < 0xC0 || h[3] > 0xEF || h[7] & 0x80 == 0 {
            continue;
        }
        let b = &h[9..14];
        let pts = (((b[0] as u64) >> 1) & 7) << 30 | (b[1] as u64) << 22 | ((b[2] as u64) >> 1) << 15 | (b[3] as u64) << 7 | (b[4] as u64) >> 1;
        return Some(pts as f64 / 90_000.0);
    }
    None
}

/// Звук для склейки: куски (время начала, имя), видео начинается в `v0` и кончается к `v1`.
/// Берём последний кусок, начавшийся не позже видео, и всё до конца видео. Возвращает имена и
/// сдвиг: сколько секунд звука пропустить (больше нуля) или на сколько позже его начать (меньше нуля).
pub fn pick_audio(mut parts: Vec<(f64, String)>, v0: f64, v1: f64) -> Option<(Vec<String>, f64)> {
    parts.sort_by(|a, b| a.0.total_cmp(&b.0));
    let first = parts.iter().rposition(|(t, _)| *t <= v0).unwrap_or(0);
    let sel: Vec<(f64, String)> = parts.into_iter().skip(first).take_while(|(t, _)| *t < v1).collect();
    let start = sel.first()?.0;
    // Звук начался сильно позже конца видео или кончился задолго до начала — не подходит
    if start >= v1 {
        return None;
    }
    Some((sel.into_iter().map(|(_, n)| n).collect(), v0 - start))
}

/// Короткая проверка: кодер работает на этом компьютере (1 секунда тестовой картинки в никуда)
pub fn probe_args(encoder: &str) -> Vec<String> {
    ["-hide_banner", "-loglevel", "error", "-nostdin", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30", "-t", "1", "-c:v", encoder, "-b:v", "2000k", "-pix_fmt", "yuv420p", "-f", "null", "-"]
        .iter()
        .map(|x| x.to_string())
        .collect()
}

/// Аргументы склейки кусков в mp4 без пережатия. `audio` — список кусков звука и сдвиг (см. pick_audio)
pub fn concat_args(list_path: &str, audio: Option<(&str, f64)>, out_path: &str) -> Vec<String> {
    let mut a: Vec<String> = ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-f", "concat", "-safe", "0", "-i", list_path].iter().map(|x| x.to_string()).collect();
    match audio {
        Some((alist, off)) => {
            if off >= 0.0 {
                a.extend(["-ss".to_string(), format!("{off:.3}")]);
            } else {
                a.extend(["-itsoffset".to_string(), format!("{:.3}", -off)]);
            }
            a.extend(["-f", "concat", "-safe", "0", "-i", alist, "-map", "0:v", "-map", "1:a", "-c", "copy", "-shortest", "-bsf:a", "aac_adtstoasc"].map(String::from));
        }
        None => a.extend(["-map", "0:v", "-c", "copy"].map(String::from)),
    }
    // Без +faststart: он переписывает весь ролик второй раз, и сохранение длится вдвое дольше
    a.extend([out_path].map(String::from));
    a
}

/// Имя ролика: «Откат 2026-12-12 00-15-30.mp4» (без двоеточий — Windows их не принимает)
pub fn clip_name(kind: &str, y: i32, mo: u32, d: u32, h: u32, mi: u32, s: u32) -> String {
    format!("{kind} {y:04}-{mo:02}-{d:02} {h:02}-{mi:02}-{s:02}.mp4")
}

/// Имя скриншота: «Скриншот 2026-12-30 16-20-05.png»; второй за ту же секунду — с номером
pub fn shot_name(y: i32, mo: u32, d: u32, h: u32, mi: u32, s: u32, n: u32) -> String {
    let base = clip_name("Скриншот", y, mo, d, h, mi, s).replace(".mp4", "");
    if n > 1 { format!("{base} ({n}).png") } else { format!("{base}.png") }
}

/// Точки экрана (BGRA) → PNG без потери качества
pub fn write_png(path: &std::path::Path, w: u32, h: u32, bgra: &[u8]) -> Result<(), String> {
    let rgb: Vec<u8> = bgra.chunks_exact(4).flat_map(|p| [p[2], p[1], p[0]]).collect();
    let f = std::fs::File::create(path).map_err(|e| e.to_string())?;
    let mut e = png::Encoder::new(std::io::BufWriter::new(f), w, h);
    e.set_color(png::ColorType::Rgb);
    e.set_depth(png::BitDepth::Eight);
    e.set_compression(png::Compression::Fast);
    let mut wr = e.write_header().map_err(|e| e.to_string())?;
    wr.write_image_data(&rgb).map_err(|e| e.to_string())?;
    wr.finish().map_err(|e| e.to_string())
}

/// Ролик, сохранённый хелпером: «Повтор 2026-12-12 00-05-09.mp4» или «Запись …»
pub fn is_our_clip(name: &str) -> bool {
    let rest = name.strip_prefix("Повтор ").or_else(|| name.strip_prefix("Запись "));
    let Some(body) = rest.and_then(|r| r.strip_suffix(".mp4")) else { return false };
    body.len() == 19 && body.bytes().enumerate().all(|(i, b)| match i {
        4 | 7 | 13 | 16 => b == b'-',
        10 => b == b' ',
        _ => b.is_ascii_digit(),
    })
}

/// Какие ролики удалить, чтобы уложиться в `limit` байт: только свои, от самых старых; самый новый не трогаем.
/// `files` — (имя, размер, время изменения)
pub fn over_limit(files: &[(String, u64, u64)], limit: u64) -> Vec<String> {
    let mut ours: Vec<&(String, u64, u64)> = files.iter().filter(|f| is_our_clip(&f.0)).collect();
    ours.sort_by_key(|f| f.2);
    let mut total: u64 = ours.iter().map(|f| f.1).sum();
    let mut out = Vec::new();
    for f in ours.iter().take(ours.len().saturating_sub(1)) {
        if total <= limit {
            break;
        }
        total -= f.1;
        out.push(f.0.clone());
    }
    out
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
        let base = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs();
        for tracks in ["mix", "split"] {
            let dir = std::env::temp_dir().join(format!("nova-rec-test-{tracks}"));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).unwrap();
            let d = dir.to_str().unwrap();
            let s = RecSettings { tracks: tracks.into(), fps: 30, res: "720p".into(), ..Default::default() }.sanitized();
            // Звук — как в хелпере: отдельный ffmpeg, поток по локальному соединению
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            let port = listener.local_addr().unwrap().port();
            let t0 = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs_f64();
            let feeder = std::thread::spawn(move || {
                if let Ok((mut c, _)) = listener.accept() {
                    let chunk = vec![0u8; (AUDIO_RATE as usize / 100) * AUDIO_CH * 4];
                    for _ in 0..700 {
                        if c.write_all(&chunk).is_err() { break }
                        std::thread::sleep(std::time::Duration::from_millis(10));
                    }
                }
            });
            let aa = audio_args(&s, port, t0 - base as f64, d, 1);
            let mut audio = std::process::Command::new(&bin).args(&aa)
                .stdin(std::process::Stdio::piped()).stderr(std::process::Stdio::piped()).spawn().unwrap();
            // Видео: экран заменён тестовой картинкой
            let mut a = capture_args(Source::Gdigrab, "mpeg2video", &s, 0, (0, 0), (1280, 720), d, 0, base);
            let from = a.iter().position(|x| x == "gdigrab").unwrap() - 1;
            let to = a.iter().position(|x| x == "desktop").unwrap();
            a.splice(from..=to, ["-re", "-f", "lavfi", "-i", "testsrc=size=1280x720:rate=30"].map(String::from));
            let mut video = std::process::Command::new(&bin).args(&a)
                .stdin(std::process::Stdio::piped()).stderr(std::process::Stdio::piped()).spawn().unwrap();
            std::thread::sleep(std::time::Duration::from_secs(7));
            let _ = video.stdin.take().unwrap().write_all(b"q");
            let _ = audio.stdin.take().unwrap().write_all(b"q");
            let vo = video.wait_with_output().unwrap();
            let ao = audio.wait_with_output().unwrap();
            let verr = String::from_utf8_lossy(&vo.stderr);
            let aerr = String::from_utf8_lossy(&ao.stderr);
            assert!(vo.status.success(), "видео ({tracks}): {verr}");
            assert!(ao.status.success(), "звук ({tracks}): {aerr}");
            let _ = feeder.join();
            let mut vids: Vec<String> = vec![];
            let mut auds: Vec<(f64, String)> = vec![];
            for e in std::fs::read_dir(&dir).unwrap().flatten() {
                let n = e.file_name().to_string_lossy().to_string();
                let t = first_pts(&std::fs::read(e.path()).unwrap());
                if seg_index(&n).is_some() {
                    assert!(t.is_some(), "нет времени в {n}");
                    vids.push(n);
                } else if is_aud(&n) {
                    auds.push((t.unwrap_or_else(|| panic!("нет времени в {n}")), n));
                }
            }
            vids.sort();
            assert!(vids.len() >= 3 && auds.len() >= 2, "видео {} звук {}; {verr} {aerr}", vids.len(), auds.len());
            let v0 = first_pts(&std::fs::read(dir.join(&vids[1])).unwrap()).unwrap();
            let a0 = auds.iter().map(|x| x.0).fold(f64::MAX, f64::min);
            assert!((v0 - a0).abs() < 5.0, "видео {v0} и звук {a0} не на одной шкале");
            let (anames, off) = pick_audio(auds, v0, v0 + 2.0).expect("звук для склейки");
            let vl = dir.join("v.txt");
            let al = dir.join("a.txt");
            std::fs::write(&vl, vids[1..].iter().map(|n| format!("file '{d}/{n}'\n").replace('\\', "/")).collect::<String>()).unwrap();
            std::fs::write(&al, anames.iter().map(|n| format!("file '{d}/{n}'\n").replace('\\', "/")).collect::<String>()).unwrap();
            let out = dir.join("out.mp4");
            let c = std::process::Command::new(&bin).args(concat_args(vl.to_str().unwrap(), Some((al.to_str().unwrap(), off)), out.to_str().unwrap())).output().unwrap();
            assert!(c.status.success(), "склейка ({tracks}): {}", String::from_utf8_lossy(&c.stderr));
            let info = std::process::Command::new(&bin).args(["-hide_banner", "-i", out.to_str().unwrap()]).output().unwrap();
            let info = String::from_utf8_lossy(&info.stderr);
            let audio_tracks = info.matches("Audio: aac").count();
            assert!(info.contains("Video:") && audio_tracks == if tracks == "split" { 2 } else { 1 }, "ролик ({tracks}): {info}");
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
    fn concat_list_with_durations() {
        let t = concat_list_timed("d", &[("a".into(), Some(10.0)), ("b".into(), Some(12.01)), ("c".into(), None)]);
        assert_eq!(t, "file 'd/a'\nduration 2.010000\nfile 'd/b'\nfile 'd/c'\n");
    }

    #[test]
    fn concat_list_escapes_path() {
        let t = concat_list_timed("C:\\Users\\O'Neil\\seg", &[(seg_name(1), None), (seg_name(2), None)]);
        assert_eq!(t, "file 'C:/Users/O'\\''Neil/seg/seg_000001.ts'\nfile 'C:/Users/O'\\''Neil/seg/seg_000002.ts'\n");
    }

    #[test]
    fn ddagrab_args() {
        let s = RecSettings::default();
        let a = capture_args(Source::Ddagrab, "h264_nvenc", &s, 1, (0, 0), (1920, 1080), "C:\\tmp\\rec", 5, 50123);
        let j = a.join(" ");
        assert!(j.contains("ddagrab=output_idx=1:framerate=60:draw_mouse=0"), "{j}");
        assert!(j.contains("[0:v]hwdownload,format=bgra,scale=1920:1080:flags=fast_bilinear,format=yuv420p[v]"), "{j}");
        assert!(j.starts_with("-hide_banner -loglevel error -y -copyts -use_wallclock_as_timestamps 1 -itsoffset -50123 -f lavfi"), "{j}");
        assert!(j.contains("-map [v] -c:v"), "{j}");
        assert!(!j.contains("tcp:") && !j.contains("-c:a"), "{j}");
        assert!(!j.contains("reset_timestamps"), "{j}");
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
        // Запасной шаг: размер монитора, без уменьшения, кадр всё равно не покидает видеокарту
        let j = capture_args(Source::DdagrabGpuNative, "h264_nvenc", &s, 0, (0, 0), (2560, 1440), "d", 0, 1).join(" ");
        assert!(j.contains("[0:v]null[v]") && !j.contains("scale") && !j.contains("hwdownload"), "{j}");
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
        assert_eq!(RecSettings { mbps: 33, ..Default::default() }.sanitized().mbps, 33);
        assert_eq!(RecSettings { mbps: 500, ..Default::default() }.sanitized().mbps, 0);
    }

    #[test]
    fn audio_args_and_tracks() {
        let s = RecSettings::default();
        let j = audio_args(&s, 50123, 12.5, "C:\\tmp\\rec", 3).join(" ");
        assert!(j.contains("-copyts -f f32le -ar 48000 -ac 4 -i tcp://127.0.0.1:50123"), "{j}");
        assert!(j.contains("[0:a]pan=stereo|c0=c0+c2|c1=c1+c3,alimiter=limit=0.95[a1] -map [a1] -c:a aac -b:a 160k"), "{j}");
        assert!(j.contains("-output_ts_offset 12.500000"), "{j}");
        assert!(j.ends_with("C:/tmp/rec/aud_3_%06d.ts"), "{j}");
        let s = RecSettings { tracks: "split".into(), ..Default::default() };
        let j = audio_args(&s, 1, 0.0, "d", 0).join(" ");
        assert!(j.contains("[0:a]pan=stereo|c0=c2|c1=c3[a1];[0:a]pan=stereo|c0=c0|c1=c1[a2] -map [a1] -map [a2]"), "{j}");
        assert_eq!(RecSettings { tracks: "abc".into(), ..Default::default() }.sanitized().tracks, "mix");
        assert!(is_aud("aud_3_000001.ts") && !is_aud("seg_000001.ts"));
    }

    #[test]
    fn glue_args() {
        let j = concat_args("l.txt", Some(("a.txt", 0.25)), "o.mp4").join(" ");
        assert!(j.contains("-i l.txt -ss 0.250 -f concat -safe 0 -i a.txt -map 0:v -map 1:a -c copy -shortest -bsf:a aac_adtstoasc"), "{j}");
        let j = concat_args("l.txt", Some(("a.txt", -0.5)), "o.mp4").join(" ");
        assert!(j.contains("-itsoffset 0.500 -f concat"), "{j}");
        let j = concat_args("l.txt", None, "o.mp4").join(" ");
        assert!(j.contains("-map 0:v -c copy o.mp4"), "{j}");
    }

    #[test]
    fn audio_pick() {
        let p = |v: &[(f64, &str)]| v.iter().map(|(t, n)| (*t, n.to_string())).collect::<Vec<_>>();
        let parts = p(&[(10.0, "a"), (12.0, "b"), (14.0, "c"), (16.0, "d"), (18.0, "e")]);
        let (n, off) = pick_audio(parts.clone(), 13.0, 17.0).unwrap();
        assert_eq!(n, vec!["b", "c", "d"]);
        assert!((off - 1.0).abs() < 1e-9);
        // звук начался позже видео
        let (n, off) = pick_audio(parts.clone(), 9.0, 11.0).unwrap();
        assert_eq!(n, vec!["a"]);
        assert!((off + 1.0).abs() < 1e-9);
        assert!(pick_audio(parts, 30.0, 32.0).is_some());
        assert!(pick_audio(vec![], 1.0, 2.0).is_none());
        assert!(pick_audio(p(&[(50.0, "z")]), 1.0, 2.0).is_none());
    }

    #[test]
    fn pts_from_ts_packet() {
        // Пакет TS с началом PES видео и PTS = 90000 (1 секунда)
        let mut pkt = vec![0u8; 188];
        pkt[..4].copy_from_slice(&[0x47, 0x41, 0x00, 0x10]);
        let pts: u64 = 90_000;
        let pes = [0, 0, 1, 0xE0, 0, 0, 0x80, 0x80, 5, (0x21 | ((pts >> 29) & 0x0E)) as u8, (pts >> 22) as u8, (((pts >> 14) & 0xFE) | 1) as u8, (pts >> 7) as u8, (((pts << 1) & 0xFE) | 1) as u8];
        pkt[4..4 + pes.len()].copy_from_slice(&pes);
        let mut ts = vec![0u8; 188];
        ts[0] = 0x47; // пакет без начала PES — пропускается
        ts.extend(pkt);
        assert_eq!(first_pts(&ts), Some(1.0));
        assert_eq!(first_pts(&[0u8; 376]), None);
    }

    #[test]
    fn screenshot_png() {
        assert_eq!(shot_name(2026, 12, 30, 16, 5, 9, 1), "Скриншот 2026-12-30 16-05-09.png");
        assert_eq!(shot_name(2026, 12, 30, 16, 5, 9, 2), "Скриншот 2026-12-30 16-05-09 (2).png");
        assert!(!is_our_clip("Скриншот 2026-12-30 16-05-09.png"));
        let p = std::env::temp_dir().join(format!("nh-shot-{}.png", std::process::id()));
        // Синяя и красная точки: в памяти экрана порядок B, G, R
        write_png(&p, 2, 1, &[255, 0, 0, 0, 0, 0, 255, 0]).unwrap();
        let mut r = png::Decoder::new(std::io::BufReader::new(std::fs::File::open(&p).unwrap())).read_info().unwrap();
        let mut b = vec![0; r.output_buffer_size().unwrap()];
        r.next_frame(&mut b).unwrap();
        assert_eq!(b, [0, 0, 255, 255, 0, 0]);
        let _ = std::fs::remove_file(p);
        // Старые настройки без шестой клавиши получают стандартную, свои сочетания целы
        let mut s = RecSettings::default();
        s.keys = vec!["F1".into(), "F2".into(), "F3".into(), "F4".into(), "F5".into()];
        let s = s.sanitized();
        assert_eq!((s.keys[0].as_str(), s.keys[5].as_str()), ("F1", "Alt+F1"));
    }

    #[test]
    fn names_and_clock() {
        assert_eq!(clip_name("Повтор", 2026, 12, 12, 0, 5, 9), "Повтор 2026-12-12 00-05-09.mp4");
        assert_eq!(clock(134), "02:14");
        assert_eq!(clock(3734), "1:02:14");
    }

    #[test]
    fn disk_limit() {
        assert!(is_our_clip("Повтор 2026-12-12 00-05-09.mp4"));
        assert!(is_our_clip("Запись 2026-12-12 00-05-09.mp4"));
        assert!(!is_our_clip("Мой ролик.mp4"));
        assert!(!is_our_clip("Повтор 2026-12-12 00-05-09 (1).mp4"));
        let gb = 1_000_000_000;
        let f = |n: &str, s: u64, t: u64| (n.to_string(), s, t);
        let files = vec![
            f("Повтор 2026-12-01 10-00-00.mp4", 4 * gb, 1),
            f("Чужой.mp4", 100 * gb, 0),
            f("Запись 2026-12-02 10-00-00.mp4", 4 * gb, 2),
            f("Повтор 2026-12-03 10-00-00.mp4", 4 * gb, 3),
        ];
        assert_eq!(over_limit(&files, 10 * gb), vec!["Повтор 2026-12-01 10-00-00.mp4".to_string()]);
        assert_eq!(over_limit(&files, 12 * gb), Vec::<String>::new());
        // Даже если новый ролик сам больше предела — он остаётся
        assert_eq!(over_limit(&files, gb).len(), 2);
    }
}