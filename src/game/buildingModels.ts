import * as THREE from 'three';
import type { BuildingType, PlacedBuilding } from './types';
import { TILE_SIZE } from './types';
import type { FacadePBRSet, ProceduralTextureLibrary } from './textures';

export interface BuildingMaterialBank {
  emissiveMaterials: THREE.MeshStandardMaterial[];
  lampMaterials: THREE.MeshStandardMaterial[];
  trafficRed: THREE.MeshStandardMaterial;
  trafficAmber: THREE.MeshStandardMaterial;
  trafficGreen: THREE.MeshStandardMaterial;
  trafficEWRed: THREE.MeshStandardMaterial;
  trafficEWAmber: THREE.MeshStandardMaterial;
  trafficEWGreen: THREE.MeshStandardMaterial;
  inkLine: THREE.LineBasicMaterial;
  inkLineSoft: THREE.LineBasicMaterial;
  dispose: () => void;
  getFacadeMat: (set: FacadePBRSet, metalness?: number, bumpScale?: number) => THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  darkConcrete: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  roofMembrane: THREE.MeshStandardMaterial;
  roadLocal: THREE.MeshStandardMaterial;
  roadAvenue: THREE.MeshStandardMaterial;
  helipad: THREE.MeshStandardMaterial;
  awnings: THREE.MeshStandardMaterial[];
  steel: THREE.MeshStandardMaterial;
  darkSteel: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  verdigris: THREE.MeshStandardMaterial;
  glassDome: THREE.MeshPhysicalMaterial;
  roofDark: THREE.MeshStandardMaterial;
  roofTerracotta: THREE.MeshStandardMaterial;
  roofSlate: THREE.MeshStandardMaterial;
  foliageA: THREE.MeshStandardMaterial;
  foliageB: THREE.MeshStandardMaterial;
  foliageC: THREE.MeshStandardMaterial;
  blossom: THREE.MeshStandardMaterial;
  trunk: THREE.MeshStandardMaterial;
  marble: THREE.MeshStandardMaterial;
  limestone: THREE.MeshStandardMaterial;
  water: THREE.MeshPhysicalMaterial;
  accentRed: THREE.MeshStandardMaterial;
  accentBlue: THREE.MeshStandardMaterial;
  accentGreen: THREE.MeshStandardMaterial;
  accentMustard: THREE.MeshStandardMaterial;
  hedge: THREE.MeshStandardMaterial;
  solarPanel: THREE.MeshStandardMaterial;
  lampGlow: THREE.MeshStandardMaterial;
  beaconRed: THREE.MeshStandardMaterial;
  craneYellow: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  houseStucco: THREE.MeshStandardMaterial[];
}

export function createBuildingMaterialBank(tex: ProceduralTextureLibrary, isSoftwareGl: boolean): BuildingMaterialBank {
  const allMaterials: THREE.Material[] = [];
  const emissiveMaterials: THREE.MeshStandardMaterial[] = [];
  const lampMaterials: THREE.MeshStandardMaterial[] = [];

  const track = <T extends THREE.Material>(m: T): T => {
    allMaterials.push(m);
    return m;
  };

  // Signature ligne-claire dark-sepia charcoal ink outlines!
  const inkLine = track(
    new THREE.LineBasicMaterial({
      color: '#2a241f',
      transparent: true,
      opacity: 0.78,
    }),
  );
  const inkLineSoft = track(
    new THREE.LineBasicMaterial({
      color: '#2a241f',
      transparent: true,
      opacity: 0.42,
    }),
  );

  const facadeCache = new Map<string, THREE.MeshStandardMaterial>();
  const getFacadeMat = (set: FacadePBRSet, metalness = 0.04, _bumpScale = 0.02) => {
    const key = `${set.map.uuid}_${metalness}`;
    let m = facadeCache.get(key);
    if (!m) {
      m = track(
        new THREE.MeshStandardMaterial({
          map: set.map,
          roughness: metalness > 0.25 ? 0.58 : 0.9,
          metalness: Math.min(metalness, 0.2), // Illustrated matte finish (matches reference!)
          emissive: new THREE.Color('#ffe2a0'),
          emissiveMap: set.emissiveMap,
          emissiveIntensity: 0.04,
        }),
      );
      facadeCache.set(key, m);
      emissiveMaterials.push(m);
    }
    return m;
  };

  const lampGlow = track(
    new THREE.MeshStandardMaterial({
      color: '#f9f0d8',
      emissive: '#ffd272',
      emissiveIntensity: 0.14,
      roughness: 0.5,
    }),
  );
  lampMaterials.push(lampGlow);

  const beaconRed = track(
    new THREE.MeshStandardMaterial({
      color: '#d9483b',
      emissive: '#ef4444',
      emissiveIntensity: 1.0,
      roughness: 0.4,
    }),
  );
  lampMaterials.push(beaconRed);

  const trafficRed = track(new THREE.MeshStandardMaterial({ color: '#cf382c', emissive: '#ef4444', emissiveIntensity: 0.9, roughness: 0.35 }));
  const trafficAmber = track(new THREE.MeshStandardMaterial({ color: '#dfa12c', emissive: '#f59e0b', emissiveIntensity: 0.2, roughness: 0.35 }));
  const trafficGreen = track(new THREE.MeshStandardMaterial({ color: '#2b8a57', emissive: '#22c55e', emissiveIntensity: 0.9, roughness: 0.35 }));
  const trafficEWRed = track(new THREE.MeshStandardMaterial({ color: '#cf382c', emissive: '#ef4444', emissiveIntensity: 0.9, roughness: 0.35 }));
  const trafficEWAmber = track(new THREE.MeshStandardMaterial({ color: '#dfa12c', emissive: '#f59e0b', emissiveIntensity: 0.2, roughness: 0.35 }));
  const trafficEWGreen = track(new THREE.MeshStandardMaterial({ color: '#2b8a57', emissive: '#22c55e', emissiveIntensity: 0.15, roughness: 0.35 }));

  return {
    emissiveMaterials,
    lampMaterials,
    trafficRed,
    trafficAmber,
    trafficGreen,
    trafficEWRed,
    trafficEWAmber,
    trafficEWGreen,
    inkLine,
    inkLineSoft,
    getFacadeMat,
    concrete: track(new THREE.MeshStandardMaterial({ map: tex.concrete.map, roughness: 0.94, metalness: 0.0 })),
    darkConcrete: track(new THREE.MeshStandardMaterial({ color: '#8f877d', roughness: 0.94, metalness: 0.0 })),
    asphalt: track(new THREE.MeshStandardMaterial({ map: tex.asphalt.map, roughness: 0.96, metalness: 0.0 })),
    roofMembrane: track(new THREE.MeshStandardMaterial({ map: tex.roofMembrane.map, roughness: 0.92, metalness: 0.0 })),
    roadLocal: track(new THREE.MeshStandardMaterial({ map: tex.roadLocal.map, roughness: 0.96, metalness: 0.0 })),
    roadAvenue: track(new THREE.MeshStandardMaterial({ map: tex.roadAvenue.map, roughness: 0.96, metalness: 0.0 })),
    helipad: track(new THREE.MeshStandardMaterial({ map: tex.helipad, roughness: 0.9, metalness: 0.0 })),
    awnings: [
      track(new THREE.MeshStandardMaterial({ map: tex.awnings.red, roughness: 0.9, side: THREE.DoubleSide })),
      track(new THREE.MeshStandardMaterial({ map: tex.awnings.burgundy, roughness: 0.9, side: THREE.DoubleSide })),
      track(new THREE.MeshStandardMaterial({ map: tex.awnings.green, roughness: 0.9, side: THREE.DoubleSide })),
      track(new THREE.MeshStandardMaterial({ map: tex.awnings.mustard, roughness: 0.9, side: THREE.DoubleSide })),
    ],
    steel: track(new THREE.MeshStandardMaterial({ color: '#8b96a0', roughness: 0.72, metalness: 0.16 })),
    darkSteel: track(new THREE.MeshStandardMaterial({ color: '#454a4f', roughness: 0.72, metalness: 0.18 })),
    gold: track(new THREE.MeshStandardMaterial({ color: '#d9a949', roughness: 0.45, metalness: 0.42 })),
    verdigris: track(new THREE.MeshStandardMaterial({ color: '#56947f', roughness: 0.74, metalness: 0.12 })),
    glassDome: track(
      new THREE.MeshPhysicalMaterial({
        color: isSoftwareGl ? '#8eb6cf' : '#9cc2d8',
        roughness: 0.25,
        metalness: 0.08,
        clearcoat: 0.5,
        transparent: true,
        opacity: 0.78,
      }),
    ),
    roofDark: track(new THREE.MeshStandardMaterial({ color: '#4f555c', roughness: 0.9 })),
    roofTerracotta: track(new THREE.MeshStandardMaterial({ color: '#b5563b', roughness: 0.88 })),
    roofSlate: track(new THREE.MeshStandardMaterial({ color: '#5b6d7e', roughness: 0.86 })),
    foliageA: track(new THREE.MeshStandardMaterial({ color: '#5a8e43', roughness: 0.94 })),
    foliageB: track(new THREE.MeshStandardMaterial({ color: '#72a350', roughness: 0.94 })),
    foliageC: track(new THREE.MeshStandardMaterial({ color: '#89b45a', roughness: 0.94 })),
    blossom: track(new THREE.MeshStandardMaterial({ color: '#db7ea0', roughness: 0.92 })),
    trunk: track(new THREE.MeshStandardMaterial({ color: '#6b4e38', roughness: 0.95 })),
    marble: track(new THREE.MeshStandardMaterial({ color: '#f3ecde', roughness: 0.9 })),
    limestone: track(new THREE.MeshStandardMaterial({ color: '#e5dac5', roughness: 0.92 })),
    water: track(
      new THREE.MeshPhysicalMaterial({
        color: '#5a9db8',
        roughness: 0.22,
        metalness: 0.08,
        clearcoat: 0.6,
      }),
    ),
    accentRed: track(new THREE.MeshStandardMaterial({ color: '#b44334', roughness: 0.84 })),
    accentBlue: track(new THREE.MeshStandardMaterial({ color: '#3b6d96', roughness: 0.82 })),
    accentGreen: track(new THREE.MeshStandardMaterial({ color: '#7ca05a', roughness: 0.94 })),
    accentMustard: track(new THREE.MeshStandardMaterial({ color: '#d6a03a', roughness: 0.82 })),
    hedge: track(new THREE.MeshStandardMaterial({ color: '#4a7538', roughness: 0.94 })),
    solarPanel: track(new THREE.MeshStandardMaterial({ color: '#325278', roughness: 0.42, metalness: 0.25 })),
    lampGlow,
    beaconRed,
    craneYellow: track(new THREE.MeshStandardMaterial({ color: '#dc9f32', roughness: 0.72, metalness: 0.12 })),
    wood: track(new THREE.MeshStandardMaterial({ color: '#a87c52', roughness: 0.9 })),
    contactShadow: track(
      new THREE.MeshBasicMaterial({
        map: tex.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.48,
      }),
    ),
    houseStucco: [
      track(new THREE.MeshStandardMaterial({ color: '#f2e8d6', roughness: 0.92 })),
      track(new THREE.MeshStandardMaterial({ color: '#e9d3bd', roughness: 0.92 })),
      track(new THREE.MeshStandardMaterial({ color: '#d6dfe2', roughness: 0.92 })),
      track(new THREE.MeshStandardMaterial({ color: '#e6c5b3', roughness: 0.92 })),
    ],
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
    },
  };
}

