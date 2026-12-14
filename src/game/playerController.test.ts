import assert from 'node:assert/strict';
import { LANE_WIDTH, LaneSystem } from './LaneSystem';
import { PlayerController } from './PlayerController';

function stepFrames(player: PlayerController, frames: number, dt = 1 / 60, speed = 24) {
  let landedCount = 0;
  let maxImpact = 0;
  let bufferedJumps = 0;
  for (let i = 0; i < frames; i++) {
    const res = player.update(dt, speed);
    if (res.landed) {
      landedCount++;
      maxImpact = Math.max(maxImpact, res.impactSpeed);
    }
    if (res.bufferedJumpTriggered) bufferedJumps++;
  }
  return { landedCount, maxImpact, bufferedJumps };
}

// 1. Test initial state & reset
{
  const p = new PlayerController();
  assert.equal(p.getLane(), 0);
  assert.equal(p.getPosition().x, 0);
  assert.equal(p.isGroundedState(), true);
  assert.equal(p.isSliding(), false);
  assert.equal(p.hasShield(), false);

  p.shiftLane(1);
  p.jump();
  p.activateShield();
  stepFrames(p, 5);
  p.reset();

  assert.equal(p.getLane(), 0);
  assert.equal(p.getPosition().x, 0);
  assert.equal(p.isGroundedState(), true);
  assert.equal(p.isSliding(), false);
  assert.equal(p.hasShield(), false);
  p.dispose();
  console.log('PASS: initial state and reset');
}

// 2. Test lane transitions & invalid lane prevention
{
  const p = new PlayerController();
  assert.equal(p.shiftLane(-1), true);
  assert.equal(p.getLane(), -1);
  assert.equal(p.getTargetX(), -LANE_WIDTH);

  // Trying to move past left boundary must be rejected
  assert.equal(p.shiftLane(-1), false);
  assert.equal(p.getLane(), -1);
  assert.equal(p.getTargetX(), -LANE_WIDTH);

  stepFrames(p, 45);
  assert.ok(Math.abs(p.getPosition().x - -LANE_WIDTH) < 0.01);
  assert.ok(p.getPosition().x >= -LANE_WIDTH);

  // Move across to right lane
  assert.equal(p.shiftLane(1), true);
  assert.equal(p.getLane(), 0);
  assert.equal(p.shiftLane(1), true);
  assert.equal(p.getLane(), 1);
  assert.equal(p.getTargetX(), LANE_WIDTH);

  // Trying to move past right boundary must be rejected
  assert.equal(p.shiftLane(1), false);
  assert.equal(p.getLane(), 1);

  stepFrames(p, 45);
  assert.ok(Math.abs(p.getPosition().x - LANE_WIDTH) < 0.01);
  assert.ok(p.getPosition().x <= LANE_WIDTH);

  // Direct LaneSystem clamping check
  assert.equal(LaneSystem.clampLane(-99), -1);
  assert.equal(LaneSystem.clampLane(99), 1);
  p.dispose();
  console.log('PASS: smooth lane transitions and boundary clamping');
}

// 3. Test responsive jump, clearance, landing, and strict double-jump prevention
{
  const p = new PlayerController();
  assert.equal(p.jump(), true);
  assert.equal(p.isGroundedState(), false);
  assert.ok(p.getVerticalVelocity() > 14);

  // Attempt double jump immediately and at apex: must be rejected without boosting vy
  assert.equal(p.jump(), false);
  const vyBefore = p.getVerticalVelocity();
  stepFrames(p, 10);
  assert.equal(p.jump(), false);
  assert.ok(p.getVerticalVelocity() < vyBefore);

  // Track peak hitbox clearance over low_barrier (maxY = 1.02)
  let maxMinY = 0;
  let landed = false;
  let maxImpact = 0;
  for (let i = 0; i < 90; i++) {
    const res = p.update(1 / 60, 26);
    const box = p.getBoundingBox();
    maxMinY = Math.max(maxMinY, box.min.y);
    assert.ok(!Number.isNaN(box.min.y) && !Number.isNaN(box.max.y));
    if (res.landed) {
      landed = true;
      maxImpact = res.impactSpeed;
      break;
    }
  }
  assert.ok(maxMinY > 1.2, `Expected jump clearance > 1.2, got ${maxMinY}`);
  assert.equal(landed, true);
  assert.ok(maxImpact > 10);
  assert.equal(p.isGroundedState(), true);
  p.dispose();
  console.log('PASS: jump clearance, landing detection, and double-jump prevention');
}

// 4. Test jump input buffering near ground (no mid-air jump, immediate launch on touch)
{
  const p = new PlayerController();
  assert.equal(p.jump(), true);
  // Advance until descending near ground (y < 1.6, vy < 0)
  let buffered = false;
  let triggeredOnLanding = false;
  for (let i = 0; i < 80; i++) {
    const res = p.update(1 / 60, 24);
    if (!buffered && !p.isGroundedState() && p.getVerticalVelocity() < -6 && p.getBoundingBox().min.y < 1.2) {
      // Mid-air call still returns false (no double jump), but arms short landing buffer
      assert.equal(p.jump(), false);
      buffered = true;
    }
    if (res.bufferedJumpTriggered) {
      triggeredOnLanding = true;
      break;
    }
  }
  assert.equal(buffered, true);
  assert.equal(triggeredOnLanding, true);
  assert.equal(p.isGroundedState(), false);
  assert.ok(p.getVerticalVelocity() > 14);
  p.dispose();
  console.log('PASS: near-ground jump input buffering');
}

// 5. Test grounded slide, hitbox height clearance under high_gate, and recovery
{
  const p = new PlayerController();
  assert.equal(p.slide(), true);
  assert.equal(p.isSliding(), true);

  // Spamming slide mid-slide must be rejected
  assert.equal(p.slide(), false);

  stepFrames(p, 5);
  const slideBox = p.getBoundingBox();
  // high_gate bottom clearance is 1.10
  assert.ok(slideBox.max.y < 0.85, `Expected slide max.y < 0.85, got ${slideBox.max.y}`);

  // Run out slide duration (0.72s = ~44 frames at 60fps)
  stepFrames(p, 45);
  assert.equal(p.isSliding(), false);
  const runBox = p.getBoundingBox();
  assert.ok(runBox.max.y > 1.7);
  p.dispose();
  console.log('PASS: slide hitbox clearance and recovery');
}

// 6. Test mid-air fast-fall slide & jump-cancels-slide
{
  const p = new PlayerController();
  assert.equal(p.jump(), true);
  stepFrames(p, 6);
  // Trigger fast-fall slide mid-air
  assert.equal(p.slide(), true);
  assert.ok(p.getVerticalVelocity() <= -28);

  const res = stepFrames(p, 20);
  assert.equal(res.landedCount, 1);
  assert.equal(p.isGroundedState(), true);
  assert.equal(p.isSliding(), true);

  // Immediately cancel slide with jump
  assert.equal(p.jump(), true);
  assert.equal(p.isSliding(), false);
  assert.equal(p.isGroundedState(), false);
  p.dispose();
  console.log('PASS: mid-air fast-fall slide and jump-cancels-slide');
}

// 7. Test shield and invulnerability lifecycle
{
  const p = new PlayerController();
  p.activateShield();
  assert.equal(p.hasShield(), true);
  p.consumeShield();
  assert.equal(p.hasShield(), false);
  assert.equal(p.isInvulnerable(), true);
  stepFrames(p, 80); // > 1.25s
  assert.equal(p.isInvulnerable(), false);
  p.dispose();
  console.log('PASS: shield and invulnerability');
}
