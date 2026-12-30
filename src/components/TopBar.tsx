import {
  Bell,
  Cloud,
  FastForward,
  Moon,
  Pause,
  Play,
  Smile,
  Sun,
  Sunrise,
  Sunset,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  ArrowLeft,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useGameStore } from '../store/gameStore';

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
  const cityName = useGameStore((s) => s.cityName);
  const stage = useGameStore((s) => s.stage);
  const money = useGameStore((s) => s.money);
  const netCashflow = useGameStore((s) => s.economy.netCashflow);
  const population = useGameStore((s) => s.population);
  const happiness = useGameStore((s) => s.happiness);
  const dayCount = useGameStore((s) => s.dayCount);
  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const speed = useGameStore((s) => s.speed);
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const notifications = useGameStore((s) => s.notifications);
  const isVisiting = useGameStore((s) => s.isVisiting);
  const ownerName = useGameStore((s) => s.ownerName);

  const setSpeed = useGameStore((s) => s.setSpeed);
  const setTimePreset = useGameStore((s) => s.setTimePreset);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const toggleNotifications = useGameStore((s) => s.toggleNotifications);
  const exitVisitMode = useGameStore((s) => s.exitVisitMode);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <header className="uk-panel fixed top-2.5 left-3 right-3 z-30 h-12 px-4 rounded-2xl flex items-center justify-between gap-4">
      {/* Left: Brand & Active City */}
      <div className="flex items-center gap-3.5 min-w-0 shrink-0">
        <BrandLogo />
        <div className="hidden lg:block h-5 w-px bg-[#2f2822]/20" aria-hidden="true" />
        <div className="hidden lg:flex items-center gap-2 text-xs min-w-0">
          <span className="font-bold tracking-tight text-[#2a241f] truncate max-w-[148px]">{cityName}</span>
          <span className="text-[#8a7d70]" aria-hidden="true">·</span>
          <span className="text-[#c95f36] font-semibold whitespace-nowrap">{stage}</span>
        </div>
        {isVisiting && (
          <button
            onClick={exitVisitMode}
            className="uk-gold-btn flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return ({ownerName})
          </button>
        )}
      </div>

      {/* Center: Core Resource Readouts */}
      <div className="flex items-center gap-4 xl:gap-5 text-xs overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 whitespace-nowrap" title="City treasury and daily net cashflow">
          <Wallet className="w-3.5 h-3.5 text-[#c95f36]" />
          <span className={`font-mono-num font-bold tracking-tight ${money < 0 ? 'text-rose-700' : 'text-[#2a241f]'}`}>
            ${money.toLocaleString()}
          </span>
          <span className={`font-mono-num text-[11px] font-semibold ${netCashflow >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {netCashflow >= 0 ? '+' : ''}{netCashflow}
          </span>
        </div>

        <div className="h-4 w-px bg-[#2f2822]/18 hidden sm:block" aria-hidden="true" />

        <div className="hidden sm:flex items-center gap-1.5 whitespace-nowrap" title="Total citizens">
          <Users className="w-3.5 h-3.5 text-[#366b96]" />
          <span className="font-mono-num font-bold text-[#2a241f]">{population.toLocaleString()}</span>
        </div>

        <div className="hidden md:flex items-center gap-1.5 whitespace-nowrap" title="Citizen approval rating">
          <Smile
            className={`w-3.5 h-3.5 ${
              happiness >= 75 ? 'text-emerald-700' : happiness >= 50 ? 'text-amber-700' : 'text-rose-700'
            }`}
          />
          <span className="font-mono-num font-bold text-[#2a241f]">{happiness}%</span>
        </div>

        <div className="h-4 w-px bg-[#2f2822]/18 hidden xl:block" aria-hidden="true" />

        <div className="hidden xl:flex items-center gap-2 text-[#5c5147] whitespace-nowrap">
          <span className="font-mono-num text-[11px] font-medium">Day {dayCount}</span>
          <span className="text-[#9b8d7e]" aria-hidden="true">·</span>
          <span className="font-mono-num font-bold text-[#2a241f]">{formatClock(timeOfDay)}</span>
        </div>
      </div>

      {/* Right: Simulation Speed, Time Presets, Audio, Notifications, Save & Account */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="hidden 2xl:flex items-center bg-[#efe6d5] border border-[#2f2822]/30 rounded-lg p-0.5 mr-1">
          <button onClick={() => setTimePreset('morning')} title="Morning lighting" className="p-1 rounded hover:bg-[#e3d6bf] text-amber-700 transition-colors"><Sunrise className="w-3.5 h-3.5" /></button>
          <button onClick={() => setTimePreset('noon')} title="Noon lighting" className="p-1 rounded hover:bg-[#e3d6bf] text-sky-700 transition-colors"><Sun className="w-3.5 h-3.5" /></button>
          <button onClick={() => setTimePreset('sunset')} title="Sunset lighting" className="p-1 rounded hover:bg-[#e3d6bf] text-orange-700 transition-colors"><Sunset className="w-3.5 h-3.5" /></button>
          <button onClick={() => setTimePreset('night')} title="Night lighting" className="p-1 rounded hover:bg-[#e3d6bf] text-indigo-800 transition-colors"><Moon className="w-3.5 h-3.5" /></button>
        </div>

        <div className="hidden md:flex items-center bg-[#efe6d5] border border-[#2f2822]/30 rounded-lg p-0.5">
          <button
            onClick={() => setSpeed(0)}
            title="Pause simulation"
            className={`p-1 rounded transition-colors ${speed === 0 ? 'uk-gold-btn' : 'text-[#4e443b] hover:bg-[#e3d6bf]'}`}
          >
            <Pause className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setSpeed(1)}
            title="Normal speed (1x)"
            className={`px-1.5 py-0.5 text-[11px] font-mono-num rounded transition-colors ${speed === 1 ? 'uk-gold-btn font-semibold' : 'text-[#4e443b] hover:bg-[#e3d6bf]'}`}
          >
            <Play className="w-3 h-3 inline" />
          </button>
          <button
            onClick={() => setSpeed(2)}
            title="Fast speed (2x)"
            className={`px-1.5 py-0.5 text-[11px] font-mono-num rounded transition-colors ${speed === 2 ? 'uk-gold-btn font-semibold' : 'text-[#4e443b] hover:bg-[#e3d6bf]'}`}
          >
            2×
          </button>
          <button
            onClick={() => setSpeed(3)}
            title="Ultra speed (3x)"
            className={`px-1.5 py-0.5 text-[11px] font-mono-num rounded transition-colors ${speed === 3 ? 'uk-gold-btn font-semibold' : 'text-[#4e443b] hover:bg-[#e3d6bf]'}`}
          >
            <FastForward className="w-3 h-3 inline" />
          </button>
        </div>

        <button
          onClick={toggleSound}
          title={soundEnabled ? 'Mute sound' : 'Enable sound'}
          className="p-1.5 rounded-lg border border-[#2f2822]/30 bg-[#efe6d5] text-[#2a241f] hover:bg-[#e3d6bf] transition-colors"
        >
          {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5 text-[#8a7d70]" />}
        </button>

        <button
          onClick={toggleNotifications}
          title="Notifications"
          className="relative p-1.5 rounded-lg border border-[#2f2822]/30 bg-[#efe6d5] text-[#2a241f] hover:bg-[#e3d6bf] transition-colors"
        >
          <Bell className="w-3.5 h-3.5" />
          {unreadCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-[16px] px-0.5 bg-[#c95f36] border border-[#2f2822] text-[#fffaf2] text-[9px] font-bold rounded flex items-center justify-center">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {!isVisiting && (
          <button
            onClick={onQuickSave}
            title="Save city progress"
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg border border-[#2f2822]/30 bg-[#efe6d5] text-[#2a241f] hover:bg-[#e3d6bf] transition-colors whitespace-nowrap"
          >
            <Cloud className="w-3.5 h-3.5 text-[#c95f36]" />
            {saveStatus === 'saving' ? 'Saving...' : saveStatus === 'saved' ? 'Saved' : 'Save'}
          </button>
        )}

        <button
          onClick={onOpenAccount}
          title="Player profile & online kingdoms"
          className="uk-gold-btn flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0"
        >
          <span className="max-w-[96px] truncate">
            {isSignedIn ? (userDisplayName || 'Profile') : 'Sign In'}
          </span>
          {onlineCount > 1 && (
            <span className="font-mono-num text-[10px] opacity-85">({onlineCount})</span>
          )}
        </button>
      </div>
    </header>
  );
}