/**
 * Adds crisp pen-and-ink architectural edge lines to a mesh.
 */
function addInk(mesh: THREE.Mesh, bank: BuildingMaterialBank, threshold = 24, soft = false) {
  const eGeo = new THREE.EdgesGeometry(mesh.geometry, threshold);
  const lines = new THREE.LineSegments(eGeo, soft ? bank.inkLineSoft : bank.inkLine);
  mesh.add(lines);
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  cast = true,
  receive = true,
  bankForInk?: BuildingMaterialBank,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  if (bankForInk) addInk(mesh, bankForInk, 24);
  parent.add(mesh);
  return mesh;
}

function addCyl(
  parent: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  seg: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  cast = true,
  bankForInk?: BuildingMaterialBank,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  if (bankForInk) addInk(mesh, bankForInk, 34);
  parent.add(mesh);
  return mesh;
}

function addContactAO(parent: THREE.Object3D, bank: BuildingMaterialBank, w: number, d: number, y = 0.115) {
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), bank.contactShadow);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = y;
  plane.renderOrder = 1;
  parent.add(plane);
}

function addDetailedTree(
  parent: THREE.Object3D,
  bank: BuildingMaterialBank,
  x: number,
  z: number,
  scale = 1,
  conifer = false,
  isBlossom = false,
  baseY = 0,
) {
  const g = new THREE.Group();
  g.position.set(x, baseY, z);
  g.scale.setScalar(scale);
  addCyl(g, 0.04, 0.062, 0.44, 6, bank.trunk, 0, 0.22, 0, true, bank);
  if (conifer) {
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.56, 7), bank.foliageA);
    c1.position.y = 0.48;
    c1.castShadow = true;
    addInk(c1, bank, 38, true);
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.48, 7), bank.foliageB);
    c2.position.y = 0.74;
    c2.castShadow = true;
    addInk(c2, bank, 38, true);
    const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.36, 7), bank.foliageC);
    c3.position.y = 0.98;
    c3.castShadow = true;
    addInk(c3, bank, 38, true);
    g.add(c1, c2, c3);
  } else {
    const mA = isBlossom ? bank.blossom : bank.foliageA;
    const mB = isBlossom ? bank.blossom : bank.foliageB;
    const mC = isBlossom ? bank.blossom : bank.foliageC;
    const l1 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 0), mA);
    l1.position.set(-0.1, 0.54, 0.05);
    l1.castShadow = true;
    addInk(l1, bank, 34, true);
    const l2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.23, 0), mB);
    l2.position.set(0.12, 0.58, -0.06);
    l2.castShadow = true;
    addInk(l2, bank, 34, true);
    const l3 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.21, 0), mC);
    l3.position.set(0.02, 0.73, 0.02);
    l3.castShadow = true;
    addInk(l3, bank, 34, true);
    g.add(l1, l2, l3);
  }
  parent.add(g);
}

