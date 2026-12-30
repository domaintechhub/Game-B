import * as THREE from 'three';

export interface FacadePBRSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

export interface SurfacePBRSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface ProceduralTextureLibrary {
  grass: SurfacePBRSet;
  sand: THREE.CanvasTexture;
  asphalt: SurfacePBRSet;
  concrete: SurfacePBRSet;
  roofMembrane: SurfacePBRSet;
  roadLocal: SurfacePBRSet;
  roadAvenue: SurfacePBRSet;
  helipad: THREE.CanvasTexture;
  awnings: {
    red: THREE.CanvasTexture;
    burgundy: THREE.CanvasTexture;
    green: THREE.CanvasTexture;
    mustard: THREE.CanvasTexture;
  };
  farmlandWheat: THREE.CanvasTexture;
  farmlandGreen: THREE.CanvasTexture;
  facades: {
    apartmentWarm: FacadePBRSet;
    apartmentSlate: FacadePBRSet;
    apartmentBrick: FacadePBRSet;
    glassBlue: FacadePBRSet;
    glassBronze: FacadePBRSet;
    glassSilver: FacadePBRSet;
    retail: FacadePBRSet;
    industrial: FacadePBRSet;
    civic: FacadePBRSet;
  };
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

const INK = '#2a241f';
const INK_SOFT = 'rgba(42, 36, 31, 0.55)';
const INK_FAINT = 'rgba(42, 36, 31, 0.25)';

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor: boolean,
  repeat = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(anisotropy, 16);
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function pseudoRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeFlatBump(anisotropy: number, value = 128): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.fillStyle = `rgb(${value},${value},${value})`;
  ctx.fillRect(0, 0, 64, 64);
  return finalizeTexture(canvas, anisotropy, false, true);
}

function makeFlatRough(anisotropy: number, value = 225): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.fillStyle = `rgb(${value},${value},${value})`;
  ctx.fillRect(0, 0, 64, 64);
  return finalizeTexture(canvas, anisotropy, false, true);
}

function createAwningTexture(stripeA: string, stripeB: string, anisotropy: number): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 128);
  const count = 8;
  const sw = 256 / count;
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeA : stripeB;
    ctx.fillRect(i * sw, 0, sw, 128);
    ctx.strokeStyle = INK_SOFT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(i * sw, 0);
    ctx.lineTo(i * sw, 128);
    ctx.stroke();
  }
  // Scalloped bottom valance hem border
  ctx.fillStyle = stripeA;
  ctx.fillRect(0, 108, 256, 20);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, 253, 125);
  return finalizeTexture(canvas, anisotropy, true, false);
}

function createGrassSet(anisotropy: number): SurfacePBRSet {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rnd = pseudoRand(2026);

  // Soft watercolor sage-meadow base (matches bright European daylight reference)
  ctx.fillStyle = '#d8e0c8';
  ctx.fillRect(0, 0, size, size);

  // Subtle soft painted dabs (multiplied cleanly by vertex colors!)
  for (let i = 0; i < 650; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 10 + rnd() * 26;
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255, 255, 240, 0.14)' : 'rgba(130, 152, 110, 0.10)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Delicate hand-drawn meadow blades
  ctx.strokeStyle = 'rgba(72, 88, 56, 0.18)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 240; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rnd() - 0.5) * 4, y - 5 - rnd() * 6);
    ctx.stroke();
  }

  const map = finalizeTexture(canvas, anisotropy, true, true);
  map.repeat.set(16, 16);
  const bumpMap = makeFlatBump(anisotropy, 128);
  const roughnessMap = makeFlatRough(anisotropy, 238);
  return { map, bumpMap, roughnessMap };
}

