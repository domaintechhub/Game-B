import * as THREE from 'three';

export interface HumanRig {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  rightAnkle: THREE.Group;
  shadowMesh: THREE.Mesh;
  detailNodes: THREE.Object3D[];
  // Per-character anatomical variation
  hipBaseY: number;
  strideAmp: number;
  armSwingAmp: number;
  forwardLean: number;
  headYawSeed: number;
  walkSpeedMult: number;
  heightScale: number;
  hasSkirt: boolean;
  carriesBag: boolean;
}

export interface HumanLibrary {
  build: (variantIndex: number, castShadow: boolean) => HumanRig;
  dispose: () => void;
}

// Tailored wool suit colorways extracted directly from the attached Humano_01Business_01 maps
const SUIT_COLORWAYS = [
  {
    key: 'charcoal',
    fallbackJacket: '#43464b',
    fallbackTrouser: '#3e4146',
    jacketUrl: '/assets/characters/suit_charcoal.jpg',
    trouserUrl: '/assets/characters/trouser_charcoal.jpg',
  },
  {
    key: 'navy',
    fallbackJacket: '#2f445c',
    fallbackTrouser: '#2a3d52',
    jacketUrl: '/assets/characters/suit_navy.jpg',
    trouserUrl: '/assets/characters/trouser_navy.jpg',
  },
  {
    key: 'lightgray',
    fallbackJacket: '#96999e',
    fallbackTrouser: '#8d9196',
    jacketUrl: '/assets/characters/suit_lightgray.jpg',
    trouserUrl: '/assets/characters/trouser_lightgray.jpg',
  },
  {
    key: 'black',
    fallbackJacket: '#222428',
    fallbackTrouser: '#1e2024',
    jacketUrl: '/assets/characters/suit_black.jpg',
    trouserUrl: '/assets/characters/trouser_black.jpg',
  },
] as const;

const TEX_URLS = {
  suitNormal: '/assets/characters/suit_normal.jpg',
  trouserNormal: '/assets/characters/trouser_normal.jpg',
  shirtWhite: '/assets/characters/shirt_white.jpg',
  shirtNormal: '/assets/characters/shirt_normal.jpg',
  leatherBrown: '/assets/characters/leather_brown.jpg',
  leatherNormal: '/assets/characters/leather_normal.jpg',
  hairBrown: '/assets/characters/hair_brown.jpg',
  hairNormal: '/assets/characters/hair_normal.jpg',
  faceDiffuse: '/assets/characters/face_diffuse.jpg',
  faceNormal: '/assets/characters/face_normal.jpg',
} as const;

function createKitengeTexture(variant: number): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const sets = [
    ['#b83a2d', '#e8aa24', '#1b5d63', '#231c18'],
    ['#1b4965', '#e9c46a', '#c85a38', '#f5eee0'],
    ['#2a6f4e', '#e0a526', '#8f2428', '#f4ede1'],
  ];
  const [c1, c2, c3, c4] = sets[variant % sets.length];
  ctx.fillStyle = c1;
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = c2;
  for (let y = 0; y < s; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y + 12);
    ctx.lineTo(s * 0.25, y);
    ctx.lineTo(s * 0.5, y + 12);
    ctx.lineTo(s * 0.75, y);
    ctx.lineTo(s, y + 12);
    ctx.lineTo(s, y + 18);
    ctx.lineTo(0, y + 18);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = c3;
  for (let x = 12; x < s; x += 24) {
    for (let y = 6; y < s; y += 24) {
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.strokeStyle = c4;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Subtle cotton/linen fabric weave bump texture for casual & dress clothing
function createFabricMicroTexture(): THREE.CanvasTexture {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 2) {
    for (let x = 0; x < s; x += 2) {
      const v = 118 + ((x + y) % 4 === 0 ? 18 : -10);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Composites the cropped photogrammetry face diffuse map into the front UV sector
 * (u = 0.34..0.66, centered at u = 0.5 -> +Z after headGeo.rotateY(Math.PI)) with a
 * soft elliptical feather so there are zero hard rectangular seams against skin tone.
 */
function buildEquirectFaceDiffuse(
  faceImg: HTMLImageElement,
  baseSkinHex: string,
  tintStrength: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Base skin tone fill with gentle chin/forehead vertical shading
  const baseCol = new THREE.Color(baseSkinHex);
  const darker = baseCol.clone().multiplyScalar(0.88).getStyle();
  const lighter = baseCol.clone().lerp(new THREE.Color('#ffffff'), 0.08).getStyle();
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0.0, darker);
  bg.addColorStop(0.35, lighter);
  bg.addColorStop(0.80, baseSkinHex);
  bg.addColorStop(1.0, darker);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Build feathered face patch in offscreen canvas
  const pw = 160;
  const ph = 148;
  const patch = document.createElement('canvas');
  patch.width = pw;
  patch.height = ph;
  const pctx = patch.getContext('2d')!;
  pctx.drawImage(faceImg, 0, 0, pw, ph);

  // Optional subtle skin tone harmony tint for deeper-toned business commuters
  if (tintStrength > 0.02) {
    pctx.save();
    pctx.globalCompositeOperation = 'multiply';
    pctx.globalAlpha = tintStrength;
    pctx.fillStyle = baseSkinHex;
    pctx.fillRect(0, 0, pw, ph);
    pctx.restore();
  }

  // Soft elliptical alpha mask so cheek/forehead/chin edges vanish cleanly into skull skin
  pctx.save();
  pctx.globalCompositeOperation = 'destination-in';
  const maskGrad = pctx.createRadialGradient(
    pw * 0.5,
    ph * 0.48,
    pw * 0.24,
    pw * 0.5,
    ph * 0.5,
    pw * 0.49,
  );
  maskGrad.addColorStop(0.0, 'rgba(255,255,255,1)');
  maskGrad.addColorStop(0.68, 'rgba(255,255,255,0.96)');
  maskGrad.addColorStop(0.88, 'rgba(255,255,255,0.45)');
  maskGrad.addColorStop(1.0, 'rgba(255,255,255,0)');
  pctx.fillStyle = maskGrad;
  pctx.fillRect(0, 0, pw, ph);
  pctx.restore();

  // Place centered horizontally at u = 0.5 (+Z), vertically aligned so eyes (~32%) match y=+0.015 and nose (~56%) matches y=-0.004
  const destX = (W - pw) * 0.5;
  const destY = H * 0.25;
  ctx.drawImage(patch, destX, destY);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Composites the cropped photogrammetry face normal map into the exact same front UV zone
 * over a neutral tangent-space normal background (rgb 128,128,255).
 */
function buildEquirectFaceNormal(
  normalImg: HTMLImageElement,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgb(128,128,255)';
  ctx.fillRect(0, 0, W, H);

  const pw = 160;
  const ph = 148;
  const patch = document.createElement('canvas');
  patch.width = pw;
  patch.height = ph;
  const pctx = patch.getContext('2d')!;
  pctx.drawImage(normalImg, 0, 0, pw, ph);
  pctx.save();
  pctx.globalCompositeOperation = 'destination-in';
  const maskGrad = pctx.createRadialGradient(
    pw * 0.5,
    ph * 0.48,
    pw * 0.25,
    pw * 0.5,
    ph * 0.5,
    pw * 0.49,
  );
  maskGrad.addColorStop(0.0, 'rgba(255,255,255,1)');
  maskGrad.addColorStop(0.70, 'rgba(255,255,255,0.92)');
  maskGrad.addColorStop(1.0, 'rgba(255,255,255,0)');
  pctx.fillStyle = maskGrad;
  pctx.fillRect(0, 0, pw, ph);
  pctx.restore();

  ctx.drawImage(patch, (W - pw) * 0.5, H * 0.25);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

// Re-assign linear height-based V coordinates on LatheGeometry to eliminate stretch distortion
function applyHeightBasedV(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }
  const span = Math.max(1e-5, yMax - yMin);
  for (let i = 0; i < pos.count; i++) {
    uv.setY(i, (pos.getY(i) - yMin) / span);
  }
  uv.needsUpdate = true;
}

// Smooth anatomically sculpted adult torso (pivot bottom y=0, top y=1 scaled to ~0.20)
function createTorsoGeo(isFemale: boolean, isJacket: boolean): THREE.BufferGeometry {
  const bulk = isJacket ? 1.07 : 1.0;
  const pts: THREE.Vector2[] = isFemale
    ? [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.092 * bulk, 0.02),
        new THREE.Vector2(0.104 * bulk, 0.14),
        new THREE.Vector2(0.072 * bulk, 0.34),
        new THREE.Vector2(0.098 * bulk, 0.56),
        new THREE.Vector2(0.106 * bulk, 0.72),
        new THREE.Vector2(0.098 * bulk, 0.85),
        new THREE.Vector2(0.056, 0.96),
        new THREE.Vector2(0.001, 0.99),
      ]
    : [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.090 * bulk, 0.02),
        new THREE.Vector2(0.092 * bulk, 0.16),
        new THREE.Vector2(0.088 * bulk, 0.38),
        new THREE.Vector2(0.110 * bulk, 0.62),
        new THREE.Vector2(0.126 * bulk, 0.80), // structured tailored shoulders
        new THREE.Vector2(0.112 * bulk, 0.89),
        new THREE.Vector2(0.064, 0.97),
        new THREE.Vector2(0.001, 0.99),
      ];
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.scale(1.06, 1.0, 0.71);
  applyHeightBasedV(geo);
  geo.computeVertexNormals();
  return geo;
}

// Tailored suit jacket lower skirt hem that sits cleanly over pelvis/upper thigh
function createSuitHemGeo(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.106, -0.070),
    new THREE.Vector2(0.104, -0.032),
    new THREE.Vector2(0.098, 0.004),
    new THREE.Vector2(0.095, 0.036),
    new THREE.Vector2(0.086, 0.052),
  ];
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.scale(1.08, 1.0, 0.78);
  applyHeightBasedV(geo);
  geo.computeVertexNormals();
  return geo;
}

