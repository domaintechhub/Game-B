import {
  Building2,
  ChevronDown,
  ChevronUp,
  Expand,
  Eye,
  Factory,
  Home,
  Landmark,
  MapPin,
  MousePointer2,
  RotateCw,
  Route,
  ShieldCheck,
  Store,
  TrainFront,
  Trash2,
  Users,
  Video,
  X,
  Zap,
} from 'lucide-react';
import { BUILDING_LIST, CATEGORY_META } from '../game/catalog';
import { useGameStore } from '../store/gameStore';
import type { BuildingCategory, BuildingDefinition, CameraPreset } from '../game/types';

interface BottomDockProps {
  onCameraPreset: (preset: CameraPreset) => void;
  onResetCamera: () => void;
}

const CATEGORY_ICONS: Record<BuildingCategory, typeof Home> = {
  roads: Route,
  residential: Home,
  commercial: Store,
  industrial: Factory,
  infrastructure: ShieldCheck,
  transportation: TrainFront,
  landmarks: Landmark,
};

function BuildingSketchIcon({ item }: { item: BuildingDefinition }) {
  const Icon = CATEGORY_ICONS[item.category] ?? Building2;
  const barCount = item.cost >= 3000 ? 4 : item.cost >= 1000 ? 3 : item.cost >= 300 ? 2 : 1;
  return (
    <div className="relative w-full h-[64px] rounded-t-[10px] bg-[#f6efe0] border-b border-[#2f2822]/15 flex items-center justify-center overflow-hidden">
      {/* Subtle architectural elevation badge */}
      <div
        className="w-11 h-11 rounded-lg border-[1.5px] border-[#2f2822] flex items-center justify-center shadow-[2px_2px_0_rgba(47,40,34,0.18)]"
        style={{ backgroundColor: item.accentHex }}
      >
        <Icon className="w-5 h-5 text-[#fffaf2] drop-shadow-[0_1px_0_rgba(0,0,0,0.35)]" />
      </div>
      {/* Tier indicator dots matching illustrated card badges */}
      <div className="absolute top-1.5 left-1.5 flex flex-col gap-0.5" aria-hidden="true">
        {Array.from({ length: barCount }).map((_, idx) => (
          <span
            key={idx}
            className="w-1.5 h-1.5 rounded-[2px] border border-[#2f2822]/65 bg-[#fffaf2]"
          />
        ))}
      </div>
      {item.unlockPop > 0 && (
        <span className="absolute bottom-1 right-1.5 px-1 rounded bg-[#fffaf2]/90 border border-[#2f2822]/30 font-mono-num text-[8px] font-bold text-[#4a4037]">
          T{barCount}
        </span>
      )}
    </div>
  );
}

