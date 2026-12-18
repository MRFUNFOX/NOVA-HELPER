//! Звук для «Записи и мгновенного повтора» (16.12.2026): микрофон и звук компьютера (то, что слышно в
//! колонках: игра, Discord, музыка — режим loopback Windows) → один поток на 4 канала, 48 кГц, f32:
//! 0–1 — микрофон, 2–3 — компьютер. Поток идёт ffmpeg по локальному соединению 127.0.0.1 (ffmpeg
//! подключается сам); ffmpeg смешивает каналы в одну дорожку или раскладывает на две.
//!
//! Время держит этот поток, а не устройства: каждые 10 мс отдаём ровно столько кадров, сколько прошло
//! времени. Устройство молчит (loopback в тишине ничего не присылает) — тишина; копится лишнее — старое
//! выбрасываем. Так звук не уплывает от видео.

use crate::rec_core::AUDIO_RATE;
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use std::collections::VecDeque;
use std::io::Write;
use std::net::TcpListener;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

/// Микрофон и звук компьютера включены (меняются на лету, без перезапуска записи)
pub static MIC_ON: AtomicBool = AtomicBool::new(true);
pub static SYS_ON: AtomicBool = AtomicBool::new(true);
/// Громкость, % (меняется на лету)
pub static MIC_VOL: AtomicU32 = AtomicU32::new(100);
pub static SYS_VOL: AtomicU32 = AtomicU32::new(100);

/// Взять `n` кадров микрофона и компьютера с учётом громкости
pub(crate) fn take_both(mic: &Buf, sys: &Buf, n: usize) -> (Vec<f32>, Vec<f32>) {
    use crate::rec2_core::gain;
    (gain(take(mic, n), MIC_VOL.load(Ordering::Relaxed)), gain(take(sys, n), SYS_VOL.load(Ordering::Relaxed)))
}

pub(crate) type Buf = Arc<Mutex<VecDeque<f32>>>;

pub struct AudioRun {
    stop: Arc<AtomicBool>,
    handle: Option<JoinHandle<()>>,
}

impl AudioRun {
    pub fn stop(mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
    }
}

/// Линейная передискретизация устройства в 48 кГц стерео
struct Resampler {
    step: f64,
    pos: f64,
    prev: [f32; 2],
}

impl Resampler {
    fn new(rate: u32) -> Self {
        Self { step: rate as f64 / AUDIO_RATE as f64, pos: 0.0, prev: [0.0; 2] }
    }
    /// Один входной кадр → 0..n выходных (между прошлым кадром и этим)
    fn push(&mut self, f: [f32; 2], out: &mut VecDeque<f32>) {
        while self.pos < 1.0 {
            let a = self.pos as f32;
            out.push_back(self.prev[0] + (f[0] - self.prev[0]) * a);
            out.push_back(self.prev[1] + (f[1] - self.prev[1]) * a);
            self.pos += self.step;
        }
        self.pos -= 1.0;
        self.prev = f;
    }
}

/// Кадры устройства (любое число каналов) → стерео
fn frames<T: Copy>(data: &[T], ch: usize, conv: impl Fn(T) -> f32, mut f: impl FnMut([f32; 2])) {
    for fr in data.chunks(ch.max(1)) {
        let l = conv(fr[0]);
        let r = if fr.len() > 1 { conv(fr[1]) } else { l };
        f([l, r]);
    }
}

