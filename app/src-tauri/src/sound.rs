//! Звуки программы (04.12.2026): сигнал цели скупщиков и сигнал напоминания.
//!
//! Играет сама программа через Windows (PlaySound), а не браузерный движок окна: движок
//! пускает звук только после клика по этому окну, а окно плашки напоминания игрок не трогает —
//! в тестовой 0.9.11 напоминание звучало молча. Громкость каждого звука — из Настроек (0–100).

/// Ноты сигнала: (частота, начало в секундах)
fn notes(kind: &str) -> (&'static [(f64, f64)], f64) {
    match kind {
        // Напоминание: два раза «динь-дон»
        "remind" => (&[(988.0, 0.0), (1318.5, 0.14), (988.0, 0.42), (1318.5, 0.56)], 0.5),
        // Цель скупщиков: одна пара нот
        _ => (&[(880.0, 0.0), (1318.5, 0.16)], 0.6),
    }
}

/// WAV (44,1 кГц, 16 бит, моно) с сигналом нужной громкости
fn wav(kind: &str, volume: f64) -> Vec<u8> {
    const SR: f64 = 44_100.0;
    let (tones, dur) = notes(kind);
    // Громкость на слух растёт не прямо: 50% на ползунке ≈ вдвое тише, а не на четверть
    let v = (volume.clamp(0.0, 100.0) / 100.0).powi(2);
    let peak = 0.48 * v;
    let total = tones.iter().map(|t| t.1).fold(0.0, f64::max) + dur + 0.05;
    let n = (total * SR) as usize;
    let decay = (1000.0f64).ln() / (dur - 0.02);
    let mut pcm = Vec::with_capacity(n * 2);
    for i in 0..n {
        let t = i as f64 / SR;
        let mut s = 0.0;
        for &(f, start) in tones {
            let lt = t - start;
            if !(0.0..dur).contains(&lt) {
                continue;
            }
            let env = if lt < 0.02 { lt / 0.02 } else { (-(lt - 0.02) * decay).exp() };
            s += (std::f64::consts::TAU * f * lt).sin() * env * peak;
        }
        let x = (s.clamp(-1.0, 1.0) * 32767.0) as i16;
        pcm.extend_from_slice(&x.to_le_bytes());
    }
    let mut out = Vec::with_capacity(44 + pcm.len());
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + pcm.len() as u32).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes()); // PCM
    out.extend_from_slice(&1u16.to_le_bytes()); // моно
    out.extend_from_slice(&44_100u32.to_le_bytes());
    out.extend_from_slice(&(44_100u32 * 2).to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&(pcm.len() as u32).to_le_bytes());
    out.extend_from_slice(&pcm);
    out
}

#[cfg(windows)]
fn play(data: Vec<u8>) {
    use windows::Win32::Media::Audio::{PlaySoundW, SND_MEMORY, SND_NODEFAULT};
    use windows::core::PCWSTR;
    // Без SND_ASYNC: играем в своём потоке, звук держит свои байты, пока не доиграет
    std::thread::spawn(move || unsafe {
        let _ = PlaySoundW(PCWSTR(data.as_ptr() as *const u16), None, SND_MEMORY | SND_NODEFAULT);
    });
}

#[cfg(not(windows))]
fn play(_data: Vec<u8>) {}

/// Сыграть сигнал: kind — "buyers" или "remind", volume — 0–100
#[tauri::command]
pub async fn play_sound(kind: String, volume: f64) {
    if volume <= 0.0 {
        return;
    }
    play(wav(&kind, volume));
}

#[cfg(test)]
mod tests {
    #[test]
    fn wav_has_header_and_sound() {
        let w = super::wav("remind", 75.0);
        assert_eq!(&w[0..4], b"RIFF");
        assert!(w.len() > 44 + 44_100);
        assert!(w[44..].chunks(2).any(|c| i16::from_le_bytes([c[0], c[1]]).abs() > 5000));
    }
}
