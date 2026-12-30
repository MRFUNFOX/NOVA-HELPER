//! «Запись и откат» v2 — сборка готового .mp4 прямо из кругового буфера, за один проход.
//!
//! Раньше (до 30.12.2026) повтор сохранялся так: буфер → временный .h264 → ffmpeg → .mp4 → ещё раз переписать
//! ради `+faststart`. Для 15 минут это ~17 ГБ чтения и записи вместо ~5, и всё это время буфер был заперт.
//! Здесь размеры всех кадров известны заранее, поэтому оглавление (moov) сразу пишется в начало файла,
//! а следом — сжатые кадры кусками по секунде, картинка вперемешку со звуком. Ничего не пережимается.
//!
//! Не зависит от Windows — проверяется тестами (в том числе настоящим ffmpeg, если он есть).

use crate::rec2_core::{Packet, AUDIO_RATE};
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;

/// Отсчётов в одном кадре AAC
const AAC_FRAME: u64 = 1024;
/// AudioSpecificConfig: AAC-LC, 48 кГц, стерео (ровно это отдаёт кодер из rec2.rs)
const AAC_CONFIG: [u8; 2] = [0x11, 0x90];

// ── Подготовка кадров для буфера ──

/// Кадр H.264 в виде для mp4: перед каждым блоком — его длина вместо «00 00 01»
#[derive(Default, Debug, PartialEq)]
pub struct Avcc {
    pub data: Vec<u8>,
    pub sps: Option<Vec<u8>>,
    pub pps: Option<Vec<u8>>,
}

/// Annex B (как отдаёт кодер Windows) → вид для mp4. SPS/PPS вынимаются отдельно: в mp4 они лежат в оглавлении.
pub fn to_avcc(b: &[u8]) -> Avcc {
    let mut out = Avcc { data: Vec::with_capacity(b.len() + 16), ..Default::default() };
    // Начала блоков: позиция сразу после «00 00 01»
    let mut starts = Vec::new();
    let mut i = 0;
    while i + 2 < b.len() {
        if b[i + 2] > 1 { i += 3; }
        else if b[i] == 0 && b[i + 1] == 0 && b[i + 2] == 1 { starts.push(i + 3); i += 3; }
        else { i += 1; }
    }
    for (k, &s) in starts.iter().enumerate() {
        let mut e = starts.get(k + 1).map_or(b.len(), |n| n - 3);
        while e > s && b[e - 1] == 0 { e -= 1; } // нули перед следующим «00 00 01» — не часть блока
        if e <= s { continue; }
        let nal = &b[s..e];
        match nal[0] & 0x1f {
            7 => out.sps = Some(nal.to_vec()),
            8 => out.pps = Some(nal.to_vec()),
            9 => {} // разделитель кадров в mp4 не нужен
            _ => {
                out.data.extend_from_slice(&(nal.len() as u32).to_be_bytes());
                out.data.extend_from_slice(nal);
            }
        }
    }
    out
}

/// Кадры AAC без заголовков ADTS
pub fn adts_frames(mut b: &[u8]) -> Vec<&[u8]> {
    let mut v = Vec::new();
    while b.len() > 7 && b[0] == 0xff && b[1] & 0xf6 == 0xf0 {
        let head = if b[1] & 1 == 1 { 7 } else { 9 };
        let len = ((b[3] as usize & 3) << 11) | ((b[4] as usize) << 3) | (b[5] as usize >> 5);
        if len <= head || len > b.len() { break; }
        v.push(&b[head..len]);
        b = &b[len..];
    }
    v
}

// ── Что сохранить ──

/// Дорожка: её кадры в буфере, снятые «на сейчас». Буфер пишется дальше.
pub struct Source {
    pub path: std::path::PathBuf,
    /// Ёмкость буфера (кадры лежат по модулю ёмкости)
    pub cap: u64,
    pub packets: Vec<Packet>,
}

pub struct Video {
    pub src: Source,
    pub size: (u32, u32),
    pub fps: u32,
    pub sps: Vec<u8>,
    pub pps: Vec<u8>,
}

