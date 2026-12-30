import * as THREE from 'three';

export type VehicleKind =
  | 'sedan'
  | 'suv'
  | 'matatu'
  | 'bus'
  | 'van'
  | 'truck'
  | 'motorcycle'
  | 'emergency';

export interface VehicleRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  kind: VehicleKind;
  allWheels: THREE.Object3D[];
  frontSteerPivots: THREE.Object3D[];
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  emergencyRedMat?: THREE.MeshStandardMaterial;
  emergencyBlueMat?: THREE.MeshStandardMaterial;
  detailNodes: THREE.Object3D[];
  shadowMesh: THREE.Mesh;
  wheelRadius: number;
  halfLength: number;
  halfWidth: number;
  baseSpeed: number;
  isEmergency: boolean;
  flashOffset: number;
}

export interface VehicleLibrary {
  build: (kind: VehicleKind, variantIndex: number, castShadow: boolean) => VehicleRig;
  shadowTexture: THREE.CanvasTexture;
  dispose: () => void;
}

// ---------------------------------------------------------------------------
// Parametric Sculpted Automotive Loft Geometry (curved tumblehome & crowns)
// Every cross-section sits at forward coordinate z (+Z is front).
// ---------------------------------------------------------------------------

interface LoftSection {
  z: number;
  yBot: number;
  yMid: number;
  yBelt: number;
  yTop: number;
  wBot: number;   // half-width at sill/bumper bottom
  wMid: number;   // half-width at widest door/fender bulge
  wBelt: number;  // half-width at window beltline
  wTop: number;   // half-width at roof edge / hood edge (tumblehome!)
  crown?: number; // subtle dome camber added to top center
  botLift?: number;
}

