import { BUILDING_CATALOG } from './catalog';
import type { EconomyMetrics, PlacedBuilding } from './types';

export interface CityDemand {
  housing: number;   // H (0..100)
  shops: number;     // S (0..100)
  industry: number;  // I (0..100)
  offices: number;   // O (0..100)
  mostNeeded: 'housing' | 'shops' | 'industry' | 'offices';
  recommendations: string[];
}

function clampPct(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

/**
 * Derive live H/S/I/O demand percentages and actionable build recommendations
 * directly from the current city simulation state.
 */
export function computeCityDemand(
  population: number,
  economy: EconomyMetrics,
  buildings: PlacedBuilding[],
  happiness: number,
): CityDemand {
  let residentialCount = 0;
  let commercialCount = 0;
  let industrialCount = 0;
  let officeLikeCount = 0;
  let parkCount = 0;
  let healthCount = 0;
  let schoolCount = 0;

  for (const b of buildings) {
    const def = BUILDING_CATALOG[b.type];
    if (!def) continue;
    if (def.category === 'residential') residentialCount++;
    else if (def.category === 'commercial') {
      commercialCount++;
      if (b.type === 'office' || b.type === 'mall') officeLikeCount++;
    } else if (def.category === 'industrial') industrialCount++;
    else if (def.category === 'landmarks') parkCount++;
    if (def.healthcare > 0) healthCount++;
    if (def.education > 0) schoolCount++;
  }

  // Housing demand rises as population approaches housing capacity or jobs exceed workers
  const capRatio = economy.housingCapacity > 0 ? population / economy.housingCapacity : 1;
  const openVacancies = Math.max(0, economy.jobsAvailable - population);
  const housing = clampPct(
    Math.max(
      economy.housingDemand,
      capRatio * 68 + (openVacancies > 12 ? Math.min(35, (openVacancies / Math.max(10, population + 20)) * 55) : 12) + (residentialCount < 4 ? 22 : 0),
    ),
  );

  // Shops demand scales with residents relative to commercial storefronts
  const targetShops = Math.max(2, Math.ceil(population / 55));
  const shops = clampPct(((targetShops - commercialCount) / targetShops) * 80 + (population > 20 ? 22 : 10));

  // Industry demand scales with residents needing employment or low job ratio
  const targetJobs = Math.max(15, Math.ceil(population * 0.72));
  const jobGap = targetJobs - economy.jobsAvailable;
  const industry = clampPct(
    (jobGap > 0 ? (jobGap / targetJobs) * 85 : 22) + (industrialCount < 2 ? 25 : 0),
  );

  // Office demand rises with education index and city size
  const targetOffices = Math.max(1, Math.floor(population / 110));
  const offices = clampPct(
    (economy.educationScore * 0.55) +
      ((targetOffices - officeLikeCount) / Math.max(1, targetOffices)) * 45 -
      (population < 40 ? 25 : 0),
  );

  const pairs: Array<['housing' | 'shops' | 'industry' | 'offices', number]> = [
    ['housing', housing],
    ['shops', shops],
    ['industry', industry],
    ['offices', offices],
  ];
  pairs.sort((a, b) => b[1] - a[1]);
  const mostNeeded = pairs[0][0];

  const recommendations: string[] = [];
  if (economy.powerUsed > economy.powerProduced) {
    recommendations.push(`Power deficit (${economy.powerUsed}/${economy.powerProduced} MW): build a Solar Plant under Services.`);
  }
  if (housing >= 65 || population >= economy.housingCapacity * 0.85) {
    recommendations.push(`Housing is tight (${population}/${economy.housingCapacity}): build more Residential homes.`);
  }
  if (economy.employmentRate < 82) {
    recommendations.push(`Employment at ${economy.employmentRate}%: add Commercial or Industrial jobs.`);
  } else if (openVacancies > 20) {
    recommendations.push(`${openVacancies} open jobs available — attract newcomers with housing.`);
  }
  if (economy.healthcareScore < 55 && healthCount === 0) {
    recommendations.push('No clinic yet — build a Hospital under Services.');
  }
  if (economy.educationScore < 55 && schoolCount === 0) {
    recommendations.push('Education coverage is low — add a School to boost offices.');
  }
  if (happiness < 65 && parkCount < 2) {
    recommendations.push('Citizens want green space — place a Park under Parks.');
  }
  if (recommendations.length === 0) {
    const labelMap = {
      housing: 'Residential homes',
      shops: 'Commercial shops',
      industry: 'Industrial workshops',
      offices: 'Office towers',
    };
    recommendations.push(`City is balanced! Strongest demand is for ${labelMap[mostNeeded]} (${pairs[0][1]}%).`);
  }

  return { housing, shops, industry, offices, mostNeeded, recommendations: recommendations.slice(0, 4) };
}