/// Кусок файла: подряд идущие кадры одной дорожки
struct Chunk { track: usize, first: usize, count: usize, bytes: u64, at: u64 }

/// Собрать .mp4. `alive(дорожка, позиция)` — эти байты буфера ещё не затёрты новыми кадрами.
/// Возвращает длину ролика в секундах.
pub fn write(out: &Path, video: &Video, audio: &[Source], alive: impl Fn(usize, u64) -> bool) -> io::Result<f64> {
    let bad = |t: &str| io::Error::new(io::ErrorKind::Other, t.to_string());
    let v = &video.src.packets;
    if v.is_empty() || video.sps.len() < 4 || video.pps.is_empty() { return Err(bad("В буфере пока пусто")); }
    let (t0, t_end) = (v[0].t, v[v.len() - 1].t);
    // Время картинки — номерами кадров: ровный шаг, а пропуски остаются пропусками (звук не уезжает)
    let fps = video.fps.max(1) as u64;
    let frame = |t: u64| ((t - t0) * fps + 500_000) / 1_000_000;
    let mut vdur: Vec<u32> = v.windows(2).map(|w| (frame(w[1].t.max(t0)).saturating_sub(frame(w[0].t.max(t0)))).max(1) as u32 * 1000).collect();
    vdur.push(1000);
    let secs = vdur.iter().map(|d| *d as u64).sum::<u64>() as f64 / (fps * 1000) as f64;
    // Звук — только в пределах картинки
    let auds: Vec<&[Packet]> = audio.iter().map(|a| {
        let s = a.packets.partition_point(|p| p.t < t0);
        let e = a.packets.partition_point(|p| p.t <= t_end);
        &a.packets[s.min(e)..e]
    }).collect();
    let tracks: Vec<&[Packet]> = std::iter::once(&v[..]).chain(auds.iter().copied()).collect();

    // Раскладка: секунда картинки, та же секунда каждой звуковой дорожки, следующая секунда…
    let mut chunks: Vec<Chunk> = Vec::new();
    let mut pos = vec![0usize; tracks.len()];
    let mut at = 0u64;
    let mut until = t0;
    while pos.iter().zip(&tracks).any(|(p, t)| *p < t.len()) {
        until += 1_000_000;
        for (k, t) in tracks.iter().enumerate() {
            let first = pos[k];
            let n = t[first..].iter().take_while(|p| p.t < until).count();
            if n == 0 { continue; }
            let bytes = t[first..first + n].iter().map(|p| p.len as u64).sum();
            chunks.push(Chunk { track: k, first, count: n, bytes, at });
            at += bytes;
            pos[k] += n;
        }
    }

    // Размер оглавления от адресов не зависит: считаем его с нулём, потом — с настоящим началом данных
    let head = ftyp();
    let build = |base: u64| moov(video, &vdur, &auds, t0, secs, &chunks, base);
    let base = (head.len() + build(0).len() + 16) as u64;
    let index = build(base);

    let mut f = File::create(out)?;
    f.set_len(base + at)?; // места не хватает — узнаём сразу, а не в конце
    f.write_all(&head)?;
    f.write_all(&index)?;
    f.write_all(&1u32.to_be_bytes())?; // длина данных — 64-битная: ролик бывает больше 4 ГБ
    f.write_all(b"mdat")?;
    f.write_all(&(at + 16).to_be_bytes())?;

    let sources: Vec<&Source> = std::iter::once(&video.src).chain(audio).collect();
    let mut files: Vec<File> = sources.iter().map(|s| File::open(&s.path)).collect::<io::Result<_>>()?;
    let mut buf = Vec::new();
    for c in &chunks {
        let off = tracks[c.track][c.first].off; // кадры в буфере лежат подряд
        buf.resize(c.bytes as usize, 0);
        read_ring(&mut files[c.track], sources[c.track].cap, off, &mut buf)?;
        if !alive(c.track, off) { return Err(bad("Диск не успевает: буфер затёрся раньше, чем сохранился")); }
        f.write_all(&buf)?;
    }
    Ok(secs)
}

