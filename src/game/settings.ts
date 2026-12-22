// 設定（感度・音量・画質）。localStorageに保存し、セーブデータとは独立に扱う
export interface Settings {
  /** カメラ感度倍率 0.4 - 2.2 */
  sensitivity: number;
  /** 音量 0 - 1 */
  volume: number;
  muted: boolean;
  /** high=高画質 / mid=標準 / low=軽量（ポストFX切替+解像度） */
  quality: 'high' | 'mid' | 'low';
}

export const DEFAULT_SETTINGS: Settings = { sensitivity: 1, volume: 0.85, muted: false, quality: 'high' };
const KEY = 'wild-horizon-settings';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const d = JSON.parse(raw) as Partial<Settings>;
    return {
      sensitivity: typeof d.sensitivity === 'number' ? Math.min(2.2, Math.max(0.4, d.sensitivity)) : 1,
      volume: typeof d.volume === 'number' ? Math.min(1, Math.max(0, d.volume)) : 0.85,
      muted: !!d.muted,
      quality: d.quality === 'low' || d.quality === 'mid' ? d.quality : 'high',
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}
