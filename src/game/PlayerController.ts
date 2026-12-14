import * as THREE from 'three';
import { LaneIndex } from '../types/game';
import { LANE_WIDTH, LaneSystem } from './LaneSystem';

export interface PlayerUpdateResult {
  landed: boolean;
  impactSpeed: number;
  bufferedJumpTriggered: boolean;
}

export class PlayerController {
  public readonly root: THREE.Group;
  private readonly rig: THREE.Group;
  private readonly torso: THREE.Group;
  private readonly head: THREE.Group;
  private readonly leftArm: THREE.Group;
  private readonly rightArm: THREE.Group;
  private readonly leftLeg: THREE.Group;
  private readonly rightLeg: THREE.Group;
  private readonly shieldMesh: THREE.Mesh;
  private readonly contactShadow: THREE.Mesh;

  private lane: LaneIndex = 0;
  private targetX = 0;
  private currentX = 0;
  private y = 0;
  private vy = 0;
  private isGrounded = true;

  private slideTimer = 0;
  private queuedSlide = false;
  private jumpBufferTimer = 0;

  private runPhase = 0;
  private rigOffsetY = 0;
  private squashAmount = 0; // > 0 = landing squash, < 0 = jump stretch
  private invulnerableTimer = 0;
  private shieldActive = false;
  private magnetTimer = 0;

  private readonly jumpVelocity = 15.2;
  private readonly gravity = -42;
  private readonly fastFallVelocity = -28;
  private readonly slideDuration = 0.72;
  private readonly jumpBufferWindow = 0.11;

