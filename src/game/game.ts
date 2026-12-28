import * as THREE from "three";
import { AdaptiveEngine, type AdaptiveShift, type GameMode } from "./adaptive";
import { DeepAudio } from "./audio";
import {
  buildAbyssWorld,
  createCockpitRig,
  createLeviathan,
  depthFromZ,
  trenchCenterX,
  trenchCenterY,
  WORLD_LENGTH,
  type CockpitRig,
  type LeviathanRig,
  type WorldData,
} from "./world";

export interface HudSnapshot {
  depthM: number;
  beaconsFound: number;
  beaconsTotal: number;
  hull: number;
  maxHull: number;
  noise01: number;
  silentMode: boolean;
  silentBuf01: number;
  sonarCd01: number;
  sonarReady: boolean;
  danger01: number;
  leviathanState: string;
  leviathanDist: number;
  adaptiveLevel: number;
  score: number;
  nextBeaconDist: number;
  activePerks: string[];
  mode: GameMode;
}

export interface RunResult {
  won: boolean;
  mode: GameMode;
  depthM: number;
  beaconsFound: number;
  stealthEscapes: number;
  score: number;
  adaptiveLevel: number;
  shift: AdaptiveShift | null;
}

export interface GameCallbacks {
  onHud: (hud: HudSnapshot) => void;
  onToast: (title: string, detail: string, tone: "cyan" | "amber" | "crimson" | "emerald") => void;
  onEnd: (res: RunResult) => void;
}

export class NadirGame {
  private canvas: HTMLCanvasElement;
  private radarCanvas: HTMLCanvasElement | null = null;
  private radarCtx: CanvasRenderingContext2D | null = null;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private fog: THREE.FogExp2;
  private cockpit: CockpitRig;
  private world: WorldData | null = null;
  private leviathan: LeviathanRig | null = null;

  readonly adaptive = new AdaptiveEngine();
  readonly audio = new DeepAudio();
  private cb: GameCallbacks;

  private running = false;
  private mode: GameMode = "palung";
  private animId = 0;
  private lastTs = 0;
  private clockT = 0;

  // Player submarine state
  private subPos = new THREE.Vector3(0, 0, 0);
  private subVel = new THREE.Vector3(0, 0, 0);
  private inputX = 0;
  private inputY = 0;
  private keys = new Set<string>();
  private hull = 3;
  private maxHull = 3;
  private invulnTimer = 0;
  private shake = 0;

  // Stealth & Sonar
  private silentMode = false;
  private silentBuf = 15;
  private silentBufMax = 15;
  private noise01 = 0.2;
  private sonarCooldown = 0;
  private sonarWaveActive = false;
  private sonarWaveRadius = 0;
  private sonarWaveOrigin = new THREE.Vector3();
  private sonarMaxRadius = 115;

  // Progression & Perks
  private beaconsFound = 0;
  private beaconTimer = 0;
  private recentHit = false;
  private runStealthEscapes = 0;
  private score = 0;
  private perkQuietHull = false;
  private perkLongSonar = false;
  private perkPressureShield = false;
  private creakTimer = 7;
  private rumbleTimer = 5;
  private hudAccum = 0;

