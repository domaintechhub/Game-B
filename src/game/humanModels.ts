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
  hasSkirt: boolean;
}

export interface HumanLibrary {
  build: (variantIndex: number, castShadow: boolean) => HumanRig;
  dispose: () => void;
}

function createKitengeTexture(variant: number): THREE.CanvasTexture {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const sets = [
    ['#c95f36', '#f2b705', '#1d5d63', '#231f1b'],
    ['#1b4965', '#e9c46a', '#e76f51', '#faf3e0'],
    ['#2a6f4e', '#e0a526', '#9b2226', '#f4ede1'],
  ];
  const [c1, c2, c3, c4] = sets[variant % sets.length];
  ctx.fillStyle = c1;
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = c2;
  for (let y = 0; y < s; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y + 8);
    ctx.lineTo(s * 0.25, y);
    ctx.lineTo(s * 0.5, y + 8);
    ctx.lineTo(s * 0.75, y);
    ctx.lineTo(s, y + 8);
    ctx.lineTo(s, y + 12);
    ctx.lineTo(0, y + 12);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = c3;
  for (let x = 8; x < s; x += 16) {
    for (let y = 4; y < s; y += 16) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.strokeStyle = c4;
  ctx.lineWidth = 1;
  ctx.strokeRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Smooth contoured adult torso (bottom at y=0 hips/waist, top at y=1 shoulder line)
function createTorsoGeo(isFemale: boolean): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = isFemale
    ? [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.095, 0.02),
        new THREE.Vector2(0.105, 0.14), // hip fullness
        new THREE.Vector2(0.078, 0.34), // natural tapered waist
        new THREE.Vector2(0.102, 0.58), // bust/chest
        new THREE.Vector2(0.108, 0.80), // shoulders
        new THREE.Vector2(0.068, 0.94),
        new THREE.Vector2(0.001, 0.97),
      ]
    : [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.092, 0.02),
        new THREE.Vector2(0.094, 0.18), // pelvis
        new THREE.Vector2(0.092, 0.42), // midsection
        new THREE.Vector2(0.118, 0.72), // broad chest
        new THREE.Vector2(0.125, 0.86), // shoulders
        new THREE.Vector2(0.076, 0.95),
        new THREE.Vector2(0.001, 0.98),
      ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.scale(1.06, 1.0, 0.72); // anatomical wider X than front-back Z!
  geo.computeVertexNormals();
  return geo;
}

function createPelvisGeo(isFemale: boolean): THREE.BufferGeometry {
  const r = isFemale ? 0.108 : 0.096;
  const geo = new THREE.SphereGeometry(r, 12, 10);
  geo.scale(1.08, 0.72, 0.78);
  geo.computeVertexNormals();
  return geo;
}

function createHeadGeo(): THREE.BufferGeometry {
  // Smooth organic skull + tapered jawline
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.068), // chin
    new THREE.Vector2(0.036, -0.056),
    new THREE.Vector2(0.052, -0.024), // cheeks/jaw
    new THREE.Vector2(0.058, 0.015), // temples
    new THREE.Vector2(0.056, 0.048), // forehead
    new THREE.Vector2(0.040, 0.072),
    new THREE.Vector2(0.001, 0.080), // crown
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.scale(0.95, 1.0, 1.04); // slight front-back elongation
  geo.computeVertexNormals();
  return geo;
}

function createSkirtGeo(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.155, -0.21), // flowing hem
    new THREE.Vector2(0.132, -0.10),
    new THREE.Vector2(0.108, -0.02),
    new THREE.Vector2(0.088, 0.05),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.scale(1.04, 1.0, 0.88);
  geo.computeVertexNormals();
  return geo;
}

function createLimbGeo(topR: number, botR: number, len: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(topR, botR, len, 10, 2);
  // Pivot strictly at top joint (y = 0) extending downwards to y = -len
  geo.translate(0, -len / 2, 0);
  geo.computeVertexNormals();
  return geo;
}

