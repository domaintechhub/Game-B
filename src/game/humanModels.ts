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

// Subtle cotton/linen fabric weave bump texture for believable matte clothing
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
      const v = 118 + (((x + y) % 4 === 0 ? 18 : -10));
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

// Smooth anatomically sculpted adult torso (pivot bottom y=0, top y=1 scaled to ~0.195)
function createTorsoGeo(isFemale: boolean, isJacket: boolean): THREE.BufferGeometry {
  const bulk = isJacket ? 1.07 : 1.0;
  const pts: THREE.Vector2[] = isFemale
    ? [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.092 * bulk, 0.02),
        new THREE.Vector2(0.104 * bulk, 0.14), // natural hip flare
        new THREE.Vector2(0.072 * bulk, 0.34), // sculpted waist
        new THREE.Vector2(0.098 * bulk, 0.56), // upper ribcage / bust
        new THREE.Vector2(0.106 * bulk, 0.72), // clavicle width
        new THREE.Vector2(0.098 * bulk, 0.85), // rounded shoulder slope
        new THREE.Vector2(0.056, 0.96),
        new THREE.Vector2(0.001, 0.99),
      ]
    : [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.088 * bulk, 0.02),
        new THREE.Vector2(0.090 * bulk, 0.16), // pelvis
        new THREE.Vector2(0.086 * bulk, 0.38), // slim waist
        new THREE.Vector2(0.108 * bulk, 0.62), // athletic chest
        new THREE.Vector2(0.122 * bulk, 0.80), // broad shoulders
        new THREE.Vector2(0.108 * bulk, 0.89), // rounded trapezius slope
        new THREE.Vector2(0.062, 0.97),
        new THREE.Vector2(0.001, 0.99),
      ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.scale(1.06, 1.0, 0.70); // realistic shoulder-width vs chest-depth ratio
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
  geo.computeVertexNormals();
  return geo;
}

// Sculpted fitted dress skirt / A-line skirt
function createDressSkirtGeo(isFitted: boolean): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = isFitted
    ? [
        new THREE.Vector2(0.098, -0.175), // knee-length fitted hem (matches red dress in After image!)
        new THREE.Vector2(0.106, -0.10),
        new THREE.Vector2(0.112, -0.02),
        new THREE.Vector2(0.098, 0.03),
        new THREE.Vector2(0.080, 0.062),
      ]
    : [
        new THREE.Vector2(0.155, -0.195), // flowing A-line skirt
        new THREE.Vector2(0.132, -0.095),
        new THREE.Vector2(0.108, -0.015),
        new THREE.Vector2(0.084, 0.058),
      ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.scale(1.04, 1.0, 0.84);
  geo.computeVertexNormals();
  return geo;
}

// Anatomically sculpted head with natural cranium, jawline, chin & cheek volume
function createHeadGeo(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.062), // chin point
    new THREE.Vector2(0.028, -0.054), // jawline
    new THREE.Vector2(0.044, -0.030), // lower cheek
    new THREE.Vector2(0.051, -0.002), // cheekbones
    new THREE.Vector2(0.053, 0.025),  // temples
    new THREE.Vector2(0.050, 0.050),  // forehead
    new THREE.Vector2(0.036, 0.068),  // upper cranium
    new THREE.Vector2(0.001, 0.074),  // crown
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.scale(0.92, 1.0, 1.06); // natural oval skull depth
  geo.computeVertexNormals();
  return geo;
}