function createSandTexture(anisotropy: number): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = '#e5d4b0';
  ctx.fillRect(0, 0, 256, 256);
  const rnd = pseudoRand(77);
  for (let i = 0; i < 320; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(180, 156, 110, 0.22)' : 'rgba(250, 240, 215, 0.2)';
    ctx.fillRect(rnd() * 256, rnd() * 256, 3, 2);
  }
  const tex = finalizeTexture(canvas, anisotropy, true, true);
  tex.repeat.set(8, 8);
  return tex;
}

function createFarmlandTexture(base: string, stripe: string, anisotropy: number): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = stripe;
  ctx.lineWidth = 3;
  for (let y = 8; y < 256; y += 12) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.strokeStyle = INK_SOFT;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 252);
  const tex = finalizeTexture(canvas, anisotropy, true, true);
  tex.repeat.set(1, 1);
  return tex;
}

function createConcreteSet(anisotropy: number): SurfacePBRSet {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const { canvas: bCan, ctx: bCtx } = makeCanvas(size, size);

  // Warm cream European limestone paving plaza (matches Screenshots 1 & 2)
  ctx.fillStyle = '#e5ddce';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);

  const rnd = pseudoRand(19);
  const tiles = 4;
  const step = size / tiles;
  for (let gx = 0; gx < tiles; gx++) {
    for (let gy = 0; gy < tiles; gy++) {
      const shade = Math.round((rnd() - 0.5) * 8);
      ctx.fillStyle = `rgb(${229 + shade}, ${221 + shade}, ${206 + shade})`;
      ctx.fillRect(gx * step + 1, gy * step + 1, step - 2, step - 2);
      ctx.strokeStyle = 'rgba(65, 56, 48, 0.30)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(gx * step, gy * step, step, step);
      bCtx.strokeStyle = '#606060';
      bCtx.lineWidth = 3;
      bCtx.strokeRect(gx * step, gy * step, step, step);
    }
  }

  const map = finalizeTexture(canvas, anisotropy, true, true);
  const bumpMap = finalizeTexture(bCan, anisotropy, false, true);
  const roughnessMap = makeFlatRough(anisotropy, 232);
  return { map, bumpMap, roughnessMap };
}

function createAsphaltSet(anisotropy: number): SurfacePBRSet {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rnd = pseudoRand(512);

  // Warm taupe-charcoal matte illustrated asphalt (matches Screenshot 1!)
  ctx.fillStyle = '#81786e';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,248,236,0.06)' : 'rgba(42,36,30,0.06)';
    ctx.fillRect(rnd() * size, rnd() * size, 3 + rnd() * 5, 2 + rnd() * 3);
  }

  const map = finalizeTexture(canvas, anisotropy, true, true);
  const bumpMap = makeFlatBump(anisotropy, 128);
  const roughnessMap = makeFlatRough(anisotropy, 236);
  return { map, bumpMap, roughnessMap };
}

