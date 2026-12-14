import * as THREE from 'three';
import { LaneIndex, PowerUpKind } from '../types/game';
import { LaneSystem } from './LaneSystem';
import { SpawnedWaveInfo } from './ObstacleSpawner';

export interface PooledOrb {
  active: boolean;
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  baseY: number;
  phase: number;
}

export interface PooledPowerUp {
  active: boolean;
  kind: PowerUpKind;
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  phase: number;
}

export class CollectibleSpawner {
  public readonly container: THREE.Group;
  private readonly orbPool: PooledOrb[] = [];
  private readonly activeOrbs: PooledOrb[] = [];
  private readonly powerUpPool: PooledPowerUp[] = [];
  private readonly activePowerUps: PooledPowerUp[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private elapsedTime = 0;
  private wavesSinceLastPowerUp = 0;
  private powerUpBag: PowerUpKind[] = [];
  private lastSpawnedLane: LaneIndex = 0;

  constructor() {
    this.container = new THREE.Group();
    this.initPools();
    this.refillPowerUpBag();
  }

  private refillPowerUpBag(): void {
    const kinds: PowerUpKind[] = ['shield', 'magnet', 'multiplier'];
    for (let i = kinds.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = kinds[i];
      kinds[i] = kinds[j];
      kinds[j] = tmp;
    }
    this.powerUpBag = kinds;
  }

  private nextPowerUpKind(): PowerUpKind {
    if (this.powerUpBag.length === 0) {
      this.refillPowerUpBag();
    }
    return this.powerUpBag.pop()!;
  }

  private initPools(): void {
    // 1. Glowing Yellow Energy Orbs
    const orbGeo = new THREE.OctahedronGeometry(0.32, 1);
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.3,
      roughness: 0.15,
      metalness: 0.35,
    });
    this.disposables.push(orbGeo, orbMat);

