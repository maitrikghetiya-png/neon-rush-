import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  GameOverSummary,
  GameStatus,
  GraphicsQuality,
  HudState,
  InputAction,
} from '../types/game';
import { AudioManager } from './AudioManager';
import { CollectibleSpawner } from './CollectibleSpawner';
import { CollisionSystem } from './CollisionSystem';
import { crazyGamesAdapter } from './CrazyGamesAdapter';
import { CyberCityEnvironment } from './CyberCityEnvironment';
import { DifficultyManager } from './DifficultyManager';
import { ObstacleSpawner } from './ObstacleSpawner';
import { ParticleSystem } from './ParticleSystem';
import { PlayerController } from './PlayerController';
import { ScoreManager } from './ScoreManager';

export interface GameSceneCallbacks {
  onHudUpdate: (hud: HudState) => void;
  onStatusChange: (status: GameStatus) => void;
  onGameOver: (summary: GameOverSummary) => void;
  onWebGLError: (message: string) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GameScene {
  private readonly container: HTMLElement;
  private readonly callbacks: GameSceneCallbacks;
  private readonly audio: AudioManager;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private isSoftwareGl = false;

  private readonly player: PlayerController;
  private readonly obstacles: ObstacleSpawner;
  private readonly collectibles: CollectibleSpawner;
  private readonly collision: CollisionSystem;
  private readonly difficulty: DifficultyManager;
  private readonly scoreManager: ScoreManager;
  private particles!: ParticleSystem;
  private environment!: CyberCityEnvironment;

  private status: GameStatus = 'home';
  private quality: GraphicsQuality = 'high';
  private isMobileDevice = false;

  private frameId = 0;
  private lastTime = 0;
  private hudEmitAccum = 0;
  private cameraShake = 0;
  private disposed = false;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  private boundResize: () => void;
  private boundVisibilityChange: () => void;
  private boundContextLost: (e: Event) => void;
  private boundContextRestored: () => void;
  private playerLight: THREE.PointLight | null = null;

  constructor(
    container: HTMLElement,
    callbacks: GameSceneCallbacks,
    audio: AudioManager,
    initialQuality: GraphicsQuality
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.audio = audio;
    this.quality = initialQuality;
    this.isMobileDevice =
      window.matchMedia?.('(pointer: coarse)').matches ||
      /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);

    this.player = new PlayerController();
    this.obstacles = new ObstacleSpawner();
    this.collectibles = new CollectibleSpawner();
    this.collision = new CollisionSystem();
    this.difficulty = new DifficultyManager();
    this.scoreManager = new ScoreManager();

    this.boundResize = this.handleResize.bind(this);
    this.boundVisibilityChange = this.handleVisibilityChange.bind(this);
    this.boundContextLost = this.handleContextLost.bind(this);
    this.boundContextRestored = this.handleContextRestored.bind(this);

    this.initScene();
  }

