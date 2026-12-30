import { useState, useMemo, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  Clock,
  Cloud,
  FastForward,
  GraduationCap,
  Heart,
  Moon,
  Pause,
  Play,
  Shield,
  Sun,
  Sunrise,
  Sunset,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  Zap,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useGameStore } from '../store/gameStore';
import { getNextStage } from '../game/catalog';
import { computeCityDemand } from '../game/demand';

interface TopBarProps {
  userDisplayName: string | null;
  isSignedIn: boolean;
  onOpenAccount: () => void;
  onQuickSave: () => void;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  onlineCount: number;
}

function formatClock(hour: number): string {
  const h = Math.floor(hour) % 24;
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function TopBar({
  userDisplayName,
  isSignedIn,
  onOpenAccount,
  onQuickSave,
  saveStatus,
  onlineCount,
}: TopBarProps) {
  const stage = useGameStore((s) => s.stage);
  const money = useGameStore((s) => s.money);
  const economy = useGameStore((s) => s.economy);
  const population = useGameStore((s) => s.population);
  const happiness = useGameStore((s) => s.happiness);
  const dayCount = useGameStore((s) => s.dayCount);
  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const speed = useGameStore((s) => s.speed);
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const buildings = useGameStore((s) => s.buildings);
  const isVisiting = useGameStore((s) => s.isVisiting);
  const ownerName = useGameStore((s) => s.ownerName);

  const setSpeed = useGameStore((s) => s.setSpeed);
  const setTimePreset = useGameStore((s) => s.setTimePreset);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const exitVisitMode = useGameStore((s) => s.exitVisitMode);

  const [timeMenuOpen, setTimeMenuOpen] = useState(false);
  const [demandHovered, setDemandHovered] = useState(false);
  const [demandPinned, setDemandPinned] = useState(false);
  const timeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!timeMenuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (timeRef.current && !timeRef.current.contains(e.target as Node)) {
        setTimeMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, [timeMenuOpen]);

  const nextStage = getNextStage(stage);
  const stagePct = nextStage ? Math.min(100, Math.round((population / nextStage.minPop) * 100)) : 100;

  const demand = useMemo(
    () => computeCityDemand(population, economy, buildings, happiness),
    [population, economy, buildings, happiness],
  );

  const powerNet = economy.powerProduced - economy.powerUsed;
  const powerPct = economy.powerProduced > 0
    ? Math.max(0, Math.min(100, Math.round((Math.min(economy.powerUsed, economy.powerProduced) / economy.powerProduced) * 100)))
    : 0;

  const isNight = timeOfDay < 6 || timeOfDay >= 20;
  const isDawn = timeOfDay >= 6 && timeOfDay < 9;
  const isSunset = timeOfDay >= 17 && timeOfDay < 20;
  const ActiveSkyIcon = isNight ? Moon : isSunset ? Sunset : isDawn ? Sunrise : Sun;

  const showDemandPopover = demandHovered || demandPinned;

  const demandRows: Array<{ key: 'housing' | 'shops' | 'industry' | 'offices'; label: string; letter: string; pct: number; cls: string }> = [
    { key: 'housing', label: 'Housing', letter: 'H', pct: demand.housing, cls: 'uk-hatch-green' },
    { key: 'shops', label: 'Shops', letter: 'S', pct: demand.shops, cls: 'uk-hatch-blue' },
    { key: 'industry', label: 'Industry', letter: 'I', pct: demand.industry, cls: 'uk-hatch-ochre' },
    { key: 'offices', label: 'Offices', letter: 'O', pct: demand.offices, cls: 'uk-hatch-purple' },
  ];

  const mostNeededLabel = demandRows.find((r) => r.key === demand.mostNeeded)?.label.toLowerCase() ?? 'housing';

  return (
    <header className="pointer-events-none fixed top-2.5 left-3 right-3 z-30 flex items-start justify-between gap-2.5">
      {/* LEFT GROUP: Brand Card + Primary Stats Card */}
      <div className="pointer-events-auto flex items-center gap-2 min-w-0">
        {/* Card 1: Brand Badge with Stage Progress */}
        <div className="uk-panel h-[50px] px-3 rounded-2xl flex items-center gap-2.5 shrink-0">
          <BrandLogo compact />
          <div className="flex flex-col justify-center min-w-[110px]">
            <div className="flex items-baseline justify-between gap-2 leading-none">
              <span className="font-display text-[13px] font-bold tracking-[0.06em] text-[#2a241f] whitespace-nowrap">
                UNIVERSAL KING
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 mt-0.5 leading-none">
              <span className="text-[10px] font-medium text-[#7a6c5e] truncate max-w-[92px]">
                {stage.toLowerCase()}
              </span>
              {nextStage && (
                <span className="font-mono-num text-[9px] text-[#9b8d7e]">
                  {stagePct}%
                </span>
              )}
            </div>
            <div className="uk-hatch-track h-[5px] w-full mt-1">
              <div
                className="h-full bg-[#c95f36] border-r border-[#2f2822]"
                style={{ width: `${stagePct}%` }}
              />
            </div>
          </div>
          {isVisiting && (
            <button
              onClick={exitVisitMode}
              className="uk-gold-btn ml-1 flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3 h-3" />
              Return ({ownerName})
            </button>
          )}
        </div>

        {/* Card 2: Primary Stats, Clock & Speed Controls */}
        <div className="uk-panel h-[50px] px-3 rounded-2xl flex items-center gap-3 shrink-0 max-w-[calc(100vw-380px)] overflow-x-auto lg:overflow-visible no-scrollbar">
          {/* Population */}
          <div className="flex items-center gap-1.5 shrink-0" title="Total citizens">
            <Users className="w-4 h-4 text-[#c95f36] shrink-0" />
            <div className="flex flex-col leading-none">
              <span className="font-mono-num text-[14px] font-bold text-[#2a241f] tracking-tight">
                {population.toLocaleString()}
              </span>
              <span className="text-[9px] text-[#7a6c5e] font-medium mt-0.5">residents</span>
            </div>
          </div>

          <div className="h-6 w-px bg-[#2f2822]/15 shrink-0 hidden sm:block" aria-hidden="true" />

          {/* Treasury */}
          <div className="hidden sm:flex items-center gap-1.5 shrink-0" title="City treasury and daily net cashflow">
            <Wallet className="w-4 h-4 text-[#a67628] shrink-0" />
            <div className="flex flex-col leading-none">
              <span className={`font-mono-num text-[14px] font-bold tracking-tight ${money < 0 ? 'text-rose-700' : 'text-[#2a241f]'}`}>
                ${money.toLocaleString()}
              </span>
              <span className={`font-mono-num text-[9px] font-semibold mt-0.5 ${economy.netCashflow >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {economy.netCashflow >= 0 ? '+' : ''}{economy.netCashflow}/d
              </span>
            </div>
          </div>

          <div className="h-6 w-px bg-[#2f2822]/15 shrink-0 hidden md:block" aria-hidden="true" />

          {/* Approval */}
          <div className="hidden md:flex items-center gap-1.5 shrink-0" title="Citizen approval rating">
            <Heart
              className={`w-4 h-4 shrink-0 ${
                happiness >= 75 ? 'text-[#5b8e4c] fill-[#5b8e4c]/25' : happiness >= 50 ? 'text-[#c48b2d] fill-[#c48b2d]/20' : 'text-rose-700 fill-rose-700/20'
              }`}
            />
            <div className="flex flex-col leading-none">
              <span className="font-mono-num text-[14px] font-bold text-[#2a241f] tracking-tight">
                {happiness}%
              </span>
              <span className="text-[9px] text-[#7a6c5e] font-medium mt-0.5">approval</span>
            </div>
          </div>

          <div className="h-6 w-px bg-[#2f2822]/15 shrink-0 hidden lg:block" aria-hidden="true" />

          {/* Clock + Time-of-Day Picker */}
          <div ref={timeRef} className="relative hidden lg:flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5" title={`Day ${dayCount}`}>
              <Clock className="w-4 h-4 text-[#2f2822] shrink-0" />
              <div className="flex flex-col leading-none">
                <span className="font-mono-num text-[14px] font-bold text-[#2a241f] tracking-tight">
                  {formatClock(timeOfDay)}
                </span>
                <span className="font-mono-num text-[9px] text-[#7a6c5e] mt-0.5">day {dayCount}</span>
              </div>
            </div>

            <button
              onClick={() => setTimeMenuOpen((v) => !v)}
              title="Change lighting time of day"
              aria-label="Time of day preset"
              className="h-7 px-1.5 rounded-lg border border-[#2f2822]/30 bg-[#fbf7ef] hover:bg-[#efe6d5] flex items-center gap-0.5 text-[#2a241f] transition-colors"
            >
              <ActiveSkyIcon className={`w-3.5 h-3.5 ${isNight ? 'text-indigo-800' : isSunset ? 'text-orange-700' : isDawn ? 'text-amber-700' : 'text-amber-600'}`} />
              <ChevronDown className="w-3 h-3 text-[#7a6c5e]" />
            </button>

            {timeMenuOpen && (
              <div className="uk-panel absolute top-[44px] right-0 w-36 rounded-xl p-1.5 flex flex-col gap-0.5 z-50">
                {(
                  [
                    { id: 'morning', label: 'Morning', Icon: Sunrise, color: 'text-amber-700' },
                    { id: 'noon', label: 'Noon', Icon: Sun, color: 'text-sky-700' },
                    { id: 'sunset', label: 'Sunset', Icon: Sunset, color: 'text-orange-700' },
                    { id: 'night', label: 'Night', Icon: Moon, color: 'text-indigo-800' },
                  ] as const
                ).map(({ id, label, Icon, color }) => (
                  <button
                    key={id}
                    onClick={() => {
                      setTimePreset(id);
                      setTimeMenuOpen(false);
                    }}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#2a241f] hover:bg-[#efe6d5] transition-colors text-left"
                  >
                    <Icon className={`w-3.5 h-3.5 ${color}`} />
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="h-6 w-px bg-[#2f2822]/15 shrink-0 hidden md:block" aria-hidden="true" />

          {/* Simulation Speed Buttons */}
          <div className="hidden md:flex items-center gap-0.5 shrink-0">
            <button
              onClick={() => setSpeed(0)}
              title="Pause simulation (Space)"
              aria-label="Pause"
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                speed === 0
                  ? 'uk-gold-btn'
                  : 'text-[#3a3129] hover:bg-[#efe6d5] border border-transparent hover:border-[#2f2822]/25'
              }`}
            >
              <Pause className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setSpeed(1)}
              title="Normal speed (1)"
              aria-label="Play 1x"
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                speed === 1
                  ? 'uk-gold-btn'
                  : 'text-[#3a3129] hover:bg-[#efe6d5] border border-transparent hover:border-[#2f2822]/25'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setSpeed(2)}
              title="Fast speed (2)"
              aria-label="Play 2x"
              className={`w-7 h-7 rounded-lg text-[11px] font-mono-num font-bold flex items-center justify-center transition-colors ${
                speed === 2
                  ? 'uk-gold-btn'
                  : 'text-[#3a3129] hover:bg-[#efe6d5] border border-transparent hover:border-[#2f2822]/25'
              }`}
            >
              2×
            </button>
            <button
              onClick={() => setSpeed(3)}
              title="Ultra speed (3)"
              aria-label="Play 3x"
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                speed === 3
                  ? 'uk-gold-btn'
                  : 'text-[#3a3129] hover:bg-[#efe6d5] border border-transparent hover:border-[#2f2822]/25'
              }`}
            >
              <FastForward className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* RIGHT GROUP: Utilities + Account Card & Vertical H-S-I-O Demand Card */}
      <div className="pointer-events-auto flex items-start gap-2 shrink-0">
        {/* Card 3: Utility Readouts + Sound + Save + Account */}
        <div className="uk-panel h-[50px] px-3 rounded-2xl flex items-center gap-3 shrink-0">
          {/* Compact utility meters matching screenshot underline style */}
          <div className="hidden xl:flex items-center gap-3">
            <div className="flex flex-col items-start min-w-[46px]" title={`Power grid: ${economy.powerUsed} / ${economy.powerProduced} MW`}>
              <div className="flex items-center gap-1 text-[11px] font-mono-num font-bold text-[#2a241f]">
                <Zap className={`w-3.5 h-3.5 ${powerNet < 0 ? 'text-rose-700' : 'text-[#c9952b]'}`} />
                <span className={powerNet < 0 ? 'text-rose-700' : ''}>{economy.powerProduced}</span>
              </div>
              <div className="w-full h-[3px] bg-[#e2d6be] rounded-full overflow-hidden mt-0.5">
                <div
                  className={`h-full ${powerNet < 0 ? 'bg-rose-600' : 'bg-[#68a357]'}`}
                  style={{ width: `${powerPct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-col items-start min-w-[42px]" title={`Safety index: ${economy.safetyScore}%`}>
              <div className="flex items-center gap-1 text-[11px] font-mono-num font-bold text-[#2a241f]">
                <Shield className="w-3.5 h-3.5 text-[#3f78a0]" />
                <span>{economy.safetyScore}%</span>
              </div>
              <div className="w-full h-[3px] bg-[#e2d6be] rounded-full overflow-hidden mt-0.5">
                <div
                  className="h-full bg-[#5f9bc4]"
                  style={{ width: `${economy.safetyScore}%` }}
                />
              </div>
            </div>

            <div className="flex flex-col items-start min-w-[42px]" title={`Education index: ${economy.educationScore}%`}>
              <div className="flex items-center gap-1 text-[11px] font-mono-num font-bold text-[#2a241f]">
                <GraduationCap className="w-3.5 h-3.5 text-[#7a5ea1]" />
                <span>{economy.educationScore}%</span>
              </div>
              <div className="w-full h-[3px] bg-[#e2d6be] rounded-full overflow-hidden mt-0.5">
                <div
                  className="h-full bg-[#9f84c2]"
                  style={{ width: `${economy.educationScore}%` }}
                />
              </div>
            </div>

            <div className="h-6 w-px bg-[#2f2822]/15" aria-hidden="true" />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={toggleSound}
              title={soundEnabled ? 'Mute sound' : 'Enable sound'}
              aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
              className="w-8 h-8 rounded-lg border border-[#2f2822]/28 bg-[#fbf7ef] text-[#2a241f] hover:bg-[#efe6d5] flex items-center justify-center transition-colors"
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5 text-[#8a7d70]" />}
            </button>

            {!isVisiting && (
              <button
                onClick={onQuickSave}
                title="Save city progress"
                className="hidden sm:flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-lg border border-[#2f2822]/28 bg-[#fbf7ef] text-[#2a241f] hover:bg-[#efe6d5] transition-colors whitespace-nowrap"
              >
                <Cloud className="w-3.5 h-3.5 text-[#c95f36]" />
                {saveStatus === 'saving' ? 'Saving...' : saveStatus === 'saved' ? 'Saved' : 'Save'}
              </button>
            )}

            <button
              onClick={onOpenAccount}
              title="Player profile & online kingdoms"
              className="uk-gold-btn h-8 px-3 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
            >
              <span className="max-w-[88px] truncate">
                {isSignedIn ? (userDisplayName || 'Profile') : 'Sign In'}
              </span>
              {onlineCount > 1 && (
                <span className="font-mono-num text-[10px] opacity-90">({onlineCount})</span>
              )}
            </button>
          </div>
        </div>

        {/* Card 4: Vertical 4-Bar Demand Meter (H S I O) + Hover/Click Demand Popover */}
        <div
          className="relative hidden sm:block"
          onMouseEnter={() => setDemandHovered(true)}
          onMouseLeave={() => setDemandHovered(false)}
        >
          <button
            onClick={() => setDemandPinned((v) => !v)}
            aria-label="City demand meter"
            title="Zone demand (H/S/I/O) — click to pin"
            className={`uk-panel h-[50px] px-2.5 py-1.5 rounded-2xl flex items-end gap-1.5 transition-colors ${
              demandPinned ? 'ring-2 ring-[#c95f36]' : ''
            }`}
          >
            {demandRows.map((row) => (
              <div key={row.key} className="flex flex-col items-center gap-0.5">
                <div className="uk-hatch-track w-[8px] h-[25px] flex items-end">
                  <div
                    className={`${row.cls} uk-hatch-v w-full transition-all duration-300`}
                    style={{ height: `${Math.max(4, row.pct)}%` }}
                  />
                </div>
                <span className="text-[8px] font-bold leading-none text-[#5c5147]">{row.letter}</span>
              </div>
            ))}
          </button>

          {showDemandPopover && (
            <div className="uk-panel absolute top-[58px] right-0 w-[212px] rounded-xl p-3 z-50 space-y-2">
              <div className="text-xs font-bold text-[#2a241f]">Demand</div>
              <div className="space-y-1.5">
                {demandRows.map((row) => (
                  <div key={row.key} className="grid grid-cols-[52px_1fr_30px] items-center gap-2 text-[11px]">
                    <span className="text-[#5c5147] font-medium">{row.label}</span>
                    <div className="uk-hatch-track h-[9px]">
                      <div
                        className={`${row.cls} h-full transition-all duration-300`}
                        style={{ width: `${row.pct}%` }}
                      />
                    </div>
                    <span className="font-mono-num text-right text-[#2a241f] font-semibold">{row.pct}%</span>
                  </div>
                ))}
              </div>
              <div className="pt-1 border-t border-[#2f2822]/15 text-[10px] text-[#6a5d50]">
                Most needed: <span className="font-bold text-[#2a241f]">{mostNeededLabel}.</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