// Crisp white V-front dress shirt inset placed on the front of the blazer torso
function createShirtVGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.066);
  shape.lineTo(-0.036, 0.052);
  shape.lineTo(-0.024, 0.062);
  shape.lineTo(0.024, 0.062);
  shape.lineTo(0.036, 0.052);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.002,
    bevelThickness: 0.002,
    steps: 1,
  });
  geo.translate(0, 0, -0.007);
  geo.computeVertexNormals();
  return geo;
}

// Tailored notched blazer lapel panel
function createLapelGeo(side: -1 | 1): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  if (side === -1) {
    shape.moveTo(-0.004, -0.064);
    shape.lineTo(-0.035, 0.054);
    shape.lineTo(-0.058, 0.044);
    shape.lineTo(-0.045, 0.008);
    shape.lineTo(-0.049, 0.002);
    shape.lineTo(-0.016, -0.062);
  } else {
    shape.moveTo(0.004, -0.064);
    shape.lineTo(0.035, 0.054);
    shape.lineTo(0.058, 0.044);
    shape.lineTo(0.045, 0.008);
    shape.lineTo(0.049, 0.002);
    shape.lineTo(0.016, -0.062);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.0025,
    bevelThickness: 0.0025,
    steps: 1,
  });
  geo.translate(0, 0, -0.006);
  geo.computeVertexNormals();
  return geo;
}

function createPelvisGeo(isFemale: boolean): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = isFemale
    ? [
        new THREE.Vector2(0.001, -0.058),
        new THREE.Vector2(0.082, -0.045),
        new THREE.Vector2(0.106, -0.008),
        new THREE.Vector2(0.098, 0.032),
        new THREE.Vector2(0.078, 0.055),
        new THREE.Vector2(0.001, 0.06),
      ]
    : [
        new THREE.Vector2(0.001, -0.052),
        new THREE.Vector2(0.078, -0.038),
        new THREE.Vector2(0.093, 0.0),
        new THREE.Vector2(0.088, 0.034),
        new THREE.Vector2(0.076, 0.052),
        new THREE.Vector2(0.001, 0.056),
      ];
  const geo = new THREE.LatheGeometry(pts, 16);
  geo.scale(1.06, 1.0, 0.76);
  applyHeightBasedV(geo);
  geo.computeVertexNormals();
  return geo;
}

// Sculpted fitted dress skirt / A-line skirt
function createDressSkirtGeo(isFitted: boolean): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = isFitted
    ? [
        new THREE.Vector2(0.098, -0.175),
        new THREE.Vector2(0.106, -0.10),
        new THREE.Vector2(0.112, -0.02),
        new THREE.Vector2(0.098, 0.03),
        new THREE.Vector2(0.080, 0.062),
      ]
    : [
        new THREE.Vector2(0.155, -0.195),
        new THREE.Vector2(0.132, -0.095),
        new THREE.Vector2(0.108, -0.015),
        new THREE.Vector2(0.084, 0.058),
      ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.scale(1.04, 1.0, 0.84);
  geo.computeVertexNormals();
  return geo;
}

// Anatomically sculpted head with seam rotated cleanly to -Z (back) and linear height V mapping
function createHeadGeo(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.062), // chin point
    new THREE.Vector2(0.029, -0.054), // jawline
    new THREE.Vector2(0.044, -0.030), // lower cheek
    new THREE.Vector2(0.051, -0.002), // cheekbones
    new THREE.Vector2(0.053, 0.025),  // temples
    new THREE.Vector2(0.050, 0.050),  // forehead
    new THREE.Vector2(0.036, 0.068),  // upper cranium
    new THREE.Vector2(0.001, 0.074),  // crown
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  // Rotate so UV seam sits at -Z (hidden under hair) and u = 0.5 faces dead-center +Z (front face!)
  geo.rotateY(Math.PI);
  geo.scale(0.92, 1.0, 1.06);
  applyHeightBasedV(geo);
  geo.computeVertexNormals();
  return geo;
}

