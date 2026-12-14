import { HudNotification, PersistentStats, PowerUpKind } from '../types/game';
import { StorageManager } from './StorageManager';

const STREAK_WINDOW_SECONDS = 5.5;
const STREAK_MILESTONES = [10, 20, 35, 50, 75, 100] as const;

export class ScoreManager {
  private score = 0;
  private bonusScore = 0;
  private distance = 0;
  private orbs = 0;
  private streak = 0;
  private streakTimer = 0;
  private bestStreak = 0;
  private multiplierRemaining = 0;
  private multiplierMax = 10;
  private persistentStats: PersistentStats;
  private hasBeatenRecordThisRun = false;
  private announcedNewBest = false;

  private notification: HudNotification | null = null;
  private notificationTimer = 0;
  private notificationSeq = 0;

  constructor() {
    this.persistentStats = StorageManager.loadStats();
  }

  public reset(): void {
    this.score = 0;
    this.bonusScore = 0;
    this.distance = 0;
    this.orbs = 0;
    this.streak = 0;
    this.streakTimer = 0;
    this.bestStreak = 0;
    this.multiplierRemaining = 0;
    this.hasBeatenRecordThisRun = false;
    this.announcedNewBest = false;
    this.notification = null;
    this.notificationTimer = 0;
  }

  public update(delta: number, speed: number): { justBeatPersonalBest: boolean } {
    const distanceDelta = speed * delta;
    this.distance += distanceDelta;

    if (this.multiplierRemaining > 0) {
      this.multiplierRemaining = Math.max(0, this.multiplierRemaining - delta);
    }

    if (this.streak > 0) {
      this.streakTimer = Math.max(0, this.streakTimer - delta);
      if (this.streakTimer === 0) {
        this.streak = 0;
      }
    }

    if (this.notificationTimer > 0) {
      this.notificationTimer = Math.max(0, this.notificationTimer - delta);
      if (this.notificationTimer === 0) {
        this.notification = null;
      }
    }

    const mult = this.getActiveMultiplier();
    this.score += distanceDelta * 2.2 * mult;

    let justBeatPersonalBest = false;
    if (
      !this.hasBeatenRecordThisRun &&
      this.persistentStats.bestScore > 0 &&
      Math.floor(this.score) > this.persistentStats.bestScore
    ) {
      this.hasBeatenRecordThisRun = true;
      if (!this.announcedNewBest) {
        this.announcedNewBest = true;
        justBeatPersonalBest = true;
        this.pushNotification('NEW PERSONAL BEST', `${Math.floor(this.score).toLocaleString()} PTS`, 'amber');
      }
    }

    return { justBeatPersonalBest };
  }

  public addOrb(): { pointsAwarded: number; streak: number; streakBonusAwarded: number } {
    this.orbs += 1;
    this.streak += 1;
    this.streakTimer = STREAK_WINDOW_SECONDS;
    if (this.streak > this.bestStreak) {
      this.bestStreak = this.streak;
    }

    // Escalating per-orb streak bonus up to +50 base points
    const perOrbBonus = Math.min(50, Math.floor((this.streak - 1) / 3) * 5);
    const mult = this.getActiveMultiplier();
    const baseOrbPoints = 25 * mult;
    const bonusPart = perOrbBonus * mult;

    let streakMilestoneBonus = 0;
    if ((STREAK_MILESTONES as readonly number[]).includes(this.streak)) {
      streakMilestoneBonus = this.streak * 15 * mult;
      this.pushNotification(
        `${this.streak}X ORB STREAK`,
        `+${streakMilestoneBonus.toLocaleString()} PTS`,
        'amber'
      );
    }

    const totalPoints = baseOrbPoints + bonusPart + streakMilestoneBonus;
    this.score += totalPoints;
    this.bonusScore += bonusPart + streakMilestoneBonus;

    return {
      pointsAwarded: totalPoints,
      streak: this.streak,
      streakBonusAwarded: bonusPart + streakMilestoneBonus,
    };
  }

