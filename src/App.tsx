import { useCallback, useEffect, useRef, useState } from 'react';
import { GameUI } from './components/GameUI';
import { AudioManager } from './game/AudioManager';
import { crazyGamesAdapter } from './game/CrazyGamesAdapter';
import { GameScene } from './game/GameScene';
import { InputManager } from './game/InputManager';
import { StorageManager } from './game/StorageManager';
import {
  GameOverSummary,
  GameSettings,
  GameStatus,
  HudState,
  InputAction,
  PersistentStats,
} from './types/game';

const INITIAL_HUD: HudState = {
  score: 0,
  bonusScore: 0,
  distance: 0,
  nextMilestone: 250,
  milestonesReached: 0,
  tier: 0,
  sectorName: 'Neon Outskirts',
  orbs: 0,
  streak: 0,
  streakTimerRatio: 0,
  bestStreak: 0,
  speed: 80,
  speedMultiplier: 1,
  powerUps: {
    shield: false,
    magnetRemaining: 0,
    magnetMax: 8,
    multiplierRemaining: 0,
    multiplierMax: 10,
  },
  bestScore: 0,
  isNewBest: false,
  notification: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<GameScene | null>(null);
  const audioRef = useRef<AudioManager | null>(null);
  const inputRef = useRef<InputManager | null>(null);

  const [status, setStatus] = useState<GameStatus>('loading');
  const [hud, setHud] = useState<HudState>(INITIAL_HUD);
  const [settings, setSettings] = useState<GameSettings>(() => StorageManager.loadSettings());
  const [stats, setStats] = useState<PersistentStats>(() => StorageManager.loadStats());
  const [gameOverSummary, setGameOverSummary] = useState<GameOverSummary | null>(null);
  const [sdkForceMuted, setSdkForceMuted] = useState<boolean>(false);
  const [webGLError, setWebGLError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const statusRef = useRef<GameStatus>('loading');
  const modalOpenRef = useRef<boolean>(false);
  const closeModalSignalRef = useRef<(() => void) | null>(null);

  statusRef.current = status;
  modalOpenRef.current = isModalOpen;

  useEffect(() => {
    let mounted = true;
    const audio = new AudioManager();
    audioRef.current = audio;

    const initialSettings = StorageManager.loadSettings();
    setSettings(initialSettings);
    audio.setSettings(initialSettings.musicEnabled, initialSettings.sfxEnabled);

    const input = new InputManager(
      (action: InputAction) => {
        sceneRef.current?.handleInput(action);
      },
      {
        isGameplayActive: () => statusRef.current === 'playing',
        isModalOpen: () => modalOpenRef.current,
        onCloseModal: () => closeModalSignalRef.current?.(),
      }
    );
    input.setSensitivity(initialSettings.sensitivity);
    inputRef.current = input;

    const unsubscribeMute = crazyGamesAdapter.onMuteChange((muted) => {
      if (!mounted) return;
      setSdkForceMuted(muted);
      audio.setSdkForceMuted(muted);
    });

    const bootstrap = async () => {
      crazyGamesAdapter.loadingStart();
      await crazyGamesAdapter.init();
      if (!mounted) return;

      const forceMuted = crazyGamesAdapter.isAudioForceMuted();
      setSdkForceMuted(forceMuted);
      audio.setSdkForceMuted(forceMuted);

      // Reload settings & stats after SDK init in case CrazyGames cloud data overrides local
      const loadedSettings = StorageManager.loadSettings();
      const loadedStats = StorageManager.loadStats();
      setSettings(loadedSettings);
      setStats(loadedStats);
      audio.setSettings(loadedSettings.musicEnabled, loadedSettings.sfxEnabled);
      input.setSensitivity(loadedSettings.sensitivity);

      if (mountRef.current) {
        const gameScene = new GameScene(
          mountRef.current,
          {
            onHudUpdate: (nextHud) => {
              if (mounted) setHud(nextHud);
            },
            onStatusChange: (nextStatus) => {
              if (mounted) setStatus(nextStatus);
            },
            onGameOver: (summary) => {
              if (mounted) {
                setGameOverSummary(summary);
                setStats(StorageManager.loadStats());
              }
            },
            onWebGLError: (msg) => {
              if (mounted) setWebGLError(msg);
            },
          },
          audio,
          loadedSettings.graphicsQuality
        );
        sceneRef.current = gameScene;
        input.attach(mountRef.current);
      }

      crazyGamesAdapter.loadingStop();
      if (mounted) {
        setStatus('home');
      }
    };

    bootstrap();

    return () => {
      mounted = false;
      unsubscribeMute();
      input.detach();
      sceneRef.current?.dispose();
      sceneRef.current = null;
      audio.dispose();
      audioRef.current = null;
      crazyGamesAdapter.gameplayStop();
      crazyGamesAdapter.dispose();
    };
  }, []);

  const handlePlay = useCallback(() => {
    setGameOverSummary(null);
    sceneRef.current?.startNewRun();
  }, []);

  const handleResume = useCallback(() => {
    sceneRef.current?.resumeGame();
  }, []);

  const handlePause = useCallback(() => {
    sceneRef.current?.pauseGame();
  }, []);

  const handleRestart = useCallback(() => {
    setGameOverSummary(null);
    sceneRef.current?.startNewRun();
  }, []);

  const handleHome = useCallback(() => {
    setGameOverSummary(null);
    setStats(StorageManager.loadStats());
    sceneRef.current?.returnHome();
  }, []);

  const handleUpdateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    StorageManager.saveSettings(next);
    audioRef.current?.setSettings(next.musicEnabled, next.sfxEnabled);
    inputRef.current?.setSensitivity(next.sensitivity);
    sceneRef.current?.setQuality(next.graphicsQuality);
  }, []);

  const handleTouchAction = useCallback((action: InputAction) => {
    inputRef.current?.trigger(action);
  }, []);

  const handleButtonSound = useCallback(() => {
    audioRef.current?.playButton();
  }, []);

  const handleRegisterCloseModal = useCallback((fn: () => void) => {
    closeModalSignalRef.current = fn;
  }, []);

  return (
    <main className="fixed inset-0 h-dvh w-screen overflow-hidden bg-[#060714]">
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={mountRef}
        className="absolute inset-0 h-full w-full"
        aria-label="NEON RUSH 3D Game Viewport"
      />

      {/* Semantic HUD & Menu Overlays */}
      <GameUI
        status={status}
        hud={hud}
        stats={stats}
        settings={settings}
        gameOverSummary={gameOverSummary}
        sdkForceMuted={sdkForceMuted}
        webGLError={webGLError}
        onPlay={handlePlay}
        onResume={handleResume}
        onPause={handlePause}
        onRestart={handleRestart}
        onHome={handleHome}
        onUpdateSettings={handleUpdateSettings}
        onTouchAction={handleTouchAction}
        onButtonSound={handleButtonSound}
        onModalOpenChange={setIsModalOpen}
        onRegisterCloseModal={handleRegisterCloseModal}
      />
    </main>
  );
}
