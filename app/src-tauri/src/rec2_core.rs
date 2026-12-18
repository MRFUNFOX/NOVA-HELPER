//! «Запись и откат» v2 — то, что не зависит от Windows и проверяется тестами:
//! варианты разрешения от монитора, битрейт, круговой буфер в одном файле, разбор H.264.
//! Сам захват и кодер — в rec2.rs (только Windows). Спецификация — claude/recorder-v2-spec.md.

use std::collections::VecDeque;
use std::fs::{File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::Path;

/// Высоты, которые предлагаем игроку (выше монитора не показываем)
pub const HEIGHTS: [u32; 6] = [360, 480, 720, 1080, 1440, 2160];

/// Варианты разрешения для монитора высотой `mon_h`: «360p» … и «native» (как монитор)
pub fn res_options(mon_h: u32) -> Vec<String> {
    let mut v: Vec<String> = HEIGHTS.iter().filter(|h| **h < mon_h).map(|h| format!("{h}p")).collect();
    v.push("native".into());
    v
}

/// Размер картинки в ролике: по высоте из настройки, ширина — по пропорциям монитора, чётная.
/// Выше монитора не растягиваем.
pub fn out_size(res: &str, mon: (u32, u32)) -> (u32, u32) {
    let even = |x: u32| (x.max(2) / 2) * 2;
    let h = res.trim_end_matches('p').parse::<u32>().ok().filter(|h| *h < mon.1);
    match h {
        Some(h) => (even((mon.0 as u64 * h as u64 / mon.1.max(1) as u64) as u32), even(h)),
        None => (even(mon.0), even(mon.1)),
    }
}

/// Битрейт по высоте картинки, кбит/с (таблица утверждена 17.12.2026). 30 к/с — примерно ⅔ от 60.
pub fn bitrate_kbps(height: u32, fps: u32) -> u32 {
    let (b60, b30) = match height {
        0..=360 => (3000, 2000),
        361..=480 => (5000, 3500),
        481..=720 => (10000, 7000),
        721..=1080 => (25000, 16000),
        1081..=1440 => (40000, 26000),
        _ => (70000, 45000),
    };
    if fps >= 60 { b60 } else { b30 }
}

// ── Разбор H.264 (поток Annex B, как отдаёт кодер Windows) ──

/// Типы NAL-блоков в кадре
pub fn nal_types(data: &[u8]) -> Vec<u8> {
    let mut v = Vec::new();
    let mut i = 0;
    while i + 3 < data.len() {
        let sc3 = data[i] == 0 && data[i + 1] == 0 && data[i + 2] == 1;
        if sc3 {
            v.push(data[i + 3] & 0x1f);
            i += 3;
        } else {
            i += 1;
        }
    }
    v
}
/// Ключевой кадр (IDR): с него можно начинать ролик
pub fn is_key(data: &[u8]) -> bool { nal_types(data).contains(&5) }
/// В кадре уже есть SPS/PPS (без них ролик с этого места не откроется)
pub fn has_headers(data: &[u8]) -> bool { let t = nal_types(data); t.contains(&7) && t.contains(&8) }

// ── Круговой буфер в одном файле ──

/// Один сжатый кадр в буфере
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Packet {
    /// Время кадра от начала работы, мкс
    pub t: u64,
    /// Позиция в «бесконечном» потоке (в файле — по модулю ёмкости)
    pub off: u64,
    pub len: u32,
    pub key: bool,
}

/// Последние N минут сжатого видео в одном файле фиксированного размера: пишем по кругу,
/// старое затирается. Файл не растёт, кусочков нет.
pub struct Ring {
    file: File,
    cap: u64,
    head: u64,
    idx: VecDeque<Packet>,
}

impl Ring {
    pub fn create(path: &Path, cap: u64) -> std::io::Result<Ring> {
        let file = OpenOptions::new().read(true).write(true).create(true).truncate(true).open(path)?;
        file.set_len(cap)?;
        Ok(Ring { file, cap: cap.max(1 << 20), head: 0, idx: VecDeque::new() })
    }

    pub fn push(&mut self, t: u64, data: &[u8], key: bool) -> std::io::Result<()> {
        let len = data.len() as u64;
        if len == 0 || len > self.cap / 4 {
            return Ok(());
        }
        let pos = self.head % self.cap;
        let first = (self.cap - pos).min(len) as usize;
        self.file.seek(SeekFrom::Start(pos))?;
        self.file.write_all(&data[..first])?;
        if first < data.len() {
            self.file.seek(SeekFrom::Start(0))?;
            self.file.write_all(&data[first..])?;
        }
        self.idx.push_back(Packet { t, off: self.head, len: len as u32, key });
        self.head += len;
        // Забыть кадры, чьи байты уже затёрты
        while let Some(p) = self.idx.front() {
            if p.off < self.head.saturating_sub(self.cap) { self.idx.pop_front(); } else { break; }
        }
        Ok(())
    }

    /// Самое старое время, которое ещё есть в буфере (мкс)
    pub fn oldest(&self) -> Option<u64> { self.idx.iter().find(|p| p.key).map(|p| p.t) }
    pub fn newest(&self) -> Option<u64> { self.idx.back().map(|p| p.t) }

    /// Кадры для ролика с момента `from` (мкс): начинаем с ближайшего ключевого кадра не позже `from`,
    /// а если такого нет — с самого раннего ключевого
    pub fn range(&self, from: u64) -> Vec<Packet> {
        let keys: Vec<usize> = self.idx.iter().enumerate().filter(|(_, p)| p.key).map(|(i, _)| i).collect();
        let Some(&first) = keys.first() else { return Vec::new() };
        let start = keys.iter().rev().find(|i| self.idx[**i].t <= from).copied().unwrap_or(first);
        self.idx.iter().skip(start).copied().collect()
    }

    pub fn read(&mut self, p: &Packet) -> std::io::Result<Vec<u8>> {
        let mut buf = vec![0u8; p.len as usize];
        let pos = p.off % self.cap;
        let first = (self.cap - pos).min(p.len as u64) as usize;
        self.file.seek(SeekFrom::Start(pos))?;
        self.file.read_exact(&mut buf[..first])?;
        if first < buf.len() {
            self.file.seek(SeekFrom::Start(0))?;
            self.file.read_exact(&mut buf[first..])?;
        }
        Ok(buf)
    }
}

/// Ёмкость файла под `minutes` минут при битрейте `kbps`, с запасом в полтора раза
pub fn ring_bytes(kbps: u32, minutes: u32) -> u64 {
    kbps as u64 * 1000 / 8 * 60 * minutes.max(1) as u64 * 3 / 2
}


// ── Звук ──

/// Частота звука, Гц (как у старой записи)
pub const AUDIO_RATE: u32 = 48_000;
/// Битрейт AAC на дорожку, байт/с (160 кбит/с)
pub const AAC_BYTES: u32 = 20_000;

/// Стерео f32 → 16 бит (так принимает кодер AAC Windows), с ограничением громкости
/// Громкость источника: `pct` процентов (100 — без изменений)
pub fn gain(mut v: Vec<f32>, pct: u32) -> Vec<f32> {
    if pct != 100 {
        let k = pct as f32 / 100.0;
        v.iter_mut().for_each(|x| *x *= k);
    }
    v
}

pub fn to_i16(x: f32) -> i16 { (x.clamp(-1.0, 1.0) * 32767.0) as i16 }

/// Микрофон и компьютер (стерео, по `n` кадров) → дорожки 16 бит.
/// Одна дорожка — смесь; две — 1: компьютер, 2: микрофон. Выключенный источник — тишина.
pub fn tracks(mic: &[f32], sys: &[f32], mic_on: bool, sys_on: bool, split: bool) -> Vec<Vec<i16>> {
    let n = mic.len().min(sys.len());
    let m = |i: usize| if mic_on { mic[i] } else { 0.0 };
    let c = |i: usize| if sys_on { sys[i] } else { 0.0 };
    if split {
        vec![(0..n).map(|i| to_i16(c(i))).collect(), (0..n).map(|i| to_i16(m(i))).collect()]
    } else {
        vec![(0..n).map(|i| to_i16(c(i) + m(i))).collect()]
    }
}

/// Звук для ролика: кадры не раньше картинки `tv0`. Возвращает кадры и на сколько звук начинается позже картинки (мкс)
pub fn audio_from(pk: Vec<Packet>, tv0: u64) -> (Vec<Packet>, u64) {
    let v: Vec<Packet> = pk.into_iter().filter(|p| p.t >= tv0).collect();
    let off = v.first().map_or(0, |p| p.t - tv0);
    (v, off)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn volume() {
        assert_eq!(gain(vec![0.25, -0.5], 200), vec![0.5, -1.0]);
        assert_eq!(gain(vec![0.5], 0), vec![0.0]);
        assert_eq!(gain(vec![0.3], 100), vec![0.3]);
        assert_eq!(to_i16(gain(vec![0.8], 200)[0]), 32767);
    }

    #[test]
    fn options_follow_monitor() {
        assert_eq!(res_options(1080), vec!["360p", "480p", "720p", "native"]);
        assert_eq!(res_options(1440), vec!["360p", "480p", "720p", "1080p", "native"]);
        assert_eq!(out_size("1080p", (2560, 1440)), (1920, 1080));
        assert_eq!(out_size("360p", (2560, 1080)), (852, 360));
        assert_eq!(out_size("native", (2560, 1440)), (2560, 1440));
        assert_eq!(out_size("1440p", (1920, 1080)), (1920, 1080)); // выше монитора не растягиваем
        assert_eq!(bitrate_kbps(1080, 60), 25000);
        assert_eq!(bitrate_kbps(1440, 30), 26000);
    }

    #[test]
    fn audio_tracks_and_sync() {
        let mic = [0.5, 0.5, 0.25, 0.25];
        let sys = [0.25, 0.25, 0.9, 0.9];
        let one = tracks(&mic, &sys, true, true, false);
        assert_eq!(one.len(), 1);
        assert_eq!(one[0][0], to_i16(0.75));
        assert_eq!(one[0][2], 32767); // 1.15 — ограничено
        let two = tracks(&mic, &sys, false, true, true);
        assert_eq!(two.len(), 2);
        assert_eq!(two[0][2], to_i16(0.9)); // 1 — компьютер
        assert!(two[1].iter().all(|x| *x == 0)); // микрофон выключен
        let pk = |t| Packet { t, off: 0, len: 1, key: true };
        let (v, off) = audio_from(vec![pk(990_000), pk(1_011_000), pk(1_032_000)], 1_000_000);
        assert_eq!(v.len(), 2);
        assert_eq!(off, 11_000);
    }

    #[test]
    fn h264_keyframes() {
        let idr = [0, 0, 0, 1, 0x67, 1, 2, 0, 0, 1, 0x68, 3, 0, 0, 1, 0x65, 9, 9];
        assert!(is_key(&idr) && has_headers(&idr));
        let p = [0, 0, 0, 1, 0x41, 7, 7];
        assert!(!is_key(&p) && !has_headers(&p));
    }

    #[test]
    fn ring_wraps_and_keeps_recent() {
        let dir = std::env::temp_dir().join(format!("nh-ring-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let mut r = Ring::create(&dir.join("replay.buf"), 1 << 20).unwrap();
        // 10 кадров в секунду, ключевой — каждый 10-й, кадр 30 КБ: в 1 МБ влезает ~34 кадра
        for i in 0..100u64 {
            let data = vec![(i % 251) as u8; 30_000];
            r.push(i * 100_000, &data, i % 10 == 0).unwrap();
        }
        let old = r.oldest().unwrap();
        assert!(old >= 7_000_000, "{old}"); // старое затёрто
        let pk = r.range(9_500_000);
        assert_eq!(pk[0].t, 9_000_000); // начинаем с ключевого не позже запрошенного
        assert!(pk[0].key);
        assert_eq!(pk.last().unwrap().t, 9_900_000);
        let b = r.read(&pk[3]).unwrap();
        assert_eq!(b.len(), 30_000);
        assert!(b.iter().all(|x| *x == (93 % 251) as u8));
        // Запрос раньше, чем есть, — с самого раннего ключевого
        assert_eq!(r.range(0)[0].t, old);
        let _ = std::fs::remove_dir_all(dir);
    }
}
