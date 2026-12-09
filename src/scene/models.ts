import * as THREE from 'three';
import type { AvatarTheme, BaseplateStyle } from '../types/game';
import {
  createAvatarFaceTexture,
  createBaseplateTextures,
  createContactShadowTexture,
  createLabClimbTexture,
  createLabWallTexture,
  createSpawnDecalTexture,
} from './textures';

export const STUD_SIZE = 0.4; // 1 Roblox stud = 0.4 world units
export const LAB_SIZE = 40.0; // 100 x 100 studs small Lab bay
export const BASEPLATE_HALF = LAB_SIZE * 0.5; // 20.0
export const BASEPLATE_THICKNESS = 2.0;

export const SPAWN_SIZE = 4.8; // 12 studs
export const SPAWN_HALF = SPAWN_SIZE * 0.5; // 2.4
export const SPAWN_TOP_Y = 0.24;

export interface LabBoxDef {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  kind: 'floor' | 'wall' | 'climb' | 'platform' | 'pillar';
  climbable: boolean;
}

// Single source of truth for both Three.js Lab geometry and Rapier fixed colliders
export const LAB_BOXES: LabBoxDef[] = [
  // Floor slab (top surface at Y = 0)
  { x: 0, y: -1.0, z: 0, w: 40, h: 2.0, d: 40, kind: 'floor', climbable: false },

  // 4 Perimeter Lab Containment Walls (all climbable)
  { x: 0, y: 5.0, z: -20.75, w: 43, h: 10.0, d: 1.5, kind: 'wall', climbable: true },
  { x: 0, y: 5.0, z: 20.75, w: 43, h: 10.0, d: 1.5, kind: 'wall', climbable: true },
  { x: -20.75, y: 5.0, z: 0, w: 1.5, h: 10.0, d: 40, kind: 'wall', climbable: true },
  { x: 20.75, y: 5.0, z: 0, w: 1.5, h: 10.0, d: 40, kind: 'wall', climbable: true },

  // Hero Front Climb Test Tower (directly ahead of Spawn at z = -10.5)
  { x: 0, y: 2.0, z: -10.5, w: 6.4, h: 4.0, d: 4.4, kind: 'climb', climbable: true },
  { x: 0, y: 5.8, z: -11.3, w: 3.6, h: 3.6, d: 2.8, kind: 'climb', climbable: true },

  // West Wall-Climb Canyon (twin parallel climb fins + back catwalk)
  { x: -8.0, y: 3.4, z: -1.5, w: 1.2, h: 6.8, d: 7.5, kind: 'climb', climbable: true },
  { x: -13.2, y: 3.4, z: -1.5, w: 1.2, h: 6.8, d: 7.5, kind: 'climb', climbable: true },
  { x: -10.6, y: 6.4, z: -4.4, w: 6.4, h: 0.8, d: 2.2, kind: 'platform', climbable: true },

  // East Stepped Testing Platforms & Observation Catwalk
  { x: 8.5, y: 0.85, z: 2.5, w: 3.2, h: 1.7, d: 3.2, kind: 'platform', climbable: true },
  { x: 11.5, y: 1.8, z: -1.5, w: 3.4, h: 3.6, d: 3.4, kind: 'climb', climbable: true },
  { x: 16.5, y: 4.6, z: -4.0, w: 7.0, h: 0.8, d: 11.0, kind: 'platform', climbable: true },
  { x: 13.6, y: 2.1, z: -8.5, w: 1.0, h: 4.2, d: 1.0, kind: 'pillar', climbable: true },
  { x: 13.6, y: 2.1, z: 0.5, w: 1.0, h: 4.2, d: 1.0, kind: 'pillar', climbable: true },

  // South Lab Containment Arch (behind Spawn)
  { x: -5.5, y: 3.0, z: 11.5, w: 2.2, h: 6.0, d: 2.2, kind: 'pillar', climbable: true },
  { x: 5.5, y: 3.0, z: 11.5, w: 2.2, h: 6.0, d: 2.2, kind: 'pillar', climbable: true },
  { x: 0, y: 5.5, z: 11.5, w: 13.2, h: 1.0, d: 2.2, kind: 'platform', climbable: true },
];

export interface BaseplateHandle {
  group: THREE.Group;
  setStyle: (style: BaseplateStyle) => void;
  dispose: () => void;
}

