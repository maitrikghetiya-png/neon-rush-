import assert from 'node:assert/strict';
import * as THREE from 'three';
import { InputAction } from '../types/game';
import { CollectibleSpawner } from './CollectibleSpawner';
import { CollisionSystem } from './CollisionSystem';
import { DifficultyManager } from './DifficultyManager';
import { InputManager } from './InputManager';
import { LANE_WIDTH } from './LaneSystem';
import { ObstacleSpawner } from './ObstacleSpawner';
import { PlayerController } from './PlayerController';
import { ScoreManager } from './ScoreManager';

// Minimal DOM event shims for headless InputManager verification
class MockElement {
  private listeners = new Map<string, Array<(e: unknown) => void>>();
  public addEventListener(type: string, cb: (e: unknown) => void) {
    const arr = this.listeners.get(type) ?? [];
    arr.push(cb);
    this.listeners.set(type, arr);
  }
  public removeEventListener(type: string, cb: (e: unknown) => void) {
    const arr = this.listeners.get(type) ?? [];
    this.listeners.set(
      type,
      arr.filter((fn) => fn !== cb)
    );
  }
  public dispatch(type: string, event: Record<string, unknown>) {
    for (const cb of this.listeners.get(type) ?? []) {
      cb(event);
    }
  }
}

function makeKeyEvent(code: string, repeat = false) {
  let prevented = false;
  return {
    code,
    repeat,
    target: null,
    preventDefault: () => {
      prevented = true;
    },
    wasPrevented: () => prevented,
  };
}

// 1. Keyboard & Mobile Touch Controls Audit
{
  const actions: InputAction[] = [];
  let gameplayActive = true;
  let modalOpen = false;
  let modalClosedCount = 0;

  const mockWindow = new MockElement();
  const mockCanvas = new MockElement();

  const origWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = mockWindow;

  try {
    const input = new InputManager((a) => actions.push(a), {
      isGameplayActive: () => gameplayActive,
      isModalOpen: () => modalOpen,
      onCloseModal: () => {
        modalClosedCount += 1;
        modalOpen = false;
      },
    });
    input.attach(mockCanvas as unknown as HTMLElement);

    // All keyboard bindings
    const bindings: Array<[string, InputAction]> = [
      ['ArrowLeft', 'left'],
      ['KeyA', 'left'],
      ['ArrowRight', 'right'],
      ['KeyD', 'right'],
      ['Space', 'jump'],
      ['KeyW', 'jump'],
      ['ArrowUp', 'jump'],
      ['KeyS', 'slide'],
      ['ArrowDown', 'slide'],
      ['Escape', 'pause'],
      ['KeyP', 'pause'],
    ];

    for (const [code, expected] of bindings) {
      const ev = makeKeyEvent(code);
      mockWindow.dispatch('keydown', ev);
      assert.equal(actions[actions.length - 1], expected);
      assert.equal(ev.wasPrevented(), true);
    }

    // Key repeat must be ignored
    const countBeforeRepeat = actions.length;
    mockWindow.dispatch('keydown', makeKeyEvent('Space', true));
    assert.equal(actions.length, countBeforeRepeat);

    // Non-gameplay status must NOT swallow Space (button accessibility), while P still toggles pause
    gameplayActive = false;
    const spaceMenuEv = makeKeyEvent('Space');
    mockWindow.dispatch('keydown', spaceMenuEv);
    assert.equal(actions.length, countBeforeRepeat);
    assert.equal(spaceMenuEv.wasPrevented(), false);

    // Modal Escape must close modal without triggering pause
    modalOpen = true;
    const modalEscEv = makeKeyEvent('Escape');
    mockWindow.dispatch('keydown', modalEscEv);
    assert.equal(modalClosedCount, 1);
    assert.equal(modalOpen, false);
    assert.equal(actions.length, countBeforeRepeat);

    // Mobile swipe gestures + multi-touch isolation + sensitivity
    gameplayActive = true;
    actions.length = 0;
    const swipe = (dx: number, dy: number) => {
      mockCanvas.dispatch('touchstart', {
        touches: [{ identifier: 1, clientX: 200, clientY: 200 }],
        changedTouches: [{ identifier: 1, clientX: 200, clientY: 200 }],
        preventDefault: () => {},
      });
      // Second finger ignored
      mockCanvas.dispatch('touchstart', {
        touches: [
          { identifier: 1, clientX: 200, clientY: 200 },
          { identifier: 2, clientX: 50, clientY: 50 },
        ],
        changedTouches: [{ identifier: 2, clientX: 50, clientY: 50 }],
        preventDefault: () => {},
      });
      mockCanvas.dispatch('touchmove', {
        touches: [
          { identifier: 2, clientX: 500, clientY: 50 },
          { identifier: 1, clientX: 200 + dx, clientY: 200 + dy },
        ],
        preventDefault: () => {},
      });
      mockCanvas.dispatch('touchend', {
        changedTouches: [{ identifier: 1, clientX: 200 + dx, clientY: 200 + dy }],
        preventDefault: () => {},
      });
    };

    swipe(-60, 0);
    swipe(60, 0);
    swipe(0, -60);
    swipe(0, 60);
    assert.deepEqual(actions, ['left', 'right', 'jump', 'slide']);

    // Sensitivity check: 0.5x requires >68px swipe, 1.5x triggers at 26px
    actions.length = 0;
    input.setSensitivity(0.5);
    swipe(50, 0);
    assert.equal(actions.length, 0);
    input.setSensitivity(1.5);
    swipe(30, 0);
    assert.deepEqual(actions, ['right']);

    input.detach();
  } finally {
    if (origWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = origWindow;
    }
  }
}