/// Открыть поток устройства. `loopback` — звук компьютера: входной поток на устройстве вывода (WASAPI loopback)
pub(crate) fn open(dev: cpal::Device, loopback: bool, buf: Buf) -> Option<cpal::Stream> {
    let cfg = if loopback { dev.default_output_config().ok()? } else { dev.default_input_config().ok()? };
    let ch = cfg.channels() as usize;
    let rs = Arc::new(Mutex::new(Resampler::new(cfg.sample_rate().0)));
    let err = |_e: cpal::StreamError| {};
    macro_rules! build {
        ($t:ty, $conv:expr) => {{
            let (buf, rs) = (buf.clone(), rs.clone());
            dev.build_input_stream(
                &cfg.config(),
                move |d: &[$t], _| {
                    let (Ok(mut b), Ok(mut r)) = (buf.lock(), rs.lock()) else { return };
                    frames(d, ch, $conv, |f| r.push(f, &mut b));
                },
                err,
                None,
            )
        }};
    }
    let s = match cfg.sample_format() {
        cpal::SampleFormat::F32 => build!(f32, |x: f32| x),
        cpal::SampleFormat::I16 => build!(i16, |x: i16| x as f32 / 32768.0),
        cpal::SampleFormat::U16 => build!(u16, |x: u16| (x as f32 - 32768.0) / 32768.0),
        cpal::SampleFormat::I32 => build!(i32, |x: i32| x as f32 / 2_147_483_648.0),
        _ => return None,
    }
    .ok()?;
    s.play().ok()?;
    Some(s)
}

/// Взять `n` стерео-кадров из буфера (не хватает — тишина)
pub(crate) fn take(buf: &Buf, n: usize) -> Vec<f32> {
    let mut out = vec![0.0f32; n * 2];
    if let Ok(mut b) = buf.lock() {
        // Запас в буфере = на столько звук отстаёт от картинки. Больше 0,06 с (устройство отдаёт пачками
        // или после паузы) — выбрасываем старое, оставляем 0,02 с. Раньше держали до 0,25 с — звук опаздывал (17.12.2026)
        let max = AUDIO_RATE as usize * 6 / 100 * 2;
        if b.len() > max {
            let keep = AUDIO_RATE as usize / 50 * 2;
            let drop = b.len() - keep;
            b.drain(..drop);
        }
        let k = b.len().min(n * 2);
        for (i, v) in b.drain(..k).enumerate() {
            out[i] = v;
        }
    }
    out
}

/// Названия микрофонов и устройств вывода (звук компьютера берём с устройства вывода)
pub fn devices() -> (Vec<String>, Vec<String>) {
    let host = cpal::default_host();
    let mut mics: Vec<String> = host.input_devices().ok().into_iter().flatten().filter_map(|d| d.name().ok()).collect();
    let mut outs: Vec<String> = host.output_devices().ok().into_iter().flatten().filter_map(|d| d.name().ok()).collect();
    mics.dedup();
    outs.dedup();
    (mics, outs)
}

/// Устройство по названию из настроек; пусто или не найдено — устройство Windows по умолчанию
pub(crate) fn device(name: &str, input: bool) -> Option<cpal::Device> {
    let host = cpal::default_host();
    if !name.is_empty() {
        let list = if input { host.input_devices().ok() } else { host.output_devices().ok() };
        if let Some(d) = list.into_iter().flatten().find(|d| d.name().ok().as_deref() == Some(name)) {
            return Some(d);
        }
    }
    if input { host.default_input_device() } else { host.default_output_device() }
}

/// Собрать 4 канала из микрофона и компьютера с учётом выключенных источников
pub fn interleave(mic: &[f32], sys: &[f32], mic_on: bool, sys_on: bool) -> Vec<f32> {
    let n = mic.len().min(sys.len()) / 2;
    let mut out = Vec::with_capacity(n * 4);
    for i in 0..n {
        let (ml, mr) = if mic_on { (mic[2 * i], mic[2 * i + 1]) } else { (0.0, 0.0) };
        let (sl, sr) = if sys_on { (sys[2 * i], sys[2 * i + 1]) } else { (0.0, 0.0) };
        out.extend_from_slice(&[ml, mr, sl, sr]);
    }
    out
}

/// Запустить звук: ждём, пока ffmpeg подключится к `listener`, и отдаём ему поток, пока не остановят
/// `t0` — момент первого отсчёта: до подключения ffmpeg и открытия устройств — тишина, дальше ровно по времени
pub fn start(listener: TcpListener, t0: Instant) -> AudioRun {
    let stop = Arc::new(AtomicBool::new(false));
    let st = stop.clone();
    let handle = std::thread::spawn(move || run(listener, st, t0));
    AudioRun { stop, handle: Some(handle) }
}

