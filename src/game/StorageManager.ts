import { GameSettings, GraphicsQuality, PersistentStats } from '../types/game';
import { crazyGamesAdapter } from './CrazyGamesAdapter';

const SETTINGS_KEY = 'neon_rush_settings_v1';
const STATS_KEY = 'neon_rush_stats_v1';

function detectDefaultQuality(): GraphicsQuality {
  if (typeof window === 'undefined') return 'medium';
  const isTouch = window.matchMedia?.('(pointer: coarse)').matches || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
  return isTouch ? 'medium' : 'high';
}

const DEFAULT_SETTINGS: GameSettings = {
  musicEnabled: true,
  sfxEnabled: true,
  graphicsQuality: detectDefaultQuality(),
  sensitivity: 1.0,
};

const DEFAULT_STATS: PersistentStats = {
  bestScore: 0,
  bestDistance: 0,
  totalOrbs: 0,
  bestStreak: 0,
};

export class StorageManager {
  private static readRaw(key: string): string | null {
    const sdkVal = crazyGamesAdapter.getData(key);
    if (sdkVal !== null) return sdkVal;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private static writeRaw(key: string, value: string): void {
    crazyGamesAdapter.setData(key, value);
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore quota / privacy mode errors
    }
  }

  public static loadSettings(): GameSettings {
    try {
      const raw = StorageManager.readRaw(SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      const validQuality: GraphicsQuality =
        parsed.graphicsQuality === 'low' ||
        parsed.graphicsQuality === 'medium' ||
        parsed.graphicsQuality === 'high'
          ? parsed.graphicsQuality
          : DEFAULT_SETTINGS.graphicsQuality;

      return {
        musicEnabled: typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : DEFAULT_SETTINGS.musicEnabled,
        sfxEnabled: typeof parsed.sfxEnabled === 'boolean' ? parsed.sfxEnabled : DEFAULT_SETTINGS.sfxEnabled,
        graphicsQuality: validQuality,
        sensitivity:
          typeof parsed.sensitivity === 'number' && !Number.isNaN(parsed.sensitivity)
            ? Math.min(1.5, Math.max(0.5, parsed.sensitivity))
            : DEFAULT_SETTINGS.sensitivity,
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  public static saveSettings(settings: GameSettings): void {
    StorageManager.writeRaw(SETTINGS_KEY, JSON.stringify(settings));
  }

  public static loadStats(): PersistentStats {
    try {
      const raw = StorageManager.readRaw(STATS_KEY);
      if (!raw) return { ...DEFAULT_STATS };
      const parsed = JSON.parse(raw) as Partial<PersistentStats>;
      return {
        bestScore: typeof parsed.bestScore === 'number' ? Math.max(0, Math.floor(parsed.bestScore)) : 0,
        bestDistance: typeof parsed.bestDistance === 'number' ? Math.max(0, Math.floor(parsed.bestDistance)) : 0,
        totalOrbs: typeof parsed.totalOrbs === 'number' ? Math.max(0, Math.floor(parsed.totalOrbs)) : 0,
        bestStreak: typeof parsed.bestStreak === 'number' ? Math.max(0, Math.floor(parsed.bestStreak)) : 0,
      };
    } catch {
      return { ...DEFAULT_STATS };
    }
  }

  public static saveStats(stats: PersistentStats): void {
    StorageManager.writeRaw(STATS_KEY, JSON.stringify(stats));
  }
}
