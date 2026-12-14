import * as THREE from 'three';
import { GraphicsQuality } from '../types/game';
import { LANE_WIDTH, ROAD_WIDTH } from './LaneSystem';

interface RoadSegment {
  group: THREE.Group;
  z: number;
}

interface MidgroundTower {
  group: THREE.Group;
  z: number;
  side: -1 | 1;
}

interface DistantTowerData {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

interface TrafficCraft {
  x: number;
  y: number;
  z: number;
  speed: number;
  dir: -1 | 1;
  length: number;
  phase: number;
}

interface SkyBeamData {
  x: number;
  y: number;
  z: number;
  baseTiltX: number;
  baseTiltZ: number;
  phase: number;
}

const _dummy = new THREE.Object3D();

export class CyberCityEnvironment {
  public readonly container: THREE.Group;

  private readonly segmentLength = 24;
  private readonly segmentCount = 10;
  private readonly totalRoadLength = 240;

  private readonly midgroundSpan = 240;
  private readonly distantSpan = 260;

  private readonly roadSegments: RoadSegment[] = [];
  private readonly midgroundTowers: MidgroundTower[] = [];
  private readonly beaconMeta: Array<{ x: number; y: number }> = [];
  private readonly distantTowers: DistantTowerData[] = [];
  private readonly trafficCrafts: TrafficCraft[] = [];
  private readonly skyBeams: SkyBeamData[] = [];

  private distantInstancedMesh!: THREE.InstancedMesh;
  private trafficInstancedMesh!: THREE.InstancedMesh;
  private beaconInstancedMesh!: THREE.InstancedMesh;
  private skyBeamInstancedMesh!: THREE.InstancedMesh;

  private readonly animatedUniforms = {
    uTime: { value: 0 },
  };

  private roadMarkingShaderUniforms = {
    uTime: { value: 0 },
    uSpeedFactor: { value: 1 },
  };

  private canyonGridTex: THREE.CanvasTexture | null = null;
  private quality: GraphicsQuality;
  private elapsedTime = 0;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(renderer: THREE.WebGLRenderer, quality: GraphicsQuality) {
    this.container = new THREE.Group();
    this.quality = quality;

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.buildSkyAndHorizon();
    this.buildCanyonFloor(maxAnisotropy);
    this.buildRoadPool(maxAnisotropy);
    this.buildMidgroundCity(maxAnisotropy);
    this.buildDistantMegaCity();
    this.buildMovingLightsAndTraffic();
    this.applyQuality(quality);
  }

  private buildSkyAndHorizon(): void {
    // 1. Deep atmospheric gradient sky dome matched to horizon fog (#0c0b24)
    const skyGeo = new THREE.SphereGeometry(235, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(0x030510) },
        uMidColor: { value: new THREE.Color(0x0b0b26) },
        uHorizonColor: { value: new THREE.Color(0x1b1240) },
        uGlowColor: { value: new THREE.Color(0x064e6b) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGlowColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, -0.2, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
          col = mix(col, uTopColor, smoothstep(0.28, 0.85, h));
          float horizonBand = exp(-abs(h - 0.03) * 14.0);
          col += uGlowColor * horizonBand * 0.45;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.container.add(skyDome);

    // 2. Distant cyber-horizon orbital ring & sun-grid core for strong forward vanishing point
    const ringGeo = new THREE.TorusGeometry(46, 0.45, 8, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.32,
      fog: false,
    });
    const horizonRing = new THREE.Mesh(ringGeo, ringMat);
    horizonRing.position.set(0, 26, -210);
    horizonRing.rotation.x = 0.25;
    horizonRing.rotation.z = 0.14;
    this.container.add(horizonRing);

    const discGeo = new THREE.CircleGeometry(28, 36);
    const discMat = new THREE.MeshBasicMaterial({
      color: 0xec4899,
      transparent: true,
      opacity: 0.14,
      fog: false,
    });
    const horizonDisc = new THREE.Mesh(discGeo, discMat);
    horizonDisc.position.set(0, 22, -215);
    this.container.add(horizonDisc);

    this.disposables.push(skyGeo, skyMat, ringGeo, ringMat, discGeo, discMat);
  }

