import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  HelpCircle,
  Home,
  Magnet,
  Music,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Shield,
  Sliders,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  GameOverSummary,
  GameSettings,
  GameStatus,
  GraphicsQuality,
  HudState,
  InputAction,
  PersistentStats,
} from '../types/game';
import { ArcadeEmblem } from './ArcadeEmblem';

interface GameUIProps {
  status: GameStatus;
  hud: HudState;
  stats: PersistentStats;
  settings: GameSettings;
  gameOverSummary: GameOverSummary | null;
  sdkForceMuted: boolean;
  webGLError: string | null;
  onPlay: () => void;
  onResume: () => void;
  onPause: () => void;
  onRestart: () => void;
  onHome: () => void;
  onUpdateSettings: (next: GameSettings) => void;
  onTouchAction: (action: InputAction) => void;
  onButtonSound: () => void;
  onModalOpenChange?: (open: boolean) => void;
  onRegisterCloseModal?: (closeFn: () => void) => void;
}

type ModalView = 'none' | 'howto' | 'settings';

const ArcadePanel: React.FC<{
  children: React.ReactNode;
  maxWidthClass?: string;
  accent?: 'cyan' | 'pink';
}> = ({ children, maxWidthClass = 'max-w-md', accent = 'cyan' }) => {
  const borderGradient =
    accent === 'pink'
      ? 'from-pink-400/60 via-white/15 to-cyan-400/50'
      : 'from-cyan-400/60 via-white/15 to-pink-500/45';

  return (
    <div className={`arcade-glow-panel animate-arcade-panel w-full ${maxWidthClass}`}>
      <div className={`arcade-chamfer-lg bg-gradient-to-br ${borderGradient} p-px`}>
        <div className="arcade-chamfer-lg relative overflow-hidden bg-[#070b1c]/95 p-6 sm:p-7">
          <div className="arcade-scanlines pointer-events-none absolute inset-0" aria-hidden="true" />
          <div
            className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/70 to-transparent"
            aria-hidden="true"
          />
          <div className="relative z-10">{children}</div>
        </div>
      </div>
    </div>
  );
};

interface ArcadeButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost';
  glow?: boolean;
  children: React.ReactNode;
}