// Sculpted short combed businessman hair cap matching Humano_01Business_01 silhouette
function createCombedHairGeo(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.056, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
  geo.scale(0.94, 0.96, 1.12);
  geo.computeVertexNormals();
  return geo;
}

// Anatomically curved limb via LatheGeometry (pivot at top joint y=0, extends to y=-len)
function createSculptedThighGeo(len: number, isSlim: boolean): THREE.BufferGeometry {
  const w = isSlim ? 0.94 : 1.05;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -len - 0.004),
    new THREE.Vector2(0.024 * w, -len + 0.004),
    new THREE.Vector2(0.029 * w, -len * 0.72),
    new THREE.Vector2(0.037 * w, -len * 0.35),
    new THREE.Vector2(0.038 * w, -len * 0.08),
    new THREE.Vector2(0.030 * w, 0.006),
    new THREE.Vector2(0.001, 0.01),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.scale(0.95, 1.0, 1.05);
  applyHeightBasedV(geo);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedShinGeo(len: number, isSlim: boolean): THREE.BufferGeometry {
  const w = isSlim ? 0.92 : 1.02;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -len - 0.004),
    new THREE.Vector2(0.018 * w, -len + 0.004),
    new THREE.Vector2(0.020 * w, -len * 0.76),
    new THREE.Vector2(0.027 * w, -len * 0.38),
    new THREE.Vector2(0.024 * w, -len * 0.12),
    new THREE.Vector2(0.022 * w, 0.004),
    new THREE.Vector2(0.001, 0.008),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.scale(0.94, 1.0, 1.06);
  applyHeightBasedV(geo);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedUpperArmGeo(len: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -len - 0.004),
    new THREE.Vector2(0.0175, -len + 0.004),
    new THREE.Vector2(0.022, -len * 0.56),
    new THREE.Vector2(0.026, -len * 0.18),
    new THREE.Vector2(0.022, 0.006),
    new THREE.Vector2(0.001, 0.01),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  applyHeightBasedV(geo);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedForearmGeo(len: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -len - 0.002),
    new THREE.Vector2(0.013, -len + 0.002),
    new THREE.Vector2(0.016, -len * 0.62),
    new THREE.Vector2(0.0195, -len * 0.20),
    new THREE.Vector2(0.0175, 0.004),
    new THREE.Vector2(0.001, 0.008),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  applyHeightBasedV(geo);
  geo.computeVertexNormals();
  return geo;
}

// Sculpted dress shoe / Oxford upper silhouette (sole flush at y = -0.018 relative to ankle!)
function createShoeGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.025, -0.018);
  shape.lineTo(0.059, -0.018); // flat sole bottom flush with sidewalk
  shape.quadraticCurveTo(0.072, -0.013, 0.067, -0.001); // sleek tapered Oxford toe box
  shape.lineTo(0.032, 0.012);
  shape.lineTo(-0.006, 0.016);
  shape.lineTo(-0.026, 0.012);
  shape.quadraticCurveTo(-0.030, -0.004, -0.025, -0.018);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.030,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.0038,
    bevelThickness: 0.0038,
  });
  geo.translate(0, 0, -0.015);
  geo.rotateY(-Math.PI / 2); // forward is +Z
  geo.computeVertexNormals();
  return geo;
}

// Thin dark rubber sole welt along shoe bottom
function createShoeSoleGeo(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.037, 0.005, 0.095);
  geo.translate(0, -0.0195, 0.020);
  return geo;
}