  public addMilestoneBonus(milestone: number, baseBonus: number): number {
    const awarded = baseBonus * this.getActiveMultiplier();
    this.score += awarded;
    this.bonusScore += awarded;
    this.pushNotification(`${milestone.toLocaleString()}M MILESTONE`, `+${awarded.toLocaleString()} PTS`, 'cyan');
    return awarded;
  }

  public addPowerUpBonus(kind: PowerUpKind, overchargedShield = false): number {
    const base = overchargedShield ? 200 : 75;
    const awarded = base * this.getActiveMultiplier();
    this.score += awarded;
    this.bonusScore += awarded;

    if (kind === 'shield') {
      this.pushNotification(
        overchargedShield ? 'SHIELD OVERCHARGE' : 'SHIELD ACTIVE',
        `+${awarded} PTS`,
        'cyan'
      );
    } else if (kind === 'magnet') {
      this.pushNotification('ORB MAGNET', `8s · +${awarded} PTS`, 'pink');
    } else {
      this.pushNotification('2X SCORE BOOST', `10s · +${awarded} PTS`, 'purple');
    }

    return awarded;
  }

  public pushNotification(
    label: string,
    detail: string,
    tone: HudNotification['tone']
  ): void {
    this.notificationSeq += 1;
    this.notification = {
      id: this.notificationSeq,
      label,
      detail,
      tone,
    };
    this.notificationTimer = 2.4;
  }

  public breakStreak(): void {
    this.streak = 0;
    this.streakTimer = 0;
  }

  public activateMultiplier(durationSeconds = 10): void {
    this.multiplierMax = durationSeconds;
    this.multiplierRemaining = Math.max(this.multiplierRemaining, durationSeconds);
  }

  public getActiveMultiplier(): number {
    return this.multiplierRemaining > 0 ? 2 : 1;
  }

  public getMultiplierRemaining(): number {
    return this.multiplierRemaining;
  }

  public getMultiplierMax(): number {
    return this.multiplierMax;
  }

  public getScore(): number {
    return Math.floor(this.score);
  }

  public getBonusScore(): number {
    return Math.floor(this.bonusScore);
  }

  public getDistance(): number {
    return Math.floor(this.distance);
  }

  public getOrbs(): number {
    return this.orbs;
  }

  public getStreak(): number {
    return this.streak;
  }

  public getStreakTimerRatio(): number {
    if (this.streak <= 0) return 0;
    return Math.min(1, Math.max(0, this.streakTimer / STREAK_WINDOW_SECONDS));
  }

  public getBestStreak(): number {
    return this.bestStreak;
  }

  public getNotification(): HudNotification | null {
    return this.notification;
  }

  public isNewBest(): boolean {
    return (
      this.getScore() > 0 &&
      this.getScore() >= this.persistentStats.bestScore &&
      (this.persistentStats.bestScore === 0 || this.hasBeatenRecordThisRun)
    );
  }

  public getPersistentStats(): PersistentStats {
    return { ...this.persistentStats };
  }

  public commitRunStats(milestonesReached = 0): {
    score: number;
    bonusScore: number;
    distance: number;
    orbs: number;
    bestStreak: number;
    milestonesReached: number;
    bestScore: number;
    bestDistance: number;
    isNewBest: boolean;
  } {
    const finalScore = this.getScore();
    const finalBonus = this.getBonusScore();
    const finalDistance = this.getDistance();
    const isNewBest = finalScore > this.persistentStats.bestScore;

    this.persistentStats = {
      bestScore: Math.max(this.persistentStats.bestScore, finalScore),
      bestDistance: Math.max(this.persistentStats.bestDistance, finalDistance),
      totalOrbs: this.persistentStats.totalOrbs + this.orbs,
      bestStreak: Math.max(this.persistentStats.bestStreak, this.bestStreak),
    };

    StorageManager.saveStats(this.persistentStats);

    return {
      score: finalScore,
      bonusScore: finalBonus,
      distance: finalDistance,
      orbs: this.orbs,
      bestStreak: this.bestStreak,
      milestonesReached,
      bestScore: this.persistentStats.bestScore,
      bestDistance: this.persistentStats.bestDistance,
      isNewBest,
    };
  }
}