  private readonly boundingBox = new THREE.Box3();
  private readonly minVec = new THREE.Vector3();
  private readonly maxVec = new THREE.Vector3();

  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    this.root = new THREE.Group();
    this.rig = new THREE.Group();
    this.root.add(this.rig);

    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x11172a,
      roughness: 0.42,
      metalness: 0.65,
    });
    const underSuitMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.78,
      metalness: 0.15,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.2,
      metalness: 0.9,
    });
    const cyanGlowMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x00f0ff,
      emissiveIntensity: 2.2,
      roughness: 0.2,
      metalness: 0.3,
    });
    const accentGlowMat = new THREE.MeshStandardMaterial({
      color: 0xec4899,
      emissive: 0xff2a85,
      emissiveIntensity: 1.8,
      roughness: 0.25,
      metalness: 0.3,
    });

    this.disposables.push(armorMat, underSuitMat, chromeMat, cyanGlowMat, accentGlowMat);

    // 1. Torso & Spine Core
    this.torso = new THREE.Group();
    this.torso.position.set(0, 0.94, 0);
    this.rig.add(this.torso);

    const chestGeo = new THREE.BoxGeometry(0.54, 0.56, 0.3);
    const chestMesh = new THREE.Mesh(chestGeo, armorMat);
    chestMesh.position.y = 0.22;
    chestMesh.castShadow = true;
    this.torso.add(chestMesh);

    const waistGeo = new THREE.BoxGeometry(0.42, 0.2, 0.24);
    const waistMesh = new THREE.Mesh(waistGeo, underSuitMat);
    waistMesh.position.y = -0.06;
    this.torso.add(waistMesh);

    const spineGeo = new THREE.BoxGeometry(0.11, 0.44, 0.08);
    const spineMesh = new THREE.Mesh(spineGeo, cyanGlowMat);
    spineMesh.position.set(0, 0.22, 0.14);
    this.torso.add(spineMesh);

    const pauldronGeo = new THREE.BoxGeometry(0.2, 0.14, 0.34);
    const leftPauldron = new THREE.Mesh(pauldronGeo, chromeMat);
    leftPauldron.position.set(-0.34, 0.44, 0);
    leftPauldron.rotation.z = 0.18;
    const rightPauldron = new THREE.Mesh(pauldronGeo, chromeMat);
    rightPauldron.position.set(0.34, 0.44, 0);
    rightPauldron.rotation.z = -0.18;
    this.torso.add(leftPauldron, rightPauldron);

    // 2. Cyber Helmet + Visor + Aero Fins
    this.head = new THREE.Group();
    this.head.position.set(0, 0.62, 0);
    this.torso.add(this.head);

    const helmetGeo = new THREE.BoxGeometry(0.34, 0.34, 0.38);
    const helmetMesh = new THREE.Mesh(helmetGeo, armorMat);
    helmetMesh.position.y = 0.14;
    helmetMesh.castShadow = true;
    this.head.add(helmetMesh);

    const visorGeo = new THREE.BoxGeometry(0.36, 0.1, 0.26);
    const visorMesh = new THREE.Mesh(visorGeo, cyanGlowMat);
    visorMesh.position.set(0, 0.16, -0.08);
    this.head.add(visorMesh);

    const finGeo = new THREE.BoxGeometry(0.04, 0.14, 0.2);
    const leftFin = new THREE.Mesh(finGeo, accentGlowMat);
    leftFin.position.set(-0.15, 0.3, 0.12);
    leftFin.rotation.x = -0.35;
    const rightFin = new THREE.Mesh(finGeo, accentGlowMat);
    rightFin.position.set(0.15, 0.3, 0.12);
    rightFin.rotation.x = -0.35;
    this.head.add(leftFin, rightFin);

    // 3. Articulated Arms
    const armGeo = new THREE.BoxGeometry(0.14, 0.46, 0.15);
    const cuffGeo = new THREE.BoxGeometry(0.16, 0.08, 0.17);

    this.leftArm = new THREE.Group();
    this.leftArm.position.set(-0.37, 0.42, 0);
    const lArmMesh = new THREE.Mesh(armGeo, underSuitMat);
    lArmMesh.position.y = -0.2;
    const lCuff = new THREE.Mesh(cuffGeo, cyanGlowMat);
    lCuff.position.y = -0.38;
    this.leftArm.add(lArmMesh, lCuff);
    this.torso.add(this.leftArm);

    this.rightArm = new THREE.Group();
    this.rightArm.position.set(0.37, 0.42, 0);
    const rArmMesh = new THREE.Mesh(armGeo, underSuitMat);
    rArmMesh.position.y = -0.2;
    const rCuff = new THREE.Mesh(cuffGeo, cyanGlowMat);
    rCuff.position.y = -0.38;
    this.rightArm.add(rArmMesh, rCuff);
    this.torso.add(this.rightArm);

    // 4. Articulated Legs & Hover Boots
    const legGeo = new THREE.BoxGeometry(0.17, 0.62, 0.19);
    const kneeGeo = new THREE.BoxGeometry(0.19, 0.1, 0.21);
    const bootGeo = new THREE.BoxGeometry(0.19, 0.16, 0.32);
    const soleGeo = new THREE.BoxGeometry(0.2, 0.05, 0.34);

    const buildLeg = (xOffset: number): THREE.Group => {
      const legGroup = new THREE.Group();
      legGroup.position.set(xOffset, 0.84, 0);

      const legMesh = new THREE.Mesh(legGeo, underSuitMat);
      legMesh.position.y = -0.32;
      legMesh.castShadow = true;

      const kneeMesh = new THREE.Mesh(kneeGeo, chromeMat);
      kneeMesh.position.set(0, -0.3, -0.02);

      const bootMesh = new THREE.Mesh(bootGeo, armorMat);
      bootMesh.position.set(0, -0.71, -0.04);

      const soleMesh = new THREE.Mesh(soleGeo, cyanGlowMat);
      soleMesh.position.set(0, -0.81, -0.04);

      legGroup.add(legMesh, kneeMesh, bootMesh, soleMesh);
      return legGroup;
    };

    this.leftLeg = buildLeg(-0.15);
    this.rightLeg = buildLeg(0.15);
    this.rig.add(this.leftLeg, this.rightLeg);

    // 5. Holographic Shield Dome
    const shieldGeo = new THREE.IcosahedronGeometry(1.18, 1);
    const shieldMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.48,
    });
    this.shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    this.shieldMesh.position.y = 1.05;
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);

    // 6. Soft Contact Ground Shadow
    const shadowGeo = new THREE.CircleGeometry(0.7, 20);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x02040a,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.position.y = 0.025;
    this.root.add(this.contactShadow);

    this.disposables.push(
      chestGeo,
      waistGeo,
      spineGeo,
      pauldronGeo,
      helmetGeo,
      visorGeo,
      finGeo,
      armGeo,
      cuffGeo,
      legGeo,
      kneeGeo,
      bootGeo,
      soleGeo,
      shieldGeo,
      shieldMat,
      shadowGeo,
      shadowMat
    );
  }

  public reset(): void {
    this.lane = 0;
    this.targetX = 0;
    this.currentX = 0;
    this.y = 0;
    this.vy = 0;
    this.isGrounded = true;
    this.slideTimer = 0;
    this.queuedSlide = false;
    this.jumpBufferTimer = 0;
    this.runPhase = 0;
    this.rigOffsetY = 0;
    this.squashAmount = 0;
    this.invulnerableTimer = 0;
    this.shieldActive = false;
    this.magnetTimer = 0;

    this.root.position.set(0, 0, 0);
    this.root.visible = true;
    this.rig.visible = true;
    this.rig.position.set(0, 0, 0);
    this.rig.rotation.set(0, 0, 0);
    this.rig.scale.set(1, 1, 1);
    this.torso.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    this.leftLeg.rotation.set(0, 0, 0);
    this.rightLeg.rotation.set(0, 0, 0);
    this.leftArm.rotation.set(0, 0, 0);
    this.rightArm.rotation.set(0, 0, 0);
    this.shieldMesh.visible = false;
  }

  public shiftLane(delta: -1 | 1): boolean {
    const next = LaneSystem.shiftLane(this.lane, delta);
    if (next === this.lane) return false;
    this.lane = next;
    this.targetX = LaneSystem.getLaneX(this.lane);
    return true;
  }

  /**
   * Executes an immediate ground jump (canceling any active slide).
   * Strictly prevents double jumps in mid-air; queues a brief input buffer
   * only when falling near the ground so pre-land taps feel crisp.
   */
  public jump(): boolean {
    if (!this.isGrounded) {
      // Allow a short buffer ONLY while descending so rapid consecutive jumps feel responsive,
      // never triggering a mid-air double jump.
      if (this.vy < 0 && this.y < 1.6) {
        this.jumpBufferTimer = this.jumpBufferWindow;
        this.queuedSlide = false;
      }
      return false;
    }

    this.executeJump();
    return true;
  }

  private executeJump(): void {
    this.vy = this.jumpVelocity;
    this.isGrounded = false;
    this.slideTimer = 0;
    this.queuedSlide = false;
    this.jumpBufferTimer = 0;
    this.squashAmount = -0.14; // Takeoff vertical stretch
    this.rigOffsetY = Math.max(0, this.rigOffsetY);
  }

  /**
   * Initiates a low aerodynamic slide when grounded, or a fast-fall slam
   * into an immediate slide when airborne.
   */
  public slide(): boolean {
    if (!this.isGrounded) {
      this.vy = Math.min(this.vy, this.fastFallVelocity);
      this.queuedSlide = true;
      this.jumpBufferTimer = 0;
      return true;
    }

    // Prevent spam-restarting slide mid-animation; allow smooth refresh only near end
    if (this.slideTimer > 0.16) return false;
    this.slideTimer = this.slideDuration;
    this.squashAmount = 0.08;
    return true;
  }

  public activateShield(): void {
    this.shieldActive = true;
  }

  public hasShield(): boolean {
    return this.shieldActive;
  }

  public consumeShield(): void {
    this.shieldActive = false;
    this.invulnerableTimer = 1.25;
  }

  public activateMagnet(duration = 8): void {
    this.magnetTimer = Math.max(this.magnetTimer, duration);
  }

  public getMagnetRemaining(): number {
    return this.magnetTimer;
  }

  public isInvulnerable(): boolean {
    return this.invulnerableTimer > 0;
  }

  public isGroundedState(): boolean {
    return this.isGrounded;
  }

  public isSliding(): boolean {
    return this.slideTimer > 0 && this.isGrounded;
  }

  public getLane(): LaneIndex {
    return this.lane;
  }

  public getTargetX(): number {
    return this.targetX;
  }

  public getVerticalVelocity(): number {
    return this.vy;
  }

  public getPosition(): THREE.Vector3 {
    return this.root.position;
  }

  public updateIdle(delta: number): void {
    const dt = Math.min(0.05, Math.max(0.0001, delta));
    this.runPhase += dt * 6.5;
    this.currentX = THREE.MathUtils.damp(this.currentX, 0, 10, dt);
    this.root.position.set(this.currentX, 0, 0);
    this.rig.position.y = Math.abs(Math.sin(this.runPhase)) * 0.05;
    this.rig.rotation.set(0.08, 0, 0);
    this.rig.scale.set(1, 1, 1);

    const swing = Math.sin(this.runPhase) * 0.55;
    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;
    this.leftArm.rotation.x = -swing * 0.8;
    this.rightArm.rotation.x = swing * 0.8;
    this.torso.rotation.x = 0.1;
  }

  public update(delta: number, speed: number): PlayerUpdateResult {
    const dt = Math.min(0.05, Math.max(0.0001, delta));
    let landed = false;
    let impactSpeed = 0;
    let bufferedJumpTriggered = false;

    // 1. Smooth, clamped horizontal lane transition
    const prevX = this.currentX;
    this.currentX = THREE.MathUtils.damp(this.currentX, this.targetX, 17.5, dt);
    if (Math.abs(this.targetX - this.currentX) < 0.002) {
      this.currentX = this.targetX;
    }
    this.currentX = THREE.MathUtils.clamp(this.currentX, -LANE_WIDTH, LANE_WIDTH);
    const vx = (this.currentX - prevX) / dt;

    // 2. Jump buffer countdown
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    // 3. Vertical jump, gravity, and landing detection
    if (!this.isGrounded) {
      this.vy += this.gravity * dt;
      this.y += this.vy * dt;

      if (this.y <= 0) {
        impactSpeed = Math.abs(this.vy);
        this.y = 0;
        this.vy = 0;
        this.isGrounded = true;
        landed = true;

        if (this.jumpBufferTimer > 0) {
          this.executeJump();
          bufferedJumpTriggered = true;
        } else if (this.queuedSlide) {
          this.slideTimer = this.slideDuration;
          this.queuedSlide = false;
          this.squashAmount = 0.14;
        } else {
          // Volume-preserving landing squash proportional to fall speed
          this.squashAmount = THREE.MathUtils.clamp(impactSpeed / 36, 0.08, 0.24);
        }
      }
    }

    // 4. Slide, invulnerability, and magnet timers
    if (this.slideTimer > 0 && this.isGrounded) {
      this.slideTimer = Math.max(0, this.slideTimer - dt);
    }
    if (this.invulnerableTimer > 0) {
      this.invulnerableTimer = Math.max(0, this.invulnerableTimer - dt);
      this.rig.visible = Math.floor(this.invulnerableTimer * 18) % 2 === 0;
    } else {
      this.rig.visible = true;
    }
    if (this.magnetTimer > 0) {
      this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    }

    // 5. Smooth squash-and-stretch recovery
    this.squashAmount = THREE.MathUtils.damp(this.squashAmount, 0, 14, dt);
    const scaleY = 1 - this.squashAmount;
    const scaleXZ = 1 + this.squashAmount * 0.5;
    this.rig.scale.set(scaleXZ, scaleY, scaleXZ);

    // 6. Root & Contact Shadow
    this.root.position.set(this.currentX, 0, 0);
    const shadowScale = THREE.MathUtils.clamp(1 - this.y * 0.22, 0.35, 1);
    this.contactShadow.scale.set(shadowScale, 1, shadowScale);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.52 * shadowScale;

    // 7. Holographic Shield Dome
    this.shieldMesh.visible = this.shieldActive;
    if (this.shieldActive) {
      this.shieldMesh.position.y = (this.isSliding() ? 0.52 : 1.05) + this.y;
      this.shieldMesh.rotation.y += dt * 1.8;
      this.shieldMesh.rotation.x += dt * 0.9;
    }

    // 8. Glitch-Free Articulated Pose Animation (Damped transitions between all states)
    const bankRoll = THREE.MathUtils.clamp(-vx * 0.026, -0.34, 0.34);
    const bankYaw = THREE.MathUtils.clamp(-vx * 0.014, -0.22, 0.22);

    if (this.isSliding()) {
      this.rigOffsetY = THREE.MathUtils.damp(this.rigOffsetY, -0.36, 22, dt);
      this.rig.position.y = this.y + this.rigOffsetY;

      this.rig.rotation.z = THREE.MathUtils.damp(this.rig.rotation.z, bankRoll * 0.5, 16, dt);
      this.rig.rotation.y = THREE.MathUtils.damp(this.rig.rotation.y, bankYaw, 16, dt);
      this.rig.rotation.x = THREE.MathUtils.damp(this.rig.rotation.x, 0.92, 22, dt);

      this.torso.rotation.x = THREE.MathUtils.damp(this.torso.rotation.x, 0.22, 18, dt);
      this.head.rotation.x = THREE.MathUtils.damp(this.head.rotation.x, -0.65, 18, dt);
      this.leftLeg.rotation.x = THREE.MathUtils.damp(this.leftLeg.rotation.x, 0.58, 20, dt);
      this.rightLeg.rotation.x = THREE.MathUtils.damp(this.rightLeg.rotation.x, 0.14, 20, dt);
      this.leftArm.rotation.x = THREE.MathUtils.damp(this.leftArm.rotation.x, -0.82, 20, dt);
      this.rightArm.rotation.x = THREE.MathUtils.damp(this.rightArm.rotation.x, -0.82, 20, dt);
    } else if (!this.isGrounded) {
      this.rigOffsetY = THREE.MathUtils.damp(this.rigOffsetY, 0, 20, dt);
      this.rig.position.y = this.y + this.rigOffsetY;

      const airPitch = THREE.MathUtils.clamp(-this.vy * 0.014, -0.22, 0.28);
      this.rig.rotation.z = THREE.MathUtils.damp(this.rig.rotation.z, bankRoll, 14, dt);
      this.rig.rotation.y = THREE.MathUtils.damp(this.rig.rotation.y, bankYaw, 14, dt);
      this.rig.rotation.x = THREE.MathUtils.damp(this.rig.rotation.x, airPitch, 14, dt);

      this.torso.rotation.x = THREE.MathUtils.damp(this.torso.rotation.x, 0.16, 14, dt);
      this.head.rotation.x = THREE.MathUtils.damp(this.head.rotation.x, -0.08, 14, dt);
      this.leftLeg.rotation.x = THREE.MathUtils.damp(this.leftLeg.rotation.x, 0.72, 15, dt);
      this.rightLeg.rotation.x = THREE.MathUtils.damp(this.rightLeg.rotation.x, -0.45, 15, dt);
      this.leftArm.rotation.x = THREE.MathUtils.damp(this.leftArm.rotation.x, -0.92, 15, dt);
      this.rightArm.rotation.x = THREE.MathUtils.damp(this.rightArm.rotation.x, 0.65, 15, dt);
    } else {
      this.runPhase += dt * (speed * 0.56);
      const swing = Math.sin(this.runPhase) * 0.88;
      const bounce = Math.abs(Math.cos(this.runPhase)) * 0.075;
      const landingDip = Math.max(0, this.squashAmount) * 0.42;

      this.rigOffsetY = THREE.MathUtils.damp(this.rigOffsetY, bounce - landingDip, 22, dt);
      this.rig.position.y = this.y + this.rigOffsetY;

      this.rig.rotation.x = THREE.MathUtils.damp(this.rig.rotation.x, 0.14, 18, dt);
      this.rig.rotation.z = THREE.MathUtils.damp(this.rig.rotation.z, bankRoll, 16, dt);
      this.rig.rotation.y = THREE.MathUtils.damp(this.rig.rotation.y, bankYaw, 16, dt);

      this.torso.rotation.x = THREE.MathUtils.damp(this.torso.rotation.x, 0.16, 16, dt);
      this.head.rotation.x = THREE.MathUtils.damp(this.head.rotation.x, -0.1, 16, dt);
      this.leftLeg.rotation.x = THREE.MathUtils.damp(this.leftLeg.rotation.x, swing, 24, dt);
      this.rightLeg.rotation.x = THREE.MathUtils.damp(this.rightLeg.rotation.x, -swing, 24, dt);
      this.leftArm.rotation.x = THREE.MathUtils.damp(this.leftArm.rotation.x, -swing * 0.85, 24, dt);
      this.rightArm.rotation.x = THREE.MathUtils.damp(this.rightArm.rotation.x, swing * 0.85, 24, dt);
    }

    return { landed, impactSpeed, bufferedJumpTriggered };
  }

  public getBoundingBox(): THREE.Box3 {
    const halfWidth = 0.36;
    const halfDepth = 0.34;
    const height = this.isSliding() ? 0.72 : 1.75;

    this.minVec.set(this.currentX - halfWidth, this.y + 0.05, -halfDepth);
    this.maxVec.set(this.currentX + halfWidth, this.y + height, halfDepth);
    this.boundingBox.set(this.minVec, this.maxVec);
    return this.boundingBox;
  }

  public dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}
