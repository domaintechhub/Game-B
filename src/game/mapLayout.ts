import { GRID_SIZE, HALF_WORLD, SECTOR_COUNT, SECTOR_SIZE, TILE_SIZE, type PlacedBuilding } from './types';

export function sectorKey(sx: number, sz: number): string {
  return `${sx},${sz}`;
}

export function tileToSector(gx: number, gz: number): { sx: number; sz: number } {
  return {
    sx: Math.floor(gx / SECTOR_SIZE),
    sz: Math.floor(gz / SECTOR_SIZE),
  };
}

export function sectorPurchaseCost(sx: number, sz: number): number {
  const center = Math.floor(SECTOR_COUNT / 2);
  const dist = Math.abs(sx - center) + Math.abs(sz - center);
  return Math.round(2200 + dist * 1650);
}

export function gridToWorld(gx: number, gz: number): { wx: number; wz: number } {
  return {
    wx: gx * TILE_SIZE - HALF_WORLD + TILE_SIZE / 2,
    wz: gz * TILE_SIZE - HALF_WORLD + TILE_SIZE / 2,
  };
}

export function worldToGrid(wx: number, wz: number): { gx: number; gz: number } {
  return {
    gx: Math.floor((wx + HALF_WORLD) / TILE_SIZE),
    gz: Math.floor((wz + HALF_WORLD) / TILE_SIZE),
  };
}

export function isValidGridCoord(gx: number, gz: number): boolean {
  return gx >= 0 && gx < GRID_SIZE && gz >= 0 && gz < GRID_SIZE;
}

/**
 * Deterministic winding river channel along X as a smooth sine curve of Z.
 * Returns river center grid X for a given grid Z.
 */
export function riverCenterGridX(gz: number): number {
  return 14.5 + Math.sin(gz * 0.28 + 0.5) * 2.1;
}

export function riverCenterWorldX(wz: number): number {
  const gz = (wz + HALF_WORLD) / TILE_SIZE - 0.5;
  return riverCenterGridX(gz) * TILE_SIZE - HALF_WORLD + TILE_SIZE / 2;
}

export function isRiverTile(gx: number, gz: number): boolean {
  const cx = riverCenterGridX(gz);
  return Math.abs(gx - cx) < 1.15;
}

export function isRiverBankWorld(wx: number, wz: number): number {
  const rx = riverCenterWorldX(wz);
  return Math.abs(wx - rx);
}

/**
 * Smooth rolling terrain height. Playable valley is near y = 0,
 * river dips below water level (-0.55), outer hills/mountains rise dramatically.
 */
export function groundHeightAt(wx: number, wz: number): number {
  const riverDist = isRiverBankWorld(wx, wz);
  const riverHalfWidth = TILE_SIZE * 1.45;
  let h = 0;

  // River depression smoothly carved across the valley
  if (riverDist < riverHalfWidth + 4.5) {
    const t = Math.max(0, Math.min(1, (riverDist - (riverHalfWidth - 1.5)) / 6.0));
    const smooth = t * t * (3 - 2 * t);
    h = -1.6 * (1 - smooth);
  }

  // Beyond playable city boundary, gently rise into picturesque hills and distant mountain peaks
  const distEdge = Math.max(Math.abs(wx) - (HALF_WORLD + 6), Math.abs(wz) - (HALF_WORLD + 6), 0);
  if (distEdge > 0 && riverDist > riverHalfWidth + 2) {
    const rise = Math.min(distEdge / 55, 1.8);
    const ridges =
      Math.sin(wx * 0.045) * Math.cos(wz * 0.042) * 8.5 +
      Math.sin(wx * 0.095 + wz * 0.07) * 3.8 +
      Math.cos(wx * 0.025 - wz * 0.03) * 6.0;
    const riverMask = Math.min(1, Math.max(0, (riverDist - (riverHalfWidth + 2)) / 18));
    h += Math.pow(rise, 1.55) * (10 + Math.abs(ridges)) * riverMask;
  }

  return h;
}

export const INITIAL_UNLOCKED_SECTORS: string[] = [
  sectorKey(1, 2),
  sectorKey(2, 2),
  sectorKey(2, 1),
  sectorKey(3, 2),
];

export function createStarterBuildings(): PlacedBuilding[] {
  const items: PlacedBuilding[] = [];
  let seq = 1;
  const push = (type: PlacedBuilding['type'], x: number, z: number, rot = 0, level = 1) => {
    items.push({
      id: `init_${seq++}`,
      type,
      x,
      z,
      rot,
      level,
      progress: 1,
      variant: (x * 7 + z * 13) % 4,
    });
  };

  // Central East-West Main Avenue (crossing the river with a stone bridge!)
  for (let x = 7; x <= 18; x++) {
    if (isRiverTile(x, 12)) {
      push('bridge', x, 12, 1, 1);
    } else {
      push('avenue', x, 12, 1, 1);
    }
  }

  // North-South West Boulevard (through unlocked central sector)
  for (let z = 7; z <= 14; z++) {
    if (z === 12) continue;
    push('road', 10, z, 0, 1);
  }

  // East riverbank connector road
  for (let z = 10; z <= 14; z++) {
    if (z === 12 || isRiverTile(17, z)) continue;
    push('road', 17, z, 0, 1);
  }

  // West loop cross-street
  for (let x = 7; x <= 12; x++) {
    if (x === 10 || isRiverTile(x, 9)) continue;
    push('road', x, 9, 1, 1);
  }

  // Iconic Royal Capitol Hall overlooking the central boulevard
  push('capitol', 11, 11, 2, 1);
  push('park', 11, 10, 0, 1);
  push('school', 12, 11, 2, 1);

  // Vibrant starter residential neighborhood
  push('house', 8, 10, 0, 1);
  push('house', 9, 10, 0, 1);
  push('house', 8, 11, 2, 1);
  push('house', 9, 11, 2, 1);
  push('apartment', 9, 13, 0, 1);
  push('house', 8, 13, 0, 1);
  push('apartment', 11, 13, 0, 1);

  // Commercial heart
  push('shop', 12, 13, 0, 1);
  push('shop', 12, 10, 1, 1);
  push('office', 11, 8, 2, 1);

  // Clean energy & public safety
  push('power_solar', 7, 11, 0, 1);
  push('police', 9, 8, 2, 1);

  // East bank fledgling industrial & commercial outpost across the bridge
  push('factory', 18, 11, 2, 1);
  push('shop', 16, 11, 2, 1);
  push('park', 16, 13, 0, 1);

  return items;
}
