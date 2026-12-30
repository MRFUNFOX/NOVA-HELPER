//! «Запись и откат» v2 — двигатель (только Windows). Спецификация: claude/recorder-v2-spec.md.
//!
//! Захват Windows (окно игры, иначе монитор) → видеопроцессор видеокарты (размер + BGRA→NV12) →
//! кодер H.264 видеокарты через Media Foundation → круговой файл (rec2_core::Ring).
//! Кадр всё время на видеокарте. Кадры идут по часам ровно 30/60 в секунду: нового кадра от Windows нет —
//! повторяем последний (игра не менялась), а сколько повторов — пишем в лог.
//! Звук (шаг 2): микрофон и звук компьютера → AAC (кодер Windows) → свой круговой файл на дорожку; часы общие с картинкой.

#![cfg(windows)]

use crate::rec2_core::{self as core, Ring};
use crate::rec_mp4;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use windows::core::{Interface, GUID};
use windows::Graphics::Capture::{Direct3D11CaptureFramePool, GraphicsCaptureAccess, GraphicsCaptureAccessKind, GraphicsCaptureItem, GraphicsCaptureSession};
use windows::Graphics::DirectX::Direct3D11::IDirect3DDevice;
use windows::Graphics::DirectX::DirectXPixelFormat;
use windows::Win32::Foundation::{HMODULE, HWND, POINT, RECT};
use windows::Win32::Graphics::Direct3D::{D3D_DRIVER_TYPE_HARDWARE, D3D_DRIVER_TYPE_UNKNOWN};
use windows::Win32::Graphics::Direct3D11::*;
use windows::Win32::Graphics::Dxgi::Common::*;
use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIAdapter1, IDXGIDevice, IDXGIFactory1, IDXGIOutput1, IDXGIOutputDuplication, IDXGIResource, DXGI_ERROR_ACCESS_LOST, DXGI_ERROR_WAIT_TIMEOUT, DXGI_OUTDUPL_FRAME_INFO};
use windows::Win32::Graphics::Gdi::{ClientToScreen, GetMonitorInfoW, MonitorFromWindow, HMONITOR, MONITORINFO, MONITOR_DEFAULTTONEAREST, MONITOR_DEFAULTTOPRIMARY};
use windows::Win32::Media::MediaFoundation::*;
use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
use windows::Win32::System::Variant::VARIANT;
use windows::Win32::System::WinRT::Direct3D11::{CreateDirect3D11DeviceFromDXGIDevice, IDirect3DDxgiInterfaceAccess};
use windows::Win32::System::WinRT::Graphics::Capture::IGraphicsCaptureItemInterop;
use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, GetClientRect};

/// Что и как писать
#[derive(Clone, Debug)]
pub struct Cfg {
    /// «360p» … «native»
    pub res: String,
    pub fps: u32,
    pub minutes: u32,
    /// Папка для служебного файла буфера
    pub dir: PathBuf,
    /// Две дорожки (1 — компьютер, 2 — микрофон) вместо одной общей
    pub split: bool,
    /// Устройства по названию; пусто — по умолчанию Windows
    pub mic_dev: String,
    pub sys_dev: String,
    /// Битрейт вручную, Мбит/с; 0 — авто по разрешению
    pub mbps: u32,
}

/// Счётчики для лога и окна
#[derive(Default)]
pub struct Stats {
    pub frames: AtomicU64,
    /// Кадров, когда Windows не дала новый кадр (повтор последнего)
    pub repeats: AtomicU64,
    /// Кадров, которые кодер не успел принять
    pub dropped: AtomicU64,
}

/// Снимок экрана: точки BGRA подряд, без отступов между строками
pub struct Shot { pub w: u32, pub h: u32, pub bgra: Vec<u8> }
/// Кто-то ждёт снимок: главный цикл отдаст ближайший кадр
type ShotSlot = Mutex<Option<std::sync::mpsc::Sender<Result<Shot, String>>>>;

/// Что уже известно о картинке — для оглавления mp4 (SPS, PPS, размер)
#[derive(Default, Clone)]
struct Meta { sps: Vec<u8>, pps: Vec<u8>, size: (u32, u32) }

/// Всё, что нужно для сохранения повтора; двигатель при этом пишет дальше
pub struct Pending {
    video: rec_mp4::Video,
    audio: Vec<rec_mp4::Source>,
    ring: Arc<Mutex<Option<Ring>>>,
    aring: Arc<Mutex<Vec<Ring>>>,
}

impl Pending {
    /// Собрать .mp4 за один проход. Возвращает длину, секунды
    pub fn write(self, out: &std::path::Path) -> std::io::Result<f64> {
        rec_mp4::write(out, &self.video, &self.audio, |track, off| match track {
            0 => self.ring.lock().unwrap().as_ref().is_some_and(|r| r.holds(off)),
            i => self.aring.lock().unwrap().get(i - 1).is_some_and(|r| r.holds(off)),
        })
    }
}

pub struct Engine {
    shot: Arc<ShotSlot>,
    meta: Arc<Mutex<Meta>>,
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
    ring: Arc<Mutex<Option<Ring>>>,
    /// Звуковые дорожки (одна или две)
    aring: Arc<Mutex<Vec<Ring>>>,
    athread: Option<JoinHandle<()>>,
    pub stats: Arc<Stats>,
    pub info: Arc<Mutex<String>>,
    /// Ошибка, из-за которой двигатель остановился сам
    pub error: Arc<Mutex<Option<String>>>,
    /// Начало работы — от него считается время кадров
    t0: Instant,
    fps: u32,
}