// 2. Jump, Slide, Shield & Anti-Tunneling Collision Audit
{
  const player = new PlayerController();
  const obstacles = new ObstacleSpawner();
  const collectibles = new CollectibleSpawner();
  const collision = new CollisionSystem();

  // Helper to place a specific obstacle directly via private pool/update path using reset + manual step
  const placeAndAdvance = (
    kind: 'low_barrier' | 'high_gate',
    lane: -1 | 0 | 1,
    startZ: number,
    speed: number,
    dt: number,
    steps: number
  ) => {
    const internal = obstacles as unknown as {
      acquire: (k: 'low_barrier' | 'high_gate') => {
        lane: number;
        baseX: number;
        z: number;
        prevZ: number;
        group: THREE.Group;
      } | null;
      updateHitbox: (obs: unknown, x: number, y: number) => void;
    };
    const obs = internal.acquire(kind);
    assert.ok(obs, `Failed to acquire ${kind}`);
    obs.lane = lane;
    obs.baseX = lane * LANE_WIDTH;
    obs.z = startZ;
    obs.prevZ = startZ;
    internal.updateHitbox(obs, obs.baseX, 0);

    let crashed = false;
    let shieldBroke = false;
    for (let i = 0; i < steps; i++) {
      player.update(dt, speed);
      obstacles.update(dt, speed, 0, 40);
      const ev = collision.check(player, obstacles, collectibles);
      if (ev.fatalCrash) crashed = true;
      if (ev.shieldBroken) shieldBroke = true;
    }
    return { crashed, shieldBroke };
  };

  // A: Standing still hits low_barrier even at max speed 52 m/s & max delta 0.05s (anti-tunneling!)
  player.reset();
  obstacles.reset();
  const tunnelLow = placeAndAdvance('low_barrier', 0, -1.2, 52, 0.05, 2);
  assert.equal(tunnelLow.crashed, true, 'Max-speed low_barrier must never tunnel past standing player');

  // B: Standing still hits high_gate even at max speed 52 m/s & max delta 0.05s
  player.reset();
  obstacles.reset();
  const tunnelHigh = placeAndAdvance('high_gate', 0, -1.2, 52, 0.05, 2);
  assert.equal(tunnelHigh.crashed, true, 'Max-speed high_gate must never tunnel past standing player');

  // C: Jumping cleanly clears low_barrier
  player.reset();
  obstacles.reset();
  assert.equal(player.jump(), true);
  const jumpLow = placeAndAdvance('low_barrier', 0, -6.5, 28, 1 / 60, 20);
  assert.equal(jumpLow.crashed, false, 'Jumping player must clear low_barrier');

  // D: Sliding cleanly clears high_gate
  player.reset();
  obstacles.reset();
  assert.equal(player.slide(), true);
  const slideHigh = placeAndAdvance('high_gate', 0, -6.5, 28, 1 / 60, 20);
  assert.equal(slideHigh.crashed, false, 'Sliding player must clear high_gate');

  // E: Shield absorbs crash and grants invulnerability
  player.reset();
  obstacles.reset();
  player.activateShield();
  const shieldHit = placeAndAdvance('low_barrier', 0, -1.2, 52, 0.05, 2);
  assert.equal(shieldHit.shieldBroke, true);
  assert.equal(shieldHit.crashed, false);
  assert.equal(player.hasShield(), false);
  assert.equal(player.isInvulnerable(), true);

  player.dispose();
  obstacles.dispose();
  collectibles.dispose();
}

