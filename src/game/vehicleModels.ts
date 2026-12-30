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
// Procedural textures (zero external dependencies)
// ---------------------------------------------------------------------------

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(22, 18, 15, 0.56)');
  grad.addColorStop(0.55, 'rgba(22, 18, 15, 0.30)');
  grad.addColorStop(0.85, 'rgba(22, 18, 15, 0.08)');
  grad.addColorStop(1, 'rgba(22, 18, 15, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createMatatuLiveryTexture(variant: number): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const palettes = [
    { base: '#f0ece2', band1: '#df9124', band2: '#1a7070', accent: '#c03227', name: 'ROUTE 111' },
    { base: '#ede6d8', band1: '#354994', band2: '#e2b224', accent: '#cf482d', name: 'NGANYA 23' },
    { base: '#e9efe8', band1: '#236e42', band2: '#e6ae27', accent: '#1d2226', name: 'CBD EXPRESS' },
  ];
  const p = palettes[variant % palettes.length];

  ctx.fillStyle = p.base;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#e5af24';
  ctx.fillRect(0, h * 0.56, w, h * 0.14);

  ctx.fillStyle = p.band1;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.72);
  ctx.lineTo(w * 0.58, h * 0.72);
  ctx.lineTo(w * 0.44, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = p.band2;
  ctx.beginPath();
  ctx.moveTo(w * 0.46, h * 0.72);
  ctx.lineTo(w, h * 0.72);
  ctx.lineTo(w, h);
  ctx.lineTo(w * 0.34, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = p.accent;
  ctx.beginPath();
  ctx.moveTo(w * 0.62, h * 0.56);
  ctx.lineTo(w * 0.76, h * 0.56);
  ctx.lineTo(w * 0.60, h);
  ctx.lineTo(w * 0.46, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1b1613';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(p.name, w * 0.5, h * 0.665);

  ctx.strokeStyle = '#1b1613';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.56);
  ctx.lineTo(w, h * 0.56);
  ctx.moveTo(0, h * 0.70);
  ctx.lineTo(w, h * 0.70);
  ctx.moveTo(w * 0.62, h * 0.16);
  ctx.lineTo(w * 0.62, h * 0.96);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBusLiveryTexture(variant: number): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const schemes = [
    { top: '#eeeae0', lower: '#21684b', stripe: '#eab01e', label: 'CITY HOPPA' },
    { top: '#eceae4', lower: '#224e7d', stripe: '#df592a', label: 'METRO LINE' },
    { top: '#efe9dd', lower: '#b84f2b', stripe: '#22364a', label: 'KING TRANSIT' },
  ];
  const s = schemes[variant % schemes.length];
  ctx.fillStyle = s.top;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = s.lower;
  ctx.fillRect(0, h * 0.58, w, h * 0.42);
  ctx.fillStyle = s.stripe;
  ctx.fillRect(0, h * 0.52, w, h * 0.08);
  ctx.strokeStyle = '#1b1613';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.52);
  ctx.lineTo(w, h * 0.52);
  ctx.moveTo(0, h * 0.60);
  ctx.lineTo(w, h * 0.60);
  ctx.stroke();
  ctx.fillStyle = '#fffaf0';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(s.label, w * 0.5, h * 0.80);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createAmbulanceLiveryTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f2efe8';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#c82b23';
  ctx.fillRect(0, h * 0.60, w, h * 0.14);
  ctx.fillStyle = '#c82b23';
  ctx.fillRect(w * 0.45, h * 0.22, w * 0.07, h * 0.29);
  ctx.fillRect(w * 0.39, h * 0.31, w * 0.19, h * 0.11);
  ctx.strokeStyle = '#1b1613';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(w * 0.45, h * 0.22, w * 0.07, h * 0.29);
  ctx.beginPath();
  ctx.moveTo(0, h * 0.60);
  ctx.lineTo(w, h * 0.60);
  ctx.moveTo(0, h * 0.74);
  ctx.lineTo(w, h * 0.74);
  ctx.stroke();
  ctx.fillStyle = '#1d324d';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('AMBULANCE', w * 0.5, h * 0.89);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPoliceLiveryTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f0ede6';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1e3556';
  ctx.fillRect(0, h * 0.52, w, h * 0.22);
  ctx.fillStyle = '#e5a41e';
  ctx.fillRect(0, h * 0.74, w, h * 0.05);
  ctx.strokeStyle = '#1b1613';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.52);
  ctx.lineTo(w, h * 0.52);
  ctx.moveTo(0, h * 0.79);
  ctx.lineTo(w, h * 0.79);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('POLICE', w * 0.5, h * 0.67);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Extrude helper: build side-profiled curved body centered on X, facing +Z
// Profile coords: x_prof = forward (+Z), y_prof = height (+Y)
// ---------------------------------------------------------------------------