function addRooftopEquipment(
  parent: THREE.Object3D,
  bank: BuildingMaterialBank,
  w: number,
  d: number,
  topY: number,
  includeAntenna = false,
) {
  const pH = 0.16;
  const t = 0.1;
  addBox(parent, w, pH, t, bank.marble, 0, topY + pH / 2, d / 2 - t / 2, false, true, bank);
  addBox(parent, w, pH, t, bank.marble, 0, topY + pH / 2, -d / 2 + t / 2, false, true, bank);
  addBox(parent, t, pH, d - t * 2, bank.marble, w / 2 - t / 2, topY + pH / 2, 0, false, true, bank);
  addBox(parent, t, pH, d - t * 2, bank.marble, -w / 2 + t / 2, topY + pH / 2, 0, false, true, bank);

  addBox(parent, w - t * 2.2, 0.04, d - t * 2.2, bank.roofMembrane, 0, topY + 0.02, 0, false, true);

  const phW = Math.min(0.95, w * 0.36);
  const phD = Math.min(0.75, d * 0.32);
  addBox(parent, phW, 0.42, phD, bank.limestone, -w * 0.18, topY + 0.21, -d * 0.15, true, true, bank);
  addBox(parent, phW * 0.9, 0.12, 0.04, bank.darkSteel, -w * 0.18, topY + 0.25, -d * 0.15 + phD / 2 + 0.01, false);

  addBox(parent, 0.36, 0.18, 0.3, bank.steel, w * 0.2, topY + 0.09, d * 0.14, false, true, bank);
  addCyl(parent, 0.11, 0.11, 0.05, 8, bank.darkSteel, w * 0.2, topY + 0.19, d * 0.14, false);

  // Cute tiny rooftop greenery terrace + umbrella!
  addDetailedTree(parent, bank, -w * 0.24, d * 0.22, 0.56, false, false, topY + 0.02);

  if (includeAntenna) {
    addCyl(parent, 0.02, 0.036, 1.35, 6, bank.darkSteel, -w * 0.18, topY + 1.0, -d * 0.15, false);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), bank.beaconRed);
    tip.position.set(-w * 0.18, topY + 1.68, -d * 0.15);
    parent.add(tip);
  }
}

function addCurvedLamp(parent: THREE.Object3D, bank: BuildingMaterialBank, x: number, z: number, armDirX: number, armDirZ: number, h = 1.15) {
  addCyl(parent, 0.026, 0.04, h, 6, bank.darkSteel, x, h / 2, z, false);
  addBox(parent, Math.abs(armDirX) * 0.28 + 0.04, 0.04, Math.abs(armDirZ) * 0.28 + 0.04, bank.darkSteel, x + armDirX * 0.12, h, z + armDirZ * 0.12, false, true, bank);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.1), bank.lampGlow);
  head.position.set(x + armDirX * 0.24, h - 0.03, z + armDirZ * 0.24);
  addInk(head, bank, 28);
  parent.add(head);
}

function addTrafficLight(
  parent: THREE.Object3D,
  bank: BuildingMaterialBank,
  x: number,
  z: number,
  rotY: number,
  axis: 'ns' | 'ew',
) {
  const g = new THREE.Group();
  g.position.set(x, 0.1, z);
  g.rotation.y = rotY;
  addCyl(g, 0.034, 0.044, 1.08, 6, bank.darkSteel, 0, 0.54, 0, false, bank);
  // Signature yellow pedestrian crossing push-button box
  addBox(g, 0.08, 0.12, 0.06, bank.accentMustard, 0, 0.36, 0.045, false, true, bank);
  addBox(g, 0.56, 0.04, 0.04, bank.darkSteel, 0.26, 1.04, 0, false);
  addBox(g, 0.14, 0.29, 0.09, bank.darkSteel, 0.42, 0.93, 0, false, true, bank);
  const redMat = axis === 'ns' ? bank.trafficRed : bank.trafficEWRed;
  const ambMat = axis === 'ns' ? bank.trafficAmber : bank.trafficEWAmber;
  const grnMat = axis === 'ns' ? bank.trafficGreen : bank.trafficEWGreen;
  const rDot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), redMat);
  rDot.position.set(0.42, 1.01, 0.046);
  const aDot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), ambMat);
  aDot.position.set(0.42, 0.93, 0.046);
  const gDot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), grnMat);
  gDot.position.set(0.42, 0.85, 0.046);
  g.add(rDot, aDot, gDot);
  parent.add(g);
}

function addBusShelter(parent: THREE.Object3D, bank: BuildingMaterialBank, x: number, z: number, rotY: number) {
  const g = new THREE.Group();
  g.position.set(x, 0.12, z);
  g.rotation.y = rotY;
  addBox(g, 0.92, 0.045, 0.36, bank.darkSteel, 0, 0.48, 0, false, true, bank);
  addBox(g, 0.88, 0.44, 0.04, bank.glassDome, 0, 0.25, -0.14, false, true, bank);
  addBox(g, 0.68, 0.06, 0.15, bank.wood, 0, 0.14, -0.05, false, true, bank);
  addBox(g, 0.045, 0.46, 0.045, bank.darkSteel, -0.4, 0.23, -0.14, false);
  addBox(g, 0.045, 0.46, 0.045, bank.darkSteel, 0.4, 0.23, -0.14, false);
  addCyl(g, 0.055, 0.048, 0.18, 6, bank.darkSteel, 0.58, 0.09, 0, false, bank);
  parent.add(g);
}

