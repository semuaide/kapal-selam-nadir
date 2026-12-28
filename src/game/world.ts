import * as THREE from "three";

export interface RockObstacle {
  mesh: THREE.Group;
  wireMat: THREE.MeshBasicMaterial;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface BeaconNode {
  id: number;
  depthM: number;
  group: THREE.Group;
  halo: THREE.Mesh;
  wireMat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
  pos: THREE.Vector3;
  recovered: boolean;
}

export interface JellyNode {
  group: THREE.Group;
  baseY: number;
  phase: number;
  speed: number;
}

export interface VentNode {
  x: number;
  y: number;
  z: number;
  light: THREE.PointLight;
  phase: number;
}

export const WORLD_LENGTH = 900;
export const DEPTH_SCALE = 3000 / WORLD_LENGTH;

export function depthFromZ(z: number): number {
  return Math.max(0, Math.min(3000, Math.round(-z * DEPTH_SCALE)));
}

export function trenchCenterX(z: number): number {
  return Math.sin(z * 0.014) * 14 + Math.cos(z * 0.0065) * 9;
}

export function trenchCenterY(z: number): number {
  return Math.sin(z * 0.011 + 1.1) * 4.5;
}

function createRadialGlowTexture(innerHex: string, midHex: string): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0, innerHex);
  g.addColorStop(0.38, midHex);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createBeamFadeTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "rgba(186, 230, 253, 0.55)");
  g.addColorStop(0.45, "rgba(56, 189, 248, 0.16)");
  g.addColorStop(1, "rgba(56, 189, 248, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export interface CockpitRig {
  group: THREE.Group;
  frameGroup: THREE.Group;
  headlightL: THREE.SpotLight;
  headlightR: THREE.SpotLight;
  coneL: THREE.Mesh;
  coneR: THREE.Mesh;
  coneMat: THREE.MeshBasicMaterial;
  statusLedMat: THREE.MeshBasicMaterial;
  sonarRingMat: THREE.MeshBasicMaterial;
  cockpitLight: THREE.PointLight;
  updateAspect: (aspect: number) => void;
}