export function createBaseplateGroup(
  initialStyle: BaseplateStyle,
  maxAnisotropy: number,
): BaseplateHandle {
  const group = new THREE.Group();
  const repeatCount = LAB_SIZE / (4 * STUD_SIZE); // 4 studs per texture tile

  let textures = createBaseplateTextures(initialStyle, maxAnisotropy, repeatCount);
  const wallBaseTex = createLabWallTexture(maxAnisotropy);
  const climbTex = createLabClimbTexture(maxAnisotropy);

  const disposablesGeo: THREE.BufferGeometry[] = [];
  const disposablesMat: THREE.Material[] = [];
  const disposablesTex: THREE.Texture[] = [wallBaseTex, climbTex.map, climbTex.bumpMap];

  const floorTopMat = new THREE.MeshStandardMaterial({
    map: textures.map,
    bumpMap: textures.bumpMap,
    bumpScale: 0.04,
    roughnessMap: textures.roughnessMap,
    roughness: 0.52,
    metalness: 0.08,
  });

  const floorSideMat = new THREE.MeshStandardMaterial({
    color: 0x3b424d,
    roughness: 0.65,
    metalness: 0.14,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x222831,
    roughness: 0.42,
    metalness: 0.45,
  });

  const platformMat = new THREE.MeshStandardMaterial({
    color: 0x8a95a5,
    roughness: 0.42,
    metalness: 0.25,
  });

  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    roughness: 0.36,
    metalness: 0.55,
  });

  const glowCyanMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.35,
    roughness: 0.2,
    metalness: 0.1,
  });

  const skylightBeamMat = new THREE.MeshStandardMaterial({
    color: 0x2c3440,
    roughness: 0.38,
    metalness: 0.72,
  });

  disposablesMat.push(
    floorTopMat,
    floorSideMat,
    trimMat,
    platformMat,
    pillarMat,
    glowCyanMat,
    skylightBeamMat,
  );

  // Build every solid Lab structure directly from LAB_BOXES
  for (const box of LAB_BOXES) {
    const geo = new THREE.BoxGeometry(box.w, box.h, box.d);
    disposablesGeo.push(geo);

    if (box.kind === 'floor') {
      const mesh = new THREE.Mesh(geo, [
        floorSideMat,
        floorSideMat,
        floorTopMat,
        floorSideMat,
        floorSideMat,
        floorSideMat,
      ]);
      mesh.position.set(box.x, box.y, box.z);
      mesh.receiveShadow = true;
      group.add(mesh);
    } else if (box.kind === 'wall') {
      const tex = wallBaseTex.clone();
      tex.repeat.set(Math.max(1, Math.round(Math.max(box.w, box.d) / 5)), 2);
      tex.needsUpdate = true;
      disposablesTex.push(tex);
      const wallMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.46,
        metalness: 0.14,
      });
      disposablesMat.push(wallMat);

      const mesh = new THREE.Mesh(geo, wallMat);
      mesh.position.set(box.x, box.y, box.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);

      // Top dark steel coping cap
      const capGeo = new THREE.BoxGeometry(box.w + 0.12, 0.24, box.d + 0.12);
      disposablesGeo.push(capGeo);
      const cap = new THREE.Mesh(capGeo, trimMat);
      cap.position.set(box.x, box.y + box.h * 0.5 + 0.1, box.z);
      group.add(cap);
    } else if (box.kind === 'climb') {
      const map = climbTex.map.clone();
      const bump = climbTex.bumpMap.clone();
      const repX = Math.max(1, Math.round(Math.max(box.w, box.d) / 3));
      const repY = Math.max(1, Math.round(box.h / 3));
      map.repeat.set(repX, repY);
      bump.repeat.set(repX, repY);
      map.needsUpdate = true;
      bump.needsUpdate = true;
      disposablesTex.push(map, bump);

      const climbMat = new THREE.MeshStandardMaterial({
        map,
        bumpMap: bump,
        bumpScale: 0.06,
        roughness: 0.36,
        metalness: 0.58,
      });
      disposablesMat.push(climbMat);

      const mesh = new THREE.Mesh(geo, [
        climbMat,
        climbMat,
        platformMat,
        trimMat,
        climbMat,
        climbMat,
      ]);
      mesh.position.set(box.x, box.y, box.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    } else if (box.kind === 'platform') {
      const mesh = new THREE.Mesh(geo, platformMat);
      mesh.position.set(box.x, box.y, box.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);

      // Cyan safety rim accent on platform edge
      const rimGeo = new THREE.BoxGeometry(box.w + 0.04, 0.1, box.d + 0.04);
      disposablesGeo.push(rimGeo);
      const rim = new THREE.Mesh(rimGeo, glowCyanMat);
      rim.position.set(box.x, box.y + box.h * 0.5 - 0.12, box.z);
      group.add(rim);
    } else {
      const mesh = new THREE.Mesh(geo, pillarMat);
      mesh.position.set(box.x, box.y, box.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  // Visual-only Lab Skylight Roof Trusses & Glowing Lab Light Bars (high at Y = 10.6 so sky shines in)
  const trussZPositions = [-12, -4, 4, 12];
  const trussGeo = new THREE.BoxGeometry(40.2, 0.42, 0.48);
  const lightBarGeo = new THREE.BoxGeometry(12.0, 0.14, 0.24);
  disposablesGeo.push(trussGeo, lightBarGeo);

  for (const tz of trussZPositions) {
    const truss = new THREE.Mesh(trussGeo, skylightBeamMat);
    truss.position.set(0, 10.6, tz);
    truss.castShadow = true;
    group.add(truss);

    const barL = new THREE.Mesh(lightBarGeo, glowCyanMat);
    barL.position.set(-8.5, 10.35, tz);
    const barR = new THREE.Mesh(lightBarGeo, glowCyanMat);
    barR.position.set(8.5, 10.35, tz);
    group.add(barL, barR);
  }

  // Lab beacon ring atop the Hero Climb Test Tower roof (x = 0, y = 7.6, z = -11.3)
  const beaconGeo = new THREE.BoxGeometry(2.2, 0.12, 1.8);
  disposablesGeo.push(beaconGeo);
  const beaconMesh = new THREE.Mesh(beaconGeo, glowCyanMat);
  beaconMesh.position.set(0, 7.66, -11.3);
  group.add(beaconMesh);

  const setStyle = (style: BaseplateStyle) => {
    const next = createBaseplateTextures(style, maxAnisotropy, repeatCount);
    textures.map.dispose();
    textures.bumpMap.dispose();
    textures.roughnessMap.dispose();
    textures = next;

    floorTopMat.map = next.map;
    floorTopMat.bumpMap = next.bumpMap;
    floorTopMat.roughnessMap = next.roughnessMap;
    floorTopMat.needsUpdate = true;
  };

  const dispose = () => {
    textures.map.dispose();
    textures.bumpMap.dispose();
    textures.roughnessMap.dispose();
    for (const tex of disposablesTex) tex.dispose();
    for (const geo of disposablesGeo) geo.dispose();
    for (const mat of disposablesMat) mat.dispose();
  };

  return { group, setStyle, dispose };
}

export function createSpawnLocationGroup(maxAnisotropy: number): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x222730,
    roughness: 0.4,
    metalness: 0.35,
  });
  const bevelMat = new THREE.MeshStandardMaterial({
    color: 0x3b4452,
    roughness: 0.32,
    metalness: 0.45,
  });
  const studMat = new THREE.MeshStandardMaterial({
    color: 0xd0d7e2,
    roughness: 0.15,
    metalness: 0.88,
  });

  const decalTex = createSpawnDecalTexture(maxAnisotropy);
  const decalMat = new THREE.MeshStandardMaterial({
    map: decalTex,
    roughness: 0.35,
    metalness: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const baseGeo = new THREE.BoxGeometry(SPAWN_SIZE, 0.16, SPAWN_SIZE);
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = 0.08;
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  const topGeo = new THREE.BoxGeometry(SPAWN_SIZE - 0.32, 0.08, SPAWN_SIZE - 0.32);
  const topMesh = new THREE.Mesh(topGeo, bevelMat);
  topMesh.position.y = 0.2;
  topMesh.castShadow = true;
  topMesh.receiveShadow = true;
  group.add(topMesh);

  const decalGeo = new THREE.PlaneGeometry(3.5, 3.5);
  const decalMesh = new THREE.Mesh(decalGeo, decalMat);
  decalMesh.rotation.x = -Math.PI * 0.5;
  decalMesh.position.y = SPAWN_TOP_Y + 0.004;
  decalMesh.receiveShadow = true;
  group.add(decalMesh);

  const studGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.08, 16);
  const cornerOffset = SPAWN_HALF - 0.42;
  const corners: [number, number][] = [
    [-cornerOffset, -cornerOffset],
    [cornerOffset, -cornerOffset],
    [-cornerOffset, cornerOffset],
    [cornerOffset, cornerOffset],
  ];
  for (const [cx, cz] of corners) {
    const stud = new THREE.Mesh(studGeo, studMat);
    stud.position.set(cx, SPAWN_TOP_Y + 0.04, cz);
    stud.castShadow = true;
    stud.receiveShadow = true;
    group.add(stud);
  }

  const dispose = () => {
    baseGeo.dispose();
    topGeo.dispose();
    decalGeo.dispose();
    studGeo.dispose();
    decalTex.dispose();
    baseMat.dispose();
    bevelMat.dispose();
    studMat.dispose();
    decalMat.dispose();
  };

  return { group, dispose };
}