export function createHumanLibrary(
  shadowTexture: THREE.CanvasTexture,
  maxAnisotropy: number,
): HumanLibrary {
  let disposed = false;
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const fabricBump = track(createFabricMicroTexture());

  // Shared texture loader with safe async disposal guard
  const loader = new THREE.TextureLoader();
  const loadTex = (
    url: string,
    isColor: boolean,
    repeatX: number,
    repeatY: number,
    onLoaded: (tex: THREE.Texture) => void,
  ) => {
    loader.load(
      url,
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        if (isColor) {
          tex.colorSpace = THREE.SRGBColorSpace;
        }
        tex.wrapS = THREE.MirroredRepeatWrapping;
        tex.wrapT = THREE.MirroredRepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        tex.anisotropy = maxAnisotropy;
        tex.needsUpdate = true;
        track(tex);
        onLoaded(tex);
      },
      undefined,
      () => {
        // Fallback hex material color remains visible on any fetch hiccup
      },
    );
  };

  // Shared anatomically sculpted geometries
  const torsoMaleGeo = track(createTorsoGeo(false, false));
  const torsoMaleJacketGeo = track(createTorsoGeo(false, true));
  const torsoFemaleGeo = track(createTorsoGeo(true, false));
  const torsoFemaleJacketGeo = track(createTorsoGeo(true, true));
  const suitHemGeo = track(createSuitHemGeo());
  const shirtVGeo = track(createShirtVGeo());
  const lapelLeftGeo = track(createLapelGeo(-1));
  const lapelRightGeo = track(createLapelGeo(1));
  const pelvisMaleGeo = track(createPelvisGeo(false));
  const pelvisFemaleGeo = track(createPelvisGeo(true));
  const fittedDressGeo = track(createDressSkirtGeo(true));
  const alineSkirtGeo = track(createDressSkirtGeo(false));
  const headGeo = track(createHeadGeo());
  const neckGeo = track(new THREE.CylinderGeometry(0.022, 0.026, 0.046, 12));
  neckGeo.translate(0, 0.022, 0);
  const collarGeo = track(new THREE.TorusGeometry(0.032, 0.0085, 6, 14));
  collarGeo.rotateX(Math.PI / 2);
  const suitShirtCollarGeo = track(new THREE.CylinderGeometry(0.032, 0.036, 0.018, 14, 1, true));
  const beltGeo = track(new THREE.CylinderGeometry(0.095, 0.097, 0.014, 16));
  beltGeo.scale(1.06, 1.0, 0.76);
  const buttonGeo = track(new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 8));
  buttonGeo.rotateX(Math.PI / 2);
  const pocketFlapGeo = track(new THREE.BoxGeometry(0.034, 0.007, 0.008));
  const pocketSquareGeo = track(new THREE.BoxGeometry(0.022, 0.007, 0.006));
  const cuffGeo = track(new THREE.CylinderGeometry(0.016, 0.0155, 0.010, 12));
  const watchStrapGeo = track(new THREE.CylinderGeometry(0.0148, 0.0148, 0.011, 12));
  const watchCaseGeo = track(new THREE.CylinderGeometry(0.0085, 0.0085, 0.005, 10));
  watchCaseGeo.rotateZ(Math.PI / 2);
  const noseGeo = track(new THREE.ConeGeometry(0.0085, 0.021, 7));
  noseGeo.rotateX(Math.PI * 0.44);
  const earGeo = track(new THREE.SphereGeometry(0.0105, 7, 7));
  earGeo.scale(0.52, 1.15, 0.85);
  const eyeGeo = track(new THREE.SphereGeometry(0.0062, 6, 6));

  // Proportioned limbs summing to EXACTLY 0.280 from hipBaseY down to sole!
  const thighSlimGeo = track(createSculptedThighGeo(0.128, true));
  const thighStdGeo = track(createSculptedThighGeo(0.128, false));
  const shinSlimGeo = track(createSculptedShinGeo(0.122, true));
  const shinStdGeo = track(createSculptedShinGeo(0.122, false));
  const shoeGeo = track(createShoeGeo());
  const shoeSoleGeo = track(createShoeSoleGeo());
  const shoeLaceGeo = track(new THREE.BoxGeometry(0.018, 0.004, 0.026));
  const upperArmGeo = track(createSculptedUpperArmGeo(0.096));
  const forearmGeo = track(createSculptedForearmGeo(0.092));
  const handGeo = track(new THREE.SphereGeometry(0.015, 8, 8));
  handGeo.scale(0.68, 1.25, 0.56);

  // Hair & headwear geometries
  const afroGeo = track(new THREE.SphereGeometry(0.064, 14, 12));
  const fadeCapGeo = track(new THREE.SphereGeometry(0.056, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56));
  const combedHairGeo = track(createCombedHairGeo());
  const napeHairGeo = track(new THREE.CylinderGeometry(0.044, 0.036, 0.038, 14, 1, false, Math.PI * 0.55, Math.PI * 0.90));
  const longHairGeo = track(new THREE.CapsuleGeometry(0.050, 0.075, 6, 12));
  const braidGeo = track(new THREE.CapsuleGeometry(0.016, 0.08, 4, 8));
  const ponyTailGeo = track(new THREE.CapsuleGeometry(0.019, 0.058, 5, 10));
  const capBrimGeo = track(new THREE.CylinderGeometry(0.056, 0.058, 0.016, 12, 1, false, -Math.PI * 0.44, Math.PI * 0.88));
  const hijabGeo = track(new THREE.SphereGeometry(0.064, 14, 12));
  const hijabDrapeGeo = track(new THREE.CylinderGeometry(0.056, 0.076, 0.082, 14));

  // Bags & shadow
  const toteBagGeo = track(new THREE.BoxGeometry(0.062, 0.072, 0.026));
  const briefcaseGeo = track(new THREE.BoxGeometry(0.024, 0.074, 0.105));
  const backpackGeo = track(new THREE.BoxGeometry(0.092, 0.115, 0.048));
  const shadowGeo = track(new THREE.PlaneGeometry(0.28, 0.24));
  shadowGeo.rotateX(-Math.PI / 2);

  // Palettes (all matte PBR MeshStandardMaterial — zero plastic clearcoat shine!)
  const skinColors = ['#462a18', '#583620', '#694127', '#7b4f32', '#92633f', '#ad7e57', '#cf9f7a'];
  const hairColors = ['#141110', '#1e1713', '#2b1f18', '#3c291f'];
  const officeShirtColors = ['#8fb0d4', '#eceef2', '#d7e2ed', '#465872', '#a8b8c8', '#dfd7ca'];
  const casualTopColors = ['#b52328', '#595f75', '#344c63', '#2b5f46', '#c95f36', '#d8cfc2', '#3c3b40', '#7c4855'];
  const dressColors = ['#b82328', '#1f3e60', '#c95f36', '#2a5a44', '#6b2a46', '#d49a2a'];
  const trouserColors = ['#1e2329', '#2b3440', '#3d4550', '#4f4a43', '#2e3844', '#5c554c'];
  const shoeColors = ['#181615', '#3c281b', '#d9d4cb', '#25282c'];
  const bagColors = ['#3d291c', '#1e2228', '#7a2d24', '#2e4a38', '#9c7236'];

  // === Tailored Humano_01Business_01 PBR Material Library ===
  const suitJacketMats = SUIT_COLORWAYS.map((cw) => {
    const mat = track(
      new THREE.MeshStandardMaterial({
        color: cw.fallbackJacket,
        roughness: 0.90,
        metalness: 0.0,
        envMapIntensity: 0.16,
        normalScale: new THREE.Vector2(0.75, 0.75),
      }),
    );
    loadTex(cw.jacketUrl, true, 2, 1.5, (tex) => {
      mat.map = tex;
      mat.color.set('#ffffff');
      mat.needsUpdate = true;
    });
    return mat;
  });

  const suitTrouserMats = SUIT_COLORWAYS.map((cw) => {
    const mat = track(
      new THREE.MeshStandardMaterial({
        color: cw.fallbackTrouser,
        roughness: 0.91,
        metalness: 0.0,
        envMapIntensity: 0.15,
        normalScale: new THREE.Vector2(0.70, 0.70),
      }),
    );
    loadTex(cw.trouserUrl, true, 2, 1.5, (tex) => {
      mat.map = tex;
      mat.color.set('#ffffff');
      mat.needsUpdate = true;
    });
    return mat;
  });

  const whiteShirtMat = track(
    new THREE.MeshStandardMaterial({
      color: '#eceef1',
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.18,
      normalScale: new THREE.Vector2(0.45, 0.45),
      side: THREE.DoubleSide,
    }),
  );
  loadTex(TEX_URLS.shirtWhite, true, 1.5, 1.5, (tex) => {
    whiteShirtMat.map = tex;
    whiteShirtMat.color.set('#ffffff');
    whiteShirtMat.needsUpdate = true;
  });

  const oxfordLeatherMat = track(
    new THREE.MeshStandardMaterial({
      color: '#5a3e2e',
      roughness: 0.50,
      metalness: 0.06,
      envMapIntensity: 0.24,
      normalScale: new THREE.Vector2(0.55, 0.55),
    }),
  );
  loadTex(TEX_URLS.leatherBrown, true, 2, 2, (tex) => {
    oxfordLeatherMat.map = tex;
    oxfordLeatherMat.color.set('#ffffff');
    oxfordLeatherMat.needsUpdate = true;
  });

  const combedHairMat = track(
    new THREE.MeshStandardMaterial({
      color: '#3f3229',
      roughness: 0.83,
      metalness: 0.03,
      envMapIntensity: 0.15,
      normalScale: new THREE.Vector2(0.85, 0.85),
    }),
  );
  loadTex(TEX_URLS.hairBrown, true, 2, 2, (tex) => {
    combedHairMat.map = tex;
    combedHairMat.color.set('#ffffff');
    combedHairMat.needsUpdate = true;
  });

  // Attach shared real normal maps once decoded
  loadTex(TEX_URLS.suitNormal, false, 2, 1.5, (tex) => {
    suitJacketMats.forEach((m) => {
      m.normalMap = tex;
      m.needsUpdate = true;
    });
  });
  loadTex(TEX_URLS.trouserNormal, false, 2, 1.5, (tex) => {
    suitTrouserMats.forEach((m) => {
      m.normalMap = tex;
      m.needsUpdate = true;
    });
  });
  loadTex(TEX_URLS.shirtNormal, false, 1.5, 1.5, (tex) => {
    whiteShirtMat.normalMap = tex;
    whiteShirtMat.needsUpdate = true;
  });
  loadTex(TEX_URLS.leatherNormal, false, 2, 2, (tex) => {
    oxfordLeatherMat.normalMap = tex;
    oxfordLeatherMat.needsUpdate = true;
  });
  loadTex(TEX_URLS.hairNormal, false, 2, 2, (tex) => {
    combedHairMat.normalMap = tex;
    combedHairMat.needsUpdate = true;
  });

  // Head materials with composited equirectangular face texture (for tailored suit characters)
  const suitHeadConfigs = [
    { hex: '#c9a084', tint: 0.0 },
    { hex: '#b88868', tint: 0.18 },
    { hex: '#946546', tint: 0.42 },
  ];
  const suitHeadMats = suitHeadConfigs.map((cfg) =>
    track(
      new THREE.MeshStandardMaterial({
        color: cfg.hex,
        roughness: 0.68,
        metalness: 0.0,
        envMapIntensity: 0.14,
        normalScale: new THREE.Vector2(0.62, 0.62),
      }),
    ),
  );

  // Decode face_diffuse.jpg and face_normal.jpg once into HTMLImageElement & composite onto head maps
  const faceDiffImg = new Image();
  faceDiffImg.crossOrigin = 'anonymous';
  faceDiffImg.onload = () => {
    if (disposed) return;
    suitHeadConfigs.forEach((cfg, idx) => {
      const tex = track(buildEquirectFaceDiffuse(faceDiffImg, cfg.hex, cfg.tint, maxAnisotropy));
      suitHeadMats[idx].map = tex;
      suitHeadMats[idx].color.set('#ffffff');
      suitHeadMats[idx].needsUpdate = true;
    });
  };
  faceDiffImg.src = TEX_URLS.faceDiffuse;

  const faceNormImg = new Image();
  faceNormImg.crossOrigin = 'anonymous';
  faceNormImg.onload = () => {
    if (disposed) return;
    const normTex = track(buildEquirectFaceNormal(faceNormImg, maxAnisotropy));
    suitHeadMats.forEach((m) => {
      m.normalMap = normTex;
      m.needsUpdate = true;
    });
  };
  faceNormImg.src = TEX_URLS.faceNormal;

  // Shared detail materials (strictly matte / satin-matte)
  const hornButtonMat = track(new THREE.MeshStandardMaterial({ color: '#1b1a19', roughness: 0.55, metalness: 0.05 }));
  const soleMat = track(new THREE.MeshStandardMaterial({ color: '#1a1715', roughness: 0.85, metalness: 0.0 }));
  const laceMat = track(new THREE.MeshStandardMaterial({ color: '#2b1e16', roughness: 0.82, metalness: 0.0 }));
  const watchMetalMat = track(new THREE.MeshStandardMaterial({ color: '#c4c7cc', roughness: 0.32, metalness: 0.78, envMapIntensity: 0.55 }));
  const eyeMat = track(new THREE.MeshStandardMaterial({ color: '#14110e', roughness: 0.42 }));

  const matCache = new Map<string, THREE.Material>();
  const getClothMat = (hex: string) => {
    const k = `cloth_${hex}`;
    let m = matCache.get(k);
    if (!m) {
      m = track(
        new THREE.MeshStandardMaterial({
          color: hex,
          roughness: 0.88,
          metalness: 0.0,
          envMapIntensity: 0.16,
          bumpMap: fabricBump,
          bumpScale: 0.0022,
        }),
      );
      matCache.set(k, m);
    }
    return m;
  };
  const getSkinMat = (hex: string) => {
    const k = `skin_${hex}`;
    let m = matCache.get(k);
    if (!m) {
      m = track(
        new THREE.MeshStandardMaterial({
          color: hex,
          roughness: 0.68,
          metalness: 0.0,
          envMapIntensity: 0.14,
        }),
      );
      matCache.set(k, m);
    }
    return m;
  };
  const getHairMat = (hex: string) => {
    const k = `hair_${hex}`;
    let m = matCache.get(k);
    if (!m) {
      m = track(
        new THREE.MeshStandardMaterial({
          color: hex,
          roughness: 0.82,
          metalness: 0.03,
          envMapIntensity: 0.15,
        }),
      );
      matCache.set(k, m);
    }
    return m;
  };
  const getLeatherMat = (hex: string) => {
    const k = `lth_${hex}`;
    let m = matCache.get(k);
    if (!m) {
      m = track(
        new THREE.MeshStandardMaterial({
          color: hex,
          roughness: 0.50,
          metalness: 0.06,
          envMapIntensity: 0.22,
        }),
      );
      matCache.set(k, m);
    }
    return m;
  };

  const kitengeMats = [0, 1, 2].map((i) => {
    const tex = track(createKitengeTexture(i));
    tex.anisotropy = maxAnisotropy;
    return track(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.87,
        metalness: 0.0,
        envMapIntensity: 0.16,
      }),
    );
  });

  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  const pr = (seed: number, salt: number) => {
    const x = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };

  const build = (variantIndex: number, castShadow: boolean): HumanRig => {
    const r1 = pr(variantIndex, 1);
    const r2 = pr(variantIndex, 2);
    const r3 = pr(variantIndex, 3);
    const r4 = pr(variantIndex, 4);
    const r5 = pr(variantIndex, 5);
    const r6 = pr(variantIndex, 6);

    // Ensure the first 4 pedestrians showcase all 4 tailored Humano_01Business_01 suit colorways!
    const isHeroBusinessSuit = variantIndex < 4;
    const isFemale = !isHeroBusinessSuit && r1 > 0.56;
    const isOffice = isHeroBusinessSuit || r2 > 0.42;
    const isBusinessSuit = !isFemale && (isHeroBusinessSuit || isOffice);

    const hasDress = isFemale && !isOffice && r3 > 0.36;
    const hasSkirt = hasDress || (isFemale && r3 > 0.62);
    const isKitenge = isFemale && r4 > 0.72 && !hasDress;
    const isJacket = isBusinessSuit || (!hasDress && r5 > 0.64);
    const isLongSleeve = isBusinessSuit || isOffice || isJacket || r3 < 0.34;
    const isSlim = isFemale ? r6 > 0.25 : r6 > 0.62;

    const suitColorIdx = variantIndex % SUIT_COLORWAYS.length;
    const suitHeadIdx = variantIndex < 2 ? 0 : Math.floor(r2 * suitHeadMats.length) % suitHeadMats.length;
    const skinHex = isBusinessSuit
      ? suitHeadConfigs[suitHeadIdx].hex
      : skinColors[Math.floor(r2 * skinColors.length) % skinColors.length];

    const skinMat = getSkinMat(skinHex);
    const headSkinMat = isBusinessSuit ? suitHeadMats[suitHeadIdx] : skinMat;
    const hairMat = isBusinessSuit
      ? combedHairMat
      : getHairMat(hairColors[Math.floor(r4 * hairColors.length) % hairColors.length]);
    const dressColor = dressColors[(variantIndex * 3) % dressColors.length];
    const topHex = isOffice
      ? officeShirtColors[(variantIndex * 2) % officeShirtColors.length]
      : casualTopColors[(variantIndex * 3 + Math.floor(r5 * 3)) % casualTopColors.length];

    const shirtMat = isBusinessSuit
      ? suitJacketMats[suitColorIdx]
      : hasDress
        ? getClothMat(dressColor)
        : isKitenge
          ? kitengeMats[variantIndex % kitengeMats.length]
          : getClothMat(topHex);
    const pantMat = isBusinessSuit
      ? suitTrouserMats[suitColorIdx]
      : hasDress
        ? shirtMat
        : isKitenge
          ? kitengeMats[(variantIndex + 1) % kitengeMats.length]
          : getClothMat(trouserColors[(variantIndex * 2 + Math.floor(r6 * 3)) % trouserColors.length]);
    const shoeMat = isBusinessSuit
      ? oxfordLeatherMat
      : getLeatherMat(shoeColors[variantIndex % shoeColors.length]);
    const beltMat = getLeatherMat(isBusinessSuit || variantIndex % 2 === 1 ? '#4a301d' : '#1b1714');
    const bagMat = getLeatherMat(bagColors[variantIndex % bagColors.length]);

    const heightScale = isHeroBusinessSuit ? 0.99 + (variantIndex % 2) * 0.04 : 0.91 + r5 * 0.17;
    const buildX = isFemale ? 0.91 + r6 * 0.11 : isBusinessSuit ? 1.0 + r6 * 0.08 : 0.95 + r6 * 0.14;
    const hipBaseY = 0.280; // exact match: 0.012 + 0.128 + 0.122 + 0.018 = 0.280 -> sole flush at y=0

    const root = new THREE.Group();
    root.scale.set(heightScale * buildX, heightScale, heightScale);

    const detailNodes: THREE.Object3D[] = [];

    // Grounded soft contact shadow
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.position.y = 0.004;
    root.add(shadowMesh);

    // Skeletal hierarchy
    const hips = new THREE.Group();
    hips.position.y = hipBaseY;
    root.add(hips);

    const pelvis = new THREE.Mesh(isFemale ? pelvisFemaleGeo : pelvisMaleGeo, pantMat);
    pelvis.castShadow = castShadow;
    hips.add(pelvis);

    if (hasSkirt) {
      const skirt = new THREE.Mesh(hasDress && r6 > 0.4 ? fittedDressGeo : alineSkirtGeo, pantMat);
      skirt.castShadow = castShadow;
      hips.add(skirt);
    } else if (isBusinessSuit) {
      // Tailored suit jacket hem wrapping naturally over hips/waist
      const hem = new THREE.Mesh(suitHemGeo, shirtMat);
      hem.position.y = -0.006;
      hem.castShadow = castShadow;
      hips.add(hem);
      // Side hip flap pockets
      [-0.068, 0.068].forEach((px) => {
        const pf = new THREE.Mesh(pocketFlapGeo, shirtMat);
        pf.position.set(px, 0.012, 0.072);
        pf.rotation.y = px < 0 ? -0.28 : 0.28;
        hips.add(pf);
        detailNodes.push(pf);
      });
    } else if (!isKitenge) {
      const belt = new THREE.Mesh(beltGeo, beltMat);
      belt.position.y = 0.036;
      hips.add(belt);
      detailNodes.push(belt);
    }

    const spine = new THREE.Group();
    spine.position.y = 0.025;
    hips.add(spine);

    const torsoGeo = isFemale
      ? isJacket
        ? torsoFemaleJacketGeo
        : torsoFemaleGeo
      : isJacket
        ? torsoMaleJacketGeo
        : torsoMaleGeo;
    const torso = new THREE.Mesh(torsoGeo, shirtMat);
    torso.scale.set(1, 0.20, 1);
    torso.castShadow = castShadow;
    spine.add(torso);

    if (isBusinessSuit) {
      // Crisp white dress shirt V-front inset + notched blazer lapels + tailoring accents
      const shirtFront = new THREE.Mesh(shirtVGeo, whiteShirtMat);
      shirtFront.position.set(0, 0.128, 0.079);
      shirtFront.rotation.x = -0.11;
      spine.add(shirtFront);
      detailNodes.push(shirtFront);

      const lapelL = new THREE.Mesh(lapelLeftGeo, shirtMat);
      lapelL.position.set(0, 0.128, 0.083);
      lapelL.rotation.x = -0.11;
      lapelL.rotation.y = -0.14;
      const lapelR = new THREE.Mesh(lapelRightGeo, shirtMat);
      lapelR.position.set(0, 0.128, 0.083);
      lapelR.rotation.x = -0.11;
      lapelR.rotation.y = 0.14;
      spine.add(lapelL, lapelR);
      detailNodes.push(lapelL, lapelR);

      // Matte horn suit buttons
      [0.052, 0.014].forEach((by) => {
        const btn = new THREE.Mesh(buttonGeo, hornButtonMat);
        btn.position.set(0, by, 0.084);
        spine.add(btn);
        detailNodes.push(btn);
      });

      // Chest welt pocket + subtle crisp white pocket square edge
      const chestPkt = new THREE.Mesh(pocketFlapGeo, shirtMat);
      chestPkt.scale.set(0.85, 0.85, 1.0);
      chestPkt.position.set(0.055, 0.145, 0.079);
      chestPkt.rotation.y = 0.30;
      const ps = new THREE.Mesh(pocketSquareGeo, whiteShirtMat);
      ps.position.set(0.055, 0.150, 0.080);
      ps.rotation.y = 0.30;
      spine.add(chestPkt, ps);
      detailNodes.push(chestPkt, ps);

      // Crisp upturned white dress shirt collar around neck base
      const sc = new THREE.Mesh(suitShirtCollarGeo, whiteShirtMat);
      sc.position.y = 0.194;
      spine.add(sc);
      detailNodes.push(sc);
    } else {
      const collar = new THREE.Mesh(collarGeo, hasDress ? skinMat : shirtMat);
      collar.position.y = 0.192;
      spine.add(collar);
      detailNodes.push(collar);
    }

    // Optional backpack on casual commuters
    const hasBackpack = !isBusinessSuit && r4 > 0.78 && !hasDress;
    if (hasBackpack) {
      const pack = new THREE.Mesh(backpackGeo, bagMat);
      pack.position.set(0, 0.105, -0.072);
      pack.castShadow = castShadow;
      spine.add(pack);
      detailNodes.push(pack);
    }

    // Neck + anatomically sculpted head
    const neck = new THREE.Group();
    neck.position.y = 0.188;
    spine.add(neck);
    neck.add(new THREE.Mesh(neckGeo, skinMat));

    const head = new THREE.Group();
    head.position.y = 0.068;
    neck.add(head);

    const skull = new THREE.Mesh(headGeo, headSkinMat);
    skull.castShadow = castShadow;
    head.add(skull);

    // Sculpted 3D nose bridge + ears (+Z is forward)
    const nose = new THREE.Mesh(noseGeo, skinMat);
    nose.position.set(0, -0.004, isBusinessSuit ? 0.054 : 0.056);
    const lEar = new THREE.Mesh(earGeo, skinMat);
    lEar.position.set(-0.049, 0.004, -0.004);
    const rEar = new THREE.Mesh(earGeo, skinMat);
    rEar.position.set(0.049, 0.004, -0.004);
    head.add(nose, lEar, rEar);
    detailNodes.push(nose, lEar, rEar);

    // Non-business-mapped characters keep dark eye beads; business suit characters use crisp mapped eyes/brows/mouth!
    if (!isBusinessSuit) {
      const lEye = new THREE.Mesh(eyeGeo, eyeMat);
      lEye.position.set(-0.017, 0.012, 0.049);
      const rEye = new THREE.Mesh(eyeGeo, eyeMat);
      rEye.position.set(0.017, 0.012, 0.049);
      head.add(lEye, rEye);
      detailNodes.push(lEye, rEye);
    }

    // Hairstyles & headwear
    const styleRoll = variantIndex % 8;
    if (isBusinessSuit) {
      // Short combed business hairstyle matching Humano_01Business_01
      const top = new THREE.Mesh(combedHairGeo, hairMat);
      top.position.set(0, 0.022, -0.006);
      const nape = new THREE.Mesh(napeHairGeo, hairMat);
      nape.position.set(0, -0.002, -0.015);
      head.add(top, nape);
    } else if (isFemale && styleRoll === 0) {
      const wrapMat = getClothMat(dressColors[(variantIndex + 2) % dressColors.length]);
      const wrap = new THREE.Mesh(hijabGeo, wrapMat);
      wrap.position.set(0, 0.014, -0.008);
      const drape = new THREE.Mesh(hijabDrapeGeo, wrapMat);
      drape.position.set(0, -0.048, -0.014);
      head.add(wrap, drape);
    } else if (isFemale && styleRoll === 1) {
      const top = new THREE.Mesh(fadeCapGeo, hairMat);
      top.position.set(0, 0.022, -0.003);
      const back = new THREE.Mesh(longHairGeo, hairMat);
      back.scale.set(1.06, 1.0, 0.65);
      back.position.set(0, -0.018, -0.036);
      head.add(top, back);
    } else if (isFemale && styleRoll === 2) {
      const afro = new THREE.Mesh(afroGeo, hairMat);
      afro.scale.set(1.08, 1.02, 1.1);
      afro.position.set(0, 0.028, -0.012);
      head.add(afro);
    } else if (isFemale && styleRoll === 3) {
      const cap = new THREE.Mesh(fadeCapGeo, hairMat);
      cap.position.set(0, 0.020, -0.003);
      const pony = new THREE.Mesh(ponyTailGeo, hairMat);
      pony.rotation.x = 0.52;
      pony.position.set(0, -0.016, -0.064);
      head.add(cap, pony);
    } else if (isFemale && styleRoll === 4) {
      const cap = new THREE.Mesh(fadeCapGeo, hairMat);
      cap.position.set(0, 0.022, -0.003);
      [-0.034, -0.012, 0.012, 0.034].forEach((bx) => {
        const b = new THREE.Mesh(braidGeo, hairMat);
        b.position.set(bx, -0.028, -0.044);
        b.rotation.x = 0.14;
        head.add(b);
      });
      head.add(cap);
    } else if (!isFemale && styleRoll === 5) {
      const capMat = getClothMat(trouserColors[variantIndex % trouserColors.length]);
      const cap = new THREE.Mesh(fadeCapGeo, capMat);
      cap.position.set(0, 0.024, 0);
      const brim = new THREE.Mesh(capBrimGeo, capMat);
      brim.position.set(0, 0.026, 0.026);
      brim.rotation.x = 0.12;
      head.add(cap, brim);
    } else if (styleRoll === 6) {
      const afro = new THREE.Mesh(afroGeo, hairMat);
      afro.scale.set(0.92, 0.80, 0.94);
      afro.position.set(0, 0.028, -0.005);
      head.add(afro);
    } else {
      const fade = new THREE.Mesh(fadeCapGeo, hairMat);
      fade.position.set(0, 0.020, -0.003);
      head.add(fade);
    }

    // Shoulders -> elbows -> cuffs/watch -> hands
    const shX = isFemale ? 0.104 : isBusinessSuit ? 0.128 : 0.122;
    const carriesBag = !hasBackpack && (isBusinessSuit ? variantIndex % 3 === 1 : r4 > 0.48 && r4 <= 0.78);
    const makeArm = (side: -1 | 1) => {
      const sh = new THREE.Group();
      sh.position.set(side * shX, 0.165, 0);
      spine.add(sh);
      const ua = new THREE.Mesh(upperArmGeo, hasDress ? skinMat : shirtMat);
      ua.castShadow = castShadow;
      sh.add(ua);

      const el = new THREE.Group();
      el.position.y = -0.096;
      sh.add(el);
      const foreMat = isLongSleeve && !hasDress ? shirtMat : skinMat;
      const fa = new THREE.Mesh(forearmGeo, foreMat);
      fa.castShadow = castShadow;
      el.add(fa);

      // Tailored shirt cuff peeking neatly out of jacket sleeve + wristwatch on left wrist!
      if (isBusinessSuit) {
        const cuff = new THREE.Mesh(cuffGeo, whiteShirtMat);
        cuff.position.y = -0.088;
        el.add(cuff);
        detailNodes.push(cuff);

        if (side === -1) {
          const strap = new THREE.Mesh(watchStrapGeo, beltMat);
          strap.position.y = -0.096;
          const bezel = new THREE.Mesh(watchCaseGeo, watchMetalMat);
          bezel.position.set(-0.015, -0.096, 0.002);
          el.add(strap, bezel);
          detailNodes.push(strap, bezel);
        }
      }

      const hand = new THREE.Mesh(handGeo, skinMat);
      hand.position.y = -0.100;
      el.add(hand);

      // Briefcase or tote carried in right hand
      if (side === 1 && carriesBag) {
        const bag = new THREE.Mesh(isBusinessSuit ? briefcaseGeo : toteBagGeo, isBusinessSuit ? oxfordLeatherMat : bagMat);
        bag.position.set(isBusinessSuit ? 0.018 : 0.015, -0.145, 0.004);
        el.add(bag);
        detailNodes.push(bag);
      }

      return { sh, el };
    };

    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);

    // Hips -> knees -> ankles -> grounded Oxford dress shoes
    const hipX = isFemale ? 0.052 : 0.052;
    const legMat = hasSkirt ? skinMat : pantMat;
    const thighG = isSlim ? thighSlimGeo : thighStdGeo;
    const shinG = isSlim ? shinSlimGeo : shinStdGeo;

    const makeLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * hipX, -0.012, 0);
      hips.add(hip);
      const th = new THREE.Mesh(thighG, hasSkirt ? pantMat : legMat);
      th.castShadow = castShadow;
      hip.add(th);

      const knee = new THREE.Group();
      knee.position.y = -0.128;
      hip.add(knee);
      const sh = new THREE.Mesh(shinG, legMat);
      sh.castShadow = castShadow;
      knee.add(sh);

      const ankle = new THREE.Group();
      ankle.position.y = -0.122;
      knee.add(ankle);

      const shoe = new THREE.Mesh(shoeGeo, shoeMat);
      shoe.castShadow = castShadow;
      ankle.add(shoe);

      if (isBusinessSuit) {
        const sole = new THREE.Mesh(shoeSoleGeo, soleMat);
        const laces = new THREE.Mesh(shoeLaceGeo, laceMat);
        laces.position.set(0, 0.013, 0.016);
        laces.rotation.x = 0.25;
        ankle.add(sole, laces);
        detailNodes.push(sole, laces);
      }

      return { hip, knee, ankle };
    };

    const leftLeg = makeLeg(-1);
    const rightLeg = makeLeg(1);

    return {
      root,
      hips,
      spine,
      neck,
      head,
      leftShoulder: leftArm.sh,
      leftElbow: leftArm.el,
      rightShoulder: rightArm.sh,
      rightElbow: rightArm.el,
      leftHip: leftLeg.hip,
      leftKnee: leftLeg.knee,
      leftAnkle: leftLeg.ankle,
      rightHip: rightLeg.hip,
      rightKnee: rightLeg.knee,
      rightAnkle: rightLeg.ankle,
      shadowMesh,
      detailNodes,
      hipBaseY,
      strideAmp: 0.46 + r3 * 0.14,
      armSwingAmp: 0.34 + r2 * 0.16,
      forwardLean: 0.04 + r5 * 0.035,
      headYawSeed: variantIndex * 1.91,
      walkSpeedMult: 0.85 + r6 * 0.32,
      heightScale,
      hasSkirt,
      carriesBag,
    };
  };

  return {
    build,
    dispose: () => {
      disposed = true;
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Smoothly blends skeletal pose between natural standing idle (walkBlend = 0)
 * and full anatomically grounded human walking gait (walkBlend = 1).
 */
export function updateHumanAnimation(
  rig: HumanRig,
  walkBlend: number,
  walkPhase: number,
  idleTime: number,
) {
  const b = Math.max(0, Math.min(1, walkBlend));
  const invB = 1 - b;

  const sinP = Math.sin(walkPhase);
  const cosP = Math.cos(walkPhase);

  const lLegSwing = sinP * rig.strideAmp;
  const rLegSwing = -sinP * rig.strideAmp;

  // Realistic knee flexion strictly during forward swing phase + slight planted shock bend
  const lKneeWalk = Math.max(0, cosP) * 0.58 + Math.max(0, -sinP) * 0.10 + 0.04;
  const rKneeWalk = Math.max(0, -cosP) * 0.58 + Math.max(0, sinP) * 0.10 + 0.04;

  // Natural heel-strike & toe-off ankle articulation
  const lAnkleWalk = -Math.sin(walkPhase + 0.55) * 0.24;
  const rAnkleWalk = Math.sin(walkPhase + 0.55) * 0.24;

  // Opposite arm swing (damped slightly on bag-carrying right arm!)
  const lArmWalk = -sinP * rig.armSwingAmp;
  const rArmWalk = sinP * rig.armSwingAmp * (rig.carriesBag ? 0.35 : 1.0);
  const lElbowWalk = -0.20 - Math.max(0, sinP) * 0.34;
  const rElbowWalk = rig.carriesBag
    ? -0.28 - Math.max(0, -sinP) * 0.12
    : -0.20 - Math.max(0, -sinP) * 0.34;

  // Exact double-frequency CoM vertical bob & natural pelvic sway/counter-twist
  const hipBounce = (1 - Math.abs(cosP)) * 0.014;
  const hipRoll = cosP * (rig.hasSkirt ? 0.062 : 0.042);
  const hipYaw = sinP * 0.075;
  const spineTwist = -sinP * 0.095;

  // Subtle breathing, weight shift & natural glances during idle
  const breath = Math.sin(idleTime * 1.85 + rig.headYawSeed);
  const weightShift = Math.sin(idleTime * 0.72 + rig.headYawSeed * 0.5);
  const lookGlance =
    Math.sin(idleTime * 0.62 + rig.headYawSeed) *
    Math.sin(idleTime * 0.27 + rig.headYawSeed * 0.3);

  rig.hips.position.y = rig.hipBaseY - hipBounce * b + breath * 0.002 * invB;
  rig.hips.rotation.z = hipRoll * b + weightShift * 0.028 * invB;
  rig.hips.rotation.y = hipYaw * b;

  rig.spine.rotation.x = rig.forwardLean * b + breath * 0.014 * invB;
  rig.spine.rotation.y = spineTwist * b;
  rig.spine.rotation.z = -hipRoll * 0.55 * b - weightShift * 0.022 * invB;

  rig.head.rotation.y = -spineTwist * 0.65 * b + lookGlance * (0.14 * b + 0.42 * invB);
  rig.head.rotation.x = -0.02 * b + Math.sin(idleTime * 1.1 + rig.headYawSeed) * 0.032 * invB;

  rig.leftHip.rotation.x = -lLegSwing * b + 0.01 * invB;
  rig.rightHip.rotation.x = -rLegSwing * b - 0.012 * invB;

  rig.leftKnee.rotation.x = lKneeWalk * b + 0.025 * invB;
  rig.rightKnee.rotation.x = rKneeWalk * b + 0.04 * invB;

  rig.leftAnkle.rotation.x = lAnkleWalk * b;
  rig.rightAnkle.rotation.x = rAnkleWalk * b;

  rig.leftShoulder.rotation.x = -lArmWalk * b + breath * 0.015 * invB;
  rig.leftShoulder.rotation.z = 0.068 + 0.018 * invB;
  rig.leftElbow.rotation.x = lElbowWalk * b - 0.14 * invB;

  rig.rightShoulder.rotation.x = -rArmWalk * b - breath * 0.015 * invB;
  rig.rightShoulder.rotation.z = -0.068 - 0.018 * invB;
  rig.rightElbow.rotation.x = rElbowWalk * b - 0.14 * invB;

  rig.shadowMesh.scale.set(1 + b * 0.10, 1, 1 + Math.abs(sinP) * b * 0.28);
}