impl Engine {
    pub fn start(cfg: Cfg) -> Result<Engine, String> {
        let stop = Arc::new(AtomicBool::new(false));
        let ring: Arc<Mutex<Option<Ring>>> = Arc::new(Mutex::new(None));
        let aring: Arc<Mutex<Vec<Ring>>> = Arc::new(Mutex::new(Vec::new()));
        let shot: Arc<ShotSlot> = Arc::default();
        let meta: Arc<Mutex<Meta>> = Arc::default();
        let stats = Arc::new(Stats::default());
        let info = Arc::new(Mutex::new(String::new()));
        let error = Arc::new(Mutex::new(None));
        let (tx, rx) = std::sync::mpsc::channel::<Result<(), String>>();
        let t0 = Instant::now();
        let fps = cfg.fps.clamp(30, 60);
        let acfg = cfg.clone();
        let th = {
            let (stop, ring, stats, info, error, shot, meta) = (stop.clone(), ring.clone(), stats.clone(), info.clone(), error.clone(), shot.clone(), meta.clone());
            std::thread::Builder::new().name("rec2".into()).spawn(move || {
                let r = run(&cfg, t0, &stop, &ring, &stats, &info, &shot, &meta, &tx);
                if let Err(e) = r {
                    let _ = tx.send(Err(e.clone()));
                    *error.lock().unwrap() = Some(e);
                }
            }).map_err(|e| e.to_string())?
        };
        // Ждём, пока двигатель скажет «готов» или ошибку настройки
        match rx.recv_timeout(Duration::from_secs(10)) {
            Ok(Ok(())) => {
                // Звук — своим потоком, те же часы t0. Не завёлся — ролик будет без звука, картинка не страдает
                let athread = {
                    let (stop, aring, info) = (stop.clone(), aring.clone(), info.clone());
                    std::thread::Builder::new().name("rec2-audio".into()).spawn(move || {
                        if let Err(e) = run_audio(&acfg, t0, &stop, &aring) {
                            let mut i = info.lock().unwrap();
                            i.push_str(&format!(" · звук не работает: {e}"));
                        }
                    }).ok()
                };
                Ok(Engine { shot, meta, stop, thread: Some(th), ring, aring, athread, stats, info, error, t0, fps })
            }
            Ok(Err(e)) => { let _ = th.join(); Err(e) }
            Err(_) => { stop.store(true, Ordering::SeqCst); Err("Запись не запустилась за 10 секунд".into()) }
        }
    }

    pub fn running(&self) -> bool { self.thread.as_ref().is_some_and(|t| !t.is_finished()) }

    /// Последние `secs` секунд — что и откуда сохранять. Быстро: диск не читаем, запись не держим
    pub fn pending(&self, secs: u32) -> Result<Pending, String> {
        let now = self.t0.elapsed().as_micros() as u64;
        let src = self.ring.lock().unwrap().as_ref().ok_or("Буфер ещё не готов")?.source(now.saturating_sub(secs as u64 * 1_000_000));
        let Some(first) = src.packets.first() else { return Err("В буфере пока пусто".into()) };
        let from = first.t;
        let audio = self.aring.lock().unwrap().iter().map(|r| r.source(from)).collect();
        let m = self.meta.lock().unwrap().clone();
        Ok(Pending {
            video: rec_mp4::Video { src, size: m.size, fps: self.fps, sps: m.sps, pps: m.pps },
            audio, ring: self.ring.clone(), aring: self.aring.clone(),
        })
    }

    /// Попросить снимок ближайшего кадра игры (в родном размере)
    pub fn ask_shot(&self) -> std::sync::mpsc::Receiver<Result<Shot, String>> {
        let (tx, rx) = std::sync::mpsc::channel();
        *self.shot.lock().unwrap() = Some(tx);
        rx
    }

    pub fn stop(mut self) { self.halt(); }
    fn halt(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(t) = self.thread.take() { let _ = t.join(); }
        if let Some(t) = self.athread.take() { let _ = t.join(); }
    }
}
impl Drop for Engine { fn drop(&mut self) { self.halt(); } }

/// Окно GTA (класс окна игры RAGE/GTA V), иначе — None (пишем монитор)
fn game_window() -> Option<HWND> {
    unsafe { FindWindowW(windows::core::w!("grcWindow"), None).ok().filter(|h| !h.is_invalid()) }
}

/// Выход (монитор) и его видеокарта
unsafe fn output_of(mon: HMONITOR) -> Option<(IDXGIAdapter1, IDXGIOutput1)> {
    let f: IDXGIFactory1 = CreateDXGIFactory1().ok()?;
    let mut i = 0;
    while let Ok(ad) = f.EnumAdapters1(i) {
        let mut j = 0;
        while let Ok(o) = ad.EnumOutputs(j) {
            if o.GetDesc().is_ok_and(|d| d.Monitor == mon) {
                return o.cast::<IDXGIOutput1>().ok().map(|o1| (ad.clone(), o1));
            }
            j += 1;
        }
        i += 1;
    }
    None
}

/// Где на мониторе картинка игры (без рамок окна): x, y от угла монитора, ширина, высота
unsafe fn crop_of(h: HWND, mon: &RECT) -> Option<(u32, u32, u32, u32)> {
    let mut rc = RECT::default();
    GetClientRect(h, &mut rc).ok()?;
    let mut p = POINT { x: 0, y: 0 };
    if !ClientToScreen(h, &mut p).as_bool() { return None; }
    let l = p.x.max(mon.left);
    let t = p.y.max(mon.top);
    let r = (p.x + rc.right).min(mon.right);
    let b = (p.y + rc.bottom).min(mon.bottom);
    (r - l >= 64 && b - t >= 64).then(|| ((l - mon.left) as u32, (t - mon.top) as u32, (r - l) as u32, (b - t) as u32))
}

/// Точки текстуры BGRA — в память компьютера
fn read_texture(dev: &ID3D11Device, ctx: &ID3D11DeviceContext, t: &ID3D11Texture2D) -> Result<Shot, String> {
    unsafe {
        let mut d = D3D11_TEXTURE2D_DESC::default();
        t.GetDesc(&mut d);
        let desc = D3D11_TEXTURE2D_DESC {
            Width: d.Width, Height: d.Height, MipLevels: 1, ArraySize: 1, Format: DXGI_FORMAT_B8G8R8A8_UNORM,
            SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 }, Usage: D3D11_USAGE_STAGING,
            BindFlags: 0, CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32, MiscFlags: 0,
        };
        let mut st = None;
        hr(dev.CreateTexture2D(&desc, None, Some(&mut st)), "Снимок")?;
        let st = st.ok_or("Снимок")?;
        ctx.CopySubresourceRegion(&st, 0, 0, 0, 0, t, 0, None);
        let mut m = D3D11_MAPPED_SUBRESOURCE::default();
        hr(ctx.Map(&st, 0, D3D11_MAP_READ, 0, Some(&mut m)), "Снимок")?;
        let row = d.Width as usize * 4;
        let mut bgra = Vec::with_capacity(row * d.Height as usize);
        for y in 0..d.Height as usize {
            bgra.extend_from_slice(std::slice::from_raw_parts((m.pData as *const u8).add(y * m.RowPitch as usize), row));
        }
        ctx.Unmap(&st, 0);
        Ok(Shot { w: d.Width, h: d.Height, bgra })
    }
}