export function buildRoadMesh(
  type: BuildingType,
  bank: BuildingMaterialBank,
  neighbors: { n: boolean; s: boolean; e: boolean; w: boolean },
): THREE.Group {
  const g = new THREE.Group();
  const s = TILE_SIZE;

  if (type === 'bridge') {
    addBox(g, 0.62, 3.0, s * 0.92, bank.darkConcrete, -s * 0.36, -1.25, 0, false, true, bank);
    addBox(g, 0.62, 3.0, s * 0.92, bank.darkConcrete, s * 0.36, -1.25, 0, false, true, bank);
    addBox(g, 0.78, 0.45, s * 0.96, bank.limestone, -s * 0.36, 0.1, 0, true, true, bank);
    addBox(g, 0.78, 0.45, s * 0.96, bank.limestone, s * 0.36, 0.1, 0, true, true, bank);

    addBox(g, s + 0.14, 0.32, s, bank.concrete, 0, 0.22, 0, true, true, bank);
    const roadTop = new THREE.Mesh(new THREE.PlaneGeometry(s + 0.14, s - 0.56), bank.roadAvenue);
    roadTop.rotation.x = -Math.PI / 2;
    roadTop.rotation.z = Math.PI / 2;
    roadTop.position.y = 0.39;
    roadTop.receiveShadow = true;
    g.add(roadTop);

    [-1, 1].forEach((side) => {
      const pz = side * (s * 0.47);
      addBox(g, s + 0.14, 0.28, 0.2, bank.limestone, 0, 0.52, pz, true, true, bank);
      addBox(g, s + 0.14, 0.08, 0.1, bank.darkSteel, 0, 0.72, pz, false, true, bank);

      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-s * 0.48, 0.55, pz),
        new THREE.Vector3(-s * 0.24, 1.48, pz),
        new THREE.Vector3(0, 1.78, pz),
        new THREE.Vector3(s * 0.24, 1.48, pz),
        new THREE.Vector3(s * 0.48, 0.55, pz),
      ]);
      const archGeo = new THREE.TubeGeometry(archCurve, 16, 0.09, 6, false);
      const archMesh = new THREE.Mesh(archGeo, bank.steel);
      archMesh.castShadow = true;
      addInk(archMesh, bank, 34);
      g.add(archMesh);

      [-0.28, 0, 0.28].forEach((frac) => {
        const hx = frac * s;
        const hLen = frac === 0 ? 1.15 : 0.88;
        addCyl(g, 0.022, 0.022, hLen, 5, bank.darkSteel, hx, 0.62 + hLen / 2, pz, false);
      });

      addCurvedLamp(g, bank, 0, pz * 0.96, 0, -side, 1.42);
    });
    return g;
  }

  const roadMat = type === 'avenue' ? bank.roadAvenue : bank.roadLocal;
  addBox(g, s, 0.12, s, bank.concrete, 0, 0.04, 0, false, true);

  const count = Number(neighbors.n) + Number(neighbors.s) + Number(neighbors.e) + Number(neighbors.w);
  const roadW = type === 'avenue' ? s * 0.8 : s * 0.67;

  const isNS = (neighbors.n || neighbors.s) && !neighbors.e && !neighbors.w;
  const isEW = (neighbors.e || neighbors.w) && !neighbors.n && !neighbors.s;

  if (count === 0 || isNS) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(s, s), roadMat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = 0.115;
    plane.receiveShadow = true;
    g.add(plane);
    if (type === 'avenue') {
      addCurvedLamp(g, bank, -s * 0.43, 0, 1, 0, 1.18);
      addCurvedLamp(g, bank, s * 0.43, 0, -1, 0, 1.18);
    }
  } else if (isEW) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(s, s), roadMat);
    plane.rotation.x = -Math.PI / 2;
    plane.rotation.z = Math.PI / 2;
    plane.position.y = 0.115;
    plane.receiveShadow = true;
    g.add(plane);
    if (type === 'avenue') {
      addCurvedLamp(g, bank, 0, -s * 0.44, 0, 1, 1.18);
      addBusShelter(g, bank, 0, s * 0.44, Math.PI);
    }
  } else {
    addBox(g, roadW, 0.025, roadW, bank.asphalt, 0, 0.112, 0, false, true);
    const armLen = (s - roadW) / 2 + 0.04;
    const armOffset = roadW / 2 + armLen / 2 - 0.04;
    if (neighbors.n) addBox(g, roadW, 0.025, armLen, bank.asphalt, 0, 0.112, -armOffset, false, true);
    if (neighbors.s) addBox(g, roadW, 0.025, armLen, bank.asphalt, 0, 0.112, armOffset, false, true);
    if (neighbors.e) addBox(g, armLen, 0.025, roadW, bank.asphalt, armOffset, 0.112, 0, false, true);
    if (neighbors.w) addBox(g, armLen, 0.025, roadW, bank.asphalt, -armOffset, 0.112, 0, false, true);

    const stripes = type === 'avenue' ? 5 : 4;
    const spacing = roadW / (stripes + 1.5);
    for (let i = 0; i < stripes; i++) {
      const p = (i - (stripes - 1) / 2) * spacing * 1.12;
      if (neighbors.n) addBox(g, 0.17, 0.01, 0.52, bank.marble, p, 0.128, -roadW * 0.5, false, true);
      if (neighbors.s) addBox(g, 0.17, 0.01, 0.52, bank.marble, p, 0.128, roadW * 0.5, false, true);
      if (neighbors.e) addBox(g, 0.52, 0.01, 0.17, bank.marble, roadW * 0.5, 0.128, p, false, true);
      if (neighbors.w) addBox(g, 0.52, 0.01, 0.17, bank.marble, -roadW * 0.5, 0.128, p, false, true);
    }

    if (count >= 3) {
      // North/South facing signal pole + East/West facing signal pole with independent phases
      addTrafficLight(g, bank, -s * 0.43, -s * 0.43, 0, 'ns');
      addTrafficLight(g, bank, s * 0.43, s * 0.43, Math.PI, 'ns');
      addTrafficLight(g, bank, s * 0.43, -s * 0.43, -Math.PI * 0.5, 'ew');
      addTrafficLight(g, bank, -s * 0.43, s * 0.43, Math.PI * 0.5, 'ew');
    } else {
      addCurvedLamp(g, bank, s * 0.43, -s * 0.43, -0.7, 0.7, 1.05);
    }
  }

  return g;
}