fn read_ring(f: &mut File, cap: u64, off: u64, buf: &mut [u8]) -> io::Result<()> {
    let pos = off % cap;
    let first = (cap - pos).min(buf.len() as u64) as usize;
    f.seek(SeekFrom::Start(pos))?;
    f.read_exact(&mut buf[..first])?;
    if first < buf.len() {
        f.seek(SeekFrom::Start(0))?;
        f.read_exact(&mut buf[first..])?;
    }
    Ok(())
}

// ── Оглавление mp4 (ISO 14496-12, -14, -15) ──

fn bx(kind: &[u8; 4], parts: &[&[u8]]) -> Vec<u8> {
    let len = 8 + parts.iter().map(|p| p.len()).sum::<usize>();
    let mut v = Vec::with_capacity(len);
    v.extend_from_slice(&(len as u32).to_be_bytes());
    v.extend_from_slice(kind);
    for p in parts { v.extend_from_slice(p); }
    v
}
fn u32s(v: &[u32]) -> Vec<u8> { v.iter().flat_map(|x| x.to_be_bytes()).collect() }
fn u16s(v: &[u16]) -> Vec<u8> { v.iter().flat_map(|x| x.to_be_bytes()).collect() }
const MATRIX: [u32; 9] = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x4000_0000];

fn ftyp() -> Vec<u8> { bx(b"ftyp", &[b"isom", &512u32.to_be_bytes(), b"isomiso2avc1mp41"]) }

fn moov(v: &Video, vdur: &[u32], auds: &[&[Packet]], t0: u64, secs: f64, chunks: &[Chunk], base: u64) -> Vec<u8> {
    let ms = (secs * 1000.0).round() as u32;
    let mut mvhd = u32s(&[0, 0, 0, 1000, ms, 0x10000]); // версия, даты, шкала — миллисекунды, длина, скорость
    mvhd.extend(u16s(&[0x0100, 0]));
    mvhd.extend(u32s(&[0, 0]));
    mvhd.extend(u32s(&MATRIX));
    mvhd.extend(u32s(&[0; 6]));
    mvhd.extend(u32s(&[auds.len() as u32 + 2]));

    let mut parts = vec![bx(b"mvhd", &[&mvhd]), video_trak(v, vdur, ms, chunks, base)];
    for (i, a) in auds.iter().enumerate() {
        if !a.is_empty() { parts.push(audio_trak(i, a, a[0].t - t0, chunks, base)); }
    }
    bx(b"moov", &parts.iter().map(|p| &p[..]).collect::<Vec<_>>())
}

fn trak(id: u32, ms: u32, size: (u32, u32), edts: &[u8], scale: u32, dur: u32, handler: &[u8; 4], header: Vec<u8>, stbl: Vec<u8>) -> Vec<u8> {
    let sound = handler == b"soun";
    // Включена и входит в ролик; из двух звуковых дорожек плееры сами играют первую
    let mut tkhd = u32s(&[if id <= 2 { 3 } else { 2 }, 0, 0, id, 0, ms, 0, 0]);
    tkhd.extend(u16s(&[0, if sound { 1 } else { 0 }, if sound { 0x0100 } else { 0 }, 0]));
    tkhd.extend(u32s(&MATRIX));
    tkhd.extend(u32s(&[size.0 << 16, size.1 << 16]));
    let mut mdhd = u32s(&[0, 0, 0, scale, dur]);
    mdhd.extend(u16s(&[0x55c4, 0])); // язык не указан
    let mut hdlr = u32s(&[0, 0]);
    hdlr.extend_from_slice(handler);
    hdlr.extend(u32s(&[0, 0, 0]));
    hdlr.extend_from_slice(b"NOVA HELPER\0");
    let dinf = bx(b"dinf", &[&bx(b"dref", &[&u32s(&[0, 1]), &bx(b"url ", &[&u32s(&[1])])])]);
    let minf = bx(b"minf", &[&header, &dinf, &stbl]);
    let mdia = bx(b"mdia", &[&bx(b"mdhd", &[&mdhd]), &bx(b"hdlr", &[&hdlr]), &minf]);
    bx(b"trak", &[&bx(b"tkhd", &[&tkhd]), edts, &mdia])
}

