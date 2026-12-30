import { useState, useEffect } from 'react';
import {
  CheckCircle2,
  Cloud,
  Globe2,
  LogOut,
  Plus,
  Send,
  Trash2,
  Trophy,
  X,
  Eye,
} from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import {
  ACHIEVEMENTS,
  BUILDING_CATALOG,
  getNextStage,
  RESEARCH_TREE,
} from '../game/catalog';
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

  if (!activeDrawer) return null;

  const nextStage = getNextStage(stage);
  const roadsCount = buildings.filter((b) => BUILDING_CATALOG[b.type]?.isRoad).length;
  const landmarkCount = buildings.filter((b) => BUILDING_CATALOG[b.type]?.category === 'landmarks').length;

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

  const titleMap: Record<NonNullable<typeof activeDrawer>, string> = {
    overview: 'City Overview',
    economy: 'Economy & Treasury',
    research: 'Kingdom Research',
    achievements: 'Achievements & Milestones',
    kingdoms: 'Kingdoms & Multiplayer',
  };

  return (
    <aside
      aria-label={titleMap[activeDrawer]}
      className="uk-panel fixed left-[74px] top-[68px] z-20 w-[min(396px,calc(100vw-94px))] max-h-[calc(100vh-225px)] rounded-2xl flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#2f2822]/18 bg-[#efe6d5] flex items-center justify-between">
        <h2 className="text-sm font-bold text-[#2a241f] tracking-tight">{titleMap[activeDrawer]}</h2>
        <button
          onClick={() => setActiveDrawer(null)}
          aria-label="Close panel"
          className="p-1 rounded-md text-[#5c5147] hover:bg-[#e2d6be] hover:text-[#2a241f] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="p-4 overflow-y-auto uk-scroll space-y-4">
        {activeDrawer === 'overview' && (
          <>
            <div>
              <div className="text-[11px] text-[#a6421d] font-semibold">Current Stage</div>
              <div className="text-base font-display font-bold text-[#2a241f] mt-0.5">{stage}</div>
              {nextStage ? (
                <div className="mt-2 space-y-1">
                  <div className="flex justify-between text-[11px] text-[#6a5d50]">
                    <span>Next: {nextStage.stage}</span>
                    <span className="font-mono-num">
                      {population.toLocaleString()} / {nextStage.minPop.toLocaleString()} pop
                    </span>
                  </div>
                  <div className="h-2 bg-[#e2d6be] border border-[#2f2822]/20 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#c95f36]"
                      style={{ width: `${Math.min(100, Math.round((population / nextStage.minPop) * 100))}%` }}
                    />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#a6421d] font-medium mt-1">Supreme Global Empire Achieved.</p>
              )}
            </div>

            <div className="divide-y divide-[#2f2822]/12 border-t border-b border-[#2f2822]/15">
              <MetricRow label="Kingdom Score" value={economy.score.toLocaleString()} color="text-[#a6421d]" />
              <MetricRow label="Housing Capacity" value={`${population} / ${economy.housingCapacity}`} />
              <MetricRow label="Employment Rate" value={`${economy.employmentRate}%`} />
              <MetricRow label="Education Index" value={`${economy.educationScore}%`} />
              <MetricRow label="Healthcare Access" value={`${economy.healthcareScore}%`} />
              <MetricRow label="Safety Rating" value={`${economy.safetyScore}%`} />
              <MetricRow label="Crime Rate" value={`${economy.crimeRate}%`} color={economy.crimeRate > 45 ? 'text-rose-700' : 'text-emerald-700'} />
              <MetricRow label="Traffic Congestion" value={`${economy.trafficCongestion}%`} color={economy.trafficCongestion > 70 ? 'text-rose-700' : 'text-[#2a241f]'} />
              <MetricRow
                label="Power Grid"
                value={`${economy.powerUsed} / ${economy.powerProduced} MW`}
                color={economy.powerUsed > economy.powerProduced ? 'text-rose-700' : 'text-amber-800'}
              />
              <MetricRow label="Sectors Owned" value={`${unlockedSectors.length} / 25`} />
            </div>

            {!isVisiting && (
              <div className="space-y-2.5 pt-1">
                <div className="flex gap-2">
                  <input
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    maxLength={48}
                    aria-label="City name"
                    className="uk-ink-input flex-1 rounded-lg px-2.5 py-1.5 text-xs"
                  />
                  <button
                    onClick={() => {
                      renameCity(nameDraft);
                      addNotification('City Renamed', `Kingdom is now known as ${nameDraft}.`, 'info');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#efe6d5] hover:bg-[#e2d6be] border border-[#2f2822]/25 text-xs font-semibold text-[#2a241f] transition-colors"
                  >
                    Rename
                  </button>
                </div>

                <label className="flex items-center justify-between text-xs text-[#4f453c] cursor-pointer">
                  <span>Allow other rulers to visit this city</span>
                  <input
                    type="checkbox"
                    checked={isPublic}
                    onChange={(e) => setIsPublic(e.target.checked)}
                    className="accent-[#c95f36] w-4 h-4"
                  />
                </label>

                <button
                  onClick={() => {
                    setToolMode('expand');
                    setActiveDrawer(null);
                  }}
                  className="uk-gold-btn w-full py-2 rounded-lg text-xs font-semibold transition-colors"
                >
                  Purchase Adjacent Land Sectors
                </button>
              </div>
            )}
          </>
        )}

        {activeDrawer === 'economy' && (
          <>
            <div className="divide-y divide-[#2f2822]/12 border-b border-[#2f2822]/15 pb-1">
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

            <div className="space-y-2">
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
              <div className="flex justify-between text-[11px] text-[#6a5d50]">
                <span>1% Growth Boost</span>
                <span>9% Balanced</span>
                <span>25% High Yield</span>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-[#2f2822]/15 pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#2a241f]">Royal Bank & Loans</span>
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
          <div className="space-y-2.5">
            {RESEARCH_TREE.map((tech) => {
              const done = researchIds.includes(tech.id);
              const unlocked = population >= tech.minPop;
              const affordable = money >= tech.cost;
              return (
                <div key={tech.id} className="p-3 rounded-xl bg-[#fffaf2] border border-[#2f2822]/20 space-y-1.5">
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
          <div className="space-y-2.5">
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
                <div key={ach.id} className="p-3 rounded-xl bg-[#fffaf2] border border-[#2f2822]/20 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#2a241f]">{ach.name}</span>
                    <span className={`text-[11px] font-mono-num font-semibold ${done ? 'text-emerald-700' : 'text-[#a6421d]'}`}>
                      {done ? 'Claimed' : `+$${ach.reward.toLocaleString()}`}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5c5147]">{ach.description}</p>
                  <div className="h-2 bg-[#e2d6be] border border-[#2f2822]/15 rounded-full overflow-hidden">
                    <div className={`h-full ${done ? 'bg-emerald-600' : 'bg-[#c95f36]'}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeDrawer === 'kingdoms' && (
          <div className="space-y-4">
            {/* Account Card */}
            <div className="p-3 rounded-xl bg-[#fffaf2] border border-[#2f2822]/22">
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
                  <div key={c.id} className="px-3 py-2 rounded-xl bg-[#fffaf2] border border-[#2f2822]/20 flex items-center justify-between gap-2 text-xs">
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
                    <div key={entry.id} className="px-3 py-2 rounded-xl bg-[#fffaf2] border border-[#2f2822]/20 flex items-center justify-between gap-2 text-xs">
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

              <div className="h-[120px] overflow-y-auto uk-scroll rounded-xl bg-[#fffaf2] border border-[#2f2822]/22 p-2.5 space-y-1.5 text-[11px]">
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
