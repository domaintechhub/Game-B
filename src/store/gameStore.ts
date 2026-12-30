import { create } from 'zustand';
import {
  type BuildingCategory,
  type BuildingType,
  type CameraPreset,
  type CitySnapshot,
  type EconomyMetrics,
  type KingdomStage,
  type NotificationItem,
  type PlacedBuilding,
  type TimePreset,
  type ToolMode,
} from '../game/types';
import {
  ACHIEVEMENTS,
  BUILDING_CATALOG,
  getStageForPopulation,
  RESEARCH_TREE,
} from '../game/catalog';
import {
  createStarterBuildings,
  INITIAL_UNLOCKED_SECTORS,
  isRiverTile,
  isValidGridCoord,
  sectorKey,
  sectorPurchaseCost,
  tileToSector,
} from '../game/mapLayout';
import { soundEngine } from '../game/audio';

const STORAGE_KEY = 'universal_king_local_save_v1';

export type NavDrawerTab =
  | 'overview'
  | 'economy'
  | 'research'
  | 'achievements'
  | 'kingdoms'
  | null;

interface GameState {
  // Active city data
  cityId: string;
  ownerId: string;
  ownerName: string;
  cityName: string;
  slotIndex: number;
  stage: KingdomStage;
  money: number;
  population: number;
  happiness: number;
  taxRate: number;
  dayCount: number;
  timeOfDay: number; // 0..24
  cycleTime: boolean;
  speed: 0 | 1 | 2 | 3;
  isPublic: boolean;
  loanDebt: number;
  unlockedSectors: string[];
  researchIds: string[];
  achievementIds: string[];
  buildings: PlacedBuilding[];
  economy: EconomyMetrics;

  // Visiting mode
  isVisiting: boolean;
  ownBackup: CitySnapshot | null;

  // UI & tool state
  toolMode: ToolMode;
  activeCategory: BuildingCategory;
  buildType: BuildingType;
  buildRot: number;
  selectedBuildingId: string | null;
  hoverCoords: { gx: number; gz: number } | null;
  activeDrawer: NavDrawerTab;
  showNotifications: boolean;
  hudCollapsed: boolean;
  cameraPreset: CameraPreset;
  soundEnabled: boolean;
  notifications: NotificationItem[];

  // Internal timers
  econTimer: number;
  saveTimer: number;

  // Actions
  setToolMode: (mode: ToolMode) => void;
  setActiveCategory: (cat: BuildingCategory) => void;
  selectBuildType: (type: BuildingType) => void;
  rotateBuild: () => void;
  setSelectedBuildingId: (id: string | null) => void;
  setHoverCoords: (coords: { gx: number; gz: number } | null) => void;
  setActiveDrawer: (tab: NavDrawerTab) => void;
  toggleNotifications: () => void;
  markAllNotificationsRead: () => void;
  toggleHudCollapsed: () => void;
  setCameraPreset: (preset: CameraPreset) => void;
  setSpeed: (speed: 0 | 1 | 2 | 3) => void;
  setTimeOfDay: (hour: number) => void;
  setTimePreset: (preset: TimePreset) => void;
  toggleCycleTime: () => void;
  toggleSound: () => void;
  setTaxRate: (rate: number) => void;
  renameCity: (name: string) => void;
  setIsPublic: (pub: boolean) => void;
  setOwnerIdentity: (uid: string, name: string) => void;

  // Core world mutations
  placeBuildingAt: (gx: number, gz: number, silentIfOccupied?: boolean) => boolean;
  demolishAt: (gx: number, gz: number) => boolean;
  demolishById: (id: string) => boolean;
  upgradeBuilding: (id: string) => boolean;
  rushConstruction: (id: string) => boolean;
  purchaseSectorAt: (gx: number, gz: number) => boolean;
  purchaseSectorCoords: (sx: number, sz: number) => boolean;
  takeLoan: (amount: number) => boolean;
  repayLoan: (amount: number) => boolean;
  unlockResearch: (researchId: string) => boolean;

  // Loop & persistence
  stepSimulation: (realDt: number) => void;
  addNotification: (title: string, body: string, kind: NotificationItem['kind']) => void;
  getSnapshot: () => CitySnapshot;
  loadSnapshot: (snap: CitySnapshot, asVisitor?: boolean) => void;
  exitVisitMode: () => void;
  createNewCity: (name: string, slotIndex: number) => void;
  saveLocal: () => void;
  loadLocal: () => boolean;
  getEffectiveBuildCost: (type: BuildingType) => number;
}