/// Снимок без двигателя (мгновенный повтор выключен): на миг открыть копию экрана и взять кадр
pub fn snapshot() -> Result<Shot, String> {
    unsafe {
        let hwnd = game_window();
        let mon = match hwnd { Some(h) => MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST), None => MonitorFromWindow(HWND::default(), MONITOR_DEFAULTTOPRIMARY) };
        let mut mi = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        let _ = GetMonitorInfoW(mon, &mut mi);
        let (ad, output) = output_of(mon).ok_or("Не нашёл монитор с игрой")?;
        let (mut dev, mut ctx) = (None, None);
        hr(D3D11CreateDevice(&ad, D3D_DRIVER_TYPE_UNKNOWN, HMODULE::default(), D3D11_CREATE_DEVICE_BGRA_SUPPORT, None, D3D11_SDK_VERSION, Some(&mut dev), None, Some(&mut ctx)), "Видеокарта")?;
        let (dev, ctx) = (dev.ok_or("Видеокарта")?, ctx.ok_or("Видеокарта")?);
        let dup = hr(output.DuplicateOutput(&dev), "Копия экрана")?;
        // Первый кадр бывает пустым: ждём настоящий, а если экран не меняется — берём, что есть
        for i in 0..10 {
            let mut fi = DXGI_OUTDUPL_FRAME_INFO::default();
            let mut res: Option<IDXGIResource> = None;
            match dup.AcquireNextFrame(100, &mut fi, &mut res) {
                Ok(()) => {}
                Err(e) if e.code() == DXGI_ERROR_WAIT_TIMEOUT => continue,
                Err(e) => return Err(format!("Копия экрана: {e}")),
            }
            let t = res.and_then(|r| r.cast::<ID3D11Texture2D>().ok());
            if let (Some(t), true) = (t, fi.LastPresentTime != 0 || i == 9) {
                let mut d = D3D11_TEXTURE2D_DESC::default();
                t.GetDesc(&mut d);
                let (x, y, w, h) = hwnd.and_then(|h| crop_of(h, &mi.rcMonitor)).unwrap_or((0, 0, d.Width, d.Height));
                let (w, h) = (w.min(d.Width.saturating_sub(x)), h.min(d.Height.saturating_sub(y)));
                let desc = D3D11_TEXTURE2D_DESC {
                    Width: w, Height: h, MipLevels: 1, ArraySize: 1, Format: DXGI_FORMAT_B8G8R8A8_UNORM,
                    SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 }, Usage: D3D11_USAGE_DEFAULT,
                    BindFlags: D3D11_BIND_RENDER_TARGET.0 as u32, CPUAccessFlags: 0, MiscFlags: 0,
                };
                let mut own = None;
                hr(dev.CreateTexture2D(&desc, None, Some(&mut own)), "Снимок")?;
                let own = own.ok_or("Снимок")?;
                let b = D3D11_BOX { left: x, top: y, front: 0, right: x + w, bottom: y + h, back: 1 };
                ctx.CopySubresourceRegion(&own, 0, 0, 0, 0, &t, 0, Some(&b));
                let r = read_texture(&dev, &ctx, &own);
                let _ = dup.ReleaseFrame();
                return r;
            }
            let _ = dup.ReleaseFrame();
        }
        Err("Экран не отдал картинку — попробуйте ещё раз".into())
    }
}

/// Откуда берём кадры
enum Capture {
    /// Копия экрана (DXGI Desktop Duplication): без рамки, снимает то, что видно на мониторе
    Dup { out: IDXGIOutput1, dup: Option<IDXGIOutputDuplication> },
    /// Захват Windows (запасной)
    Wgc { pool: Direct3D11CaptureFramePool, session: GraphicsCaptureSession },
}

impl Capture {
    /// Положить свежий кадр в `src`. false — нового кадра нет (повторим прошлый)
    fn grab(&mut self, dev: &ID3D11Device, ctx: &ID3D11DeviceContext, src: &ID3D11Texture2D, size: (u32, u32), hwnd: Option<HWND>, mon: &RECT) -> Result<bool, String> {
        match self {
            Capture::Dup { out, dup } => unsafe {
                // Копию сбрасывает смена режима экрана, UAC, полноэкранная игра — пересоздаём
                if dup.is_none() {
                    *dup = out.DuplicateOutput(dev).ok();
                    if dup.is_none() { return Ok(false); }
                }
                let d = dup.as_ref().unwrap();
                let mut fi = DXGI_OUTDUPL_FRAME_INFO::default();
                let mut res: Option<IDXGIResource> = None;
                match d.AcquireNextFrame(0, &mut fi, &mut res) {
                    Ok(()) => {}
                    Err(e) if e.code() == DXGI_ERROR_WAIT_TIMEOUT => return Ok(false),
                    Err(e) if e.code() == DXGI_ERROR_ACCESS_LOST => { *dup = None; return Ok(false); }
                    Err(e) => return Err(format!("Копия экрана: {e}")),
                }
                let mut got = false;
                if fi.LastPresentTime != 0 {
                    if let Some(t) = res.and_then(|r| r.cast::<ID3D11Texture2D>().ok()) {
                        let (x, y, w, h) = hwnd.and_then(|h| crop_of(h, mon)).unwrap_or((0, 0, size.0, size.1));
                        let b = D3D11_BOX { left: x, top: y, front: 0, right: x + w.min(size.0), bottom: y + h.min(size.1), back: 1 };
                        ctx.CopySubresourceRegion(src, 0, 0, 0, 0, &t, 0, Some(&b));
                        got = true;
                    }
                }
                let _ = d.ReleaseFrame();
                Ok(got)
            },
            Capture::Wgc { pool, .. } => {
                let mut got = false;
                while let Ok(f) = pool.TryGetNextFrame() {
                    if let Ok(t) = f.Surface().and_then(|s| s.cast::<IDirect3DDxgiInterfaceAccess>()).and_then(|a| unsafe { a.GetInterface::<ID3D11Texture2D>() }) {
                        let mut d = D3D11_TEXTURE2D_DESC::default();
                        unsafe { t.GetDesc(&mut d); }
                        let b = D3D11_BOX { left: 0, top: 0, front: 0, right: d.Width.min(size.0), bottom: d.Height.min(size.1), back: 1 };
                        unsafe { ctx.CopySubresourceRegion(src, 0, 0, 0, 0, &t, 0, Some(&b)); }
                        got = true;
                    }
                    let _ = f.Close();
                }
                Ok(got)
            }
        }
    }

    fn close(&mut self) {
        match self {
            Capture::Dup { dup, .. } => { *dup = None; }
            Capture::Wgc { pool, session } => { let _ = session.Close(); let _ = pool.Close(); }
        }
    }
}

fn hr<T>(r: windows::core::Result<T>, what: &str) -> Result<T, String> { r.map_err(|e| format!("{what}: {e}")) }

