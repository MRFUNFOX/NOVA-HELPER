/**
 * Звуки программы и их громкость (04.12.2026: «в настройках регулировку громкости для всех источников звука»).
 * Сами звуки играет программа через Windows (sound.rs) — так они слышны из любого окна,
 * даже из того, по которому игрок ни разу не кликал. Громкость — общая для всех окон (localStorage).
 */
import { backend } from './backend';

export type SoundKind = 'buyers' | 'remind';
export const SOUNDS: { id: SoundKind; label: string; sub: string }[] = [
  { id: 'remind', label: 'Напоминания', sub: 'Когда срабатывает напоминание' },
  { id: 'buyers', label: 'Цели скупщиков', sub: 'Когда цена дошла до вашей цели' },
];
const KEY = 'nova.volume';
const DEFAULT: Record<SoundKind, number> = { buyers: 75, remind: 75 };

function read(): Record<SoundKind, number> {
  try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULT }; }
}

class Sound {
  volume = $state(read());
  private synced = false;

  private sync() {
    if (this.synced) return;
    this.synced = true;
    addEventListener('storage', (e) => { if (e.key === KEY) this.volume = read(); });
  }
  set(kind: SoundKind, v: number) {
    this.volume = { ...this.volume, [kind]: Math.round(Math.min(100, Math.max(0, v))) };
    try { localStorage.setItem(KEY, JSON.stringify(this.volume)); } catch { /* нет места */ }
  }
  play(kind: SoundKind) {
    this.sync();
    const v = this.volume[kind];
    if (v > 0) void backend.playSound(kind, v).catch(() => {});
  }
}

export const sound = new Sound();