function createShoeGeo(): THREE.BufferGeometry {
  const geo = new THREE.CapsuleGeometry(0.024, 0.055, 5, 8);
  geo.rotateX(Math.PI / 2);
  geo.scale(0.9, 0.68, 1.0);
  // Sole bottom flush at y = -0.016 relative to ankle pivot (ankle at y=0.018 => sole touches 0.002!)
  geo.translate(0, -0.006, 0.022);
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

  // Shared sculpted geometries (normalized for ~0.50 world-unit adult height!)
  const torsoMaleGeo = track(createTorsoGeo(false));
  const torsoFemaleGeo = track(createTorsoGeo(true));
  const pelvisMaleGeo = track(createPelvisGeo(false));
  const pelvisFemaleGeo = track(createPelvisGeo(true));
  const skirtGeo = track(createSkirtGeo());
  const headGeo = track(createHeadGeo());
  const neckGeo = track(new THREE.CylinderGeometry(0.024, 0.028, 0.042, 8));
  neckGeo.translate(0, 0.02, 0);
  const noseGeo = track(new THREE.SphereGeometry(0.011, 6, 6));
  const eyeGeo = track(new THREE.SphereGeometry(0.008, 6, 6));
  const earGeo = track(new THREE.SphereGeometry(0.011, 6, 6));

  // Joint spheres prevent gaps when rotating limbs
  const jointSmGeo = track(new THREE.SphereGeometry(0.021, 8, 8));
  const jointMdGeo = track(new THREE.SphereGeometry(0.026, 8, 8));

  // Limbs scaled for realistic 1:1.75m proportions within 0.50 height
  // Legs: hip y = 0.255; thigh = 0.125; shin = 0.118; ankle offset to sole = 0.012 => total 0.255!
  const thighGeo = track(createLimbGeo(0.036, 0.027, 0.125));
  const shinGeo = track(createLimbGeo(0.027, 0.020, 0.118));
  const shoeGeo = track(createShoeGeo());
  const upperArmGeo = track(createLimbGeo(0.024, 0.019, 0.095));
  const forearmGeo = track(createLimbGeo(0.019, 0.015, 0.088));
  const handGeo = track(new THREE.SphereGeometry(0.016, 7, 7));
  handGeo.scale(0.78, 1.15, 0.65);

  // Hairstyles
  const afroGeo = track(new THREE.SphereGeometry(0.068, 12, 10));
  const fadeCapGeo = track(new THREE.SphereGeometry(0.060, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58));
  const bobHairGeo = track(new THREE.CylinderGeometry(0.058, 0.072, 0.11, 12));
  const ponyTailGeo = track(new THREE.CapsuleGeometry(0.02, 0.055, 4, 8));
  const capBrimGeo = track(new THREE.CylinderGeometry(0.06, 0.062, 0.02, 12, 1, false, -Math.PI * 0.45, Math.PI * 0.9));
  const scarfGeo = track(new THREE.SphereGeometry(0.069, 12, 10));
  const bagGeo = track(new THREE.BoxGeometry(0.058, 0.072, 0.028));
  const backpackGeo = track(new THREE.BoxGeometry(0.09, 0.11, 0.048));
  const shadowGeo = track(new THREE.PlaneGeometry(0.28, 0.24));
  shadowGeo.rotateX(-Math.PI / 2);

  // Authentic skin tones (rich East African / Kenyan + cosmopolitan diversity)
  const skinColors = ['#4a2d1b', '#5d3a24', '#6e472d', '#825737', '#9c6c46', '#b88860', '#d8b290'];
  const hairColors = ['#181412', '#231b17', '#33241c', '#453024'];
  const shirtColors = [
    '#2a4d69', '#8c3b32', '#3f6a4f', '#d9cbb6', '#e6dfd3', '#b87d32',
    '#4c4063', '#2c3e50', '#c95f36', '#5c7c8a', '#6d3948', '#223344',
  ];
  const pantColors = ['#232a33', '#364454', '#4d4740', '#2c2927', '#3b4a3e', '#59534c'];
  const shoeColors = ['#1e1b18', '#422c1d', '#eae5dc', '#2d333b'];
  const accentBagColors = ['#4b3222', '#232830', '#8b3a2b', '#3a5a40', '#a67b3d'];

  const matCache = new Map<string, THREE.Material>();
  const getClothMat = (hex: string) => {
    const k = `cloth_${hex}`;
    let m = matCache.get(k);
    if (!m) {
      m = track(
        new THREE.MeshPhysicalMaterial({
          color: hex,
          roughness: 0.89,
          metalness: 0.0,
          sheen: 0.35,
          sheenRoughness: 0.72,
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
          roughness: 0.64,
          metalness: 0.02,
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
          metalness: 0.04,
        }),
      );
      matCache.set(k, m);
    }
    return m;
  };

  const eyeMat = track(new THREE.MeshStandardMaterial({ color: '#14110f', roughness: 0.2 }));
  const kitengeMats = [0, 1, 2].map((i) => {
    const tex = track(createKitengeTexture(i));
    tex.anisotropy = maxAnisotropy;
    return track(
      new THREE.MeshPhysicalMaterial({
        map: tex,
        roughness: 0.86,
        metalness: 0.0,
        sheen: 0.4,
        sheenRoughness: 0.68,
      }),
    );
  });

  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  // Deterministic pseudo-random per variantIndex so crowd is varied & crisp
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

    const isFemale = r1 > 0.46;
    const hasSkirt = isFemale && r2 > 0.52;
    const useKitenge = isFemale && r3 > 0.68;

    const skinMat = getSkinMat(skinColors[Math.floor(r2 * skinColors.length) % skinColors.length]);
    const hairMat = getHairMat(hairColors[Math.floor(r4 * hairColors.length) % hairColors.length]);
    const shirtMat = useKitenge
      ? kitengeMats[variantIndex % kitengeMats.length]
      : getClothMat(shirtColors[(variantIndex * 3 + Math.floor(r5 * 4)) % shirtColors.length]);
    const pantMat = useKitenge
      ? kitengeMats[(variantIndex + 1) % kitengeMats.length]
      : getClothMat(pantColors[(variantIndex * 2 + Math.floor(r6 * 3)) % pantColors.length]);
    const shoeMat = getClothMat(shoeColors[variantIndex % shoeColors.length]);
    const bagMat = getClothMat(accentBagColors[variantIndex % accentBagColors.length]);

    const heightScale = 0.9 + r5 * 0.19; // natural adult range 0.45..0.55 units
    const buildX = 0.93 + r6 * 0.14;
    const hipBaseY = 0.277; // exact height so shoe sole rests flush at y = 0.000!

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
      const skirt = new THREE.Mesh(skirtGeo, pantMat);
      skirt.castShadow = castShadow;
      hips.add(skirt);
    }

    const spine = new THREE.Group();
    spine.position.y = 0.025;
    hips.add(spine);

    const torso = new THREE.Mesh(isFemale ? torsoFemaleGeo : torsoMaleGeo, shirtMat);
    torso.scale.set(1, 0.2, 1); // torso geo height is ~0.97 -> 0.194 units tall
    torso.castShadow = castShadow;
    spine.add(torso);

    // Optional backpack on ~24% of pedestrians
    if (r4 > 0.76) {
      const pack = new THREE.Mesh(backpackGeo, bagMat);
      pack.position.set(0, 0.105, -0.075);
      pack.castShadow = castShadow;
      spine.add(pack);
      detailNodes.push(pack);
    }

    // Neck + sculpted head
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

    // Subtle facial features (+Z is forward!)
    const nose = new THREE.Mesh(noseGeo, skinMat);
    nose.position.set(0, -0.006, 0.059);
    const lEye = new THREE.Mesh(eyeGeo, eyeMat);
    lEye.position.set(-0.019, 0.012, 0.052);
    const rEye = new THREE.Mesh(eyeGeo, eyeMat);
    rEye.position.set(0.019, 0.012, 0.052);
    const lEar = new THREE.Mesh(earGeo, skinMat);
    lEar.position.set(-0.056, 0.004, -0.004);
    const rEar = new THREE.Mesh(earGeo, skinMat);
    rEar.position.set(0.056, 0.004, -0.004);
    head.add(nose, lEye, rEye, lEar, rEar);
    detailNodes.push(nose, lEye, rEye, lEar, rEar);

    // Varied authentic hairstyles
    const styleRoll = variantIndex % 7;
    if (isFemale && styleRoll === 0) {
      const scarf = new THREE.Mesh(scarfGeo, getClothMat(shirtColors[(variantIndex + 2) % shirtColors.length]));
      scarf.position.set(0, 0.012, -0.006);
      head.add(scarf);
    } else if (isFemale && styleRoll === 1) {
      const bob = new THREE.Mesh(bobHairGeo, hairMat);
      bob.position.set(0, 0.018, -0.012);
      const top = new THREE.Mesh(fadeCapGeo, hairMat);
      top.position.set(0, 0.025, -0.004);
      head.add(bob, top);
    } else if (isFemale && styleRoll === 2) {
      const afro = new THREE.Mesh(afroGeo, hairMat);
      afro.scale.set(1.06, 1.0, 1.08);
      afro.position.set(0, 0.028, -0.01);
      head.add(afro);
    } else if (isFemale && styleRoll === 3) {
      const cap = new THREE.Mesh(fadeCapGeo, hairMat);
      cap.position.set(0, 0.022, -0.004);
      const pony = new THREE.Mesh(ponyTailGeo, hairMat);
      pony.rotation.x = 0.55;
      pony.position.set(0, -0.015, -0.068);
      head.add(cap, pony);
    } else if (!isFemale && styleRoll === 4) {
      const cap = new THREE.Mesh(fadeCapGeo, getClothMat(pantColors[variantIndex % pantColors.length]));
      cap.position.set(0, 0.026, 0);
      const brim = new THREE.Mesh(capBrimGeo, getClothMat(pantColors[variantIndex % pantColors.length]));
      brim.position.set(0, 0.028, 0.028);
      brim.rotation.x = 0.14;
      head.add(cap, brim);
    } else if (styleRoll === 5) {
      const afro = new THREE.Mesh(afroGeo, hairMat);
      afro.scale.set(0.95, 0.85, 0.96);
      afro.position.set(0, 0.028, -0.005);
      head.add(afro);
    } else {
      const fade = new THREE.Mesh(fadeCapGeo, hairMat);
      fade.position.set(0, 0.022, -0.004);
      head.add(fade);
    }

    // Shoulders -> elbows -> hands
    const shX = isFemale ? 0.106 : 0.122;
    const makeArm = (side: -1 | 1) => {
      const sh = new THREE.Group();
      sh.position.set(side * shX, 0.165, 0);
      spine.add(sh);
      sh.add(new THREE.Mesh(jointSmGeo, shirtMat));
      const ua = new THREE.Mesh(upperArmGeo, shirtMat);
      ua.castShadow = castShadow;
      sh.add(ua);

      const el = new THREE.Group();
      el.position.y = -0.095;
      sh.add(el);
      el.add(new THREE.Mesh(jointSmGeo, r3 > 0.45 ? skinMat : shirtMat));
      const fa = new THREE.Mesh(forearmGeo, r3 > 0.45 ? skinMat : shirtMat);
      fa.castShadow = castShadow;
      el.add(fa);

      const hand = new THREE.Mesh(handGeo, skinMat);
      hand.position.y = -0.094;
      el.add(hand);

      // Carry handbag / briefcase on one hand for ~28% of commuters
      if (side === 1 && r4 <= 0.76 && r4 > 0.48) {
        const bag = new THREE.Mesh(bagGeo, bagMat);
        bag.position.set(0.014, -0.145, 0.005);
        el.add(bag);
        detailNodes.push(bag);
      }

      return { sh, el };
    };

    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);

    // Hips -> knees -> ankles -> contoured shoes
    const hipX = isFemale ? 0.055 : 0.052;
    const legMat = hasSkirt ? skinMat : pantMat;
    const makeLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * hipX, -0.012, 0);
      hips.add(hip);
      hip.add(new THREE.Mesh(jointMdGeo, pantMat));
      const th = new THREE.Mesh(thighGeo, hasSkirt ? pantMat : legMat);
      th.castShadow = castShadow;
      hip.add(th);

      const knee = new THREE.Group();
      knee.position.y = -0.125;
      hip.add(knee);
      knee.add(new THREE.Mesh(jointSmGeo, legMat));
      const sh = new THREE.Mesh(shinGeo, legMat);
      sh.castShadow = castShadow;
      knee.add(sh);

      const ankle = new THREE.Group();
      ankle.position.y = -0.118;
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
      strideAmp: 0.44 + r3 * 0.14,
      armSwingAmp: 0.36 + r2 * 0.16,
      forwardLean: 0.04 + r5 * 0.04,
      headYawSeed: variantIndex * 1.91,
      walkSpeedMult: 0.85 + r6 * 0.32,
      hasSkirt,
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
 * and full articulated human walking gait (walkBlend = 1).
 */