export function createCockpitRig(camera: THREE.PerspectiveCamera): CockpitRig {
  const group = new THREE.Group();
  const frameGroup = new THREE.Group();
  group.add(frameGroup);

  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    emissive: 0x452c02,
    emissiveIntensity: 0.45,
    roughness: 0.38,
    metalness: 0.52,
  });
  const hazardDarkMat = new THREE.MeshStandardMaterial({
    color: 0x16222c,
    emissive: 0x051018,
    emissiveIntensity: 0.35,
    roughness: 0.52,
    metalness: 0.72,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xca8a04,
    roughness: 0.34,
    metalness: 0.78,
  });

  // Curved yellow-ribbed side viewport struts (fitted cleanly inside portrait & landscape edges)
  for (const side of [-1, 1]) {
    // Main vertical-curved yellow steel rib
    const rib = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.038, 10, 28, Math.PI * 0.74),
      yellowMat
    );
    rib.position.set(side * 0.14, 0.02, -1.02);
    rib.rotation.z = side === -1 ? Math.PI * 0.63 : -Math.PI * 0.37;
    frameGroup.add(rib);

    // Inner dark steel pressure gasket beside the yellow rib
    const gasket = new THREE.Mesh(
      new THREE.TorusGeometry(0.685, 0.02, 8, 28, Math.PI * 0.72),
      hazardDarkMat
    );
    gasket.position.set(side * 0.14, 0.02, -1.01);
    gasket.rotation.z = side === -1 ? Math.PI * 0.64 : -Math.PI * 0.36;
    frameGroup.add(gasket);

    // Rivet bolts along each yellow rib
    for (let b = 0; b < 5; b++) {
      const ang = (side === -1 ? Math.PI * 0.76 : -Math.PI * 0.24) + b * 0.13;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.03, 6), brassMat);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(side * 0.14 + Math.cos(ang) * 0.72, 0.02 + Math.sin(ang) * 0.72, -0.985);
      frameGroup.add(bolt);
    }

    // Lower exterior yellow manipulator arm peeking into bottom corners
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.042, 0.42), yellowMat);
    arm.position.set(side * 0.34, -0.58, -1.26);
    arm.rotation.set(0.16, -side * 0.28, side * 0.16);
    frameGroup.add(arm);

    const claw = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.026, 0.14), hazardDarkMat);
    claw.position.set(side * 0.27, -0.55, -1.48);
    claw.rotation.set(0.12, -side * 0.35, 0);
    frameGroup.add(claw);
  }

  // Lower curved instrument console with crisp yellow hazard trim
  const dash = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.82, 0.24, 24, 1, false, Math.PI * 0.68, Math.PI * 0.64),
    hazardDarkMat
  );
  dash.position.set(0, -0.76, -1.04);
  dash.rotation.x = 0.22;
  frameGroup.add(dash);

  const dashTrim = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.032, 0.09), yellowMat);
  dashTrim.position.set(0, -0.635, -1.0);
  frameGroup.add(dashTrim);

  // Glowing cockpit instrument strips (left status LED + right sonar pulse strip)
  const statusLedMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const ledL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.016, 0.02), statusLedMat);
  ledL.position.set(-0.16, -0.605, -0.96);
  frameGroup.add(ledL);

  const sonarRingMat = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.85 });
  const ledR = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.016, 0.02), sonarRingMat);
  ledR.position.set(0.16, -0.605, -0.96);
  frameGroup.add(ledR);

  // Top yellow pressure-hatch arch
  const topArch = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.044, 0.1), yellowMat);
  topArch.position.set(0, 0.72, -1.02);
  frameGroup.add(topArch);

  // Warm-cyan interior dome light so the yellow ribs gleam realistically
  const cockpitLight = new THREE.PointLight(0x5eead4, 2.2, 3.6);
  cockpitLight.position.set(0, -0.25, -0.58);
  group.add(cockpitLight);

  const rimWarm = new THREE.PointLight(0xfbbf24, 1.1, 2.8);
  rimWarm.position.set(0, 0.45, -0.65);
  group.add(rimWarm);

  // Twin forward spotlights + soft gradient volumetric cones
  const headlightL = new THREE.SpotLight(0xdff8ff, 48, 78, Math.PI * 0.28, 0.75, 1.25);
  headlightL.position.set(-0.35, -0.22, -0.9);
  headlightL.target.position.set(-1.1, -0.5, -28);
  group.add(headlightL);
  group.add(headlightL.target);

  const headlightR = new THREE.SpotLight(0xdff8ff, 48, 78, Math.PI * 0.28, 0.75, 1.25);
  headlightR.position.set(0.35, -0.22, -0.9);
  headlightR.target.position.set(1.1, -0.5, -28);
  group.add(headlightR);
  group.add(headlightR.target);

  const beamTex = createBeamFadeTexture();
  const coneMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const coneGeo = new THREE.ConeGeometry(4.4, 24, 16, 1, true);
  coneGeo.translate(0, -12, 0);
  coneGeo.rotateX(Math.PI / 2);

  const coneL = new THREE.Mesh(coneGeo, coneMat);
  coneL.position.set(-0.55, -0.35, -1.6);
  coneL.rotation.y = 0.05;
  group.add(coneL);

  const coneR = new THREE.Mesh(coneGeo, coneMat);
  coneR.position.set(0.55, -0.35, -1.6);
  coneR.rotation.y = -0.05;
  group.add(coneR);

  const updateAspect = (aspect: number) => {
    // Keep the yellow-ribbed cockpit framing snug on narrow portrait phones (390x844) and wide desktops
    const sx = aspect < 0.7 ? Math.max(0.54, aspect * 1.12) : Math.min(1.45, aspect * 0.92);
    frameGroup.scale.set(sx, 1, 1);
  };
  updateAspect(camera.aspect);

  camera.add(group);
  return {
    group,
    frameGroup,
    headlightL,
    headlightR,
    coneL,
    coneR,
    coneMat,
    statusLedMat,
    sonarRingMat,
    cockpitLight,
    updateAspect,
  };
}

export interface LeviathanRig {
  group: THREE.Group;
  segments: THREE.Mesh[];
  lureLight: THREE.PointLight;
  wireMat: THREE.MeshBasicMaterial;
  eyeMat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  state: "patrol" | "investigate" | "hunt" | "passing" | "retreat";
  stateTimer: number;
  lastHeardPos: THREE.Vector3;
  attackCooldown: number;
  closePassTracked: boolean;
  sonarReveal: number;
}