export function buildStructureMesh(
  b: PlacedBuilding,
  bank: BuildingMaterialBank,
  tex: ProceduralTextureLibrary,
): THREE.Group {
  const g = new THREE.Group();
  const s = TILE_SIZE;
  const lvl = b.level;
  const v = b.variant;

  // Crisp stone-tiled lot foundation with ink rim
  addBox(g, s - 0.08, 0.1, s - 0.08, bank.concrete, 0, 0.05, 0, false, true, bank);

  switch (b.type) {
    case 'house': {
      addBox(g, s - 0.24, 0.04, s - 0.24, bank.accentGreen, 0, 0.11, 0, false, true);
      addBox(g, s - 0.36, 0.22, 0.14, bank.hedge, 0, 0.2, -s * 0.42, true, true, bank);
      addBox(g, 0.14, 0.22, s * 0.56, bank.hedge, -s * 0.42, 0.2, -s * 0.14, true, true, bank);

      addBox(g, 0.88, 0.045, 1.5, bank.asphalt, 0.96, 0.122, 0.98, false, true);
      addBox(g, 0.45, 0.045, 0.95, bank.concrete, -0.35, 0.122, 1.25, false, true);

      const wallMat = bank.houseStucco[v % bank.houseStucco.length];
      const roofMat = v % 3 === 0 ? bank.roofTerracotta : bank.roofSlate;
      const bodyH = 1.12 + (lvl - 1) * 0.38;

      addContactAO(g, bank, 2.9, 2.45);
      addBox(g, 2.02, bodyH, 1.72, wallMat, -0.34, 0.1 + bodyH / 2, -0.18, true, true, bank);
      addBox(g, 2.14, 0.09, 1.84, bank.marble, -0.34, 0.1 + bodyH, -0.18, false, true, bank);
      addBox(g, 0.96, 0.8, 1.22, wallMat, 0.96, 0.5, 0.14, true, true, bank);
      addBox(g, 0.74, 0.58, 0.05, bank.marble, 0.96, 0.4, 0.75, false, true, bank);

      if (v === 3 && lvl >= 1) {
        addBox(g, 2.18, 0.12, 1.86, bank.roofSlate, -0.34, 0.1 + bodyH + 0.06, -0.18, true, true, bank);
        addBox(g, 1.15, 0.56, 1.05, bank.houseStucco[(v + 1) % 4], -0.68, 0.1 + bodyH + 0.36, -0.38, true, true, bank);
        addBox(g, 1.25, 0.08, 1.15, bank.roofTerracotta, -0.68, 0.1 + bodyH + 0.66, -0.38, true, true, bank);
      } else {
        const roof = new THREE.Mesh(new THREE.ConeGeometry(1.66, 0.88, 4), roofMat);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(-0.34, 0.1 + bodyH + 0.44, -0.18);
        roof.scale.set(1.06, 1, 0.92);
        roof.castShadow = true;
        addInk(roof, bank, 22);
        g.add(roof);
        addBox(g, 0.24, 0.65, 0.24, bank.roofTerracotta, -0.92, 0.1 + bodyH + 0.56, -0.45, true, true, bank);
      }

      addBox(g, 0.98, 0.08, 0.48, bank.marble, -0.34, 0.76, 0.88, true, true, bank);
      addCyl(g, 0.035, 0.035, 0.64, 6, bank.marble, -0.74, 0.44, 1.06, false);
      addCyl(g, 0.035, 0.035, 0.64, 6, bank.marble, 0.06, 0.44, 1.06, false);
      addBox(g, 0.36, 0.56, 0.05, bank.wood, -0.34, 0.44, 0.69, false, true, bank);
      addBox(g, 0.42, 0.34, 0.05, bank.glassDome, -0.92, 0.68, 0.69, false, true, bank);
      addBox(g, 0.42, 0.34, 0.05, bank.glassDome, 0.26, 0.68, 0.69, false, true, bank);

      addDetailedTree(g, bank, 1.32, -1.16, 0.88, false, v === 2);
      addDetailedTree(g, bank, -1.35, 1.15, 0.76, v % 2 === 1);
      break;
    }

    case 'apartment': {
      // Iconic European Haussmann / Brick / Modernist apartment block with mansard roof & balcony trees!
      const facadeSet =
        v % 3 === 0
          ? tex.facades.apartmentBrick
          : v % 3 === 1
            ? tex.facades.apartmentWarm
            : tex.facades.apartmentSlate;
      const fMat = bank.getFacadeMat(facadeSet, 0.04);
      const h = 3.5 + lvl * 1.25;

      addContactAO(g, bank, 3.5, 3.25);
      // Limestone ground floor lobby + striped canopy awning
      addBox(g, 3.05, 0.68, 2.85, bank.limestone, 0, 0.44, 0, true, true, bank);
      const awning = addBox(g, 1.48, 0.1, 0.58, bank.awnings[v % bank.awnings.length], 0, 0.72, 1.62, true, true, bank);
      awning.rotation.x = 0.24;

      // Main illustrated facade block
      addBox(g, 2.84, h, 2.5, fMat, 0, 0.78 + h / 2, 0, true, true, bank);
      // Corner limestone quoins/pilasters
      [-1.39, 1.39].forEach((cx) => {
        [-1.21, 1.21].forEach((cz) => {
          addBox(g, 0.16, h, 0.16, bank.marble, cx, 0.78 + h / 2, cz, false, true, bank);
        });
      });

      // Projecting balconies with dark wrought-iron rails + miniature potted balcony shrubs!
      const floors = 2 + Math.min(2, lvl);
      for (let i = 1; i <= floors; i++) {
        const by = 0.8 + (i / (floors + 0.5)) * h;
        addBox(g, 2.96, 0.09, 0.36, bank.marble, 0, by, 1.34, true, true, bank);
        addBox(g, 2.94, 0.16, 0.04, bank.darkSteel, 0, by + 0.12, 1.5, false);
        if (i === floors - 1 && v % 2 === 1) {
          addDetailedTree(g, bank, -0.95, 1.34, 0.44, false, false, by + 0.04);
          addDetailedTree(g, bank, 0.88, 1.34, 0.4, false, false, by + 0.04);
        }
      }

      // Classic Parisian sloped blue-slate mansard roof with dormer accent (matches Screenshots 1 & 2!)
      const topY = 0.78 + h;
      if (v % 3 !== 2) {
        const mansard = new THREE.Mesh(
          new THREE.CylinderGeometry(1.75, 2.15, 0.68, 4),
          v % 3 === 0 ? bank.roofTerracotta : bank.roofSlate,
        );
        mansard.rotation.y = Math.PI / 4;
        mansard.scale.set(1.0, 1, 0.88);
        mansard.position.set(0, topY + 0.34, 0);
        mansard.castShadow = true;
        addInk(mansard, bank, 22);
        g.add(mansard);
        // Little European chimneys
        addBox(g, 0.22, 0.62, 0.22, bank.limestone, -0.92, topY + 0.72, -0.32, true, true, bank);
        addBox(g, 0.22, 0.55, 0.22, bank.limestone, 0.85, topY + 0.68, 0.35, true, true, bank);
      } else {
        addRooftopEquipment(g, bank, 2.86, 2.52, topY, lvl >= 2);
      }
      addDetailedTree(g, bank, -1.52, 1.46, 0.72, false);
      addDetailedTree(g, bank, 1.52, 1.46, 0.68, true);
      break;
    }

    case 'res_tower': {
      const fMat = bank.getFacadeMat(tex.facades.glassSilver, 0.14);
      const podiumH = 1.2;
      const towerH = 7.4 + lvl * 2.4;

      addContactAO(g, bank, 3.6, 3.6);
      addBox(g, 3.35, podiumH, 3.35, bank.limestone, 0, 0.1 + podiumH / 2, 0, true, true, bank);
      addBox(g, 2.5, 0.1, 0.7, bank.accentRed, 0, 0.98, 1.85, true, true, bank);
      addBox(g, 3.1, 0.08, 3.1, bank.accentGreen, 0, 0.1 + podiumH + 0.04, 0, false, true);

      addBox(g, 2.38, towerH, 2.18, fMat, 0, 0.1 + podiumH + towerH / 2, 0, true, true, bank);
      [-1.18, 1.18].forEach((cx) => {
        addBox(g, 0.14, towerH + 0.2, 2.26, bank.marble, cx, 0.1 + podiumH + towerH / 2, 0, false, true, bank);
      });
      const midTop = 0.1 + podiumH + towerH;
      addBox(g, 1.9, 1.7, 1.78, fMat, 0, midTop + 0.85, 0, true, true, bank);
      addBox(g, 2.02, 0.16, 1.9, bank.roofSlate, 0, midTop + 1.76, 0, false, true, bank);
      addRooftopEquipment(g, bank, 1.92, 1.8, midTop + 1.82, true);
      break;
    }

    case 'shop': {
      // Corner Parisian boutique with striped canvas awnings & patio cafe!
      const fMat = bank.getFacadeMat(tex.facades.retail, 0.04);
      const h = 2.05 + (lvl - 1) * 0.78;
      const awnMat = bank.awnings[v % bank.awnings.length];
      const trimMat = v % 3 === 0 ? bank.accentRed : v % 3 === 1 ? bank.accentBlue : bank.accentGreen;

      addContactAO(g, bank, 3.55, 3.15);
      addBox(g, 3.25, h, 2.7, fMat, 0, 0.1 + h / 2, -0.14, true, true, bank);
      // Angled striped canvas storefront awnings
      const aw1 = addBox(g, 1.48, 0.08, 0.68, awnMat, -0.82, 0.82, 1.4, true, true, bank);
      aw1.rotation.x = 0.34;
      const aw2 = addBox(g, 1.48, 0.08, 0.68, bank.awnings[(v + 1) % bank.awnings.length], 0.82, 0.82, 1.4, true, true, bank);
      aw2.rotation.x = 0.34;

      // Sidewalk cafe tables & parasols
      [-0.95, 0.95].forEach((tx) => {
        addCyl(g, 0.16, 0.16, 0.04, 8, bank.marble, tx, 0.32, 1.62, false, bank);
        addCyl(g, 0.025, 0.03, 0.22, 6, bank.darkSteel, tx, 0.2, 1.62, false);
      });
      addBox(g, 1.95, 0.36, 0.14, trimMat, 0, 0.1 + h - 0.26, 1.24, false, true, bank);
      addBox(g, 3.38, 0.16, 2.84, bank.roofSlate, 0, 0.1 + h + 0.08, -0.14, true, true, bank);
      addRooftopEquipment(g, bank, 3.24, 2.7, 0.1 + h + 0.16, false);
      break;
    }

    case 'office': {
      const facadeSet = v % 2 === 0 ? tex.facades.glassBlue : tex.facades.glassBronze;
      const fMat = bank.getFacadeMat(facadeSet, 0.28);
      const h = 8.4 + lvl * 2.6;

      addContactAO(g, bank, 3.7, 3.7);
      addBox(g, 3.45, 1.25, 3.45, bank.limestone, 0, 0.72, 0, true, true, bank);
      addBox(g, 2.35, 0.12, 0.85, bank.accentBlue, 0, 1.12, 1.92, true, true, bank);
      addBox(g, 2.62, h, 2.62, fMat, 0, 1.35 + h / 2, 0, true, true, bank);
      addBox(g, 2.76, h * 0.62, 0.88, bank.marble, 0, 1.35 + h * 0.31, 0, true, true, bank);
      addBox(g, 0.88, h * 0.62, 2.76, bank.marble, 0, 1.35 + h * 0.31, 0, true, true, bank);
      addBox(g, 2.68, 0.36, 2.68, bank.roofSlate, 0, 1.35 + h * 0.56, 0, false, true, bank);

      const topY = 1.35 + h;
      addBox(g, 2.1, 1.25, 2.1, fMat, 0, topY + 0.62, 0, true, true, bank);
      addBox(g, 2.22, 0.14, 2.22, bank.roofSlate, 0, topY + 1.28, 0, false, true, bank);
      const heli = addCyl(g, 0.78, 0.78, 0.06, 18, bank.helipad, 0, topY + 1.36, 0, false, bank);
      heli.receiveShadow = true;
      addCyl(g, 0.03, 0.08, 2.8, 6, bank.darkSteel, 0.82, topY + 2.65, -0.82, false);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), bank.beaconRed);
      tip.position.set(0.82, topY + 4.08, -0.82);
      g.add(tip);
      break;
    }

    case 'mall': {
      const fMat = bank.getFacadeMat(tex.facades.retail, 0.08);
      const h = 2.4 + (lvl - 1) * 0.6;
      addContactAO(g, bank, 3.85, 3.7);
      addBox(g, 3.72, h, 3.42, fMat, 0, 0.1 + h / 2, 0, true, true, bank);
      const dome = new THREE.Mesh(
        new THREE.CylinderGeometry(1.12, 1.12, 2.8, 16, 1, false, 0, Math.PI),
        bank.glassDome,
      );
      dome.rotation.z = Math.PI / 2;
      dome.rotation.y = Math.PI / 2;
      dome.position.set(0, 0.1 + h, 0);
      addInk(dome, bank, 26);
      g.add(dome);
      [-1.0, 0, 1.0].forEach((rz) => {
        addBox(g, 2.3, 0.1, 0.12, bank.darkSteel, 0, 0.1 + h + 0.55, rz, false);
      });
      addBox(g, 1.75, 1.48, 0.52, bank.accentRed, 0, 0.84, 1.82, true, true, bank);
      addBox(g, 2.15, 0.12, 0.72, bank.gold, 0, 1.56, 1.92, false, true, bank);
      addBox(g, 3.82, 0.18, 3.52, bank.marble, 0, 0.1 + h + 0.05, 0, true, true, bank);
      break;
    }

    case 'factory': {
      const fMat = bank.getFacadeMat(tex.facades.industrial, 0.06);
      addContactAO(g, bank, 3.75, 3.3);
      addBox(g, 3.48, 1.7, 2.6, fMat, -0.1, 0.95, -0.22, true, true, bank);
      for (let i = -1; i <= 1; i++) {
        const bay = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.62, 2.42), bank.roofSlate);
        bay.position.set(i * 1.05 - 0.1, 1.9, -0.22);
        bay.rotation.z = 0.24;
        bay.castShadow = true;
        addInk(bay, bank, 24);
        g.add(bay);
      }
      [[1.18, 3.4 + lvl * 0.55], [0.48, 2.7 + lvl * 0.45]].forEach(([sx, sh]) => {
        addCyl(g, 0.2, 0.29, sh, 10, bank.roofTerracotta, sx, sh / 2 + 0.1, -1.15, true, bank);
        addCyl(g, 0.21, 0.22, 0.3, 10, bank.accentRed, sx, sh - 0.25, -1.15);
        addCyl(g, 0.215, 0.225, 0.22, 10, bank.marble, sx, sh - 0.62, -1.15);
      });
      addCyl(g, 0.45, 0.45, 2.2, 12, bank.steel, -1.35, 1.2, 1.12, true, bank);
      addBox(g, 1.5, 0.92, 0.62, bank.roofDark, -0.15, 0.56, 1.26, true, true, bank);
      addBox(g, 0.72, 0.24, 0.5, bank.wood, 1.05, 0.22, 1.28, false, true, bank);
      addBox(g, 0.56, 0.24, 0.45, bank.craneYellow, 1.05, 0.46, 1.28, false, true, bank);
      break;
    }

    case 'power_solar': {
      addBox(g, s - 0.16, 0.08, s - 0.16, bank.darkConcrete, 0, 0.09, 0, false, true, bank);
      for (let r = -1; r <= 1; r++) {
        for (let c = -1; c <= 1; c++) {
          const panel = addBox(g, 0.98, 0.07, 0.76, bank.solarPanel, c * 1.14, 0.52, r * 1.1, true, true, bank);
          panel.rotation.x = 0.42;
          addCyl(g, 0.035, 0.05, 0.44, 6, bank.steel, c * 1.14, 0.28, r * 1.1, false);
        }
      }
      addBox(g, 0.78, 0.74, 0.52, bank.marble, -1.35, 0.47, -1.35, true, true, bank);
      addBox(g, 0.82, 0.08, 0.56, bank.darkSteel, -1.35, 0.88, -1.35, false, true, bank);
      break;
    }

    case 'school': {
      const fMat = bank.getFacadeMat(tex.facades.civic, 0.04);
      addBox(g, s - 0.2, 0.05, s - 0.2, bank.accentGreen, 0, 0.11, 0, false, true);
      addBox(g, 3.15, 1.55, 1.22, fMat, 0, 0.88, -0.78, true, true, bank);
      addBox(g, 1.02, 1.38, 1.88, fMat, -1.06, 0.79, 0.42, true, true, bank);
      addBox(g, 1.02, 1.38, 1.88, fMat, 1.06, 0.79, 0.42, true, true, bank);
      addBox(g, 3.26, 0.2, 1.34, bank.roofTerracotta, 0, 1.72, -0.78, true, true, bank);
      addBox(g, 1.12, 0.16, 1.98, bank.roofTerracotta, -1.06, 1.54, 0.42, true, true, bank);
      addBox(g, 1.12, 0.16, 1.98, bank.roofTerracotta, 1.06, 1.54, 0.42, true, true, bank);
      addBox(g, 0.82, 3.0 + lvl * 0.4, 0.82, bank.marble, 0, 1.6 + lvl * 0.2, -0.78, true, true, bank);
      const clock = addCyl(g, 0.2, 0.2, 0.06, 12, bank.gold, 0, 2.55 + lvl * 0.4, -0.35, false, bank);
      clock.rotation.x = Math.PI / 2;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.58, 1.02, 4), bank.verdigris);
      spire.rotation.y = Math.PI / 4;
      spire.position.set(0, 3.6 + lvl * 0.4, -0.78);
      spire.castShadow = true;
      addInk(spire, bank, 22);
      g.add(spire);
      addDetailedTree(g, bank, 0, 0.85, 0.8, false, true);
      break;
    }

    case 'hospital': {
      const fMat = bank.getFacadeMat(tex.facades.apartmentSlate, 0.06);
      addContactAO(g, bank, 3.65, 3.4);
      addBox(g, 3.42, 0.9, 3.12, bank.marble, 0, 0.55, 0, true, true, bank);
      addBox(g, 2.4, 3.5 + lvl * 0.8, 2.22, fMat, -0.2, 2.75 + lvl * 0.4, -0.2, true, true, bank);
      const topY = 4.5 + lvl * 0.8;
      addRooftopEquipment(g, bank, 2.44, 2.26, topY, true);
      addBox(g, 0.82, 0.12, 0.24, bank.accentRed, -0.2, topY + 0.09, -0.2, false, true, bank);
      addBox(g, 0.24, 0.12, 0.82, bank.accentRed, -0.2, topY + 0.09, -0.2, false, true, bank);
      addBox(g, 0.62, 0.18, 0.1, bank.accentRed, -0.2, 2.55, 0.95, false, true, bank);
      addBox(g, 0.18, 0.62, 0.1, bank.accentRed, -0.2, 2.55, 0.95, false, true, bank);
      addBox(g, 1.32, 0.12, 0.92, bank.marble, 0.95, 0.94, 1.28, true, true, bank);
      addCyl(g, 0.56, 0.56, 0.06, 16, bank.helipad, 1.02, 1.03, -0.78, false, bank);
      break;
    }

    case 'police': {
      const fMat = bank.getFacadeMat(tex.facades.civic, 0.04);
      addContactAO(g, bank, 3.15, 2.8);
      addBox(g, 2.85, 1.95 + lvl * 0.35, 2.42, fMat, 0, 1.05 + lvl * 0.15, 0, true, true, bank);
      addBox(g, 3.0, 0.2, 2.56, bank.accentBlue, 0, 2.08 + lvl * 0.35, 0, true, true, bank);
      addBox(g, 1.2, 0.82, 0.52, bank.marble, 0, 0.5, 1.3, true, true, bank);
      const shield = addBox(g, 0.44, 0.44, 0.1, bank.gold, 0, 1.5, 1.26, false, true, bank);
      shield.rotation.z = Math.PI / 4;
      addRooftopEquipment(g, bank, 2.86, 2.44, 2.18 + lvl * 0.35, true);
      break;
    }

    case 'fire_station': {
      addContactAO(g, bank, 3.2, 2.9);
      addBox(g, 2.94, 1.6, 2.6, bank.accentRed, 0, 0.9, 0, true, true, bank);
      addBox(g, 3.06, 0.18, 2.72, bank.roofSlate, 0, 1.78, 0, true, true, bank);
      [-0.78, 0, 0.78].forEach((bx) => {
        addBox(g, 0.64, 0.88, 0.08, bank.marble, bx, 0.54, 1.32, false, true, bank);
        addBox(g, 0.6, 0.08, 0.09, bank.glassDome, bx, 0.74, 1.33, false);
      });
      addBox(g, 0.74, 3.2 + lvl * 0.45, 0.74, bank.marble, 1.06, 1.7 + lvl * 0.2, -0.85, true, true, bank);
      addBox(g, 0.82, 0.16, 0.82, bank.accentRed, 1.06, 3.35 + lvl * 0.45, -0.85, true, true, bank);
      break;
    }

    case 'rail_station': {
      addBox(g, s, 0.16, 0.92, bank.darkConcrete, 0, 0.14, -1.16, false, true, bank);
      addBox(g, s, 0.07, 0.07, bank.darkSteel, 0, 0.24, -1.36, false, false);
      addBox(g, s, 0.07, 0.07, bank.darkSteel, 0, 0.24, -0.96, false, false);
      const roof = new THREE.Mesh(
        new THREE.CylinderGeometry(1.18, 1.18, 3.3, 16, 1, false, 0, Math.PI),
        bank.glassDome,
      );
      roof.rotation.z = Math.PI / 2;
      roof.position.set(0, 0.86, 0.3);
      addInk(roof, bank, 26);
      g.add(roof);
      addBox(g, 3.46, 0.8, 2.38, bank.limestone, 0, 0.5, 0.3, true, true, bank);
      [-1.18, 0, 1.18].forEach((rx) => {
        addBox(g, 0.14, 1.35, 2.46, bank.darkSteel, rx, 1.24, 0.3, true, true, bank);
      });
      addBox(g, 2.6, 0.54, 0.48, bank.marble, 0, 0.48, -1.16, true, true, bank);
      addBox(g, 2.62, 0.14, 0.5, bank.accentRed, 0, 0.56, -1.16, false, true, bank);
      break;
    }

    case 'airport': {
      addBox(g, s - 0.06, 0.14, s - 0.06, bank.asphalt, 0, 0.12, 0, false, true, bank);
      for (let i = -1; i <= 1; i++) {
        addBox(g, 0.72, 0.02, 0.12, bank.marble, i * 1.25, 0.2, -1.12, false, false);
      }
      addBox(g, 2.86, 1.1, 1.18, bank.glassDome, -0.32, 0.7, 0.9, true, true, bank);
      addBox(g, 3.12, 0.16, 1.5, bank.marble, -0.32, 1.32, 0.9, true, true, bank);
      addBox(g, 0.18, 0.24, 0.95, bank.steel, -0.35, 0.64, -0.02, false, true, bank);
      addCyl(g, 0.2, 0.3, 3.5 + lvl * 0.5, 10, bank.marble, 1.28, 1.85 + lvl * 0.25, 0.85, true, bank);
      addCyl(g, 0.56, 0.34, 0.62, 10, bank.glassDome, 1.28, 3.7 + lvl * 0.5, 0.85, true, bank);
      addCyl(g, 0.6, 0.6, 0.12, 10, bank.darkSteel, 1.28, 4.05 + lvl * 0.5, 0.85, true, bank);
      const jet = new THREE.Group();
      jet.position.set(-0.35, 0.38, -0.62);
      addCyl(jet, 0.14, 0.14, 1.72, 10, bank.marble, 0, 0.12, 0, true, bank).rotation.z = Math.PI / 2;
      addBox(jet, 0.42, 0.05, 1.65, bank.marble, 0.04, 0.08, 0, true, true, bank);
      addBox(jet, 0.28, 0.46, 0.06, bank.accentRed, -0.7, 0.32, 0, true, true, bank);
      g.add(jet);
      break;
    }

    case 'park': {
      addBox(g, s - 0.12, 0.08, s - 0.12, bank.accentGreen, 0, 0.1, 0, false, true, bank);
      addBox(g, s - 0.12, 0.03, 0.6, bank.concrete, 0, 0.14, 0, false, true);
      addBox(g, 0.6, 0.03, s - 0.12, bank.concrete, 0, 0.14, 0, false, true);
      addCyl(g, 0.84, 0.9, 0.28, 16, bank.marble, 0, 0.24, 0, true, bank);
      addCyl(g, 0.68, 0.68, 0.16, 16, bank.water, 0, 0.32, 0, false);
      addCyl(g, 0.16, 0.26, 0.58, 10, bank.marble, 0, 0.58, 0, true, bank);
      const spray = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 8, 16), bank.glassDome);
      spray.rotation.x = Math.PI / 2;
      spray.position.y = 0.78;
      g.add(spray);
      addBox(g, 0.44, 0.1, 0.12, bank.wood, -0.95, 0.22, 0.52, false, true, bank);
      addBox(g, 0.44, 0.1, 0.12, bank.wood, 0.95, 0.22, -0.52, false, true, bank);
      addDetailedTree(g, bank, -1.25, -1.22, 1.05, false, false);
      addDetailedTree(g, bank, 1.25, -1.22, 0.95, false, true);
      addDetailedTree(g, bank, -1.25, 1.22, 0.88, true, false);
      addDetailedTree(g, bank, 1.25, 1.22, 1.08, false, false);
      break;
    }

    case 'stadium': {
      addContactAO(g, bank, 3.8, 3.4);
      const pitch = addCyl(g, 1.28, 1.28, 0.1, 20, bank.accentGreen, 0, 0.18, 0, false);
      pitch.scale.set(1.18, 1, 0.9);
      const outer = new THREE.Mesh(
        new THREE.CylinderGeometry(1.82, 1.58, 1.32 + lvl * 0.22, 22, 1, true),
        bank.marble.clone(),
      );
      (outer.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      outer.position.y = 0.76 + lvl * 0.11;
      outer.scale.set(1.06, 1, 0.92);
      outer.castShadow = true;
      addInk(outer, bank, 26);
      g.add(outer);
      const roofRing = new THREE.Mesh(new THREE.TorusGeometry(1.54, 0.25, 10, 24), bank.verdigris);
      roofRing.rotation.x = Math.PI / 2;
      roofRing.position.y = 1.44 + lvl * 0.22;
      roofRing.scale.set(1.06, 0.92, 0.38);
      roofRing.castShadow = true;
      addInk(roofRing, bank, 28);
      g.add(roofRing);
      [[-1.56, -1.36], [1.56, -1.36], [-1.56, 1.36], [1.56, 1.36]].forEach(([cx, cz]) => {
        addCyl(g, 0.055, 0.085, 2.9, 6, bank.darkSteel, cx, 1.48, cz);
        addBox(g, 0.48, 0.26, 0.14, bank.lampGlow, cx, 2.94, cz, false, true, bank);
      });
      break;
    }

    case 'capitol': {
      // Iconic European Grand Civic Palace with weathered Verdigris Copper Dome (Screenshots 2, 3 & 4!)
      addContactAO(g, bank, 3.85, 3.7);
      addBox(g, 3.68, 0.26, 3.48, bank.marble, 0, 0.23, 0, true, true, bank);
      addBox(g, 3.28, 0.24, 2.98, bank.marble, 0, 0.48, 0, true, true, bank);
      const fMat = bank.getFacadeMat(tex.facades.civic, 0.04);
      addBox(g, 3.0, 1.44, 1.88, fMat, 0, 1.31, -0.16, true, true, bank);
      // Slate roof wings
      addBox(g, 3.12, 0.18, 2.0, bank.roofSlate, 0, 2.1, -0.16, true, true, bank);
      for (let i = -2; i <= 2; i++) {
        addCyl(g, 0.095, 0.12, 1.36, 8, bank.marble, i * 0.52, 1.28, 0.94, true, bank);
      }
      const ped = new THREE.Mesh(new THREE.ConeGeometry(1.18, 0.56, 4), bank.marble);
      ped.rotation.y = Math.PI / 4;
      ped.scale.set(1.68, 1, 0.85);
      ped.position.set(0, 2.26, 0.48);
      addInk(ped, bank, 22);
      g.add(ped);
      addCyl(g, 0.94, 1.0, 1.08, 18, bank.limestone, 0, 2.52, -0.16, true, bank);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.94, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        bank.verdigris,
      );
      dome.position.set(0, 3.04, -0.16);
      dome.castShadow = true;
      addInk(dome, bank, 28);
      g.add(dome);
      addCyl(g, 0.18, 0.22, 0.34, 8, bank.marble, 0, 4.02, -0.16, true, bank);
      addCyl(g, 0.04, 0.14, 0.78, 6, bank.gold, 0, 4.46, -0.16, true, bank);
      break;
    }

    case 'monument': {
      addBox(g, s - 0.12, 0.16, s - 0.12, bank.marble, 0, 0.14, 0, true, true, bank);
      addBox(g, 3.16, 0.08, 3.16, bank.water, 0, 0.24, 0, false, true);
      addBox(g, 1.9, 0.68, 1.9, bank.marble, 0, 0.56, 0, true, true, bank);
      addBox(g, 1.38, 0.78, 1.38, bank.limestone, 0, 1.24, 0, true, true, bank);
      const obH = 8.4 + lvl * 1.9;
      const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.64, obH, 4), bank.marble);
      obelisk.rotation.y = Math.PI / 4;
      obelisk.position.y = 1.62 + obH / 2;
      obelisk.castShadow = true;
      addInk(obelisk, bank, 20);
      g.add(obelisk);
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.09, 10, 18), bank.gold);
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 1.62 + obH - 0.85;
      addInk(crown, bank, 28);
      g.add(crown);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.39, 1.2, 4), bank.verdigris);
      cap.rotation.y = Math.PI / 4;
      cap.position.y = 1.62 + obH + 0.55;
      addInk(cap, bank, 22);
      g.add(cap);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), bank.lampGlow);
      beacon.position.set(0, 1.62 + obH + 1.2, 0);
      g.add(beacon);
      break;
    }

    default:
      break;
  }

  g.rotation.y = (b.rot % 4) * (Math.PI / 2);
  return g;
}