export interface AvatarHandle {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  lowerTorso: THREE.Group;
  upperTorso: THREE.Group;
  head: THREE.Group;
  leftUpperArm: THREE.Group;
  leftLowerArm: THREE.Group;
  leftHand: THREE.Group;
  rightUpperArm: THREE.Group;
  rightLowerArm: THREE.Group;
  rightHand: THREE.Group;
  shadowMesh: THREE.Mesh;
  setTheme: (theme: AvatarTheme) => void;
  setFirstPerson: (fp: boolean) => void;
  dispose: () => void;
}

function createRoundedBlockGeo(
  width: number,
  height: number,
  depth: number,
  radius = 0.032,
  bevel = 0.018,
): THREE.ExtrudeGeometry {
  const hw = width * 0.5 - bevel;
  const hd = depth * 0.5 - bevel;
  const r = Math.min(radius, hw * 0.45, hd * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const innerHeight = Math.max(0.02, height - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerHeight,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  geo.rotateX(Math.PI * 0.5);
  geo.center();
  return geo;
}

// Curved razor claw blade extruded in YZ plane (pointing +Z forward, curving -Y at tip)
function createMetalClawBladeGeo(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  // Base at knuckle (0,0) -> curved upper spine -> razor tip -> curved inner edge
  shape.moveTo(0.0, 0.045);
  shape.quadraticCurveTo(0.14, 0.055, 0.25, -0.095); // Sharp hooked tip
  shape.quadraticCurveTo(0.14, -0.02, 0.0, -0.035);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.006,
    bevelThickness: 0.006,
  });
  // Rotate so shape's +X (length) maps to +Z (avatar forward), and depth maps along X
  geo.rotateY(-Math.PI * 0.5);
  geo.translate(0.012, 0, 0);
  return geo;
}