export function createLeviathan(scene: THREE.Scene): LeviathanRig {
  const group = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0x0d1f2d,
    roughness: 0.42,
    metalness: 0.28,
    emissive: 0x072030,
    emissiveIntensity: 0.75,
  });
  const finMat = new THREE.MeshStandardMaterial({
    color: 0x13384a,
    emissive: 0x06202e,
    emissiveIntensity: 0.55,
    roughness: 0.35,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  const wireMat = new THREE.MeshBasicMaterial({
    color: 0xff3b5c,
    wireframe: true,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const photoMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  const segments: THREE.Mesh[] = [];

  const headGeo = new THREE.ConeGeometry(2.45, 6.4, 8);
  headGeo.rotateX(Math.PI / 2);
  const head = new THREE.Mesh(headGeo, skinMat);
  const headWire = new THREE.Mesh(headGeo, wireMat);
  headWire.scale.setScalar(1.06);
  head.add(headWire);

  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.58), eyeMat);
    eye.position.set(s * 1.18, 0.45, 0.95);
    eye.rotation.y = s * 0.3;
    head.add(eye);
  }

  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 3.6, 6), skinMat);
  stalk.position.set(0, 1.5, 2.5);
  stalk.rotation.x = 0.72;
  head.add(stalk);

  const lure = new THREE.Mesh(
    new THREE.SphereGeometry(0.48, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xfde047 })
  );
  lure.position.set(0, 2.65, 3.95);
  head.add(lure);

  const lureLight = new THREE.PointLight(0xfbbf24, 18, 28);
  lureLight.position.copy(lure.position);
  head.add(lureLight);

  group.add(head);
  segments.push(head);

  for (let i = 1; i <= 10; i++) {
    const t = i / 10;
    const rad = Math.max(0.48, 2.2 * (1 - t * 0.76));
    const segGeo = new THREE.IcosahedronGeometry(rad, 1);
    segGeo.scale(0.86, 1.05, 1.55);
    const seg = new THREE.Mesh(segGeo, skinMat);
    seg.position.set(0, 0, -i * 2.55);

    const segWire = new THREE.Mesh(segGeo, wireMat);
    segWire.scale.setScalar(1.07);
    seg.add(segWire);

    if (i <= 8) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.48, rad * 1.95, 4), finMat);
      fin.position.set(0, rad * 1.15, 0);
      fin.rotation.x = -0.35;
      seg.add(fin);
    }

    if (i % 2 === 1) {
      for (const s of [-1, 1]) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.19, 6, 6), photoMat);
        dot.position.set(s * rad * 0.9, 0, 0);
        seg.add(dot);
      }
    }

    if (i === 10) {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(3.0, 5.5, 4), finMat);
      tail.rotation.x = -Math.PI / 2;
      tail.scale.set(0.22, 1, 1);
      tail.position.set(0, 0, -2.5);
      seg.add(tail);
    }

    group.add(seg);
    segments.push(seg);
  }

  group.position.set(12, 1.8, -68);
  scene.add(group);

  return {
    group,
    segments,
    lureLight,
    wireMat,
    eyeMat,
    pos: group.position.clone(),
    vel: new THREE.Vector3(0, 0, -6),
    state: "patrol",
    stateTimer: 4,
    lastHeardPos: new THREE.Vector3(0, 0, -60),
    attackCooldown: 0,
    closePassTracked: false,
    sonarReveal: 0,
  };
}