/// Таблицы: длительности, ключевые кадры, размеры, адреса
fn stbl(track: usize, stsd: Vec<u8>, durs: impl Iterator<Item = u32>, pk: &[Packet], keys: bool, chunks: &[Chunk], base: u64) -> Vec<u8> {
    let mut runs: Vec<(u32, u32)> = Vec::new();
    for d in durs {
        match runs.last_mut() { Some(r) if r.1 == d => r.0 += 1, _ => runs.push((1, d)) }
    }
    let mut stts = u32s(&[0, runs.len() as u32]);
    for r in runs { stts.extend(u32s(&[r.0, r.1])); }
    let mut stsz = u32s(&[0, 0, pk.len() as u32]);
    for p in pk { stsz.extend_from_slice(&p.len.to_be_bytes()); }
    let own: Vec<&Chunk> = chunks.iter().filter(|c| c.track == track).collect();
    let mut groups: Vec<(u32, u32)> = Vec::new(); // с какого куска — по сколько кадров
    let mut co64 = u32s(&[0, own.len() as u32]);
    for (i, c) in own.iter().enumerate() {
        if groups.last().is_none_or(|g| g.1 != c.count as u32) { groups.push((i as u32 + 1, c.count as u32)); }
        co64.extend_from_slice(&(base + c.at).to_be_bytes());
    }
    let mut stsc = u32s(&[0, groups.len() as u32]);
    for g in groups { stsc.extend(u32s(&[g.0, g.1, 1])); }
    let stss = if keys {
        let k: Vec<u32> = pk.iter().enumerate().filter(|(_, p)| p.key).map(|(i, _)| i as u32 + 1).collect();
        bx(b"stss", &[&u32s(&[0, k.len() as u32]), &u32s(&k)])
    } else { Vec::new() };
    bx(b"stbl", &[&bx(b"stsd", &[&u32s(&[0, 1]), &stsd]), &bx(b"stts", &[&stts]), &stss, &bx(b"stsc", &[&stsc]), &bx(b"stsz", &[&stsz]), &bx(b"co64", &[&co64])])
}

fn video_trak(v: &Video, durs: &[u32], ms: u32, chunks: &[Chunk], base: u64) -> Vec<u8> {
    let mut avcc = vec![1, v.sps[1], v.sps[2], v.sps[3], 0xff, 0xe1];
    avcc.extend_from_slice(&(v.sps.len() as u16).to_be_bytes());
    avcc.extend_from_slice(&v.sps);
    avcc.push(1);
    avcc.extend_from_slice(&(v.pps.len() as u16).to_be_bytes());
    avcc.extend_from_slice(&v.pps);
    if ![66, 77, 88].contains(&v.sps[1]) { avcc.extend_from_slice(&[0xfd, 0xf8, 0xf8, 0]); } // High: 4:2:0, 8 бит
    let mut e = vec![0u8; 6];
    e.extend(u16s(&[1, 0, 0, 0, 0, 0, 0, 0, 0, v.size.0 as u16, v.size.1 as u16]));
    e.extend(u32s(&[0x48_0000, 0x48_0000, 0]));
    e.extend(u16s(&[1]));
    e.extend_from_slice(&[0u8; 32]);
    e.extend(u16s(&[24, 0xffff]));
    // Цвет: BT.709, ограниченный диапазон — как настроен видеопроцессор
    let mut colr = b"nclx".to_vec();
    colr.extend(u16s(&[1, 1, 1]));
    colr.push(0);
    let stsd = bx(b"avc1", &[&e, &bx(b"avcC", &[&avcc]), &bx(b"colr", &[&colr])]);
    let dur: u64 = durs.iter().map(|d| *d as u64).sum();
    trak(1, ms, v.size, &[], v.fps * 1000, dur as u32, b"vide",
        bx(b"vmhd", &[&u32s(&[1, 0, 0])]),
        stbl(0, stsd, durs.iter().copied(), &v.src.packets, true, chunks, base))
}

