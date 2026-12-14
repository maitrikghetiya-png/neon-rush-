import { CrazyGamesSettings } from '../types/game';

interface CrazyGamesAdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (error: unknown, errorData?: unknown) => void;
}

interface CrazyGamesSDKv3 {
  init: () => Promise<void>;
  game: {
    gameplayStart: () => void;
    gameplayStop: () => void;
    loadingStart: () => void;
    loadingStop: () => void;
    happytime: () => void;
    settings: CrazyGamesSettings;
    addSettingsChangeListener: (cb: (settings: CrazyGamesSettings) => void) => void;
    removeSettingsChangeListener: (cb: (settings: CrazyGamesSettings) => void) => void;
  };
  data: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
    clear: () => void;
  };
  ad: {
    requestAd: (type: 'midgame' | 'rewarded', callbacks: CrazyGamesAdCallbacks) => void;
  };
}

declare global {
  interface Window {
    CrazyGames?: {
      SDK?: CrazyGamesSDKv3;
    };
  }
}

/**
 * Isolated CrazyGames HTML5 SDK v3 adapter.
 * Safe no-op in local / standalone browser environments when SDK is absent.
 */
export class CrazyGamesAdapter {
  private initialized = false;
  private available = false;
  private forceMuted = false;
  private isGameplayActive = false;
  private settingsListeners = new Set<(muted: boolean) => void>();
  private sdkSettingsHandler: ((settings: CrazyGamesSettings) => void) | null = null;

  public async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    // Support CrazyGames local testing query param ?muteAudio=true
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('muteAudio') === 'true') {
        this.forceMuted = true;
      }
    } catch {
      // Ignore URL parsing errors
    }

    const sdk = window.CrazyGames?.SDK;
    if (!sdk) {
      this.available = false;
      return;
    }

    try {
      await sdk.init();
      this.available = true;

      if (sdk.game?.settings) {
        this.forceMuted = this.forceMuted || Boolean(sdk.game.settings.muteAudio);
      }

      this.sdkSettingsHandler = (newSettings: CrazyGamesSettings) => {
        const nextMuted = Boolean(newSettings?.muteAudio);
        if (nextMuted !== this.forceMuted) {
          this.forceMuted = nextMuted;
          this.settingsListeners.forEach((cb) => cb(this.forceMuted));
        }
      };

      sdk.game?.addSettingsChangeListener?.(this.sdkSettingsHandler);
    } catch {
      this.available = false;
    }
  }

  public isSdkAvailable(): boolean {
    return this.available;
  }

  public isAudioForceMuted(): boolean {
    return this.forceMuted;
  }

  public onMuteChange(listener: (muted: boolean) => void): () => void {
    this.settingsListeners.add(listener);
    return () => {
      this.settingsListeners.delete(listener);
    };
  }

  public loadingStart(): void {
    if (!this.available) return;
    try {
      window.CrazyGames?.SDK?.game?.loadingStart?.();
    } catch {
      // Safe fallback
    }
  }

  public loadingStop(): void {
    if (!this.available) return;
    try {
      window.CrazyGames?.SDK?.game?.loadingStop?.();
    } catch {
      // Safe fallback
    }
  }

  public gameplayStart(): void {
    if (this.isGameplayActive) return;
    this.isGameplayActive = true;
    if (!this.available) return;
    try {
      window.CrazyGames?.SDK?.game?.gameplayStart?.();
    } catch {
      // Safe fallback
    }
  }

  public gameplayStop(): void {
    if (!this.isGameplayActive) return;
    this.isGameplayActive = false;
    if (!this.available) return;
    try {
      window.CrazyGames?.SDK?.game?.gameplayStop?.();
    } catch {
      // Safe fallback
    }
  }

  public happytime(): void {
    if (!this.available) return;
    try {
      window.CrazyGames?.SDK?.game?.happytime?.();
    } catch {
      // Safe fallback
    }
  }

  public getData(key: string): string | null {
    if (this.available) {
      try {
        return window.CrazyGames?.SDK?.data?.getItem(key) ?? null;
      } catch {
        // Fallback to localStorage below
      }
    }
    return null;
  }

  public setData(key: string, value: string): void {
    if (this.available) {
      try {
        window.CrazyGames?.SDK?.data?.setItem(key, value);
      } catch {
        // Ignore SDK storage errors
      }
    }
  }

  /**
   * Requests an official CrazyGames ad only when the SDK is present.
   * Never blocks gameplay or shows fake ads locally.
   */
  public requestAd(
    type: 'midgame' | 'rewarded',
    callbacks: CrazyGamesAdCallbacks
  ): void {
    if (!this.available || !window.CrazyGames?.SDK?.ad?.requestAd) {
      callbacks.adFinished?.();
      return;
    }

    try {
      window.CrazyGames.SDK.ad.requestAd(type, callbacks);
    } catch (err) {
      callbacks.adError?.(err);
    }
  }

  public dispose(): void {
    if (this.available && this.sdkSettingsHandler) {
      try {
        window.CrazyGames?.SDK?.game?.removeSettingsChangeListener?.(this.sdkSettingsHandler);
      } catch {
        // Ignore
      }
    }
    this.settingsListeners.clear();
  }
}

export const crazyGamesAdapter = new CrazyGamesAdapter();