export interface WorldData {
  obstacles: RockObstacle[];
  beacons: BeaconNode[];
  jellies: JellyNode[];
  vents: VentNode[];
  wallWireMats: { mat: THREE.MeshBasicMaterial; z: number }[];
  guideLine: THREE.Points;
  guideMat: THREE.PointsMaterial;
  marineSnow: THREE.Points;
  sonarSphere: THREE.Mesh;
  sonarSphereMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function buildAbyssWorld(scene: THREE.Scene, trenchHalfWidth: number): WorldData {
  const obstacles: RockObstacle[] = [];
  const beacons: BeaconNode[] = [];
  const jellies: JellyNode[] = [];
  const vents: VentNode[] = [];
  const wallWireMats: { mat: THREE.MeshBasicMaterial; z: number }[] = [];
  const worldGroup = new THREE.Group();

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x0d2130,
    emissive: 0x030e17,
    emissiveIntensity: 0.5,
    roughness: 0.9,
    metalness: 0.1,
    flatShading: true,
  });
  const wreckMat = new THREE.MeshStandardMaterial({
    color: 0x2b2019,
    roughness: 0.82,
    metalness: 0.58,
  });
  const bioVeinMat = new THREE.MeshBasicMaterial({
    color: 0x14b8a6,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
  });

  let seed = 4207;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const rockGeo = new THREE.DodecahedronGeometry(1, 1);
  for (let z = 12; z >= -WORLD_LENGTH - 35; z -= 14) {
    const cx = trenchCenterX(z);
    const cy = trenchCenterY(z);

    const wMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.065,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    wallWireMats.push({ mat: wMat, z });

    for (const side of [-1, 1]) {
      const h = 16 + rand() * 14;
      const w = 8 + rand() * 6;
      const wall = new THREE.Mesh(rockGeo, rockMat);
      const wx = cx + side * (trenchHalfWidth + w * 0.55 + (rand() - 0.5) * 2.2);
      const wy = cy + (rand() - 0.5) * 5;
      wall.position.set(wx, wy, z);
      wall.scale.set(w, h, 9 + rand() * 5);
      wall.rotation.set(rand() * 0.6, rand() * 3.14, rand() * 0.5);
      worldGroup.add(wall);

      const wire = new THREE.Mesh(rockGeo, wMat);
      wire.position.copy(wall.position);
      wire.scale.copy(wall.scale).multiplyScalar(1.015);
      wire.rotation.copy(wall.rotation);
      worldGroup.add(wire);

      // Bioluminescent coral/tube-worm veins clinging to the trench cliffs
      if (rand() < 0.45) {
        const vein = new THREE.Mesh(new THREE.SphereGeometry(0.45 + rand() * 0.4, 6, 6), bioVeinMat);
        vein.position.set(cx + side * (trenchHalfWidth - 0.4), cy + (rand() - 0.5) * 7, z + (rand() - 0.5) * 5);
        worldGroup.add(vein);
      }
    }

    const floor = new THREE.Mesh(rockGeo, rockMat);
    floor.position.set(cx + (rand() - 0.5) * 8, cy - 13.5 - rand() * 3, z);
    floor.scale.set(trenchHalfWidth * 1.15, 4.5, 10);
    worldGroup.add(floor);

    const floorWire = new THREE.Mesh(rockGeo, wMat);
    floorWire.position.copy(floor.position);
    floorWire.scale.copy(floor.scale).multiplyScalar(1.02);
    worldGroup.add(floorWire);

    if (Math.abs(z) > 40 && Math.abs(Math.round(z)) % 70 < 14) {
      const arch = new THREE.Mesh(rockGeo, rockMat);
      arch.position.set(cx + (rand() - 0.5) * 5, cy + 12.5 + rand() * 2, z);
      arch.scale.set(trenchHalfWidth * 1.25, 4.2, 7.5);
      worldGroup.add(arch);

      const archWire = new THREE.Mesh(rockGeo, wMat);
      archWire.position.copy(arch.position);
      archWire.scale.copy(arch.scale).multiplyScalar(1.02);
      worldGroup.add(archWire);
    }

    if (Math.abs(z) > 20 && rand() < 0.28) {
      const vx = cx + (rand() - 0.5) * (trenchHalfWidth * 1.0);
      const vy = cy - 9.8;
      const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.8, 5.5, 7), rockMat);
      chimney.position.set(vx, vy, z);
      worldGroup.add(chimney);

      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(0.65, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xf97316 })
      );
      glow.position.set(vx, vy + 2.7, z);
      worldGroup.add(glow);

      const light = new THREE.PointLight(0xf97316, 10, 22);
      light.position.set(vx, vy + 3.1, z);
      worldGroup.add(light);
      vents.push({ x: vx, y: vy + 2.8, z, light, phase: rand() * Math.PI * 2 });
    }

    if (Math.abs(z) > 80 && rand() < 0.16) {
      const side = rand() < 0.5 ? -1 : 1;
      const rib = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.35, 6, 12, Math.PI * 0.7), wreckMat);
      rib.position.set(cx + side * (trenchHalfWidth * 0.75), cy - 6, z);
      rib.rotation.set(0.2, side * 0.5, side * 0.6);
      worldGroup.add(rib);
    }
  }

  for (let z = -36; z >= -WORLD_LENGTH + 30; z -= 28) {
    const cx = trenchCenterX(z);
    const cy = trenchCenterY(z);
    const offset = (rand() - 0.5) * (trenchHalfWidth * 1.15);
    const yOff = (rand() - 0.5) * 7.2;
    const rad = 1.9 + rand() * 1.7;

    const g = new THREE.Group();
    const spire = new THREE.Mesh(rockGeo, rockMat);
    spire.scale.set(rad, rad * (1.2 + rand() * 0.7), rad);
    spire.rotation.set(rand() * 2, rand() * 2, rand() * 2);
    g.add(spire);

    const oWireMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const oWire = new THREE.Mesh(rockGeo, oWireMat);
    oWire.scale.copy(spire.scale).multiplyScalar(1.06);
    oWire.rotation.copy(spire.rotation);
    g.add(oWire);

    g.position.set(cx + offset, cy + yOff, z);
    worldGroup.add(g);
    obstacles.push({
      mesh: g,
      wireMat: oWireMat,
      x: g.position.x,
      y: g.position.y,
      z: g.position.z,
      radius: rad * 0.9,
    });
  }

  const jellyBellMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 42; i++) {
    const z = -15 - i * 21 - rand() * 8;
    const cx = trenchCenterX(z);
    const cy = trenchCenterY(z);
    const jg = new THREE.Group();
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), jellyBellMat);
    jg.add(bell);
    for (let t = 0; t < 4; t++) {
      const ang = (t / 4) * Math.PI * 2;
      const tent = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.01, 1.8, 4), jellyBellMat);
      tent.position.set(Math.cos(ang) * 0.3, -0.9, Math.sin(ang) * 0.3);
      jg.add(tent);
    }
    const jy = cy + (rand() - 0.5) * 8.5;
    jg.position.set(cx + (rand() - 0.5) * (trenchHalfWidth * 1.2), jy, z);
    worldGroup.add(jg);
    jellies.push({ group: jg, baseY: jy, phase: rand() * Math.PI * 2, speed: 1.2 + rand() * 1.0 });
  }

  const beaconDepths = [450, 1050, 1650, 2250, 2850];
  const beaconBoxMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.32,
    metalness: 0.6,
    emissive: 0xb45309,
    emissiveIntensity: 0.75,
  });
  const beaconBandMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5, metalness: 0.7 });

  beaconDepths.forEach((depthM, idx) => {
    const z = -(depthM / DEPTH_SCALE);
    const cx = trenchCenterX(z);
    const cy = trenchCenterY(z);
    const bx = cx + (idx % 2 === 0 ? -1 : 1) * (trenchHalfWidth * 0.32);
    const by = cy + (idx % 3 - 1) * 2.0;

    const bg = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.05, 1.2), beaconBoxMat);
    bg.add(box);
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.25, 1.26), beaconBandMat);
    bg.add(band);

    const strobe = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    strobe.position.y = 0.85;
    bg.add(strobe);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(2.1, 0.08, 8, 28),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
      })
    );
    bg.add(halo);

    const bWireMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
    });
    const bWire = new THREE.Mesh(new THREE.OctahedronGeometry(2.8, 0), bWireMat);
    bg.add(bWire);

    const light = new THREE.PointLight(0xfbbf24, 20, 34);
    bg.add(light);

    bg.position.set(bx, by, z);
    worldGroup.add(bg);

    beacons.push({
      id: idx + 1,
      depthM,
      group: bg,
      halo,
      wireMat: bWireMat,
      light,
      pos: bg.position.clone(),
      recovered: false,
    });
  });

  // Soft circular bioluminescent guide current orbs (ZERO blocky squares!)
  const guideTex = createRadialGlowTexture("rgba(167, 243, 208, 1)", "rgba(52, 211, 153, 0.45)");
  const guideCount = 150;
  const guidePos = new Float32Array(guideCount * 3);
  const guideGeo = new THREE.BufferGeometry();
  guideGeo.setAttribute("position", new THREE.BufferAttribute(guidePos, 3));
  const guideMat = new THREE.PointsMaterial({
    map: guideTex,
    color: 0x34d399,
    size: 0.72,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const guideLine = new THREE.Points(guideGeo, guideMat);
  worldGroup.add(guideLine);

  // Soft circular marine snow plankton
  const snowTex = createRadialGlowTexture("rgba(207, 250, 254, 0.95)", "rgba(56, 189, 248, 0.35)");
  const snowCount = 650;
  const snowPos = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (rand() - 0.5) * 44;
    snowPos[i * 3 + 1] = (rand() - 0.5) * 28;
    snowPos[i * 3 + 2] = (rand() - 0.5) * 70;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({
    map: snowTex,
    color: 0xa5f3fc,
    size: 0.34,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const marineSnow = new THREE.Points(snowGeo, snowMat);
  worldGroup.add(marineSnow);

  // Crisp 3D Sonar Pulse Ring/Sphere
  const sonarSphereMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    wireframe: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sonarSphere = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), sonarSphereMat);
  sonarSphere.visible = false;
  worldGroup.add(sonarSphere);

  scene.add(worldGroup);

  return {
    obstacles,
    beacons,
    jellies,
    vents,
    wallWireMats,
    guideLine,
    guideMat,
    marineSnow,
    sonarSphere,
    sonarSphereMat,
    dispose: () => {
      scene.remove(worldGroup);
    },
  };
}