function createRoofMembraneSet(anisotropy: number): SurfacePBRSet {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#c4bbb0';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(45, 38, 32, 0.28)';
  ctx.lineWidth = 2;
  for (let i = 0; i < size; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  const map = finalizeTexture(canvas, anisotropy, true, true);
  const bumpMap = makeFlatBump(anisotropy, 128);
  const roughnessMap = makeFlatRough(anisotropy, 230);
  return { map, bumpMap, roughnessMap };
}

function createRoadSet(isAvenue: boolean, anisotropy: number): SurfacePBRSet {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rnd = pseudoRand(isAvenue ? 99 : 44);

  // Cream stone sidewalks along both edges
  ctx.fillStyle = '#e5ddce';
  ctx.fillRect(0, 0, size, size);
  const roadMargin = isAvenue ? 52 : 84;
  const roadW = size - roadMargin * 2;

  // Sidewalk paving slab lines
  ctx.strokeStyle = 'rgba(56, 48, 40, 0.26)';
  ctx.lineWidth = 2;
  for (let y = 0; y < size; y += 42) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(roadMargin, y);
    ctx.moveTo(size - roadMargin, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  // Warm matte asphalt roadway
  ctx.fillStyle = isAvenue ? '#7d746a' : '#857c72';
  ctx.fillRect(roadMargin, 0, roadW, size);

  // Subtle hand-drawn surface stipples
  for (let i = 0; i < 360; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,248,236,0.06)' : 'rgba(42,36,30,0.06)';
    ctx.fillRect(roadMargin + rnd() * roadW, rnd() * size, 3 + rnd() * 4, 2);
  }

  // Crisp dark-ink curb edges!
  ctx.fillStyle = '#cfc5b4';
  ctx.fillRect(roadMargin - 8, 0, 8, size);
  ctx.fillRect(size - roadMargin, 0, 8, size);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(roadMargin, 0);
  ctx.lineTo(roadMargin, size);
  ctx.moveTo(size - roadMargin, 0);
  ctx.lineTo(size - roadMargin, size);
  ctx.stroke();

  // Crisp bright white lane markings
  ctx.fillStyle = '#f6f2e8';
  if (isAvenue) {
    // Center cream/stone divider stripe
    ctx.fillRect(size / 2 - 4, 0, 8, size);
    ctx.strokeStyle = INK_SOFT;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(size / 2 - 4, 0, 8, size);
    // Dashed side lanes
    for (let y = 20; y < size; y += 72) {
      ctx.fillRect(roadMargin + roadW * 0.25 - 3, y, 6, 36);
      ctx.fillRect(roadMargin + roadW * 0.75 - 3, y, 6, 36);
    }
  } else {
    // Simple dashed centerline
    for (let y = 24; y < size; y += 76) {
      ctx.fillRect(size / 2 - 4, y, 8, 38);
    }
  }

  const map = finalizeTexture(canvas, anisotropy, true, false);
  const bumpMap = makeFlatBump(anisotropy, 128);
  const roughnessMap = makeFlatRough(anisotropy, 236);
  return { map, bumpMap, roughnessMap };
}

function createHelipadTexture(anisotropy: number): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = '#6c665d';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#f6f1e4';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#f6f1e4';
  ctx.fillRect(82, 68, 22, 120);
  ctx.fillRect(152, 68, 22, 120);
  ctx.fillRect(82, 118, 92, 22);
  return finalizeTexture(canvas, anisotropy, true, false);
}

/**
 * Hand-inked European architectural facade builder (ligne-claire comic style!)
 */