function makeId(prefix = 'b'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function computeEconomyAndHappiness(
  buildings: PlacedBuilding[],
  population: number,
  taxRate: number,
  loanDebt: number,
  researchIds: string[],
  stage: KingdomStage,
): { economy: EconomyMetrics; happiness: number } {
  const hasSolarResearch = researchIds.includes('solar_grid');
  const hasFiscalResearch = researchIds.includes('fiscal_reform');
  const hasTransitResearch = researchIds.includes('transit_automation');
  const hasWellnessResearch = researchIds.includes('civic_wellness');
  const hasImperialResearch = researchIds.includes('imperial_architecture');

  let housingCapacity = 0;
  let jobsAvailable = 0;
  let rawBusiness = 0;
  let maintenanceCost = 0;
  let rawHappiness = 58;
  let educationRaw = 0;
  let healthcareRaw = 0;
  let safetyRaw = 0;
  let powerProduced = 0;
  let powerUsed = 0;
  let trafficCapacity = 20;
  let landmarkBonus = 0;

  for (const b of buildings) {
    const def = BUILDING_CATALOG[b.type];
    if (!def) continue;
    const isBuilt = b.progress >= 1;
    const mult = isBuilt ? 1 + (b.level - 1) * 0.45 : 0;

    maintenanceCost += def.maintenance * (1 + (b.level - 1) * 0.25);

    if (!isBuilt) continue;

    housingCapacity += def.population * mult;
    jobsAvailable += def.jobs * mult;
    rawBusiness += def.revenue * mult;
    rawHappiness += def.happiness * (1 + (b.level - 1) * 0.2);
    educationRaw += def.education * mult;
    healthcareRaw += def.healthcare * mult;
    safetyRaw += def.safety * mult;
    trafficCapacity += def.trafficCapacity * mult;

    if (def.power > 0) {
      powerProduced += def.power * mult * (hasSolarResearch ? 1.35 : 1);
    } else if (def.power < 0) {
      powerUsed += Math.abs(def.power) * mult;
    }

    if (def.category === 'landmarks') {
      landmarkBonus += 80 * b.level;
    }
  }

  const stageObj = getStageForPopulation(population);
  const effectiveTaxMult = 1 + stageObj.taxBonus + (hasFiscalResearch ? 0.2 : 0);
  const taxIncome = Math.round(population * (taxRate * 0.42) * effectiveTaxMult);
  const businessIncome = Math.round(rawBusiness * (hasImperialResearch ? 1.25 : 1));
  const totalIncome = taxIncome + businessIncome;

  const loanInterest = Math.round(loanDebt * 0.015);
  const totalExpenses = Math.round(maintenanceCost + loanInterest);
  const netCashflow = totalIncome - totalExpenses;

  const popDenom = Math.max(80, population);
  const educationScore = Math.min(100, Math.round((educationRaw / (popDenom * 0.16)) * 100));
  const healthcareScore = Math.min(100, Math.round((healthcareRaw / (popDenom * 0.16)) * 100));
  const safetyScore = Math.min(100, Math.round((safetyRaw / (popDenom * 0.18)) * 100));
  const crimeRate = Math.max(4, Math.min(92, Math.round(62 - safetyScore * 0.56)));

  const effectiveTransitCap = trafficCapacity * (hasTransitResearch ? 1.4 : 1);
  const trafficCongestion = Math.max(
    4,
    Math.min(100, Math.round((population / Math.max(120, effectiveTransitCap * 1.15)) * 100)),
  );

  const employmentRate = population <= 0 ? 100 : Math.min(100, Math.round((jobsAvailable / Math.max(1, population * 0.58)) * 100));
  const housingDemand = housingCapacity <= 0 ? 100 : Math.max(5, Math.min(100, Math.round((population / housingCapacity) * 100)));

  // Compose citizen happiness from taxes, services, power, traffic, jobs, research
  let happiness = rawHappiness;
  happiness -= Math.max(0, (taxRate - 9) * 2.4);
  happiness += Math.max(0, (9 - taxRate) * 1.2);
  if (powerUsed > powerProduced) happiness -= 14;
  if (trafficCongestion > 72) happiness -= (trafficCongestion - 72) * 0.35;
  if (employmentRate < 70) happiness -= (70 - employmentRate) * 0.25;
  if (hasWellnessResearch) happiness += 12;
  happiness += (educationScore - 30) * 0.08;
  happiness += (healthcareScore - 30) * 0.08;
  happiness += (safetyScore - 30) * 0.08;

  const clampedHappiness = Math.max(12, Math.min(100, Math.round(happiness)));

  // Kingdom leaderboard score
  const stageIdx = ['Small Settlement', 'Growing Town', 'Developed City', 'Metropolitan City', 'Major Kingdom', 'Global Empire'].indexOf(stage);
  const score = Math.round(
    population * 12 +
    clampedHappiness * 15 +
    buildings.length * 40 +
    landmarkBonus * 3 +
    Math.max(0, stageIdx) * 800 +
    researchIds.length * 450,
  );

  return {
    happiness: clampedHappiness,
    economy: {
      taxIncome,
      businessIncome,
      totalIncome,
      maintenanceCost: Math.round(maintenanceCost),
      loanInterest,
      totalExpenses,
      netCashflow,
      housingCapacity: Math.round(housingCapacity),
      housingDemand,
      jobsAvailable: Math.round(jobsAvailable),
      employmentRate,
      educationScore,
      healthcareScore,
      safetyScore,
      crimeRate,
      trafficCongestion,
      powerProduced: Math.round(powerProduced),
      powerUsed: Math.round(powerUsed),
      score,
    },
  };
}

const STARTER_BUILDINGS = createStarterBuildings();
const STARTER_POP = 215;
const STARTER_CALC = computeEconomyAndHappiness(
  STARTER_BUILDINGS,
  STARTER_POP,
  9,
  0,
  [],
  'Small Settlement',
);

export const useGameStore = create<GameState>((set, get) => ({
  cityId: 'local_city_1',
  ownerId: 'local',
  ownerName: 'Sovereign Ruler',
  cityName: 'New Aurelia',
  slotIndex: 1,
  stage: 'Small Settlement',
  money: 28500,
  population: STARTER_POP,
  happiness: STARTER_CALC.happiness,
  taxRate: 9,
  dayCount: 1,
  timeOfDay: 10.5,
  cycleTime: true,
  speed: 1,
  isPublic: true,
  loanDebt: 0,
  unlockedSectors: [...INITIAL_UNLOCKED_SECTORS],
  researchIds: [],
  achievementIds: [],
  buildings: STARTER_BUILDINGS,
  economy: STARTER_CALC.economy,

  isVisiting: false,
  ownBackup: null,

  toolMode: 'select',
  activeCategory: 'residential',
  buildType: 'house',
  buildRot: 0,
  selectedBuildingId: null,
  hoverCoords: null,
  activeDrawer: null,
  showNotifications: false,
  hudCollapsed: false,
  cameraPreset: 'balanced',
  soundEnabled: true,
  notifications: [
    {
      id: 'welcome_1',
      title: 'Welcome to New Aurelia',
      body: 'Your settlement is thriving along the river valley. Build homes, roads, and landmarks to expand into a Global Empire.',
      kind: 'milestone',
      timestamp: Date.now(),
      read: false,
    },
  ],

  econTimer: 0,
  saveTimer: 0,

  setToolMode: (toolMode) => {
    soundEngine.playClick();
    set({ toolMode, selectedBuildingId: toolMode === 'select' ? get().selectedBuildingId : null });
  },

  setActiveCategory: (activeCategory) => {
    soundEngine.playClick();
    const first = Object.values(BUILDING_CATALOG).find((b) => b.category === activeCategory);
    set({
      activeCategory,
      toolMode: 'build',
      buildType: first ? first.type : get().buildType,
      selectedBuildingId: null,
    });
  },

  selectBuildType: (buildType) => {
    soundEngine.playClick();
    set({
      buildType,
      activeCategory: BUILDING_CATALOG[buildType].category,
      toolMode: 'build',
      selectedBuildingId: null,
    });
  },

  rotateBuild: () => {
    soundEngine.playClick();
    set((s) => ({ buildRot: (s.buildRot + 1) % 4 }));
  },

  setSelectedBuildingId: (selectedBuildingId) => set({ selectedBuildingId }),
  setHoverCoords: (hoverCoords) => set({ hoverCoords }),
  setActiveDrawer: (tab) => {
    soundEngine.playClick();
    set((s) => ({ activeDrawer: s.activeDrawer === tab ? null : tab, showNotifications: false }));
  },
  toggleNotifications: () => {
    soundEngine.playClick();
    set((s) => ({
      showNotifications: !s.showNotifications,
      activeDrawer: !s.showNotifications ? null : s.activeDrawer,
    }));
  },
  markAllNotificationsRead: () =>
    set((s) => ({ notifications: s.notifications.map((n) => ({ ...n, read: true })) })),
  toggleHudCollapsed: () => set((s) => ({ hudCollapsed: !s.hudCollapsed })),
  setCameraPreset: (cameraPreset) => {
    soundEngine.playClick();
    set({ cameraPreset });
  },
  setSpeed: (speed) => {
    soundEngine.playClick();
    set({ speed });
  },
  setTimeOfDay: (hour) => set({ timeOfDay: ((hour % 24) + 24) % 24 }),
  setTimePreset: (preset) => {
    soundEngine.playClick();
    const map: Record<TimePreset, number> = {
      morning: 7.4,
      noon: 12.2,
      sunset: 17.55,
      night: 22.3,
    };
    set({ timeOfDay: map[preset], cycleTime: false });
  },
  toggleCycleTime: () => set((s) => ({ cycleTime: !s.cycleTime })),
  toggleSound: () =>
    set((s) => {
      const next = !s.soundEnabled;
      soundEngine.setEnabled(next);
      return { soundEnabled: next };
    }),

  setTaxRate: (rate) => {
    const clamped = Math.max(1, Math.min(25, Math.round(rate)));
    const s = get();
    const calc = computeEconomyAndHappiness(
      s.buildings,
      s.population,
      clamped,
      s.loanDebt,
      s.researchIds,
      s.stage,
    );
    set({ taxRate: clamped, economy: calc.economy, happiness: calc.happiness });
  },

  renameCity: (name) => {
    const clean = name.trim().slice(0, 48);
    if (clean) set({ cityName: clean });
  },

  setIsPublic: (isPublic) => set({ isPublic }),

  setOwnerIdentity: (uid, name) =>
    set((s) => ({
      ownerId: uid,
      ownerName: name.slice(0, 60) || s.ownerName,
      cityId: s.cityId.startsWith('local_') ? `city_${uid.slice(0, 14)}_${s.slotIndex}` : s.cityId,
    })),

  getEffectiveBuildCost: (type) => {
    const def = BUILDING_CATALOG[type];
    if (!def) return 0;
    const discount = get().researchIds.includes('urban_planning') ? 0.85 : 1;
    return Math.round(def.cost * discount);
  },

  placeBuildingAt: (gx, gz, silentIfOccupied = false) => {
    const s = get();
    if (s.isVisiting) return false;
    if (!isValidGridCoord(gx, gz)) return false;

    const def = BUILDING_CATALOG[s.buildType];
    if (!def) return false;

    const { sx, sz } = tileToSector(gx, gz);
    if (!s.unlockedSectors.includes(sectorKey(sx, sz))) {
      if (!silentIfOccupied) {
        soundEngine.playError();
        s.addNotification('Land Locked', 'Purchase this sector in Expand Land mode first.', 'warning');
      }
      return false;
    }

    if (s.population < def.unlockPop) {
      soundEngine.playError();
      s.addNotification(
        'Building Locked',
        `${def.name} requires a population of ${def.unlockPop.toLocaleString()}.`,
        'warning',
      );
      return false;
    }

    const occupied = s.buildings.some((b) => b.x === gx && b.z === gz);
    if (occupied) {
      if (!silentIfOccupied) soundEngine.playError();
      return false;
    }

    const river = isRiverTile(gx, gz);
    if (def.isBridge && !river) {
      soundEngine.playError();
      s.addNotification('Bridge Placement', 'Bridges can only be constructed over the river.', 'warning');
      return false;
    }
    if (!def.isBridge && river) {
      soundEngine.playError();
      s.addNotification('River Tile', 'Use the River Bridge tool to cross the water.', 'warning');
      return false;
    }

    const cost = s.getEffectiveBuildCost(s.buildType);
    if (s.money < cost) {
      soundEngine.playError();
      s.addNotification('Insufficient Funds', `Need $${cost.toLocaleString()} to build ${def.name}.`, 'warning');
      return false;
    }

    if (s.buildings.length >= 445) {
      soundEngine.playError();
      s.addNotification('Capacity Reached', 'Maximum structures reached for this city map.', 'warning');
      return false;
    }

    const newBuilding: PlacedBuilding = {
      id: makeId(def.isRoad ? 'rd' : 'bl'),
      type: s.buildType,
      x: gx,
      z: gz,
      rot: s.buildRot,
      level: 1,
      progress: def.isRoad ? 1 : 0.08,
      variant: (gx * 5 + gz * 11 + s.buildings.length) % 4,
    };

    const nextBuildings = [...s.buildings, newBuilding];
    const calc = computeEconomyAndHappiness(
      nextBuildings,
      s.population,
      s.taxRate,
      s.loanDebt,
      s.researchIds,
      s.stage,
    );

    soundEngine.playPlace(Boolean(def.isRoad));
    set({
      money: s.money - cost,
      buildings: nextBuildings,
      economy: calc.economy,
      happiness: calc.happiness,
      selectedBuildingId: def.isRoad ? null : newBuilding.id,
    });
    return true;
  },

  demolishAt: (gx, gz) => {
    const s = get();
    if (s.isVisiting) return false;
    const target = s.buildings.find((b) => b.x === gx && b.z === gz);
    if (!target) return false;
    return s.demolishById(target.id);
  },

  demolishById: (id) => {
    const s = get();
    if (s.isVisiting) return false;
    const target = s.buildings.find((b) => b.id === id);
    if (!target) return false;
    const def = BUILDING_CATALOG[target.type];
    const refund = Math.round((def?.cost || 0) * 0.5);
    const nextBuildings = s.buildings.filter((b) => b.id !== id);
    const calc = computeEconomyAndHappiness(
      nextBuildings,
      s.population,
      s.taxRate,
      s.loanDebt,
      s.researchIds,
      s.stage,
    );
    soundEngine.playDemolish();
    set({
      buildings: nextBuildings,
      money: s.money + refund,
      economy: calc.economy,
      happiness: calc.happiness,
      selectedBuildingId: s.selectedBuildingId === id ? null : s.selectedBuildingId,
    });
    return true;
  },

  upgradeBuilding: (id) => {
    const s = get();
    if (s.isVisiting) return false;
    const target = s.buildings.find((b) => b.id === id);
    if (!target || target.level >= 3 || target.progress < 1) return false;
    const def = BUILDING_CATALOG[target.type];
    if (!def || def.isRoad) return false;
    const cost = Math.round(def.cost * (0.75 * target.level));
    if (s.money < cost) {
      soundEngine.playError();
      s.addNotification('Insufficient Funds', `Upgrading requires $${cost.toLocaleString()}.`, 'warning');
      return false;
    }

    const nextBuildings = s.buildings.map((b) =>
      b.id === id ? { ...b, level: b.level + 1 } : b,
    );
    const calc = computeEconomyAndHappiness(
      nextBuildings,
      s.population,
      s.taxRate,
      s.loanDebt,
      s.researchIds,
      s.stage,
    );
    soundEngine.playUpgrade();
    set({
      money: s.money - cost,
      buildings: nextBuildings,
      economy: calc.economy,
      happiness: calc.happiness,
    });
    s.addNotification('Structure Upgraded', `${def.name} reached Level ${target.level + 1}.`, 'success');
    return true;
  },

  rushConstruction: (id) => {
    const s = get();
    if (s.isVisiting) return false;
    const target = s.buildings.find((b) => b.id === id);
    if (!target || target.progress >= 1) return false;
    const fee = 150;
    if (s.money < fee) {
      soundEngine.playError();
      return false;
    }
    const nextBuildings = s.buildings.map((b) =>
      b.id === id ? { ...b, progress: 1 } : b,
    );
    const calc = computeEconomyAndHappiness(
      nextBuildings,
      s.population,
      s.taxRate,
      s.loanDebt,
      s.researchIds,
      s.stage,
    );
    soundEngine.playUpgrade();
    set({
      money: s.money - fee,
      buildings: nextBuildings,
      economy: calc.economy,
      happiness: calc.happiness,
    });
    return true;
  },

  purchaseSectorAt: (gx, gz) => {
    const { sx, sz } = tileToSector(gx, gz);
    return get().purchaseSectorCoords(sx, sz);
  },

  purchaseSectorCoords: (sx, sz) => {
    const s = get();
    if (s.isVisiting) return false;
    if (sx < 0 || sx >= 5 || sz < 0 || sz >= 5) return false;
    const key = sectorKey(sx, sz);
    if (s.unlockedSectors.includes(key)) return false;
    const cost = sectorPurchaseCost(sx, sz);
    if (s.money < cost) {
      soundEngine.playError();
      s.addNotification('Insufficient Funds', `Need $${cost.toLocaleString()} to annex Sector (${sx + 1},${sz + 1}).`, 'warning');
      return false;
    }
    soundEngine.playMilestone();
    set({
      money: s.money - cost,
      unlockedSectors: [...s.unlockedSectors, key],
    });
    s.addNotification('Kingdom Expanded', `Acquired Sector (${sx + 1},${sz + 1}) for $${cost.toLocaleString()}.`, 'milestone');
    return true;
  },

  takeLoan: (amount) => {
    const s = get();
    if (s.isVisiting) return false;
    const safe = Math.max(0, Math.round(amount));
    if (s.loanDebt + safe > 75000) {
      soundEngine.playError();
      s.addNotification('Credit Limit Reached', 'Maximum kingdom debt is $75,000.', 'warning');
      return false;
    }
    const nextDebt = s.loanDebt + safe;
    const calc = computeEconomyAndHappiness(
      s.buildings,
      s.population,
      s.taxRate,
      nextDebt,
      s.researchIds,
      s.stage,
    );
    soundEngine.playCoin();
    set({
      money: s.money + safe,
      loanDebt: nextDebt,
      economy: calc.economy,
    });
    s.addNotification('Royal Loan Issued', `Borrowed $${safe.toLocaleString()}. Interest is collected each cycle.`, 'info');
    return true;
  },

  repayLoan: (amount) => {
    const s = get();
    if (s.isVisiting || s.loanDebt <= 0) return false;
    const pay = Math.min(s.loanDebt, Math.max(0, Math.round(amount)));
    if (s.money < pay) {
      soundEngine.playError();
      s.addNotification('Insufficient Funds', `Need $${pay.toLocaleString()} to repay debt.`, 'warning');
      return false;
    }
    const nextDebt = s.loanDebt - pay;
    const calc = computeEconomyAndHappiness(
      s.buildings,
      s.population,
      s.taxRate,
      nextDebt,
      s.researchIds,
      s.stage,
    );
    soundEngine.playCoin();
    set({
      money: s.money - pay,
      loanDebt: nextDebt,
      economy: calc.economy,
    });
    s.addNotification('Debt Repaid', `Paid down $${pay.toLocaleString()} of royal debt.`, 'success');
    return true;
  },

  unlockResearch: (researchId) => {
    const s = get();
    if (s.isVisiting || s.researchIds.includes(researchId)) return false;
    const tech = RESEARCH_TREE.find((r) => r.id === researchId);
    if (!tech) return false;
    if (s.population < tech.minPop) {
      soundEngine.playError();
      s.addNotification('Requirement Unmet', `${tech.name} requires ${tech.minPop.toLocaleString()} citizens.`, 'warning');
      return false;
    }
    if (s.money < tech.cost) {
      soundEngine.playError();
      s.addNotification('Insufficient Funds', `Research requires $${tech.cost.toLocaleString()}.`, 'warning');
      return false;
    }
    const nextResearch = [...s.researchIds, researchId];
    const calc = computeEconomyAndHappiness(
      s.buildings,
      s.population,
      s.taxRate,
      s.loanDebt,
      nextResearch,
      s.stage,
    );
    soundEngine.playMilestone();
    set({
      money: s.money - tech.cost,
      researchIds: nextResearch,
      economy: calc.economy,
      happiness: calc.happiness,
    });
    s.addNotification('Research Completed', `${tech.name}: ${tech.effectLabel}.`, 'milestone');
    return true;
  },

  stepSimulation: (realDt) => {
    const s = get();
    const dt = Math.min(0.25, realDt);
    const speedMult = s.speed;

    // Gentle day-night progression even when paused? Only advance when speed > 0 & cycleTime
    let nextTime = s.timeOfDay;
    if (s.cycleTime && speedMult > 0) {
      nextTime = (s.timeOfDay + dt * 0.14 * speedMult) % 24;
    }

    if (speedMult === 0 || s.isVisiting) {
      if (nextTime !== s.timeOfDay) set({ timeOfDay: nextTime });
      return;
    }

    const simDt = dt * speedMult;

    // Advance active building construction
    let buildingsChanged = false;
    const finishedNames: string[] = [];
    const nextBuildings = s.buildings.map((b) => {
      if (b.progress >= 1) return b;
      const def = BUILDING_CATALOG[b.type];
      const dur = Math.max(0.4, def?.buildSeconds ?? 4);
      const nextP = Math.min(1, b.progress + simDt / dur);
      buildingsChanged = true;
      if (nextP >= 1 && b.progress < 1) {
        finishedNames.push(def?.name ?? 'Building');
      }
      return { ...b, progress: nextP };
    });

    let nextEconTimer = s.econTimer + simDt;
    let nextSaveTimer = s.saveTimer + dt;
    let nextDay = s.dayCount;
    let nextMoney = s.money;
    let nextPop = s.population;
    let nextStage = s.stage;
    let nextAchievements = s.achievementIds;
    const newNotes: NotificationItem[] = [];

    if (finishedNames.length > 0) {
      soundEngine.playUpgrade();
      finishedNames.forEach((name) => {
        newNotes.push({
          id: makeId('n'),
          title: 'Construction Complete',
          body: `${name} is now open and serving the city.`,
          kind: 'success',
          timestamp: Date.now(),
          read: false,
        });
      });
    }

    // Economic & population tick every 4 sim seconds (~1 in-game day)
    if (nextEconTimer >= 4.0) {
      nextEconTimer -= 4.0;
      nextDay += 1;

      const calc = computeEconomyAndHappiness(
        nextBuildings,
        nextPop,
        s.taxRate,
        s.loanDebt,
        s.researchIds,
        nextStage,
      );

      // Collect treasury cashflow
      nextMoney += Math.round(calc.economy.netCashflow * 0.45);
      if (nextMoney < 0 && s.money >= 0) {
        newNotes.push({
          id: makeId('n'),
          title: 'Treasury Deficit Warning',
          body: 'Your city treasury fell below zero. Adjust taxes, cut upkeep, or take a temporary loan.',
          kind: 'warning',
          timestamp: Date.now(),
          read: false,
        });
      }

      // Population smoothly trends toward housing capacity based on happiness
      const targetPop = Math.round(
        calc.economy.housingCapacity * (0.55 + (calc.happiness / 100) * 0.45),
      );
      if (targetPop > nextPop) {
        const growth = Math.max(1, Math.ceil((targetPop - nextPop) * 0.14));
        nextPop = Math.min(targetPop, nextPop + growth);
      } else if (targetPop < nextPop && calc.happiness < 42) {
        const decline = Math.max(1, Math.ceil((nextPop - targetPop) * 0.08));
        nextPop = Math.max(0, nextPop - decline);
      }

      // Stage advancement check
      const stageDef = getStageForPopulation(nextPop);
      const stagesOrder: KingdomStage[] = [
        'Small Settlement',
        'Growing Town',
        'Developed City',
        'Metropolitan City',
        'Major Kingdom',
        'Global Empire',
      ];
      if (stagesOrder.indexOf(stageDef.stage) > stagesOrder.indexOf(nextStage)) {
        nextStage = stageDef.stage;
        nextMoney += stageDef.reward;
        soundEngine.playMilestone();
        newNotes.push({
          id: makeId('n'),
          title: `Kingdom Reached: ${stageDef.stage}`,
          body: `Awarded $${stageDef.reward.toLocaleString()} crown grant and +${Math.round(stageDef.taxBonus * 100)}% tax efficiency.`,
          kind: 'milestone',
          timestamp: Date.now(),
          read: false,
        });
      }

      // Achievement checks
      const roadsCount = nextBuildings.filter((b) => BUILDING_CATALOG[b.type]?.isRoad).length;
      const landmarkCount = nextBuildings.filter((b) => BUILDING_CATALOG[b.type]?.category === 'landmarks').length;
      const stageIdx = stagesOrder.indexOf(nextStage);
      for (const ach of ACHIEVEMENTS) {
        if (nextAchievements.includes(ach.id)) continue;
        let met = false;
        if (ach.metric === 'population' && nextPop >= ach.threshold) met = true;
        else if (ach.metric === 'money' && nextMoney >= ach.threshold) met = true;
        else if (ach.metric === 'buildings' && nextBuildings.length >= ach.threshold) met = true;
        else if (ach.metric === 'roads' && roadsCount >= ach.threshold) met = true;
        else if (ach.metric === 'happiness' && calc.happiness >= ach.threshold) met = true;
        else if (ach.metric === 'sectors' && s.unlockedSectors.length >= ach.threshold) met = true;
        else if (ach.metric === 'landmarks' && landmarkCount >= ach.threshold) met = true;
        else if (ach.metric === 'stage' && stageIdx >= ach.threshold) met = true;

        if (met) {
          nextAchievements = [...nextAchievements, ach.id];
          nextMoney += ach.reward;
          soundEngine.playMilestone();
          newNotes.push({
            id: makeId('n'),
            title: `Achievement: ${ach.name}`,
            body: `Earned $${ach.reward.toLocaleString()} bonus.`,
            kind: 'milestone',
            timestamp: Date.now(),
            read: false,
          });
        }
      }

      const finalCalc = computeEconomyAndHappiness(
        nextBuildings,
        nextPop,
        s.taxRate,
        s.loanDebt,
        s.researchIds,
        nextStage,
      );

      set({
        buildings: nextBuildings,
        money: nextMoney,
        population: nextPop,
        stage: nextStage,
        dayCount: nextDay,
        timeOfDay: nextTime,
        econTimer: nextEconTimer,
        saveTimer: nextSaveTimer,
        happiness: finalCalc.happiness,
        economy: finalCalc.economy,
        achievementIds: nextAchievements,
        notifications: newNotes.length > 0 ? [...newNotes, ...s.notifications].slice(0, 30) : s.notifications,
      });
    } else if (buildingsChanged) {
      const calc = computeEconomyAndHappiness(
        nextBuildings,
        s.population,
        s.taxRate,
        s.loanDebt,
        s.researchIds,
        s.stage,
      );
      set({
        buildings: nextBuildings,
        timeOfDay: nextTime,
        econTimer: nextEconTimer,
        saveTimer: nextSaveTimer,
        economy: calc.economy,
        happiness: calc.happiness,
        notifications: newNotes.length > 0 ? [...newNotes, ...s.notifications].slice(0, 30) : s.notifications,
      });
    } else {
      set({
        timeOfDay: nextTime,
        econTimer: nextEconTimer,
        saveTimer: nextSaveTimer,
      });
    }

    // Gentle local autosave every 15s
    if (nextSaveTimer >= 15) {
      set({ saveTimer: 0 });
      get().saveLocal();
    }
  },

  addNotification: (title, body, kind) =>
    set((s) => ({
      notifications: [
        { id: makeId('n'), title, body, kind, timestamp: Date.now(), read: false },
        ...s.notifications,
      ].slice(0, 30),
    })),

  getSnapshot: () => {
    const s = get();
    return {
      id: s.cityId,
      ownerId: s.ownerId,
      ownerName: s.ownerName,
      name: s.cityName,
      slotIndex: s.slotIndex,
      stage: s.stage,
      money: s.money,
      population: s.population,
      happiness: s.happiness,
      score: s.economy.score,
      taxRate: s.taxRate,
      dayCount: s.dayCount,
      timeOfDay: s.timeOfDay,
      isPublic: s.isPublic,
      loanDebt: s.loanDebt,
      unlockedSectors: s.unlockedSectors,
      researchIds: s.researchIds,
      achievementIds: s.achievementIds,
      buildings: s.buildings,
      updatedAtMs: Date.now(),
    };
  },

  loadSnapshot: (snap, asVisitor = false) => {
    const s = get();
    const calc = computeEconomyAndHappiness(
      snap.buildings,
      snap.population,
      snap.taxRate,
      snap.loanDebt,
      snap.researchIds,
      snap.stage,
    );
    set({
      ownBackup: asVisitor && !s.isVisiting ? s.getSnapshot() : asVisitor ? s.ownBackup : null,
      isVisiting: asVisitor,
      cityId: snap.id,
      ownerId: snap.ownerId,
      ownerName: snap.ownerName,
      cityName: snap.name,
      slotIndex: snap.slotIndex,
      stage: snap.stage,
      money: snap.money,
      population: snap.population,
      happiness: calc.happiness,
      taxRate: snap.taxRate,
      dayCount: snap.dayCount,
      timeOfDay: snap.timeOfDay,
      isPublic: snap.isPublic,
      loanDebt: snap.loanDebt,
      unlockedSectors: snap.unlockedSectors.length ? snap.unlockedSectors : [...INITIAL_UNLOCKED_SECTORS],
      researchIds: snap.researchIds || [],
      achievementIds: snap.achievementIds || [],
      buildings: snap.buildings || [],
      economy: calc.economy,
      selectedBuildingId: null,
      toolMode: 'select',
    });
  },

  exitVisitMode: () => {
    const backup = get().ownBackup;
    if (backup) {
      get().loadSnapshot(backup, false);
    }
  },

  createNewCity: (name, slotIndex) => {
    const s = get();
    const buildings = createStarterBuildings();
    const pop = 160;
    const calc = computeEconomyAndHappiness(buildings, pop, 9, 0, [], 'Small Settlement');
    const id = s.ownerId !== 'local' ? `city_${s.ownerId.slice(0, 14)}_${slotIndex}` : `local_city_${slotIndex}`;
    set({
      cityId: id,
      cityName: name.trim().slice(0, 48) || `Kingdom ${slotIndex}`,
      slotIndex,
      stage: 'Small Settlement',
      money: 28500,
      population: pop,
      happiness: calc.happiness,
      taxRate: 9,
      dayCount: 1,
      timeOfDay: 10.5,
      isPublic: true,
      loanDebt: 0,
      unlockedSectors: [...INITIAL_UNLOCKED_SECTORS],
      researchIds: [],
      achievementIds: [],
      buildings,
      economy: calc.economy,
      isVisiting: false,
      ownBackup: null,
      selectedBuildingId: null,
    });
    get().saveLocal();
  },

  saveLocal: () => {
    try {
      const s = get();
      if (s.isVisiting) return;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s.getSnapshot()));
    } catch {
      // ignore storage quota errors
    }
  },

  loadLocal: () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as CitySnapshot;
      if (!parsed || !Array.isArray(parsed.buildings)) return false;
      get().loadSnapshot(parsed, false);
      return true;
    } catch {
      return false;
    }
  },
}));