// Anatomically curved limb via LatheGeometry (pivot at top joint y=0, extends to y=-len)
function createSculptedThighGeo(len: number, isSlim: boolean): THREE.BufferGeometry {
  const w = isSlim ? 0.94 : 1.05;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -len - 0.004),
    new THREE.Vector2(0.024 * w, -len + 0.004), // knee joint
    new THREE.Vector2(0.029 * w, -len * 0.72),  // lower quad
    new THREE.Vector2(0.037 * w, -len * 0.35),  // mid thigh fullness
    new THREE.Vector2(0.038 * w, -len * 0.08),  // upper thigh
    new THREE.Vector2(0.030 * w, 0.006),
    new THREE.Vector2(0.001, 0.01),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.scale(0.95, 1.0, 1.05);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedShinGeo(len: number, isSlim: boolean): THREE.BufferGeometry {
  const w = isSlim ? 0.92 : 1.02;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -len - 0.004),
    new THREE.Vector2(0.017 * w, -len + 0.004), // slender ankle
    new THREE.Vector2(0.019 * w, -len * 0.76),  // Achilles taper
    new THREE.Vector2(0.026 * w, -len * 0.38),  // muscular calf swell!
    new THREE.Vector2(0.024 * w, -len * 0.12),
    new THREE.Vector2(0.022 * w, 0.004),
    new THREE.Vector2(0.001, 0.008),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.scale(0.94, 1.0, 1.06);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedUpperArmGeo(len: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -len - 0.004),
    new THREE.Vector2(0.017, -len + 0.004), // elbow
    new THREE.Vector2(0.021, -len * 0.56),  // bicep contour
    new THREE.Vector2(0.025, -len * 0.18),  // deltoid cap
    new THREE.Vector2(0.022, 0.006),
    new THREE.Vector2(0.001, 0.01),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedForearmGeo(len: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -len - 0.002),
    new THREE.Vector2(0.012, -len + 0.002), // wrist
    new THREE.Vector2(0.015, -len * 0.62),  // mid forearm
    new THREE.Vector2(0.0185, -len * 0.20), // upper forearm muscle
    new THREE.Vector2(0.017, 0.004),
    new THREE.Vector2(0.001, 0.008),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.computeVertexNormals();
  return geo;
}

// Sculpted real shoe silhouette with flat grounded sole (sole flush at y = -0.018 relative to ankle!)
function createShoeGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.024, -0.018);
  shape.lineTo(0.056, -0.018); // flat rubber sole bottom!
  shape.quadraticCurveTo(0.068, -0.012, 0.064, -0.001); // rounded toe box
  shape.lineTo(0.032, 0.012); // vamp slope
  shape.lineTo(-0.006, 0.016); // collar opening
  shape.lineTo(-0.026, 0.012); // heel counter
  shape.quadraticCurveTo(-0.030, -0.004, -0.024, -0.018);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.030,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.004,
    bevelThickness: 0.004,
  });
  geo.translate(0, 0, -0.015);
  geo.rotateY(-Math.PI / 2); // forward is +Z!
  geo.computeVertexNormals();
  return geo;
}