export function updateHumanAnimation(
  rig: HumanRig,
  walkBlend: number,
  walkPhase: number,
  idleTime: number,
) {
  const b = Math.max(0, Math.min(1, walkBlend));
  const invB = 1 - b;

  // Walking kinematics
  const sinP = Math.sin(walkPhase);
  const cosP = Math.cos(walkPhase);

  const lLegSwing = sinP * rig.strideAmp;
  const rLegSwing = -sinP * rig.strideAmp;

  // Realistic knee bends strictly backward (+X) mostly during forward swing recovery!
  const lKneeWalk = Math.max(0, cosP) * 0.62 + 0.06;
  const rKneeWalk = Math.max(0, -cosP) * 0.62 + 0.06;

  // Subtle heel-to-toe ankle articulation
  const lAnkleWalk = -Math.sin(walkPhase + 0.5) * 0.22;
  const rAnkleWalk = Math.sin(walkPhase + 0.5) * 0.22;

  // Opposite arm swing with natural slight elbow bend
  const lArmWalk = -sinP * rig.armSwingAmp;
  const rArmWalk = sinP * rig.armSwingAmp;
  const lElbowWalk = -0.22 - Math.max(0, sinP) * 0.35;
  const rElbowWalk = -0.22 - Math.max(0, -sinP) * 0.35;

  // Double-frequency vertical center-of-mass bounce + subtle hip sway & spine counter-twist
  const hipBounce = Math.abs(sinP) * 0.015;
  const hipRoll = cosP * 0.048;
  const hipYaw = sinP * 0.085;
  const spineTwist = -sinP * 0.105;

  // Natural breathing & weight-shift idle pose
  const breath = Math.sin(idleTime * 1.85 + rig.headYawSeed);
  const weightShift = Math.sin(idleTime * 0.72 + rig.headYawSeed * 0.5);
  const lookGlance = Math.sin(idleTime * 0.62 + rig.headYawSeed) * Math.sin(idleTime * 0.27 + rig.headYawSeed * 0.3);

  // Blended bone poses
  rig.hips.position.y = rig.hipBaseY + hipBounce * b + breath * 0.002 * invB;
  rig.hips.rotation.z = hipRoll * b + weightShift * 0.032 * invB;
  rig.hips.rotation.y = hipYaw * b;

  rig.spine.rotation.x = rig.forwardLean * b + breath * 0.014 * invB;
  rig.spine.rotation.y = spineTwist * b;
  rig.spine.rotation.z = -hipRoll * 0.5 * b - weightShift * 0.025 * invB;

  rig.head.rotation.y = -spineTwist * 0.6 * b + lookGlance * (0.14 * b + 0.42 * invB);
  rig.head.rotation.x = -0.02 * b + Math.sin(idleTime * 1.1 + rig.headYawSeed) * 0.035 * invB;

  rig.leftHip.rotation.x = -lLegSwing * b + 0.01 * invB;
  rig.rightHip.rotation.x = -rLegSwing * b - 0.015 * invB;

  rig.leftKnee.rotation.x = lKneeWalk * b + 0.03 * invB;
  rig.rightKnee.rotation.x = rKneeWalk * b + 0.05 * invB;

  rig.leftAnkle.rotation.x = lAnkleWalk * b;
  rig.rightAnkle.rotation.x = rAnkleWalk * b;

  rig.leftShoulder.rotation.x = -lArmWalk * b + breath * 0.015 * invB;
  rig.leftShoulder.rotation.z = 0.075 + 0.02 * invB;
  rig.leftElbow.rotation.x = lElbowWalk * b - 0.14 * invB;

  rig.rightShoulder.rotation.x = -rArmWalk * b - breath * 0.015 * invB;
  rig.rightShoulder.rotation.z = -0.075 - 0.02 * invB;
  rig.rightElbow.rotation.x = rElbowWalk * b - 0.14 * invB;

  // Keep shadow subtly grounded & responsive to stride width
  rig.shadowMesh.scale.set(1 + b * 0.12, 1, 1 + Math.abs(sinP) * b * 0.25);
}