export function createAvatarModel(
  initialTheme: AvatarTheme,
  maxAnisotropy: number,
): AvatarHandle {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({
    color: initialTheme.skin,
    roughness: 0.34,
    metalness: 0.04,
  });
  const torsoMat = new THREE.MeshStandardMaterial({
    color: initialTheme.torso,
    roughness: 0.56,
    metalness: 0.06,
  });
  const legMat = new THREE.MeshStandardMaterial({
    color: initialTheme.legs,
    roughness: 0.62,
    metalness: 0.06,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: initialTheme.accent,
    roughness: 0.32,
    metalness: 0.24,
  });
  const jointMat = new THREE.MeshStandardMaterial({
    color: 0x1e232b,
    roughness: 0.45,
    metalness: 0.35,
  });

  // Shiny, highly reflective polished metal claws + dark titanium knuckle gauntlet
  const clawMetalMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8ff,
    metalness: 0.98,
    roughness: 0.05,
    envMapIntensity: 2.3,
  });
  const gauntletMat = new THREE.MeshStandardMaterial({
    color: 0x1d2430,
    metalness: 0.88,
    roughness: 0.22,
    envMapIntensity: 1.5,
  });
  const clawLedMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.9,
    roughness: 0.2,
    metalness: 0.2,
  });

  let faceTex = createAvatarFaceTexture(initialTheme.skin, maxAnisotropy);
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.34,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(1.75, 1.75);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.45,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI * 0.5;
  shadowMesh.position.y = 0.015;
  root.add(shadowMesh);

  // Shared geometries for the 9 legless R15 segments
  const lowerTorsoGeo = createRoundedBlockGeo(0.76, 0.24, 0.42, 0.04, 0.02);
  const upperTorsoGeo = createRoundedBlockGeo(0.8, 0.54, 0.45, 0.045, 0.024);
  const beltGeo = new THREE.BoxGeometry(0.79, 0.075, 0.45);
  const packGeo = createRoundedBlockGeo(0.46, 0.36, 0.12, 0.03, 0.015);
  const hipSocketGeo = new THREE.CylinderGeometry(0.11, 0.09, 0.05, 14);

  const upperArmGeo = createRoundedBlockGeo(0.31, 0.36, 0.33, 0.035, 0.016);
  const sleeveGeo = createRoundedBlockGeo(0.33, 0.15, 0.35, 0.035, 0.014);
  const lowerArmGeo = createRoundedBlockGeo(0.29, 0.33, 0.31, 0.035, 0.015);
  const handGeo = createRoundedBlockGeo(0.28, 0.16, 0.32, 0.04, 0.015);
  const gauntletGeo = createRoundedBlockGeo(0.31, 0.12, 0.24, 0.03, 0.012);
  const clawBladeGeo = createMetalClawBladeGeo();
  const knucklePinGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.32, 10);
  knucklePinGeo.rotateZ(Math.PI * 0.5);
  const clawLedGeo = new THREE.BoxGeometry(0.22, 0.028, 0.05);
  const jointSphereGeo = new THREE.SphereGeometry(0.105, 12, 10);

  const disposables: THREE.BufferGeometry[] = [
    shadowGeo,
    lowerTorsoGeo,
    upperTorsoGeo,
    beltGeo,
    packGeo,
    hipSocketGeo,
    upperArmGeo,
    sleeveGeo,
    lowerArmGeo,
    handGeo,
    gauntletGeo,
    clawBladeGeo,
    knucklePinGeo,
    clawLedGeo,
    jointSphereGeo,
  ];

  // 1. LowerTorso (legs destroyed -> exposed hip sockets underneath)
  const lowerTorso = new THREE.Group();
  const lowerTorsoMesh = new THREE.Mesh(lowerTorsoGeo, legMat);
  lowerTorsoMesh.castShadow = true;
  lowerTorsoMesh.receiveShadow = true;

  const beltMesh = new THREE.Mesh(beltGeo, accentMat);
  beltMesh.position.y = 0.085;
  beltMesh.castShadow = true;

  const leftHipSocket = new THREE.Mesh(hipSocketGeo, jointMat);
  leftHipSocket.position.set(-0.2, -0.12, 0);
  const rightHipSocket = new THREE.Mesh(hipSocketGeo, jointMat);
  rightHipSocket.position.set(0.2, -0.12, 0);

  lowerTorso.add(lowerTorsoMesh, beltMesh, leftHipSocket, rightHipSocket);
  bodyGroup.add(lowerTorso);

  // 2. UpperTorso
  const upperTorso = new THREE.Group();
  const upperTorsoMesh = new THREE.Mesh(upperTorsoGeo, torsoMat);
  upperTorsoMesh.castShadow = true;
  upperTorsoMesh.receiveShadow = true;

  const packMesh = new THREE.Mesh(packGeo, accentMat);
  packMesh.position.set(0, 0.01, -0.24);
  packMesh.castShadow = true;

  const leftShoulderCap = new THREE.Mesh(jointSphereGeo, jointMat);
  leftShoulderCap.position.set(-0.42, 0.17, 0);
  const rightShoulderCap = new THREE.Mesh(jointSphereGeo, jointMat);
  rightShoulderCap.position.set(0.42, 0.17, 0);

  upperTorso.add(upperTorsoMesh, packMesh, leftShoulderCap, rightShoulderCap);
  bodyGroup.add(upperTorso);

  // 3. Head
  const head = new THREE.Group();
  const lathePts = [
    new THREE.Vector2(0.0, -0.24),
    new THREE.Vector2(0.18, -0.24),
    new THREE.Vector2(0.24, -0.18),
    new THREE.Vector2(0.25, 0.0),
    new THREE.Vector2(0.24, 0.18),
    new THREE.Vector2(0.18, 0.24),
    new THREE.Vector2(0.0, 0.24),
  ];
  const headGeo = new THREE.LatheGeometry(lathePts, 24);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;

  const faceGeo = new THREE.CylinderGeometry(
    0.253,
    0.253,
    0.28,
    18,
    1,
    true,
    -Math.PI * 0.34,
    Math.PI * 0.68,
  );
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);

  const neckGeo = new THREE.CylinderGeometry(0.115, 0.125, 0.08, 12);
  const neckMesh = new THREE.Mesh(neckGeo, jointMat);
  neckMesh.position.y = -0.25;

  head.add(headMesh, faceMesh, neckMesh);
  bodyGroup.add(head);
  disposables.push(headGeo, faceGeo, neckGeo);

  // Helper for R15 3-segment Arm parts + Shiny Reflective Metal Claws
  const buildArmParts = () => {
    const upperArm = new THREE.Group();
    const upperArmMesh = new THREE.Mesh(upperArmGeo, skinMat);
    upperArmMesh.castShadow = true;
    upperArmMesh.receiveShadow = true;
    const sleeveMesh = new THREE.Mesh(sleeveGeo, torsoMat);
    sleeveMesh.position.y = 0.095;
    sleeveMesh.castShadow = true;
    const elbowCap = new THREE.Mesh(jointSphereGeo, jointMat);
    elbowCap.scale.setScalar(0.84);
    elbowCap.position.y = -0.18;
    upperArm.add(upperArmMesh, sleeveMesh, elbowCap);
    bodyGroup.add(upperArm);

    const lowerArm = new THREE.Group();
    const lowerArmMesh = new THREE.Mesh(lowerArmGeo, skinMat);
    lowerArmMesh.castShadow = true;
    lowerArmMesh.receiveShadow = true;
    const wristCap = new THREE.Mesh(jointSphereGeo, jointMat);
    wristCap.scale.setScalar(0.75);
    wristCap.position.y = -0.165;
    lowerArm.add(lowerArmMesh, wristCap);
    bodyGroup.add(lowerArm);

    const hand = new THREE.Group();
    const handMesh = new THREE.Mesh(handGeo, skinMat);
    handMesh.castShadow = true;
    handMesh.receiveShadow = true;

    // Dark titanium claw-mount gauntlet housing
    const gauntletMesh = new THREE.Mesh(gauntletGeo, gauntletMat);
    gauntletMesh.position.set(0, -0.015, 0.06);
    gauntletMesh.castShadow = true;
    gauntletMesh.receiveShadow = true;

    // Shiny chrome knuckle axle rod
    const knucklePin = new THREE.Mesh(knucklePinGeo, clawMetalMat);
    knucklePin.position.set(0, -0.025, 0.165);
    knucklePin.castShadow = true;

    // Glowing cyan lab servo strip on gauntlet back
    const clawLed = new THREE.Mesh(clawLedGeo, clawLedMat);
    clawLed.position.set(0, 0.048, 0.04);

    // 3 curved shiny reflective metal talons extending forward & hooking downward
    const clawOffsetsX = [-0.098, 0, 0.098];
    const clawScales = [0.92, 1.08, 0.92];
    for (let i = 0; i < 3; i++) {
      const talon = new THREE.Mesh(clawBladeGeo, clawMetalMat);
      talon.position.set(clawOffsetsX[i], -0.025, 0.14);
      talon.scale.set(1, clawScales[i], clawScales[i]);
      talon.castShadow = true;
      talon.receiveShadow = true;
      hand.add(talon);
    }

    hand.add(handMesh, gauntletMesh, knucklePin, clawLed);
    bodyGroup.add(hand);

    return { upperArm, lowerArm, hand };
  };

  const leftArm = buildArmParts();
  const rightArm = buildArmParts();

  const setTheme = (theme: AvatarTheme) => {
    skinMat.color.setHex(theme.skin);
    torsoMat.color.setHex(theme.torso);
    legMat.color.setHex(theme.legs);
    accentMat.color.setHex(theme.accent);

    const nextFace = createAvatarFaceTexture(theme.skin, maxAnisotropy);
    faceTex.dispose();
    faceTex = nextFace;
    faceMat.map = nextFace;
    faceMat.needsUpdate = true;
  };

  const setFirstPerson = (fp: boolean) => {
    bodyGroup.visible = !fp;
  };

  const dispose = () => {
    for (const geo of disposables) {
      geo.dispose();
    }
    faceTex.dispose();
    shadowTex.dispose();
    skinMat.dispose();
    torsoMat.dispose();
    legMat.dispose();
    accentMat.dispose();
    jointMat.dispose();
    clawMetalMat.dispose();
    gauntletMat.dispose();
    clawLedMat.dispose();
    faceMat.dispose();
    shadowMat.dispose();
  };

  return {
    root,
    bodyGroup,
    lowerTorso,
    upperTorso,
    head,
    leftUpperArm: leftArm.upperArm,
    leftLowerArm: leftArm.lowerArm,
    leftHand: leftArm.hand,
    rightUpperArm: rightArm.upperArm,
    rightLowerArm: rightArm.lowerArm,
    rightHand: rightArm.hand,
    shadowMesh,
    setTheme,
    setFirstPerson,
    dispose,
  };
}