function createLoftedBody(sections: LoftSection[]): THREE.BufferGeometry {
  // Ring order (CCW looking from +Z toward -Z):
  // 0: bottom-center, 1: bot-R, 2: mid-R, 3: belt-R, 4: top-R,
  // 5: top-center (crowned), 6: top-L, 7: belt-L, 8: mid-L, 9: bot-L
  const ringLen = 10;
  const n = sections.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const zMin = sections[0].z;
  const zSpan = Math.max(0.01, sections[n - 1].z - zMin);
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const s of sections) {
    yMin = Math.min(yMin, s.yBot);
    yMax = Math.max(yMax, s.yTop + (s.crown ?? 0.018));
  }
  const ySpan = Math.max(0.01, yMax - yMin);

  for (let i = 0; i < n; i++) {
    const s = sections[i];
    const crown = s.crown ?? 0.018;
    const lift = s.botLift ?? 0;

    const ring: [number, number, number][] = [
      [0, s.yBot + lift, s.z],
      [s.wBot, s.yBot + lift * 0.6, s.z],
      [s.wMid, s.yMid, s.z],
      [s.wBelt, s.yBelt, s.z],
      [s.wTop, s.yTop, s.z],
      [0, s.yTop + crown, s.z],
      [-s.wTop, s.yTop, s.z],
      [-s.wBelt, s.yBelt, s.z],
      [-s.wMid, s.yMid, s.z],
      [-s.wBot, s.yBot + lift * 0.6, s.z],
    ];

    for (let j = 0; j < ringLen; j++) {
      const [rx, ry, rz] = ring[j];
      positions.push(rx, ry, rz);
      // Planar side-view UVs so Matatu, Bus, Ambulance & Police liveries read upright on both flanks!
      uvs.push((rz - zMin) / zSpan, (ry - yMin) / ySpan);
    }
  }

  // Outward CCW winding order: (b-a) x (c-a) points OUTWARD (+X on right side, -X on left side, +Y on roof)
  for (let i = 0; i < n - 1; i++) {
    const r0 = i * ringLen;
    const r1 = (i + 1) * ringLen;
    for (let j = 0; j < ringLen; j++) {
      const jn = (j + 1) % ringLen;
      const a = r0 + j;
      const b = r0 + jn;
      const c = r1 + jn;
      const d = r1 + j;
      indices.push(a, b, c);
      indices.push(a, c, d);
    }
  }

  // Cap rear (i = 0, outward normal -Z)
  const rearCenterIdx = positions.length / 3;
  const rs = sections[0];
  positions.push(0, (rs.yBot + rs.yTop) * 0.5, rs.z);
  uvs.push(0.02, 0.5);
  for (let j = 0; j < ringLen; j++) {
    const jn = (j + 1) % ringLen;
    indices.push(rearCenterIdx, jn, j);
  }

  // Cap front (i = n - 1, outward normal +Z)
  const frontCenterIdx = positions.length / 3;
  const fs = sections[n - 1];
  const fBase = (n - 1) * ringLen;
  positions.push(0, (fs.yBot + fs.yTop) * 0.5, fs.z);
  uvs.push(0.98, 0.5);
  for (let j = 0; j < ringLen; j++) {
    const jn = (j + 1) % ringLen;
    indices.push(frontCenterIdx, fBase + j, fBase + jn);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Smooth tire with rounded sidewalls + subtle tread shoulder
function createRoundedTireGeometry(radius: number, width: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const inner = radius * 0.60;
  const sidewall = radius * 0.90;
  const tread = radius * 0.985;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(inner, -hw * 0.90),
    new THREE.Vector2(sidewall, -hw),
    new THREE.Vector2(tread, -hw * 0.84),
    new THREE.Vector2(radius, -hw * 0.58),
    new THREE.Vector2(radius, hw * 0.58),
    new THREE.Vector2(tread, hw * 0.84),
    new THREE.Vector2(sidewall, hw),
    new THREE.Vector2(inner, hw * 0.90),
    new THREE.Vector2(inner, -hw * 0.90),
  ];
  const geo = new THREE.LatheGeometry(pts, 22);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// Procedural Canvas Textures (zero external dependencies)
// ---------------------------------------------------------------------------

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.49);
  grad.addColorStop(0, 'rgba(12, 12, 14, 0.62)');
  grad.addColorStop(0.50, 'rgba(12, 12, 14, 0.34)');
  grad.addColorStop(0.82, 'rgba(12, 12, 14, 0.10)');
  grad.addColorStop(1, 'rgba(12, 12, 14, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createLicensePlateTexture(text: string, yellow: boolean): THREE.CanvasTexture {
  const w = 128;
  const h = 36;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = yellow ? '#f2b718' : '#f4f3ef';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#1f2326';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, w - 4, h - 4);
  ctx.fillStyle = '#181a1d';
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 1);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createMatatuSideTexture(variant: number): THREE.CanvasTexture {
  const w = 512;
  const h = 192;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const schemes = [
    // Iconic blue & yellow Nairobi matatu matching the reference image!
    { upper: '#1c78c0', lower: '#f0b91c', stripe1: '#ffffff', stripe2: '#0f4c81', label: 'CITY SHUTTLE 111' },
    // Classic white/yellow/teal SACCO matatu
    { upper: '#f2f0ea', lower: '#176e6c', stripe1: '#f0b41c', stripe2: '#c83424', label: 'EXPRESS 23' },
    // Deep green & gold Nganya commuter
    { upper: '#f1eee7', lower: '#1e6b3e', stripe1: '#f0b41c', stripe2: '#142e1e', label: 'CBD ROUTE 44' },
  ];
  const s = schemes[variant % schemes.length];

  ctx.fillStyle = s.upper;
  ctx.fillRect(0, 0, w, h);

  // Lower band
  ctx.fillStyle = s.lower;
  ctx.fillRect(0, h * 0.48, w, h * 0.52);

  // Crisp angled accent stripes
  ctx.fillStyle = s.stripe1;
  ctx.fillRect(0, h * 0.43, w, h * 0.06);
  ctx.fillStyle = s.stripe2;
  ctx.beginPath();
  ctx.moveTo(w * 0.08, h * 0.48);
  ctx.lineTo(w * 0.28, h * 0.48);
  ctx.lineTo(w * 0.16, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = s.stripe1;
  ctx.beginPath();
  ctx.moveTo(w * 0.72, h * 0.48);
  ctx.lineTo(w * 0.84, h * 0.48);
  ctx.lineTo(w * 0.74, h);
  ctx.lineTo(w * 0.62, h);
  ctx.closePath();
  ctx.fill();

  // Subtle sliding door seam & panel gaps
  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.64, h * 0.06);
  ctx.lineTo(w * 0.64, h * 0.96);
  ctx.moveTo(w * 0.34, h * 0.06);
  ctx.lineTo(w * 0.34, h * 0.96);
  ctx.stroke();

  // Bold SACCO lettering
  ctx.fillStyle = variant % 3 === 0 ? '#113a61' : '#fffdf5';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s.label, w * 0.5, h * 0.72);

  // Small door handle mark
  ctx.fillStyle = '#1b1d20';
  ctx.fillRect(w * 0.60, h * 0.48, 16, 6);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBusSideTexture(variant: number): THREE.CanvasTexture {
  const w = 512;
  const h = 192;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const schemes = [
    { top: '#f2f0ea', low: '#1b6344', stripe: '#efb21c', text: 'CITY HOPPA' },
    { top: '#f0f1f3', low: '#1d4c82', stripe: '#e05a28', text: 'METRO TRANS' },
    { top: '#f2ede2', low: '#a8362a', stripe: '#eab01e', text: 'KING EXPRESS' },
  ];
  const s = schemes[variant % schemes.length];
  ctx.fillStyle = s.top;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = s.low;
  ctx.fillRect(0, h * 0.50, w, h * 0.50);
  ctx.fillStyle = s.stripe;
  ctx.fillRect(0, h * 0.44, w, h * 0.08);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(s.text, w * 0.5, h * 0.77);

  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 2;
  for (let i = 1; i <= 4; i++) {
    const x = (w / 5) * i;
    ctx.beginPath();
    ctx.moveTo(x, h * 0.12);
    ctx.lineTo(x, h * 0.96);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createEmergencySideTexture(isAmbulance: boolean): THREE.CanvasTexture {
  const w = 512;
  const h = 192;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f5f4f0';
  ctx.fillRect(0, 0, w, h);
  if (isAmbulance) {
    ctx.fillStyle = '#cf2a24';
    ctx.fillRect(0, h * 0.62, w, h * 0.14);
    ctx.fillStyle = '#ebb61a';
    ctx.fillRect(0, h * 0.76, w, h * 0.06);
    // Red cross
    ctx.fillStyle = '#cf2a24';
    ctx.fillRect(w * 0.455, h * 0.16, w * 0.055, h * 0.36);
    ctx.fillRect(w * 0.39, h * 0.27, w * 0.185, h * 0.14);
    ctx.fillStyle = '#1b2c42';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('AMBULANCE', w * 0.5, h * 0.91);
  } else {
    ctx.fillStyle = '#1a3358';
    ctx.fillRect(0, h * 0.48, w, h * 0.26);
    ctx.fillStyle = '#eab31a';
    ctx.fillRect(0, h * 0.74, w, h * 0.08);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('POLICE', w * 0.5, h * 0.64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createTruckBoxTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#eceae4';
  ctx.fillRect(0, 0, w, h);
  // Subtle vertical corrugation ribs
  for (let x = 0; x < w; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.22)';
    ctx.fillRect(x, 0, 4, h);
  }
  // Reflective safety chevron stripe near bottom
  ctx.fillStyle = '#e5a41e';
  ctx.fillRect(0, h - 14, w, 6);
  ctx.strokeStyle = '#9ca1a6';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Main Vehicle Library Factory
// ---------------------------------------------------------------------------

export function createVehicleLibrary(maxAnisotropy: number): VehicleLibrary {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const shadowTexture = track(createContactShadowTexture());
  shadowTexture.anisotropy = maxAnisotropy;

  const shadowMatBase = track(
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  // Clean satin-matte automotive materials (zero glare/shine, solid opaque dark windows!)
  const tireMat = track(
    new THREE.MeshStandardMaterial({
      color: '#1b1d1f',
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.25,
    }),
  );
  const rimAlloyMat = track(
    new THREE.MeshStandardMaterial({
      color: '#c8cdd2',
      roughness: 0.44,
      metalness: 0.35,
      envMapIntensity: 0.4,
    }),
  );
  const rimDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: '#2c3035',
      roughness: 0.58,
      metalness: 0.25,
      envMapIntensity: 0.3,
    }),
  );
  const brakeDiscMat = track(
    new THREE.MeshStandardMaterial({
      color: '#5a5f64',
      roughness: 0.55,
      metalness: 0.35,
      envMapIntensity: 0.3,
    }),
  );
  const wheelWellMat = track(
    new THREE.MeshStandardMaterial({
      color: '#141517',
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.1,
    }),
  );
  const trimBlackMat = track(
    new THREE.MeshStandardMaterial({
      color: '#1f2226',
      roughness: 0.72,
      metalness: 0.06,
      envMapIntensity: 0.2,
    }),
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#d4d8dc',
      roughness: 0.36,
      metalness: 0.45,
      envMapIntensity: 0.45,
    }),
  );
  const grilleMat = track(
    new THREE.MeshStandardMaterial({
      color: '#191b1f',
      roughness: 0.78,
      metalness: 0.08,
      envMapIntensity: 0.18,
    }),
  );
  // Solid opaque matte-satin charcoal glass (NO interior visibility, NO shiny mirror glare!)
  const glassMat = track(
    new THREE.MeshStandardMaterial({
      color: '#262d36',
      roughness: 0.68,
      metalness: 0.05,
      envMapIntensity: 0.2,
    }),
  );
  const glassRearMat = track(
    new THREE.MeshStandardMaterial({
      color: '#1e242c',
      roughness: 0.72,
      metalness: 0.05,
      envMapIntensity: 0.18,
    }),
  );
  const headlightHousingMat = track(
    new THREE.MeshStandardMaterial({
      color: '#bfc5cb',
      roughness: 0.45,
      metalness: 0.32,
      envMapIntensity: 0.35,
    }),
  );
  const reverseLightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#eceef0',
      emissive: '#ffffff',
      emissiveIntensity: 0.14,
      roughness: 0.48,
      metalness: 0.05,
    }),
  );
  const amberLightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#df8c16',
      emissive: '#f59e0b',
      emissiveIntensity: 0.18,
      roughness: 0.48,
      metalness: 0.05,
    }),
  );
  const plateWhiteTex = [
    createLicensePlateTexture('KDA 482B', false),
    createLicensePlateTexture('KDC 915J', false),
    createLicensePlateTexture('KDE 204K', false),
  ];
  plateWhiteTex.forEach((t) => {
    t.anisotropy = maxAnisotropy;
    track(t);
  });
  const plateWhiteMats = plateWhiteTex.map((t) =>
    track(new THREE.MeshStandardMaterial({ map: t, roughness: 0.42, metalness: 0.12 })),
  );
  const plateYellowTex = [
    createLicensePlateTexture('KDB 219M', true),
    createLicensePlateTexture('KCG 641P', true),
  ];
  plateYellowTex.forEach((t) => {
    t.anisotropy = maxAnisotropy;
    track(t);
  });
  const plateYellowMats = plateYellowTex.map((t) =>
    track(new THREE.MeshStandardMaterial({ map: t, roughness: 0.42, metalness: 0.12 })),
  );

  // Side livery textures (clean satin-matte finish, no plastic glare!)
  const matatuSideMats = [0, 1, 2].map((v) => {
    const tex = track(createMatatuSideTexture(v));
    tex.anisotropy = maxAnisotropy;
    return track(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.66,
        metalness: 0.05,
        envMapIntensity: 0.28,
      }),
    );
  });
  const busSideMats = [0, 1, 2].map((v) => {
    const tex = track(createBusSideTexture(v));
    tex.anisotropy = maxAnisotropy;
    return track(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.68,
        metalness: 0.05,
        envMapIntensity: 0.28,
      }),
    );
  });
  const ambTex = track(createEmergencySideTexture(true));
  ambTex.anisotropy = maxAnisotropy;
  const ambSideMat = track(
    new THREE.MeshStandardMaterial({
      map: ambTex,
      roughness: 0.62,
      metalness: 0.04,
      envMapIntensity: 0.28,
    }),
  );
  const polTex = track(createEmergencySideTexture(false));
  polTex.anisotropy = maxAnisotropy;
  const polSideMat = track(
    new THREE.MeshStandardMaterial({
      map: polTex,
      roughness: 0.62,
      metalness: 0.06,
      envMapIntensity: 0.28,
    }),
  );
  const truckBoxTex = track(createTruckBoxTexture());
  truckBoxTex.anisotropy = maxAnisotropy;
  const truckBoxMat = track(
    new THREE.MeshStandardMaterial({
      map: truckBoxTex,
      roughness: 0.68,
      metalness: 0.1,
      envMapIntensity: 0.28,
    }),
  );
  const tarpMat = track(
    new THREE.MeshStandardMaterial({
      color: '#3c5a49',
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.2,
    }),
  );
  const matatuRoofBlueMat = track(
    new THREE.MeshStandardMaterial({
      color: '#1b76bc',
      roughness: 0.66,
      metalness: 0.06,
      envMapIntensity: 0.28,
    }),
  );
  const matatuYellowMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ebb31a',
      roughness: 0.66,
      metalness: 0.05,
      envMapIntensity: 0.28,
    }),
  );

  // Clean satin-matte car paint palette (zero harsh specular glare!)
  const sedanColors = [
    '#e8e6e0', // Toyota pearl white
    '#a8b0b8', // Cool silver
    '#5e656c', // Graphite slate
    '#24384e', // Deep navy blue
    '#7c2428', // Burgundy wine
    '#b8a88d', // Champagne beige
    '#26292e', // Charcoal black
    '#345570', // Steel blue
  ];
  const suvColors = [
    '#22262c', // Charcoal black Prado
    '#eae8e3', // Pearl white Land Cruiser
    '#535a61', // Gunmetal grey
    '#294034', // Forest green
    '#6e252a', // Maroon
    '#92969a', // Silver
  ];
  const proboxColors = ['#e9e8e4', '#bfc3c6', '#d8d6cf'];
  const vanColors = ['#ecebe6', '#c5c9cc', '#2e4d6c', '#234a34'];
  const truckCabColors = ['#eeede9', '#1e4b7a', '#a82d24', '#c97e1c'];
  const bikeColors = ['#a82020', '#183f72', '#23262b', '#1d5d3d'];

  const paintCache = new Map<string, THREE.MeshStandardMaterial>();
  const getPaint = (hex: string, metal = 0.08): THREE.MeshStandardMaterial => {
    const key = `${hex}_${metal}`;
    let m = paintCache.get(key);
    if (!m) {
      m = track(
        new THREE.MeshStandardMaterial({
          color: hex,
          roughness: 0.64,
          metalness: Math.min(0.12, metal * 0.22),
          envMapIntensity: 0.30,
        }),
      );
      paintCache.set(key, m);
    }
    return m;
  };

  // Motorcycle rider materials
  const riderHelmetMat = track(
    new THREE.MeshStandardMaterial({
      color: '#22262c',
      roughness: 0.56,
      metalness: 0.08,
      envMapIntensity: 0.28,
    }),
  );
  const riderJacketMat = track(
    new THREE.MeshStandardMaterial({
      color: '#252b34',
      roughness: 0.84,
      metalness: 0.02,
      envMapIntensity: 0.18,
    }),
  );
  const riderVestMat = track(
    new THREE.MeshStandardMaterial({
      color: '#c9dc2d',
      roughness: 0.72,
      metalness: 0.02,
      envMapIntensity: 0.2,
    }),
  );
  const riderDenimMat = track(
    new THREE.MeshStandardMaterial({
      color: '#2b3a4f',
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.15,
    }),
  );
  const riderSkinMat = track(
    new THREE.MeshStandardMaterial({ color: '#6b442b', roughness: 0.62 }),
  );
  const riderBootMat = track(
    new THREE.MeshStandardMaterial({ color: '#1b1816', roughness: 0.52 }),
  );

  // Shared micro-geometries
  const unitBoxGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const unitCylGeo = track(new THREE.CylinderGeometry(1, 1, 1, 14));
  const unitCylXGeo = track(new THREE.CylinderGeometry(1, 1, 1, 18));
  unitCylXGeo.rotateZ(Math.PI / 2);
  const unitCylZGeo = track(new THREE.CylinderGeometry(1, 1, 1, 12));
  unitCylZGeo.rotateX(Math.PI / 2);
  const shadowPlaneGeo = track(new THREE.PlaneGeometry(1, 1));
  shadowPlaneGeo.rotateX(-Math.PI / 2);
  const tireGeoCache = new Map<string, THREE.BufferGeometry>();
  const getTireGeo = (r: number, w: number) => {
    const k = `${r.toFixed(3)}_${w.toFixed(3)}`;
    let g = tireGeoCache.get(k);
    if (!g) {
      g = track(createRoundedTireGeometry(r, w));
      tireGeoCache.set(k, g);
    }
    return g;
  };
  const rimRingGeoCache = new Map<string, THREE.BufferGeometry>();
  const getRimRingGeo = (r: number) => {
    const k = r.toFixed(3);
    let g = rimRingGeoCache.get(k);
    if (!g) {
      g = track(new THREE.TorusGeometry(r, r * 0.11, 8, 20));
      g.rotateY(Math.PI / 2);
      rimRingGeoCache.set(k, g);
    }
    return g;
  };

  // Helper: realistic circular wheel with rounded rubber tire, brake disc, machined 7-spoke alloy rim & center cap
  const buildWheel = (radius: number, width: number, isDouble = false, isSpokedBike = false): THREE.Group => {
    const wheel = new THREE.Group();
    const tireGeo = getTireGeo(radius, width);

    if (isDouble) {
      [-width * 0.56, width * 0.56].forEach((ox) => {
        const t = new THREE.Mesh(tireGeo, tireMat);
        t.position.x = ox;
        wheel.add(t);
      });
    } else {
      wheel.add(new THREE.Mesh(tireGeo, tireMat));
    }

    const rRim = radius * 0.62;
    // Inner dark barrel
    const barrel = new THREE.Mesh(unitCylXGeo, wheelWellMat);
    barrel.scale.set(width * (isDouble ? 1.56 : 0.78), rRim * 0.98, rRim * 0.98);
    wheel.add(barrel);

    // Metallic brake disc visible behind spokes
    if (!isDouble) {
      const disc = new THREE.Mesh(unitCylXGeo, brakeDiscMat);
      disc.scale.set(width * 0.34, rRim * 0.76, rRim * 0.76);
      wheel.add(disc);
    }

    const spokes = isSpokedBike ? 10 : 7;
    const spokeThick = isSpokedBike ? radius * 0.032 : radius * 0.11;
    const spokeMat = isSpokedBike ? chromeMat : rimAlloyMat;
    for (let s = 0; s < spokes; s++) {
      const a = (s / spokes) * Math.PI * 2;
      const spoke = new THREE.Mesh(unitBoxGeo, spokeMat);
      spoke.scale.set(width * (isDouble ? 1.66 : 0.88), spokeThick, rRim * 1.72);
      spoke.rotation.x = a;
      wheel.add(spoke);
    }

    if (!isSpokedBike) {
      const ringGeo = getRimRingGeo(rRim * 0.96);
      [-1, 1].forEach((side) => {
        const ring = new THREE.Mesh(ringGeo, rimAlloyMat);
        ring.position.x = side * width * (isDouble ? 0.80 : 0.44);
        wheel.add(ring);
      });
    }

    const hub = new THREE.Mesh(unitCylXGeo, rimDarkMat);
    hub.scale.set(width * (isDouble ? 1.74 : 0.98), radius * 0.20, radius * 0.20);
    wheel.add(hub);

    return wheel;
  };

  const addAxleWheel = (
    parent: THREE.Group,
    allWheels: THREE.Object3D[],
    frontSteerPivots: THREE.Object3D[],
    x: number,
    y: number,
    z: number,
    radius: number,
    width: number,
    steerable: boolean,
    isDouble = false,
    isSpokedBike = false,
  ) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const wheel = buildWheel(radius, width, isDouble, isSpokedBike);
    pivot.add(wheel);
    parent.add(pivot);
    allWheels.push(wheel);
    if (steerable) frontSteerPivots.push(pivot);
  };

  const addShadow = (parent: THREE.Group, w: number, l: number): THREE.Mesh => {
    const s = new THREE.Mesh(shadowPlaneGeo, shadowMatBase);
    s.scale.set(w, 1, l);
    s.position.y = 0.008;
    parent.add(s);
    return s;
  };

  const addPart = (
    parent: THREE.Group,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(unitBoxGeo, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  const addWheelWellRecess = (body: THREE.Group, x: number, y: number, z: number, r: number, depth = 0.08) => {
    const well = new THREE.Mesh(unitCylXGeo, wheelWellMat);
    well.scale.set(depth * 0.42, r * 0.86, r * 0.86);
    well.position.set(x * 0.88, y - r * 0.06, z);
    body.add(well);
  };

  // Multi-element realistic headlight & taillight cluster
  const addLightsAndPlates = (
    body: THREE.Group,
    xOff: number,
    yFront: number,
    yRear: number,
    zFront: number,
    zRear: number,
    w: number,
    h: number,
    hlMat: THREE.MeshStandardMaterial,
    tlMat: THREE.MeshStandardMaterial,
    plateMat: THREE.Material,
    plateYFront: number,
    plateYRear: number,
    fogLights = false,
  ) => {
    [-1, 1].forEach((side) => {
      // Front chrome reflector housing + glowing lens + DRL bar
      addPart(body, w * 1.04, h * 1.06, 0.022, headlightHousingMat, side * xOff, yFront, zFront - 0.006);
      const lens = addPart(body, w * 0.92, h * 0.78, 0.024, hlMat, side * xOff, yFront + 0.002, zFront);
      lens.rotation.y = side * -0.14;
      addPart(body, w * 0.85, h * 0.16, 0.026, reverseLightMat, side * xOff, yFront - h * 0.34, zFront + 0.002);

      if (fogLights) {
        const fog = new THREE.Mesh(unitCylZGeo, hlMat);
        fog.scale.set(0.022, 0.022, 0.022);
        fog.position.set(side * (xOff + 0.01), yFront - 0.09, zFront + 0.004);
        body.add(fog);
      }

      // Wrap-around rear taillight cluster: crimson brake + white reverse strip + amber corner
      const tl = addPart(body, w * 1.12, h * 0.95, 0.032, tlMat, side * xOff, yRear, zRear);
      tl.rotation.y = side * 0.12;
      addPart(body, w * 0.62, h * 0.24, 0.034, reverseLightMat, side * (xOff - 0.01), yRear - h * 0.2, zRear - 0.003);
      addPart(body, w * 0.22, h * 0.26, 0.035, amberLightMat, side * (xOff + w * 0.38), yRear + h * 0.05, zRear - 0.002);
    });

    // Kenyan license plates (front & rear)
    addPart(body, 0.145, 0.036, 0.014, plateMat, 0, plateYFront, zFront + 0.012);
    addPart(body, 0.145, 0.036, 0.014, plateMat, 0, plateYRear, zRear - 0.012);
  };

  const addMirrorsAndHandles = (
    body: THREE.Group,
    detailNodes: THREE.Object3D[],
    mx: number,
    my: number,
    mz: number,
    handleZ1: number,
    handleZ2: number | null,
    hy: number,
    hx: number,
    capMat: THREE.Material,
  ) => {
    [-1, 1].forEach((side) => {
      const stalk = addPart(body, 0.032, 0.014, 0.018, trimBlackMat, side * (mx - 0.02), my - 0.006, mz);
      const cap = addPart(body, 0.056, 0.036, 0.044, capMat, side * mx, my, mz - 0.008);
      const glass = addPart(body, 0.046, 0.026, 0.008, chromeMat, side * mx, my, mz - 0.03);
      detailNodes.push(stalk, cap, glass);

      const h1 = addPart(body, 0.016, 0.014, 0.058, capMat === trimBlackMat ? chromeMat : trimBlackMat, side * hx, hy, handleZ1);
      detailNodes.push(h1);
      if (handleZ2 !== null) {
        const h2 = addPart(body, 0.016, 0.014, 0.058, capMat === trimBlackMat ? chromeMat : trimBlackMat, side * hx, hy, handleZ2);
        detailNodes.push(h2);
      }
    });
  };

  const addExhaust = (body: THREE.Group, y: number, z: number, dual: boolean, spread = 0.13) => {
    const xs = dual ? [-spread, spread] : [spread];
    xs.forEach((ex) => {
      const pipe = new THREE.Mesh(unitCylZGeo, chromeMat);
      pipe.scale.set(0.018, 0.018, 0.065);
      pipe.position.set(ex, y, z);
      body.add(pipe);
    });
  };

  const addGrille = (body: THREE.Group, w: number, h: number, y: number, z: number, verticalSlats = 0, chromeBar = true) => {
    addPart(body, w, h, 0.024, grilleMat, 0, y, z);
    // Chrome surround frame top & bottom
    addPart(body, w + 0.016, 0.008, 0.027, chromeMat, 0, y + h * 0.48, z + 0.001);
    addPart(body, w + 0.016, 0.008, 0.027, chromeMat, 0, y - h * 0.48, z + 0.001);
    if (verticalSlats > 0) {
      for (let i = 0; i < verticalSlats; i++) {
        const sx = -w * 0.42 + (i / (verticalSlats - 1)) * w * 0.84;
        addPart(body, 0.01, h * 0.86, 0.028, chromeMat, sx, y, z + 0.002);
      }
    } else if (chromeBar) {
      addPart(body, w * 0.94, 0.011, 0.028, chromeMat, 0, y + h * 0.08, z + 0.002);
      // Center badge emblem
      const emblem = new THREE.Mesh(unitCylZGeo, chromeMat);
      emblem.scale.set(0.022, 0.016, 0.032);
      emblem.position.set(0, y + h * 0.08, z + 0.004);
      body.add(emblem);
    }
  };

  const build = (kind: VehicleKind, variantIndex: number, castShadow: boolean): VehicleRig => {
    const group = new THREE.Group();
    const bodyPivot = new THREE.Group();
    group.add(bodyPivot);

    const allWheels: THREE.Object3D[] = [];
    const frontSteerPivots: THREE.Object3D[] = [];
    const detailNodes: THREE.Object3D[] = [];

    const headlightMat = track(
      new THREE.MeshStandardMaterial({
        color: '#f7f4e8',
        emissive: '#ffe9b8',
        emissiveIntensity: 0.22,
        roughness: 0.46,
        metalness: 0.06,
      }),
    );
    const taillightMat = track(
      new THREE.MeshStandardMaterial({
        color: '#b82520',
        emissive: '#d62828',
        emissiveIntensity: 0.32,
        roughness: 0.48,
        metalness: 0.05,
      }),
    );

    const whitePlate = plateWhiteMats[variantIndex % plateWhiteMats.length];
    const yellowPlate = plateYellowMats[variantIndex % plateYellowMats.length];

    let emergencyRedMat: THREE.MeshStandardMaterial | undefined;
    let emergencyBlueMat: THREE.MeshStandardMaterial | undefined;
    let wheelRadius = 0.098;
    let halfLength = 0.64;
    let halfWidth = 0.285;
    let baseSpeed = 0.64;
    let isEmergency = false;
    let shadowMesh: THREE.Mesh;

    if (kind === 'sedan') {
      // 4 distinct Kenyan road models:
      // 0: Toyota Corolla/Premio saloon (pearl white/silver)
      // 1: Nissan Sylphy/Sunny sculpted fastback
      // 2: Toyota Probox/Succeed delivery estate
      // 3: Nissan Note/Tiida compact hatchback
      const subStyle = variantIndex % 4;

      if (subStyle === 0 || subStyle === 1) {
        // Sculpted modern saloon (Toyota Corolla/Premio or Nissan Sylphy)
        const paint = getPaint(sedanColors[(variantIndex * 3) % sedanColors.length], 0.45);
        const isNissan = subStyle === 1;
        wheelRadius = 0.095;
        halfLength = 0.64;
        halfWidth = 0.285;
        baseSpeed = 0.66;

        const bodySections: LoftSection[] = [
          { z: -0.64, yBot: 0.125, yMid: 0.20, yBelt: 0.26, yTop: 0.285, wBot: 0.22, wMid: 0.255, wBelt: 0.24, wTop: 0.21, crown: 0.01, botLift: 0.025 },
          { z: -0.58, yBot: 0.105, yMid: 0.19, yBelt: 0.285, yTop: 0.305, wBot: 0.255, wMid: 0.288, wBelt: 0.272, wTop: 0.245, crown: 0.015 },
          { z: -0.44, yBot: 0.10, yMid: 0.195, yBelt: 0.295, yTop: 0.312, wBot: 0.265, wMid: 0.295, wBelt: 0.278, wTop: 0.25, crown: 0.015 },
          { z: -0.26, yBot: 0.10, yMid: 0.195, yBelt: 0.295, yTop: 0.438, wBot: 0.265, wMid: 0.292, wBelt: 0.275, wTop: 0.222, crown: 0.024 },
          { z: 0.06,  yBot: 0.10, yMid: 0.195, yBelt: 0.288, yTop: isNissan ? 0.432 : 0.442, wBot: 0.265, wMid: 0.292, wBelt: 0.275, wTop: 0.220, crown: 0.024 },
          { z: 0.24,  yBot: 0.10, yMid: 0.195, yBelt: 0.278, yTop: 0.288, wBot: 0.265, wMid: 0.295, wBelt: 0.276, wTop: 0.255, crown: 0.020 },
          { z: 0.46,  yBot: 0.105, yMid: 0.185, yBelt: 0.255, yTop: 0.262, wBot: 0.258, wMid: 0.288, wBelt: 0.268, wTop: 0.238, crown: 0.016 },
          { z: 0.61,  yBot: 0.115, yMid: 0.175, yBelt: 0.225, yTop: 0.232, wBot: 0.235, wMid: 0.265, wBelt: 0.245, wTop: 0.215, crown: 0.012, botLift: 0.015 },
          { z: 0.65,  yBot: 0.13, yMid: 0.175, yBelt: 0.212, yTop: 0.218, wBot: 0.20, wMid: 0.228, wBelt: 0.21, wTop: 0.18, crown: 0.008, botLift: 0.025 },
        ];
        const bodyGeo = track(createLoftedBody(bodySections));
        const body = new THREE.Mesh(bodyGeo, paint);
        body.castShadow = castShadow;
        body.receiveShadow = true;
        bodyPivot.add(body);

        // Recessed tinted curved greenhouse glass slightly proud of sloped cabin sides
        const glassSections: LoftSection[] = [
          { z: -0.425, yBot: 0.298, yMid: 0.312, yBelt: 0.322, yTop: 0.328, wBot: 0.22, wMid: 0.23, wBelt: 0.22, wTop: 0.205, crown: 0.012 },
          { z: -0.25,  yBot: 0.298, yMid: 0.34,  yBelt: 0.39,  yTop: 0.426, wBot: 0.278, wMid: 0.262, wBelt: 0.244, wTop: 0.215, crown: 0.016 },
          { z: 0.055,  yBot: 0.292, yMid: 0.338, yBelt: 0.392, yTop: 0.424, wBot: 0.278, wMid: 0.262, wBelt: 0.244, wTop: 0.215, crown: 0.016 },
          { z: 0.225,  yBot: 0.285, yMid: 0.295, yBelt: 0.305, yTop: 0.312, wBot: 0.248, wMid: 0.246, wBelt: 0.235, wTop: 0.215, crown: 0.012 },
        ];
        const glass = new THREE.Mesh(track(createLoftedBody(glassSections)), glassMat);
        bodyPivot.add(glass);

        // Roof cap flush above glass so painted roof rails & crown read clearly
        addPart(bodyPivot, 0.435, 0.022, 0.33, paint, 0, 0.442, -0.095);
        // Black B-pillars + window lower chrome belt trim
        [-1, 1].forEach((side) => {
          const bp = addPart(bodyPivot, 0.016, 0.125, 0.032, trimBlackMat, side * 0.252, 0.356, -0.06);
          bp.rotation.z = side * 0.34;
          const trim = addPart(bodyPivot, 0.012, 0.01, 0.56, chromeMat, side * 0.278, 0.292, -0.09);
          detailNodes.push(trim);
          addWheelWellRecess(bodyPivot, side * 0.235, wheelRadius + 0.008, 0.38, wheelRadius);
          addWheelWellRecess(bodyPivot, side * 0.235, wheelRadius + 0.008, -0.38, wheelRadius);
        });
        // Lower diffuser & grille + fog lights
        addPart(bodyPivot, 0.44, 0.042, 0.03, trimBlackMat, 0, 0.125, -0.63);
        addPart(bodyPivot, 0.34, 0.036, 0.028, grilleMat, 0, 0.135, 0.636);
        addGrille(bodyPivot, isNissan ? 0.24 : 0.28, 0.052, 0.198, 0.635, 0, true);
        addExhaust(bodyPivot, 0.118, -0.652, false, 0.15);

        addLightsAndPlates(
          bodyPivot, 0.20, 0.205, 0.255, 0.638, -0.632,
          0.115, 0.042, headlightMat, taillightMat, whitePlate, 0.145, 0.215, true,
        );
        addMirrorsAndHandles(bodyPivot, detailNodes, 0.305, 0.305, 0.175, 0.02, -0.22, 0.255, 0.292, paint);

        addAxleWheel(group, allWheels, frontSteerPivots, -0.252, wheelRadius, 0.38, wheelRadius, 0.072, true);
        addAxleWheel(group, allWheels, frontSteerPivots, 0.252, wheelRadius, 0.38, wheelRadius, 0.072, true);
        addAxleWheel(group, allWheels, frontSteerPivots, -0.252, wheelRadius, -0.38, wheelRadius, 0.072, false);
        addAxleWheel(group, allWheels, frontSteerPivots, 0.252, wheelRadius, -0.38, wheelRadius, 0.072, false);
        shadowMesh = addShadow(group, 0.72, 1.44);
      } else if (subStyle === 2) {
        // Toyota Probox / Succeed iconic Kenyan utility wagon!
        const paint = getPaint(proboxColors[variantIndex % proboxColors.length], 0.3);
        wheelRadius = 0.092;
        halfLength = 0.62;
        halfWidth = 0.282;
        baseSpeed = 0.63;

        const bodySections: LoftSection[] = [
          { z: -0.62, yBot: 0.125, yMid: 0.22, yBelt: 0.31, yTop: 0.455, wBot: 0.245, wMid: 0.275, wBelt: 0.268, wTop: 0.232, crown: 0.015, botLift: 0.018 },
          { z: -0.52, yBot: 0.105, yMid: 0.21, yBelt: 0.315, yTop: 0.468, wBot: 0.262, wMid: 0.286, wBelt: 0.276, wTop: 0.242, crown: 0.020 },
          { z: 0.12,  yBot: 0.105, yMid: 0.21, yBelt: 0.305, yTop: 0.465, wBot: 0.262, wMid: 0.286, wBelt: 0.276, wTop: 0.242, crown: 0.020 },
          { z: 0.29,  yBot: 0.105, yMid: 0.20, yBelt: 0.288, yTop: 0.30, wBot: 0.262, wMid: 0.286, wBelt: 0.274, wTop: 0.255, crown: 0.018 },
          { z: 0.56,  yBot: 0.115, yMid: 0.19, yBelt: 0.262, yTop: 0.272, wBot: 0.252, wMid: 0.278, wBelt: 0.265, wTop: 0.242, crown: 0.014 },
          { z: 0.62,  yBot: 0.13, yMid: 0.185, yBelt: 0.235, yTop: 0.242, wBot: 0.228, wMid: 0.252, wBelt: 0.24, wTop: 0.215, crown: 0.01, botLift: 0.02 },
        ];
        const body = new THREE.Mesh(track(createLoftedBody(bodySections)), paint);
        body.castShadow = castShadow;
        body.receiveShadow = true;
        bodyPivot.add(body);

        const glassSections: LoftSection[] = [
          { z: -0.585, yBot: 0.322, yMid: 0.365, yBelt: 0.415, yTop: 0.448, wBot: 0.242, wMid: 0.245, wBelt: 0.238, wTop: 0.222, crown: 0.010 },
          { z: 0.115,  yBot: 0.312, yMid: 0.36,  yBelt: 0.412, yTop: 0.448, wBot: 0.276, wMid: 0.268, wBelt: 0.256, wTop: 0.235, crown: 0.014 },
          { z: 0.275,  yBot: 0.298, yMid: 0.308, yBelt: 0.318, yTop: 0.326, wBot: 0.248, wMid: 0.246, wBelt: 0.238, wTop: 0.222, crown: 0.010 },
        ];
        bodyPivot.add(new THREE.Mesh(track(createLoftedBody(glassSections)), glassRearMat));

        addPart(bodyPivot, 0.47, 0.024, 0.64, paint, 0, 0.474, -0.20);
        // Utility roof rack rails + yellow commercial stripe on alternating Probox cabs
        [-1, 1].forEach((side) => {
          const bp1 = addPart(bodyPivot, 0.016, 0.145, 0.032, trimBlackMat, side * 0.262, 0.382, -0.02);
          bp1.rotation.z = side * 0.18;
          const bp2 = addPart(bodyPivot, 0.016, 0.145, 0.032, trimBlackMat, side * 0.262, 0.382, -0.32);
          bp2.rotation.z = side * 0.18;
          const rail = addPart(bodyPivot, 0.018, 0.016, 0.56, trimBlackMat, side * 0.20, 0.494, -0.22);
          detailNodes.push(rail);
          addWheelWellRecess(bodyPivot, side * 0.232, wheelRadius + 0.008, 0.37, wheelRadius);
          addWheelWellRecess(bodyPivot, side * 0.232, wheelRadius + 0.008, -0.39, wheelRadius);
        });
        if (variantIndex % 2 === 0) {
          addPart(bodyPivot, 0.578, 0.028, 1.16, matatuYellowMat, 0, 0.228, -0.02);
        }
        addPart(bodyPivot, 0.54, 0.045, 0.035, trimBlackMat, 0, 0.132, 0.61);
        addPart(bodyPivot, 0.54, 0.045, 0.035, trimBlackMat, 0, 0.132, -0.615);
        addGrille(bodyPivot, 0.26, 0.052, 0.215, 0.615, 0, true);
        addExhaust(bodyPivot, 0.118, -0.635, false, 0.16);
        addLightsAndPlates(
          bodyPivot, 0.195, 0.225, 0.255, 0.612, -0.618,
          0.105, 0.052, headlightMat, taillightMat, variantIndex % 2 === 0 ? yellowPlate : whitePlate, 0.15, 0.21, false,
        );
        addMirrorsAndHandles(bodyPivot, detailNodes, 0.30, 0.32, 0.20, 0.06, -0.20, 0.268, 0.285, trimBlackMat);

        addAxleWheel(group, allWheels, frontSteerPivots, -0.246, wheelRadius, 0.37, wheelRadius, 0.072, true);
        addAxleWheel(group, allWheels, frontSteerPivots, 0.246, wheelRadius, 0.37, wheelRadius, 0.072, true);
        addAxleWheel(group, allWheels, frontSteerPivots, -0.246, wheelRadius, -0.39, wheelRadius, 0.072, false);
        addAxleWheel(group, allWheels, frontSteerPivots, 0.246, wheelRadius, -0.39, wheelRadius, 0.072, false);
        shadowMesh = addShadow(group, 0.72, 1.40);
      } else {
        // Nissan Note / Tiida compact rounded urban hatchback
        const paint = getPaint(sedanColors[(variantIndex + 2) % sedanColors.length], 0.42);
        wheelRadius = 0.092;
        halfLength = 0.56;
        halfWidth = 0.282;
        baseSpeed = 0.68;

        const bodySections: LoftSection[] = [
          { z: -0.56, yBot: 0.125, yMid: 0.21, yBelt: 0.30, yTop: 0.355, wBot: 0.22, wMid: 0.26, wBelt: 0.245, wTop: 0.212, crown: 0.015, botLift: 0.025 },
          { z: -0.44, yBot: 0.105, yMid: 0.205, yBelt: 0.305, yTop: 0.445, wBot: 0.258, wMid: 0.286, wBelt: 0.272, wTop: 0.228, crown: 0.024 },
          { z: 0.08,  yBot: 0.105, yMid: 0.20, yBelt: 0.292, yTop: 0.442, wBot: 0.258, wMid: 0.286, wBelt: 0.272, wTop: 0.226, crown: 0.024 },
          { z: 0.27,  yBot: 0.105, yMid: 0.19, yBelt: 0.278, yTop: 0.29, wBot: 0.256, wMid: 0.285, wBelt: 0.268, wTop: 0.248, crown: 0.018 },
          { z: 0.50,  yBot: 0.115, yMid: 0.18, yBelt: 0.245, yTop: 0.252, wBot: 0.242, wMid: 0.27, wBelt: 0.252, wTop: 0.228, crown: 0.014 },
          { z: 0.56,  yBot: 0.13, yMid: 0.175, yBelt: 0.218, yTop: 0.222, wBot: 0.205, wMid: 0.232, wBelt: 0.215, wTop: 0.19, crown: 0.01, botLift: 0.025 },
        ];
        const body = new THREE.Mesh(track(createLoftedBody(bodySections)), paint);
        body.castShadow = castShadow;
        body.receiveShadow = true;
        bodyPivot.add(body);

        const glassSections: LoftSection[] = [
          { z: -0.505, yBot: 0.312, yMid: 0.34, yBelt: 0.37, yTop: 0.40, wBot: 0.22, wMid: 0.225, wBelt: 0.215, wTop: 0.20, crown: 0.01 },
          { z: -0.40,  yBot: 0.305, yMid: 0.35, yBelt: 0.398, yTop: 0.432, wBot: 0.274, wMid: 0.26, wBelt: 0.244, wTop: 0.218, crown: 0.014 },
          { z: 0.075,  yBot: 0.295, yMid: 0.34, yBelt: 0.392, yTop: 0.428, wBot: 0.274, wMid: 0.26, wBelt: 0.244, wTop: 0.218, crown: 0.014 },
          { z: 0.255,  yBot: 0.285, yMid: 0.295, yBelt: 0.305, yTop: 0.312, wBot: 0.244, wMid: 0.24, wBelt: 0.23, wTop: 0.21, crown: 0.01 },
        ];
        bodyPivot.add(new THREE.Mesh(track(createLoftedBody(glassSections)), glassMat));
        addPart(bodyPivot, 0.435, 0.024, 0.48, paint, 0, 0.452, -0.17);
        [-1, 1].forEach((side) => {
          const bp = addPart(bodyPivot, 0.015, 0.125, 0.032, trimBlackMat, side * 0.252, 0.362, -0.09);
          bp.rotation.z = side * 0.32;
          addWheelWellRecess(bodyPivot, side * 0.232, wheelRadius + 0.008, 0.33, wheelRadius);
          addWheelWellRecess(bodyPivot, side * 0.232, wheelRadius + 0.008, -0.33, wheelRadius);
        });
        addPart(bodyPivot, 0.40, 0.038, 0.028, trimBlackMat, 0, 0.128, -0.555);
        addGrille(bodyPivot, 0.24, 0.048, 0.192, 0.552, 0, true);
        addExhaust(bodyPivot, 0.118, -0.57, false, 0.13);
        addLightsAndPlates(
          bodyPivot, 0.188, 0.205, 0.255, 0.552, -0.552,
          0.105, 0.042, headlightMat, taillightMat, whitePlate, 0.142, 0.215, true,
        );
        addMirrorsAndHandles(bodyPivot, detailNodes, 0.30, 0.312, 0.19, 0.03, -0.20, 0.255, 0.286, paint);

        addAxleWheel(group, allWheels, frontSteerPivots, -0.246, wheelRadius, 0.33, wheelRadius, 0.072, true);
        addAxleWheel(group, allWheels, frontSteerPivots, 0.246, wheelRadius, 0.33, wheelRadius, 0.072, true);
        addAxleWheel(group, allWheels, frontSteerPivots, -0.246, wheelRadius, -0.33, wheelRadius, 0.072, false);
        addAxleWheel(group, allWheels, frontSteerPivots, 0.246, wheelRadius, -0.33, wheelRadius, 0.072, false);
        shadowMesh = addShadow(group, 0.70, 1.28);
      }
    } else if (kind === 'suv') {
      // Sculpted Toyota Prado / Land Cruiser-style SUV (obsidian black hero in After image!)
      const paint = getPaint(suvColors[variantIndex % suvColors.length], 0.48);
      wheelRadius = 0.114;
      halfLength = 0.66;
      halfWidth = 0.315;
      baseSpeed = 0.62;

      const bodySections: LoftSection[] = [
        { z: -0.66, yBot: 0.155, yMid: 0.26, yBelt: 0.36, yTop: 0.525, wBot: 0.265, wMid: 0.305, wBelt: 0.292, wTop: 0.246, crown: 0.018, botLift: 0.025 },
        { z: -0.56, yBot: 0.135, yMid: 0.255, yBelt: 0.368, yTop: 0.545, wBot: 0.288, wMid: 0.322, wBelt: 0.306, wTop: 0.26, crown: 0.024 },
        { z: 0.12,  yBot: 0.135, yMid: 0.255, yBelt: 0.362, yTop: 0.542, wBot: 0.288, wMid: 0.322, wBelt: 0.306, wTop: 0.258, crown: 0.024 },
        { z: 0.32,  yBot: 0.135, yMid: 0.25, yBelt: 0.345, yTop: 0.362, wBot: 0.288, wMid: 0.322, wBelt: 0.305, wTop: 0.285, crown: 0.022 },
        { z: 0.58,  yBot: 0.145, yMid: 0.238, yBelt: 0.322, yTop: 0.335, wBot: 0.282, wMid: 0.312, wBelt: 0.296, wTop: 0.272, crown: 0.018 },
        { z: 0.66,  yBot: 0.16, yMid: 0.228, yBelt: 0.298, yTop: 0.305, wBot: 0.245, wMid: 0.275, wBelt: 0.26, wTop: 0.235, crown: 0.012, botLift: 0.022 },
      ];
      const body = new THREE.Mesh(track(createLoftedBody(bodySections)), paint);
      body.castShadow = castShadow;
      body.receiveShadow = true;
      bodyPivot.add(body);

      const glassSections: LoftSection[] = [
        { z: -0.625, yBot: 0.372, yMid: 0.42, yBelt: 0.475, yTop: 0.515, wBot: 0.262, wMid: 0.265, wBelt: 0.254, wTop: 0.236, crown: 0.012 },
        { z: 0.115,  yBot: 0.368, yMid: 0.42, yBelt: 0.478, yTop: 0.525, wBot: 0.306, wMid: 0.294, wBelt: 0.278, wTop: 0.252, crown: 0.015 },
        { z: 0.30,   yBot: 0.352, yMid: 0.365, yBelt: 0.378, yTop: 0.388, wBot: 0.278, wMid: 0.276, wBelt: 0.265, wTop: 0.245, crown: 0.01 },
      ];
      bodyPivot.add(new THREE.Mesh(track(createLoftedBody(glassSections)), glassRearMat));

      addPart(bodyPivot, 0.505, 0.028, 0.67, paint, 0, 0.552, -0.22);

      // Bold vertical-slat chrome Prado grille + front/rear silver skid plates
      addGrille(bodyPivot, 0.31, 0.088, 0.275, 0.652, 7, true);
      addPart(bodyPivot, 0.34, 0.038, 0.035, rimAlloyMat, 0, 0.155, 0.652);
      addPart(bodyPivot, 0.38, 0.038, 0.035, rimAlloyMat, 0, 0.155, -0.652);

      // Side running boards, black wheel-well flares, chrome roof rails, B/C pillars
      [-1, 1].forEach((side) => {
        addPart(bodyPivot, 0.042, 0.024, 0.54, trimBlackMat, side * 0.31, 0.145, 0);
        const rail = addPart(bodyPivot, 0.022, 0.02, 0.60, chromeMat, side * 0.215, 0.578, -0.22);
        detailNodes.push(rail);
        const bp = addPart(bodyPivot, 0.018, 0.158, 0.034, trimBlackMat, side * 0.285, 0.445, -0.02);
        bp.rotation.z = side * 0.22;
        const cp = addPart(bodyPivot, 0.018, 0.158, 0.034, trimBlackMat, side * 0.285, 0.445, -0.34);
        cp.rotation.z = side * 0.22;
        addWheelWellRecess(bodyPivot, side * 0.262, wheelRadius + 0.01, 0.40, wheelRadius, 0.09);
        addWheelWellRecess(bodyPivot, side * 0.262, wheelRadius + 0.01, -0.40, wheelRadius, 0.09);
      });

      addExhaust(bodyPivot, 0.14, -0.672, true, 0.16);
      addLightsAndPlates(
        bodyPivot, 0.222, 0.285, 0.335, 0.650, -0.655,
        0.118, 0.052, headlightMat, taillightMat, whitePlate, 0.195, 0.255, true,
      );
      addMirrorsAndHandles(bodyPivot, detailNodes, 0.342, 0.378, 0.22, 0.04, -0.26, 0.318, 0.322, paint);

      const wx = 0.278;
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, 0.40, wheelRadius, 0.092, true);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, 0.40, wheelRadius, 0.092, true);
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, -0.40, wheelRadius, 0.092, false);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, -0.40, wheelRadius, 0.092, false);
      shadowMesh = addShadow(group, 0.80, 1.52);
    } else if (kind === 'matatu') {
      // Iconic Kenyan Blue & Yellow Matatu / Minibus (matches After image!)
      const sideMat = matatuSideMats[variantIndex % matatuSideMats.length];
      const roofMat = variantIndex % 3 === 0 ? matatuRoofBlueMat : getPaint('#f0eee8', 0.2);
      const bumperMat = variantIndex % 3 === 0 ? matatuYellowMat : trimBlackMat;
      wheelRadius = 0.106;
      halfLength = 0.72;
      halfWidth = 0.30;
      baseSpeed = 0.65;

      const bodySections: LoftSection[] = [
        { z: -0.72, yBot: 0.135, yMid: 0.27, yBelt: 0.39, yTop: 0.605, wBot: 0.268, wMid: 0.295, wBelt: 0.288, wTop: 0.258, crown: 0.022, botLift: 0.02 },
        { z: -0.64, yBot: 0.12,  yMid: 0.27, yBelt: 0.395, yTop: 0.625, wBot: 0.282, wMid: 0.305, wBelt: 0.298, wTop: 0.266, crown: 0.028 },
        { z: 0.42,  yBot: 0.12,  yMid: 0.27, yBelt: 0.392, yTop: 0.622, wBot: 0.282, wMid: 0.305, wBelt: 0.298, wTop: 0.266, crown: 0.028 },
        { z: 0.56,  yBot: 0.125, yMid: 0.265, yBelt: 0.378, yTop: 0.57, wBot: 0.276, wMid: 0.30, wBelt: 0.292, wTop: 0.255, crown: 0.022 },
        { z: 0.69,  yBot: 0.13,  yMid: 0.245, yBelt: 0.335, yTop: 0.355, wBot: 0.262, wMid: 0.288, wBelt: 0.278, wTop: 0.255, crown: 0.016 },
        { z: 0.72,  yBot: 0.145, yMid: 0.23, yBelt: 0.295, yTop: 0.312, wBot: 0.24, wMid: 0.265, wBelt: 0.255, wTop: 0.235, crown: 0.01, botLift: 0.02 },
      ];
      const body = new THREE.Mesh(track(createLoftedBody(bodySections)), sideMat);
      body.castShadow = castShadow;
      body.receiveShadow = true;
      bodyPivot.add(body);

      // Wrap-around passenger glazing + sloped front windshield
      const glassSections: LoftSection[] = [
        { z: -0.685, yBot: 0.405, yMid: 0.465, yBelt: 0.535, yTop: 0.585, wBot: 0.272, wMid: 0.276, wBelt: 0.268, wTop: 0.252, crown: 0.012 },
        { z: 0.415,  yBot: 0.40,  yMid: 0.465, yBelt: 0.535, yTop: 0.592, wBot: 0.301, wMid: 0.296, wBelt: 0.286, wTop: 0.265, crown: 0.015 },
        { z: 0.555,  yBot: 0.388, yMid: 0.44,  yBelt: 0.50,  yTop: 0.552, wBot: 0.285, wMid: 0.282, wBelt: 0.272, wTop: 0.252, crown: 0.014 },
        { z: 0.655,  yBot: 0.365, yMid: 0.375, yBelt: 0.385, yTop: 0.395, wBot: 0.258, wMid: 0.256, wBelt: 0.248, wTop: 0.235, crown: 0.01 },
      ];
      bodyPivot.add(new THREE.Mesh(track(createLoftedBody(glassSections)), glassRearMat));

      // Painted roof crown + AC/vent pod + illuminated destination header
      addPart(bodyPivot, 0.525, 0.032, 1.06, roofMat, 0, 0.635, -0.10);
      addPart(bodyPivot, 0.32, 0.038, 0.22, getPaint('#eceae4', 0.2), 0, 0.66, -0.15);
      const destBoard = addPart(bodyPivot, 0.40, 0.056, 0.025, matatuYellowMat, 0, 0.59, 0.535);
      destBoard.rotation.x = -0.35;
      // Front/rear bumpers & grille
      addPart(bodyPivot, 0.585, 0.068, 0.048, bumperMat, 0, 0.16, 0.708);
      addPart(bodyPivot, 0.585, 0.068, 0.048, bumperMat, 0, 0.16, -0.71);
      addGrille(bodyPivot, 0.30, 0.062, 0.255, 0.712, 0, true);

      // Clean vertical window pillars along sides
      [-0.36, -0.02, 0.30].forEach((pz) => {
        [-1, 1].forEach((side) => {
          addPart(bodyPivot, 0.018, 0.195, 0.034, trimBlackMat, side * 0.294, 0.495, pz);
        });
      });
      [-1, 1].forEach((side) => {
        addWheelWellRecess(bodyPivot, side * 0.252, wheelRadius + 0.01, 0.46, wheelRadius, 0.085);
        addWheelWellRecess(bodyPivot, side * 0.252, wheelRadius + 0.01, -0.44, wheelRadius, 0.085);
      });

      addExhaust(bodyPivot, 0.13, -0.73, false, 0.17);
      addLightsAndPlates(
        bodyPivot, 0.215, 0.255, 0.295, 0.715, -0.716,
        0.115, 0.056, headlightMat, taillightMat, yellowPlate, 0.16, 0.23, true,
      );
      addMirrorsAndHandles(bodyPivot, detailNodes, 0.33, 0.435, 0.50, 0.32, -0.08, 0.34, 0.308, trimBlackMat);

      const wx = 0.268;
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, 0.46, wheelRadius, 0.082, true);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, 0.46, wheelRadius, 0.082, true);
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, -0.44, wheelRadius, 0.082, false);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, -0.44, wheelRadius, 0.082, false);
      shadowMesh = addShadow(group, 0.80, 1.62);
    } else if (kind === 'bus') {
      const sideMat = busSideMats[variantIndex % busSideMats.length];
      wheelRadius = 0.124;
      halfLength = 1.04;
      halfWidth = 0.34;
      baseSpeed = 0.46;

      const bodySections: LoftSection[] = [
        { z: -1.04, yBot: 0.16, yMid: 0.35, yBelt: 0.48, yTop: 0.775, wBot: 0.315, wMid: 0.342, wBelt: 0.336, wTop: 0.315, crown: 0.028, botLift: 0.02 },
        { z: -0.94, yBot: 0.145, yMid: 0.35, yBelt: 0.48, yTop: 0.795, wBot: 0.325, wMid: 0.348, wBelt: 0.342, wTop: 0.32, crown: 0.032 },
        { z: 0.90,  yBot: 0.145, yMid: 0.35, yBelt: 0.48, yTop: 0.795, wBot: 0.325, wMid: 0.348, wBelt: 0.342, wTop: 0.32, crown: 0.032 },
        { z: 1.01,  yBot: 0.155, yMid: 0.34, yBelt: 0.47, yTop: 0.75, wBot: 0.312, wMid: 0.336, wBelt: 0.33, wTop: 0.305, crown: 0.022 },
        { z: 1.04,  yBot: 0.175, yMid: 0.32, yBelt: 0.44, yTop: 0.71, wBot: 0.285, wMid: 0.31, wBelt: 0.302, wTop: 0.28, crown: 0.015, botLift: 0.02 },
      ];
      const body = new THREE.Mesh(track(createLoftedBody(bodySections)), sideMat);
      body.castShadow = castShadow;
      body.receiveShadow = true;
      bodyPivot.add(body);

      const glassSections: LoftSection[] = [
        { z: -0.99, yBot: 0.44, yMid: 0.53, yBelt: 0.62, yTop: 0.70, wBot: 0.32, wMid: 0.325, wBelt: 0.318, wTop: 0.305, crown: 0.012 },
        { z: 0.92,  yBot: 0.44, yMid: 0.53, yBelt: 0.62, yTop: 0.70, wBot: 0.345, wMid: 0.342, wBelt: 0.335, wTop: 0.318, crown: 0.015 },
        { z: 1.01,  yBot: 0.43, yMid: 0.51, yBelt: 0.59, yTop: 0.67, wBot: 0.31, wMid: 0.312, wBelt: 0.305, wTop: 0.288, crown: 0.01 },
      ];
      bodyPivot.add(new THREE.Mesh(track(createLoftedBody(glassSections)), glassMat));

      addPart(bodyPivot, 0.62, 0.032, 1.88, getPaint('#eeeae2', 0.15), 0, 0.812, -0.02);
      [-0.55, -0.15, 0.25, 0.65].forEach((pz) => {
        [-1, 1].forEach((side) => {
          addPart(bodyPivot, 0.018, 0.275, 0.036, trimBlackMat, side * 0.342, 0.57, pz);
        });
      });
      [-0.36, 0.28].forEach((az) => {
        const ac = addPart(bodyPivot, 0.40, 0.072, 0.42, getPaint('#e6e4de', 0.15), 0, 0.855, az);
        detailNodes.push(ac);
      });
      addPart(bodyPivot, 0.48, 0.056, 0.025, matatuYellowMat, 0, 0.735, 1.018);
      addLightsAndPlates(
        bodyPivot, 0.25, 0.27, 0.28, 1.032, -1.035,
        0.125, 0.056, headlightMat, taillightMat, yellowPlate, 0.19, 0.21, true,
      );
      addMirrorsAndHandles(bodyPivot, detailNodes, 0.375, 0.58, 0.94, 0.78, null, 0.32, 0.35, trimBlackMat);

      const wx = 0.298;
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, 0.66, wheelRadius, 0.095, true);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, 0.66, wheelRadius, 0.095, true);
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, -0.58, wheelRadius, 0.084, false, true);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, -0.58, wheelRadius, 0.084, false, true);
      shadowMesh = addShadow(group, 0.88, 2.30);
    } else if (kind === 'van') {
      const paint = getPaint(vanColors[variantIndex % vanColors.length], 0.34);
      wheelRadius = 0.10;
      halfLength = 0.67;
      halfWidth = 0.29;
      baseSpeed = 0.57;

      const bodySections: LoftSection[] = [
        { z: -0.67, yBot: 0.135, yMid: 0.26, yBelt: 0.40, yTop: 0.565, wBot: 0.262, wMid: 0.288, wBelt: 0.282, wTop: 0.255, crown: 0.018, botLift: 0.02 },
        { z: -0.56, yBot: 0.115, yMid: 0.26, yBelt: 0.40, yTop: 0.58, wBot: 0.275, wMid: 0.298, wBelt: 0.29, wTop: 0.262, crown: 0.022 },
        { z: 0.28,  yBot: 0.115, yMid: 0.26, yBelt: 0.39, yTop: 0.578, wBot: 0.275, wMid: 0.298, wBelt: 0.29, wTop: 0.262, crown: 0.022 },
        { z: 0.44,  yBot: 0.118, yMid: 0.25, yBelt: 0.36, yTop: 0.52, wBot: 0.27, wMid: 0.292, wBelt: 0.284, wTop: 0.248, crown: 0.018 },
        { z: 0.62,  yBot: 0.125, yMid: 0.22, yBelt: 0.30, yTop: 0.315, wBot: 0.252, wMid: 0.275, wBelt: 0.265, wTop: 0.24, crown: 0.014 },
        { z: 0.67,  yBot: 0.14, yMid: 0.205, yBelt: 0.265, yTop: 0.275, wBot: 0.225, wMid: 0.248, wBelt: 0.238, wTop: 0.215, crown: 0.01, botLift: 0.02 },
      ];
      const body = new THREE.Mesh(track(createLoftedBody(bodySections)), paint);
      body.castShadow = castShadow;
      body.receiveShadow = true;
      bodyPivot.add(body);

      const glassSections: LoftSection[] = [
        { z: 0.18, yBot: 0.348, yMid: 0.415, yBelt: 0.48, yTop: 0.54, wBot: 0.294, wMid: 0.288, wBelt: 0.278, wTop: 0.254, crown: 0.012 },
        { z: 0.42, yBot: 0.345, yMid: 0.40,  yBelt: 0.46, yTop: 0.515, wBot: 0.28, wMid: 0.275, wBelt: 0.265, wTop: 0.242, crown: 0.012 },
        { z: 0.56, yBot: 0.328, yMid: 0.338, yBelt: 0.348, yTop: 0.358, wBot: 0.245, wMid: 0.242, wBelt: 0.234, wTop: 0.22, crown: 0.01 },
      ];
      bodyPivot.add(new THREE.Mesh(track(createLoftedBody(glassSections)), glassMat));

      addPart(bodyPivot, 0.59, 0.024, 0.72, trimBlackMat, 0, 0.265, -0.22);
      const roofRack = addPart(bodyPivot, 0.46, 0.022, 0.65, trimBlackMat, 0, 0.605, -0.18);
      detailNodes.push(roofRack);
      addPart(bodyPivot, 0.56, 0.055, 0.036, trimBlackMat, 0, 0.15, 0.655);
      addPart(bodyPivot, 0.56, 0.055, 0.036, trimBlackMat, 0, 0.15, -0.66);
      addGrille(bodyPivot, 0.28, 0.055, 0.22, 0.662, 0, true);
      [-1, 1].forEach((side) => {
        addWheelWellRecess(bodyPivot, side * 0.245, wheelRadius + 0.008, 0.41, wheelRadius);
        addWheelWellRecess(bodyPivot, side * 0.245, wheelRadius + 0.008, -0.43, wheelRadius);
      });
      addLightsAndPlates(
        bodyPivot, 0.205, 0.235, 0.285, 0.66, -0.662,
        0.105, 0.055, headlightMat, taillightMat, yellowPlate, 0.155, 0.22, false,
      );
      addMirrorsAndHandles(bodyPivot, detailNodes, 0.315, 0.38, 0.39, 0.22, -0.10, 0.295, 0.298, trimBlackMat);

      const wx = 0.254;
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, 0.41, wheelRadius, 0.076, true);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, 0.41, wheelRadius, 0.076, true);
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, -0.43, wheelRadius, 0.076, false);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, -0.43, wheelRadius, 0.076, false);
      shadowMesh = addShadow(group, 0.76, 1.50);
    } else if (kind === 'truck') {
      // Isuzu NPR cab-over delivery truck
      const cabPaint = getPaint(truckCabColors[variantIndex % truckCabColors.length], 0.36);
      wheelRadius = 0.118;
      halfLength = 0.96;
      halfWidth = 0.335;
      baseSpeed = 0.45;

      const chassis = addPart(bodyPivot, 0.46, 0.095, 1.80, trimBlackMat, 0, 0.195, -0.02);
      chassis.castShadow = castShadow;

      const cabSections: LoftSection[] = [
        { z: 0.34, yBot: 0.18, yMid: 0.36, yBelt: 0.48, yTop: 0.695, wBot: 0.295, wMid: 0.315, wBelt: 0.308, wTop: 0.28, crown: 0.022 },
        { z: 0.76, yBot: 0.18, yMid: 0.36, yBelt: 0.48, yTop: 0.692, wBot: 0.295, wMid: 0.315, wBelt: 0.308, wTop: 0.28, crown: 0.022 },
        { z: 0.89, yBot: 0.19, yMid: 0.34, yBelt: 0.46, yTop: 0.61, wBot: 0.28, wMid: 0.30, wBelt: 0.292, wTop: 0.262, crown: 0.015 },
        { z: 0.92, yBot: 0.21, yMid: 0.32, yBelt: 0.42, yTop: 0.46, wBot: 0.255, wMid: 0.275, wBelt: 0.268, wTop: 0.248, crown: 0.01 },
      ];
      const cab = new THREE.Mesh(track(createLoftedBody(cabSections)), cabPaint);
      cab.castShadow = castShadow;
      cab.receiveShadow = true;
      bodyPivot.add(cab);

      const glassSections: LoftSection[] = [
        { z: 0.46, yBot: 0.445, yMid: 0.505, yBelt: 0.565, yTop: 0.625, wBot: 0.312, wMid: 0.308, wBelt: 0.30, wTop: 0.28, crown: 0.012 },
        { z: 0.86, yBot: 0.445, yMid: 0.50,  yBelt: 0.555, yTop: 0.612, wBot: 0.285, wMid: 0.282, wBelt: 0.275, wTop: 0.258, crown: 0.01 },
      ];
      bodyPivot.add(new THREE.Mesh(track(createLoftedBody(glassSections)), glassMat));

      // Corrugated box cargo body or rounded canvas tarp variant
      if (variantIndex % 2 === 0) {
        const cargo = addPart(bodyPivot, 0.66, 0.62, 1.24, truckBoxMat, 0, 0.565, -0.32);
        cargo.castShadow = castShadow;
        cargo.receiveShadow = true;
        addPart(bodyPivot, 0.675, 0.025, 1.255, rimAlloyMat, 0, 0.875, -0.32);
      } else {
        const bed = addPart(bodyPivot, 0.66, 0.26, 1.22, getPaint('#6b5239', 0.05), 0, 0.36, -0.32);
        bed.castShadow = castShadow;
        const canopyGeo = track(new THREE.CylinderGeometry(0.32, 0.32, 1.20, 14, 1, false, 0, Math.PI));
        canopyGeo.rotateZ(Math.PI / 2);
        canopyGeo.rotateY(Math.PI / 2);
        canopyGeo.scale(1.04, 0.96, 1);
        const canopy = new THREE.Mesh(canopyGeo, tarpMat);
        canopy.position.set(0, 0.49, -0.32);
        canopy.castShadow = castShadow;
        bodyPivot.add(canopy);
      }

      addPart(bodyPivot, 0.62, 0.068, 0.04, trimBlackMat, 0, 0.20, 0.905);
      addGrille(bodyPivot, 0.32, 0.082, 0.31, 0.912, 0, true);
      addLightsAndPlates(
        bodyPivot, 0.225, 0.26, 0.22, 0.912, -0.945,
        0.115, 0.052, headlightMat, taillightMat, yellowPlate, 0.205, 0.21, true,
      );
      addMirrorsAndHandles(bodyPivot, detailNodes, 0.36, 0.535, 0.78, 0.56, null, 0.38, 0.318, trimBlackMat);

      const wx = 0.285;
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, 0.62, wheelRadius, 0.09, true);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, 0.62, wheelRadius, 0.09, true);
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, -0.52, wheelRadius, 0.078, false, true);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, -0.52, wheelRadius, 0.078, false, true);
      shadowMesh = addShadow(group, 0.84, 2.12);
    } else if (kind === 'motorcycle') {
      // Kenyan Boda-Boda (TVS/Boxer style) + realistic helmeted rider!
      const paint = getPaint(bikeColors[variantIndex % bikeColors.length], 0.48);
      wheelRadius = 0.096;
      halfLength = 0.35;
      halfWidth = 0.145;
      baseSpeed = 0.78;

      addAxleWheel(group, allWheels, frontSteerPivots, 0, wheelRadius, 0.23, wheelRadius, 0.036, true, false, true);
      addAxleWheel(group, allWheels, frontSteerPivots, 0, wheelRadius, -0.22, wheelRadius, 0.044, false, false, true);

      // Curved steel frame + forks
      const frameCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.135, -0.22),
        new THREE.Vector3(0, 0.205, -0.04),
        new THREE.Vector3(0, 0.285, 0.12),
        new THREE.Vector3(0, 0.165, 0.22),
      ]);
      bodyPivot.add(new THREE.Mesh(track(new THREE.TubeGeometry(frameCurve, 12, 0.022, 8, false)), rimDarkMat));
      // Twin front telescopic forks
      [-0.036, 0.036].forEach((fx) => {
        const fork = new THREE.Mesh(unitCylGeo, chromeMat);
        fork.scale.set(0.011, 0.24, 0.011);
        fork.position.set(fx, 0.20, 0.195);
        fork.rotation.x = 0.36;
        bodyPivot.add(fork);
      });
      // Engine block + chrome exhaust muffler
      addPart(bodyPivot, 0.088, 0.095, 0.13, rimDarkMat, 0, 0.17, 0.0);
      const exhaust = new THREE.Mesh(unitCylZGeo, chromeMat);
      exhaust.scale.set(0.018, 0.018, 0.28);
      exhaust.position.set(0.056, 0.128, -0.13);
      exhaust.rotation.x = -0.12;
      bodyPivot.add(exhaust);

      // Sculpted teardrop fuel tank & leather pillion seat
      const tankGeo = track(new THREE.SphereGeometry(0.088, 14, 10));
      tankGeo.scale(0.84, 0.72, 1.48);
      const tank = new THREE.Mesh(tankGeo, paint);
      tank.position.set(0, 0.272, 0.065);
      tank.castShadow = castShadow;
      bodyPivot.add(tank);
      const seatGeo = track(new THREE.CapsuleGeometry(0.044, 0.20, 6, 10));
      seatGeo.rotateX(Math.PI / 2);
      const seat = new THREE.Mesh(seatGeo, trimBlackMat);
      seat.position.set(0, 0.242, -0.10);
      bodyPivot.add(seat);

      // Mudguards, handlebars, mirrors, headlight & rear plate
      const bar = new THREE.Mesh(unitCylXGeo, chromeMat);
      bar.scale.set(0.24, 0.012, 0.012);
      bar.position.set(0, 0.335, 0.165);
      const hl = new THREE.Mesh(unitCylZGeo, headlightMat);
      hl.scale.set(0.036, 0.036, 0.034);
      hl.position.set(0, 0.282, 0.22);
      addPart(bodyPivot, 0.055, 0.028, 0.02, taillightMat, 0, 0.238, -0.275);
      addPart(bodyPivot, 0.085, 0.032, 0.01, yellowPlate, 0, 0.195, -0.278);
      bodyPivot.add(bar, hl);

      // Realistic anatomically contoured seated boda-boda rider
      const torsoGeo = track(new THREE.CapsuleGeometry(0.056, 0.12, 6, 10));
      const torso = new THREE.Mesh(torsoGeo, variantIndex % 2 === 0 ? riderVestMat : riderJacketMat);
      torso.scale.set(1.12, 1, 0.78);
      torso.position.set(0, 0.375, -0.05);
      torso.rotation.x = 0.26;
      torso.castShadow = castShadow;
      bodyPivot.add(torso);

      const helmetGeo = track(new THREE.SphereGeometry(0.06, 14, 12));
      const helmet = new THREE.Mesh(helmetGeo, riderHelmetMat);
      helmet.position.set(0, 0.505, 0.01);
      helmet.castShadow = castShadow;
      bodyPivot.add(helmet);
      // Curved tinted visor
      const visor = addPart(bodyPivot, 0.082, 0.032, 0.042, glassMat, 0, 0.502, 0.048);
      detailNodes.push(visor);

      [-1, 1].forEach((side) => {
        // Arms gripping handlebars
        const uArm = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.019, 0.10, 4, 8)), riderJacketMat);
        uArm.position.set(side * 0.072, 0.39, 0.02);
        uArm.rotation.x = 0.92;
        uArm.rotation.z = -side * 0.28;
        const fArm = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.016, 0.095, 4, 8)), riderJacketMat);
        fArm.position.set(side * 0.092, 0.345, 0.115);
        fArm.rotation.x = 1.25;
        const hand = new THREE.Mesh(track(new THREE.SphereGeometry(0.017, 6, 6)), riderSkinMat);
        hand.position.set(side * 0.10, 0.338, 0.162);

        // Seated legs on footpegs
        const thigh = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.028, 0.12, 4, 8)), riderDenimMat);
        thigh.position.set(side * 0.075, 0.245, 0.015);
        thigh.rotation.x = 1.05;
        const shin = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.022, 0.12, 4, 8)), riderDenimMat);
        shin.position.set(side * 0.082, 0.155, 0.025);
        shin.rotation.x = -0.25;
        const boot = addPart(bodyPivot, 0.032, 0.024, 0.068, riderBootMat, side * 0.082, 0.105, 0.022);
        bodyPivot.add(uArm, fArm, hand, thigh, shin, boot);
      });

      shadowMesh = addShadow(group, 0.34, 0.80);
    } else {
      // Emergency: Ambulance (even) or Kenya Police cruiser (odd)
      isEmergency = true;
      emergencyRedMat = track(
        new THREE.MeshStandardMaterial({
          color: '#dc2626',
          emissive: '#ef4444',
          emissiveIntensity: 2.0,
          roughness: 0.16,
        }),
      );
      emergencyBlueMat = track(
        new THREE.MeshStandardMaterial({
          color: '#2563eb',
          emissive: '#3b82f6',
          emissiveIntensity: 0.15,
          roughness: 0.16,
        }),
      );

      if (variantIndex % 2 === 0) {
        wheelRadius = 0.106;
        halfLength = 0.77;
        halfWidth = 0.312;
        baseSpeed = 0.84;

        const bodySections: LoftSection[] = [
          { z: -0.77, yBot: 0.135, yMid: 0.31, yBelt: 0.45, yTop: 0.645, wBot: 0.278, wMid: 0.308, wBelt: 0.302, wTop: 0.276, crown: 0.018, botLift: 0.018 },
          { z: -0.66, yBot: 0.125, yMid: 0.31, yBelt: 0.45, yTop: 0.66, wBot: 0.292, wMid: 0.318, wBelt: 0.31, wTop: 0.285, crown: 0.022 },
          { z: 0.42,  yBot: 0.125, yMid: 0.31, yBelt: 0.45, yTop: 0.658, wBot: 0.292, wMid: 0.318, wBelt: 0.31, wTop: 0.285, crown: 0.022 },
          { z: 0.59,  yBot: 0.128, yMid: 0.27, yBelt: 0.39, yTop: 0.545, wBot: 0.282, wMid: 0.305, wBelt: 0.295, wTop: 0.258, crown: 0.016 },
          { z: 0.77,  yBot: 0.14,  yMid: 0.22, yBelt: 0.29, yTop: 0.308, wBot: 0.245, wMid: 0.268, wBelt: 0.258, wTop: 0.232, crown: 0.01, botLift: 0.02 },
        ];
        const body = new THREE.Mesh(track(createLoftedBody(bodySections)), ambSideMat);
        body.castShadow = castShadow;
        body.receiveShadow = true;
        bodyPivot.add(body);

        const glassSections: LoftSection[] = [
          { z: 0.29, yBot: 0.388, yMid: 0.44, yBelt: 0.50, yTop: 0.555, wBot: 0.312, wMid: 0.306, wBelt: 0.296, wTop: 0.27, crown: 0.012 },
          { z: 0.56, yBot: 0.382, yMid: 0.43, yBelt: 0.48, yTop: 0.532, wBot: 0.29, wMid: 0.285, wBelt: 0.275, wTop: 0.252, crown: 0.01 },
          { z: 0.68, yBot: 0.34,  yMid: 0.35, yBelt: 0.36, yTop: 0.37, wBot: 0.252, wMid: 0.248, wBelt: 0.24, wTop: 0.224, crown: 0.008 },
        ];
        bodyPivot.add(new THREE.Mesh(track(createLoftedBody(glassSections)), glassMat));

        addPart(bodyPivot, 0.44, 0.022, 0.10, trimBlackMat, 0, 0.678, 0.30);
        addPart(bodyPivot, 0.16, 0.044, 0.088, emergencyRedMat, -0.115, 0.70, 0.30);
        addPart(bodyPivot, 0.16, 0.044, 0.088, emergencyBlueMat, 0.115, 0.70, 0.30);
        addGrille(bodyPivot, 0.30, 0.062, 0.23, 0.762, 0, true);
        addLightsAndPlates(
          bodyPivot, 0.22, 0.245, 0.31, 0.758, -0.762,
          0.115, 0.055, headlightMat, taillightMat, whitePlate, 0.165, 0.24, true,
        );
        addMirrorsAndHandles(bodyPivot, detailNodes, 0.335, 0.43, 0.44, 0.32, null, 0.32, 0.318, trimBlackMat);

        const wx = 0.276;
        addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, 0.48, wheelRadius, 0.084, true);
        addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, 0.48, wheelRadius, 0.084, true);
        addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, -0.46, wheelRadius, 0.084, false);
        addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, -0.46, wheelRadius, 0.084, false);
        shadowMesh = addShadow(group, 0.80, 1.74);
      } else {
        // Police Cruiser sculpted sedan
        wheelRadius = 0.098;
        halfLength = 0.65;
        halfWidth = 0.29;
        baseSpeed = 0.86;

        const bodySections: LoftSection[] = [
          { z: -0.65, yBot: 0.125, yMid: 0.20, yBelt: 0.27, yTop: 0.295, wBot: 0.23, wMid: 0.262, wBelt: 0.248, wTop: 0.218, crown: 0.01, botLift: 0.025 },
          { z: -0.46, yBot: 0.105, yMid: 0.20, yBelt: 0.30, yTop: 0.318, wBot: 0.268, wMid: 0.296, wBelt: 0.28, wTop: 0.252, crown: 0.015 },
          { z: -0.26, yBot: 0.105, yMid: 0.20, yBelt: 0.30, yTop: 0.445, wBot: 0.268, wMid: 0.294, wBelt: 0.278, wTop: 0.226, crown: 0.024 },
          { z: 0.08,  yBot: 0.105, yMid: 0.20, yBelt: 0.292, yTop: 0.445, wBot: 0.268, wMid: 0.294, wBelt: 0.278, wTop: 0.224, crown: 0.024 },
          { z: 0.25,  yBot: 0.105, yMid: 0.195, yBelt: 0.282, yTop: 0.292, wBot: 0.268, wMid: 0.296, wBelt: 0.278, wTop: 0.256, crown: 0.02 },
          { z: 0.65,  yBot: 0.13, yMid: 0.18, yBelt: 0.22, yTop: 0.228, wBot: 0.21, wMid: 0.238, wBelt: 0.22, wTop: 0.195, crown: 0.01, botLift: 0.022 },
        ];
        const body = new THREE.Mesh(track(createLoftedBody(bodySections)), polSideMat);
        body.castShadow = castShadow;
        body.receiveShadow = true;
        bodyPivot.add(body);

        const glassSections: LoftSection[] = [
          { z: -0.43, yBot: 0.302, yMid: 0.32, yBelt: 0.335, yTop: 0.34, wBot: 0.225, wMid: 0.232, wBelt: 0.22, wTop: 0.206, crown: 0.012 },
          { z: -0.25, yBot: 0.302, yMid: 0.348, yBelt: 0.398, yTop: 0.434, wBot: 0.282, wMid: 0.266, wBelt: 0.248, wTop: 0.218, crown: 0.014 },
          { z: 0.075, yBot: 0.295, yMid: 0.342, yBelt: 0.395, yTop: 0.432, wBot: 0.282, wMid: 0.266, wBelt: 0.248, wTop: 0.218, crown: 0.014 },
          { z: 0.235, yBot: 0.288, yMid: 0.298, yBelt: 0.308, yTop: 0.316, wBot: 0.25, wMid: 0.248, wBelt: 0.236, wTop: 0.215, crown: 0.01 },
        ];
        bodyPivot.add(new THREE.Mesh(track(createLoftedBody(glassSections)), glassMat));

        addPart(bodyPivot, 0.32, 0.115, 0.042, trimBlackMat, 0, 0.19, 0.648); // push bar
        addPart(bodyPivot, 0.16, 0.044, 0.082, emergencyRedMat, -0.105, 0.482, -0.08);
        addPart(bodyPivot, 0.16, 0.044, 0.082, emergencyBlueMat, 0.105, 0.482, -0.08);
        addGrille(bodyPivot, 0.26, 0.052, 0.205, 0.64, 0, true);
        addLightsAndPlates(
          bodyPivot, 0.20, 0.212, 0.26, 0.642, -0.642,
          0.115, 0.045, headlightMat, taillightMat, whitePlate, 0.15, 0.22, true,
        );
        addMirrorsAndHandles(bodyPivot, detailNodes, 0.308, 0.312, 0.18, 0.02, -0.22, 0.26, 0.295, trimBlackMat);

        const wx = 0.254;
        addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, 0.38, wheelRadius, 0.076, true);
        addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, 0.38, wheelRadius, 0.076, true);
        addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, -0.37, wheelRadius, 0.076, false);
        addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, -0.37, wheelRadius, 0.076, false);
        shadowMesh = addShadow(group, 0.74, 1.46);
      }
    }

    return {
      group,
      bodyPivot,
      kind,
      allWheels,
      frontSteerPivots,
      headlightMat,
      taillightMat,
      emergencyRedMat,
      emergencyBlueMat,
      detailNodes,
      shadowMesh,
      wheelRadius,
      halfLength,
      halfWidth,
      baseSpeed,
      isEmergency,
      flashOffset: variantIndex * 1.7,
    };
  };

  return {
    build,
    shadowTexture,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