  private initScene(): void {
    this.isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl && this.quality !== 'low',
        powerPreference: 'high-performance',
      });
    } catch {
      this.callbacks.onWebGLError('WebGL is unavailable in this browser.');
      return;
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setSize(width, height);
    this.applyPixelRatio();

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.boundContextRestored);
    this.container.appendChild(this.renderer.domElement);

    // Scene, Fog & Horizon (matched to CyberCityEnvironment sky dome)
    this.scene = new THREE.Scene();
    const horizonHex = 0x0c0b24;
    this.scene.background = new THREE.Color(horizonHex);
    this.scene.fog = new THREE.FogExp2(horizonHex, 0.0072);

    // Studio IBL Environment for crisp metallic cyber-armor & skyscraper reflections
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    const envTexture = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = envTexture;
    this.disposables.push(envTexture);
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Camera (extended far plane for distant sky dome & mega-towers)
    this.camera = new THREE.PerspectiveCamera(64, width / height, 0.1, 320);
    this.camera.position.set(0, 4.3, 7.6);
    this.camera.lookAt(0, 1.4, -14);

    // Lighting (3-point cyberpunk rig, warm/cool balance, minimal GPU overhead)
    const hemi = new THREE.HemisphereLight(0x38bdf8, 0x1e1038, 1.15);
    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.55);
    keyLight.position.set(12, 24, 16);
    const rimLight = new THREE.DirectionalLight(0xf472b6, 1.2);
    rimLight.position.set(-14, 10, -24);

    this.playerLight = new THREE.PointLight(0x00f0ff, 2.0, 14, 2);
    this.playerLight.position.set(0, 2.2, 1.2);
    this.scene.add(hemi, keyLight, rimLight, this.playerLight);

    // Detailed Cyber-City Environment
    this.environment = new CyberCityEnvironment(this.renderer, this.quality);
    this.scene.add(this.environment.container);

    // Entities
    this.scene.add(this.player.root);
    this.scene.add(this.obstacles.container);
    this.scene.add(this.collectibles.container);

    const particleCount = this.quality === 'low' || this.isMobileDevice ? 55 : 140;
    this.particles = new ParticleSystem(particleCount);
    this.scene.add(this.particles.mesh);

    // Post-processing (subtle bloom on High GPU mode only)
    this.setupComposer(width, height);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.boundResize);
    document.addEventListener('visibilitychange', this.boundVisibilityChange);

    // Start animation loop
    this.lastTime = performance.now();
    this.scheduleNextTick();
  }

  private applyPixelRatio(): void {
    if (!this.renderer) return;
    if (this.isSoftwareGl || this.quality === 'low') {
      this.renderer.setPixelRatio(1);
    } else if (this.quality === 'medium') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    }
  }

  private setupComposer(width: number, height: number): void {
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bloomPass = null;
    }

    if (this.isSoftwareGl || this.quality !== 'high') return;

    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));

    const bloom = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(width * 0.5), Math.floor(height * 0.5)),
      0.42,
      0.35,
      0.78
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    this.composer = composer;
    this.bloomPass = bloom;
  }

  public setQuality(quality: GraphicsQuality): void {
    if (this.quality === quality) return;
    this.quality = quality;
    this.applyPixelRatio();

    if (this.renderer) {
      const width = Math.max(1, this.container.clientWidth || window.innerWidth);
      const height = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.setupComposer(width, height);
    }

    if (this.environment) {
      this.environment.applyQuality(quality);
    }

    if (this.playerLight) {
      this.playerLight.visible = quality !== 'low';
    }
  }

  public startNewRun(): void {
    this.audio.unlock();
    this.audio.startMusic();

    this.difficulty.reset();
    this.scoreManager.reset();
    this.player.reset();
    this.obstacles.reset();
    this.collectibles.reset();
    this.particles.reset();
    this.cameraShake = 0;
    this.hudEmitAccum = 0;

    this.status = 'playing';
    this.callbacks.onStatusChange('playing');
    crazyGamesAdapter.gameplayStart();
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.status !== 'playing') return;
    this.status = 'paused';
    this.audio.pauseMusic();
    this.callbacks.onStatusChange('paused');
    crazyGamesAdapter.gameplayStop();
  }

  public resumeGame(): void {
    if (this.status !== 'paused') return;
    this.audio.unlock();
    this.audio.resumeMusic();
    this.status = 'playing';
    this.lastTime = performance.now();
    this.callbacks.onStatusChange('playing');
    crazyGamesAdapter.gameplayStart();
  }

  public returnHome(): void {
    this.status = 'home';
    this.audio.stopMusic();
    this.player.reset();
    this.obstacles.reset();
    this.collectibles.reset();
    this.particles.reset();
    this.difficulty.reset();
    this.scoreManager.reset();
    this.cameraShake = 0;
    this.callbacks.onStatusChange('home');
    crazyGamesAdapter.gameplayStop();
  }

  public handleInput(action: InputAction): void {
    if (action === 'pause') {
      if (this.status === 'playing') {
        this.audio.playButton();
        this.pauseGame();
      } else if (this.status === 'paused') {
        this.audio.playButton();
        this.resumeGame();
      }
      return;
    }

    if (this.status !== 'playing') return;
    this.audio.unlock();

    if (action === 'left') {
      if (this.player.shiftLane(-1)) {
        this.audio.playLaneSwitch();
      }
    } else if (action === 'right') {
      if (this.player.shiftLane(1)) {
        this.audio.playLaneSwitch();
      }
    } else if (action === 'jump') {
      if (this.player.jump()) {
        this.audio.playJump();
        const pos = this.player.getPosition();
        this.particles.emitBurst(pos.x, 0.15, pos.z, 0x00f0ff, this.quality === 'low' ? 4 : 8, 0.7);
      }
    } else if (action === 'slide') {
      if (this.player.slide()) {
        this.audio.playSlide();
        const pos = this.player.getPosition();
        this.particles.emitBurst(pos.x, 0.2, pos.z, 0xff2a85, this.quality === 'low' ? 4 : 7, 0.65);
      }
    }
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (!this.disposed) this.tick();
      });
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;

    const now = performance.now();
    // Clamp delta to avoid physics tunneling after tab switches
    const rawDelta = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const delta = Math.min(0.05, Math.max(0.0001, rawDelta));

    this.updateScene(delta);
    this.renderScene();
    this.scheduleNextTick();
  }

  private updateScene(delta: number): void {
    if (this.status === 'home') {
      const cruiseSpeed = 14;
      this.scrollEnvironment(delta, cruiseSpeed);
      this.player.updateIdle(delta);
      this.updateCamera(delta, cruiseSpeed);
      return;
    }

    if (this.status === 'paused' || this.status === 'gameover') {
      this.particles.update(delta, 0);
      if (this.cameraShake > 0) {
        this.cameraShake = Math.max(0, this.cameraShake - delta * 2.8);
      }
      this.updateCamera(delta, this.status === 'paused' ? -1 : 0);
      return;
    }

    // Active Gameplay Update
    const speed = this.difficulty.update(delta);
    const scoreTick = this.scoreManager.update(delta, speed);
    if (scoreTick.justBeatPersonalBest) {
      this.audio.playMilestone();
    }

    const milestoneReached = this.difficulty.checkMilestoneReached();
    if (milestoneReached) {
      this.scoreManager.addMilestoneBonus(
        milestoneReached.milestone,
        milestoneReached.bonusPoints
      );
      this.audio.playMilestone();
      const pos = this.player.getPosition();
      this.particles.emitBurst(pos.x, pos.y + 1.6, pos.z, 0x22d3ee, 16, 1.25);
    }

    this.scrollEnvironment(delta, speed);
    const playerResult = this.player.update(delta, speed);
    const pPos = this.player.getPosition();

    if (playerResult.bufferedJumpTriggered) {
      this.audio.playJump();
      this.particles.emitBurst(pPos.x, 0.15, pPos.z, 0x00f0ff, this.quality === 'low' ? 4 : 8, 0.7);
    } else if (playerResult.landed && playerResult.impactSpeed > 6) {
      this.particles.emitBurst(
        pPos.x,
        0.08,
        pPos.z,
        0x38bdf8,
        this.quality === 'low' ? 3 : 6,
        0.55
      );
    }

    this.obstacles.update(
      delta,
      speed,
      this.difficulty.getTier(),
      this.difficulty.getWaveSpacing(),
      (wave) => this.collectibles.spawnForWave(wave)
    );

    this.collectibles.update(delta, speed, pPos, this.player.getMagnetRemaining() > 0);
    this.particles.update(delta, speed);

    if (this.playerLight) {
      this.playerLight.position.set(pPos.x, pPos.y + 2.1, 1.0);
    }

    // Check Collisions
    const events = this.collision.check(this.player, this.obstacles, this.collectibles);

    if (events.orbsCollected.length > 0) {
      events.orbsCollected.forEach((pt) => {
        const { streak } = this.scoreManager.addOrb();
        this.audio.playCollectOrb(streak);
        this.particles.emitBurst(pt.x, pt.y, pt.z, 0xfacc15, this.quality === 'low' ? 4 : 9, 0.85);
      });
    }

    if (events.powerUpsCollected.length > 0) {
      events.powerUpsCollected.forEach((pu) => {
        this.audio.playPowerUp(pu.kind);
        if (pu.kind === 'shield') {
          const alreadyShielded = this.player.hasShield();
          this.player.activateShield();
          this.scoreManager.addPowerUpBonus('shield', alreadyShielded);
          this.particles.emitBurst(pu.x, pu.y, pu.z, 0x00f0ff, 14, 1.1);
        } else if (pu.kind === 'magnet') {
          this.player.activateMagnet(8);
          this.scoreManager.addPowerUpBonus('magnet');
          this.particles.emitBurst(pu.x, pu.y, pu.z, 0xff2a85, 14, 1.1);
        } else if (pu.kind === 'multiplier') {
          this.scoreManager.activateMultiplier(10);
          this.scoreManager.addPowerUpBonus('multiplier');
          this.particles.emitBurst(pu.x, pu.y, pu.z, 0xc026d3, 14, 1.1);
        }
      });
    }

    if (events.shieldBroken) {
      this.audio.playShieldBreak();
      this.scoreManager.breakStreak();
      this.scoreManager.pushNotification('SHIELD ABSORBED HIT', 'KEEP RUNNING', 'cyan');
      this.cameraShake = 0.45;
      this.particles.emitBurst(pPos.x, pPos.y + 1.0, 0, 0x00f0ff, 20, 1.4);
    }

    if (events.fatalCrash) {
      this.audio.playCollision();
      this.cameraShake = 0.85;
      this.particles.emitBurst(pPos.x, pPos.y + 1.0, 0, 0xff2a85, 26, 1.6);
      this.triggerGameOver();
      return;
    }

    this.updateCamera(delta, speed);

    // Emit HUD state smoothly at ~15Hz
    this.hudEmitAccum += delta;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private scrollEnvironment(delta: number, speed: number): void {
    this.environment?.update(delta, speed);
  }

  private updateCamera(delta: number, speed: number): void {
    const pPos = this.player.getPosition();
    const targetX = pPos.x * 0.62;
    const targetY = 4.25 + pPos.y * 0.45;
    const targetZ = 7.6;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetX, 9, delta);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetY, 9, delta);
    this.camera.position.z = targetZ;

    if (this.cameraShake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake * 0.7;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake * 0.55;
      this.cameraShake = Math.max(0, this.cameraShake - delta * 2.5);
    }

    // Dynamic FOV widening with speed (preserve current FOV when paused via speed === -1)
    if (speed >= 0) {
      const speedRatio =
        speed > 0
          ? THREE.MathUtils.clamp(
              (speed - DifficultyManager.BASE_SPEED) /
                (DifficultyManager.MAX_SPEED - DifficultyManager.BASE_SPEED),
              0,
              1
            )
          : 0;
      const targetFov = 62 + speedRatio * 12;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, delta);
        this.camera.updateProjectionMatrix();
      }
    }

    this.camera.lookAt(pPos.x * 0.42, 1.35 + pPos.y * 0.3, -15);
  }

  private emitHud(): void {
    const persistent = this.scoreManager.getPersistentStats();
    this.callbacks.onHudUpdate({
      score: this.scoreManager.getScore(),
      bonusScore: this.scoreManager.getBonusScore(),
      distance: this.scoreManager.getDistance(),
      nextMilestone: this.difficulty.getNextMilestone(),
      milestonesReached: this.difficulty.getMilestonesReached(),
      tier: this.difficulty.getTier(),
      sectorName: this.difficulty.getSectorName(),
      orbs: this.scoreManager.getOrbs(),
      streak: this.scoreManager.getStreak(),
      streakTimerRatio: this.scoreManager.getStreakTimerRatio(),
      bestStreak: this.scoreManager.getBestStreak(),
      speed: Math.round(this.difficulty.getSpeed() * 3.8),
      speedMultiplier: this.difficulty.getSpeedMultiplier(),
      powerUps: {
        shield: this.player.hasShield(),
        magnetRemaining: this.player.getMagnetRemaining(),
        magnetMax: 8,
        multiplierRemaining: this.scoreManager.getMultiplierRemaining(),
        multiplierMax: this.scoreManager.getMultiplierMax(),
      },
      bestScore: Math.max(persistent.bestScore, this.scoreManager.getScore()),
      isNewBest: this.scoreManager.isNewBest(),
      notification: this.scoreManager.getNotification(),
    });
  }

  private triggerGameOver(): void {
    this.status = 'gameover';
    this.audio.stopMusic();
    this.emitHud();
    const summary = this.scoreManager.commitRunStats(
      this.difficulty.getMilestonesReached()
    );
    crazyGamesAdapter.gameplayStop();
    if (summary.isNewBest && summary.score > 100) {
      crazyGamesAdapter.happytime();
    }
    this.callbacks.onStatusChange('gameover');
    this.callbacks.onGameOver(summary);
  }

  private renderScene(): void {
    if (!this.renderer || !this.scene || !this.camera) return;
    if (this.composer && !this.isSoftwareGl && this.quality === 'high') {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private handleResize(): void {
    if (!this.renderer || !this.camera) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.applyPixelRatio();
    this.renderer.setSize(width, height);

    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(
        Math.max(1, Math.floor(width * 0.5)),
        Math.max(1, Math.floor(height * 0.5))
      );
    }
  }

  private handleVisibilityChange(): void {
    if (document.hidden && this.status === 'playing') {
      this.pauseGame();
    }
  }

  private handleContextLost(e: Event): void {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  }

  private handleContextRestored(): void {
    this.lastTime = performance.now();
    this.scheduleNextTick();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.boundResize);
    document.removeEventListener('visibilitychange', this.boundVisibilityChange);

    if (this.renderer?.domElement) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.boundContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.boundContextRestored);
      if (this.renderer.domElement.parentNode === this.container) {
        this.container.removeChild(this.renderer.domElement);
      }
    }

    this.environment?.dispose();
    this.player.dispose();
    this.obstacles.dispose();
    this.collectibles.dispose();
    this.particles.dispose();
    this.disposables.forEach((d) => d.dispose());
    this.scene?.clear();
    this.composer?.dispose();
    this.renderer?.dispose();
  }
}
