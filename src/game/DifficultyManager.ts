export const SECTOR_NAMES = [
  'Neon Outskirts',
  'Cyber Core',
  'Skyline Rush',
  'Hypergrid',
  'Overdrive',
] as const;

export const DISTANCE_MILESTONES = [250, 500, 1000, 1500, 2500, 4000, 6000, 8500, 10000] as const;

export class DifficultyManager {
  public static readonly BASE_SPEED = 21;
  public static readonly MAX_SPEED = 52;

  private currentSpeed = DifficultyManager.BASE_SPEED;
  private distance = 0;
  private milestoneIndex = 0;

  public reset(): void {
    this.currentSpeed = DifficultyManager.BASE_SPEED;
    this.distance = 0;
    this.milestoneIndex = 0;
  }

  public update(delta: number): number {
    // Smooth logarithmic-asymptotic ramp so early game feels fast & welcoming,
    // while high distances deliver intense neon hyper-speed without becoming unfair.
    const progress = 1 - Math.exp(-this.distance / 1200);
    this.currentSpeed =
      DifficultyManager.BASE_SPEED +
      (DifficultyManager.MAX_SPEED - DifficultyManager.BASE_SPEED) * progress;

    this.distance += this.currentSpeed * delta;
    return this.currentSpeed;
  }

  /**
   * Checks if the runner just crossed the next distance milestone and returns
   * the milestone distance + bonus points if reached.
   */
  public checkMilestoneReached(): { milestone: number; bonusPoints: number } | null {
    const next = this.getNextMilestone();
    if (this.distance >= next) {
      const bonusPoints = this.computeMilestoneBonus(next, this.milestoneIndex);
      this.milestoneIndex += 1;
      return { milestone: next, bonusPoints };
    }
    return null;
  }

  public getNextMilestone(): number {
    if (this.milestoneIndex < DISTANCE_MILESTONES.length) {
      return DISTANCE_MILESTONES[this.milestoneIndex];
    }
    const extraSteps = this.milestoneIndex - DISTANCE_MILESTONES.length + 1;
    return 10000 + extraSteps * 2500;
  }

  public getMilestonesReached(): number {
    return this.milestoneIndex;
  }

  private computeMilestoneBonus(milestone: number, index: number): number {
    if (milestone <= 250) return 250;
    if (milestone <= 500) return 500;
    if (milestone <= 1000) return 1000;
    return 1000 + index * 350;
  }

  public getSpeed(): number {
    return this.currentSpeed;
  }

  public getDistance(): number {
    return this.distance;
  }

  public getSpeedMultiplier(): number {
    return Number((this.currentSpeed / DifficultyManager.BASE_SPEED).toFixed(2));
  }

  /**
   * Returns 0..4 difficulty tier based on distance traveled.
   */
  public getTier(): number {
    if (this.distance < 180) return 0;
    if (this.distance < 480) return 1;
    if (this.distance < 900) return 2;
    if (this.distance < 1600) return 3;
    return 4;
  }

  public getSectorName(): string {
    return SECTOR_NAMES[this.getTier()] ?? SECTOR_NAMES[SECTOR_NAMES.length - 1];
  }

  /**
   * Minimum Z spacing between obstacle waves scales with speed so reaction
   * windows remain fair, while slightly tightening at higher tiers.
   */
  public getWaveSpacing(): number {
    const speedRatio =
      (this.currentSpeed - DifficultyManager.BASE_SPEED) /
      (DifficultyManager.MAX_SPEED - DifficultyManager.BASE_SPEED);
    const tierCompression = this.getTier() * 0.6;
    return Math.max(23, 26 + speedRatio * 15 - tierCompression);
  }
}
