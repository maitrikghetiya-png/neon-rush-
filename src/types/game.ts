export type GameStatus = 'loading' | 'home' | 'playing' | 'paused' | 'gameover';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type LaneIndex = -1 | 0 | 1;

export type ObstacleKind = 'low_barrier' | 'high_gate' | 'tall_block' | 'moving_drone';

export type PowerUpKind = 'shield' | 'magnet' | 'multiplier';

export type InputAction = 'left' | 'right' | 'jump' | 'slide' | 'pause';

export interface GameSettings {
  musicEnabled: boolean;
  sfxEnabled: boolean;
  graphicsQuality: GraphicsQuality;
  sensitivity: number; // 0.5 to 1.5
}

export interface PersistentStats {
  bestScore: number;
  bestDistance: number;
  totalOrbs: number;
  bestStreak: number;
}

export interface ActivePowerUps {
  shield: boolean;
  magnetRemaining: number; // seconds
  magnetMax: number;
  multiplierRemaining: number; // seconds
  multiplierMax: number;
}

export interface HudNotification {
  id: number;
  label: string;
  detail: string;
  tone: 'cyan' | 'amber' | 'pink' | 'purple';
}

export interface HudState {
  score: number;
  bonusScore: number;
  distance: number;
  nextMilestone: number;
  milestonesReached: number;
  tier: number;
  sectorName: string;
  orbs: number;
  streak: number;
  streakTimerRatio: number; // 0..1 remaining before streak expires
  bestStreak: number;
  speed: number;
  speedMultiplier: number;
  powerUps: ActivePowerUps;
  bestScore: number;
  isNewBest: boolean;
  notification: HudNotification | null;
}

export interface GameOverSummary {
  score: number;
  bonusScore: number;
  distance: number;
  orbs: number;
  bestStreak: number;
  milestonesReached: number;
  bestScore: number;
  bestDistance: number;
  isNewBest: boolean;
}

export interface CrazyGamesSettings {
  muteAudio: boolean;
  disableChat: boolean;
}