fn audio_trak(i: usize, pk: &[Packet], delay_us: u64, chunks: &[Chunk], base: u64) -> Vec<u8> {
    let dur = pk.len() as u64 * AAC_FRAME;
    let ms = (dur * 1000 / AUDIO_RATE as u64) as u32;
    let delay = ((delay_us + 500) / 1000) as u32;
    // Звук начинается чуть позже картинки — пустой отрезок в начале
    let mut elst = if delay > 0 { u32s(&[0, 2, delay, u32::MAX, 0x10000]) } else { u32s(&[0, 1]) };
    elst.extend(u32s(&[ms, 0, 0x10000]));
    let edts = bx(b"edts", &[&bx(b"elst", &[&elst])]);
    let bps = crate::rec2_core::AAC_BYTES * 8;
    let mut es = vec![0, 0, 0, 0, 3, 25, 0, 0, 0, 4, 17, 0x40, 0x15, 0, 0, 0];
    es.extend(u32s(&[bps, bps]));
    es.extend_from_slice(&[5, 2, AAC_CONFIG[0], AAC_CONFIG[1], 6, 1, 2]);
    let mut e = vec![0u8; 6];
    e.extend(u16s(&[1, 0, 0, 0, 0, 2, 16, 0, 0]));
    e.extend(u32s(&[AUDIO_RATE << 16]));
    let stsd = bx(b"mp4a", &[&e, &bx(b"esds", &[&es])]);
    trak(i as u32 + 2, ms + delay, (0, 0), &edts, AUDIO_RATE, dur as u32, b"soun",
        bx(b"smhd", &[&u32s(&[0, 0])]),
        stbl(i + 1, stsd, pk.iter().map(|_| AAC_FRAME as u32), pk, false, chunks, base))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rec2_core::Ring;
    use std::process::Command;

    #[test]
    fn annexb_to_avcc() {
        let b = [0, 0, 0, 1, 0x67, 1, 2, 3, 0, 0, 1, 0x68, 4, 0, 0, 0, 1, 0x09, 0x10, 0, 0, 1, 0x65, 9, 0, 0, 3, 1, 0, 0, 0, 1, 0x65, 7];
        let a = to_avcc(&b);
        assert_eq!(a.sps.unwrap(), [0x67, 1, 2, 3]);
        assert_eq!(a.pps.unwrap(), [0x68, 4]);
        assert_eq!(a.data, [0, 0, 0, 6, 0x65, 9, 0, 0, 3, 1, 0, 0, 0, 2, 0x65, 7]);
    }

    #[test]
    fn adts_split() {
        let fr = |n: usize| { let l = n + 7; let mut v = vec![0xff, 0xf1, 0x4c, 0x80 | (l >> 11) as u8, (l >> 3) as u8, ((l & 7) << 5) as u8 | 0x1f, 0xfc]; v.extend(vec![5u8; n]); v };
        let two = [fr(100), fr(300)].concat();
        let f = adts_frames(&two);
        assert_eq!(f.iter().map(|x| x.len()).collect::<Vec<_>>(), [100, 300]);
        assert!(adts_frames(&[1, 2, 3]).is_empty());
    }

    /// Настоящее видео и звук → буфер, который успел сделать круг → mp4 → ffmpeg читает без единой ошибки
    #[test]
    fn real_ffmpeg_reads_it() {
        if Command::new("ffmpeg").arg("-version").output().is_err() { return; }
        let dir = std::env::temp_dir().join(format!("nh-mp4-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = |n: &str| dir.join(n).display().to_string();
        let run = |a: &[&str]| { let o = Command::new("ffmpeg").args(["-v", "error", "-y"]).args(a).output().unwrap(); (o.status.success(), String::from_utf8_lossy(&o.stderr).to_string()) };
        assert!(run(&["-f", "lavfi", "-i", "testsrc2=s=640x360:r=60:d=20", "-c:v", "libx264", "-profile:v", "high", "-bf", "0", "-g", "120", "-b:v", "2M", "-pix_fmt", "yuv420p", "-x264-params", "aud=1", &p("v.h264")]).0);
        assert!(run(&["-f", "lavfi", "-i", "sine=440:r=48000:d=20", "-ac", "2", "-c:a", "aac", "-b:a", "160k", &p("a.aac")]).0);
        // Кадры: режем по разделителю (тип 9)
        let raw = std::fs::read(p("v.h264")).unwrap();
        let mut cut: Vec<usize> = (0..raw.len() - 5).filter(|&i| raw[i..i + 5] == [0, 0, 0, 1, 9]).collect();
        cut.push(raw.len());
        let frames: Vec<&[u8]> = cut.windows(2).map(|w| &raw[w[0]..w[1]]).collect();
        assert_eq!(frames.len(), 1200);
        let mut vr = Ring::create(&dir.join("v.buf"), 3 << 20).unwrap();
        let (mut sps, mut pps) = (vec![], vec![]);
        for (n, fr) in frames.iter().enumerate() {
            let key = crate::rec2_core::is_key(fr);
            let a = to_avcc(fr);
            if let Some(x) = a.sps { sps = x; }
            if let Some(x) = a.pps { pps = x; }
            if (900..930).contains(&n) { continue; } // кодер пропустил полсекунды
            vr.push(n as u64 * 1_000_000 / 60, &a.data, key).unwrap();
        }
        assert!(vr.oldest().unwrap() > 0); // круг пройден
        let adts = std::fs::read(p("a.aac")).unwrap();
        let mut ar = Ring::create(&dir.join("a.buf"), 4 << 20).unwrap();
        for (n, fr) in adts_frames(&adts).iter().enumerate() { ar.push(n as u64 * 1024 * 1_000_000 / 48_000, fr, true).unwrap(); }
        let from = 11_000_000; // ближайший ключевой раньше — 10-я секунда
        let v = Video { src: vr.source(from), size: (640, 360), fps: 60, sps, pps };
        assert_eq!(v.src.packets[0].t, 10_000_000);
        let auds = [ar.source(0), ar.source(0)];
        let out = dir.join("o.mp4");
        let secs = write(&out, &v, &auds, |_, _| true).unwrap();
        assert!((secs - 10.0).abs() < 0.001, "{secs}");
        // Полная расшифровка всех дорожек — ни одной ошибки
        let (ok, e) = run(&["-i", &p("o.mp4"), "-map", "0", "-f", "null", "-"]);
        assert!(ok && e.is_empty(), "{e}");
        let pr = |a: &[&str]| String::from_utf8(Command::new("ffprobe").args(["-v", "error", "-of", "csv=p=0"]).args(a).arg(&out).output().unwrap().stdout).unwrap();
        let n: usize = pr(&["-select_streams", "v", "-count_packets", "-show_entries", "stream=nb_read_packets"]).trim().trim_end_matches(',').parse().unwrap();
        assert_eq!(n, 1200 - 600 - 30);
        let st = pr(&["-show_entries", "stream=codec_name,start_time,duration"]);
        assert_eq!(st.lines().filter(|l| l.starts_with("aac")).count(), 2, "{st}");
        for l in st.lines() {
            let f: Vec<f64> = l.split(',').filter_map(|x| x.parse().ok()).collect();
            assert!(f[0] < 0.022 && (f[1] - 10.0).abs() < 0.05, "{st}");
        }
        // Затёртый буфер — честная ошибка, а не битый ролик
        assert!(write(&out, &v, &auds, |_, _| false).is_err());
        let _ = std::fs::remove_dir_all(dir);
    }
}