export interface SkyEnvironmentHandle {
  group: THREE.Group;
  update: (dt: number) => void;
  dispose: () => void;
}

export function createSkyEnvironment(): SkyEnvironmentHandle {
  const group = new THREE.Group();

  const skyGeo = new THREE.SphereGeometry(460, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x3a82e8) },
      midColor: { value: new THREE.Color(0x7fc0ff) },
      horizonColor: { value: new THREE.Color(0xd5ebff) },
      sunDir: { value: new THREE.Vector3(0.55, 0.7, 0.45).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        col = mix(col, topColor, smoothstep(0.28, 0.88, h));
        float sunGlow = pow(max(dot(dir, sunDir), 0.0), 36.0);
        float sunDisc = smoothstep(0.9965, 0.9985, dot(dir, sunDir));
        col += vec3(1.0, 0.96, 0.86) * sunGlow * 0.35;
        col = mix(col, vec3(1.0, 0.98, 0.92), sunDisc * 0.9);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyMesh);

  // High-altitude instanced blocky clouds visible through the Lab skylight
  const puffCount = 42;
  const puffGeo = new THREE.BoxGeometry(1, 1, 1);
  const puffMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
    transparent: true,
    opacity: 0.9,
  });
  const clouds = new THREE.InstancedMesh(puffGeo, puffMat, puffCount);

  interface CloudState {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    speed: number;
  }

  const cloudData: CloudState[] = [];
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (let c = 0; c < 14; c++) {
    const angle = (c / 14) * Math.PI * 2 + (c % 3) * 0.25;
    const radius = 65 + ((c * 37) % 110);
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;
    const cy = 54 + (c % 5) * 6;
    const speed = 1.2 + (c % 4) * 0.35;

    for (let p = 0; p < 3; p++) {
      const idx = c * 3 + p;
      const ox = (p - 1) * 7.5;
      const oy = p === 1 ? 2.2 : 0;
      const oz = (p % 2 === 0 ? 1 : -1) * 2.5;
      const sx = p === 1 ? 14 : 10;
      const sy = p === 1 ? 4.5 : 3.2;
      const sz = p === 1 ? 9.5 : 7.5;

      cloudData.push({
        x: cx + ox,
        y: cy + oy,
        z: cz + oz,
        sx,
        sy,
        sz,
        speed,
      });

      dummy.position.set(cx + ox, cy + oy, cz + oz);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      clouds.setMatrixAt(idx, dummy.matrix);

      const tint = 0.95 + p * 0.02;
      color.setRGB(tint, tint, 1.0);
      clouds.setColorAt(idx, color);
    }
  }
  clouds.instanceMatrix.needsUpdate = true;
  if (clouds.instanceColor) clouds.instanceColor.needsUpdate = true;
  clouds.frustumCulled = false;
  group.add(clouds);

  const update = (dt: number) => {
    for (let i = 0; i < cloudData.length; i++) {
      const c = cloudData[i];
      c.x += c.speed * dt;
      if (c.x > 220) c.x = -220;
      dummy.position.set(c.x, c.y, c.z);
      dummy.scale.set(c.sx, c.sy, c.sz);
      dummy.updateMatrix();
      clouds.setMatrixAt(i, dummy.matrix);
    }
    clouds.instanceMatrix.needsUpdate = true;
  };

  const dispose = () => {
    skyGeo.dispose();
    skyMat.dispose();
    puffGeo.dispose();
    puffMat.dispose();
  };

  return { group, update, dispose };
}