fn run(listener: TcpListener, stop: Arc<AtomicBool>, t0: Instant) {
    let _ = listener.set_nonblocking(true);
    let begin = Instant::now();
    let mut conn = loop {
        if stop.load(Ordering::SeqCst) || begin.elapsed() > Duration::from_secs(20) {
            return;
        }
        match listener.accept() {
            Ok((c, _)) => break c,
            Err(_) => std::thread::sleep(Duration::from_millis(20)),
        }
    };
    let _ = conn.set_nonblocking(false);
    let _ = conn.set_nodelay(true);
    let _ = conn.set_write_timeout(Some(Duration::from_secs(3)));

    // Потоки устройств живут в этом же потоке (cpal::Stream нельзя передавать между потоками)
    let mic: Buf = Arc::new(Mutex::new(VecDeque::new()));
    let sys: Buf = Arc::new(Mutex::new(VecDeque::new()));
    let host = cpal::default_host();
    let _mic_stream = host.default_input_device().and_then(|d| open(d, false, mic.clone()));
    let _sys_stream = host.default_output_device().and_then(|d| open(d, true, sys.clone()));

    let mut sent: u64 = 0;
    while !stop.load(Ordering::SeqCst) {
        let due = (t0.elapsed().as_secs_f64() * AUDIO_RATE as f64) as u64;
        let n = due.saturating_sub(sent) as usize;
        if n > 0 {
            let (m, s) = take_both(&mic, &sys, n);
            let out = interleave(&m, &s, MIC_ON.load(Ordering::Relaxed), SYS_ON.load(Ordering::Relaxed));
            let bytes: Vec<u8> = out.iter().flat_map(|v| v.to_le_bytes()).collect();
            if conn.write_all(&bytes).is_err() {
                // ffmpeg закрылся — сторож перезапустит запись
                return;
            }
            sent += n as u64;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resampler_keeps_rate() {
        // 44,1 кГц → 48 кГц: за секунду входа — секунда выхода (±1 кадр)
        let mut r = Resampler::new(44_100);
        let mut out = VecDeque::new();
        for i in 0..44_100 {
            let v = (i as f32 / 100.0).sin();
            r.push([v, v], &mut out);
        }
        let frames = out.len() / 2;
        assert!((47_998..=48_002).contains(&frames), "{frames}");
        // 48 → 48: один к одному
        let mut r = Resampler::new(48_000);
        let mut out = VecDeque::new();
        for _ in 0..1000 {
            r.push([0.5, -0.5], &mut out);
        }
        assert_eq!(out.len() / 2, 1000);
    }

    #[test]
    fn mono_to_stereo_and_mute() {
        let mut got = vec![];
        frames(&[0.1f32, 0.2, 0.3], 1, |x| x, |f| got.push(f));
        assert_eq!(got, vec![[0.1, 0.1], [0.2, 0.2], [0.3, 0.3]]);
        let mut got = vec![];
        frames(&[1i16, 2, 3, 9, 4, 5, 6, 9], 4, |x| x as f32, |f| got.push(f));
        assert_eq!(got, vec![[1.0, 2.0], [4.0, 5.0]]);
        let out = interleave(&[0.1, 0.2], &[0.3, 0.4], true, false);
        assert_eq!(out, vec![0.1, 0.2, 0.0, 0.0]);
        let out = interleave(&[0.1, 0.2], &[0.3, 0.4], false, true);
        assert_eq!(out, vec![0.0, 0.0, 0.3, 0.4]);
    }

    #[test]
    fn take_pads_and_trims() {
        let b: Buf = Arc::new(Mutex::new(VecDeque::from(vec![0.5; 4])));
        assert_eq!(take(&b, 3), vec![0.5, 0.5, 0.5, 0.5, 0.0, 0.0]);
        // Больше 0,06 с — оставляем последние 0,02 с
        let b: Buf = Arc::new(Mutex::new(VecDeque::from(vec![0.1; 48_000])));
        let _ = take(&b, 0);
        assert_eq!(b.lock().unwrap().len(), 1_920);
        // 0,05 с не трогаем
        let b: Buf = Arc::new(Mutex::new(VecDeque::from(vec![0.1; 4_800])));
        let _ = take(&b, 0);
        assert_eq!(b.lock().unwrap().len(), 4_800);
    }
}
