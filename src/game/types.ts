export type BuildingCategory =
  | 'roads'
  | 'residential'
  | 'commercial'
  | 'industrial'
  | 'infrastructure'
  | 'transportation'
  | 'landmarks';

export type BuildingType =
  | 'road'
  | 'avenue'
  | 'bridge'
  | 'house'
  | 'apartment'
  | 'res_tower'
  | 'shop'
  | 'office'
  | 'mall'
  | 'factory'
  | 'power_solar'
  | 'school'
  | 'hospital'
  | 'police'
  | 'fire_station'
  | 'rail_station'
  | 'airport'
  | 'park'
  | 'stadium'
  | 'capitol'
  | 'monument';

export type KingdomStage =
  | 'Small Settlement'
  | 'Growing Town'
  | 'Developed City'
  | 'Metropolitan City'
  | 'Major Kingdom'
  | 'Global Empire';

export type ToolMode = 'select' | 'build' | 'demolish' | 'expand';

export type CameraPreset = 'balanced' | 'aerial' | 'street';

export type TimePreset = 'morning' | 'noon' | 'sunset' | 'night';

export interface BuildingDefinition {
  type: BuildingType;
  name: string;
  shortName: string;
  category: BuildingCategory;
  description: string;
  cost: number;
  maintenance: number;
  revenue: number;
  population: number;
  jobs: number;
  happiness: number;
  education: number;
  healthcare: number;
  safety: number;
  power: number; // positive = produces, negative = consumes
  trafficCapacity: number;
  buildSeconds: number;
  unlockPop: number;
  isRoad?: boolean;
  isBridge?: boolean;
  accentHex: string;
}

export interface PlacedBuilding {
  id: string;
  type: BuildingType;
  x: number; // grid coordinate 0..GRID_SIZE-1
  z: number; // grid coordinate 0..GRID_SIZE-1
  rot: number; // 0, 1, 2, 3 (90 deg steps)
  level: number; // 1..3
  progress: number; // 0..1 (1 = completed)
  variant: number; // architectural variation seed 0..3
}

export interface StageDefinition {
  stage: KingdomStage;
  minPop: number;
  reward: number;
  taxBonus: number;
  description: string;
}

export interface ResearchDefinition {
  id: string;
  name: string;
  description: string;
  cost: number;
  minPop: number;
  effectLabel: string;
}

export interface AchievementDefinition {
  id: string;
  name: string;
  description: string;
  reward: number;
  metric: 'population' | 'money' | 'buildings' | 'roads' | 'happiness' | 'sectors' | 'landmarks' | 'stage';
  threshold: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  kind: 'info' | 'success' | 'warning' | 'milestone';
  timestamp: number;
  read: boolean;
}

export interface EconomyMetrics {
  taxIncome: number;
  businessIncome: number;
  totalIncome: number;
  maintenanceCost: number;
  loanInterest: number;
  totalExpenses: number;
  netCashflow: number;
  housingCapacity: number;
  housingDemand: number; // 0..100
  jobsAvailable: number;
  employmentRate: number; // 0..100
  educationScore: number; // 0..100
  healthcareScore: number; // 0..100
  safetyScore: number; // 0..100
  crimeRate: number; // 0..100
  trafficCongestion: number; // 0..100
  powerProduced: number;
  powerUsed: number;
  score: number;
}

export interface CitySnapshot {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  slotIndex: number;
  stage: KingdomStage;
  money: number;
  population: number;
  happiness: number;
  score: number;
  taxRate: number;
  dayCount: number;
  timeOfDay: number;
  isPublic: boolean;
  loanDebt: number;
  unlockedSectors: string[];
  researchIds: string[];
  achievementIds: string[];
  buildings: PlacedBuilding[];
  updatedAtMs?: number;
}

export const GRID_SIZE = 25; // 25x25 tiles divided into 5x5 sectors of 5x5 tiles
export const SECTOR_SIZE = 5;
export const SECTOR_COUNT = 5;
export const TILE_SIZE = 4; // 4 world units per tile => 100x100 playable city valley
export const HALF_WORLD = (GRID_SIZE * TILE_SIZE) / 2;
