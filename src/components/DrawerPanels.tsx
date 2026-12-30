import { useState, useEffect, useMemo } from 'react';
import {
  Award,
  CheckCircle2,
  Cloud,
  Coins,
  Compass,
  Eye,
  FlaskConical,
  Globe2,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import {
  ACHIEVEMENTS,
  BUILDING_CATALOG,
  getNextStage,
  RESEARCH_TREE,
} from '../game/catalog';
import { computeCityDemand } from '../game/demand';
import {
  deleteCloudCity,
  fetchLeaderboard,
  fetchPublicCity,
  listUserCities,
  saveCityToCloud,
  type LeaderboardEntry,
} from '../lib/cloudSync';
import type { CitySnapshot } from '../game/types';
import type { ChatMessage, PresenceMember } from '../lib/multiplayer';
import { soundEngine } from '../game/audio';

interface DrawerPanelsProps {
  isSignedIn: boolean;
  userDisplayName: string | null;
  userEmail: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onlineCount: number;
  roomMembers: PresenceMember[];
  chatMessages: ChatMessage[];
  onSendChat: (text: string) => void;
  onManualCloudSave: () => Promise<void>;
}

function MetricRow({ label, value, color = 'text-[#2a241f]' }: { label: string; value: string; color?: string }) {
  return (
    <div className="py-1.5 flex items-center justify-between text-xs">
      <span className="text-[#6a5d50]">{label}</span>
      <span className={`font-mono-num font-semibold ${color}`}>{value}</span>
    </div>
  );
}

function HatchBarRow({
  label,
  pct,
  valueText,
  barClass,
}: {
  label: string;
  pct: number;
  valueText: string;
  barClass: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  return (
    <div className="grid grid-cols-[96px_1fr_auto] items-center gap-2 text-[11px]">
      <span className="text-[#4a4037] truncate">{label}</span>
      <div className="uk-hatch-track h-[9px]">
        <div
          className={`${barClass} h-full transition-all duration-300`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="font-mono-num font-semibold text-[#2a241f] text-right min-w-[44px] whitespace-nowrap">
        {valueText}
      </span>
    </div>
  );
}

export function DrawerPanels({
  isSignedIn,
  userDisplayName,
  userEmail,
  onSignIn,
  onSignOut,
  onlineCount,
  roomMembers,
  chatMessages,
  onSendChat,
  onManualCloudSave,
}: DrawerPanelsProps) {
  const activeDrawer = useGameStore((s) => s.activeDrawer);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);
  const cityName = useGameStore((s) => s.cityName);
  const renameCity = useGameStore((s) => s.renameCity);
  const isPublic = useGameStore((s) => s.isPublic);
  const setIsPublic = useGameStore((s) => s.setIsPublic);
  const stage = useGameStore((s) => s.stage);
  const population = useGameStore((s) => s.population);
  const money = useGameStore((s) => s.money);
  const happiness = useGameStore((s) => s.happiness);
  const economy = useGameStore((s) => s.economy);
  const taxRate = useGameStore((s) => s.taxRate);
  const setTaxRate = useGameStore((s) => s.setTaxRate);
  const loanDebt = useGameStore((s) => s.loanDebt);
  const takeLoan = useGameStore((s) => s.takeLoan);
  const repayLoan = useGameStore((s) => s.repayLoan);
  const researchIds = useGameStore((s) => s.researchIds);
  const unlockResearch = useGameStore((s) => s.unlockResearch);
  const achievementIds = useGameStore((s) => s.achievementIds);
  const buildings = useGameStore((s) => s.buildings);
  const unlockedSectors = useGameStore((s) => s.unlockedSectors);
  const isVisiting = useGameStore((s) => s.isVisiting);
  const setToolMode = useGameStore((s) => s.setToolMode);
  const loadSnapshot = useGameStore((s) => s.loadSnapshot);
  const createNewCity = useGameStore((s) => s.createNewCity);
  const addNotification = useGameStore((s) => s.addNotification);

  const [nameDraft, setNameDraft] = useState(cityName);
  const [newCityName, setNewCityName] = useState('Aurelia Heights');
  const [savedCities, setSavedCities] = useState<CitySnapshot[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loadingOnline, setLoadingOnline] = useState(false);
  const [chatInput, setChatInput] = useState('');

  useEffect(() => {
    setNameDraft(cityName);
  }, [cityName]);

  useEffect(() => {
    if (activeDrawer !== 'kingdoms') return;
    let active = true;
    setLoadingOnline(true);
    Promise.all([
      fetchLeaderboard(),
      isSignedIn ? listUserCities() : Promise.resolve([]),
    ])
      .then(([lb, cities]) => {
        if (!active) return;
        setLeaderboard(lb);
        setSavedCities(cities);
      })
      .finally(() => {
        if (active) setLoadingOnline(false);
      });
    return () => {
      active = false;
    };
  }, [activeDrawer, isSignedIn]);

  const demand = useMemo(
    () => computeCityDemand(population, economy, buildings, happiness),
    [population, economy, buildings, happiness],
  );

  if (!activeDrawer) return null;

  const nextStage = getNextStage(stage);
  const roadsCount = buildings.filter((b) => BUILDING_CATALOG[b.type]?.isRoad).length;
  const landmarkCount = buildings.filter((b) => BUILDING_CATALOG[b.type]?.category === 'landmarks').length;
  const employedCount = Math.min(economy.jobsAvailable, Math.round((population * economy.employmentRate) / 100));
  const outOfWorkCount = Math.max(0, population - employedCount);
  const housingPct = economy.housingCapacity > 0 ? Math.min(100, Math.round((population / economy.housingCapacity) * 100)) : 0;
  const powerPct = economy.powerProduced > 0 ? Math.min(100, Math.round((economy.powerUsed / economy.powerProduced) * 100)) : 0;
  const sectorPct = Math.round((unlockedSectors.length / 25) * 100);

  const refreshOnlineLists = async () => {
    setLoadingOnline(true);
    try {
      const [lb, cities] = await Promise.all([
        fetchLeaderboard(),
        isSignedIn ? listUserCities() : Promise.resolve([]),
      ]);
      setLeaderboard(lb);
      setSavedCities(cities);
    } finally {
      setLoadingOnline(false);
    }
  };

  const handleVisitCity = async (cityId: string) => {
    try {
      const snap = await fetchPublicCity(cityId);
      if (snap) {
        loadSnapshot(snap, true);
        setActiveDrawer(null);
        addNotification('Visiting Kingdom', `Now exploring ${snap.name} ruled by ${snap.ownerName}.`, 'info');
      }
    } catch {
      addNotification('Visit Failed', 'Could not load that city right now.', 'warning');
    }
  };

  const handleCreateSlot = async () => {
    const used = savedCities.map((c) => c.slotIndex);
    let slot = 1;
    while (used.includes(slot) && slot <= 5) slot++;
    if (slot > 5) {
      addNotification('All Slots Full', 'Delete one of your 5 cloud cities before creating another.', 'warning');
      return;
    }
    createNewCity(newCityName, slot);
    if (isSignedIn) {
      try {
        await saveCityToCloud(useGameStore.getState().getSnapshot());
        await refreshOnlineLists();
      } catch {
        // non-fatal
      }
    }
    soundEngine.playMilestone();
    setActiveDrawer(null);
  };

  const handleDeleteSlot = async (id: string) => {
    try {
      await deleteCloudCity(id);
      await refreshOnlineLists();
      addNotification('City Removed', 'Cloud city slot deleted.', 'info');
    } catch {
      addNotification('Delete Failed', 'Unable to remove that city slot.', 'warning');
    }
  };

  const headerMeta: Record<NonNullable<typeof activeDrawer>, { title: string; Icon: typeof LayoutDashboard }> = {
    overview: { title: 'City Overview', Icon: Users },
    economy: { title: 'Economy & Treasury', Icon: Coins },
    research: { title: 'Kingdom Research', Icon: FlaskConical },
    achievements: { title: 'Achievements', Icon: Award },
    kingdoms: { title: 'Kingdoms & Online', Icon: Globe2 },
  };

  const { title, Icon: HeaderIcon } = headerMeta[activeDrawer];
  const isOverview = activeDrawer === 'overview';

  return (
    <aside
      aria-label={title}
      className={`uk-panel fixed left-3 top-[118px] z-20 rounded-2xl flex flex-col overflow-hidden ${
        isOverview
          ? 'w-[min(590px,calc(100vw-24px))] max-h-[calc(100vh-226px)]'
          : 'w-[min(420px,calc(100vw-24px))] max-h-[calc(100vh-226px)]'
      }`}
    >
      {/* Header matching screenshot modal bar */}
      <div className="px-4 py-2.5 border-b border-[#2f2822]/15 bg-[#f4ede0] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <HeaderIcon className="w-4 h-4 text-[#c95f36] shrink-0" />
          <h2 className="text-[14px] font-bold text-[#2a241f] tracking-tight truncate">{title}</h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isOverview && (
            <span className="px-2.5 py-0.5 rounded-full bg-[#fbf7ef] border border-[#2f2822]/30 text-[11px] font-semibold text-[#5c5147] whitespace-nowrap">
              {stage}
            </span>
          )}
          <button
            onClick={() => setActiveDrawer(null)}
            aria-label="Close panel"
            className="p-1 rounded-lg text-[#5c5147] hover:bg-[#e2d6be] hover:text-[#2a241f] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-3.5 overflow-y-auto uk-scroll space-y-3.5">
        {activeDrawer === 'overview' && (
          <>
            {/* Top 4 KPI summary cards matching screenshot */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="uk-kpi-card px-3 py-2">
                <div className="text-[10px] font-medium text-[#7a6c5e]">Population</div>
                <div className="font-mono-num text-[17px] font-bold text-[#2a241f] leading-tight mt-0.5">
                  {population.toLocaleString()}
                </div>
                <div className="text-[9px] text-[#8a7d70] truncate mt-0.5">
                  of {economy.housingCapacity.toLocaleString()} homes
                </div>
              </div>
              <div className="uk-kpi-card px-3 py-2">
                <div className="text-[10px] font-medium text-[#7a6c5e]">Employed</div>
                <div className="font-mono-num text-[17px] font-bold text-[#2a241f] leading-tight mt-0.5">
                  {employedCount.toLocaleString()}
                </div>
                <div className="text-[9px] text-[#8a7d70] truncate mt-0.5">
                  {economy.jobsAvailable.toLocaleString()} total jobs
                </div>
              </div>
              <div className="uk-kpi-card px-3 py-2">
                <div className="text-[10px] font-medium text-[#7a6c5e]">Out of work</div>
                <div className="font-mono-num text-[17px] font-bold text-[#2a241f] leading-tight mt-0.5">
                  {outOfWorkCount.toLocaleString()}
                </div>
                <div className="text-[9px] text-[#8a7d70] mt-0.5">
                  {population > 0 ? Math.round((outOfWorkCount / population) * 100) : 0}%
                </div>
              </div>
              <div className="uk-kpi-card px-3 py-2">
                <div className="text-[10px] font-medium text-[#7a6c5e]">Kingdom score</div>
                <div className="font-mono-num text-[17px] font-bold text-[#a6421d] leading-tight mt-0.5">
                  {economy.score.toLocaleString()}
                </div>
                <div className="text-[9px] text-[#8a7d70] mt-0.5">
                  {happiness}% approval
                </div>
              </div>
            </div>

            {/* Two-column detailed hatched-bar breakdown */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Left Column: Workforce & Civic Services */}
              <div className="space-y-3">
                <section className="uk-kpi-card p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#c95f36]">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Services &amp; capacity
                  </div>
                  <div className="space-y-1.5">
                    <HatchBarRow label="Employment" pct={economy.employmentRate} valueText={`${economy.employmentRate}%`} barClass="uk-hatch-green" />
                    <HatchBarRow label="Housing cap" pct={housingPct} valueText={`${housingPct}%`} barClass="uk-hatch-green" />
                    <HatchBarRow label="Education" pct={economy.educationScore} valueText={`${economy.educationScore}%`} barClass="uk-hatch-purple" />
                    <HatchBarRow label="Healthcare" pct={economy.healthcareScore} valueText={`${economy.healthcareScore}%`} barClass="uk-hatch-blue" />
                    <HatchBarRow label="Safety" pct={economy.safetyScore} valueText={`${economy.safetyScore}%`} barClass="uk-hatch-blue" />
                    <HatchBarRow label="Crime rate" pct={economy.crimeRate} valueText={`${economy.crimeRate}%`} barClass="uk-hatch-coral" />
                    <HatchBarRow label="Power grid" pct={powerPct} valueText={`${economy.powerUsed}/${economy.powerProduced}`} barClass={economy.powerUsed > economy.powerProduced ? 'uk-hatch-coral' : 'uk-hatch-ochre'} />
                    <HatchBarRow label="Traffic load" pct={economy.trafficCongestion} valueText={`${economy.trafficCongestion}%`} barClass={economy.trafficCongestion > 70 ? 'uk-hatch-coral' : 'uk-hatch-slate'} />
                    <HatchBarRow label="Sectors owned" pct={sectorPct} valueText={`${unlockedSectors.length}/25`} barClass="uk-hatch-ochre" />
                  </div>
                </section>

                {/* Stage milestone progress */}
                <section className="uk-kpi-card p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-[#2a241f] flex items-center gap-1.5">
                      <Compass className="w-3.5 h-3.5 text-[#c95f36]" />
                      Stage progress
                    </span>
                    <span className="font-mono-num text-[#7a6c5e]">
                      {nextStage ? `${population.toLocaleString()} / ${nextStage.minPop.toLocaleString()}` : 'Max'}
                    </span>
                  </div>
                  <div className="uk-hatch-track h-[10px]">
                    <div
                      className="uk-hatch-coral h-full transition-all duration-300"
                      style={{
                        width: `${nextStage ? Math.min(100, Math.round((population / nextStage.minPop) * 100)) : 100}%`,
                      }}
                    />
                  </div>
                  <p className="text-[10px] text-[#7a6c5e]">
                    {nextStage
                      ? `Next rank: ${nextStage.stage}`
                      : 'Supreme Global Empire achieved.'}
                  </p>
                </section>
              </div>

              {/* Right Column: What to Build + Demand + City Controls */}
              <div className="space-y-3">
                <section className="uk-kpi-card p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#a67628]">
                    <HelpCircle className="w-3.5 h-3.5" />
                    What to build
                  </div>
                  <ul className="space-y-1.5 text-[11px] text-[#3a3129] leading-snug">
                    {demand.recommendations.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                </section>

                <section className="uk-kpi-card p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#c95f36]">
                    <LayoutDashboard className="w-3.5 h-3.5" />
                    Demand: what they ask for
                  </div>
                  <div className="space-y-1.5">
                    <HatchBarRow label="Housing" pct={demand.housing} valueText={`${demand.housing}%`} barClass="uk-hatch-green" />
                    <HatchBarRow label="Shops" pct={demand.shops} valueText={`${demand.shops}%`} barClass="uk-hatch-blue" />
                    <HatchBarRow label="Industry" pct={demand.industry} valueText={`${demand.industry}%`} barClass="uk-hatch-ochre" />
                    <HatchBarRow label="Offices" pct={demand.offices} valueText={`${demand.offices}%`} barClass="uk-hatch-purple" />
                  </div>
                </section>

                {!isVisiting && (
                  <section className="uk-kpi-card p-3 space-y-2">
                    <div className="flex gap-1.5">
                      <input
                        value={nameDraft}
                        onChange={(e) => setNameDraft(e.target.value)}
                        maxLength={48}
                        aria-label="City name"
                        className="uk-ink-input flex-1 rounded-lg px-2 py-1 text-[11px] min-w-0"
                      />
                      <button
                        onClick={() => {
                          renameCity(nameDraft);
                          addNotification('City Renamed', `Kingdom is now known as ${nameDraft}.`, 'info');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#efe6d5] hover:bg-[#e2d6be] border border-[#2f2822]/30 text-[11px] font-semibold text-[#2a241f] transition-colors shrink-0"
                      >
                        Rename
                      </button>
                    </div>

                    <label className="flex items-center justify-between text-[11px] text-[#4f453c] cursor-pointer">
                      <span>Public (allow visitors)</span>
                      <input
                        type="checkbox"
                        checked={isPublic}
                        onChange={(e) => setIsPublic(e.target.checked)}
                        className="accent-[#c95f36] w-3.5 h-3.5"
                      />
                    </label>

                    <button
                      onClick={() => {
                        setToolMode('expand');
                        setActiveDrawer(null);
                      }}
                      className="uk-gold-btn w-full py-1.5 rounded-lg text-[11px] font-semibold transition-colors"
                    >
                      Purchase Adjacent Land Sectors
                    </button>
                  </section>
                )}
              </div>
            </div>
          </>
        )}

        {activeDrawer === 'economy' && (
          <>
            <div className="uk-kpi-card px-3 py-1.5 divide-y divide-[#2f2822]/12">
              <MetricRow label="Treasury Balance" value={`$${money.toLocaleString()}`} color={money < 0 ? 'text-rose-700' : 'text-[#a6421d]'} />
              <MetricRow label="Tax Revenue / Cycle" value={`+$${economy.taxIncome.toLocaleString()}`} color="text-emerald-700" />
              <MetricRow label="Business Income" value={`+$${economy.businessIncome.toLocaleString()}`} color="text-emerald-700" />
              <MetricRow label="Building Maintenance" value={`-$${economy.maintenanceCost.toLocaleString()}`} color="text-rose-700" />
              <MetricRow label="Loan Interest" value={`-$${economy.loanInterest.toLocaleString()}`} color="text-rose-700" />
              <MetricRow
                label="Net Cashflow"
                value={`${economy.netCashflow >= 0 ? '+' : ''}$${economy.netCashflow.toLocaleString()}`}
                color={economy.netCashflow >= 0 ? 'text-emerald-700' : 'text-rose-700'}
              />
            </div>

            <div className="uk-kpi-card p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#2a241f] font-semibold">Municipal Tax Rate</span>
                <span className="font-mono-num text-[#a6421d] font-bold">{taxRate}%</span>
              </div>
              <input
                type="range"
                min={1}
                max={25}
                value={taxRate}
                disabled={isVisiting}
                onChange={(e) => setTaxRate(Number(e.target.value))}
                className="w-full accent-[#c95f36]"
              />
              <div className="flex justify-between text-[10px] text-[#6a5d50]">
                <span>1% Growth Boost</span>
                <span>9% Balanced</span>
                <span>25% High Yield</span>
              </div>
            </div>

            <div className="uk-kpi-card p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#2a241f]">Royal Bank &amp; Loans</span>
                <span className="font-mono-num font-medium text-rose-700">Debt: ${loanDebt.toLocaleString()}</span>
              </div>
              {!isVisiting && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => takeLoan(5000)}
                    className="py-1.5 rounded-lg bg-[#efe6d5] hover:bg-[#e2d6be] border border-[#2f2822]/25 text-xs font-semibold text-[#2a241f] transition-colors"
                  >
                    Borrow $5,000
                  </button>
                  <button
                    onClick={() => takeLoan(15000)}
                    className="py-1.5 rounded-lg bg-[#efe6d5] hover:bg-[#e2d6be] border border-[#2f2822]/25 text-xs font-semibold text-[#2a241f] transition-colors"
                  >
                    Borrow $15,000
                  </button>
                  <button
                    onClick={() => repayLoan(5000)}
                    disabled={loanDebt <= 0 || money < Math.min(5000, loanDebt)}
                    className="py-1.5 rounded-lg border border-emerald-700/45 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:opacity-40 text-xs font-semibold transition-colors"
                  >
                    Repay $5,000
                  </button>
                  <button
                    onClick={() => repayLoan(loanDebt)}
                    disabled={loanDebt <= 0 || money < loanDebt}
                    className="py-1.5 rounded-lg border border-emerald-700/45 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:opacity-40 text-xs font-semibold transition-colors"
                  >
                    Repay Full Debt
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {activeDrawer === 'research' && (
          <div className="space-y-2">
            {RESEARCH_TREE.map((tech) => {
              const done = researchIds.includes(tech.id);
              const unlocked = population >= tech.minPop;
              const affordable = money >= tech.cost;
              return (
                <div key={tech.id} className="uk-kpi-card p-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-[#2a241f]">{tech.name}</span>
                    <span className="text-[11px] font-semibold text-[#a6421d] whitespace-nowrap">{tech.effectLabel}</span>
                  </div>
                  <p className="text-[11px] text-[#5c5147] leading-relaxed">{tech.description}</p>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] font-mono-num text-[#6a5d50]">
                      ${tech.cost.toLocaleString()} · {tech.minPop} pop
                    </span>
                    {done ? (
                      <span className="flex items-center gap-1 text-[11px] text-emerald-700 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Researched
                      </span>
                    ) : (
                      <button
                        onClick={() => unlockResearch(tech.id)}
                        disabled={isVisiting || !unlocked || !affordable}
                        className="uk-gold-btn px-2.5 py-1 rounded-md text-[11px] font-semibold disabled:opacity-40"
                      >
                        Unlock
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeDrawer === 'achievements' && (
          <div className="space-y-2">
            {ACHIEVEMENTS.map((ach) => {
              const done = achievementIds.includes(ach.id);
              let current = 0;
              if (ach.metric === 'population') current = population;
              else if (ach.metric === 'money') current = money;
              else if (ach.metric === 'buildings') current = buildings.length;
              else if (ach.metric === 'roads') current = roadsCount;
              else if (ach.metric === 'happiness') current = happiness;
              else if (ach.metric === 'sectors') current = unlockedSectors.length;
              else if (ach.metric === 'landmarks') current = landmarkCount;
              const pct = Math.min(100, Math.round((Math.max(0, current) / ach.threshold) * 100));

              return (
                <div key={ach.id} className="uk-kpi-card p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#2a241f]">{ach.name}</span>
                    <span className={`text-[11px] font-mono-num font-semibold ${done ? 'text-emerald-700' : 'text-[#a6421d]'}`}>
                      {done ? 'Claimed' : `+$${ach.reward.toLocaleString()}`}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5c5147]">{ach.description}</p>
                  <div className="uk-hatch-track h-[9px]">
                    <div
                      className={`${done ? 'uk-hatch-green' : 'uk-hatch-ochre'} h-full transition-all duration-300`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeDrawer === 'kingdoms' && (
          <div className="space-y-3.5">
            {/* Account Card */}
            <div className="uk-kpi-card p-3">
              {isSignedIn ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#2a241f] truncate">{userDisplayName || 'Ruler'}</div>
                    <div className="text-[11px] text-[#6a5d50] truncate">{userEmail}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => {
                        void onManualCloudSave().then(refreshOnlineLists);
                      }}
                      className="uk-gold-btn px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Cloud className="w-3 h-3" /> Save
                    </button>
                    <button
                      onClick={onSignOut}
                      title="Sign out"
                      className="p-1.5 rounded-md bg-[#efe6d5] border border-[#2f2822]/25 text-[#5c5147] hover:bg-[#e2d6be] hover:text-[#2a241f]"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-[#4f453c] leading-relaxed">
                    Sign in to save up to 5 kingdoms to the cloud, publish to global rankings, and visit other rulers.
                  </p>
                  <button
                    onClick={onSignIn}
                    className="uk-gold-btn w-full py-2 rounded-lg text-xs font-semibold"
                  >
                    Sign In with Google
                  </button>
                </div>
              )}
            </div>

            {/* Cloud City Slots */}
            {isSignedIn && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#2a241f]">Your City Slots ({savedCities.length}/5)</span>
                  <button onClick={refreshOnlineLists} className="text-[11px] font-semibold text-[#a6421d] hover:underline">
                    Refresh
                  </button>
                </div>
                {savedCities.map((c) => (
                  <div key={c.id} className="uk-kpi-card px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#2a241f] truncate">Slot {c.slotIndex} · {c.name}</div>
                      <div className="text-[11px] font-mono-num text-[#6a5d50]">
                        {c.population.toLocaleString()} pop · Score {c.score.toLocaleString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => {
                          loadSnapshot(c, false);
                          setActiveDrawer(null);
                        }}
                        className="px-2 py-1 rounded-md bg-[#efe6d5] hover:bg-[#e2d6be] border border-[#2f2822]/25 text-[11px] font-semibold text-[#2a241f]"
                      >
                        Load
                      </button>
                      <button
                        onClick={() => handleDeleteSlot(c.id)}
                        className="p-1 rounded-md text-rose-700 hover:bg-rose-100"
                        title="Delete slot"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                <div className="flex gap-2">
                  <input
                    value={newCityName}
                    onChange={(e) => setNewCityName(e.target.value)}
                    maxLength={48}
                    placeholder="New city name"
                    className="uk-ink-input flex-1 rounded-lg px-2.5 py-1.5 text-xs"
                  />
                  <button
                    onClick={handleCreateSlot}
                    className="px-2.5 py-1.5 rounded-lg bg-[#efe6d5] hover:bg-[#e2d6be] border border-[#2f2822]/25 text-xs font-semibold text-[#2a241f] flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> New
                  </button>
                </div>
              </div>
            )}

            {/* Global Leaderboard */}
            <div className="space-y-2 border-t border-[#2f2822]/15 pt-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#2a241f]">
                <Trophy className="w-3.5 h-3.5 text-[#c95f36]" />
                Global Kingdom Rankings
              </div>
              {loadingOnline ? (
                <div className="text-xs text-[#6a5d50] py-2">Loading rankings...</div>
              ) : leaderboard.length === 0 ? (
                <div className="text-xs text-[#6a5d50] py-2">
                  No published kingdoms yet. Save your public city to claim Rank #1.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {leaderboard.map((entry, idx) => (
                    <div key={entry.id} className="uk-kpi-card px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#2a241f] truncate">
                          #{idx + 1} · {entry.name}
                        </div>
                        <div className="text-[11px] text-[#6a5d50] truncate">
                          {entry.ownerName} · {entry.population.toLocaleString()} pop · {entry.score.toLocaleString()} pts
                        </div>
                      </div>
                      <button
                        onClick={() => handleVisitCity(entry.id)}
                        className="px-2 py-1 rounded-md bg-[#efe6d5] border border-[#2f2822]/25 text-[#2a241f] hover:bg-[#c95f36] hover:text-[#fffaf2] text-[11px] font-semibold flex items-center gap-1 shrink-0 transition-colors"
                      >
                        <Eye className="w-3 h-3" /> Visit
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Live Multiplayer Presence & Chat */}
            <div className="space-y-2 border-t border-[#2f2822]/15 pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#2a241f] flex items-center gap-1.5">
                  <Globe2 className="w-3.5 h-3.5 text-[#3b7c9e]" />
                  Live Realm Chat
                </span>
                <span className="font-mono-num text-[11px] text-[#6a5d50]">
                  {onlineCount} online · {roomMembers.length} in room
                </span>
              </div>

              <div className="h-[115px] overflow-y-auto uk-scroll rounded-xl bg-[#fbf7ef] border border-[#2f2822]/25 p-2.5 space-y-1.5 text-[11px]">
                {chatMessages.length === 0 ? (
                  <div className="text-[#7e7164] text-center py-6">Send a message to other rulers online.</div>
                ) : (
                  chatMessages.map((m) => (
                    <div key={m.id}>
                      <span className="font-bold" style={{ color: m.accentColor }}>{m.senderName}: </span>
                      <span className="text-[#2a241f]">{m.text}</span>
                    </div>
                  ))
                )}
              </div>

              <form
                className="flex gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatInput.trim()) return;
                  onSendChat(chatInput);
                  setChatInput('');
                }}
              >
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  maxLength={240}
                  placeholder="Broadcast to online rulers..."
                  className="uk-ink-input flex-1 rounded-lg px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  className="uk-gold-btn px-2.5 py-1.5 rounded-lg"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