function createExtrudedProfile(
  shape: THREE.Shape,
  width: number,
  bevelSize: number,
  bevelThickness: number,
  bevelSegments = 2,
  curveSegments = 8,
): THREE.BufferGeometry {
  const coreDepth = Math.max(0.02, width - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelSegments,
    steps: 1,
    bevelSize,
    bevelThickness,
    curveSegments,
  });
  geo.translate(0, 0, -coreDepth / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createRoundedTireGeometry(radius: number, width: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const inner = radius * 0.58;
  const shoulder = radius * 0.96;
  const bevel = hw * 0.22;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(inner, -hw * 0.94),
    new THREE.Vector2(shoulder, -hw),
    new THREE.Vector2(radius, -hw + bevel),
    new THREE.Vector2(radius, hw - bevel),
    new THREE.Vector2(shoulder, hw),
    new THREE.Vector2(inner, hw * 0.94),
    new THREE.Vector2(inner, -hw * 0.94),
  ];
  const geo = new THREE.LatheGeometry(pts, 16);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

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

  // Crisp signature ligne-claire dark-ink outlines matching the reference cars!
  const inkMat = track(
    new THREE.LineBasicMaterial({
      color: '#1b1613',
      transparent: true,
      opacity: 0.88,
    }),
  );
  const inkSoftMat = track(
    new THREE.LineBasicMaterial({
      color: '#1b1613',
      transparent: true,
      opacity: 0.52,
    }),
  );

  // Illustrated satin-matte automotive materials (matching the clean painted look in reference!)
  const tireMat = track(
    new THREE.MeshStandardMaterial({
      color: '#221f1c',
      roughness: 0.92,
      metalness: 0.04,
    }),
  );
  const rimMat = track(
    new THREE.MeshStandardMaterial({
      color: '#d8d5ce',
      roughness: 0.34,
      metalness: 0.38,
    }),
  );
  const hubMat = track(
    new THREE.MeshStandardMaterial({
      color: '#3c3935',
      roughness: 0.52,
      metalness: 0.28,
    }),
  );
  const wheelWellMat = track(
    new THREE.MeshStandardMaterial({
      color: '#161413',
      roughness: 0.95,
      metalness: 0.02,
    }),
  );
  const blackTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: '#1f2023',
      roughness: 0.68,
      metalness: 0.1,
    }),
  );
  const blackRoofMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#1c1e22',
      roughness: 0.58,
      metalness: 0.08,
      clearcoat: 0.22,
      clearcoatRoughness: 0.38,
    }),
  );
  const softTopTanMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#6b645c',
      roughness: 0.88,
      metalness: 0.0,
      sheen: 0.3,
    }),
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#dcdad4',
      roughness: 0.24,
      metalness: 0.72,
    }),
  );
  const grilleMat = track(
    new THREE.MeshStandardMaterial({
      color: '#19191b',
      roughness: 0.76,
      metalness: 0.18,
    }),
  );
  const plateMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ece8de',
      roughness: 0.65,
      metalness: 0.04,
    }),
  );
  const plateYellowMat = track(
    new THREE.MeshStandardMaterial({
      color: '#e5b024',
      roughness: 0.58,
      metalness: 0.04,
    }),
  );
  // Crisp matte-satin charcoal-slate window glass (matches the reference screenshot's clean dark cabins!)
  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#2d353e',
      roughness: 0.28,
      metalness: 0.1,
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.9,
    }),
  );
  const glassLightMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#46525e',
      roughness: 0.3,
      metalness: 0.08,
      clearcoat: 0.4,
      clearcoatRoughness: 0.24,
    }),
  );
  const woodCargoMat = track(
    new THREE.MeshStandardMaterial({
      color: '#8c6239',
      roughness: 0.86,
      metalness: 0.02,
    }),
  );
  const tarpMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#45614d',
      roughness: 0.88,
      metalness: 0.0,
      sheen: 0.3,
    }),
  );
  const bikeFrameMat = track(
    new THREE.MeshStandardMaterial({
      color: '#25292d',
      roughness: 0.48,
      metalness: 0.45,
    }),
  );
  const riderHelmetMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#be2d25',
      roughness: 0.38,
      metalness: 0.1,
      clearcoat: 0.45,
    }),
  );
  const riderVestMat = track(
    new THREE.MeshStandardMaterial({
      color: '#d4df34',
      roughness: 0.78,
      metalness: 0.02,
    }),
  );
  const riderPantsMat = track(
    new THREE.MeshStandardMaterial({
      color: '#2b3644',
      roughness: 0.88,
      metalness: 0.02,
    }),
  );

  // Livery materials (Kenyan matatus, city buses, emergency)
  const matatuLiveryMats = [0, 1, 2].map((v) => {
    const tex = track(createMatatuLiveryTexture(v));
    tex.anisotropy = maxAnisotropy;
    return track(
      new THREE.MeshPhysicalMaterial({
        map: tex,
        roughness: 0.56,
        metalness: 0.06,
        clearcoat: 0.24,
        clearcoatRoughness: 0.32,
      }),
    );
  });
  const busLiveryMats = [0, 1, 2].map((v) => {
    const tex = track(createBusLiveryTexture(v));
    tex.anisotropy = maxAnisotropy;
    return track(
      new THREE.MeshPhysicalMaterial({
        map: tex,
        roughness: 0.58,
        metalness: 0.06,
        clearcoat: 0.2,
        clearcoatRoughness: 0.34,
      }),
    );
  });
  const ambulanceTex = track(createAmbulanceLiveryTexture());
  ambulanceTex.anisotropy = maxAnisotropy;
  const ambulanceSideMat = track(
    new THREE.MeshPhysicalMaterial({
      map: ambulanceTex,
      roughness: 0.54,
      metalness: 0.05,
      clearcoat: 0.25,
    }),
  );
  const policeTex = track(createPoliceLiveryTexture());
  policeTex.anisotropy = maxAnisotropy;
  const policeSideMat = track(
    new THREE.MeshPhysicalMaterial({
      map: policeTex,
      roughness: 0.54,
      metalness: 0.06,
      clearcoat: 0.25,
    }),
  );

  // Exact European/Kenyan illustrated car paint palette from the reference screenshot!
  const carColors = [
    '#eceae4', // crisp pearl white
    '#b8bdc2', // cool ice silver
    '#707274', // concrete slate grey
    '#b82224', // vivid crimson sport red
    '#6e1e22', // deep burgundy
    '#a8703f', // classic copper tan
    '#dfa92a', // golden mustard yellow
    '#234a2d', // British racing forest green
    '#222529', // satin obsidian black
    '#2c4663', // slate navy blue
    '#a45e30', // warm terracotta bronze
  ];
  const suvColors = ['#eeece6', '#234a2d', '#73706b', '#6d1f23', '#a66b3c', '#23262b', '#c6c9cc'];
  const vanColors = ['#eeece6', '#21472c', '#c8c5bc', '#2e4e6e'];
  const truckCabColors = ['#eeece6', '#25527c', '#b53528', '#d48720'];
  const bikeColors = ['#b52520', '#1f4f85', '#25282c', '#1e6945'];

  const paintMatCache = new Map<string, THREE.MeshPhysicalMaterial>();
  const getPaintMat = (hex: string): THREE.MeshPhysicalMaterial => {
    let m = paintMatCache.get(hex);
    if (!m) {
      m = track(
        new THREE.MeshPhysicalMaterial({
          color: hex,
          roughness: 0.58,
          metalness: 0.09,
          clearcoat: 0.24,
          clearcoatRoughness: 0.36,
          envMapIntensity: 0.85,
        }),
      );
      paintMatCache.set(hex, m);
    }
    return m;
  };

  // Shared wheel & detail geometries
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
  const rimDiscGeo = track(new THREE.CylinderGeometry(1, 1, 1, 14));
  rimDiscGeo.rotateZ(Math.PI / 2);
  const spokeGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const mirrorGeo = track(new THREE.BoxGeometry(0.055, 0.032, 0.044));
  const unitBoxGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const unitCylGeo = track(new THREE.CylinderGeometry(1, 1, 1, 10));
  const shadowPlaneGeo = track(new THREE.PlaneGeometry(1, 1));
  shadowPlaneGeo.rotateX(-Math.PI / 2);

  // Crisp ink outline helper (key to matching the reference screenshot!)
  const addInk = (mesh: THREE.Mesh, threshold = 22, soft = false) => {
    const eGeo = track(new THREE.EdgesGeometry(mesh.geometry, threshold));
    const lines = new THREE.LineSegments(eGeo, soft ? inkSoftMat : inkMat);
    mesh.add(lines);
  };

  // Build crisp illustrated wheel with rounded rubber tire, dark rim lip, silver alloy face & 5 spokes
  const buildWheel = (radius: number, width: number, isDouble = false, isSpokedBike = false): THREE.Group => {
    const wheel = new THREE.Group();
    const tireGeo = getTireGeo(radius, width);

    if (isDouble) {
      [-width * 0.54, width * 0.54].forEach((ox) => {
        const t = new THREE.Mesh(tireGeo, tireMat);
        addInk(t, 28, true);
        t.position.x = ox;
        wheel.add(t);
      });
    } else {
      const t = new THREE.Mesh(tireGeo, tireMat);
      addInk(t, 28, true);
      wheel.add(t);
    }

    const rScale = radius * 0.62;
    const innerRim = new THREE.Mesh(rimDiscGeo, wheelWellMat);
    innerRim.scale.set(width * (isDouble ? 1.52 : 0.78), rScale * 1.04, rScale * 1.04);
    wheel.add(innerRim);

    const spokeCount = isSpokedBike ? 6 : 5;
    for (let s = 0; s < spokeCount; s++) {
      const a = (s / spokeCount) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, isSpokedBike ? chromeMat : rimMat);
      spoke.scale.set(width * (isDouble ? 1.58 : 0.90), radius * 0.16, rScale * 1.72);
      spoke.rotation.x = a;
      wheel.add(spoke);
    }

    // Crisp rim outer ring
    const ringGeo = track(new THREE.TorusGeometry(rScale * 0.95, radius * 0.06, 6, 14));
    ringGeo.rotateY(Math.PI / 2);
    [-1, 1].forEach((side) => {
      if (isSpokedBike) return;
      const ring = new THREE.Mesh(ringGeo, rimMat);
      ring.position.x = side * width * (isDouble ? 0.78 : 0.44);
      wheel.add(ring);
    });

    const hub = new THREE.Mesh(rimDiscGeo, hubMat);
    hub.scale.set(width * (isDouble ? 1.66 : 0.98), radius * 0.22, radius * 0.22);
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

  const addBoxDetail = (
    parent: THREE.Group,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    withInk = true,
  ) => {
    const m = new THREE.Mesh(unitBoxGeo, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    if (withInk) addInk(m, 25);
    parent.add(m);
    return m;
  };

  // Exhaust tips peeking cleanly out under rear bumper
  const addExhaustTips = (body: THREE.Group, y: number, z: number, dual: boolean, spread = 0.14) => {
    const xs = dual ? [-spread, spread] : [spread];
    xs.forEach((ex) => {
      const tip = new THREE.Mesh(unitCylGeo, chromeMat);
      tip.rotation.x = Math.PI / 2;
      tip.scale.set(0.02, 0.05, 0.02);
      tip.position.set(ex, y, z);
      body.add(tip);
    });
  };

  const addPairedLights = (
    body: THREE.Group,
    x: number,
    y: number,
    zFront: number,
    zRear: number,
    w: number,
    h: number,
    hlMat: THREE.MeshStandardMaterial,
    tlMat: THREE.MeshStandardMaterial,
    roundFront = false,
  ) => {
    [-1, 1].forEach((side) => {
      if (roundFront) {
        [-0.032, 0.032].forEach((off) => {
          const r = new THREE.Mesh(unitCylGeo, hlMat);
          r.rotation.x = Math.PI / 2;
          r.scale.set(h * 0.48, 0.022, h * 0.48);
          r.position.set(side * x + off, y, zFront);
          body.add(r);
        });
      } else {
        addBoxDetail(body, w, h, 0.024, hlMat, side * x, y, zFront, true);
      }
      addBoxDetail(body, w * 1.12, h * 0.95, 0.026, tlMat, side * x, y + 0.014, zRear, true);
    });
  };

  const addVerticalSlatsGrille = (body: THREE.Group, w: number, h: number, y: number, z: number, slats = 7) => {
    addBoxDetail(body, w, h, 0.025, grilleMat, 0, y, z, true);
    for (let i = 0; i < slats; i++) {
      const sx = -w * 0.42 + (i / (slats - 1)) * w * 0.84;
      const bar = new THREE.Mesh(unitBoxGeo, chromeMat);
      bar.scale.set(0.012, h * 0.82, 0.028);
      bar.position.set(sx, y, z + 0.002);
      body.add(bar);
    }
  };

  const addSideMirrors = (
    body: THREE.Group,
    detailNodes: THREE.Object3D[],
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
  ) => {
    [-1, 1].forEach((side) => {
      const m = new THREE.Mesh(mirrorGeo, mat);
      m.position.set(side * x, y, z);
      addInk(m, 25);
      body.add(m);
      detailNodes.push(m);
    });
  };

  const addWheelArchFlare = (body: THREE.Group, x: number, y: number, z: number, r: number, mat: THREE.Material) => {
    const well = new THREE.Mesh(rimDiscGeo, wheelWellMat);
    well.scale.set(0.06, r * 1.04, r * 1.04);
    well.position.set(x * 0.92, y, z);
    body.add(well);

    const archGeo = track(new THREE.TorusGeometry(r * 1.12, 0.022, 6, 12, Math.PI));
    archGeo.rotateY(Math.PI / 2);
    const arch = new THREE.Mesh(archGeo, mat);
    arch.position.set(x, y, z);
    addInk(arch, 32, true);
    body.add(arch);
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
        color: '#faf6e8',
        emissive: '#ffe4a3',
        emissiveIntensity: 0.2,
        roughness: 0.22,
        metalness: 0.12,
      }),
    );
    const taillightMat = track(
      new THREE.MeshStandardMaterial({
        color: '#bd221c',
        emissive: '#e53935',
        emissiveIntensity: 0.42,
        roughness: 0.26,
        metalness: 0.1,
      }),
    );

    let emergencyRedMat: THREE.MeshStandardMaterial | undefined;
    let emergencyBlueMat: THREE.MeshStandardMaterial | undefined;
    let wheelRadius = 0.095;
    let halfLength = 0.62;
    let halfWidth = 0.28;
    let baseSpeed = 0.62;
    let isEmergency = false;
    let shadowMesh: THREE.Mesh;

    if (kind === 'sedan') {
      // Cycles through the EXACT 4 crisp car silhouettes from the user's screenshot!
      const subStyle = variantIndex % 4; // 0: hatchback, 1: classic coupe w/ spoiler, 2: fastback sedan, 3: wagon/estate
      const colorHex = carColors[(variantIndex * 3) % carColors.length];
      const paint = getPaintMat(colorHex);
      const twoToneRoof = subStyle === 0 || subStyle === 2 || (subStyle === 3 && variantIndex % 2 === 0);
      const roofMat = twoToneRoof ? blackRoofMat : subStyle === 1 && variantIndex % 3 === 0 ? softTopTanMat : paint;

      wheelRadius = 0.092;
      baseSpeed = subStyle === 1 ? 0.72 : 0.66;

      if (subStyle === 0) {
        // Two-tone sporty hatchback (white/grey w/ black roof & trapezoid grille from reference!)
        halfLength = 0.56;
        halfWidth = 0.285;
        const s = new THREE.Shape();
        s.moveTo(-0.52, 0.105);
        s.lineTo(0.51, 0.105);
        s.lineTo(0.56, 0.17);
        s.lineTo(0.52, 0.245);
        s.lineTo(0.32, 0.28);
        s.lineTo(0.14, 0.425);
        s.lineTo(-0.34, 0.435); // upright hatchback crown
        s.lineTo(-0.51, 0.285); // sloped hatch glass
        s.lineTo(-0.56, 0.19);
        s.closePath();

        const bodyGeo = track(createExtrudedProfile(s, 0.56, 0.014, 0.022, 2, 6));
        const body = new THREE.Mesh(bodyGeo, paint);
        body.castShadow = castShadow;
        body.receiveShadow = true;
        addInk(body, 20);
        bodyPivot.add(body);

        // Crisp dark window band + pillars
        const gs = new THREE.Shape();
        gs.moveTo(-0.47, 0.295);
        gs.lineTo(0.285, 0.29);
        gs.lineTo(0.135, 0.408);
        gs.lineTo(-0.325, 0.415);
        gs.closePath();
        const gGeo = track(createExtrudedProfile(gs, 0.538, 0.004, 0.008, 1, 6));
        const glass = new THREE.Mesh(gGeo, glassMat);
        addInk(glass, 22);
        bodyPivot.add(glass);

        // Separate crisp contrasting black roof cap (signature screenshot look!)
        addBoxDetail(bodyPivot, 0.47, 0.028, 0.49, roofMat, 0, 0.432, -0.095, true);
        // Body-colored B-pillar
        addBoxDetail(bodyPivot, 0.548, 0.125, 0.036, blackTrimMat, 0, 0.35, -0.08, false);
        // Sporty black center hood stripe on every other hatchback
        if (variantIndex % 2 === 1) {
          addBoxDetail(bodyPivot, 0.25, 0.012, 0.24, blackTrimMat, 0, 0.272, 0.39, true);
        }

        // Bold trapezoid front intake & lower bumper lip
        addBoxDetail(bodyPivot, 0.28, 0.055, 0.028, grilleMat, 0, 0.145, 0.556, true);
        addBoxDetail(bodyPivot, 0.20, 0.032, 0.026, grilleMat, 0, 0.205, 0.542, true);
        // Rear black lower diffuser + dual exhaust tips + plate bay
        addBoxDetail(bodyPivot, 0.42, 0.042, 0.025, blackTrimMat, 0, 0.125, -0.555, true);
        addBoxDetail(bodyPivot, 0.15, 0.036, 0.018, plateMat, 0, 0.20, -0.558, true);
        addExhaustTips(bodyPivot, 0.115, -0.568, true, 0.13);

        addPairedLights(bodyPivot, 0.205, 0.215, 0.542, -0.548, 0.115, 0.042, headlightMat, taillightMat);
        addSideMirrors(bodyPivot, detailNodes, 0.295, 0.30, 0.18, roofMat);

        [-0.265, 0.265].forEach((sx) => {
          addWheelArchFlare(bodyPivot, sx, wheelRadius + 0.01, 0.34, wheelRadius, blackTrimMat);
          addWheelArchFlare(bodyPivot, sx, wheelRadius + 0.01, -0.34, wheelRadius, blackTrimMat);
        });
        addAxleWheel(group, allWheels, frontSteerPivots, -0.248, wheelRadius, 0.34, wheelRadius, 0.072, true);
        addAxleWheel(group, allWheels, frontSteerPivots, 0.248, wheelRadius, 0.34, wheelRadius, 0.072, true);
        addAxleWheel(group, allWheels, frontSteerPivots, -0.248, wheelRadius, -0.34, wheelRadius, 0.072, false);
        addAxleWheel(group, allWheels, frontSteerPivots, 0.248, wheelRadius, -0.34, wheelRadius, 0.072, false);
        shadowMesh = addShadow(group, 0.72, 1.30);
      } else if (subStyle === 1) {
        // Classic boxed sports coupe (red/tan/silver w/ hood stripe, wing spoiler & quad round lights from reference!)
        halfLength = 0.62;
        halfWidth = 0.275;
        const s = new THREE.Shape();
        s.moveTo(-0.59, 0.105);
        s.lineTo(0.59, 0.105);
        s.lineTo(0.62, 0.18);
        s.lineTo(0.59, 0.235);
        s.lineTo(0.24, 0.255); // long flat classic hood
        s.lineTo(0.10, 0.40);
        s.lineTo(-0.28, 0.40);
        s.lineTo(-0.44, 0.265);
        s.lineTo(-0.61, 0.248); // crisp flat boot deck
        s.lineTo(-0.62, 0.14);
        s.closePath();

        const bodyGeo = track(createExtrudedProfile(s, 0.54, 0.01, 0.018, 2, 4));
        const body = new THREE.Mesh(bodyGeo, paint);
        body.castShadow = castShadow;
        body.receiveShadow = true;
        addInk(body, 20);
        bodyPivot.add(body);

        const gs = new THREE.Shape();
        gs.moveTo(-0.41, 0.27);
        gs.lineTo(0.21, 0.262);
        gs.lineTo(0.09, 0.382);
        gs.lineTo(-0.265, 0.382);
        gs.closePath();
        const gGeo = track(createExtrudedProfile(gs, 0.515, 0.004, 0.008, 1, 4));
        const glass = new THREE.Mesh(gGeo, glassMat);
        addInk(glass, 22);
        bodyPivot.add(glass);

        addBoxDetail(bodyPivot, 0.47, 0.025, 0.38, roofMat, 0, 0.398, -0.09, true);
        addBoxDetail(bodyPivot, 0.525, 0.12, 0.032, blackTrimMat, 0, 0.325, -0.06, false);

        // Classic center hood black racing stripe (tan coupe in reference!)
        addBoxDetail(bodyPivot, 0.18, 0.01, 0.36, blackTrimMat, 0, 0.252, 0.40, true);
        // Rear sporty raised wing spoiler (red/silver coupes in reference!)
        addBoxDetail(bodyPivot, 0.48, 0.02, 0.085, paint, 0, 0.32, -0.56, true);
        addBoxDetail(bodyPivot, 0.024, 0.065, 0.045, blackTrimMat, -0.17, 0.28, -0.555, false);
        addBoxDetail(bodyPivot, 0.024, 0.065, 0.045, blackTrimMat, 0.17, 0.28, -0.555, false);

        // Classic black bumpers & horizontal rear trim bar
        addBoxDetail(bodyPivot, 0.55, 0.044, 0.035, blackTrimMat, 0, 0.135, 0.618, true);
        addBoxDetail(bodyPivot, 0.55, 0.044, 0.035, blackTrimMat, 0, 0.135, -0.615, true);
        addBoxDetail(bodyPivot, 0.22, 0.042, 0.024, grilleMat, 0, 0.195, 0.618, true);
        addBoxDetail(bodyPivot, 0.14, 0.032, 0.016, plateMat, 0, 0.20, -0.618, true);
        addExhaustTips(bodyPivot, 0.115, -0.635, true, 0.12);

        addPairedLights(bodyPivot, 0.19, 0.195, 0.615, -0.612, 0.12, 0.042, headlightMat, taillightMat, true);
        addSideMirrors(bodyPivot, detailNodes, 0.285, 0.285, 0.16, paint);

        addAxleWheel(group, allWheels, frontSteerPivots, -0.238, wheelRadius, 0.38, wheelRadius, 0.074, true);
        addAxleWheel(group, allWheels, frontSteerPivots, 0.238, wheelRadius, 0.38, wheelRadius, 0.074, true);
        addAxleWheel(group, allWheels, frontSteerPivots, -0.238, wheelRadius, -0.36, wheelRadius, 0.074, false);
        addAxleWheel(group, allWheels, frontSteerPivots, 0.238, wheelRadius, -0.36, wheelRadius, 0.074, false);
        shadowMesh = addShadow(group, 0.72, 1.40);
      } else if (subStyle === 2) {
        // Modern Kenyan fastback sedan (grey/white/silver w/ black roof & swept lights)
        halfLength = 0.61;
        halfWidth = 0.278;
        const s = new THREE.Shape();
        s.moveTo(-0.56, 0.105);
        s.lineTo(0.55, 0.105);
        s.quadraticCurveTo(0.62, 0.12, 0.61, 0.195);
        s.lineTo(0.46, 0.255);
        s.lineTo(0.24, 0.275);
        s.lineTo(0.06, 0.422);
        s.quadraticCurveTo(-0.10, 0.438, -0.28, 0.415);
        s.lineTo(-0.46, 0.295);
        s.lineTo(-0.57, 0.275);
        s.lineTo(-0.61, 0.18);
        s.closePath();

        const bodyGeo = track(createExtrudedProfile(s, 0.55, 0.015, 0.022, 2, 8));
        const body = new THREE.Mesh(bodyGeo, paint);
        body.castShadow = castShadow;
        body.receiveShadow = true;
        addInk(body, 22);
        bodyPivot.add(body);

        const gs = new THREE.Shape();
        gs.moveTo(-0.43, 0.29);
        gs.lineTo(0.22, 0.282);
        gs.lineTo(0.055, 0.402);
        gs.lineTo(-0.265, 0.40);
        gs.closePath();
        const gGeo = track(createExtrudedProfile(gs, 0.525, 0.004, 0.008, 1, 6));
        const glass = new THREE.Mesh(gGeo, glassMat);
        addInk(glass, 22);
        bodyPivot.add(glass);

        addBoxDetail(bodyPivot, 0.46, 0.026, 0.42, roofMat, 0, 0.425, -0.10, true);
        addBoxDetail(bodyPivot, 0.535, 0.12, 0.036, blackTrimMat, 0, 0.34, -0.07, false);

        // Black rear lower trim + twin exhaust + sleek grille
        addBoxDetail(bodyPivot, 0.28, 0.052, 0.025, grilleMat, 0, 0.155, 0.608, true);
        addBoxDetail(bodyPivot, 0.40, 0.042, 0.025, blackTrimMat, 0, 0.125, -0.602, true);
        addBoxDetail(bodyPivot, 0.14, 0.032, 0.016, plateMat, 0, 0.195, -0.606, true);
        addExhaustTips(bodyPivot, 0.115, -0.618, true, 0.13);

        addPairedLights(bodyPivot, 0.195, 0.205, 0.602, -0.598, 0.12, 0.042, headlightMat, taillightMat);
        addSideMirrors(bodyPivot, detailNodes, 0.285, 0.295, 0.16, roofMat);

        addAxleWheel(group, allWheels, frontSteerPivots, -0.242, wheelRadius, 0.36, wheelRadius, 0.074, true);
        addAxleWheel(group, allWheels, frontSteerPivots, 0.242, wheelRadius, 0.36, wheelRadius, 0.074, true);
        addAxleWheel(group, allWheels, frontSteerPivots, -0.242, wheelRadius, -0.35, wheelRadius, 0.074, false);
        addAxleWheel(group, allWheels, frontSteerPivots, 0.242, wheelRadius, -0.35, wheelRadius, 0.074, false);
        shadowMesh = addShadow(group, 0.72, 1.38);
      } else {
        // Estate / Station Wagon (burgundy/copper/green/white square-back wagons from reference!)
        halfLength = 0.63;
        halfWidth = 0.29;
        const s = new THREE.Shape();
        s.moveTo(-0.60, 0.11);
        s.lineTo(0.58, 0.11);
        s.lineTo(0.62, 0.19);
        s.lineTo(0.58, 0.27);
        s.lineTo(0.32, 0.29);
        s.lineTo(0.15, 0.455);
        s.lineTo(-0.52, 0.455);
        s.lineTo(-0.61, 0.31);
        s.lineTo(-0.62, 0.15);
        s.closePath();

        const bodyGeo = track(createExtrudedProfile(s, 0.57, 0.014, 0.02, 2, 6));
        const body = new THREE.Mesh(bodyGeo, paint);
        body.castShadow = castShadow;
        body.receiveShadow = true;
        addInk(body, 20);
        bodyPivot.add(body);

        const gs = new THREE.Shape();
        gs.moveTo(-0.56, 0.305);
        gs.lineTo(0.29, 0.30);
        gs.lineTo(0.14, 0.435);
        gs.lineTo(-0.50, 0.435);
        gs.closePath();
        const gGeo = track(createExtrudedProfile(gs, 0.548, 0.004, 0.008, 1, 6));
        const glass = new THREE.Mesh(gGeo, glassMat);
        addInk(glass, 22);
        bodyPivot.add(glass);

        addBoxDetail(bodyPivot, 0.51, 0.026, 0.62, roofMat, 0, 0.462, -0.18, true);
        addBoxDetail(bodyPivot, 0.558, 0.138, 0.036, blackTrimMat, 0, 0.365, -0.02, false);
        addBoxDetail(bodyPivot, 0.558, 0.138, 0.036, blackTrimMat, 0, 0.365, -0.32, false);
        addBoxDetail(bodyPivot, 0.56, 0.044, 0.032, blackTrimMat, 0, 0.135, -0.618, true);
        addBoxDetail(bodyPivot, 0.15, 0.034, 0.016, plateMat, 0, 0.21, -0.622, true);
        addBoxDetail(bodyPivot, 0.28, 0.055, 0.026, grilleMat, 0, 0.20, 0.612, true);
        addExhaustTips(bodyPivot, 0.118, -0.635, false, 0.16);

        addPairedLights(bodyPivot, 0.205, 0.215, 0.605, -0.614, 0.115, 0.052, headlightMat, taillightMat);
        addSideMirrors(bodyPivot, detailNodes, 0.30, 0.32, 0.18, blackTrimMat);

        [-0.275, 0.275].forEach((sx) => {
          addWheelArchFlare(bodyPivot, sx, wheelRadius + 0.01, 0.37, wheelRadius, blackTrimMat);
          addWheelArchFlare(bodyPivot, sx, wheelRadius + 0.01, -0.39, wheelRadius, blackTrimMat);
        });
        addAxleWheel(group, allWheels, frontSteerPivots, -0.255, wheelRadius, 0.37, wheelRadius, 0.078, true);
        addAxleWheel(group, allWheels, frontSteerPivots, 0.255, wheelRadius, 0.37, wheelRadius, 0.078, true);
        addAxleWheel(group, allWheels, frontSteerPivots, -0.255, wheelRadius, -0.39, wheelRadius, 0.078, false);
        addAxleWheel(group, allWheels, frontSteerPivots, 0.255, wheelRadius, -0.39, wheelRadius, 0.078, false);
        shadowMesh = addShadow(group, 0.74, 1.44);
      }
    } else if (kind === 'suv') {
      // Modern two-tone crossover SUV (matches the crisp white/green SUVs w/ vertical-slat grille & black roof!)
      const paint = getPaintMat(suvColors[variantIndex % suvColors.length]);
      wheelRadius = 0.112;
      halfLength = 0.64;
      halfWidth = 0.31;
      baseSpeed = 0.61;

      const s = new THREE.Shape();
      s.moveTo(-0.59, 0.135);
      s.lineTo(0.58, 0.135);
      s.lineTo(0.64, 0.22);
      s.lineTo(0.62, 0.315);
      s.lineTo(0.32, 0.345);
      s.lineTo(0.16, 0.52);
      s.lineTo(-0.50, 0.525);
      s.lineTo(-0.61, 0.36);
      s.lineTo(-0.62, 0.18);
      s.closePath();

      const bodyGeo = track(createExtrudedProfile(s, 0.61, 0.016, 0.026, 2, 6));
      const body = new THREE.Mesh(bodyGeo, paint);
      body.castShadow = castShadow;
      body.receiveShadow = true;
      addInk(body, 20);
      bodyPivot.add(body);

      const gs = new THREE.Shape();
      gs.moveTo(-0.56, 0.355);
      gs.lineTo(0.30, 0.35);
      gs.lineTo(0.15, 0.502);
      gs.lineTo(-0.48, 0.502);
      gs.closePath();
      const glassGeo = track(createExtrudedProfile(gs, 0.585, 0.004, 0.008, 1, 6));
      const glass = new THREE.Mesh(glassGeo, glassMat);
      addInk(glass, 22);
      bodyPivot.add(glass);

      // Contrasting floating charcoal-black roof cap + pillars
      const hasBlackRoof = variantIndex % 3 !== 2;
      addBoxDetail(bodyPivot, 0.535, 0.032, 0.62, hasBlackRoof ? blackRoofMat : paint, 0, 0.532, -0.17, true);
      addBoxDetail(bodyPivot, 0.595, 0.15, 0.038, blackTrimMat, 0, 0.425, -0.02, false);
      addBoxDetail(bodyPivot, 0.595, 0.15, 0.038, blackTrimMat, 0, 0.425, -0.34, false);

      // Bold Jeep/Prado-style vertical slat front grille + lower black bumper cladding!
      addVerticalSlatsGrille(bodyPivot, 0.30, 0.072, 0.275, 0.635, 7);
      addBoxDetail(bodyPivot, 0.56, 0.055, 0.035, blackTrimMat, 0, 0.155, 0.628, true);
      addBoxDetail(bodyPivot, 0.58, 0.06, 0.038, blackTrimMat, 0, 0.16, -0.618, true);
      addBoxDetail(bodyPivot, 0.16, 0.036, 0.016, plateMat, 0, 0.24, -0.622, true);
      addExhaustTips(bodyPivot, 0.135, -0.642, true, 0.16);

      // Flared black wheel arches, lower side cladding & roof rails
      [-0.295, 0.295].forEach((sx) => {
        addWheelArchFlare(bodyPivot, sx, wheelRadius + 0.01, 0.39, wheelRadius, blackTrimMat);
        addWheelArchFlare(bodyPivot, sx, wheelRadius + 0.01, -0.39, wheelRadius, blackTrimMat);
        addBoxDetail(bodyPivot, 0.032, 0.035, 0.56, blackTrimMat, sx * 1.02, 0.138, 0, false);
        const rail = new THREE.Mesh(unitBoxGeo, chromeMat);
        rail.scale.set(0.022, 0.02, 0.56);
        rail.position.set(sx * 0.72, 0.556, -0.17);
        bodyPivot.add(rail);
        detailNodes.push(rail);
      });

      addPairedLights(bodyPivot, 0.22, 0.275, 0.632, -0.615, 0.11, 0.055, headlightMat, taillightMat);
      addSideMirrors(bodyPivot, detailNodes, 0.32, 0.365, 0.21, hasBlackRoof ? blackRoofMat : paint);

      const wx = 0.27;
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, 0.39, wheelRadius, 0.088, true);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, 0.39, wheelRadius, 0.088, true);
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, -0.39, wheelRadius, 0.088, false);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, -0.39, wheelRadius, 0.088, false);
      shadowMesh = addShadow(group, 0.78, 1.48);
    } else if (kind === 'matatu') {
      const livery = matatuLiveryMats[variantIndex % matatuLiveryMats.length];
      wheelRadius = 0.104;
      halfLength = 0.69;
      halfWidth = 0.295;
      baseSpeed = 0.64;

      const s = new THREE.Shape();
      s.moveTo(-0.64, 0.11);
      s.lineTo(0.62, 0.11);
      s.lineTo(0.69, 0.24);
      s.lineTo(0.64, 0.34);
      s.lineTo(0.49, 0.57);
      s.lineTo(0.36, 0.60);
      s.lineTo(-0.61, 0.595);
      s.lineTo(-0.68, 0.45);
      s.lineTo(-0.68, 0.15);
      s.closePath();

      const bodyGeo = track(createExtrudedProfile(s, 0.58, 0.015, 0.022, 2, 6));
      const body = new THREE.Mesh(bodyGeo, livery);
      body.castShadow = castShadow;
      body.receiveShadow = true;
      addInk(body, 20);
      bodyPivot.add(body);

      const gs = new THREE.Shape();
      gs.moveTo(-0.62, 0.375);
      gs.lineTo(0.60, 0.365);
      gs.lineTo(0.47, 0.548);
      gs.lineTo(-0.61, 0.548);
      gs.closePath();
      const glassGeo = track(createExtrudedProfile(gs, 0.562, 0.004, 0.008, 1, 6));
      const glass = new THREE.Mesh(glassGeo, glassMat);
      addInk(glass, 22);
      bodyPivot.add(glass);

      [-0.36, -0.02, 0.32].forEach((pz) => {
        addBoxDetail(bodyPivot, 0.572, 0.18, 0.032, blackTrimMat, 0, 0.46, pz, false);
      });

      const board = addBoxDetail(bodyPivot, 0.38, 0.056, 0.028, plateYellowMat, 0, 0.565, 0.49, true);
      board.rotation.x = -0.3;
      addBoxDetail(bodyPivot, 0.48, 0.028, 0.14, blackTrimMat, 0, 0.622, -0.56, true);
      addBoxDetail(bodyPivot, 0.57, 0.056, 0.04, blackTrimMat, 0, 0.145, 0.68, true);
      addBoxDetail(bodyPivot, 0.57, 0.056, 0.04, blackTrimMat, 0, 0.145, -0.68, true);

      addPairedLights(bodyPivot, 0.21, 0.24, 0.685, -0.682, 0.11, 0.06, headlightMat, taillightMat);
      addSideMirrors(bodyPivot, detailNodes, 0.31, 0.41, 0.48, blackTrimMat);

      const wx = 0.26;
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, 0.44, wheelRadius, 0.08, true);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, 0.44, wheelRadius, 0.08, true);
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, -0.42, wheelRadius, 0.08, false);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, -0.42, wheelRadius, 0.08, false);
      shadowMesh = addShadow(group, 0.78, 1.56);
    } else if (kind === 'bus') {
      const livery = busLiveryMats[variantIndex % busLiveryMats.length];
      wheelRadius = 0.122;
      halfLength = 1.02;
      halfWidth = 0.335;
      baseSpeed = 0.46;

      const s = new THREE.Shape();
      s.moveTo(-0.96, 0.14);
      s.lineTo(0.95, 0.14);
      s.lineTo(1.02, 0.26);
      s.lineTo(0.98, 0.72);
      s.lineTo(0.88, 0.78);
      s.lineTo(-0.94, 0.78);
      s.lineTo(-1.02, 0.66);
      s.lineTo(-1.02, 0.18);
      s.closePath();

      const bodyGeo = track(createExtrudedProfile(s, 0.66, 0.018, 0.025, 2, 6));
      const body = new THREE.Mesh(bodyGeo, livery);
      body.castShadow = castShadow;
      body.receiveShadow = true;
      addInk(body, 20);
      bodyPivot.add(body);

      const gs = new THREE.Shape();
      gs.moveTo(-0.95, 0.41);
      gs.lineTo(0.96, 0.40);
      gs.lineTo(0.94, 0.69);
      gs.lineTo(-0.94, 0.69);
      gs.closePath();
      const glassGeo = track(createExtrudedProfile(gs, 0.642, 0.004, 0.008, 1, 6));
      const glass = new THREE.Mesh(glassGeo, glassMat);
      addInk(glass, 22);
      bodyPivot.add(glass);

      [-0.55, -0.15, 0.25, 0.65].forEach((pz) => {
        addBoxDetail(bodyPivot, 0.65, 0.29, 0.036, blackTrimMat, 0, 0.545, pz, false);
      });
      [-0.36, 0.28].forEach((az) => {
        const ac = addBoxDetail(bodyPivot, 0.40, 0.072, 0.42, plateMat, 0, 0.812, az, true);
        detailNodes.push(ac);
      });
      addBoxDetail(bodyPivot, 0.46, 0.056, 0.025, plateYellowMat, 0, 0.725, 0.99, true);
      addPairedLights(bodyPivot, 0.24, 0.26, 1.01, -1.015, 0.12, 0.06, headlightMat, taillightMat);
      addSideMirrors(bodyPivot, detailNodes, 0.36, 0.58, 0.92, blackTrimMat);

      const wx = 0.295;
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, 0.66, wheelRadius, 0.092, true);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, 0.66, wheelRadius, 0.092, true);
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, -0.58, wheelRadius, 0.082, false, true);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, -0.58, wheelRadius, 0.082, false, true);
      shadowMesh = addShadow(group, 0.86, 2.26);
    } else if (kind === 'van') {
      const paint = getPaintMat(vanColors[variantIndex % vanColors.length]);
      wheelRadius = 0.098;
      halfLength = 0.65;
      halfWidth = 0.285;
      baseSpeed = 0.56;

      const s = new THREE.Shape();
      s.moveTo(-0.62, 0.11);
      s.lineTo(0.60, 0.11);
      s.lineTo(0.66, 0.22);
      s.lineTo(0.56, 0.32);
      s.lineTo(0.38, 0.54);
      s.lineTo(0.24, 0.57);
      s.lineTo(-0.60, 0.57);
      s.lineTo(-0.66, 0.46);
      s.lineTo(-0.66, 0.15);
      s.closePath();

      const bodyGeo = track(createExtrudedProfile(s, 0.56, 0.014, 0.022, 2, 6));
      const body = new THREE.Mesh(bodyGeo, paint);
      body.castShadow = castShadow;
      body.receiveShadow = true;
      addInk(body, 20);
      bodyPivot.add(body);

      const gs = new THREE.Shape();
      gs.moveTo(0.18, 0.33);
      gs.lineTo(0.54, 0.33);
      gs.lineTo(0.36, 0.52);
      gs.lineTo(0.18, 0.52);
      gs.closePath();
      const glassGeo = track(createExtrudedProfile(gs, 0.54, 0.004, 0.008, 1, 6));
      const glass = new THREE.Mesh(glassGeo, glassMat);
      addInk(glass, 22);
      bodyPivot.add(glass);

      const rib = addBoxDetail(bodyPivot, 0.572, 0.025, 0.74, blackTrimMat, 0, 0.25, -0.22, false);
      const roofBar = addBoxDetail(bodyPivot, 0.46, 0.022, 0.65, blackTrimMat, 0, 0.588, -0.18, true);
      detailNodes.push(roofBar);
      void rib;

      addBoxDetail(bodyPivot, 0.26, 0.055, 0.025, grilleMat, 0, 0.19, 0.652, true);
      addPairedLights(bodyPivot, 0.20, 0.22, 0.655, -0.662, 0.10, 0.055, headlightMat, taillightMat);
      addSideMirrors(bodyPivot, detailNodes, 0.30, 0.36, 0.38, blackTrimMat);

      const wx = 0.245;
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, 0.40, wheelRadius, 0.075, true);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, 0.40, wheelRadius, 0.075, true);
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, -0.42, wheelRadius, 0.075, false);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, -0.42, wheelRadius, 0.075, false);
      shadowMesh = addShadow(group, 0.74, 1.48);
    } else if (kind === 'truck') {
      const cabPaint = getPaintMat(truckCabColors[variantIndex % truckCabColors.length]);
      wheelRadius = 0.118;
      halfLength = 0.94;
      halfWidth = 0.33;
      baseSpeed = 0.44;

      const chassis = addBoxDetail(bodyPivot, 0.48, 0.09, 1.78, blackTrimMat, 0, 0.19, -0.02, true);
      chassis.castShadow = castShadow;

      const cs = new THREE.Shape();
      cs.moveTo(0.32, 0.16);
      cs.lineTo(0.86, 0.16);
      cs.lineTo(0.91, 0.28);
      cs.lineTo(0.85, 0.62);
      cs.lineTo(0.72, 0.68);
      cs.lineTo(0.32, 0.68);
      cs.closePath();
      const cabGeo = track(createExtrudedProfile(cs, 0.6, 0.016, 0.024, 2, 6));
      const cab = new THREE.Mesh(cabGeo, cabPaint);
      cab.castShadow = castShadow;
      addInk(cab, 20);
      bodyPivot.add(cab);

      const gs = new THREE.Shape();
      gs.moveTo(0.46, 0.42);
      gs.lineTo(0.88, 0.42);
      gs.lineTo(0.82, 0.61);
      gs.lineTo(0.46, 0.61);
      gs.closePath();
      const gGeo = track(createExtrudedProfile(gs, 0.58, 0.004, 0.008, 1, 6));
      const glass = new THREE.Mesh(gGeo, glassMat);
      addInk(glass, 22);
      bodyPivot.add(glass);

      const bed = addBoxDetail(bodyPivot, 0.65, 0.24, 1.18, woodCargoMat, 0, 0.34, -0.34, true);
      bed.castShadow = castShadow;

      const canopyGeo = track(new THREE.CylinderGeometry(0.315, 0.315, 1.16, 10, 1, false, 0, Math.PI));
      canopyGeo.rotateZ(Math.PI / 2);
      canopyGeo.rotateY(Math.PI / 2);
      canopyGeo.scale(1.03, 0.85, 1);
      const canopy = new THREE.Mesh(canopyGeo, variantIndex % 2 === 0 ? tarpMat : getPaintMat('#e6e2d8'));
      canopy.position.set(0, 0.46, -0.34);
      canopy.castShadow = castShadow;
      addInk(canopy, 26);
      bodyPivot.add(canopy);

      addBoxDetail(bodyPivot, 0.30, 0.075, 0.025, grilleMat, 0, 0.28, 0.905, true);
      addPairedLights(bodyPivot, 0.22, 0.26, 0.908, -0.935, 0.11, 0.055, headlightMat, taillightMat);
      addSideMirrors(bodyPivot, detailNodes, 0.35, 0.52, 0.78, blackTrimMat);

      const wx = 0.285;
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, 0.62, wheelRadius, 0.088, true);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, 0.62, wheelRadius, 0.088, true);
      addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, -0.52, wheelRadius, 0.075, false, true);
      addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, -0.52, wheelRadius, 0.075, false, true);
      shadowMesh = addShadow(group, 0.82, 2.08);
    } else if (kind === 'motorcycle') {
      const paint = getPaintMat(bikeColors[variantIndex % bikeColors.length]);
      wheelRadius = 0.09;
      halfLength = 0.33;
      halfWidth = 0.14;
      baseSpeed = 0.78;

      addAxleWheel(group, allWheels, frontSteerPivots, 0, wheelRadius, 0.22, wheelRadius, 0.036, true, false, true);
      addAxleWheel(group, allWheels, frontSteerPivots, 0, wheelRadius, -0.21, wheelRadius, 0.042, false, false, true);

      const frameCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.13, -0.22),
        new THREE.Vector3(0, 0.20, -0.05),
        new THREE.Vector3(0, 0.26, 0.12),
        new THREE.Vector3(0, 0.16, 0.21),
      ]);
      const frameGeo = track(new THREE.TubeGeometry(frameCurve, 10, 0.022, 6, false));
      const frame = new THREE.Mesh(frameGeo, bikeFrameMat);
      addInk(frame, 36, true);
      bodyPivot.add(frame);

      const tankGeo = track(new THREE.SphereGeometry(0.085, 10, 8));
      tankGeo.scale(0.85, 0.72, 1.38);
      const tank = new THREE.Mesh(tankGeo, paint);
      tank.position.set(0, 0.255, 0.07);
      tank.castShadow = castShadow;
      addInk(tank, 36, true);
      bodyPivot.add(tank);

      addBoxDetail(bodyPivot, 0.095, 0.045, 0.24, blackTrimMat, 0, 0.23, -0.10, true);
      const exhaust = new THREE.Mesh(unitCylGeo, chromeMat);
      exhaust.rotation.x = Math.PI / 2 + 0.12;
      exhaust.scale.set(0.016, 0.28, 0.016);
      exhaust.position.set(0.055, 0.13, -0.12);
      const bar = new THREE.Mesh(unitCylGeo, chromeMat);
      bar.rotation.z = Math.PI / 2;
      bar.scale.set(0.012, 0.24, 0.012);
      bar.position.set(0, 0.32, 0.175);
      bodyPivot.add(exhaust, bar);

      const hl = new THREE.Mesh(unitCylGeo, headlightMat);
      hl.rotation.x = Math.PI / 2;
      hl.scale.set(0.036, 0.03, 0.036);
      hl.position.set(0, 0.265, 0.22);
      addBoxDetail(bodyPivot, 0.05, 0.026, 0.02, taillightMat, 0, 0.225, -0.26, true);
      bodyPivot.add(hl);

      const rTorsoGeo = track(new THREE.CapsuleGeometry(0.052, 0.13, 5, 8));
      const rTorso = new THREE.Mesh(rTorsoGeo, variantIndex % 2 === 0 ? riderVestMat : paint);
      rTorso.position.set(0, 0.355, -0.05);
      rTorso.rotation.x = 0.24;
      rTorso.castShadow = castShadow;
      const rHeadGeo = track(new THREE.SphereGeometry(0.055, 10, 8));
      const rHead = new THREE.Mesh(rHeadGeo, riderHelmetMat);
      rHead.position.set(0, 0.485, 0.0);
      addInk(rHead, 38, true);
      addBoxDetail(bodyPivot, 0.075, 0.03, 0.04, glassLightMat, 0, 0.48, 0.045, true);
      bodyPivot.add(rTorso, rHead);

      [-1, 1].forEach((side) => {
        const arm = new THREE.Mesh(unitCylGeo, riderPantsMat);
        arm.scale.set(0.02, 0.18, 0.02);
        arm.position.set(side * 0.072, 0.355, 0.075);
        arm.rotation.x = 1.08;
        arm.rotation.z = -side * 0.22;
        const thigh = new THREE.Mesh(unitCylGeo, riderPantsMat);
        thigh.scale.set(0.028, 0.14, 0.028);
        thigh.position.set(side * 0.068, 0.225, 0.01);
        thigh.rotation.x = 0.9;
        const shin = new THREE.Mesh(unitCylGeo, riderPantsMat);
        shin.scale.set(0.022, 0.13, 0.022);
        shin.position.set(side * 0.075, 0.145, 0.02);
        shin.rotation.x = -0.35;
        bodyPivot.add(arm, thigh, shin);
      });

      shadowMesh = addShadow(group, 0.34, 0.78);
    } else {
      isEmergency = true;
      emergencyRedMat = track(
        new THREE.MeshStandardMaterial({
          color: '#dc2626',
          emissive: '#ef4444',
          emissiveIntensity: 1.8,
          roughness: 0.22,
        }),
      );
      emergencyBlueMat = track(
        new THREE.MeshStandardMaterial({
          color: '#2563eb',
          emissive: '#3b82f6',
          emissiveIntensity: 0.15,
          roughness: 0.22,
        }),
      );

      if (variantIndex % 2 === 0) {
        wheelRadius = 0.105;
        halfLength = 0.76;
        halfWidth = 0.31;
        baseSpeed = 0.84;

        const s = new THREE.Shape();
        s.moveTo(-0.72, 0.12);
        s.lineTo(0.68, 0.12);
        s.lineTo(0.74, 0.26);
        s.lineTo(0.58, 0.36);
        s.lineTo(0.42, 0.62);
        s.lineTo(-0.70, 0.64);
        s.lineTo(-0.76, 0.52);
        s.lineTo(-0.76, 0.16);
        s.closePath();

        const bodyGeo = track(createExtrudedProfile(s, 0.61, 0.015, 0.022, 2, 6));
        const body = new THREE.Mesh(bodyGeo, ambulanceSideMat);
        body.castShadow = castShadow;
        addInk(body, 20);
        bodyPivot.add(body);

        const gs = new THREE.Shape();
        gs.moveTo(0.28, 0.37);
        gs.lineTo(0.56, 0.37);
        gs.lineTo(0.40, 0.56);
        gs.lineTo(0.28, 0.56);
        gs.closePath();
        const gGeo = track(createExtrudedProfile(gs, 0.59, 0.004, 0.008, 1, 6));
        const glass = new THREE.Mesh(gGeo, glassMat);
        addInk(glass, 22);
        bodyPivot.add(glass);

        addBoxDetail(bodyPivot, 0.42, 0.025, 0.1, blackTrimMat, 0, 0.655, 0.30, true);
        addBoxDetail(bodyPivot, 0.16, 0.045, 0.085, emergencyRedMat, -0.11, 0.675, 0.30, true);
        addBoxDetail(bodyPivot, 0.16, 0.045, 0.085, emergencyBlueMat, 0.11, 0.675, 0.30, true);

        addPairedLights(bodyPivot, 0.22, 0.24, 0.745, -0.762, 0.11, 0.055, headlightMat, taillightMat);
        addSideMirrors(bodyPivot, detailNodes, 0.33, 0.42, 0.42, blackTrimMat);

        const wx = 0.27;
        addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, 0.48, wheelRadius, 0.082, true);
        addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, 0.48, wheelRadius, 0.082, true);
        addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, -0.46, wheelRadius, 0.082, false);
        addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, -0.46, wheelRadius, 0.082, false);
        shadowMesh = addShadow(group, 0.78, 1.72);
      } else {
        wheelRadius = 0.095;
        halfLength = 0.63;
        halfWidth = 0.285;
        baseSpeed = 0.86;

        const s = new THREE.Shape();
        s.moveTo(-0.58, 0.11);
        s.lineTo(0.57, 0.11);
        s.lineTo(0.63, 0.19);
        s.lineTo(0.58, 0.26);
        s.lineTo(0.24, 0.29);
        s.lineTo(0.08, 0.435);
        s.lineTo(-0.28, 0.435);
        s.lineTo(-0.44, 0.31);
        s.lineTo(-0.62, 0.28);
        s.lineTo(-0.62, 0.14);
        s.closePath();

        const bodyGeo = track(createExtrudedProfile(s, 0.56, 0.014, 0.022, 2, 6));
        const body = new THREE.Mesh(bodyGeo, policeSideMat);
        body.castShadow = castShadow;
        addInk(body, 20);
        bodyPivot.add(body);

        const gs = new THREE.Shape();
        gs.moveTo(-0.41, 0.305);
        gs.lineTo(0.22, 0.295);
        gs.lineTo(0.075, 0.415);
        gs.lineTo(-0.26, 0.415);
        gs.closePath();
        const gGeo = track(createExtrudedProfile(gs, 0.538, 0.004, 0.008, 1, 6));
        const glass = new THREE.Mesh(gGeo, glassMat);
        addInk(glass, 22);
        bodyPivot.add(glass);

        addBoxDetail(bodyPivot, 0.32, 0.12, 0.045, blackTrimMat, 0, 0.19, 0.635, true);
        addBoxDetail(bodyPivot, 0.16, 0.042, 0.08, emergencyRedMat, -0.10, 0.468, -0.08, true);
        addBoxDetail(bodyPivot, 0.16, 0.042, 0.08, emergencyBlueMat, 0.10, 0.468, -0.08, true);

        addPairedLights(bodyPivot, 0.195, 0.21, 0.625, -0.622, 0.105, 0.048, headlightMat, taillightMat);
        addSideMirrors(bodyPivot, detailNodes, 0.295, 0.31, 0.18, blackTrimMat);

        const wx = 0.245;
        addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, 0.37, wheelRadius, 0.075, true);
        addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, 0.37, wheelRadius, 0.075, true);
        addAxleWheel(group, allWheels, frontSteerPivots, -wx, wheelRadius, -0.36, wheelRadius, 0.075, false);
        addAxleWheel(group, allWheels, frontSteerPivots, wx, wheelRadius, -0.36, wheelRadius, 0.075, false);
        shadowMesh = addShadow(group, 0.74, 1.42);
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