  private buildCanyonFloor(maxAnisotropy: number): void {
    // Deep urban canyon floor beneath the elevated neon highway for vertical parallax & depth
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#040611';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(14, 165, 233, 0.16)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }

    const gridTex = new THREE.CanvasTexture(canvas);
    gridTex.colorSpace = THREE.SRGBColorSpace;
    gridTex.wrapS = THREE.RepeatWrapping;
    gridTex.wrapT = THREE.RepeatWrapping;
    gridTex.repeat.set(28, 28);
    gridTex.anisotropy = maxAnisotropy;

    const floorGeo = new THREE.PlaneGeometry(320, 320);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshBasicMaterial({
      map: gridTex,
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.55,
    });

    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(0, -11.5, -100);
    this.container.add(floorMesh);
    this.canyonGridTex = gridTex;
    this.disposables.push(gridTex, floorGeo, floorMat);
  }

  private createRoadTexture(maxAnisotropy: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    // Deep reflective wet cyber-asphalt base
    const grad = ctx.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0, '#090c1c');
    grad.addColorStop(0.12, '#0e1429');
    grad.addColorStop(0.5, '#111833');
    grad.addColorStop(0.88, '#0e1429');
    grad.addColorStop(1, '#090c1c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle micro-panel grid lines for speed perception
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
    for (let y = 0; y <= 512; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    // Outer shoulder magenta/violet glow strips
    ctx.fillStyle = '#ff2a85';
    ctx.fillRect(8, 0, 12, 512);
    ctx.fillRect(492, 0, 12, 512);

    ctx.fillStyle = 'rgba(255, 42, 133, 0.25)';
    ctx.fillRect(20, 0, 14, 512);
    ctx.fillRect(478, 0, 14, 512);

    // Crisp dual-line cyan lane dividers separating the 3 lanes
    const leftDivX = ((ROAD_WIDTH / 2 - LANE_WIDTH / 2) / ROAD_WIDTH) * 512;
    const rightDivX = ((ROAD_WIDTH / 2 + LANE_WIDTH / 2) / ROAD_WIDTH) * 512;

    for (let y = 12; y < 512; y += 64) {
      ctx.fillStyle = 'rgba(0, 240, 255, 0.25)';
      ctx.fillRect(leftDivX - 8, y, 16, 40);
      ctx.fillRect(rightDivX - 8, y, 16, 40);

      ctx.fillStyle = '#00f0ff';
      ctx.fillRect(leftDivX - 3, y + 4, 6, 32);
      ctx.fillRect(rightDivX - 3, y + 4, 6, 32);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = maxAnisotropy;
    this.disposables.push(texture);
    return texture;
  }

  private buildRoadPool(maxAnisotropy: number): void {
    const roadTex = this.createRoadTexture(maxAnisotropy);
    const deckGeo = new THREE.PlaneGeometry(ROAD_WIDTH, this.segmentLength);
    deckGeo.rotateX(-Math.PI / 2);

    const deckMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: 0.28,
      metalness: 0.55,
      emissive: 0x0a1c3d,
      emissiveIntensity: 0.72,
    });

    // Animated glowing road chevron strips overlaid slightly above deck (y = 0.015)
    const chevronStripGeo = new THREE.PlaneGeometry(ROAD_WIDTH - 1.2, this.segmentLength);
    chevronStripGeo.rotateX(-Math.PI / 2);
    const chevronMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: this.roadMarkingShaderUniforms.uTime,
        uColorCyan: { value: new THREE.Color(0x00f0ff) },
        uColorPink: { value: new THREE.Color(0xff2a85) },
      },
      vertexShader: `
        varying vec2 vUv;
        varying float vViewDepth;
        void main() {
          vUv = uv;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vViewDepth = -mvPosition.z;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColorCyan;
        uniform vec3 uColorPink;
        varying vec2 vUv;
        varying float vViewDepth;

        void main() {
          // 3 lane centers at u = 0.173, 0.5, 0.827
          float dLeft = abs(vUv.x - 0.173);
          float dCenter = abs(vUv.x - 0.5);
          float dRight = abs(vUv.x - 0.827);
          float laneDist = min(dLeft, min(dCenter, dRight));

          float mask = 1.0 - smoothstep(0.035, 0.085, laneDist);
          float chevronCoord = fract(vUv.y * 4.0 + uTime * 1.4 - laneDist * 5.2);
          float pulse = smoothstep(0.0, 0.12, chevronCoord) * (1.0 - smoothstep(0.18, 0.34, chevronCoord));

          // Animated edge runner pulses
          float edgeDist = min(vUv.x, 1.0 - vUv.x);
          float edgeMask = 1.0 - smoothstep(0.0, 0.025, edgeDist);
          float edgeWave = 0.55 + 0.45 * sin(vUv.y * 12.566 + uTime * 6.0);

          // Smooth horizon fog attenuation for crisp depth perception
          float fogFactor = exp(-pow(max(vViewDepth, 0.0) * 0.0072, 2.0));

          vec3 col = (uColorCyan * mask * pulse * 0.56 + uColorPink * edgeMask * edgeWave * 0.68) * fogFactor;
          float alpha = clamp(mask * pulse * 0.48 + edgeMask * edgeWave * 0.58, 0.0, 0.85) * fogFactor;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    // Curb rails & glowing strips
    const railGeo = new THREE.BoxGeometry(0.32, 0.44, this.segmentLength);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.38,
      metalness: 0.82,
    });
    const railNeonGeo = new THREE.BoxGeometry(0.14, 0.11, this.segmentLength);
    const railNeonMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });

    // Under-deck girder & support pylon for elevated highway depth
    const girderGeo = new THREE.BoxGeometry(ROAD_WIDTH + 0.4, 0.75, this.segmentLength);
    const pylonGeo = new THREE.BoxGeometry(1.1, 12, 1.1);
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x0a0f20,
      roughness: 0.6,
      metalness: 0.5,
    });

    // Overhead cyber gantry arch geometries
    const archPillarGeo = new THREE.BoxGeometry(0.42, 7.6, 0.48);
    const archBeamGeo = new THREE.BoxGeometry(ROAD_WIDTH + 2.2, 0.38, 0.48);
    const archMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.38,
      metalness: 0.78,
    });
    const archGlowTopGeo = new THREE.BoxGeometry(ROAD_WIDTH + 1.4, 0.12, 0.54);
    const archGlowPurpleMat = new THREE.MeshBasicMaterial({ color: 0xa855f7 });
    const archGlowCyanMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const archSideStripGeo = new THREE.BoxGeometry(0.12, 5.2, 0.52);

    this.disposables.push(
      deckGeo,
      deckMat,
      chevronStripGeo,
      chevronMat,
      railGeo,
      railMat,
      railNeonGeo,
      railNeonMat,
      girderGeo,
      pylonGeo,
      pylonMat,
      archPillarGeo,
      archBeamGeo,
      archMat,
      archGlowTopGeo,
      archGlowPurpleMat,
      archGlowCyanMat,
      archSideStripGeo
    );

    for (let i = 0; i < this.segmentCount; i++) {
      const group = new THREE.Group();

      const deck = new THREE.Mesh(deckGeo, deckMat);
      deck.position.y = 0;
      group.add(deck);

      const chevrons = new THREE.Mesh(chevronStripGeo, chevronMat);
      chevrons.position.y = 0.015;
      group.add(chevrons);

      const girder = new THREE.Mesh(girderGeo, pylonMat);
      girder.position.y = -0.4;
      group.add(girder);

      const railX = ROAD_WIDTH / 2 + 0.2;
      const lRail = new THREE.Mesh(railGeo, railMat);
      lRail.position.set(-railX, 0.22, 0);
      const rRail = new THREE.Mesh(railGeo, railMat);
      rRail.position.set(railX, 0.22, 0);

      const lNeon = new THREE.Mesh(railNeonGeo, railNeonMat);
      lNeon.position.set(-railX, 0.46, 0);
      const rNeon = new THREE.Mesh(railNeonGeo, railNeonMat);
      rNeon.position.set(railX, 0.46, 0);

      group.add(lRail, rRail, lNeon, rNeon);

      // Alternating cyber-gantries + support columns down into the canyon
      if (i % 2 === 0) {
        const lPylon = new THREE.Mesh(pylonGeo, pylonMat);
        lPylon.position.set(-railX + 0.6, -6.4, 0);
        const rPylon = new THREE.Mesh(pylonGeo, pylonMat);
        rPylon.position.set(railX - 0.6, -6.4, 0);

        const lPillar = new THREE.Mesh(archPillarGeo, archMat);
        lPillar.position.set(-railX - 0.35, 3.8, 0);
        const rPillar = new THREE.Mesh(archPillarGeo, archMat);
        rPillar.position.set(railX + 0.35, 3.8, 0);

        const topBeam = new THREE.Mesh(archBeamGeo, archMat);
        topBeam.position.set(0, 7.6, 0);

        const topGlow = new THREE.Mesh(
          archGlowTopGeo,
          i % 4 === 0 ? archGlowCyanMat : archGlowPurpleMat
        );
        topGlow.position.set(0, 7.42, 0);

        const lStrip = new THREE.Mesh(archSideStripGeo, archGlowPurpleMat);
        lStrip.position.set(-railX - 0.16, 3.6, 0);
        const rStrip = new THREE.Mesh(archSideStripGeo, archGlowCyanMat);
        rStrip.position.set(railX + 0.16, 3.6, 0);

        group.add(lPylon, rPylon, lPillar, rPillar, topBeam, topGlow, lStrip, rStrip);
      }

      const z = 12 - i * this.segmentLength;
      group.position.z = z;
      this.container.add(group);
      this.roadSegments.push({ group, z });
    }
  }

  private createAnimatedBuildingMaterial(
    accentColor: string,
    secondaryColor: string,
    phaseOffset: number,
    maxAnisotropy: number
  ): THREE.MeshStandardMaterial {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#070a18';
    ctx.fillRect(0, 0, 256, 512);

    const cols = 8;
    const rows = 28;
    const padX = 12;
    const padY = 10;
    const cellW = (256 - padX * 2) / cols;
    const cellH = (512 - padY * 2) / rows;

    for (let r = 0; r < rows; r++) {
      const floorBand = r % 7 === 0;
      const bandLit = floorBand || Math.random() < 0.42;
      for (let c = 0; c < cols; c++) {
        if (!bandLit && Math.random() < 0.72) continue;
        if (Math.random() < 0.25) continue;

        ctx.fillStyle = floorBand
          ? secondaryColor
          : Math.random() < 0.78
          ? accentColor
          : secondaryColor;
        ctx.globalAlpha = floorBand ? 0.95 : 0.45 + Math.random() * 0.5;
        ctx.fillRect(padX + c * cellW + 3, padY + r * cellH + 3, cellW - 6, cellH - 5);
      }
    }
    ctx.globalAlpha = 1;

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, maxAnisotropy);
    this.disposables.push(tex);

    const mat = new THREE.MeshStandardMaterial({
      color: 0x0b1024,
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: 0.95,
      roughness: 0.42,
      metalness: 0.58,
    });

    // Inject lightweight GPU vertical light-wave animation along skyscraper facades
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.animatedUniforms.uTime;
      shader.uniforms.uPhase = { value: phaseOffset };
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
         varying vec2 vCityUv;`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
         vCityUv = uv;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform float uPhase;
         varying vec2 vCityUv;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float scanWave = 0.78 + 0.38 * sin(vCityUv.y * 14.0 - uTime * 2.4 + uPhase);
         float shimmer = 0.9 + 0.18 * sin(uTime * 3.1 + uPhase * 2.0 + vCityUv.x * 6.0);
         totalEmissiveRadiance *= scanWave * shimmer;`
      );
    };
    mat.customProgramCacheKey = () => `cyber-tower-${phaseOffset.toFixed(1)}`;
    this.disposables.push(mat);
    return mat;
  }

  private createHoloSignTexture(
    bgHex: string,
    accentHex: string,
    motif: number
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 256, 128);

    // Outer neon frame
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 240, 112);

    ctx.fillStyle = accentHex;
    if (motif === 0) {
      // Angular cyber chevrons
      for (let i = 0; i < 4; i++) {
        const x = 36 + i * 48;
        ctx.beginPath();
        ctx.moveTo(x, 34);
        ctx.lineTo(x + 26, 64);
        ctx.lineTo(x, 94);
        ctx.lineTo(x + 14, 94);
        ctx.lineTo(x + 40, 64);
        ctx.lineTo(x + 14, 34);
        ctx.closePath();
        ctx.fill();
      }
    } else if (motif === 1) {
      // Equalizer bars
      const heights = [36, 74, 52, 86, 62, 80, 44, 68];
      heights.forEach((h, idx) => {
        ctx.fillRect(28 + idx * 25, 102 - h, 16, h);
      });
    } else {
      // Geometric cyber sun & grid stripes
      ctx.beginPath();
      ctx.arc(128, 64, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = bgHex;
      ctx.fillRect(88, 56, 80, 7);
      ctx.fillRect(88, 70, 80, 7);
      ctx.fillRect(88, 84, 80, 7);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.disposables.push(tex);
    return tex;
  }

  private buildMidgroundCity(maxAnisotropy: number): void {
    const mats = [
      this.createAnimatedBuildingMaterial('#00f0ff', '#38bdf8', 0.0, maxAnisotropy),
      this.createAnimatedBuildingMaterial('#ff2a85', '#a855f7', 2.1, maxAnisotropy),
      this.createAnimatedBuildingMaterial('#8b5cf6', '#00f0ff', 4.2, maxAnisotropy),
    ];

    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const spireGeo = new THREE.CylinderGeometry(0.08, 0.22, 1, 6);
    const trimCyanMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
    const trimPinkMat = new THREE.MeshBasicMaterial({ color: 0xff2a85 });
    const trimVioletMat = new THREE.MeshBasicMaterial({ color: 0xa855f7 });

    const holoGeo = new THREE.PlaneGeometry(5.6, 2.8);
    const holoMats = [
      this.createHoloSignTexture('#061224', '#00f0ff', 0),
      this.createHoloSignTexture('#1e0824', '#ff2a85', 1),
      this.createHoloSignTexture('#120c2b', '#a855f7', 2),
    ].map(
      (tex) =>
        new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide,
        })
    );

    this.disposables.push(
      unitBoxGeo,
      spireGeo,
      trimCyanMat,
      trimPinkMat,
      trimVioletMat,
      holoGeo,
      ...holoMats
    );

    const pairsCount = 16;
    const beaconPositions: Array<{ x: number; y: number; z: number; color: number }> = [];

    for (let i = 0; i < pairsCount; i++) {
      const z = 14 - i * (this.midgroundSpan / pairsCount);

      ([-1, 1] as const).forEach((side, sIdx) => {
        const group = new THREE.Group();
        const w = 7.5 + ((i * 3 + sIdx) % 5) * 1.4;
        const d = 8 + ((i + sIdx * 2) % 4) * 1.8;
        const h = 24 + ((i * 7 + sIdx * 3) % 9) * 4.5;

        const mat = mats[(i + sIdx) % mats.length];
        const trimMat =
          (i + sIdx) % 3 === 0
            ? trimCyanMat
            : (i + sIdx) % 3 === 1
            ? trimPinkMat
            : trimVioletMat;

        // 1. Primary Tower Shaft
        const baseMesh = new THREE.Mesh(unitBoxGeo, mat);
        baseMesh.scale.set(w, h, d);
        baseMesh.position.y = h * 0.5 - 11.5;
        group.add(baseMesh);

        // 2. Stepped Upper Crown
        const crownW = w * 0.68;
        const crownH = 5 + (i % 3) * 2.5;
        const crownD = d * 0.68;
        const crownMesh = new THREE.Mesh(unitBoxGeo, mat);
        crownMesh.scale.set(crownW, crownH, crownD);
        const topBaseY = h - 11.5;
        crownMesh.position.y = topBaseY + crownH * 0.5;
        group.add(crownMesh);

        // 3. Glowing Horizontal Roof Rim & Vertical Edge Strip facing the highway
        const roofRim = new THREE.Mesh(unitBoxGeo, trimMat);
        roofRim.scale.set(crownW + 0.3, 0.35, crownD + 0.3);
        roofRim.position.y = topBaseY + crownH;
        group.add(roofRim);

        const edgeStrip = new THREE.Mesh(unitBoxGeo, trimMat);
        edgeStrip.scale.set(0.24, h * 0.86, 0.24);
        edgeStrip.position.set(-side * (w * 0.5 - 0.1), h * 0.45 - 11.5, d * 0.48);
        group.add(edgeStrip);

        // 4. Rooftop Spire Antenna
        const spireH = 4.5 + (i % 4) * 1.8;
        const spire = new THREE.Mesh(spireGeo, trimMat);
        spire.scale.set(1, spireH, 1);
        spire.position.y = topBaseY + crownH + spireH * 0.5;
        group.add(spire);

        // 5. Holographic Neon Billboard facing player on select towers
        if (i % 2 === sIdx) {
          const holoMat = holoMats[(i + sIdx) % holoMats.length];
          const holo = new THREE.Mesh(holoGeo, holoMat);
          holo.name = 'holo-sign';
          holo.position.set(-side * (w * 0.5 + 0.5), 7.5 + (i % 3) * 2.4, d * 0.25);
          holo.rotation.y = side * -0.35;
          group.add(holo);
        }

        const xOffset = side * (ROAD_WIDTH / 2 + 7.5 + w * 0.5 + (i % 3) * 2.8);
        group.position.set(xOffset, 0, z);
        this.container.add(group);
        this.midgroundTowers.push({ group, z, side });

        beaconPositions.push({
          x: xOffset,
          y: topBaseY + crownH + spireH + 0.3,
          z,
          color: (i + sIdx) % 2 === 0 ? 0xff2a85 : 0x00f0ff,
        });
      });
    }

    // Instanced rooftop aviation beacons (1 draw call for all 32 beacons!)
    const beaconGeo = new THREE.SphereGeometry(0.32, 8, 8);
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.beaconInstancedMesh = new THREE.InstancedMesh(
      beaconGeo,
      beaconMat,
      beaconPositions.length
    );
    this.beaconInstancedMesh.frustumCulled = false;

    const c = new THREE.Color();
    beaconPositions.forEach((b, idx) => {
      this.beaconMeta.push({ x: b.x, y: b.y });
      _dummy.position.set(b.x, b.y, b.z);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      this.beaconInstancedMesh.setMatrixAt(idx, _dummy.matrix);
      c.setHex(b.color);
      this.beaconInstancedMesh.setColorAt(idx, c);
    });
    this.beaconInstancedMesh.instanceMatrix.needsUpdate = true;
    if (this.beaconInstancedMesh.instanceColor) {
      this.beaconInstancedMesh.instanceColor.needsUpdate = true;
    }
    this.container.add(this.beaconInstancedMesh);
    this.disposables.push(beaconGeo, beaconMat);
  }

  private buildDistantMegaCity(): void {
    // 44 colossal background mega-structures rendered in ONE InstancedMesh draw call
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x0c1129,
      emissive: 0x1e1b4b,
      emissiveIntensity: 0.75,
      roughness: 0.55,
      metalness: 0.45,
    });

    const count = 44;
    this.distantInstancedMesh = new THREE.InstancedMesh(geo, mat, count);
    this.distantInstancedMesh.frustumCulled = false;

    const palette = [0x0ea5e9, 0x7c3aed, 0xdb2777, 0x312e81];
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = 12 - Math.floor(i / 2) * (this.distantSpan / (count / 2));
      const sx = 12 + (i % 5) * 3.5;
      const sz = 12 + ((i * 3) % 4) * 3.5;
      const sy = 52 + ((i * 11) % 7) * 11;
      const x = side * (36 + (i % 4) * 9.5);
      const y = sy * 0.5 - 14;

      this.distantTowers.push({ x, y, z, sx, sy, sz });
      _dummy.position.set(x, y, z);
      _dummy.scale.set(sx, sy, sz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      this.distantInstancedMesh.setMatrixAt(i, _dummy.matrix);

      color.setHex(palette[i % palette.length]);
      this.distantInstancedMesh.setColorAt(i, color);
    }

    this.distantInstancedMesh.instanceMatrix.needsUpdate = true;
    if (this.distantInstancedMesh.instanceColor) {
      this.distantInstancedMesh.instanceColor.needsUpdate = true;
    }

    this.container.add(this.distantInstancedMesh);
    this.disposables.push(geo, mat);
  }

  private buildMovingLightsAndTraffic(): void {
    // 1. Flying Cyber-Traffic Light Streams (36 aerial cruisers in 1 InstancedMesh draw call)
    const craftGeo = new THREE.BoxGeometry(0.55, 0.24, 3.6);
    const craftMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const craftCount = 36;

    this.trafficInstancedMesh = new THREE.InstancedMesh(craftGeo, craftMat, craftCount);
    this.trafficInstancedMesh.frustumCulled = false;

    const color = new THREE.Color();
    for (let i = 0; i < craftCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dir: -1 | 1 = i % 3 === 0 ? 1 : -1;
      const craft: TrafficCraft = {
        x: side * (11 + (i % 5) * 6.5),
        y: 8.5 + (i % 6) * 3.4,
        z: 10 - (i / craftCount) * 230,
        speed: 22 + (i % 5) * 8,
        dir,
        length: 0.7 + (i % 4) * 0.45,
        phase: i * 0.7,
      };
      this.trafficCrafts.push(craft);

      color.setHex(dir === -1 ? 0x00f0ff : i % 4 === 0 ? 0xfacc15 : 0xff2a85);
      this.trafficInstancedMesh.setColorAt(i, color);
    }
    if (this.trafficInstancedMesh.instanceColor) {
      this.trafficInstancedMesh.instanceColor.needsUpdate = true;
    }
    this.container.add(this.trafficInstancedMesh);

    // 2. Sweeping Volumetric Rooftop Sky-Beams (10 beams in 1 InstancedMesh draw call)
    const beamGeo = new THREE.ConeGeometry(4.2, 68, 12, 1, true);
    beamGeo.translate(0, 34, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.085,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamCount = 10;
    this.skyBeamInstancedMesh = new THREE.InstancedMesh(beamGeo, beamMat, beamCount);
    this.skyBeamInstancedMesh.frustumCulled = false;

    for (let i = 0; i < beamCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const beam: SkyBeamData = {
        x: side * (24 + (i % 3) * 10),
        y: 14 + (i % 3) * 6,
        z: -24 - i * 19,
        baseTiltX: -0.15 + (i % 3) * 0.12,
        baseTiltZ: side * -0.22,
        phase: i * 1.15,
      };
      this.skyBeams.push(beam);
      color.setHex(i % 2 === 0 ? 0x00f0ff : 0xc026d3);
      this.skyBeamInstancedMesh.setColorAt(i, color);
    }
    if (this.skyBeamInstancedMesh.instanceColor) {
      this.skyBeamInstancedMesh.instanceColor.needsUpdate = true;
    }
    this.container.add(this.skyBeamInstancedMesh);

    this.disposables.push(craftGeo, craftMat, beamGeo, beamMat);
  }

  public applyQuality(quality: GraphicsQuality): void {
    this.quality = quality;

    this.skyBeamInstancedMesh.visible = quality === 'high';
    this.trafficInstancedMesh.visible = quality !== 'low';

    // Hide holo signs on low quality to minimize overdraw
    for (let i = 0; i < this.midgroundTowers.length; i++) {
      const holo = this.midgroundTowers[i].group.getObjectByName('holo-sign');
      if (holo) {
        holo.visible = quality !== 'low';
      }
    }
  }

  public update(delta: number, worldSpeed: number): void {
    this.elapsedTime += delta;
    this.animatedUniforms.uTime.value = this.elapsedTime;
    this.roadMarkingShaderUniforms.uTime.value += delta * (0.6 + worldSpeed * 0.065);

    const dz = worldSpeed * delta;

    if (this.canyonGridTex) {
      this.canyonGridTex.offset.y = (this.canyonGridTex.offset.y + dz * 0.0875) % 1;
    }

    // 1. Road Segments Pool
    for (let i = 0; i < this.roadSegments.length; i++) {
      const seg = this.roadSegments[i];
      seg.z += dz;
      if (seg.z > this.segmentLength) {
        seg.z -= this.totalRoadLength;
      }
      seg.group.position.z = seg.z;
    }

    // 2. Midground Cyber-Skyscrapers Pool
    for (let i = 0; i < this.midgroundTowers.length; i++) {
      const t = this.midgroundTowers[i];
      t.z += dz;
      if (t.z > 24) {
        t.z -= this.midgroundSpan;
      }
      t.group.position.z = t.z;
    }

    // 3. Rooftop Aviation Beacons (paired with midground towers)
    for (let i = 0; i < this.midgroundTowers.length; i++) {
      const t = this.midgroundTowers[i];
      const meta = this.beaconMeta[i];
      _dummy.position.set(meta.x, meta.y, t.z);
      const pulse = 0.75 + 0.55 * Math.sin(this.elapsedTime * 5.2 + i * 0.9);
      _dummy.scale.setScalar(pulse);
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      this.beaconInstancedMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.beaconInstancedMesh.instanceMatrix.needsUpdate = true;

    // 4. Distant Mega-Towers Parallax Scroll (InstancedMesh)
    const distantDz = dz * 0.45; // Subtle parallax gives immense scale and depth perception!
    for (let i = 0; i < this.distantTowers.length; i++) {
      const d = this.distantTowers[i];
      d.z += distantDz;
      if (d.z > 24) {
        d.z -= this.distantSpan;
      }
      _dummy.position.set(d.x, d.y, d.z);
      _dummy.scale.set(d.sx, d.sy, d.sz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      this.distantInstancedMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.distantInstancedMesh.instanceMatrix.needsUpdate = true;

    // 5. Moving Flying Background Traffic Lights
    if (this.trafficInstancedMesh.visible) {
      for (let i = 0; i < this.trafficCrafts.length; i++) {
        const c = this.trafficCrafts[i];
        c.z += (c.speed * c.dir + worldSpeed * 0.4) * delta;
        if (c.z > 22) c.z -= 235;
        if (c.z < -215) c.z += 235;

        const hoverY = c.y + Math.sin(this.elapsedTime * 2.2 + c.phase) * 0.35;
        _dummy.position.set(c.x, hoverY, c.z);
        _dummy.scale.set(1, 1, c.length);
        _dummy.rotation.set(0, 0, 0);
        _dummy.updateMatrix();
        this.trafficInstancedMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.trafficInstancedMesh.instanceMatrix.needsUpdate = true;
    }

    // 6. Sweeping Sky-Beams (High Quality)
    if (this.skyBeamInstancedMesh.visible && this.quality === 'high') {
      for (let i = 0; i < this.skyBeams.length; i++) {
        const b = this.skyBeams[i];
        _dummy.position.set(b.x, b.y, b.z);
        _dummy.scale.setScalar(1);
        _dummy.rotation.set(
          b.baseTiltX + Math.sin(this.elapsedTime * 0.65 + b.phase) * 0.16,
          0,
          b.baseTiltZ + Math.cos(this.elapsedTime * 0.5 + b.phase) * 0.18
        );
        _dummy.updateMatrix();
        this.skyBeamInstancedMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.skyBeamInstancedMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.beaconInstancedMesh?.dispose();
    this.distantInstancedMesh?.dispose();
    this.trafficInstancedMesh?.dispose();
    this.skyBeamInstancedMesh?.dispose();
    this.disposables.forEach((d) => d.dispose());
  }
}