#[allow(clippy::too_many_arguments)]
fn run(
    cfg: &Cfg, t0: Instant, stop: &AtomicBool, ring_slot: &Mutex<Option<Ring>>, stats: &Stats,
    info: &Mutex<String>, shot: &ShotSlot, meta: &Mutex<Meta>, ready: &std::sync::mpsc::Sender<Result<(), String>>,
) -> Result<(), String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        hr(MFStartup(MF_VERSION, MFSTARTUP_FULL), "Media Foundation")?;
    }
    // ── Что снимаем: монитор с игрой ──
    let hwnd = game_window();
    let mon: HMONITOR = unsafe { match hwnd { Some(h) => MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST), None => MonitorFromWindow(HWND::default(), MONITOR_DEFAULTTOPRIMARY) } };
    let mon_rect = unsafe {
        let mut mi = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        let _ = GetMonitorInfoW(mon, &mut mi);
        mi.rcMonitor
    };
    // Видеокарта, к которой подключён этот монитор: копия экрана берётся только с неё
    let found = unsafe { output_of(mon) };
    // ── Видеокарта ──
    let (dev, ctx) = unsafe {
        let mut dev = None;
        let mut ctx = None;
        let flags = D3D11_CREATE_DEVICE_BGRA_SUPPORT | D3D11_CREATE_DEVICE_VIDEO_SUPPORT;
        let r = match &found {
            Some((ad, _)) => D3D11CreateDevice(ad, D3D_DRIVER_TYPE_UNKNOWN, HMODULE::default(), flags, None, D3D11_SDK_VERSION, Some(&mut dev), None, Some(&mut ctx)),
            None => D3D11CreateDevice(None, D3D_DRIVER_TYPE_HARDWARE, HMODULE::default(), flags, None, D3D11_SDK_VERSION, Some(&mut dev), None, Some(&mut ctx)),
        };
        hr(r, "Видеокарта")?;
        (dev.ok_or("Видеокарта")?, ctx.ok_or("Видеокарта")?)
    };
    unsafe {
        if let Ok(mt) = dev.cast::<ID3D11Multithread>() { let _ = mt.SetMultithreadProtected(true); }
    }
    let mon_size = ((mon_rect.right - mon_rect.left).max(2) as u32, (mon_rect.bottom - mon_rect.top).max(2) as u32);
    // Размер ролика — по окну игры (без рамок Windows) или по всему монитору
    let src_size = match hwnd.and_then(|h| unsafe { crop_of(h, &mon_rect) }) {
        Some(c) => (c.2.max(2) & !1, c.3.max(2) & !1),
        None => mon_size,
    };
    // Основной способ — копия экрана (DXGI): без жёлтой рамки на любой Windows.
    // Запасной — захват окна Windows (рамку на Windows 10 убрать нельзя).
    let mut cap = match found.as_ref().and_then(|(_, o)| unsafe { o.DuplicateOutput(&dev) }.ok()) {
        Some(d) => Capture::Dup { out: found.as_ref().map(|f| f.1.clone()).unwrap(), dup: Some(d) },
        None => {
            let interop = hr(windows::core::factory::<GraphicsCaptureItem, IGraphicsCaptureItemInterop>(), "Захват Windows")?;
            let item: GraphicsCaptureItem = unsafe { match hwnd {
                Some(h) => hr(interop.CreateForWindow(h), "Окно игры")?,
                None => hr(interop.CreateForMonitor(mon), "Монитор")?,
            } };
            let isz = hr(item.Size(), "Размер окна")?;
            let d3d: IDirect3DDevice = unsafe {
                let dxgi: IDXGIDevice = hr(dev.cast(), "DXGI")?;
                hr(CreateDirect3D11DeviceFromDXGIDevice(&dxgi), "Устройство захвата")?.cast().map_err(|e| e.to_string())?
            };
            let pool = hr(Direct3D11CaptureFramePool::CreateFreeThreaded(&d3d, DirectXPixelFormat::B8G8R8A8UIntNormalized, 2, isz), "Пул кадров")?;
            let borderless = GraphicsCaptureAccess::RequestAccessAsync(GraphicsCaptureAccessKind::Borderless)
                .and_then(|op| op.get())
                .is_ok_and(|st| st == windows::Security::Authorization::AppCapabilityAccess::AppCapabilityAccessStatus::Allowed);
            let session: GraphicsCaptureSession = hr(pool.CreateCaptureSession(&item), "Сессия захвата")?;
            let _ = session.SetIsCursorCaptureEnabled(false);
            if borderless { let _ = session.SetIsBorderRequired(false); }
            hr(session.StartCapture(), "Старт захвата")?;
            Capture::Wgc { pool, session }
        }
    };
    let what = match (&cap, hwnd.is_some()) {
        (Capture::Dup { .. }, true) => "копия экрана, окно игры (без рамки)",
        (Capture::Dup { .. }, false) => "копия экрана, весь монитор (без рамки)",
        (Capture::Wgc { .. }, true) => "захват окна Windows (запасной, рамка возможна)",
        (Capture::Wgc { .. }, false) => "захват монитора Windows (запасной, рамка возможна)",
    };
    let out = core::out_size(&cfg.res, src_size);
    let fps = cfg.fps.clamp(30, 60);
    let kbps = if cfg.mbps > 0 { cfg.mbps * 1000 } else { core::bitrate_kbps(out.1, fps) };

    // ── Свой кадр-источник (копия последнего от Windows) и видеопроцессор ──
    let tex = |w: u32, h: u32, fmt: DXGI_FORMAT, bind: D3D11_BIND_FLAG| -> Result<ID3D11Texture2D, String> {
        let desc = D3D11_TEXTURE2D_DESC {
            Width: w, Height: h, MipLevels: 1, ArraySize: 1, Format: fmt,
            SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 }, Usage: D3D11_USAGE_DEFAULT,
            BindFlags: bind.0 as u32, CPUAccessFlags: 0, MiscFlags: 0,
        };
        let mut t = None;
        unsafe { hr(dev.CreateTexture2D(&desc, None, Some(&mut t)), "Текстура")?; }
        t.ok_or_else(|| "Текстура".to_string())
    };
    let src = tex(src_size.0, src_size.1, DXGI_FORMAT_B8G8R8A8_UNORM, D3D11_BIND_RENDER_TARGET)?;
    // Несколько кадров NV12 по кругу: кодер может держать кадр, пока мы готовим следующий
    let nv12: Vec<ID3D11Texture2D> = (0..6).map(|_| tex(out.0, out.1, DXGI_FORMAT_NV12, D3D11_BIND_RENDER_TARGET)).collect::<Result<_, _>>()?;

    let vdev: ID3D11VideoDevice = hr(dev.cast(), "Видеопроцессор")?;
    let vctx: ID3D11VideoContext = hr(ctx.cast(), "Видеопроцессор")?;
    let content = D3D11_VIDEO_PROCESSOR_CONTENT_DESC {
        InputFrameFormat: D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE,
        InputFrameRate: DXGI_RATIONAL { Numerator: fps, Denominator: 1 },
        InputWidth: src_size.0, InputHeight: src_size.1,
        OutputFrameRate: DXGI_RATIONAL { Numerator: fps, Denominator: 1 },
        OutputWidth: out.0, OutputHeight: out.1,
        Usage: D3D11_VIDEO_USAGE_PLAYBACK_NORMAL,
    };
    let (venum, vproc) = unsafe {
        let e = hr(vdev.CreateVideoProcessorEnumerator(&content), "Видеопроцессор")?;
        let p = hr(vdev.CreateVideoProcessor(&e, 0), "Видеопроцессор")?;
        (e, p)
    };
    let in_view = unsafe {
        let d = D3D11_VIDEO_PROCESSOR_INPUT_VIEW_DESC {
            FourCC: 0, ViewDimension: D3D11_VPIV_DIMENSION_TEXTURE2D,
            Anonymous: D3D11_VIDEO_PROCESSOR_INPUT_VIEW_DESC_0 { Texture2D: D3D11_TEX2D_VPIV { MipSlice: 0, ArraySlice: 0 } },
        };
        let mut v = None;
        hr(vdev.CreateVideoProcessorInputView(&src, &venum, &d, Some(&mut v)), "Видеопроцессор (вход)")?;
        v.ok_or("Видеопроцессор (вход)")?
    };
    let out_views: Vec<ID3D11VideoProcessorOutputView> = nv12.iter().map(|t| unsafe {
        let d = D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC {
            ViewDimension: D3D11_VPOV_DIMENSION_TEXTURE2D,
            Anonymous: D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC_0 { Texture2D: D3D11_TEX2D_VPOV { MipSlice: 0 } },
        };
        let mut v = None;
        hr(vdev.CreateVideoProcessorOutputView(t, &venum, &d, Some(&mut v)), "Видеопроцессор (выход)")?;
        v.ok_or_else(|| "Видеопроцессор (выход)".to_string())
    }).collect::<Result<_, _>>()?;
    unsafe {
        // Игра — полный диапазон RGB, ролик — BT.709 ограниченный (как ждут плееры)
        let cs_in = D3D11_VIDEO_PROCESSOR_COLOR_SPACE { _bitfield: 0 }; // RGB 0-255
        vctx.VideoProcessorSetStreamColorSpace(&vproc, 0, &cs_in);
        let cs_out = D3D11_VIDEO_PROCESSOR_COLOR_SPACE { _bitfield: 0b01_0100 }; // YCbCr_Matrix = BT.709, Nominal_Range = 16–235
        vctx.VideoProcessorSetOutputColorSpace(&vproc, &cs_out);
        vctx.VideoProcessorSetStreamFrameFormat(&vproc, 0, D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE);
    }

    // ── Кодер видеокарты ──
    let enc = Encoder::new(&dev, out, fps, kbps)?;
    let ring = Ring::create(&cfg.dir.join("replay.buf"), core::ring_bytes(kbps, cfg.minutes)).map_err(|e| e.to_string())?;
    *ring_slot.lock().unwrap() = Some(ring);
    meta.lock().unwrap().size = out;
    *info.lock().unwrap() = format!("захват: {what} {}x{} → {}x{} · {fps} к/с · {} кбит/с · кодер: {}", src_size.0, src_size.1, out.0, out.1, kbps, enc.name);
    let _ = ready.send(Ok(()));

    // ── Главный цикл: ровно fps кадров в секунду ──
    let period = Duration::from_nanos(1_000_000_000 / fps as u64);
    let mut n: u64 = 0;
    let mut have = false;
    let mut slot = 0usize;
    let mut enc = enc;
    while !stop.load(Ordering::SeqCst) {
        let due = t0 + period * n as u32;
        let now = Instant::now();
        if due > now { std::thread::sleep(due - now); }
        // Самый свежий кадр
        let got = cap.grab(&dev, &ctx, &src, src_size, hwnd, &mon_rect)?;
        if got { have = true; }
        if !have { n += 1; continue; }
        if !got { stats.repeats.fetch_add(1, Ordering::Relaxed); }
        if let Some(tx) = shot.lock().unwrap().take() { let _ = tx.send(read_texture(&dev, &ctx, &src)); }
        // Размер и цвет — на видеокарте
        let ov = &out_views[slot];
        let stream = D3D11_VIDEO_PROCESSOR_STREAM {
            Enable: true.into(), OutputIndex: 0, InputFrameOrField: 0, PastFrames: 0, FutureFrames: 0,
            ppPastSurfaces: std::ptr::null_mut(), pInputSurface: std::mem::ManuallyDrop::new(Some(in_view.clone())),
            ppFutureSurfaces: std::ptr::null_mut(), ppPastSurfacesRight: std::ptr::null_mut(),
            pInputSurfaceRight: std::mem::ManuallyDrop::new(None), ppFutureSurfacesRight: std::ptr::null_mut(),
        };
        let r = unsafe { vctx.VideoProcessorBlt(&vproc, ov, n as u32, &[stream]) };
        if let Err(e) = r { return Err(format!("Видеопроцессор: {e}")); }
        let ts = (n * 10_000_000) / fps as u64; // в сотнях наносекунд
        let dur = 10_000_000 / fps as u64;
        match enc.feed(&nv12[slot], ts, dur) {
            Ok(true) => {}
            Ok(false) => { stats.dropped.fetch_add(1, Ordering::Relaxed); }
            Err(e) => return Err(e),
        }
        slot = (slot + 1) % nv12.len();
        stats.frames.fetch_add(1, Ordering::Relaxed);
        // Забрать готовые сжатые кадры
        for (t100, data, key) in enc.drain()? {
            // Сразу в виде для mp4: при сохранении останется только переложить байты
            let a = rec_mp4::to_avcc(&data);
            if a.sps.is_some() || a.pps.is_some() {
                let mut m = meta.lock().unwrap();
                if let Some(x) = a.sps { m.sps = x; }
                if let Some(x) = a.pps { m.pps = x; }
            }
            let data = a.data;
            if let Some(r) = ring_slot.lock().unwrap().as_mut() {
                let _ = r.push(t100 / 10, &data, key);
            }
        }
        n += 1;
        // Сильно отстали (компьютер «уснул», долгая пауза) — не догоняем, а продолжаем с текущего момента
        let lag = Instant::now().saturating_duration_since(t0 + period * n as u32);
        if lag > Duration::from_secs(1) {
            n = (t0.elapsed().as_nanos() / period.as_nanos()) as u64;
        }
    }
    cap.close();
    Ok(())
}

