import * as THREE from 'three';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

const _dummy = new THREE.Object3D();

export class ParticleSystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly particles: Particle[] = [];
  private readonly geometry: THREE.OctahedronGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly maxCount: number;
  private cursor = 0;

  constructor(maxCount = 140) {
    this.maxCount = maxCount;
    this.geometry = new THREE.OctahedronGeometry(0.11, 0);
    this.material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
    });

    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, maxCount);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < maxCount; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        scale: 0,
        color: new THREE.Color(0x00f0ff),
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
      this.mesh.setColorAt(i, this.particles[i].color);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public emitBurst(
    x: number,
    y: number,
    z: number,
    hexColor: number,
    count: number,
    speedScale = 1
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % this.maxCount;

      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.35;
      p.y = y + (Math.random() - 0.5) * 0.35;
      p.z = z + (Math.random() - 0.5) * 0.35;

      const angle = Math.random() * Math.PI * 2;
      const radial = (2.2 + Math.random() * 4.5) * speedScale;
      p.vx = Math.cos(angle) * radial;
      p.vy = (2.0 + Math.random() * 5.0) * speedScale;
      p.vz = (Math.sin(angle) * radial) + 3.0;

      p.maxLife = 0.35 + Math.random() * 0.3;
      p.life = p.maxLife;
      p.scale = 0.65 + Math.random() * 0.9;
      p.color.setHex(hexColor);
      this.mesh.setColorAt((this.cursor - 1 + this.maxCount) % this.maxCount, p.color);
    }
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
  }

  public reset(): void {
    for (let i = 0; i < this.maxCount; i++) {
      this.particles[i].active = false;
      _dummy.position.set(0, -100, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public update(delta: number, worldSpeed: number): void {
    let anyChanged = false;

    for (let i = 0; i < this.maxCount; i++) {
      const p = this.particles[i];
      if (!p.active) continue;

      anyChanged = true;
      p.life -= delta;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      p.vy -= 14 * delta;
      p.x += p.vx * delta;
      p.y += p.vy * delta;
      p.z += (p.vz + worldSpeed * 0.45) * delta;

      const ratio = p.life / p.maxLife;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.life * 8, p.life * 6, 0);
      _dummy.scale.setScalar(p.scale * ratio);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }

    if (anyChanged) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.mesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