function createIllustratedFacade(
  opts: {
    base: string;
    trim: string;
    glass: string;
    glassHi: string;
    rows: number;
    cols: number;
    seed: number;
    isBrick?: boolean;
    isGlassTower?: boolean;
    isShop?: boolean;
    isCivic?: boolean;
  },
  anisotropy: number,
): FacadePBRSet {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const { canvas: eCan, ctx: eCtx } = makeCanvas(size, size);
  const { canvas: rCan, ctx: rCtx } = makeCanvas(size, size);
  const rnd = pseudoRand(opts.seed);

  // Wall base
  ctx.fillStyle = opts.base;
  ctx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = opts.isGlassTower ? '#909090' : '#ececec';
  rCtx.fillRect(0, 0, size, size);

  // Subtle horizontal stone ashlar or brick courses
  if (opts.isBrick) {
    ctx.strokeStyle = 'rgba(54, 30, 22, 0.24)';
    ctx.lineWidth = 1.6;
    const bh = 16;
    for (let y = 0; y < size; y += bh) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
      const off = (Math.floor(y / bh) % 2) * 16;
      for (let x = off; x < size; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + bh);
        ctx.stroke();
      }
    }
  } else if (!opts.isGlassTower) {
    ctx.strokeStyle = INK_FAINT;
    ctx.lineWidth = 1.4;
    for (let y = 0; y < size; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  }

  const rowH = size / opts.rows;
  const colW = size / opts.cols;

  for (let r = 0; r < opts.rows; r++) {
    const ry = r * rowH;

    // Classic cornice / string course line between floors
    if (!opts.isGlassTower && r > 0) {
      ctx.fillStyle = opts.trim;
      ctx.fillRect(0, ry - 4, size, 8);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, ry - 4);
      ctx.lineTo(size, ry - 4);
      ctx.moveTo(0, ry + 4);
      ctx.lineTo(size, ry + 4);
      ctx.stroke();
    }

    // Ground-floor European shopfront row
    if (opts.isShop && r === opts.rows - 1) {
      const shopCols = Math.max(2, Math.floor(opts.cols / 2));
      const sw = size / shopCols;
      const fasciaColors = ['#8e2d25', '#2a5a4a', '#2c4c70', '#a66a2c'];
      for (let sc = 0; sc < shopCols; sc++) {
        const sx = sc * sw;
        const fc = fasciaColors[(sc + opts.seed) % fasciaColors.length];
        // Shop frame
        ctx.fillStyle = fc;
        ctx.fillRect(sx + 8, ry + 6, sw - 16, rowH - 12);
        // Large plate-glass shop window
        ctx.fillStyle = opts.glass;
        ctx.fillRect(sx + 18, ry + 28, sw - 36, rowH - 36);
        // Diagonal comic glass reflection streak
        ctx.fillStyle = opts.glassHi;
        ctx.beginPath();
        ctx.moveTo(sx + 26, ry + rowH - 10);
        ctx.lineTo(sx + 48, ry + 30);
        ctx.lineTo(sx + 66, ry + 30);
        ctx.lineTo(sx + 44, ry + rowH - 10);
        ctx.closePath();
        ctx.fill();
        // Warm glow for night
        eCtx.fillStyle = '#ffe5a8';
        eCtx.fillRect(sx + 18, ry + 28, sw - 36, rowH - 36);
        // Crisp dark ink border
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.strokeRect(sx + 8, ry + 6, sw - 16, rowH - 12);
        ctx.strokeRect(sx + 18, ry + 28, sw - 36, rowH - 36);
      }
      continue;
    }

    for (let c = 0; c < opts.cols; c++) {
      const cx = c * colW;
      const padX = opts.isGlassTower ? 4 : colW * 0.2;
      const padY = opts.isGlassTower ? 4 : rowH * 0.16;
      const wx = cx + padX;
      const wy = ry + padY;
      const ww = colW - padX * 2;
      const wh = rowH - padY * 2;

      // Stone sill & lintel on European facades
      if (!opts.isGlassTower) {
        ctx.fillStyle = opts.trim;
        ctx.fillRect(wx - 4, wy + wh, ww + 8, 6);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(wx - 4, wy + wh, ww + 8, 6);
      }

      // Window glass pane
      const isLit = rnd() > 0.56;
      ctx.fillStyle = opts.glass;
      ctx.fillRect(wx, wy, ww, wh);

      // Subtle diagonal architectural reflection slash (signature comic style!)
      ctx.fillStyle = opts.glassHi;
      ctx.beginPath();
      ctx.moveTo(wx + ww * 0.12, wy + wh);
      ctx.lineTo(wx + ww * 0.48, wy);
      ctx.lineTo(wx + ww * 0.68, wy);
      ctx.lineTo(wx + ww * 0.32, wy + wh);
      ctx.closePath();
      ctx.fill();

      // Night interior glow mask
      if (isLit) {
        eCtx.fillStyle = rnd() > 0.4 ? '#ffe09e' : '#ffd17a';
        eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      }
      rCtx.fillStyle = '#6e6e6e';
      rCtx.fillRect(wx, wy, ww, wh);

      // Crisp dark-ink window frame & mullions!
      ctx.strokeStyle = INK;
      ctx.lineWidth = opts.isGlassTower ? 2.5 : 3.2;
      ctx.strokeRect(wx, wy, ww, wh);

      if (!opts.isGlassTower || ww > 40) {
        ctx.lineWidth = 2;
        ctx.beginPath();
        // Vertical casement bar
        ctx.moveTo(wx + ww / 2, wy);
        ctx.lineTo(wx + ww / 2, wy + wh);
        // Horizontal transom bar
        ctx.moveTo(wx, wy + wh * (opts.isCivic ? 0.34 : 0.42));
        ctx.lineTo(wx + ww, wy + wh * (opts.isCivic ? 0.34 : 0.42));
        ctx.stroke();
      }

      // Optional tiny wrought-iron window rail on Haussmann apartments
      if (!opts.isGlassTower && !opts.isBrick && r < opts.rows - 1 && rnd() > 0.25) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(wx - 2, wy + wh - 10);
        ctx.lineTo(wx + ww + 2, wy + wh - 10);
        for (let b = wx + 4; b < wx + ww; b += 8) {
          ctx.moveTo(b, wy + wh - 10);
          ctx.lineTo(b, wy + wh);
        }
        ctx.stroke();
      }
    }
  }

  // Outer perimeter ink border
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  const map = finalizeTexture(canvas, anisotropy, true, true);
  const bumpMap = makeFlatBump(anisotropy, 128);
  const roughnessMap = finalizeTexture(rCan, anisotropy, false, true);
  const emissiveMap = finalizeTexture(eCan, anisotropy, true, true);
  return { map, bumpMap, roughnessMap, emissiveMap };
}