/// Кодер H.264 видеокарты через Media Foundation (асинхронный аппаратный MFT)
struct Encoder {
    mft: IMFTransform,
    events: IMFMediaEventGenerator,
    _mgr: IMFDXGIDeviceManager,
    /// Сколько раз кодер попросил кадр и ещё не получил
    need: u32,
    /// Сколько готовых сжатых кадров ждут, чтобы их забрали
    have: u32,
    /// SPS/PPS — дописываем перед ключевыми кадрами, если кодер их туда не кладёт
    headers: Vec<u8>,
    pub name: String,
}

const CODECAPI_AVENCCOMMONRATECONTROLMODE: GUID = GUID::from_u128(0x1c0608e9_370c_4710_8a58_cb6181c42423);
const CODECAPI_AVENCCOMMONMEANBITRATE: GUID = GUID::from_u128(0xf7222374_2144_4815_b550_a37f8e12ee52);
const CODECAPI_AVENCMPVGOPSIZE: GUID = GUID::from_u128(0x95f31b26_95a4_41aa_9303_246a7fc6eef1);
const CODECAPI_AVLOWLATENCYMODE: GUID = GUID::from_u128(0x9c27891a_ed7a_40e1_88e8_b22727a024ee);

fn var_u32(v: u32) -> VARIANT { VARIANT::from(v) }

