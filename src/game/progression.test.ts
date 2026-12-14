import assert from 'node:assert/strict';
import { DISTANCE_MILESTONES, DifficultyManager, SECTOR_NAMES } from './DifficultyManager';
import { ObstacleSpawner } from './ObstacleSpawner';
import { ScoreManager } from './ScoreManager';
import { LaneIndex } from '../types/game';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

// 1. Verify 12,500 procedural waves across tiers 0..4 have zero impossible or unreachable patterns
{
  const rng = createSeededRng(0x5f3759df);
  const seenPatternsByTier = new Map<number, Set<string>>();

  for (let tier = 0; tier <= 4; tier++) {
    let prevSafeLanes: LaneIndex[] = [-1, 0, 1];
    let prevForcedAction: 'none' | 'jump' | 'slide' = 'none';
    const seen = new Set<string>();

    for (let i = 0; i < 2500; i++) {
      const plan = ObstacleSpawner.planWavePattern(tier, prevSafeLanes, prevForcedAction, rng);
      seen.add(plan.patternName);

      assert.ok(plan.safeLanes.length >= 1, `Tier ${tier} wave ${i} (${plan.patternName}) has no safe lanes`);

      const laneKinds = Object.values(plan.lanes);
      const tallCount = laneKinds.filter((k) => k === 'tall_block').length;
      assert.ok(tallCount < 3, `Tier ${tier} wave ${i} spawned 3 tall blocks`);

      if (plan.hasDrone) {
        assert.equal(tallCount, 0, `Tier ${tier} wave ${i} mixed moving_drone with tall_block`);
      }

      if (prevForcedAction !== 'none' && plan.forcedAction !== 'none') {
        assert.equal(
          plan.forcedAction,
          prevForcedAction,
          `Tier ${tier} wave ${i} flipped forced action from ${prevForcedAction} to ${plan.forcedAction}`
        );
      }

      const reachable = plan.safeLanes.some((safe) =>
        prevSafeLanes.some((prev) => Math.abs(safe - prev) <= 1)
      );
      assert.ok(
        reachable,
        `Tier ${tier} wave ${i} (${plan.patternName}) unreachable from [${prevSafeLanes.join(',')}] to [${plan.safeLanes.join(',')}]`
      );

      prevSafeLanes = plan.safeLanes;
      prevForcedAction = plan.forcedAction;
    }

    seenPatternsByTier.set(tier, seen);
  }

  assert.ok((seenPatternsByTier.get(0)?.size ?? 0) >= 2, 'Tier 0 should produce multiple starter patterns');
  assert.ok((seenPatternsByTier.get(1)?.size ?? 0) >= 4, 'Tier 1 should produce drone, slalom, and dual patterns');
  assert.ok((seenPatternsByTier.get(2)?.size ?? 0) >= 4, 'Tier 2 should produce triple/mixed gauntlet patterns');
  assert.ok((seenPatternsByTier.get(3)?.size ?? 0) >= 5, 'Tier 3 should produce full-wall and precision patterns');
  assert.ok((seenPatternsByTier.get(4)?.size ?? 0) >= 5, 'Tier 4 should produce full overdrive patterns');
}

// 2. Verify DifficultyManager speed ramp, tiers, sector names, and distance milestones
{
  const difficulty = new DifficultyManager();
  assert.equal(difficulty.getTier(), 0);
  assert.equal(difficulty.getSectorName(), SECTOR_NAMES[0]);
  assert.equal(difficulty.getNextMilestone(), DISTANCE_MILESTONES[0]);

  const hitMilestones: number[] = [];
  const seenTiers = new Set<number>([difficulty.getTier()]);
  const seenSectors = new Set<string>([difficulty.getSectorName()]);
  let prevSpeed = difficulty.getSpeed();

  for (let step = 0; step < 600; step++) {
    const speed = difficulty.update(0.1);
    assert.ok(speed >= prevSpeed && speed <= DifficultyManager.MAX_SPEED, 'Speed must ramp monotonically within bounds');
    prevSpeed = speed;

    seenTiers.add(difficulty.getTier());
    seenSectors.add(difficulty.getSectorName());

    const reached = difficulty.checkMilestoneReached();
    if (reached) {
      assert.ok(reached.bonusPoints > 0, 'Milestone must award bonus points');
      hitMilestones.push(reached.milestone);
    }
  }

  assert.deepEqual(Array.from(seenTiers), [0, 1, 2, 3, 4], 'Should progress through all 5 tiers');
  assert.deepEqual(Array.from(seenSectors), [...SECTOR_NAMES], 'Should progress through all 5 sectors');
  assert.deepEqual(hitMilestones.slice(0, 4), [250, 500, 1000, 1500], 'Should trigger core distance milestones in order');
  assert.equal(difficulty.getMilestonesReached(), hitMilestones.length);
}

// 3. Verify Collectible Streaks, Decay Timer, Power-Ups, Bonus Scoring, and Personal Best
{
  const score = new ScoreManager();

  // Build 10-orb streak and verify streak milestone bonus at 10x
  let orb10Result = { pointsAwarded: 0, streak: 0, streakBonusAwarded: 0 };
  for (let i = 1; i <= 10; i++) {
    orb10Result = score.addOrb();
    assert.equal(orb10Result.streak, i);
  }
  assert.equal(score.getBestStreak(), 10);
  assert.equal(score.getStreakTimerRatio(), 1);
  assert.ok(orb10Result.streakBonusAwarded >= 150, '10x streak should award streak milestone bonus');
  assert.equal(score.getNotification()?.label, '10X ORB STREAK');

  // Verify streak decays cleanly after 5.5s without orbs
  score.update(3.0, 20);
  assert.equal(score.getStreak(), 10);
  assert.ok(score.getStreakTimerRatio() > 0 && score.getStreakTimerRatio() < 1);
  score.update(3.0, 20);
  assert.equal(score.getStreak(), 0);
  assert.equal(score.getStreakTimerRatio(), 0);
  assert.equal(score.getBestStreak(), 10);

  // Verify Shield, Shield Overcharge, Magnet, and 2x Multiplier bonus scoring
  assert.equal(score.addPowerUpBonus('shield', false), 75);
  assert.equal(score.getNotification()?.label, 'SHIELD ACTIVE');

  assert.equal(score.addPowerUpBonus('shield', true), 200);
  assert.equal(score.getNotification()?.label, 'SHIELD OVERCHARGE');

  assert.equal(score.addPowerUpBonus('magnet'), 75);
  assert.equal(score.getNotification()?.label, 'ORB MAGNET');

  score.activateMultiplier(10);
  assert.equal(score.getActiveMultiplier(), 2);
  assert.equal(score.addPowerUpBonus('multiplier'), 150);
  assert.equal(score.addMilestoneBonus(250, 250), 500);

  const summary1 = score.commitRunStats(2);
  assert.equal(summary1.milestonesReached, 2);
  assert.equal(summary1.isNewBest, true);
  assert.equal(summary1.bestScore, summary1.score);
  assert.ok(summary1.bonusScore > 0);

  // Start run 2 and verify crossing personal best triggers live notification & flag once
  score.reset();
  let beatTriggeredCount = 0;
  for (let i = 0; i < 60; i++) {
    score.addOrb();
    const { justBeatPersonalBest } = score.update(0.5, 45);
    if (justBeatPersonalBest) {
      beatTriggeredCount += 1;
    }
  }
  assert.equal(beatTriggeredCount, 1, 'Crossing personal best should trigger once per run');
  assert.equal(score.isNewBest(), true);
}

console.log('Progression tests passed (12,500 procedural waves + milestones + streaks + power-ups + personal best).');