function createContactShadow(anisotropy: number): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 18, 64, 64, 62);
  g.addColorStop(0, 'rgba(38, 32, 26, 0.34)');
  g.addColorStop(0.7, 'rgba(38, 32, 26, 0.14)');
  g.addColorStop(1, 'rgba(38, 32, 26, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return finalizeTexture(canvas, anisotropy, true, false);
}

export function createProceduralTextureLibrary(maxAnisotropy: number): ProceduralTextureLibrary {
  const all: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    all.push(t);
    return t;
  };
  const trackSurface = (s: SurfacePBRSet): SurfacePBRSet => {
    track(s.map);
    track(s.bumpMap);
    track(s.roughnessMap);
    return s;
  };
  const trackFacade = (f: FacadePBRSet): FacadePBRSet => {
    track(f.map);
    track(f.bumpMap);
    track(f.roughnessMap);
    track(f.emissiveMap);
    return f;
  };

  const grass = trackSurface(createGrassSet(maxAnisotropy));
  const sand = track(createSandTexture(maxAnisotropy));
  const asphalt = trackSurface(createAsphaltSet(maxAnisotropy));
  const concrete = trackSurface(createConcreteSet(maxAnisotropy));
  const roofMembrane = trackSurface(createRoofMembraneSet(maxAnisotropy));
  const roadLocal = trackSurface(createRoadSet(false, maxAnisotropy));
  const roadAvenue = trackSurface(createRoadSet(true, maxAnisotropy));
  const helipad = track(createHelipadTexture(maxAnisotropy));
  const contactShadow = track(createContactShadow(maxAnisotropy));

  const awnings = {
    red: track(createAwningTexture('#b8382c', '#f6efe2', maxAnisotropy)),
    burgundy: track(createAwningTexture('#7c242b', '#f2e6d4', maxAnisotropy)),
    green: track(createAwningTexture('#2e664b', '#f3ecdc', maxAnisotropy)),
    mustard: track(createAwningTexture('#d1962c', '#f8f2e4', maxAnisotropy)),
  };

  const farmlandWheat = track(createFarmlandTexture('#e5d58c', 'rgba(182, 152, 74, 0.45)', maxAnisotropy));
  const farmlandGreen = track(createFarmlandTexture('#98b86a', 'rgba(84, 118, 52, 0.42)', maxAnisotropy));

  const facades = {
    // Classic cream Parisian Haussmann facade
    apartmentWarm: trackFacade(
      createIllustratedFacade(
        {
          base: '#eee3cf',
          trim: '#e0d2ba',
          glass: '#91b4cc',
          glassHi: 'rgba(235, 246, 255, 0.55)',
          rows: 6,
          cols: 4,
          seed: 101,
        },
        maxAnisotropy,
      ),
    ),
    // Modernist warm architectural concrete facade
    apartmentSlate: trackFacade(
      createIllustratedFacade(
        {
          base: '#d8d0c4',
          trim: '#c4bbb0',
          glass: '#86adc9',
          glassHi: 'rgba(235, 246, 255, 0.52)',
          rows: 6,
          cols: 4,
          seed: 202,
        },
        maxAnisotropy,
      ),
    ),
    // Red-terracotta European brick townhouse
    apartmentBrick: trackFacade(
      createIllustratedFacade(
        {
          base: '#a34a36',
          trim: '#ebe0ce',
          glass: '#89aec8',
          glassHi: 'rgba(230, 244, 255, 0.48)',
          rows: 5,
          cols: 4,
          seed: 303,
          isBrick: true,
        },
        maxAnisotropy,
      ),
    ),
    // Crisp illustrated blue curtain-wall office tower
    glassBlue: trackFacade(
      createIllustratedFacade(
        {
          base: '#6c92b0',
          trim: '#9eb8cc',
          glass: '#89b4d4',
          glassHi: 'rgba(240, 249, 255, 0.58)',
          rows: 8,
          cols: 6,
          seed: 404,
          isGlassTower: true,
        },
        maxAnisotropy,
      ),
    ),
    // Champagne/bronze illustrated office tower
    glassBronze: trackFacade(
      createIllustratedFacade(
        {
          base: '#b8a282',
          trim: '#d6c6ae',
          glass: '#9bb6c8',
          glassHi: 'rgba(255, 246, 224, 0.52)',
          rows: 8,
          cols: 5,
          seed: 505,
          isGlassTower: true,
        },
        maxAnisotropy,
      ),
    ),
    // Pale silver-grey residential high-rise
    glassSilver: trackFacade(
      createIllustratedFacade(
        {
          base: '#cfd4d8',
          trim: '#e4e8ec',
          glass: '#89b0cc',
          glassHi: 'rgba(242, 248, 255, 0.55)',
          rows: 8,
          cols: 5,
          seed: 606,
          isGlassTower: true,
        },
        maxAnisotropy,
      ),
    ),
    // European corner shopfront building
    retail: trackFacade(
      createIllustratedFacade(
        {
          base: '#efe5d2',
          trim: '#dfd2bb',
          glass: '#95b7ce',
          glassHi: 'rgba(235, 246, 255, 0.55)',
          rows: 4,
          cols: 4,
          seed: 707,
          isShop: true,
        },
        maxAnisotropy,
      ),
    ),
    // Industrial red-brick & steel factory
    industrial: trackFacade(
      createIllustratedFacade(
        {
          base: '#9b4a38',
          trim: '#c9bfb0',
          glass: '#7fa1b8',
          glassHi: 'rgba(225, 238, 248, 0.45)',
          rows: 3,
          cols: 6,
          seed: 808,
          isBrick: true,
        },
        maxAnisotropy,
      ),
    ),
    // Neoclassical cream travertine civic building
    civic: trackFacade(
      createIllustratedFacade(
        {
          base: '#f1e8d6',
          trim: '#e2d4ba',
          glass: '#8eaec6',
          glassHi: 'rgba(238, 246, 255, 0.52)',
          rows: 4,
          cols: 6,
          seed: 909,
          isCivic: true,
        },
        maxAnisotropy,
      ),
    ),
  };

  return {
    grass,
    sand,
    asphalt,
    concrete,
    roofMembrane,
    roadLocal,
    roadAvenue,
    helipad,
    awnings,
    farmlandWheat,
    farmlandGreen,
    facades,
    contactShadow,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