export function BottomDock({ onCameraPreset, onResetCamera }: BottomDockProps) {
  const toolMode = useGameStore((s) => s.toolMode);
  const activeCategory = useGameStore((s) => s.activeCategory);
  const buildType = useGameStore((s) => s.buildType);
  const money = useGameStore((s) => s.money);
  const population = useGameStore((s) => s.population);
  const hudCollapsed = useGameStore((s) => s.hudCollapsed);
  const cameraPreset = useGameStore((s) => s.cameraPreset);
  const isVisiting = useGameStore((s) => s.isVisiting);

  const setToolMode = useGameStore((s) => s.setToolMode);
  const setActiveCategory = useGameStore((s) => s.setActiveCategory);
  const selectBuildType = useGameStore((s) => s.selectBuildType);
  const rotateBuild = useGameStore((s) => s.rotateBuild);
  const toggleHudCollapsed = useGameStore((s) => s.toggleHudCollapsed);
  const getEffectiveBuildCost = useGameStore((s) => s.getEffectiveBuildCost);

  const categoryItems = BUILDING_LIST.filter((b) => b.category === activeCategory);
  const activeCategoryLabel = CATEGORY_META.find((c) => c.id === activeCategory)?.label ?? 'Build';

  return (
    <>
      {/* Right-Edge Floating Camera Mode Strip matching screenshot */}
      <div
        aria-label="Camera views"
        className="uk-panel fixed right-3 top-[70px] z-20 rounded-2xl p-1 flex flex-col items-center gap-1"
      >
        <button
          onClick={() => onCameraPreset('aerial')}
          title="Aerial overview camera"
          aria-label="Aerial view"
          className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
            cameraPreset === 'aerial'
              ? 'bg-[#c95f36]/18 text-[#a6421d] border border-[#c95f36]'
              : 'text-[#3a3129] hover:bg-[#efe6d5] border border-transparent'
          }`}
        >
          <Eye className="w-[17px] h-[17px]" />
        </button>
        <button
          onClick={() => onCameraPreset('street')}
          title="Street-level camera"
          aria-label="Street view"
          className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
            cameraPreset === 'street'
              ? 'bg-[#c95f36]/18 text-[#a6421d] border border-[#c95f36]'
              : 'text-[#3a3129] hover:bg-[#efe6d5] border border-transparent'
          }`}
        >
          <Video className="w-[17px] h-[17px]" />
        </button>
        <button
          onClick={onResetCamera}
          title="Reset camera angle"
          aria-label="Reset camera"
          className="w-9 h-9 rounded-xl flex items-center justify-center text-[#3a3129] hover:bg-[#efe6d5] border border-transparent transition-colors"
        >
          <MapPin className="w-[17px] h-[17px]" />
        </button>
      </div>

      {/* Two-Tier Centered Bottom Dock */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2 transition-transform duration-200 max-w-[calc(100vw-24px)] ${
          hudCollapsed ? 'bottom-0 translate-y-[calc(100%-28px)]' : 'bottom-2.5'
        }`}
      >
        {/* Expand button shown neatly when collapsed */}
        {hudCollapsed && (
          <button
            onClick={toggleHudCollapsed}
            className="uk-panel rounded-t-xl border-b-0 px-4 py-1 text-[11px] font-semibold text-[#4a4037] hover:text-[#2a241f] flex items-center gap-1.5 shadow-none"
          >
            <ChevronUp className="w-3.5 h-3.5" />
            Show Build Dock (H)
          </button>
        )}

        {/* TIER 1: Pop-Up Build Item Tray (only shown in Build mode) */}
        {!hudCollapsed && !isVisiting && toolMode === 'build' && (
          <div className="relative uk-panel rounded-2xl w-[min(780px,calc(100vw-24px))] px-3 pt-2.5 pb-3">
            {/* Tray header */}
            <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[#2f2822]/15">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-bold text-[#2a241f] truncate">{activeCategoryLabel}</span>
                <span className="font-mono-num text-[11px] text-[#8a7d70]">{categoryItems.length}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={rotateBuild}
                  title="Rotate building placement (R)"
                  className="px-2 py-1 rounded-lg bg-[#fbf7ef] hover:bg-[#efe6d5] border border-[#2f2822]/28 text-[11px] font-semibold text-[#2a241f] flex items-center gap-1 transition-colors"
                >
                  <RotateCw className="w-3 h-3 text-[#c95f36]" />
                  Rotate (R)
                </button>
                <button
                  onClick={() => setToolMode('select')}
                  aria-label="Close build tray"
                  className="p-1 rounded-lg text-[#5c5147] hover:bg-[#e3d6bf] hover:text-[#2a241f] transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Vertical illustrated building cards */}
            <div className="flex items-stretch gap-2 overflow-x-auto uk-scroll pb-0.5">
              {categoryItems.map((item) => {
                const cost = getEffectiveBuildCost(item.type);
                const locked = population < item.unlockPop;
                const affordable = money >= cost;
                const selected = buildType === item.type;

                let statText = 'Utility';
                let StatIcon = Zap;
                if (item.population > 0) {
                  statText = `${item.population} residents`;
                  StatIcon = Users;
                } else if (item.revenue > 0) {
                  statText = `+$${item.revenue}/d`;
                  StatIcon = Store;
                } else if (item.power > 0) {
                  statText = `+${item.power} MW`;
                  StatIcon = Zap;
                } else if (item.trafficCapacity > 0) {
                  statText = `+${item.trafficCapacity} flow`;
                  StatIcon = Route;
                } else if (item.healthcare > 0) {
                  statText = `+${item.healthcare} health`;
                  StatIcon = ShieldCheck;
                } else if (item.education > 0) {
                  statText = `+${item.education} edu`;
                  StatIcon = Building2;
                } else if (item.safety > 0) {
                  statText = `+${item.safety} safety`;
                  StatIcon = ShieldCheck;
                } else if (item.happiness > 0) {
                  statText = `+${item.happiness} happy`;
                  StatIcon = Landmark;
                }

                return (
                  <button
                    key={item.type}
                    onClick={() => selectBuildType(item.type)}
                    className={`w-[122px] text-left rounded-xl bg-[#fffaf2] transition-all shrink-0 flex flex-col overflow-hidden ${
                      selected
                        ? 'border-2 border-[#c95f36] shadow-[0_2px_0_rgba(201,95,54,0.35)]'
                        : 'border-[1.5px] border-[#2f2822]/30 hover:border-[#2f2822]'
                    } ${locked ? 'opacity-55' : ''}`}
                  >
                    <BuildingSketchIcon item={item} />
                    <div className="p-2 flex flex-col justify-between flex-1 gap-1.5">
                      <span className="text-[11px] font-bold text-[#2a241f] leading-tight line-clamp-2 min-h-[28px]">
                        {item.shortName}
                      </span>
                      <div className="space-y-0.5 text-[10px] font-mono-num">
                        <div className={affordable && !locked ? 'text-[#2a241f] font-bold' : 'text-rose-700 font-bold'}>
                          ${cost.toLocaleString()}
                        </div>
                        <div className="flex items-center gap-1 text-[#6a5d50] truncate">
                          <StatIcon className="w-2.5 h-2.5 text-[#c95f36] shrink-0" />
                          <span className="truncate">
                            {locked ? `Pop ${item.unlockPop}` : statText}
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Downward speech-bubble pointer connecting tray to category dock */}
            <div className="uk-tray-pointer absolute -bottom-[8px] left-1/2 -translate-x-1/2 pointer-events-none" aria-hidden="true" />
          </div>
        )}

        {/* TIER 2: Main Icon-Above-Label Category Dock */}
        <nav
          aria-label="Construction categories"
          className="uk-panel rounded-2xl px-2 py-1.5 flex items-center gap-0.5 overflow-x-auto no-scrollbar max-w-full"
        >
          {/* Select */}
          <button
            onClick={() => setToolMode('select')}
            title="Select & inspect buildings (Esc)"
            className={`min-w-[58px] px-2 py-1.5 rounded-xl flex flex-col items-center gap-1 transition-all shrink-0 ${
              toolMode === 'select'
                ? 'bg-[#efe6d5] border-[1.5px] border-[#2f2822] text-[#2a241f]'
                : 'border-[1.5px] border-transparent text-[#5a4e43] hover:bg-[#efe6d5]/70 hover:text-[#2a241f]'
            }`}
          >
            <MousePointer2 className={`w-[18px] h-[18px] ${toolMode === 'select' ? 'text-[#c95f36]' : ''}`} />
            <span className="text-[10px] font-bold leading-none whitespace-nowrap">Select</span>
          </button>

          {!isVisiting && (
            <>
              <div className="h-8 w-px bg-[#2f2822]/15 mx-1 shrink-0" aria-hidden="true" />

              {CATEGORY_META.map((cat) => {
                const Icon = CATEGORY_ICONS[cat.id];
                const active = toolMode === 'build' && activeCategory === cat.id;
                const shortLabel =
                  cat.id === 'infrastructure'
                    ? 'Services'
                    : cat.id === 'transportation'
                      ? 'Transit'
                      : cat.id === 'landmarks'
                        ? 'Parks'
                        : cat.label;
                return (
                  <button
                    key={cat.id}
                    onClick={() => setActiveCategory(cat.id)}
                    title={cat.label}
                    className={`min-w-[60px] px-2 py-1.5 rounded-xl flex flex-col items-center gap-1 transition-all shrink-0 ${
                      active
                        ? 'bg-[#efe6d5] border-[1.5px] border-[#2f2822] text-[#2a241f]'
                        : 'border-[1.5px] border-transparent text-[#5a4e43] hover:bg-[#efe6d5]/70 hover:text-[#2a241f]'
                    }`}
                  >
                    <Icon className={`w-[18px] h-[18px] ${active ? 'text-[#c95f36]' : ''}`} />
                    <span className="text-[10px] font-bold leading-none whitespace-nowrap">{shortLabel}</span>
                  </button>
                );
              })}

              <div className="h-8 w-px bg-[#2f2822]/15 mx-1 shrink-0" aria-hidden="true" />

              <button
                onClick={() => setToolMode('expand')}
                title="Purchase locked land sectors"
                className={`min-w-[56px] px-2 py-1.5 rounded-xl flex flex-col items-center gap-1 transition-all shrink-0 ${
                  toolMode === 'expand'
                    ? 'bg-[#efe6d5] border-[1.5px] border-[#2f2822] text-[#2a241f]'
                    : 'border-[1.5px] border-transparent text-[#5a4e43] hover:bg-[#efe6d5]/70 hover:text-[#2a241f]'
                }`}
              >
                <Expand className={`w-[18px] h-[18px] ${toolMode === 'expand' ? 'text-[#c95f36]' : ''}`} />
                <span className="text-[10px] font-bold leading-none whitespace-nowrap">Expand</span>
              </button>

              <button
                onClick={() => setToolMode('demolish')}
                title="Demolish structure (50% refund)"
                className={`min-w-[58px] px-2 py-1.5 rounded-xl flex flex-col items-center gap-1 transition-all shrink-0 ${
                  toolMode === 'demolish'
                    ? 'bg-[#b8382c] border-[1.5px] border-[#2f2822] text-[#fffaf2]'
                    : 'border-[1.5px] border-transparent text-[#5a4e43] hover:bg-rose-50 hover:text-rose-800'
                }`}
              >
                <Trash2 className="w-[18px] h-[18px]" />
                <span className="text-[10px] font-bold leading-none whitespace-nowrap">Bulldoze</span>
              </button>
            </>
          )}

          <div className="h-8 w-px bg-[#2f2822]/15 mx-1 shrink-0" aria-hidden="true" />

          <button
            onClick={toggleHudCollapsed}
            title="Hide controls (H)"
            aria-label="Hide controls"
            className="w-8 h-9 rounded-xl flex items-center justify-center text-[#7a6c5e] hover:bg-[#efe6d5] hover:text-[#2a241f] transition-colors shrink-0"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </nav>
      </div>
    </>
  );
}