  constructor(canvas: HTMLCanvasElement, cb: GameCallbacks) {
    this.canvas = canvas;
    this.cb = cb;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x02080e);
    this.fog = new THREE.FogExp2(0x020a12, 0.022);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 180);
    this.scene.add(this.camera);

    const hemi = new THREE.HemisphereLight(0x164e63, 0x020617, 0.72);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0x38bdf8, 0.45);
    dir.position.set(10, 20, 15);
    this.scene.add(dir);

    this.cockpit = createCockpitRig(this.camera);

    // Build initial world for atmospheric title screen
    this.rebuildWorld(14.5);

    window.addEventListener("resize", this.onResize);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);

    // Expose read-only state hook for automated verification
    (window as unknown as Record<string, unknown>).__nadir = {
      getState: () => ({
        running: this.running,
        mode: this.mode,
        depthM: depthFromZ(this.subPos.z),
        beaconsFound: this.beaconsFound,
        hull: this.hull,
        silentMode: this.silentMode,
        sonarWaveActive: this.sonarWaveActive,
        adaptiveLevel: this.adaptive.getDisplayLevel(this.mode),
        leviathanState: this.leviathan?.state ?? "none",
      }),
      triggerSonar: () => this.triggerSonar(),
      toggleSilent: () => this.toggleSilent(),
      getAdaptive: () => ({ ...this.adaptive.state }),
      simAdaptive: () => {
        const start = this.adaptive.state.level;
        const up1 = this.adaptive.recordBeaconRecovered(14, false, "palung");
        const up2 = this.adaptive.recordBeaconRecovered(15, false, "palung");
        const up3 = this.adaptive.recordStealthEscape("palung");
        const afterUp = this.adaptive.state.level;
        this.adaptive.recordHullHit("palung");
        const down1 = this.adaptive.recordHullHit("palung");
        const afterDown = this.adaptive.state.level;
        return { start, afterUp, afterDown, upShift: up1 || up2 || up3, downShift: down1 };
      },
    };

    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  setRadarCanvas(c: HTMLCanvasElement | null) {
    this.radarCanvas = c;
    this.radarCtx = c ? c.getContext("2d") : null;
  }

  private rebuildWorld(halfWidth: number) {
    if (this.world) this.world.dispose();
    if (this.leviathan) this.scene.remove(this.leviathan.group);
    this.world = buildAbyssWorld(this.scene, halfWidth);
    this.leviathan = createLeviathan(this.scene);
  }

  startRun(mode: GameMode) {
    this.mode = mode;
    const params = this.adaptive.getParams(mode);
    this.rebuildWorld(params.trenchHalfWidth);
    this.fog.density = params.fogDensity;

    this.subPos.set(trenchCenterX(0), trenchCenterY(0), 0);
    this.subVel.set(0, 0, -5);
    this.inputX = 0;
    this.inputY = 0;
    this.maxHull = mode === "ekstrem" ? 2 : 3;
    this.hull = this.maxHull;
    this.invulnTimer = 0;
    this.shake = 0;

    this.silentMode = false;
    this.silentBufMax = params.silentBufferSec;
    this.silentBuf = this.silentBufMax;
    this.noise01 = 0.25;
    this.sonarCooldown = 0;
    this.sonarWaveActive = false;
    this.sonarWaveRadius = 0;

    this.beaconsFound = 0;
    this.beaconTimer = 0;
    this.recentHit = false;
    this.runStealthEscapes = 0;
    this.score = 0;
    this.perkQuietHull = false;
    this.perkLongSonar = false;
    this.perkPressureShield = false;
    this.creakTimer = params.pressureCreakInterval;
    this.rumbleTimer = 4.5;

    if (this.leviathan) {
      this.leviathan.pos.set(trenchCenterX(-52) + 4, trenchCenterY(-52) + 1.5, -52);
      this.leviathan.group.position.copy(this.leviathan.pos);
      this.leviathan.state = "patrol";
      this.leviathan.stateTimer = 4;
      this.leviathan.attackCooldown = 0;
      this.leviathan.closePassTracked = false;
    }

    this.running = true;
    this.audio.startAmbient();
    // Initial welcoming sonar ping so the abyss immediately reveals its wireframe majesty
    this.triggerSonar(true);
    this.pushHud();
  }

  stopRun() {
    this.running = false;
    this.silentMode = false;
    this.audio.stopAmbient();
  }

  setJoystick(x: number, y: number) {
    this.inputX = Math.max(-1, Math.min(1, x));
    this.inputY = Math.max(-1, Math.min(1, y));
  }

  triggerSonar(free = false) {
    if (!this.running && !free) return;
    if (!free && this.sonarCooldown > 0) return;

    const params = this.adaptive.getParams(this.mode);
    this.sonarCooldown = free ? 0.5 : params.sonarCooldownSec;
    this.sonarWaveActive = true;
    this.sonarWaveRadius = 2;
    this.sonarWaveOrigin.copy(this.subPos);
    this.sonarMaxRadius = this.perkLongSonar ? 148 : 112;

    if (this.world) {
      this.world.sonarSphere.visible = true;
      this.world.sonarSphere.position.copy(this.subPos);
      this.world.sonarSphere.scale.setScalar(2);
      this.world.sonarSphereMat.opacity = 0.42;
    }

    // Sonar ping emits an acoustic spike (unless free intro ping)
    if (!free) {
      const spike = this.perkQuietHull ? 0.58 : 0.78;
      this.noise01 = Math.min(1, Math.max(this.noise01, spike));
      this.audio.playSonarPing(this.perkLongSonar ? 1.35 : 1.0);
    }
  }

  toggleSilent() {
    if (!this.running) return;
    if (!this.silentMode && this.silentBuf < 1.2) {
      this.cb.onToast("Cadangan Senyap Habis", "Tunggu oksigen senyap terisi kembali", "amber");
      return;
    }
    this.silentMode = !this.silentMode;
    this.audio.playStealthToggle(this.silentMode);
  }

  private onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.cockpit.updateAspect(this.camera.aspect);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    this.keys.add(e.code);
    if (!this.running) return;
    if (e.code === "Space" || e.code === "KeyE") {
      e.preventDefault();
      this.triggerSonar();
    } else if (e.code === "ShiftLeft" || e.code === "ShiftRight" || e.code === "KeyQ") {
      e.preventDefault();
      this.toggleSilent();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private loop = (ts: number) => {
    this.animId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    this.clockT += dt;

    if (this.running) {
      this.updateGame(dt);
    } else {
      this.updateAttract(dt);
    }
    this.renderer.render(this.scene, this.camera);
  };

  private updateAttract(dt: number) {
    // Atmospheric slow descent preview on title screen
    const z = -22 - ((this.clockT * 4.5) % 180);
    const cx = trenchCenterX(z);
    const cy = trenchCenterY(z);
    this.camera.position.set(cx + Math.sin(this.clockT * 0.45) * 2.2, cy + Math.cos(this.clockT * 0.35) * 1.1, z);
    this.camera.rotation.set(
      Math.sin(this.clockT * 0.3) * 0.04,
      Math.sin(this.clockT * 0.25) * 0.08,
      Math.sin(this.clockT * 0.4) * 0.035
    );

    // Subtle periodic sonar glow on title
    const pulse = (Math.sin(this.clockT * 1.35) + 1) * 0.5;
    if (this.world) {
      for (const w of this.world.wallWireMats) {
        w.mat.opacity = 0.05 + pulse * 0.08;
      }
      this.updateAmbientWorld(dt, this.camera.position, 1.0);
    }
    if (this.leviathan) {
      const lz = z - 26;
      const lx = trenchCenterX(lz) + Math.sin(this.clockT * 0.55) * 5.2;
      const ly = trenchCenterY(lz) + 3.4 + Math.cos(this.clockT * 0.45) * 1.1;
      this.leviathan.group.position.set(lx, ly, lz);
      this.leviathan.group.rotation.y = Math.cos(this.clockT * 0.55) * 0.55 + Math.PI * 0.42;
      this.leviathan.wireMat.opacity = 0.16 + pulse * 0.34;
      this.animateLeviathanBody(this.clockT);
    }
  }

  private updateGame(dt: number) {
    const params = this.adaptive.getParams(this.mode);
    this.beaconTimer += dt;
    if (this.invulnTimer > 0) this.invulnTimer -= dt;
    if (this.sonarCooldown > 0) this.sonarCooldown = Math.max(0, this.sonarCooldown - dt);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.8);

    // Combine touch joystick + keyboard
    let kx = this.inputX;
    let ky = this.inputY;
    if (this.keys.has("ArrowLeft") || this.keys.has("KeyA")) kx -= 1;
    if (this.keys.has("ArrowRight") || this.keys.has("KeyD")) kx += 1;
    if (this.keys.has("ArrowUp") || this.keys.has("KeyW")) ky += 1;
    if (this.keys.has("ArrowDown") || this.keys.has("KeyS")) ky -= 1;
    kx = Math.max(-1, Math.min(1, kx));
    ky = Math.max(-1, Math.min(1, ky));

    // Silent mode buffer management
    if (this.silentMode) {
      if (this.mode !== "bebas") {
        this.silentBuf -= dt;
        if (this.silentBuf <= 0) {
          this.silentBuf = 0;
          this.silentMode = false;
          this.audio.playStealthToggle(false);
          this.cb.onToast("Mode Senyap Berakhir", "Mesin & lampu menyala otomatis", "amber");
        }
      }
    } else {
      this.silentBuf = Math.min(this.silentBufMax, this.silentBuf + dt * 1.15);
    }

    // Submersible physics: forward descent + lateral/vertical steering
    const forwardTarget = this.silentMode ? -2.2 : -11.8 - (this.mode === "ekstrem" ? 1.5 : 0);
    const steerSpeed = this.silentMode ? 4.2 : 11.2;
    this.subVel.x += (kx * steerSpeed - this.subVel.x) * Math.min(1, dt * 4.5);
    this.subVel.y += (ky * (steerSpeed * 0.78) - this.subVel.y) * Math.min(1, dt * 4.5);
    this.subVel.z += (forwardTarget - this.subVel.z) * Math.min(1, dt * 2.4);

    this.subPos.addScaledVector(this.subVel, dt);

    // Clamp inside trench canyon walls with scrape feedback
    const cx = trenchCenterX(this.subPos.z);
    const cy = trenchCenterY(this.subPos.z);
    const maxX = params.trenchHalfWidth - 1.7;
    const maxY = 8.4;

    if (Math.abs(this.subPos.x - cx) > maxX) {
      this.subPos.x = cx + Math.sign(this.subPos.x - cx) * maxX;
      this.subVel.x *= -0.35;
      if (!this.silentMode) this.noise01 = Math.min(1, this.noise01 + 0.14);
    }
    if (Math.abs(this.subPos.y - cy) > maxY) {
      this.subPos.y = cy + Math.sign(this.subPos.y - cy) * maxY;
      this.subVel.y *= -0.35;
    }

    // Acoustic noise model
    const moveMag = Math.hypot(this.subVel.x, this.subVel.y) / 11;
    let baseNoise = this.silentMode ? 0.04 : 0.24 + moveMag * 0.36;
    if (this.perkQuietHull) baseNoise *= 0.75;
    this.noise01 += (baseNoise - this.noise01) * Math.min(1, dt * 2.6);

    // Cockpit lighting & visual response to Mode Senyap
    const lightTarget = this.silentMode ? 2.2 : 44;
    this.cockpit.headlightL.intensity += (lightTarget - this.cockpit.headlightL.intensity) * Math.min(1, dt * 6);
    this.cockpit.headlightR.intensity = this.cockpit.headlightL.intensity;
    this.cockpit.coneMat.opacity += ((this.silentMode ? 0.008 : 0.14) - this.cockpit.coneMat.opacity) * Math.min(1, dt * 6);
    this.cockpit.statusLedMat.color.setHex(this.silentMode ? 0xef4444 : 0x22d3ee);
    this.cockpit.cockpitLight.color.setHex(this.silentMode ? 0x991b1b : 0x2dd4bf);
    this.cockpit.cockpitLight.intensity = this.silentMode ? 0.55 : 0.95;

    // Camera follows sub with subtle inertia & shake
    const sx = (Math.random() - 0.5) * this.shake * 0.45;
    const sy = (Math.random() - 0.5) * this.shake * 0.45;
    this.camera.position.set(this.subPos.x + sx, this.subPos.y + sy, this.subPos.z);
    this.camera.rotation.set(
      this.subVel.y * 0.014,
      -this.subVel.x * 0.015,
      -this.subVel.x * 0.022
    );

    // Update 3D Sonar Pulse Wave
    if (this.sonarWaveActive && this.world) {
      this.sonarWaveRadius += dt * 52;
      this.world.sonarSphere.scale.setScalar(this.sonarWaveRadius);
      const frac = this.sonarWaveRadius / this.sonarMaxRadius;
      this.world.sonarSphereMat.opacity = Math.max(0, (1 - frac) * 0.32);
      if (this.sonarWaveRadius >= this.sonarMaxRadius) {
        this.sonarWaveActive = false;
        this.world.sonarSphere.visible = false;
      }
    }

    // Update world wireframes, obstacles, beacons, ambient life
    if (this.world) {
      this.updateSonarWireframes(dt);
      this.updateAmbientWorld(dt, this.subPos, params.guideBrightness);
      this.checkObstacles();
      this.checkBeacons();
    }

    // Update Leviathan acoustic hunter AI
    let danger01 = 0;
    if (this.leviathan) {
      danger01 = this.updateLeviathan(dt, params.leviathanHearing, params.leviathanSpeed);
    }

    // Pressure creaks
    this.creakTimer -= dt;
    if (this.creakTimer <= 0) {
      const depth01 = depthFromZ(this.subPos.z) / 3000;
      this.audio.playPressureGroan(0.45 + depth01 * 0.55);
      this.creakTimer = params.pressureCreakInterval * (0.75 + Math.random() * 0.5);
    }

    // Ambient sound update
    const depth01 = depthFromZ(this.subPos.z) / 3000;
    this.audio.updateAmbient(dt, moveMag, this.silentMode, depth01, danger01);

    // Passive depth score
    this.score += dt * (this.mode === "ekstrem" ? 18 : 10);

    // Check trench bottom completion (3,000m) or all 5 beacons recovered
    if (this.beaconsFound >= 5 || this.subPos.z <= -WORLD_LENGTH - 8) {
      this.finishRun(this.beaconsFound >= 5 || this.mode === "bebas");
      return;
    }

    // Throttled HUD + radar redraw
    this.hudAccum += dt;
    if (this.hudAccum >= 0.06) {
      this.hudAccum = 0;
      this.pushHud(danger01);
      this.renderRadar();
    }
  }

  private updateSonarWireframes(dt: number) {
    if (!this.world) return;
    const decay = this.perkLongSonar ? 0.34 : 0.48;

    for (const w of this.world.wallWireMats) {
      let target = 0.035;
      if (this.sonarWaveActive) {
        const d = Math.abs(w.z - this.sonarWaveOrigin.z);
        if (Math.abs(d - this.sonarWaveRadius) < 16) {
          target = 0.52;
        }
      }
      w.mat.opacity = target > w.mat.opacity ? target : Math.max(0.035, w.mat.opacity - dt * decay);
    }

    for (const ob of this.world.obstacles) {
      let target = 0.04;
      if (this.sonarWaveActive) {
        const d = Math.hypot(ob.x - this.sonarWaveOrigin.x, ob.y - this.sonarWaveOrigin.y, ob.z - this.sonarWaveOrigin.z);
        if (Math.abs(d - this.sonarWaveRadius) < 15) target = 0.78;
      }
      ob.wireMat.opacity = target > ob.wireMat.opacity ? target : Math.max(0.04, ob.wireMat.opacity - dt * decay);
    }

    for (const b of this.world.beacons) {
      if (b.recovered) continue;
      b.halo.rotation.z += dt * 1.4;
      b.halo.rotation.x = Math.sin(this.clockT * 1.6 + b.id) * 0.45;
      b.light.intensity = 15 + Math.sin(this.clockT * 4.5 + b.id) * 6;
      if (this.sonarWaveActive) {
        const d = b.pos.distanceTo(this.sonarWaveOrigin);
        if (Math.abs(d - this.sonarWaveRadius) < 18) b.wireMat.opacity = 0.95;
      }
      b.wireMat.opacity = Math.max(0.22, b.wireMat.opacity - dt * 0.35);
    }
  }

  private updateAmbientWorld(dt: number, refPos: THREE.Vector3, guideBrightness: number) {
    if (!this.world) return;
    // Animate jellyfish
    for (const j of this.world.jellies) {
      j.group.position.y = j.baseY + Math.sin(this.clockT * j.speed + j.phase) * 1.1;
      const sc = 1 + Math.sin(this.clockT * j.speed * 2 + j.phase) * 0.08;
      j.group.scale.set(sc, 1 / sc, sc);
    }
    // Animate hydrothermal vent glow
    for (const v of this.world.vents) {
      v.light.intensity = 7 + Math.sin(this.clockT * 5 + v.phase) * 3;
    }
    // Wrap marine snow around player
    const attr = this.world.marineSnow.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i++) {
      let x = attr.getX(i);
      let y = attr.getY(i) + dt * 0.35;
      let z = attr.getZ(i);
      if (z > refPos.z + 10) z -= 70;
      if (z < refPos.z - 60) z += 70;
      if (x > refPos.x + 22) x -= 44;
      if (x < refPos.x - 22) x += 44;
      if (y > refPos.y + 14) y -= 28;
      if (y < refPos.y - 14) y += 28;
      attr.setXYZ(i, x, y, z);
    }
    attr.needsUpdate = true;

    // Update bioluminescent guide current curving toward next unrecovered beacon
    const nextB = this.world.beacons.find((b) => !b.recovered);
    const gAttr = this.world.guideLine.geometry.getAttribute("position") as THREE.BufferAttribute;
    this.world.guideMat.opacity = Math.min(0.92, (this.silentMode ? 0.25 : 0.45) * guideBrightness);
    if (nextB) {
      for (let i = 0; i < gAttr.count; i++) {
        const u = ((i / gAttr.count) + this.clockT * 0.14) % 1;
        const z = refPos.z - 5 - u * Math.min(75, Math.max(12, refPos.z - nextB.pos.z));
        const cx = trenchCenterX(z);
        const cy = trenchCenterY(z);
        const blend = Math.min(1, u * 1.4);
        const tx = cx * (1 - blend) + nextB.pos.x * blend + Math.sin(u * 12 + this.clockT * 2.5) * 0.9;
        const ty = cy * (1 - blend) + nextB.pos.y * blend + Math.cos(u * 10 + this.clockT * 2.0) * 0.7;
        gAttr.setXYZ(i, tx, ty, z);
      }
      gAttr.needsUpdate = true;
    }
  }

  private checkObstacles() {
    if (!this.world || this.invulnTimer > 0) return;
    for (const ob of this.world.obstacles) {
      if (Math.abs(ob.z - this.subPos.z) > 6) continue;
      const dist = Math.hypot(ob.x - this.subPos.x, ob.y - this.subPos.y, ob.z - this.subPos.z);
      if (dist < ob.radius + 1.35) {
        this.applyHullDamage("Benturan Karang Palung");
        const pushX = this.subPos.x - ob.x;
        const pushY = this.subPos.y - ob.y;
        const len = Math.max(0.1, Math.hypot(pushX, pushY));
        this.subVel.x = (pushX / len) * 9;
        this.subVel.y = (pushY / len) * 7;
        break;
      }
    }
  }

  private checkBeacons() {
    if (!this.world) return;
    for (const b of this.world.beacons) {
      if (b.recovered) continue;
      if (b.pos.distanceTo(this.subPos) < 5.6) {
        b.recovered = true;
        b.group.visible = false;
        this.beaconsFound += 1;
        this.score += this.mode === "ekstrem" ? 650 : 400;
        this.audio.playBeaconLock();

        const shift = this.adaptive.recordBeaconRecovered(this.beaconTimer, this.recentHit, this.mode);
        this.beaconTimer = 0;
        this.recentHit = false;

        this.cb.onToast(
          `Kotak Hitam #${b.id} Dipulihkan!`,
          `Kedalaman ${b.depthM}m · ${this.beaconsFound}/5 arsip terkumpul`,
          "amber"
        );

        // Automatic non-intrusive perks
        if (this.beaconsFound === 2 && !this.perkLongSonar) {
          this.perkLongSonar = true;
          this.cb.onToast("Bonus Otomatis: Sonar Gema Panjang", "Jangkauan & durasi pindai 3D meningkat", "cyan");
        } else if (this.beaconsFound === 3 && !this.perkPressureShield && this.mode !== "bebas") {
          this.perkPressureShield = true;
          this.maxHull += 1;
          this.hull = Math.min(this.maxHull, this.hull + 1);
          this.cb.onToast("Bonus Otomatis: Perisai Tekanan", "Integritas lambung +1", "emerald");
        }

        if (shift) {
          this.cb.onToast(
            `${shift.title} · Lv.${shift.level}`,
            shift.detail,
            shift.direction === "up" ? "crimson" : "emerald"
          );
          const np = this.adaptive.getParams(this.mode);
          this.silentBufMax = np.silentBufferSec;
          this.fog.density = np.fogDensity;
        }
      }
    }
  }

  private updateLeviathan(dt: number, hearing: number, baseSpeed: number): number {
    const lev = this.leviathan!;
    if (lev.attackCooldown > 0) lev.attackCooldown -= dt;
    lev.stateTimer -= dt;

    const dist = lev.pos.distanceTo(this.subPos);

    // Keep Leviathan in the active depth zone near the player
    if (lev.pos.z > this.subPos.z + 48 || lev.pos.z < this.subPos.z - 135) {
      const targetZ = this.subPos.z - 75;
      lev.pos.set(trenchCenterX(targetZ) + (Math.random() < 0.5 ? -10 : 10), trenchCenterY(targetZ) + 1.5, targetZ);
      lev.state = "patrol";
      lev.closePassTracked = false;
    }

    // Sonar ping illuminates the Leviathan wireframe silhouette
    if (this.sonarWaveActive) {
      const dWave = lev.pos.distanceTo(this.sonarWaveOrigin);
      if (Math.abs(dWave - this.sonarWaveRadius) < 18) {
        lev.sonarReveal = 1.0;
      }
    }
    lev.sonarReveal = Math.max(0, lev.sonarReveal - dt * (this.perkLongSonar ? 0.25 : 0.36));
    lev.wireMat.opacity = Math.max(0.03, lev.sonarReveal * 0.88);

    // Acoustic detection
    const hearRange = 54 * hearing;
    const acousticSignal = this.noise01 * hearing;

    if (this.mode !== "bebas" && dist < hearRange && acousticSignal > 0.34 && lev.attackCooldown <= 0) {
      lev.lastHeardPos.copy(this.subPos);
      if (lev.state !== "hunt") {
        lev.state = "hunt";
        lev.stateTimer = 5.5;
        this.audio.playLeviathanRumble(Math.max(0.3, 1 - dist / 65));
      }
    } else if (lev.state === "hunt" && this.silentMode && this.noise01 < 0.12) {
      // Player went silent just in time — creature glides eerily past the cockpit!
      lev.state = "passing";
      lev.stateTimer = 4.2;
      lev.closePassTracked = true;
    }

    // Movement per state
    const target = new THREE.Vector3();
    let speed = baseSpeed;

    if (lev.state === "hunt") {
      target.copy(this.silentMode ? lev.lastHeardPos : this.subPos);
      speed = baseSpeed * 1.38;
      if (lev.stateTimer <= 0) {
        lev.state = "retreat";
        lev.stateTimer = 4.5;
      }
    } else if (lev.state === "passing") {
      // Dramatic glide right past the cockpit dome without hitting!
      target.set(
        this.subPos.x + (lev.pos.x >= this.subPos.x ? 7.5 : -7.5),
        this.subPos.y + 1.4,
        this.subPos.z + 24
      );
      speed = baseSpeed * 1.05;
      if (lev.stateTimer <= 0 || lev.pos.z > this.subPos.z + 18) {
        if (lev.closePassTracked) {
          lev.closePassTracked = false;
          this.runStealthEscapes += 1;
          this.score += this.mode === "ekstrem" ? 420 : 260;
          this.audio.playStealthEscape();
          const shift = this.adaptive.recordStealthEscape(this.mode);
          this.cb.onToast("Lolos Senyap!", "Leviathan melintas tanpa mendeteksi kapal selam", "emerald");

          if (this.runStealthEscapes === 2 && !this.perkQuietHull) {
            this.perkQuietHull = true;
            this.cb.onToast("Bonus Otomatis: Lambung Kedap Suara", "Kebisingan mesin & sonar berkurang 25%", "cyan");
          }
          if (shift) {
            this.cb.onToast(`${shift.title} · Lv.${shift.level}`, shift.detail, "crimson");
          }
        }
        lev.state = "patrol";
        lev.stateTimer = 5;
      }
    } else if (lev.state === "retreat") {
      const rz = this.subPos.z - 68;
      target.set(trenchCenterX(rz) + 12, trenchCenterY(rz) + 3, rz);
      speed = baseSpeed * 1.15;
      if (lev.stateTimer <= 0) {
        lev.state = "patrol";
        lev.stateTimer = 4;
      }
    } else {
      // Patrol figure-8 ahead in the abyss
      const pz = this.subPos.z - 42 + Math.sin(this.clockT * 0.45) * 16;
      const px = trenchCenterX(pz) + Math.sin(this.clockT * 0.72) * 11;
      const py = trenchCenterY(pz) + Math.cos(this.clockT * 0.55) * 3.5;
      target.set(px, py, pz);
      speed = baseSpeed * 0.85;
    }

    const desired = target.sub(lev.pos);
    const dLen = desired.length();
    if (dLen > 0.1) {
      desired.divideScalar(dLen).multiplyScalar(speed);
      lev.vel.lerp(desired, Math.min(1, dt * 2.5));
    }
    lev.pos.addScaledVector(lev.vel, dt);
    lev.group.position.copy(lev.pos);

    if (lev.vel.lengthSq() > 0.2) {
      const lookAt = lev.pos.clone().add(lev.vel);
      lev.group.lookAt(lookAt);
    }

    this.animateLeviathanBody(this.clockT * (lev.state === "hunt" ? 1.7 : 1.0));

    // Distant eerie whale/leviathan rumble
    this.rumbleTimer -= dt;
    if (this.rumbleTimer <= 0 && dist < 85) {
      this.audio.playLeviathanRumble(Math.max(0.2, 1 - dist / 85));
      this.rumbleTimer = 6.5 + Math.random() * 5;
    }

    // Strike check
    if (this.mode !== "bebas" && lev.state === "hunt" && dist < 4.8 && this.invulnTimer <= 0 && lev.attackCooldown <= 0) {
      this.applyHullDamage("Serangan Leviathan Abisal");
      lev.attackCooldown = 6.5;
      lev.state = "retreat";
      lev.stateTimer = 5.5;
    }

    return Math.max(0, Math.min(1, 1 - (dist - 8) / 48));
  }

  private animateLeviathanBody(t: number) {
    if (!this.leviathan) return;
    const segs = this.leviathan.segments;
    for (let i = 1; i < segs.length; i++) {
      segs[i].position.x = Math.sin(t * 2.8 - i * 0.58) * (0.28 + i * 0.11);
      segs[i].position.y = Math.cos(t * 1.9 - i * 0.45) * (0.14 + i * 0.04);
    }
    this.leviathan.lureLight.intensity = 12 + Math.sin(t * 5) * 5;
  }

  private applyHullDamage(reason: string) {
    if (this.mode === "bebas") {
      this.shake = 0.35;
      this.audio.playHullHit();
      return;
    }
    this.hull -= 1;
    this.invulnTimer = 2.6;
    this.shake = 1.0;
    this.recentHit = true;
    this.audio.playHullHit();

    const shift = this.adaptive.recordHullHit(this.mode);
    this.cb.onToast(reason, `Integritas lambung tersisa ${Math.max(0, this.hull)}/${this.maxHull}`, "crimson");

    if (shift) {
      this.cb.onToast(`${shift.title} · Lv.${shift.level}`, shift.detail, "emerald");
      const np = this.adaptive.getParams(this.mode);
      this.silentBufMax = np.silentBufferSec;
      this.fog.density = np.fogDensity;
    }

    if (this.hull <= 0) {
      this.finishRun(false);
    }
  }

  private finishRun(won: boolean) {
    this.running = false;
    this.audio.stopAmbient();
    if (won) this.audio.playVictory();
    else this.audio.playGameOver();

    const depthM = depthFromZ(this.subPos.z);
    const shift = this.adaptive.recordRunEnd(won, depthM, this.score, this.mode);

    this.cb.onEnd({
      won,
      mode: this.mode,
      depthM,
      beaconsFound: this.beaconsFound,
      stealthEscapes: this.runStealthEscapes,
      score: Math.round(this.score),
      adaptiveLevel: this.adaptive.getDisplayLevel(this.mode),
      shift,
    });
  }

  private pushHud(danger01 = 0) {
    const nextB = this.world?.beacons.find((b) => !b.recovered);
    const nextDist = nextB ? Math.round(nextB.pos.distanceTo(this.subPos)) : 0;
    const params = this.adaptive.getParams(this.mode);
    const perks: string[] = [];
    if (this.perkQuietHull) perks.push("Kedap Suara");
    if (this.perkLongSonar) perks.push("Gema Panjang");
    if (this.perkPressureShield) perks.push("Perisai +1");

    this.cb.onHud({
      depthM: depthFromZ(this.subPos.z),
      beaconsFound: this.beaconsFound,
      beaconsTotal: 5,
      hull: this.hull,
      maxHull: this.maxHull,
      noise01: this.noise01,
      silentMode: this.silentMode,
      silentBuf01: this.silentBufMax > 0 ? this.silentBuf / this.silentBufMax : 1,
      sonarCd01: params.sonarCooldownSec > 0 ? 1 - this.sonarCooldown / params.sonarCooldownSec : 1,
      sonarReady: this.sonarCooldown <= 0.05,
      danger01,
      leviathanState: this.leviathan?.state ?? "patrol",
      leviathanDist: this.leviathan ? Math.round(this.leviathan.pos.distanceTo(this.subPos)) : 999,
      adaptiveLevel: this.adaptive.getDisplayLevel(this.mode),
      score: Math.round(this.score),
      nextBeaconDist: nextDist,
      activePerks: perks,
      mode: this.mode,
    });
  }

  private renderRadar() {
    if (!this.radarCtx || !this.radarCanvas || !this.world) return;
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = w / 2 - 4;

    ctx.clearRect(0, 0, w, h);

    // Background disc
    ctx.fillStyle = "rgba(3, 18, 26, 0.86)";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Concentric range rings
    ctx.strokeStyle = "rgba(34, 211, 238, 0.24)";
    ctx.lineWidth = 1;
    for (const f of [0.35, 0.68, 1]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * f, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crosshairs
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();

    // Rotating sweep beam
    const sweep = (this.clockT * 2.1) % (Math.PI * 2);
    ctx.fillStyle = "rgba(34, 211, 238, 0.16)";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, sweep - 0.5, sweep);
    ctx.closePath();
    ctx.fill();

    // Active sonar ping ring on radar
    if (this.sonarWaveActive) {
      const rr = (this.sonarWaveRadius / this.sonarMaxRadius) * r;
      ctx.strokeStyle = "rgba(52, 211, 153, 0.85)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      ctx.stroke();
    }

    const range = 95;
    // Plot unrecovered beacons (amber blips)
    for (const b of this.world.beacons) {
      if (b.recovered) continue;
      const dx = (b.pos.x - this.subPos.x) / range;
      const dz = (b.pos.z - this.subPos.z) / range; // forward is -z -> up on radar
      const px = cx + dx * r;
      const py = cy + dz * r;
      if (Math.hypot(px - cx, py - cy) <= r - 3) {
        ctx.fillStyle = "#fbbf24";
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Plot Leviathan (crimson pulsing blip when close or sonar revealed)
    if (this.leviathan) {
      const dx = (this.leviathan.pos.x - this.subPos.x) / range;
      const dz = (this.leviathan.pos.z - this.subPos.z) / range;
      const px = cx + dx * r;
      const py = cy + dz * r;
      const dist = this.leviathan.pos.distanceTo(this.subPos);
      if (Math.hypot(px - cx, py - cy) <= r - 3 && (dist < 62 || this.leviathan.sonarReveal > 0.08)) {
        ctx.fillStyle = this.leviathan.state === "hunt" ? "#ff2a55" : "#fb7185";
        ctx.beginPath();
        ctx.arc(px, py, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player center triangle
    ctx.fillStyle = this.silentMode ? "#f87171" : "#22d3ee";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 4);
    ctx.lineTo(cx - 3.5, cy + 3.5);
    ctx.lineTo(cx + 3.5, cy + 3.5);
    ctx.closePath();
    ctx.fill();
  }

  dispose() {
    cancelAnimationFrame(this.animId);
    this.audio.stopAmbient();
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    this.renderer.dispose();
  }
}