export function createHumanLibrary(
  shadowTexture: THREE.CanvasTexture,
  maxAnisotropy: number,
): HumanLibrary {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const fabricBump = track(createFabricMicroTexture());

  // Shared anatomically sculpted geometries
  const torsoMaleGeo = track(createTorsoGeo(false, false));
  const torsoMaleJacketGeo = track(createTorsoGeo(false, true));
  const torsoFemaleGeo = track(createTorsoGeo(true, false));
  const torsoFemaleJacketGeo = track(createTorsoGeo(true, true));
  const pelvisMaleGeo = track(createPelvisGeo(false));
  const pelvisFemaleGeo = track(createPelvisGeo(true));
  const fittedDressGeo = track(createDressSkirtGeo(true));
  const alineSkirtGeo = track(createDressSkirtGeo(false));
  const headGeo = track(createHeadGeo());
  const neckGeo = track(new THREE.CylinderGeometry(0.021, 0.025, 0.044, 10));
  neckGeo.translate(0, 0.021, 0);
  const collarGeo = track(new THREE.TorusGeometry(0.032, 0.009, 6, 14));
  collarGeo.rotateX(Math.PI / 2);
  const beltGeo = track(new THREE.CylinderGeometry(0.095, 0.097, 0.014, 16));
  beltGeo.scale(1.06, 1.0, 0.76);
  const noseGeo = track(new THREE.ConeGeometry(0.009, 0.022, 6));
  noseGeo.rotateX(Math.PI * 0.44);
  const earGeo = track(new THREE.SphereGeometry(0.01, 6, 6));
  earGeo.scale(0.55, 1.1, 0.85);
  const eyeGeo = track(new THREE.SphereGeometry(0.0065, 6, 6));

  // Proportioned limbs summing to EXACTLY 0.280 from hipBaseY down to sole!
  const thighSlimGeo = track(createSculptedThighGeo(0.128, true));
  const thighStdGeo = track(createSculptedThighGeo(0.128, false));
  const shinSlimGeo = track(createSculptedShinGeo(0.122, true));
  const shinStdGeo = track(createSculptedShinGeo(0.122, false));
  const shoeGeo = track(createShoeGeo());
  const upperArmGeo = track(createSculptedUpperArmGeo(0.096));
  const forearmGeo = track(createSculptedForearmGeo(0.092));
  const handGeo = track(new THREE.SphereGeometry(0.015, 8, 8));
  handGeo.scale(0.68, 1.25, 0.56);

  // Hair & headwear geometries
  const afroGeo = track(new THREE.SphereGeometry(0.064, 14, 12));
  const fadeCapGeo = track(new THREE.SphereGeometry(0.056, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56));
  const longHairGeo = track(new THREE.CapsuleGeometry(0.050, 0.075, 6, 12));
  const braidGeo = track(new THREE.CapsuleGeometry(0.016, 0.08, 4, 8));
  const ponyTailGeo = track(new THREE.CapsuleGeometry(0.019, 0.058, 5, 10));
  const capBrimGeo = track(new THREE.CylinderGeometry(0.056, 0.058, 0.016, 12, 1, false, -Math.PI * 0.44, Math.PI * 0.88));
  const hijabGeo = track(new THREE.SphereGeometry(0.064, 14, 12));
  const hijabDrapeGeo = track(new THREE.CylinderGeometry(0.056, 0.076, 0.082, 14));

  // Bags & accessories
  const toteBagGeo = track(new THREE.BoxGeometry(0.062, 0.072, 0.026));
  const backpackGeo = track(new THREE.BoxGeometry(0.092, 0.115, 0.048));
  const shadowGeo = track(new THREE.PlaneGeometry(0.28, 0.24));
  shadowGeo.rotateX(-Math.PI / 2);

  // Natural urban Kenyan + cosmopolitan skin tones (rich matte warmth)
  const skinColors = ['#462a18', '#583620', '#694127', '#7b4f32', '#92633f', '#ad7e57', '#cf9f7a'];
  const hairColors = ['#141110', '#1e1713', '#2b1f18', '#3c291f'];
  // Everyday urban Kenyan wardrobe inspired by reference image (red dress, crisp light-blue office shirts, neutrals, slate trousers!)
  const officeShirtColors = ['#8fb0d4', '#eceef2', '#d7e2ed', '#465872', '#a8b8c8', '#dfd7ca'];
  const casualTopColors = ['#b52328', '#595f75', '#344c63', '#2b5f46', '#c95f36', '#d8cfc2', '#3c3b40', '#7c4855'];
  const dressColors = ['#b82328', '#1f3e60', '#c95f36', '#2a5a44', '#6b2a46', '#d49a2a'];
  const trouserColors = ['#1e2329', '#2b3440', '#3d4550', '#4f4a43', '#2e3844', '#5c554c'];
  const shoeColors = ['#181615', '#3c281b', '#e5e0d8', '#25282c'];
  const bagColors = ['#3d291c', '#1e2228', '#7a2d24', '#2e4a38', '#9c7236'];

  const matCache = new Map<string, THREE.Material>();
  const getClothMat = (hex: string, sheenAmt = 0.42) => {
    const k = `cloth_${hex}_${sheenAmt}`;
    let m = matCache.get(k);
    if (!m) {
      m = track(
        new THREE.MeshPhysicalMaterial({
          color: hex,
          roughness: 0.88,
          metalness: 0.0,
          sheen: sheenAmt,
          sheenRoughness: 0.72,
          bumpMap: fabricBump,
          bumpScale: 0.0025,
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
        new THREE.MeshPhysicalMaterial({
          color: hex,
          roughness: 0.58,
          metalness: 0.0,
          sheen: 0.14,
          sheenColor: new THREE.Color('#d99b7a'),
          sheenRoughness: 0.65,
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
          roughness: 0.78,
          metalness: 0.06,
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
          roughness: 0.42,
          metalness: 0.08,
        }),
      );
      matCache.set(k, m);
    }
    return m;
  };

  const eyeMat = track(new THREE.MeshStandardMaterial({ color: '#110f0d', roughness: 0.18 }));
  const kitengeMats = [0, 1, 2].map((i) => {
    const tex = track(createKitengeTexture(i));
    tex.anisotropy = maxAnisotropy;
    return track(
      new THREE.MeshPhysicalMaterial({
        map: tex,
        roughness: 0.85,
        metalness: 0.0,
        sheen: 0.45,
        sheenRoughness: 0.66,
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

    const isFemale = r1 > 0.45;
    const isOffice = r2 > 0.56;
    const hasDress = isFemale && !isOffice && r3 > 0.36;
    const hasSkirt = hasDress || (isFemale && r3 > 0.62);
    const isKitenge = isFemale && r4 > 0.72 && !hasDress;
    const isJacket = !hasDress && r5 > 0.64;
    const isLongSleeve = isOffice || isJacket || r3 < 0.34;
    const isSlim = isFemale ? r6 > 0.25 : r6 > 0.55;

    const skinMat = getSkinMat(skinColors[Math.floor(r2 * skinColors.length) % skinColors.length]);
    const hairMat = getHairMat(hairColors[Math.floor(r4 * hairColors.length) % hairColors.length]);
    const dressColor = dressColors[(variantIndex * 3) % dressColors.length];
    const topHex = isOffice
      ? officeShirtColors[(variantIndex * 2) % officeShirtColors.length]
      : casualTopColors[(variantIndex * 3 + Math.floor(r5 * 3)) % casualTopColors.length];
    const shirtMat = hasDress
      ? getClothMat(dressColor, 0.48)
      : isKitenge
        ? kitengeMats[variantIndex % kitengeMats.length]
        : getClothMat(topHex, isJacket ? 0.3 : 0.45);
    const pantMat = hasDress
      ? shirtMat
      : isKitenge
        ? kitengeMats[(variantIndex + 1) % kitengeMats.length]
        : getClothMat(trouserColors[(variantIndex * 2 + Math.floor(r6 * 3)) % trouserColors.length], 0.38);
    const shoeMat = getLeatherMat(shoeColors[variantIndex % shoeColors.length]);
    const beltMat = getLeatherMat(variantIndex % 2 === 0 ? '#1b1714' : '#4a301d');
    const bagMat = getLeatherMat(bagColors[variantIndex % bagColors.length]);

    const heightScale = 0.91 + r5 * 0.17; // realistic adult height spread (~1.62m..1.90m scaled!)
    const buildX = isFemale ? (0.91 + r6 * 0.11) : (0.95 + r6 * 0.14);
    const hipBaseY = 0.280; // exact match: 0.012 + 0.128 + 0.122 + 0.018 = 0.280 -> sole flush at y=0!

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
      ? (isJacket ? torsoFemaleJacketGeo : torsoFemaleGeo)
      : (isJacket ? torsoMaleJacketGeo : torsoMaleGeo);
    const torso = new THREE.Mesh(torsoGeo, shirtMat);
    torso.scale.set(1, 0.20, 1);
    torso.castShadow = castShadow;
    spine.add(torso);

    // Shirt collar / neckline detail
    const collar = new THREE.Mesh(collarGeo, hasDress ? skinMat : shirtMat);
    collar.position.y = 0.192;
    spine.add(collar);
    detailNodes.push(collar);

    // Optional backpack on ~22% of commuters
    const hasBackpack = r4 > 0.78 && !hasDress;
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

    const skull = new THREE.Mesh(headGeo, skinMat);
    skull.castShadow = castShadow;
    head.add(skull);

    // Subtle facial features (+Z is forward)
    const nose = new THREE.Mesh(noseGeo, skinMat);
    nose.position.set(0, -0.004, 0.056);
    const lEye = new THREE.Mesh(eyeGeo, eyeMat);
    lEye.position.set(-0.017, 0.012, 0.049);
    const rEye = new THREE.Mesh(eyeGeo, eyeMat);
    rEye.position.set(0.017, 0.012, 0.049);
    const lEar = new THREE.Mesh(earGeo, skinMat);
    lEar.position.set(-0.050, 0.004, -0.004);
    const rEar = new THREE.Mesh(earGeo, skinMat);
    rEar.position.set(0.050, 0.004, -0.004);
    head.add(nose, lEye, rEye, lEar, rEar);
    detailNodes.push(nose, lEye, rEye, lEar, rEar);

    // Varied authentic urban Kenyan hairstyles & headwear
    const styleRoll = variantIndex % 8;
    if (isFemale && styleRoll === 0) {
      // Hijab / headwrap
      const wrapMat = getClothMat(dressColors[(variantIndex + 2) % dressColors.length], 0.5);
      const wrap = new THREE.Mesh(hijabGeo, wrapMat);
      wrap.position.set(0, 0.014, -0.008);
      const drape = new THREE.Mesh(hijabDrapeGeo, wrapMat);
      drape.position.set(0, -0.048, -0.014);
      head.add(wrap, drape);
    } else if (isFemale && styleRoll === 1) {
      // Long sleek shoulder-length weave/hair (like red-dress pedestrian in After image!)
      const top = new THREE.Mesh(fadeCapGeo, hairMat);
      top.position.set(0, 0.022, -0.003);
      const back = new THREE.Mesh(longHairGeo, hairMat);
      back.scale.set(1.06, 1.0, 0.65);
      back.position.set(0, -0.018, -0.036);
      head.add(top, back);
    } else if (isFemale && styleRoll === 2) {
      // Natural curly afro puff
      const afro = new THREE.Mesh(afroGeo, hairMat);
      afro.scale.set(1.08, 1.02, 1.1);
      afro.position.set(0, 0.028, -0.012);
      head.add(afro);
    } else if (isFemale && styleRoll === 3) {
      // Braided ponytail
      const cap = new THREE.Mesh(fadeCapGeo, hairMat);
      cap.position.set(0, 0.020, -0.003);
      const pony = new THREE.Mesh(ponyTailGeo, hairMat);
      pony.rotation.x = 0.52;
      pony.position.set(0, -0.016, -0.064);
      head.add(cap, pony);
    } else if (isFemale && styleRoll === 4) {
      // Box braids cascading behind shoulders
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
      // Baseball cap
      const capMat = getClothMat(trouserColors[variantIndex % trouserColors.length], 0.35);
      const cap = new THREE.Mesh(fadeCapGeo, capMat);
      cap.position.set(0, 0.024, 0);
      const brim = new THREE.Mesh(capBrimGeo, capMat);
      brim.position.set(0, 0.026, 0.026);
      brim.rotation.x = 0.12;
      head.add(cap, brim);
    } else if (styleRoll === 6) {
      // Short sculpted afro
      const afro = new THREE.Mesh(afroGeo, hairMat);
      afro.scale.set(0.92, 0.80, 0.94);
      afro.position.set(0, 0.028, -0.005);
      head.add(afro);
    } else {
      // Clean urban fade haircut
      const fade = new THREE.Mesh(fadeCapGeo, hairMat);
      fade.position.set(0, 0.020, -0.003);
      head.add(fade);
    }

    // Shoulders -> elbows -> hands (sculpted tapered limbs!)
    const shX = isFemale ? 0.104 : 0.122;
    const carriesBag = !hasBackpack && r4 > 0.48 && r4 <= 0.78;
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

      const hand = new THREE.Mesh(handGeo, skinMat);
      hand.position.y = -0.096;
      el.add(hand);

      // Tote bag / briefcase carried naturally in right hand
      if (side === 1 && carriesBag) {
        const bag = new THREE.Mesh(toteBagGeo, bagMat);
        bag.position.set(0.015, -0.145, 0.004);
        el.add(bag);
        detailNodes.push(bag);
      }

      return { sh, el };
    };

    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);

    // Hips -> knees -> ankles -> grounded sculpted shoes
    const hipX = isFemale ? 0.052 : 0.050;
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