    for (let i = 0; i < 75; i++) {
      const mesh = new THREE.Mesh(orbGeo, orbMat);
      mesh.visible = false;
      this.container.add(mesh);
      this.orbPool.push({
        active: false,
        mesh,
        x: 0,
        y: 0.9,
        z: 0,
        baseY: 0.9,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // 2. Three Power-Ups: Shield (Cyan), Magnet (Pink), 2x Multiplier (Purple)
    const coreGeo = new THREE.OctahedronGeometry(0.42, 0);
    const ringGeo = new THREE.TorusGeometry(0.62, 0.06, 8, 24);
    this.disposables.push(coreGeo, ringGeo);

    const configs: Array<{ kind: PowerUpKind; color: number; emissive: number }> = [
      { kind: 'shield', color: 0x06b6d4, emissive: 0x00f0ff },
      { kind: 'magnet', color: 0xec4899, emissive: 0xff2a85 },
      { kind: 'multiplier', color: 0xa855f7, emissive: 0xc026d3 },
    ];

    configs.forEach(({ kind, color, emissive }) => {
      const coreMat = new THREE.MeshStandardMaterial({
        color,
        emissive,
        emissiveIntensity: 2.2,
        roughness: 0.2,
        metalness: 0.5,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: emissive,
      });
      this.disposables.push(coreMat, ringMat);

      for (let i = 0; i < 3; i++) {
        const group = new THREE.Group();
        const core = new THREE.Mesh(coreGeo, coreMat);
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI / 3;
        group.add(core, ring);
        group.visible = false;
        this.container.add(group);

        this.powerUpPool.push({
          active: false,
          kind,
          group,
          x: 0,
          y: 1.1,
          z: 0,
          phase: Math.random() * Math.PI * 2,
        });
      }
    });
  }

  private spawnOrb(x: number, y: number, z: number): void {
    for (let i = 0; i < this.orbPool.length; i++) {
      const orb = this.orbPool[i];
      if (!orb.active) {
        orb.active = true;
        orb.x = x;
        orb.baseY = y;
        orb.y = y;
        orb.z = z;
        orb.mesh.position.set(x, y, z);
        orb.mesh.visible = true;
        this.activeOrbs.push(orb);
        return;
      }
    }
  }

  private spawnPowerUp(kind: PowerUpKind, x: number, z: number): void {
    for (let i = 0; i < this.powerUpPool.length; i++) {
      const pu = this.powerUpPool[i];
      if (!pu.active && pu.kind === kind) {
        pu.active = true;
        pu.x = x;
        pu.y = 1.15;
        pu.z = z;
        pu.group.position.set(x, pu.y, z);
        pu.group.visible = true;
        this.activePowerUps.push(pu);
        return;
      }
    }
  }

  public spawnForWave(wave: SpawnedWaveInfo): void {
    this.wavesSinceLastPowerUp += 1;
    if (wave.safeLanes.length === 0) return;

    // Prefer open lanes reachable from the previous collectible lane to reward sustained streaks
    const candidateLanes = wave.openLanes.length > 0 ? wave.openLanes : wave.safeLanes;
    const reachable = candidateLanes.filter((l) => Math.abs(l - this.lastSpawnedLane) <= 1);
    const pool = reachable.length > 0 ? reachable : candidateLanes;
    const chosenLane = pool[Math.floor(Math.random() * pool.length)];
    this.lastSpawnedLane = chosenLane;

    const laneX = LaneSystem.getLaneX(chosenLane);
    const obstacleInLane = wave.blockedLanes.get(chosenLane);

    // Every 6th wave, spawn a balanced power-up from the shuffled bag (even on full-track Tier 3/4 waves)
    if (this.wavesSinceLastPowerUp >= 6) {
      this.wavesSinceLastPowerUp = 0;
      const kind = this.nextPowerUpKind();
      const powerUpZ = obstacleInLane ? wave.z - 7.5 : wave.z - 5;
      this.spawnPowerUp(kind, laneX, powerUpZ);

      if (obstacleInLane === 'low_barrier') {
        this.spawnOrb(laneX, 1.5, wave.z + 2.4);
        this.spawnOrb(laneX, 2.35, wave.z);
      } else if (obstacleInLane === 'high_gate') {
        this.spawnOrb(laneX, 0.48, wave.z + 2.2);
        this.spawnOrb(laneX, 0.48, wave.z);
      } else {
        this.spawnOrb(laneX, 0.9, wave.z + 2);
        this.spawnOrb(laneX, 0.9, wave.z - 1.2);
      }
      return;
    }

    if (obstacleInLane === 'low_barrier') {
      this.spawnOrb(laneX, 1.5, wave.z + 2.4);
      this.spawnOrb(laneX, 2.35, wave.z);
      this.spawnOrb(laneX, 1.5, wave.z - 2.4);
    } else if (obstacleInLane === 'high_gate') {
      this.spawnOrb(laneX, 0.48, wave.z + 2.2);
      this.spawnOrb(laneX, 0.48, wave.z);
      this.spawnOrb(laneX, 0.48, wave.z - 2.2);
    } else {
      for (let i = 0; i < 4; i++) {
        this.spawnOrb(laneX, 0.9, wave.z + 3 - i * 2.6);
      }
    }
  }

  public releaseOrb(index: number): void {
    const orb = this.activeOrbs[index];
    orb.active = false;
    orb.mesh.visible = false;
    this.activeOrbs.splice(index, 1);
  }

  public releasePowerUp(index: number): void {
    const pu = this.activePowerUps[index];
    pu.active = false;
    pu.group.visible = false;
    this.activePowerUps.splice(index, 1);
  }

  public reset(): void {
    for (let i = this.activeOrbs.length - 1; i >= 0; i--) {
      this.releaseOrb(i);
    }
    for (let i = this.activePowerUps.length - 1; i >= 0; i--) {
      this.releasePowerUp(i);
    }
    this.elapsedTime = 0;
    this.wavesSinceLastPowerUp = 0;
    this.lastSpawnedLane = 0;
    this.refillPowerUpBag();
  }

  public update(delta: number, speed: number, playerPos: THREE.Vector3, magnetActive: boolean): void {
    this.elapsedTime += delta;

    for (let i = this.activeOrbs.length - 1; i >= 0; i--) {
      const orb = this.activeOrbs[i];
      orb.z += speed * delta;

      if (magnetActive && orb.z > -24 && orb.z < 3) {
        const dx = playerPos.x - orb.x;
        const dy = (playerPos.y + 0.95) - orb.y;
        const dz = playerPos.z - orb.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < 200) {
          const pull = Math.min(1, delta * 12);
          orb.x += dx * pull;
          orb.y += dy * pull;
          orb.z += dz * pull;
        } else {
          orb.y = orb.baseY + Math.sin(this.elapsedTime * 4 + orb.phase) * 0.12;
        }
      } else {
        orb.y = orb.baseY + Math.sin(this.elapsedTime * 4 + orb.phase) * 0.12;
      }

      orb.mesh.position.set(orb.x, orb.y, orb.z);
      orb.mesh.rotation.y += delta * 3.2;

      if (orb.z > 10) {
        this.releaseOrb(i);
      }
    }

    for (let i = this.activePowerUps.length - 1; i >= 0; i--) {
      const pu = this.activePowerUps[i];
      pu.z += speed * delta;
      pu.y = 1.15 + Math.sin(this.elapsedTime * 3.5 + pu.phase) * 0.16;
      pu.group.position.set(pu.x, pu.y, pu.z);
      pu.group.rotation.y += delta * 2.6;
      pu.group.children[1].rotation.z += delta * 3.1;

      if (pu.z > 10) {
        this.releasePowerUp(i);
      }
    }
  }

  public getActiveOrbs(): PooledOrb[] {
    return this.activeOrbs;
  }

  public getActivePowerUps(): PooledPowerUp[] {
    return this.activePowerUps;
  }

  public dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}