export function buildScaffoldGroup(bank: BuildingMaterialBank, targetHeight: number): THREE.Group {
  const g = new THREE.Group();
  const h = Math.max(1.9, targetHeight * 0.92);
  const half = 1.48;

  addBox(g, half * 2.1, 0.22, 0.06, bank.craneYellow, 0, 0.22, half + 0.08, false, true, bank);
  addBox(g, half * 2.1, 0.22, 0.06, bank.craneYellow, 0, 0.22, -half - 0.08, false, true, bank);
  addBox(g, 0.06, 0.22, half * 2.1, bank.craneYellow, half + 0.08, 0.22, 0, false, true, bank);
  addBox(g, 0.06, 0.22, half * 2.1, bank.craneYellow, -half - 0.08, 0.22, 0, false, true, bank);

  addBox(g, 0.65, 0.22, 0.42, bank.wood, -1.0, 0.22, 1.62, false, true, bank);
  addBox(g, 0.58, 0.16, 0.36, bank.steel, 0.9, 0.19, 1.62, false, true, bank);

  const corners = [[-half, -half], [half, -half], [-half, half], [half, half]];
  corners.forEach(([x, z]) => {
    addBox(g, 0.14, h, 0.14, bank.steel, x, h / 2, z, true, false, bank);
  });

  const decks = Math.max(1, Math.floor(h / 1.45));
  for (let i = 1; i <= decks; i++) {
    const dy = (i / (decks + 0.3)) * h;
    addBox(g, half * 2, 0.08, 0.08, bank.craneYellow, 0, dy, half, false, false);
    addBox(g, half * 2, 0.08, 0.08, bank.craneYellow, 0, dy, -half, false, false);
    addBox(g, 0.08, 0.08, half * 2, bank.craneYellow, half, dy, 0, false, false);
    addBox(g, 0.08, 0.08, half * 2, bank.craneYellow, -half, dy, 0, false, false);
  }

  addBox(g, 0.24, h + 1.15, 0.24, bank.craneYellow, half + 0.12, (h + 1.15) / 2, -half - 0.12, true, false, bank);
  const cranePivot = new THREE.Group();
  cranePivot.name = 'craneArm';
  cranePivot.position.set(half + 0.12, h + 0.95, -half - 0.12);
  addBox(cranePivot, 0.36, 0.34, 0.36, bank.craneYellow, 0, 0.18, 0, false, true, bank);
  addBox(cranePivot, 3.8, 0.18, 0.22, bank.craneYellow, -0.95, 0.12, 0, true, false, bank);
  addBox(cranePivot, 0.52, 0.38, 0.36, bank.darkConcrete, 0.82, 0.12, 0, false, false, bank);
  addCyl(cranePivot, 0.015, 0.015, 1.35, 4, bank.darkSteel, -2.35, -0.62, 0, false);
  g.add(cranePivot);
  return g;
}