// 3. Tier 3/4 Power-Up Distribution & Pool Capacity Memory Audit
{
  const obstacles = new ObstacleSpawner();
  const collectibles = new CollectibleSpawner();
  const difficulty = new DifficultyManager();

  // Advance difficulty into Tier 4 (>1600m)
  for (let i = 0; i < 600; i++) {
    difficulty.update(0.1);
  }
  assert.equal(difficulty.getTier(), 4);

  const spawnedKinds = new Set<string>();
  let maxActiveObstacles = 0;
  let maxActiveOrbs = 0;
  let maxActivePowerUps = 0;

  // Simulate 500 frames of Tier 4 spawning & recycling (~300+ waves)
  for (let frame = 0; frame < 500; frame++) {
    obstacles.update(
      0.05,
      DifficultyManager.MAX_SPEED,
      4,
      difficulty.getWaveSpacing(),
      (wave) => collectibles.spawnForWave(wave)
    );
    collectibles.update(0.05, DifficultyManager.MAX_SPEED, new THREE.Vector3(0, 0, 0), false);

    maxActiveObstacles = Math.max(maxActiveObstacles, obstacles.getActiveObstacles().length);
    maxActiveOrbs = Math.max(maxActiveOrbs, collectibles.getActiveOrbs().length);
    for (const pu of collectibles.getActivePowerUps()) {
      spawnedKinds.add(pu.kind);
    }
    maxActivePowerUps = Math.max(maxActivePowerUps, collectibles.getActivePowerUps().length);
  }

  assert.equal(spawnedKinds.has('shield'), true, 'Shield must spawn in Tier 4');
  assert.equal(spawnedKinds.has('magnet'), true, 'Magnet must spawn in Tier 4');
  assert.equal(spawnedKinds.has('multiplier'), true, 'Multiplier must spawn in Tier 4');
  assert.ok(maxActiveObstacles <= 24, `Active obstacle pool should stay bounded, saw ${maxActiveObstacles}`);
  assert.ok(maxActiveOrbs <= 45, `Active orb pool should stay bounded, saw ${maxActiveOrbs}`);
  assert.ok(maxActivePowerUps <= 4, `Active powerup pool should stay bounded, saw ${maxActivePowerUps}`);

  // Verify ScoreManager streak + magnet orb collection
  const score = new ScoreManager();
  score.activateMultiplier(10);
  const { pointsAwarded } = score.addOrb();
  assert.equal(pointsAwarded, 50);

  obstacles.dispose();
  collectibles.dispose();
}

console.log('Full codebase audit tests passed (keyboard, touch, collision anti-tunneling, Tier 4 power-ups, bounded pools).');
