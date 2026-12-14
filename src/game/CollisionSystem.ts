import * as THREE from 'three';
import { PowerUpKind } from '../types/game';
import { CollectibleSpawner } from './CollectibleSpawner';
import { ObstacleSpawner } from './ObstacleSpawner';
import { PlayerController } from './PlayerController';

export interface CollisionEvents {
  orbsCollected: Array<{ x: number; y: number; z: number }>;
  powerUpsCollected: Array<{ kind: PowerUpKind; x: number; y: number; z: number }>;
  shieldBroken: boolean;
  fatalCrash: boolean;
}

export class CollisionSystem {
  public check(
    player: PlayerController,
    obstacles: ObstacleSpawner,
    collectibles: CollectibleSpawner
  ): CollisionEvents {
    const events: CollisionEvents = {
      orbsCollected: [],
      powerUpsCollected: [],
      shieldBroken: false,
      fatalCrash: false,
    };

    const playerBox = player.getBoundingBox();
    const pPos = player.getPosition();
    const pCenterY = (playerBox.min.y + playerBox.max.y) * 0.5;

    // 1. Check Collectibles (Orbs)
    const orbs = collectibles.getActiveOrbs();
    for (let i = orbs.length - 1; i >= 0; i--) {
      const orb = orbs[i];
      if (orb.z < -2.2 || orb.z > 2.2) continue;

      const dx = orb.x - pPos.x;
      const dy = orb.y - pCenterY;
      const dz = orb.z - pPos.z;
      const radius = player.isSliding() ? 1.25 : 1.18;

      if (dx * dx + dy * dy + dz * dz <= radius * radius) {
        events.orbsCollected.push({ x: orb.x, y: orb.y, z: orb.z });
        collectibles.releaseOrb(i);
      }
    }

    // 2. Check Power-Ups
    const powerUps = collectibles.getActivePowerUps();
    for (let i = powerUps.length - 1; i >= 0; i--) {
      const pu = powerUps[i];
      if (pu.z < -2.2 || pu.z > 2.2) continue;

      const dx = pu.x - pPos.x;
      const dy = pu.y - pCenterY;
      const dz = pu.z - pPos.z;
      if (dx * dx + dy * dy + dz * dz <= 1.35 * 1.35) {
        events.powerUpsCollected.push({ kind: pu.kind, x: pu.x, y: pu.y, z: pu.z });
        collectibles.releasePowerUp(i);
      }
    }

    // 3. Check Obstacles (skip if currently invulnerable from shield break)
    if (!player.isInvulnerable()) {
      const activeObstacles = obstacles.getActiveObstacles();
      for (let i = 0; i < activeObstacles.length; i++) {
        const obs = activeObstacles[i];
        // Quick swept Z broad-phase reject
        if (obs.prevZ > 2.6 || obs.z < -2.6) continue;

        if (playerBox.intersectsBox(obs.box)) {
          if (player.hasShield()) {
            player.consumeShield();
            events.shieldBroken = true;
          } else {
            events.fatalCrash = true;
          }
          break;
        }
      }
    }

    return events;
  }
}