impl Encoder {
    fn new(dev: &ID3D11Device, size: (u32, u32), fps: u32, kbps: u32) -> Result<Encoder, String> {
        unsafe {
            let input = MFT_REGISTER_TYPE_INFO { guidMajorType: MFMediaType_Video, guidSubtype: MFVideoFormat_NV12 };
            let output = MFT_REGISTER_TYPE_INFO { guidMajorType: MFMediaType_Video, guidSubtype: MFVideoFormat_H264 };
            let mut list: *mut Option<IMFActivate> = std::ptr::null_mut();
            let mut count = 0u32;
            hr(MFTEnumEx(MFT_CATEGORY_VIDEO_ENCODER, MFT_ENUM_FLAG_HARDWARE | MFT_ENUM_FLAG_SORTANDFILTER,
                Some(&input), Some(&output), &mut list, &mut count), "Поиск кодера видеокарты")?;
            if count == 0 || list.is_null() {
                return Err("Кодер видеокарты не найден (нужна видеокарта NVIDIA, AMD или Intel с поддержкой H.264)".into());
            }
            let acts = std::slice::from_raw_parts(list, count as usize);
            let act = acts[0].clone().ok_or("Кодер видеокарты")?;
            let name = {
                let mut p = windows::core::PWSTR::null();
                let mut n = 0u32;
                if act.GetAllocatedString(&MFT_FRIENDLY_NAME_Attribute, &mut p, &mut n).is_ok() && !p.is_null() {
                    let s = p.to_string().unwrap_or_default();
                    windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as _));
                    s
                } else { "?".into() }
            };
            let mft: IMFTransform = hr(act.ActivateObject(), "Запуск кодера")?;
            for a in acts.iter().flatten() { let _ = a; }
            windows::Win32::System::Com::CoTaskMemFree(Some(list as _));

            let attrs = hr(mft.GetAttributes(), "Кодер")?;
            hr(attrs.SetUINT32(&MF_TRANSFORM_ASYNC_UNLOCK, 1), "Кодер (async)")?;
            let _ = attrs.SetUINT32(&MF_LOW_LATENCY, 1);

            let mut token = 0u32;
            let mut mgr = None;
            hr(MFCreateDXGIDeviceManager(&mut token, &mut mgr), "Связь кодера с видеокартой")?;
            let mgr = mgr.ok_or("Связь кодера с видеокартой")?;
            hr(mgr.ResetDevice(dev, token), "Связь кодера с видеокартой")?;
            hr(mft.ProcessMessage(MFT_MESSAGE_SET_D3D_MANAGER, mgr.as_raw() as usize), "Кодер не принимает кадры с видеокарты")?;

