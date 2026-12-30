import {
  ChevronDown,
  ChevronUp,
  Expand,
  Eye,
  Hammer,
  MapPin,
  MousePointer2,
  RotateCw,
  Trash2,
  Video,
} from 'lucide-react';
import { BUILDING_LIST, CATEGORY_META } from '../game/catalog';
import { useGameStore } from '../store/gameStore';
import type { CameraPreset } from '../game/types';

interface BottomDockProps {
  onCameraPreset: (preset: CameraPreset) => void;
  onResetCamera: () => void;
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

  return (
    <div
      className={`fixed left-1/2 -translate-x-1/2 z-20 flex flex-col items-center transition-transform duration-200 max-w-[min(980px,92vw)] w-full ${
        hudCollapsed ? 'bottom-0 translate-y-[calc(100%-34px)]' : 'bottom-3'
      }`}
    >
      {/* Collapse / Expand toggle tab */}
      <button
        onClick={toggleHudCollapsed}
        className="uk-panel border-b-0 rounded-t-xl px-4 py-1 text-[11px] font-semibold text-[#4a4037] hover:text-[#2a241f] flex items-center gap-1.5 transition-colors shadow-none"
      >
        {hudCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        {hudCollapsed ? 'Show Controls (H)' : 'Hide Controls (H)'}
      </button>

      {/* Unified Horizontal Construction & Camera Dock */}
      <div className="uk-panel rounded-2xl w-full overflow-hidden">
        {/* Top toolbar strip: tools, categories, camera presets */}
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[#2f2822]/18 overflow-x-auto uk-scroll bg-[#efe6d5]">
          {/* Core tools */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => setToolMode('select')}
              title="Select & inspect buildings"
              className={`flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg transition-all whitespace-nowrap ${
                toolMode === 'select'
                  ? 'uk-gold-btn font-semibold'
                  : 'text-[#3a3129] hover:bg-[#e3d6bf]'
              }`}
            >
              <MousePointer2 className="w-3.5 h-3.5" />
              Select
            </button>
            {!isVisiting && (
              <>
                <button
                  onClick={() => setToolMode('expand')}
                  title="Purchase locked land sectors"
                  className={`flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg transition-all whitespace-nowrap ${
                    toolMode === 'expand'
                      ? 'uk-gold-btn font-semibold'
                      : 'text-[#3a3129] hover:bg-[#e3d6bf]'
                  }`}
                >
                  <Expand className="w-3.5 h-3.5" />
                  Expand
                </button>
                <button
                  onClick={rotateBuild}
                  title="Rotate building placement (R)"
                  className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg text-[#3a3129] hover:bg-[#e3d6bf] transition-colors whitespace-nowrap"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Rotate
                </button>
                <button
                  onClick={() => setToolMode('demolish')}
                  title="Demolish structure (50% refund)"
                  className={`flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg transition-colors whitespace-nowrap ${
                    toolMode === 'demolish'
                      ? 'bg-[#b8382c] border border-[#2f2822] text-[#fffaf2] font-semibold'
                      : 'text-[#3a3129] hover:bg-[#e3d6bf]'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Demolish
                </button>
              </>
            )}
          </div>

          <div className="h-4 w-px bg-[#2f2822]/20 shrink-0" aria-hidden="true" />

          {/* Build Category Tabs */}
          {!isVisiting && (
            <div className="flex items-center gap-0.5 shrink-0">
              {CATEGORY_META.map((cat) => {
                const active = toolMode === 'build' && activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`px-2.5 py-1 text-xs rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#c95f36]/18 text-[#9e3e19] font-bold ring-1 ring-[#c95f36]/60'
                        : 'text-[#5a4e43] hover:text-[#2a241f] hover:bg-[#e3d6bf]'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="h-4 w-px bg-[#2f2822]/20 shrink-0" aria-hidden="true" />

          {/* Camera Views */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => onCameraPreset('aerial')}
              title="Aerial overview camera"
              className={`flex items-center gap-1 px-2 py-1 text-[11px] rounded-lg transition-colors whitespace-nowrap ${
                cameraPreset === 'aerial' ? 'bg-[#2f2822] text-[#f8f2e6] font-semibold' : 'text-[#5a4e43] hover:text-[#2a241f] hover:bg-[#e3d6bf]'
              }`}
            >
              <Eye className="w-3 h-3" />
              Aerial
            </button>
            <button
              onClick={() => onCameraPreset('street')}
              title="Street-level skyline camera"
              className={`flex items-center gap-1 px-2 py-1 text-[11px] rounded-lg transition-colors whitespace-nowrap ${
                cameraPreset === 'street' ? 'bg-[#2f2822] text-[#f8f2e6] font-semibold' : 'text-[#5a4e43] hover:text-[#2a241f] hover:bg-[#e3d6bf]'
              }`}
            >
              <Video className="w-3 h-3" />
              Street
            </button>
            <button
              onClick={onResetCamera}
              title="Reset camera position"
              className="flex items-center gap-1 px-2 py-1 text-[11px] rounded-lg text-[#5a4e43] hover:text-[#2a241f] hover:bg-[#e3d6bf] transition-colors whitespace-nowrap"
            >
              <MapPin className="w-3 h-3" />
              Reset
            </button>
          </div>
        </div>

        {/* Building cards row */}
        {!isVisiting && toolMode === 'build' && (
          <div className="flex items-stretch gap-2 p-2.5 overflow-x-auto uk-scroll">
            {categoryItems.map((item) => {
              const cost = getEffectiveBuildCost(item.type);
              const locked = population < item.unlockPop;
              const affordable = money >= cost;
              const selected = buildType === item.type;

              let statText = '';
              if (item.population > 0) statText = `+${item.population} pop`;
              else if (item.revenue > 0) statText = `+$${item.revenue}/d`;
              else if (item.power > 0) statText = `+${item.power} MW`;
              else if (item.trafficCapacity > 0) statText = `+${item.trafficCapacity} flow`;
              else if (item.healthcare > 0) statText = `+${item.healthcare} health`;
              else if (item.education > 0) statText = `+${item.education} edu`;
              else if (item.safety > 0) statText = `+${item.safety} safety`;
              else if (item.happiness > 0) statText = `+${item.happiness} happy`;

              return (
                <button
                  key={item.type}
                  onClick={() => selectBuildType(item.type)}
                  className={`min-w-[156px] text-left px-3 py-2 rounded-xl border-[1.5px] transition-all shrink-0 ${
                    selected
                      ? 'bg-[#c95f36]/14 border-[#c95f36] text-[#2a241f] shadow-[0_2px_0_rgba(201,95,54,0.3)]'
                      : 'bg-[#fffaf2] border-[#2f2822]/28 hover:border-[#2f2822] text-[#2a241f]'
                  } ${locked ? 'opacity-55' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold truncate">{item.shortName}</span>
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0 border border-[#2f2822]"
                      style={{ backgroundColor: item.accentHex }}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-mono-num">
                    <span className={affordable && !locked ? 'text-[#a6421d] font-bold' : 'text-rose-700 font-bold'}>
                      ${cost.toLocaleString()}
                    </span>
                    <span className="text-[#5c5147] font-medium">
                      {locked ? `Pop ${item.unlockPop}` : statText}
                    </span>
                  </div>
                  {item.maintenance > 0 && !locked && (
                    <div className="mt-0.5 text-[10px] font-mono-num text-[#7a6d60]">
                      Upkeep ${item.maintenance}/d
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Contextual helper strip for Select / Expand / Demolish / Visiting */}
        {(isVisiting || toolMode !== 'build') && (
          <div className="px-3.5 py-2 text-xs text-[#4a4037] flex items-center justify-between gap-4">
            {isVisiting ? (
              <span>Viewing another ruler&apos;s kingdom in read-only mode. Click any tile to send a live location ping.</span>
            ) : toolMode === 'expand' ? (
              <span>Click any highlighted border sector on the 3D map to purchase new land and expand your kingdom.</span>
            ) : toolMode === 'demolish' ? (
              <span className="text-rose-700 font-semibold">Click any road or building to demolish it and recover 50% of its construction cost.</span>
            ) : (
              <span className="flex items-center gap-1.5">
                <Hammer className="w-3.5 h-3.5 text-[#c95f36]" />
                Click any building to inspect, upgrade, or manage it. Select a category above to construct.
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