const ArcadeButton: React.FC<ArcadeButtonProps> = ({
  variant = 'primary',
  glow = true,
  className = '',
  children,
  ...rest
}) => {
  if (variant === 'primary') {
    return (
      <div className={`${glow ? 'arcade-glow-cyan' : ''} transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0.5`}>
        <button
          {...rest}
          className={`arcade-chamfer-md relative flex min-h-[48px] w-full items-center justify-center gap-2.5 overflow-hidden bg-gradient-to-r from-cyan-300 via-cyan-400 to-sky-400 px-6 py-3.5 font-display font-bold tracking-[0.12em] text-[#050713] uppercase whitespace-nowrap transition-colors hover:from-cyan-200 hover:to-sky-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-50 ${className}`}
        >
          <span
            className="animate-arcade-sheen pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-transparent via-white/75 to-transparent"
            aria-hidden="true"
          />
          <span className="relative z-10 flex items-center justify-center gap-2.5">{children}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0.5">
      <div className="arcade-chamfer-md bg-gradient-to-r from-white/22 via-cyan-400/28 to-pink-400/22 p-px transition-colors hover:from-cyan-400/70 hover:via-cyan-300/50 hover:to-pink-400/70">
        <button
          {...rest}
          className={`arcade-chamfer-md flex min-h-[44px] w-full items-center justify-center gap-2 bg-[#0a1026]/95 px-5 py-2.5 text-sm font-semibold text-slate-100 whitespace-nowrap transition-colors hover:bg-[#0f1838] hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-50 ${className}`}
        >
          {children}
        </button>
      </div>
    </div>
  );
};

export const GameUI: React.FC<GameUIProps> = ({
  status,
  hud,
  stats,
  settings,
  gameOverSummary,
  sdkForceMuted,
  webGLError,
  onPlay,
  onResume,
  onPause,
  onRestart,
  onHome,
  onUpdateSettings,
  onTouchAction,
  onButtonSound,
  onModalOpenChange,
  onRegisterCloseModal,
}) => {
  const [modal, setModal] = useState<ModalView>('none');
  const [isTouchViewport, setIsTouchViewport] = useState(false);
  const [showTouchPadOverride, setShowTouchPadOverride] = useState(false);

  useEffect(() => {
    const checkTouch = () => {
      const coarse = window.matchMedia?.('(pointer: coarse)').matches;
      setIsTouchViewport(Boolean(coarse || window.innerWidth < 768));
    };
    checkTouch();
    window.addEventListener('resize', checkTouch);
    return () => window.removeEventListener('resize', checkTouch);
  }, []);

  useEffect(() => {
    onModalOpenChange?.(modal !== 'none');
  }, [modal, onModalOpenChange]);

  useEffect(() => {
    onRegisterCloseModal?.(() => {
      onButtonSound();
      setModal('none');
    });
  }, [onButtonSound, onRegisterCloseModal]);

  useEffect(() => {
    if (status === 'playing' && modal !== 'none') {
      setModal('none');
    }
  }, [status, modal]);

  const openModal = (next: ModalView) => {
    onButtonSound();
    setModal(next);
  };

  const closeModal = () => {
    onButtonSound();
    setModal('none');
  };

  const showTouchControls = status === 'playing' && (isTouchViewport || showTouchPadOverride);
  const milestoneProgress = Math.min(
    100,
    Math.max(4, Math.round((hud.distance / Math.max(1, hud.nextMilestone)) * 100))
  );

  if (webGLError) {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#050713] p-6">
        <div
          className="arcade-horizon-grid pointer-events-none absolute inset-x-0 bottom-0 h-1/2 opacity-30"
          aria-hidden="true"
        />
        <ArcadePanel accent="pink">
          <div className="text-center">
            <p className="font-display text-xs font-bold tracking-[0.24em] text-rose-400">
              RENDERER NOTICE
            </p>
            <h1 className="font-display mt-2 text-2xl font-bold text-white">
              Graphics Unavailable
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">{webGLError}</p>
            <p className="mt-3 text-xs text-slate-400">
              Enable hardware acceleration or use a WebGL-capable browser to launch NEON RUSH.
            </p>
          </div>
        </ArcadePanel>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* LOADING SCREEN */}
      {status === 'loading' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex flex-col items-center justify-center overflow-hidden bg-[#050713] px-6">
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(34,211,238,0.16),transparent_58%)]"
            aria-hidden="true"
          />
          <div
            className="arcade-horizon-grid pointer-events-none absolute inset-x-0 bottom-0 h-1/2 opacity-45"
            aria-hidden="true"
          />
          <div className="arcade-scanlines pointer-events-none absolute inset-0" aria-hidden="true" />

          <div className="relative z-10 flex flex-col items-center">
            <ArcadeEmblem />

            <div className="mt-10 w-64 sm:w-72">
              <div className="arcade-chamfer-sm h-2 w-full overflow-hidden border border-cyan-400/25 bg-[#0a1026]">
                <div className="animate-arcade-loading h-full w-28 bg-gradient-to-r from-transparent via-cyan-400 to-pink-500" />
              </div>
              <p className="mt-3 text-center font-display text-xs font-semibold tracking-[0.24em] text-slate-400 uppercase">
                Loading 3D Cyber-City
              </p>
            </div>
          </div>
        </div>
      )}

      {/* IN-GAME HUD */}
      {(status === 'playing' || status === 'paused') && (
        <div className="pointer-events-none flex w-full flex-col items-center">
          <header className="pointer-events-none flex w-full items-start justify-between gap-2.5 px-3 pt-2.5 sm:px-6 sm:pt-4">
            {/* Left Primary Telemetry Bar */}
            <div className="arcade-glow-panel max-w-[calc(100vw-80px)] sm:max-w-none">
              <div className="arcade-chamfer-md bg-gradient-to-r from-cyan-400/45 via-white/15 to-pink-500/35 p-px">
                <div className="arcade-chamfer-md flex items-center gap-3.5 bg-[#060a1b]/90 px-3.5 py-2 sm:gap-5 sm:px-5 sm:py-2.5">
                  {/* Score */}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.16em] text-slate-400 sm:text-[11px]">
                      <span>SCORE</span>
                      {hud.isNewBest && (
                        <span className="font-display font-bold text-amber-300">· BEST</span>
                      )}
                    </div>
                    <div className="font-mono-nums flex items-baseline gap-1.5 text-lg font-bold leading-tight text-white sm:text-2xl">
                      <span>{hud.score.toLocaleString()}</span>
                      {hud.powerUps.multiplierRemaining > 0 && (
                        <span className="font-display text-xs font-bold text-fuchsia-300">2X</span>
                      )}
                    </div>
                  </div>

                  <div className="h-7 w-px shrink-0 bg-white/12" aria-hidden="true" />

                  {/* Distance + Milestone Progress */}
                  <div className="min-w-0">
                    <div className="flex items-baseline justify-between gap-2 text-[10px] font-semibold tracking-[0.14em] text-slate-400 sm:text-[11px]">
                      <span>DIST</span>
                      <span className="font-mono-nums hidden text-cyan-400/80 sm:inline">
                        /{hud.nextMilestone.toLocaleString()}M
                      </span>
                    </div>
                    <div className="font-mono-nums text-sm font-bold leading-tight text-cyan-300 sm:text-lg">
                      {hud.distance.toLocaleString()}m
                    </div>
                    <div className="mt-1 h-[2px] w-14 overflow-hidden bg-white/10 sm:w-20">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-400 to-sky-300 transition-[width] duration-150"
                        style={{ width: `${milestoneProgress}%` }}
                      />
                    </div>
                  </div>

                  <div className="h-7 w-px shrink-0 bg-white/12" aria-hidden="true" />

                  {/* Orbs + Streak Timer */}
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold tracking-[0.16em] text-slate-400 sm:text-[11px]">
                      ORBS
                    </div>
                    <div className="font-mono-nums flex items-baseline gap-1 text-sm font-bold leading-tight text-amber-300 sm:text-lg">
                      <span>{hud.orbs}</span>
                      {hud.streak >= 2 && (
                        <span className="text-xs font-bold text-amber-400">· {hud.streak}x</span>
                      )}
                    </div>
                    {hud.streak >= 2 && (
                      <div className="mt-1 h-[2px] w-12 overflow-hidden bg-white/10 sm:w-14">
                        <div
                          className="h-full bg-amber-400 transition-[width] duration-75"
                          style={{ width: `${Math.round(hud.streakTimerRatio * 100)}%` }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Right Cluster: Sector / Speed, Power-Up Gauges & Pause */}
            <div className="flex shrink-0 items-start gap-2 sm:gap-2.5">
              {/* Speed & Sector Chip (Tablet/Desktop) */}
              <div className="hidden md:block">
                <div className="arcade-chamfer-md bg-gradient-to-r from-white/15 to-pink-500/40 p-px">
                  <div className="arcade-chamfer-md bg-[#060a1b]/90 px-4 py-2 text-right">
                    <div className="font-display text-[10px] font-bold tracking-[0.16em] text-slate-400 uppercase">
                      {hud.sectorName}
                    </div>
                    <div className="font-mono-nums text-base font-bold leading-tight text-pink-400">
                      {hud.speed} <span className="text-xs font-medium text-pink-300/80">km/h</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Active Power-Up Timers */}
              {(hud.powerUps.shield ||
                hud.powerUps.magnetRemaining > 0 ||
                hud.powerUps.multiplierRemaining > 0) && (
                <div className="arcade-chamfer-md bg-gradient-to-r from-cyan-400/40 to-fuchsia-400/40 p-px">
                  <div className="arcade-chamfer-md flex items-center gap-3 bg-[#060a1b]/92 px-3 py-2">
                    {hud.powerUps.shield && (
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-300" title="Shield Active">
                        <Shield className="h-4 w-4 shrink-0" />
                        <span className="font-display hidden text-[11px] tracking-wider uppercase sm:inline">
                          Shield
                        </span>
                      </div>
                    )}
                    {hud.powerUps.magnetRemaining > 0 && (
                      <div className="min-w-[42px]" title="Magnet Active">
                        <div className="font-mono-nums flex items-center gap-1 text-xs font-bold text-pink-300">
                          <Magnet className="h-3.5 w-3.5 shrink-0" />
                          <span>{Math.ceil(hud.powerUps.magnetRemaining)}s</span>
                        </div>
                        <div className="mt-1 h-[2px] w-full overflow-hidden bg-white/12">
                          <div
                            className="h-full bg-pink-400"
                            style={{
                              width: `${Math.round(
                                (hud.powerUps.magnetRemaining / Math.max(1, hud.powerUps.magnetMax)) *
                                  100
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}
                    {hud.powerUps.multiplierRemaining > 0 && (
                      <div className="min-w-[42px]" title="2x Score Multiplier">
                        <div className="font-mono-nums flex items-center gap-1 text-xs font-bold text-fuchsia-300">
                          <Zap className="h-3.5 w-3.5 shrink-0" />
                          <span>{Math.ceil(hud.powerUps.multiplierRemaining)}s</span>
                        </div>
                        <div className="mt-1 h-[2px] w-full overflow-hidden bg-white/12">
                          <div
                            className="h-full bg-fuchsia-400"
                            style={{
                              width: `${Math.round(
                                (hud.powerUps.multiplierRemaining /
                                  Math.max(1, hud.powerUps.multiplierMax)) *
                                  100
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Pause Trigger */}
              <div className="arcade-chamfer-sm bg-gradient-to-br from-cyan-400/45 to-white/15 p-px">
                <button
                  type="button"
                  onClick={() => {
                    onButtonSound();
                    onPause();
                  }}
                  aria-label="Pause Game"
                  className="arcade-chamfer-sm pointer-events-auto flex h-11 w-11 items-center justify-center bg-[#060a1b]/92 text-white transition-colors hover:bg-[#0d1638] hover:text-cyan-300 focus-visible:outline-2 focus-visible:outline-cyan-300"
                >
                  <Pause className="h-5 w-5" />
                </button>
              </div>
            </div>
          </header>

          {/* Non-intrusive Top Milestone / Streak / Power-Up Toast */}
          {hud.notification && status === 'playing' && (
            <div
              key={hud.notification.id}
              className="animate-arcade-toast arcade-glow-panel mt-2.5"
            >
              <div
                className={`arcade-chamfer-sm p-px ${
                  hud.notification.tone === 'amber'
                    ? 'bg-gradient-to-r from-amber-400/70 to-orange-400/50'
                    : hud.notification.tone === 'pink'
                    ? 'bg-gradient-to-r from-pink-400/70 to-fuchsia-400/50'
                    : hud.notification.tone === 'purple'
                    ? 'bg-gradient-to-r from-fuchsia-400/70 to-purple-400/50'
                    : 'bg-gradient-to-r from-cyan-400/70 to-sky-400/50'
                }`}
              >
                <div className="arcade-chamfer-sm flex items-center gap-2.5 bg-[#060a1c]/95 px-4 py-1.5">
                  <span
                    className={`font-display text-xs font-bold tracking-[0.14em] uppercase ${
                      hud.notification.tone === 'amber'
                        ? 'text-amber-300'
                        : hud.notification.tone === 'pink'
                        ? 'text-pink-300'
                        : hud.notification.tone === 'purple'
                        ? 'text-fuchsia-300'
                        : 'text-cyan-300'
                    }`}
                  >
                    {hud.notification.label}
                  </span>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono-nums text-xs font-bold text-white">
                    {hud.notification.detail}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* RESPONSIVE MOBILE TOUCH CONTROLS */}
      {showTouchControls && (
        <div className="pointer-events-none flex w-full items-end justify-between px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-8 sm:pb-7">
          <div className="pointer-events-auto flex items-center gap-3">
            <div className="arcade-chamfer-sm bg-cyan-400/45 p-px">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onTouchAction('left');
                }}
                aria-label="Move Left"
                className="arcade-chamfer-sm flex h-14 w-14 items-center justify-center bg-[#060a1c]/82 text-cyan-300 transition-transform active:scale-95 active:bg-cyan-400/25 sm:h-16 sm:w-16"
              >
                <ArrowLeft className="h-6 w-6" />
              </button>
            </div>
            <div className="arcade-chamfer-sm bg-cyan-400/45 p-px">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onTouchAction('right');
                }}
                aria-label="Move Right"
                className="arcade-chamfer-sm flex h-14 w-14 items-center justify-center bg-[#060a1c]/82 text-cyan-300 transition-transform active:scale-95 active:bg-cyan-400/25 sm:h-16 sm:w-16"
              >
                <ArrowRight className="h-6 w-6" />
              </button>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-3">
            <div className="arcade-chamfer-sm bg-pink-400/45 p-px">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onTouchAction('slide');
                }}
                aria-label="Slide"
                className="arcade-chamfer-sm flex h-14 w-14 items-center justify-center bg-[#060a1c]/82 text-pink-300 transition-transform active:scale-95 active:bg-pink-400/25 sm:h-16 sm:w-16"
              >
                <ArrowDown className="h-6 w-6" />
              </button>
            </div>
            <div className="arcade-chamfer-sm bg-cyan-400/50 p-px">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onTouchAction('jump');
                }}
                aria-label="Jump"
                className="arcade-chamfer-sm flex h-14 w-14 items-center justify-center bg-[#060a1c]/82 text-cyan-200 transition-transform active:scale-95 active:bg-cyan-400/25 sm:h-16 sm:w-16"
              >
                <ArrowUp className="h-6 w-6" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HOME SCREEN */}
      {status === 'home' && modal === 'none' && (
        <div className="pointer-events-auto fixed inset-0 flex flex-col items-center justify-between px-4 py-6 sm:px-6 sm:py-10">
          {/* Contrast Scrims framing the live 3D city viewport */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#050713]/75 to-transparent"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-[#050713]/85 via-[#050713]/35 to-transparent"
            aria-hidden="true"
          />

          {/* Top Personal Records Strip */}
          <div className="relative z-10 w-full max-w-xl">
            <div className="arcade-chamfer-md mx-auto w-fit bg-gradient-to-r from-cyan-400/35 via-white/15 to-pink-500/35 p-px">
              <div className="arcade-chamfer-md flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-[#060a1b]/88 px-4 py-2 text-xs text-slate-300 sm:px-5 sm:py-2.5">
                <span>
                  Best Score{' '}
                  <strong className="font-mono-nums ml-1 text-white">
                    {stats.bestScore.toLocaleString()}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span>
                  Best Distance{' '}
                  <strong className="font-mono-nums ml-1 text-cyan-300">
                    {stats.bestDistance.toLocaleString()} m
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span>
                  Orbs{' '}
                  <strong className="font-mono-nums ml-1 text-amber-300">
                    {stats.totalOrbs.toLocaleString()}
                  </strong>
                </span>
                {stats.bestStreak > 0 && (
                  <>
                    <span aria-hidden="true" className="hidden text-slate-600 sm:inline">
                      ·
                    </span>
                    <span className="hidden sm:inline">
                      Best Streak{' '}
                      <strong className="font-mono-nums ml-1 text-pink-300">
                        {stats.bestStreak}x
                      </strong>
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Center Animated Title & Primary Launch Stack */}
          <div className="relative z-10 flex w-full max-w-md flex-col items-center">
            <ArcadeEmblem />

            <div className="mt-9 w-full max-w-[300px] sm:mt-11">
              <div className="animate-arcade-float">
                <ArcadeButton
                  type="button"
                  onClick={() => {
                    onButtonSound();
                    onPlay();
                  }}
                  className="text-xl"
                >
                  <Play className="h-5 w-5 fill-current" />
                  <span>PLAY</span>
                </ArcadeButton>
              </div>

              <div className="mt-3.5 grid grid-cols-2 gap-3">
                <ArcadeButton
                  type="button"
                  variant="secondary"
                  onClick={() => openModal('howto')}
                >
                  <HelpCircle className="h-4 w-4 shrink-0 text-cyan-300" />
                  <span>How to Play</span>
                </ArcadeButton>

                <ArcadeButton
                  type="button"
                  variant="secondary"
                  onClick={() => openModal('settings')}
                >
                  <Settings className="h-4 w-4 shrink-0 text-pink-400" />
                  <span>Settings</span>
                </ArcadeButton>
              </div>
            </div>
          </div>

          {/* Quiet Bottom Controls Line */}
          <div className="relative z-10 px-3 text-center text-xs text-slate-300/90">
            <span className="hidden sm:inline">
              A / D or Arrows to Steer · Space / W to Jump · S to Slide · P to Pause
            </span>
            <span className="sm:hidden">
              Swipe Left / Right to Steer · Up to Jump · Down to Slide
            </span>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {status === 'paused' && modal === 'none' && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#040612]/78 p-4">
          <ArcadePanel maxWidthClass="max-w-sm">
            <div className="text-center">
              <p className="font-display text-[11px] font-bold tracking-[0.26em] text-cyan-300 uppercase">
                {hud.sectorName}
              </p>
              <h2 className="font-display mt-1 text-3xl font-bold tracking-[0.1em] text-white uppercase">
                PAUSED
              </h2>
              <p className="mt-2 text-xs text-slate-300">
                <span className="font-mono-nums font-semibold text-white">
                  {hud.score.toLocaleString()}
                </span>{' '}
                pts
                <span className="mx-2 text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono-nums font-semibold text-cyan-300">
                  {hud.distance.toLocaleString()} m
                </span>
                <span className="mx-2 text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono-nums font-semibold text-amber-300">
                  {hud.orbs} orbs
                </span>
              </p>
            </div>

            <div className="mt-6 flex flex-col gap-3">
              <ArcadeButton
                type="button"
                onClick={() => {
                  onButtonSound();
                  onResume();
                }}
                className="text-base"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>RESUME</span>
              </ArcadeButton>

              <ArcadeButton
                type="button"
                variant="secondary"
                onClick={() => {
                  onButtonSound();
                  onRestart();
                }}
              >
                <RotateCcw className="h-4 w-4" />
                <span>Restart Run</span>
              </ArcadeButton>

              {/* Quick Audio Toggles */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  disabled={sdkForceMuted}
                  onClick={() => {
                    onButtonSound();
                    onUpdateSettings({ ...settings, musicEnabled: !settings.musicEnabled });
                  }}
                  className={`arcade-chamfer-sm flex min-h-[44px] items-center justify-center gap-2 border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    settings.musicEnabled && !sdkForceMuted
                      ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                      : 'border-white/10 bg-[#0b1128] text-slate-400'
                  }`}
                >
                  <Music className="h-4 w-4 shrink-0" />
                  <span>Music {settings.musicEnabled && !sdkForceMuted ? 'On' : 'Off'}</span>
                </button>

                <button
                  type="button"
                  disabled={sdkForceMuted}
                  onClick={() => {
                    onButtonSound();
                    onUpdateSettings({ ...settings, sfxEnabled: !settings.sfxEnabled });
                  }}
                  className={`arcade-chamfer-sm flex min-h-[44px] items-center justify-center gap-2 border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    settings.sfxEnabled && !sdkForceMuted
                      ? 'border-pink-400/50 bg-pink-500/15 text-pink-200'
                      : 'border-white/10 bg-[#0b1128] text-slate-400'
                  }`}
                >
                  {settings.sfxEnabled && !sdkForceMuted ? (
                    <Volume2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <VolumeX className="h-4 w-4 shrink-0" />
                  )}
                  <span>SFX {settings.sfxEnabled && !sdkForceMuted ? 'On' : 'Off'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <ArcadeButton
                  type="button"
                  variant="secondary"
                  onClick={() => openModal('settings')}
                >
                  <Sliders className="h-4 w-4 shrink-0" />
                  <span>Settings</span>
                </ArcadeButton>

                <ArcadeButton
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    onButtonSound();
                    onHome();
                  }}
                >
                  <Home className="h-4 w-4 shrink-0" />
                  <span>Home</span>
                </ArcadeButton>
              </div>
            </div>
          </ArcadePanel>
        </div>
      )}

      {/* GAME OVER DEBRIEF MODAL */}
      {status === 'gameover' && gameOverSummary && modal === 'none' && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#040612]/80 p-4">
          <ArcadePanel maxWidthClass="max-w-md" accent={gameOverSummary.isNewBest ? 'cyan' : 'pink'}>
            <div className="text-center">
              <p className="font-display text-xs font-bold tracking-[0.26em] text-pink-400 uppercase">
                Run Complete
              </p>
              <h2 className="font-display mt-1 text-3xl font-bold tracking-[0.08em] text-white uppercase sm:text-4xl">
                GAME OVER
              </h2>

              {gameOverSummary.isNewBest && (
                <div className="mt-2.5 inline-block">
                  <span className="font-display text-xs font-bold tracking-[0.22em] text-amber-300 uppercase">
                    New Personal Best
                  </span>
                </div>
              )}
            </div>

            {/* Hero Score Display */}
            <div className="mt-5 border-y border-white/10 py-5 text-center">
              <div className="font-display text-[11px] font-semibold tracking-[0.22em] text-slate-400 uppercase">
                Final Score
              </div>
              <div className="font-mono-nums arcade-title-glow mt-1 text-4xl font-bold tracking-tight text-white sm:text-5xl">
                {gameOverSummary.score.toLocaleString()}
              </div>
              <div className="font-mono-nums mt-1.5 text-xs text-cyan-300">
                Includes +{gameOverSummary.bonusScore.toLocaleString()} bonus points
              </div>
            </div>

            {/* Clean Hairline-Separated Arcade Telemetry Strip */}
            <div className="mt-5 grid grid-cols-3 divide-x divide-white/10 text-center">
              <div className="px-2">
                <div className="text-[11px] font-medium text-slate-400">Distance</div>
                <div className="font-mono-nums mt-1 text-base font-bold text-cyan-300 sm:text-lg">
                  {gameOverSummary.distance.toLocaleString()}m
                </div>
                <div className="font-mono-nums mt-0.5 text-[11px] text-slate-400">
                  {gameOverSummary.milestonesReached} milestone
                  {gameOverSummary.milestonesReached === 1 ? '' : 's'}
                </div>
              </div>

              <div className="px-2">
                <div className="text-[11px] font-medium text-slate-400">Orbs</div>
                <div className="font-mono-nums mt-1 text-base font-bold text-amber-300 sm:text-lg">
                  {gameOverSummary.orbs}
                </div>
                <div className="font-mono-nums mt-0.5 text-[11px] text-slate-400">
                  {gameOverSummary.bestStreak}x best streak
                </div>
              </div>

              <div className="px-2">
                <div className="text-[11px] font-medium text-slate-400">Best Score</div>
                <div className="font-mono-nums mt-1 text-base font-bold text-white sm:text-lg">
                  {gameOverSummary.bestScore.toLocaleString()}
                </div>
                <div className="font-mono-nums mt-0.5 text-[11px] text-slate-400">
                  {gameOverSummary.bestDistance.toLocaleString()}m best
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3">
              <ArcadeButton
                type="button"
                onClick={() => {
                  onButtonSound();
                  onRestart();
                }}
                className="text-lg"
              >
                <RotateCcw className="h-5 w-5" />
                <span>PLAY AGAIN</span>
              </ArcadeButton>

              <ArcadeButton
                type="button"
                variant="secondary"
                onClick={() => {
                  onButtonSound();
                  onHome();
                }}
              >
                <Home className="h-4 w-4" />
                <span>Home Menu</span>
              </ArcadeButton>
            </div>
          </ArcadePanel>
        </div>
      )}

      {/* HOW TO PLAY MODAL */}
      {modal === 'howto' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#040612]/84 p-4">
          <ArcadePanel maxWidthClass="max-w-lg">
            <div className="max-h-[82vh] overflow-y-auto pr-1">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-display text-[11px] font-bold tracking-[0.22em] text-cyan-300 uppercase">
                    Runner Guide
                  </p>
                  <h2 className="font-display text-2xl font-bold text-white">How to Play</h2>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="Close How to Play"
                  className="arcade-chamfer-sm flex h-10 w-10 items-center justify-center border border-white/15 bg-[#0c132d] text-slate-300 transition-colors hover:border-cyan-400/60 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Controls Section */}
              <div className="mt-5 grid grid-cols-1 gap-5 border-t border-white/10 pt-4 sm:grid-cols-2">
                <div>
                  <h3 className="font-display text-xs font-bold tracking-[0.18em] text-cyan-300 uppercase">
                    Desktop Keyboard
                  </h3>
                  <ul className="mt-2.5 space-y-2 text-xs text-slate-300">
                    <li className="flex items-center justify-between gap-2">
                      <span>Switch Lanes</span>
                      <span className="font-mono-nums text-white">A / D · Arrows</span>
                    </li>
                    <li className="flex items-center justify-between gap-2">
                      <span>Jump</span>
                      <span className="font-mono-nums text-white">Space / W / Up</span>
                    </li>
                    <li className="flex items-center justify-between gap-2">
                      <span>Slide / Fast-Fall</span>
                      <span className="font-mono-nums text-white">S / Down</span>
                    </li>
                    <li className="flex items-center justify-between gap-2">
                      <span>Pause</span>
                      <span className="font-mono-nums text-white">P / Esc</span>
                    </li>
                  </ul>
                </div>

                <div className="border-t border-white/10 pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
                  <h3 className="font-display text-xs font-bold tracking-[0.18em] text-pink-300 uppercase">
                    Mobile Touch
                  </h3>
                  <ul className="mt-2.5 space-y-2 text-xs text-slate-300">
                    <li className="flex items-center justify-between gap-2">
                      <span>Switch Lanes</span>
                      <span className="font-medium text-white">Swipe Left / Right</span>
                    </li>
                    <li className="flex items-center justify-between gap-2">
                      <span>Jump</span>
                      <span className="font-medium text-white">Swipe Up</span>
                    </li>
                    <li className="flex items-center justify-between gap-2">
                      <span>Slide</span>
                      <span className="font-medium text-white">Swipe Down</span>
                    </li>
                    <li className="flex items-center justify-between gap-2">
                      <span>Touch Pad</span>
                      <span className="font-medium text-white">Corner Arrows</span>
                    </li>
                  </ul>
                </div>
              </div>

              {/* Obstacles & Power-Ups */}
              <div className="mt-5 border-t border-white/10 pt-4">
                <h3 className="font-display text-xs font-bold tracking-[0.18em] text-amber-300 uppercase">
                  Hazards &amp; Power-Ups
                </h3>
                <ul className="mt-2.5 divide-y divide-white/8 text-xs leading-relaxed text-slate-300">
                  <li className="py-2">
                    <strong className="text-white">Energy Barriers &amp; Laser Gates</strong> — Jump over low orange barricades and slide under overhead pink laser beams.
                  </li>
                  <li className="py-2">
                    <strong className="text-white">Monoliths &amp; Patrol Drones</strong> — Switch lanes cleanly around tall blocks and oscillating hover drones.
                  </li>
                  <li className="py-2">
                    <strong className="text-cyan-300">Shield</strong> absorbs a crash ·{' '}
                    <strong className="text-pink-300">Magnet</strong> pulls orbs ·{' '}
                    <strong className="text-fuchsia-300">2x Boost</strong> doubles all points for 10s.
                  </li>
                </ul>
              </div>

              <div className="mt-5">
                <ArcadeButton type="button" onClick={closeModal} glow={false}>
                  <span>GOT IT</span>
                </ArcadeButton>
              </div>
            </div>
          </ArcadePanel>
        </div>
      )}

      {/* SETTINGS MODAL */}
      {modal === 'settings' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#040612]/84 p-4">
          <ArcadePanel maxWidthClass="max-w-md">
            <div className="max-h-[84vh] overflow-y-auto pr-1">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-display text-[11px] font-bold tracking-[0.22em] text-pink-300 uppercase">
                    Preferences
                  </p>
                  <h2 className="font-display text-2xl font-bold text-white">Settings</h2>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="Close Settings"
                  className="arcade-chamfer-sm flex h-10 w-10 items-center justify-center border border-white/15 bg-[#0c132d] text-slate-300 transition-colors hover:border-cyan-400/60 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {sdkForceMuted && (
                <p className="mt-3 border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  Audio is muted by the host platform settings.
                </p>
              )}

              <div className="mt-5 space-y-5 border-t border-white/10 pt-5">
                {/* Audio Toggles */}
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={sdkForceMuted}
                    onClick={() => {
                      onButtonSound();
                      onUpdateSettings({ ...settings, musicEnabled: !settings.musicEnabled });
                    }}
                    className={`arcade-chamfer-sm flex min-h-[46px] items-center justify-between border px-4 py-2.5 text-sm font-semibold transition-colors ${
                      settings.musicEnabled && !sdkForceMuted
                        ? 'border-cyan-400/55 bg-cyan-500/15 text-white'
                        : 'border-white/12 bg-[#0b1128] text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Music className="h-4 w-4 text-cyan-300" />
                      <span>Music</span>
                    </span>
                    <span className="font-mono-nums text-xs">
                      {settings.musicEnabled && !sdkForceMuted ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={sdkForceMuted}
                    onClick={() => {
                      onButtonSound();
                      onUpdateSettings({ ...settings, sfxEnabled: !settings.sfxEnabled });
                    }}
                    className={`arcade-chamfer-sm flex min-h-[46px] items-center justify-between border px-4 py-2.5 text-sm font-semibold transition-colors ${
                      settings.sfxEnabled && !sdkForceMuted
                        ? 'border-pink-400/55 bg-pink-500/15 text-white'
                        : 'border-white/12 bg-[#0b1128] text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Volume2 className="h-4 w-4 text-pink-300" />
                      <span>SFX</span>
                    </span>
                    <span className="font-mono-nums text-xs">
                      {settings.sfxEnabled && !sdkForceMuted ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>

                {/* Graphics Quality */}
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-300">
                    <span>Graphics Quality</span>
                    <span className="font-display tracking-wider text-cyan-300 uppercase">
                      {settings.graphicsQuality}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 border border-white/12 bg-[#0b1128] p-1">
                    {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          onButtonSound();
                          onUpdateSettings({ ...settings, graphicsQuality: q });
                        }}
                        className={`min-h-[38px] text-xs font-bold capitalize transition-colors ${
                          settings.graphicsQuality === q
                            ? 'bg-cyan-400 text-[#050713]'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Swipe Sensitivity */}
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-300">
                    <span>Swipe Sensitivity</span>
                    <span className="font-mono-nums text-cyan-300">
                      {settings.sensitivity.toFixed(1)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1.5}
                    step={0.1}
                    value={settings.sensitivity}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        sensitivity: parseFloat(e.target.value),
                      })
                    }
                    className="arcade-slider w-full cursor-pointer"
                  />
                </div>

                {/* On-Screen Touch Pad Toggle */}
                <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-4">
                  <span className="text-xs font-semibold text-slate-200">
                    Always Show On-Screen Touch Pad
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onButtonSound();
                      setShowTouchPadOverride((prev) => !prev);
                    }}
                    className={`arcade-chamfer-sm min-h-[38px] min-w-[64px] px-3.5 py-1.5 font-mono-nums text-xs font-bold transition-colors ${
                      showTouchPadOverride
                        ? 'bg-cyan-400 text-[#050713]'
                        : 'border border-white/15 bg-[#0b1128] text-slate-300 hover:text-white'
                    }`}
                  >
                    {showTouchPadOverride ? 'ON' : 'AUTO'}
                  </button>
                </div>
              </div>

              <div className="mt-6">
                <ArcadeButton type="button" onClick={closeModal} glow={false}>
                  <span>DONE</span>
                </ArcadeButton>
              </div>
            </div>
          </ArcadePanel>
        </div>
      )}
    </div>
  );
};