            let pack = |a: u32, b: u32| ((a as u64) << 32) | b as u64;
            let ot = hr(MFCreateMediaType(), "Тип")?;
            ot.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video).ok();
            ot.SetGUID(&MF_MT_SUBTYPE, &MFVideoFormat_H264).ok();
            ot.SetUINT32(&MF_MT_AVG_BITRATE, kbps * 1000).ok();
            ot.SetUINT64(&MF_MT_FRAME_SIZE, pack(size.0, size.1)).ok();
            ot.SetUINT64(&MF_MT_FRAME_RATE, pack(fps, 1)).ok();
            ot.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, pack(1, 1)).ok();
            ot.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32).ok();
            ot.SetUINT32(&MF_MT_MPEG2_PROFILE, eAVEncH264VProfile_High.0 as u32).ok();
            hr(mft.SetOutputType(0, &ot, 0), "Кодер: формат H.264")?;

            let it = hr(MFCreateMediaType(), "Тип")?;
            it.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video).ok();
            it.SetGUID(&MF_MT_SUBTYPE, &MFVideoFormat_NV12).ok();
            it.SetUINT64(&MF_MT_FRAME_SIZE, pack(size.0, size.1)).ok();
            it.SetUINT64(&MF_MT_FRAME_RATE, pack(fps, 1)).ok();
            it.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, pack(1, 1)).ok();
            it.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32).ok();
            hr(mft.SetInputType(0, &it, 0), "Кодер: формат кадра")?;

            // Постоянный битрейт, ключевой кадр раз в 2 секунды (с него можно начать ролик), без задержки
            if let Ok(api) = mft.cast::<ICodecAPI>() {
                let _ = api.SetValue(&CODECAPI_AVENCCOMMONRATECONTROLMODE, &var_u32(eAVEncCommonRateControlMode_CBR.0 as u32));
                let _ = api.SetValue(&CODECAPI_AVENCCOMMONMEANBITRATE, &var_u32(kbps * 1000));
                let _ = api.SetValue(&CODECAPI_AVENCMPVGOPSIZE, &var_u32(fps * 2));
                let _ = api.SetValue(&CODECAPI_AVLOWLATENCYMODE, &VARIANT::from(true));
            }
            let events: IMFMediaEventGenerator = hr(mft.cast(), "Кодер (события)")?;
            hr(mft.ProcessMessage(MFT_MESSAGE_NOTIFY_BEGIN_STREAMING, 0), "Кодер")?;
            hr(mft.ProcessMessage(MFT_MESSAGE_NOTIFY_START_OF_STREAM, 0), "Кодер")?;
            Ok(Encoder { mft, events, _mgr: mgr, need: 0, have: 0, headers: Vec::new(), name })
        }
    }

    fn pump(&mut self) -> Result<(), String> {
        loop {
            let ev = match unsafe { self.events.GetEvent(MF_EVENT_FLAG_NO_WAIT) } {
                Ok(e) => e,
                Err(_) => return Ok(()), // событий нет
            };
            let t = unsafe { ev.GetType() }.unwrap_or(0);
            if t == METransformNeedInput.0 as u32 { self.need += 1; }
            else if t == METransformHaveOutput.0 as u32 { self.have += 1; }
        }
    }

    /// Отдать кадр. false — кодер не просил кадр (не успевает), кадр пропущен
    fn feed(&mut self, tex: &ID3D11Texture2D, ts: u64, dur: u64) -> Result<bool, String> {
        self.pump()?;
        if self.need == 0 { return Ok(false); }
        unsafe {
            let buf = hr(MFCreateDXGISurfaceBuffer(&ID3D11Texture2D::IID, tex, 0, false), "Кадр для кодера")?;
            let s = hr(MFCreateSample(), "Кадр для кодера")?;
            hr(s.AddBuffer(&buf), "Кадр для кодера")?;
            let _ = s.SetSampleTime(ts as i64);
            let _ = s.SetSampleDuration(dur as i64);
            hr(self.mft.ProcessInput(0, &s, 0), "Кодер не принял кадр")?;
        }
        self.need -= 1;
        Ok(true)
    }

    /// Забрать сжатые кадры: (время в сотнях нс, данные Annex B, ключевой)
    fn drain(&mut self) -> Result<Vec<(u64, Vec<u8>, bool)>, String> {
        self.pump()?;
        let mut out = Vec::new();
        while self.have > 0 {
            self.have -= 1;
            let mut db = [MFT_OUTPUT_DATA_BUFFER::default()];
            let mut status = 0u32;
            let r = unsafe { self.mft.ProcessOutput(0, &mut db, &mut status) };
            let sample: Option<IMFSample> = unsafe { std::mem::ManuallyDrop::take(&mut db[0].pSample) };
            let _: Option<IMFCollection> = unsafe { std::mem::ManuallyDrop::take(&mut db[0].pEvents) };
            if let Err(e) = r {
                if e.code() == MF_E_TRANSFORM_STREAM_CHANGE {
                    // Кодер уточнил формат — переустановить выходной тип
                    unsafe {
                        if let Ok(t) = self.mft.GetOutputAvailableType(0, 0) { let _ = self.mft.SetOutputType(0, &t, 0); }
                    }
                    continue;
                }
                if e.code() == MF_E_TRANSFORM_NEED_MORE_INPUT { continue; }
                return Err(format!("Кодер: {e}"));
            }
            let Some(s) = sample else { continue };
            unsafe {
                let t = s.GetSampleTime().unwrap_or(0).max(0) as u64;
                let key = s.GetUINT32(&MFSampleExtension_CleanPoint).unwrap_or(0) != 0;
                let b = hr(s.ConvertToContiguousBuffer(), "Сжатый кадр")?;
                let mut p = std::ptr::null_mut();
                let mut len = 0u32;
                hr(b.Lock(&mut p, None, Some(&mut len)), "Сжатый кадр")?;
                let mut data = std::slice::from_raw_parts(p, len as usize).to_vec();
                let _ = b.Unlock();
                if self.headers.is_empty() {
                    if let Ok(ot) = self.mft.GetOutputCurrentType(0) {
                        if let Ok(sz) = ot.GetBlobSize(&MF_MT_MPEG_SEQUENCE_HEADER) {
                            let mut h = vec![0u8; sz as usize];
                            if ot.GetBlob(&MF_MT_MPEG_SEQUENCE_HEADER, &mut h, None).is_ok() { self.headers = h; }
                        }
                    }
                    if self.headers.is_empty() && core::has_headers(&data) {
                        // Возьмём SPS/PPS из самого кадра — всё до первого IDR
                        if let Some(i) = data.windows(4).position(|w| w[0] == 0 && w[1] == 0 && w[2] == 1 && (w[3] & 0x1f) == 5) {
                            self.headers = data[..i.saturating_sub(1)].to_vec();
                        }
                    }
                }
                let key = key || core::is_key(&data);
                if key && !core::has_headers(&data) && !self.headers.is_empty() {
                    let mut v = self.headers.clone();
                    v.extend_from_slice(&data);
                    data = v;
                }
                out.push((t, data, key));
            }
        }
        Ok(out)
    }
}

impl Drop for Encoder {
    fn drop(&mut self) {
        unsafe {
            let _ = self.mft.ProcessMessage(MFT_MESSAGE_NOTIFY_END_OF_STREAM, 0);
            let _ = self.mft.ProcessMessage(MFT_MESSAGE_COMMAND_FLUSH, 0);
            let _ = self.mft.ProcessMessage(MFT_MESSAGE_SET_D3D_MANAGER, 0);
        }
    }
}

// ── Звук ──

