import * as THREE from 'three';
import { LaneIndex, ObstacleKind } from '../types/game';
import { LANE_INDICES, LANE_WIDTH, LaneSystem } from './LaneSystem';

export interface PooledObstacle {
  active: boolean;
  kind: ObstacleKind;
  lane: LaneIndex;
  group: THREE.Group;
  z: number;
  prevZ: number;
  baseX: number;
  phase: number;
  speedMult: number;
  box: THREE.Box3;
}

export interface SpawnedWaveInfo {
  z: number;
  patternName: string;
  blockedLanes: Map<LaneIndex, ObstacleKind>;
  safeLanes: LaneIndex[];
  openLanes: LaneIndex[];
}

export interface WavePlan {
  patternName: string;
  lanes: Record<LaneIndex, ObstacleKind | null>;
  safeLanes: LaneIndex[];
  openLanes: LaneIndex[];
  hasDrone: boolean;
  forcedAction: 'none' | 'jump' | 'slide';
}

export class ObstacleSpawner {
  public readonly container: THREE.Group;
  private readonly pools: Record<ObstacleKind, PooledObstacle[]> = {
    low_barrier: [],
    high_gate: [],
    tall_block: [],
    moving_drone: [],
  };
  private readonly activeList: PooledObstacle[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private nextSpawnZ = -48;
  private elapsedTime = 0;
  private previousSafeLanes: LaneIndex[] = [-1, 0, 1];
  private previousForcedAction: 'none' | 'jump' | 'slide' = 'none';

  private readonly minVec = new THREE.Vector3();
  private readonly maxVec = new THREE.Vector3();

  constructor() {
    this.container = new THREE.Group();
    this.initMaterialsAndPools();
  }

  private initMaterialsAndPools(): void {
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x161d31,
      roughness: 0.45,
      metalness: 0.72,
    });
    const hazardPinkMat = new THREE.MeshStandardMaterial({
      color: 0xff2a85,
      emissive: 0xff1f70,
      emissiveIntensity: 2.0,
      roughness: 0.25,
      metalness: 0.2,
    });
    const laserCyanMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x00f0ff,
      emissiveIntensity: 2.1,
      roughness: 0.2,
      metalness: 0.2,
    });
    const amberWarnMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xff5a1f,
      emissiveIntensity: 1.9,
      roughness: 0.25,
      metalness: 0.3,
    });
    const laserBeamMat = new THREE.MeshBasicMaterial({
      color: 0xff3366,
      transparent: true,
      opacity: 0.78,
    });

    const lowPylonGeo = new THREE.BoxGeometry(0.32, 1.05, 0.52);
    const lowBarGeo = new THREE.BoxGeometry(2.5, 0.34, 0.26);
    const lowCoreGeo = new THREE.BoxGeometry(2.3, 0.14, 0.34);

    const gatePillarGeo = new THREE.BoxGeometry(0.26, 3.0, 0.42);
    const gateHeaderGeo = new THREE.BoxGeometry(2.9, 0.45, 0.56);
    const gateLaserGeo = new THREE.BoxGeometry(2.4, 0.12, 0.12);
    const gateCurtainGeo = new THREE.BoxGeometry(2.35, 1.5, 0.08);

    const blockBodyGeo = new THREE.BoxGeometry(2.45, 2.55, 1.35);
    const blockCapGeo = new THREE.BoxGeometry(2.6, 0.24, 1.48);
    const blockStripGeo = new THREE.BoxGeometry(2.2, 0.16, 1.42);

    const droneHullGeo = new THREE.BoxGeometry(1.85, 0.68, 0.88);
    const dronePodGeo = new THREE.CylinderGeometry(0.24, 0.3, 0.5, 10);
    const droneEyeGeo = new THREE.BoxGeometry(1.15, 0.22, 0.94);

    this.disposables.push(
      darkMetalMat,
      hazardPinkMat,
      laserCyanMat,
      amberWarnMat,
      laserBeamMat,
      lowPylonGeo,
      lowBarGeo,
      lowCoreGeo,
      gatePillarGeo,
      gateHeaderGeo,
      gateLaserGeo,
      gateCurtainGeo,
      blockBodyGeo,
      blockCapGeo,
      blockStripGeo,
      droneHullGeo,
      dronePodGeo,
      droneEyeGeo
    );

    const buildLowBarrier = (): THREE.Group => {
      const g = new THREE.Group();
      const lPylon = new THREE.Mesh(lowPylonGeo, darkMetalMat);
      lPylon.position.set(-1.15, 0.525, 0);
      const rPylon = new THREE.Mesh(lowPylonGeo, darkMetalMat);
      rPylon.position.set(1.15, 0.525, 0);

      const bar = new THREE.Mesh(lowBarGeo, darkMetalMat);
      bar.position.set(0, 0.74, 0);
      const core = new THREE.Mesh(lowCoreGeo, amberWarnMat);
      core.position.set(0, 0.74, 0);
      const baseGlow = new THREE.Mesh(lowCoreGeo, hazardPinkMat);
      baseGlow.position.set(0, 0.22, 0);

      g.add(lPylon, rPylon, bar, core, baseGlow);
      return g;
    };

    const buildHighGate = (): THREE.Group => {
      const g = new THREE.Group();
      const lPillar = new THREE.Mesh(gatePillarGeo, darkMetalMat);
      lPillar.position.set(-1.32, 1.5, 0);
      const rPillar = new THREE.Mesh(gatePillarGeo, darkMetalMat);
      rPillar.position.set(1.32, 1.5, 0);

      const header = new THREE.Mesh(gateHeaderGeo, darkMetalMat);
      header.position.set(0, 2.82, 0);

      const bottomLaser = new THREE.Mesh(gateLaserGeo, hazardPinkMat);
      bottomLaser.position.set(0, 1.24, 0);

      const midLaser = new THREE.Mesh(gateLaserGeo, hazardPinkMat);
      midLaser.position.set(0, 1.85, 0);

      const curtain = new THREE.Mesh(gateCurtainGeo, laserBeamMat);
      curtain.position.set(0, 2.02, 0);

      const topTrim = new THREE.Mesh(gateLaserGeo, laserCyanMat);
      topTrim.position.set(0, 2.82, 0.28);

      g.add(lPillar, rPillar, header, bottomLaser, midLaser, curtain, topTrim);
      return g;
    };

    const buildTallBlock = (): THREE.Group => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(blockBodyGeo, darkMetalMat);
      body.position.set(0, 1.275, 0);

      const cap = new THREE.Mesh(blockCapGeo, darkMetalMat);
      cap.position.set(0, 2.55, 0);

      const stripTop = new THREE.Mesh(blockStripGeo, hazardPinkMat);
      stripTop.position.set(0, 2.1, 0);

      const stripMid = new THREE.Mesh(blockStripGeo, hazardPinkMat);
      stripMid.position.set(0, 1.2, 0);

      const stripLow = new THREE.Mesh(blockStripGeo, amberWarnMat);
      stripLow.position.set(0, 0.35, 0);

      g.add(body, cap, stripTop, stripMid, stripLow);
      return g;
    };

    const buildMovingDrone = (): THREE.Group => {
      const g = new THREE.Group();
      const hull = new THREE.Mesh(droneHullGeo, darkMetalMat);
      hull.position.set(0, 0.86, 0);

      const eye = new THREE.Mesh(droneEyeGeo, hazardPinkMat);
      eye.position.set(0, 0.86, 0);

      const lPod = new THREE.Mesh(dronePodGeo, laserCyanMat);
      lPod.position.set(-0.98, 0.82, 0);
      const rPod = new THREE.Mesh(dronePodGeo, laserCyanMat);
      rPod.position.set(0.98, 0.82, 0);

      g.add(hull, eye, lPod, rPod);
      return g;
    };

    const counts: Record<ObstacleKind, number> = {
      low_barrier: 24,
      high_gate: 24,
      tall_block: 18,
      moving_drone: 8,
    };

    (Object.keys(counts) as ObstacleKind[]).forEach((kind) => {
      for (let i = 0; i < counts[kind]; i++) {
        const group =
          kind === 'low_barrier'
            ? buildLowBarrier()
            : kind === 'high_gate'
            ? buildHighGate()
            : kind === 'tall_block'
            ? buildTallBlock()
            : buildMovingDrone();
        group.visible = false;
        this.container.add(group);
        this.pools[kind].push({
          active: false,
          kind,
          lane: 0,
          group,
          z: 0,
          prevZ: 0,
          baseX: 0,
          phase: 0,
          speedMult: 1,
          box: new THREE.Box3(),
        });
      }
    });
  }

  private acquire(kind: ObstacleKind): PooledObstacle | null {
    const pool = this.pools[kind];
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].active) {
        pool[i].active = true;
        pool[i].group.visible = true;
        this.activeList.push(pool[i]);
        return pool[i];
      }
    }
    return null;
  }

  private releaseAt(index: number): void {
    const item = this.activeList[index];
    item.active = false;
    item.group.visible = false;
    this.activeList.splice(index, 1);
  }

  public reset(): void {
    for (let i = this.activeList.length - 1; i >= 0; i--) {
      this.releaseAt(i);
    }
    this.nextSpawnZ = -48;
    this.elapsedTime = 0;
    this.previousSafeLanes = [-1, 0, 1];
    this.previousForcedAction = 'none';
  }

  public update(
    delta: number,
    speed: number,
    tier: number,
    waveSpacing: number,
    onWaveSpawned?: (wave: SpawnedWaveInfo) => void
  ): void {
    this.elapsedTime += delta;

    for (let i = this.activeList.length - 1; i >= 0; i--) {
      const obs = this.activeList[i];
      obs.prevZ = obs.z;
      obs.z += speed * delta;

      let x = obs.baseX;
      let yOffset = 0;

      if (obs.kind === 'moving_drone') {
        const osc = Math.sin(this.elapsedTime * 2.2 * obs.speedMult + obs.phase);
        x = osc * LANE_WIDTH;
        yOffset = Math.sin(this.elapsedTime * 5.0 + obs.phase) * 0.1;
      }

      obs.group.position.set(x, yOffset, obs.z);
      this.updateHitbox(obs, x, yOffset);

      if (obs.z > 14) {
        this.releaseAt(i);
      }
    }

    this.nextSpawnZ += speed * delta;
    while (this.nextSpawnZ > -145) {
      const spawnZ = this.nextSpawnZ;
      const wave = this.spawnProceduralWave(spawnZ, tier);
      if (onWaveSpawned) {
        onWaveSpawned(wave);
      }
      this.nextSpawnZ -= waveSpacing;
    }
  }

  private updateHitbox(obs: PooledObstacle, x: number, yOffset: number): void {
    // Swept Z bounds across [prevZ, z] prevent thin barriers from tunneling at top speed
    const zMin = Math.min(obs.prevZ, obs.z);
    const zMax = Math.max(obs.prevZ, obs.z);

    if (obs.kind === 'low_barrier') {
      this.minVec.set(x - 1.12, 0, zMin - 0.34);
      this.maxVec.set(x + 1.12, 1.02, zMax + 0.34);
    } else if (obs.kind === 'high_gate') {
      this.minVec.set(x - 1.18, 1.1, zMin - 0.32);
      this.maxVec.set(x + 1.18, 2.95, zMax + 0.32);
    } else if (obs.kind === 'tall_block') {
      this.minVec.set(x - 1.14, 0, zMin - 0.68);
      this.maxVec.set(x + 1.14, 2.55, zMax + 0.68);
    } else {
      this.minVec.set(x - 0.95, 0.35 + yOffset, zMin - 0.44);
      this.maxVec.set(x + 0.95, 1.38 + yOffset, zMax + 0.44);
    }
    obs.box.set(this.minVec, this.maxVec);
  }

  /**
   * Pure deterministic/RNG-backed pattern planner with strict avoidability &
   * cross-wave reachability guarantees. Shared directly with automated tests.
   */
  public static planWavePattern(
    tier: number,
    previousSafeLanes: LaneIndex[],
    previousForcedAction: 'none' | 'jump' | 'slide',
    rng: () => number = Math.random
  ): WavePlan {
    const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)];
    const shuffledLanes = (): LaneIndex[] =>
      [...LANE_INDICES].sort(() => rng() - 0.5);

    const buildFromLanes = (
      patternName: string,
      lanes: Record<LaneIndex, ObstacleKind | null>,
      hasDrone = false
    ): WavePlan => {
      const openLanes = LANE_INDICES.filter((l) => lanes[l] === null);
      const safeLanes = hasDrone
        ? ([-1, 1] as LaneIndex[])
        : LANE_INDICES.filter((l) => {
            const k = lanes[l];
            return k === null || k === 'low_barrier' || k === 'high_gate';
          });

      let forcedAction: 'none' | 'jump' | 'slide' = 'none';
      if (!hasDrone && openLanes.length === 0) {
        const hasJump = safeLanes.some((l) => lanes[l] === 'low_barrier');
        const hasSlide = safeLanes.some((l) => lanes[l] === 'high_gate');
        if (hasJump && !hasSlide) forcedAction = 'jump';
        else if (hasSlide && !hasJump) forcedAction = 'slide';
      }

      return { patternName, lanes, safeLanes, openLanes, hasDrone, forcedAction };
    };

    const isReachableAndFair = (plan: WavePlan): boolean => {
      if (plan.safeLanes.length === 0) return false;

      // Never stack all 3 tall_blocks
      const solidCount = LANE_INDICES.filter((l) => plan.lanes[l] === 'tall_block').length;
      if (solidCount >= 3) return false;

      // Drones never spawn alongside tall_blocks
      if (plan.hasDrone && solidCount > 0) return false;

      // Never force opposite full-track action immediately after a forced jump or slide
      if (
        previousForcedAction !== 'none' &&
        plan.forcedAction !== 'none' &&
        plan.forcedAction !== previousForcedAction
      ) {
        return false;
      }

      // Cross-wave reachability: at least one safe lane must be within 1 lane step of previousSafeLanes
      return plan.safeLanes.some((safe) =>
        previousSafeLanes.some((prev) => Math.abs(safe - prev) <= 1)
      );
    };

    // Try up to 12 pattern rolls; fall back to a guaranteed 1-lane slalom if needed
    for (let attempt = 0; attempt < 12; attempt++) {
      const lanes: Record<LaneIndex, ObstacleKind | null> = { '-1': null, '0': null, '1': null };
      const order = shuffledLanes();
      let candidate: WavePlan;

      if (tier === 0) {
        const mode = rng();
        if (mode < 0.6) {
          lanes[order[0]] = pick(['low_barrier', 'high_gate', 'tall_block']);
          candidate = buildFromLanes('tier0_single', lanes);
        } else {
          lanes[order[0]] = 'tall_block';
          lanes[order[1]] = pick(['low_barrier', 'high_gate']);
          candidate = buildFromLanes('tier0_gentle_pair', lanes);
        }
      } else if (tier === 1) {
        const mode = rng();
        if (mode < 0.18) {
          lanes[0] = 'moving_drone';
          candidate = buildFromLanes('tier1_patrol_drone', lanes, true);
        } else if (mode < 0.52) {
          lanes[order[0]] = 'tall_block';
          lanes[order[1]] = 'tall_block';
          candidate = buildFromLanes('tier1_slalom_corridor', lanes);
        } else if (mode < 0.78) {
          lanes[order[0]] = 'tall_block';
          lanes[order[1]] = pick(['low_barrier', 'high_gate']);
          candidate = buildFromLanes('tier1_block_plus_action', lanes);
        } else {
          lanes[order[0]] = pick(['low_barrier', 'high_gate']);
          lanes[order[1]] = pick(['low_barrier', 'high_gate']);
          candidate = buildFromLanes('tier1_dual_action', lanes);
        }
      } else if (tier === 2) {
        const mode = rng();
        if (mode < 0.2) {
          lanes[0] = 'moving_drone';
          candidate = buildFromLanes('tier2_patrol_drone', lanes, true);
        } else if (mode < 0.45) {
          lanes[order[0]] = 'tall_block';
          lanes[order[1]] = 'tall_block';
          lanes[order[2]] = 'low_barrier';
          candidate = buildFromLanes('tier2_triple_hurdle', lanes);
        } else if (mode < 0.7) {
          lanes[order[0]] = 'tall_block';
          lanes[order[1]] = 'tall_block';
          lanes[order[2]] = 'high_gate';
          candidate = buildFromLanes('tier2_triple_laser', lanes);
        } else if (mode < 0.88) {
          lanes[order[0]] = 'tall_block';
          lanes[order[1]] = 'low_barrier';
          lanes[order[2]] = 'high_gate';
          candidate = buildFromLanes('tier2_mixed_gauntlet', lanes);
        } else {
          lanes[order[0]] = 'tall_block';
          lanes[order[1]] = 'tall_block';
          candidate = buildFromLanes('tier2_slalom_corridor', lanes);
        }
      } else {
        // Tier 3 & Tier 4 (Hypergrid / Overdrive)
        const mode = rng();
        if (mode < 0.22) {
          lanes[0] = 'moving_drone';
          candidate = buildFromLanes('tier3_fast_drone', lanes, true);
        } else if (mode < 0.38) {
          lanes[-1] = 'high_gate';
          lanes[0] = 'high_gate';
          lanes[1] = 'high_gate';
          candidate = buildFromLanes('tier3_full_laser_wall', lanes);
        } else if (mode < 0.54) {
          lanes[-1] = 'low_barrier';
          lanes[0] = 'low_barrier';
          lanes[1] = 'low_barrier';
          candidate = buildFromLanes('tier3_full_barrier_wall', lanes);
        } else if (mode < 0.72) {
          lanes[order[0]] = 'tall_block';
          lanes[order[1]] = 'tall_block';
          lanes[order[2]] = pick(['low_barrier', 'high_gate']);
          candidate = buildFromLanes('tier3_precision_gate', lanes);
        } else if (mode < 0.88) {
          lanes[order[0]] = 'high_gate';
          lanes[order[1]] = 'high_gate';
          lanes[order[2]] = 'low_barrier';
          candidate = buildFromLanes('tier3_split_action_wall', lanes);
        } else {
          lanes[order[0]] = 'tall_block';
          lanes[order[1]] = 'low_barrier';
          lanes[order[2]] = 'high_gate';
          candidate = buildFromLanes('tier3_mixed_gauntlet', lanes);
        }
      }

      if (isReachableAndFair(candidate)) {
        return candidate;
      }
    }

    // Guaranteed safe fallback: keep center or previous reachable lane open
    const fallbackOpen = previousSafeLanes[0] ?? 0;
    const fallbackLanes: Record<LaneIndex, ObstacleKind | null> = { '-1': null, '0': null, '1': null };
    LANE_INDICES.forEach((l) => {
      if (l !== fallbackOpen) {
        fallbackLanes[l] = 'tall_block';
      }
    });
    return buildFromLanes('safe_fallback_corridor', fallbackLanes);
  }

  private spawnProceduralWave(z: number, tier: number): SpawnedWaveInfo {
    const plan = ObstacleSpawner.planWavePattern(
      tier,
      this.previousSafeLanes,
      this.previousForcedAction
    );

    const blockedLanes = new Map<LaneIndex, ObstacleKind>();

    if (plan.hasDrone) {
      const drone = this.acquire('moving_drone');
      if (drone) {
        drone.lane = 0;
        drone.baseX = 0;
        drone.z = z;
        drone.prevZ = z;
        drone.phase = Math.random() * Math.PI * 2;
        drone.speedMult = 1 + Math.min(0.45, tier * 0.11);
        drone.group.position.set(0, 0, z);
        this.updateHitbox(drone, 0, 0);
        blockedLanes.set(0, 'moving_drone');
      }
    } else {
      LANE_INDICES.forEach((lane) => {
        const kind = plan.lanes[lane];
        if (kind) {
          this.placeObstacle(kind, lane, z);
          blockedLanes.set(lane, kind);
        }
      });
    }

    this.previousSafeLanes = plan.safeLanes;
    this.previousForcedAction = plan.forcedAction;

    return {
      z,
      patternName: plan.patternName,
      blockedLanes,
      safeLanes: plan.safeLanes,
      openLanes: plan.openLanes,
    };
  }

  private placeObstacle(kind: ObstacleKind, lane: LaneIndex, z: number): void {
    const obs = this.acquire(kind);
    if (!obs) return;
    obs.lane = lane;
    obs.baseX = LaneSystem.getLaneX(lane);
    obs.z = z;
    obs.prevZ = z;
    obs.group.position.set(obs.baseX, 0, z);
    this.updateHitbox(obs, obs.baseX, 0);
  }

  public getActiveObstacles(): readonly PooledObstacle[] {
    return this.activeList;
  }

  public dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}