/// Захват микрофона и звука компьютера, ровно по часам t0 (как старая запись): каждые 10 мс берём
/// столько кадров, сколько прошло времени; устройство молчит — тишина. → AAC → круговые файлы дорожек.
fn run_audio(cfg: &Cfg, t0: Instant, stop: &AtomicBool, rings: &Mutex<Vec<Ring>>) -> Result<(), String> {
    use crate::rec_audio as ra;
    unsafe { let _ = CoInitializeEx(None, COINIT_MULTITHREADED); }
    let ntracks = if cfg.split { 2 } else { 1 };
    let mut encs: Vec<Aac> = (0..ntracks).map(|_| Aac::new()).collect::<Result<_, _>>()?;
    {
        let mut g = rings.lock().unwrap();
        for i in 0..ntracks {
            g.push(Ring::create(&cfg.dir.join(format!("replay-a{i}.buf")), core::ring_bytes(core::AAC_BYTES * 8 / 1000, cfg.minutes)).map_err(|e| e.to_string())?);
        }
    }
    let mic: ra::Buf = Arc::new(Mutex::new(std::collections::VecDeque::new()));
    let sys: ra::Buf = Arc::new(Mutex::new(std::collections::VecDeque::new()));
    let _ms = ra::device(&cfg.mic_dev, true).and_then(|d| ra::open(d, false, mic.clone()));
    let _ss = ra::device(&cfg.sys_dev, false).and_then(|d| ra::open(d, true, sys.clone()));
    // Звук начинается с момента запуска звука, а не t0 (до этого его просто нет)
    let mut sent = (t0.elapsed().as_secs_f64() * core::AUDIO_RATE as f64) as u64;
    const CHUNK: u64 = 1024; // кадров на кусок для кодера (как у AAC)
    while !stop.load(Ordering::SeqCst) {
        let due = (t0.elapsed().as_secs_f64() * core::AUDIO_RATE as f64) as u64;
        while due >= sent + CHUNK {
            let n = CHUNK as usize;
            let (m, s) = ra::take_both(&mic, &sys, n);
            let tr = core::tracks(&m, &s, ra::MIC_ON.load(Ordering::Relaxed), ra::SYS_ON.load(Ordering::Relaxed), cfg.split);
            let ts = sent * 10_000_000 / core::AUDIO_RATE as u64; // сотни нс от t0
            for (i, pcm) in tr.iter().enumerate() {
                for (t100, data) in encs[i].encode(pcm, ts, CHUNK * 10_000_000 / core::AUDIO_RATE as u64)? {
                    for (k, fr) in rec_mp4::adts_frames(&data).into_iter().enumerate() {
                        let t = t100 / 10 + k as u64 * 1024 * 1_000_000 / core::AUDIO_RATE as u64;
                        if let Some(r) = rings.lock().unwrap().get_mut(i) { let _ = r.push(t, fr, true); }
                    }
                }
            }
            sent += CHUNK;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    Ok(())
}

/// Кодер AAC Windows (синхронный, без видеокарты): 48 кГц стерео 16 бит → AAC с заголовками ADTS (160 кбит/с)
struct Aac {
    mft: IMFTransform,
    provides: bool,
    out_size: u32,
}

impl Aac {
    fn new() -> Result<Aac, String> {
        unsafe {
            let input = MFT_REGISTER_TYPE_INFO { guidMajorType: MFMediaType_Audio, guidSubtype: MFAudioFormat_PCM };
            let output = MFT_REGISTER_TYPE_INFO { guidMajorType: MFMediaType_Audio, guidSubtype: MFAudioFormat_AAC };
            let mut list: *mut Option<IMFActivate> = std::ptr::null_mut();
            let mut count = 0u32;
            hr(MFTEnumEx(MFT_CATEGORY_AUDIO_ENCODER, MFT_ENUM_FLAG_SYNCMFT | MFT_ENUM_FLAG_LOCALMFT | MFT_ENUM_FLAG_SORTANDFILTER,
                Some(&input), Some(&output), &mut list, &mut count), "Кодер звука")?;
            if count == 0 || list.is_null() { return Err("Кодер звука AAC не найден в Windows".into()); }
            let acts = std::slice::from_raw_parts(list, count as usize);
            let mft: IMFTransform = hr(acts[0].clone().ok_or("Кодер звука")?.ActivateObject(), "Кодер звука")?;
            windows::Win32::System::Com::CoTaskMemFree(Some(list as _));

            let ot = hr(MFCreateMediaType(), "Тип звука")?;
            ot.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio).ok();
            ot.SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_AAC).ok();
            ot.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16).ok();
            ot.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, core::AUDIO_RATE).ok();
            ot.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, 2).ok();
            ot.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, core::AAC_BYTES).ok();
            ot.SetUINT32(&MF_MT_AAC_PAYLOAD_TYPE, 1).ok(); // ADTS: каждый кусок самодостаточен
            let it = hr(MFCreateMediaType(), "Тип звука")?;
            it.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio).ok();
            it.SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_PCM).ok();
            it.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16).ok();
            it.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, core::AUDIO_RATE).ok();
            it.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, 2).ok();
            it.SetUINT32(&MF_MT_AUDIO_BLOCK_ALIGNMENT, 4).ok();
            it.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, core::AUDIO_RATE * 4).ok();
            hr(mft.SetOutputType(0, &ot, 0), "Кодер звука: формат AAC")?;
            hr(mft.SetInputType(0, &it, 0), "Кодер звука: формат PCM")?;
            let info = hr(mft.GetOutputStreamInfo(0), "Кодер звука")?;
            let provides = info.dwFlags & (MFT_OUTPUT_STREAM_PROVIDES_SAMPLES.0 as u32 | MFT_OUTPUT_STREAM_CAN_PROVIDE_SAMPLES.0 as u32) != 0;
            let _ = mft.ProcessMessage(MFT_MESSAGE_NOTIFY_BEGIN_STREAMING, 0);
            let _ = mft.ProcessMessage(MFT_MESSAGE_NOTIFY_START_OF_STREAM, 0);
            Ok(Aac { mft, provides, out_size: info.cbSize.max(8192) })
        }
    }

    /// Кусок PCM (стерео, 16 бит) → готовые куски AAC (время в сотнях нс, данные ADTS)
    fn encode(&mut self, pcm: &[i16], ts: u64, dur: u64) -> Result<Vec<(u64, Vec<u8>)>, String> {
        let mut out = Vec::new();
        unsafe {
            let bytes = pcm.len() * 2;
            let buf = hr(MFCreateMemoryBuffer(bytes as u32), "Звук")?;
            let mut p = std::ptr::null_mut();
            hr(buf.Lock(&mut p, None, None), "Звук")?;
            std::ptr::copy_nonoverlapping(pcm.as_ptr() as *const u8, p, bytes);
            let _ = buf.Unlock();
            let _ = buf.SetCurrentLength(bytes as u32);
            let s = hr(MFCreateSample(), "Звук")?;
            hr(s.AddBuffer(&buf), "Звук")?;
            let _ = s.SetSampleTime(ts as i64);
            let _ = s.SetSampleDuration(dur as i64);
            hr(self.mft.ProcessInput(0, &s, 0), "Кодер звука не принял кусок")?;
            loop {
                let mine = if self.provides { None } else {
                    let ob = hr(MFCreateMemoryBuffer(self.out_size), "Звук")?;
                    let os = hr(MFCreateSample(), "Звук")?;
                    hr(os.AddBuffer(&ob), "Звук")?;
                    Some(os)
                };
                let mut db = [MFT_OUTPUT_DATA_BUFFER { pSample: std::mem::ManuallyDrop::new(mine), ..Default::default() }];
                let mut status = 0u32;
                let r = self.mft.ProcessOutput(0, &mut db, &mut status);
                let sample: Option<IMFSample> = std::mem::ManuallyDrop::take(&mut db[0].pSample);
                let _: Option<IMFCollection> = std::mem::ManuallyDrop::take(&mut db[0].pEvents);
                match r {
                    Ok(()) => {}
                    Err(e) if e.code() == MF_E_TRANSFORM_NEED_MORE_INPUT => break,
                    Err(e) => return Err(format!("Кодер звука: {e}")),
                }
                let Some(s) = sample else { break };
                let t = s.GetSampleTime().unwrap_or(0).max(0) as u64;
                let b = hr(s.ConvertToContiguousBuffer(), "Звук")?;
                let mut p = std::ptr::null_mut();
                let mut len = 0u32;
                hr(b.Lock(&mut p, None, Some(&mut len)), "Звук")?;
                let data = std::slice::from_raw_parts(p, len as usize).to_vec();
                let _ = b.Unlock();
                if !data.is_empty() { out.push((t, data)); }
            }
        }
        Ok(out)
    }
}
