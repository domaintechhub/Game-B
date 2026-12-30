import { ArrowUpCircle, Trash2, X, Zap } from 'lucide-react';
import { BUILDING_CATALOG } from '../game/catalog';
import { useGameStore } from '../store/gameStore';

export function BuildingInspector() {
  const selectedId = useGameStore((s) => s.selectedBuildingId);
  const buildings = useGameStore((s) => s.buildings);
  const money = useGameStore((s) => s.money);
  const isVisiting = useGameStore((s) => s.isVisiting);
  const setSelectedBuildingId = useGameStore((s) => s.setSelectedBuildingId);
  const upgradeBuilding = useGameStore((s) => s.upgradeBuilding);
  const rushConstruction = useGameStore((s) => s.rushConstruction);
  const demolishById = useGameStore((s) => s.demolishById);

  if (!selectedId) return null;
  const b = buildings.find((item) => item.id === selectedId);
  if (!b) return null;
  const def = BUILDING_CATALOG[b.type];
  if (!def) return null;

  const mult = 1 + (b.level - 1) * 0.45;
  const revenue = Math.round(def.revenue * mult);
  const maintenance = Math.round(def.maintenance * (1 + (b.level - 1) * 0.25));
  const capacity = Math.round((def.population || def.jobs) * mult);
  const upgradeCost = Math.round(def.cost * (0.75 * b.level));
  const refund = Math.round(def.cost * 0.5);
  const isBuilding = b.progress < 1;

  return (
    <aside
      aria-label="Selected building details"
      className="uk-panel fixed right-3 top-[68px] z-20 w-[274px] rounded-2xl overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[#2f2822]/18 bg-[#efe6d5] flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] text-[#c95f36] font-bold tracking-wide">
            {def.category.charAt(0).toUpperCase() + def.category.slice(1)} · Level {b.level}/3
          </div>
          <h3 className="text-sm font-bold text-[#2a241f] truncate mt-0.5">{def.name}</h3>
        </div>
        <button
          onClick={() => setSelectedBuildingId(null)}
          aria-label="Close inspector"
          className="p-1 rounded-lg text-[#5c5147] hover:bg-[#e3d6bf] hover:text-[#2a241f] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-3 text-xs">
        <p className="text-[#5c5147] leading-relaxed">{def.description}</p>

        {isBuilding && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#a6421d] font-bold">Under Construction</span>
              <span className="font-mono-num text-[#2a241f] font-semibold">{Math.round(b.progress * 100)}%</span>
            </div>
            <div className="h-2 bg-[#e3d6bf] border border-[#2f2822]/30 rounded overflow-hidden">
              <div
                className="h-full bg-[#c95f36] transition-all duration-150"
                style={{ width: `${Math.round(b.progress * 100)}%` }}
              />
            </div>
          </div>
        )}

        <div className="divide-y divide-[#2f2822]/12 border-t border-b border-[#2f2822]/18">
          <div className="py-1.5 flex items-center justify-between">
            <span className="text-[#6a5d50]">Status</span>
            <span className={isBuilding ? 'text-[#c95f36] font-bold' : 'text-emerald-700 font-bold'}>
              {isBuilding ? 'Building' : 'Operational'}
            </span>
          </div>
          {revenue > 0 && (
            <div className="py-1.5 flex items-center justify-between">
              <span className="text-[#6a5d50]">Revenue / Cycle</span>
              <span className="font-mono-num text-emerald-700 font-semibold">+${revenue.toLocaleString()}</span>
            </div>
          )}
          <div className="py-1.5 flex items-center justify-between">
            <span className="text-[#6a5d50]">Maintenance</span>
            <span className="font-mono-num text-rose-700 font-semibold">-${maintenance.toLocaleString()}</span>
          </div>
          {capacity > 0 && (
            <div className="py-1.5 flex items-center justify-between">
              <span className="text-[#6a5d50]">{def.population > 0 ? 'Housing Cap.' : 'Jobs Provided'}</span>
              <span className="font-mono-num text-[#2a241f] font-semibold">{capacity.toLocaleString()}</span>
            </div>
          )}
          {def.power !== 0 && (
            <div className="py-1.5 flex items-center justify-between">
              <span className="text-[#6a5d50]">Power Grid</span>
              <span className={`font-mono-num font-semibold ${def.power > 0 ? 'text-amber-700' : 'text-[#4a4037]'}`}>
                {def.power > 0 ? '+' : ''}{Math.round(def.power * mult)} MW
              </span>
            </div>
          )}
          {def.happiness !== 0 && (
            <div className="py-1.5 flex items-center justify-between">
              <span className="text-[#6a5d50]">Happiness</span>
              <span className={`font-mono-num font-semibold ${def.happiness > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {def.happiness > 0 ? '+' : ''}{def.happiness}
              </span>
            </div>
          )}
          <div className="py-1.5 flex items-center justify-between">
            <span className="text-[#6a5d50]">Grid Position</span>
            <span className="font-mono-num text-[#4a4037]">({b.x + 1}, {b.z + 1})</span>
          </div>
        </div>

        {!isVisiting && (
          <div className="space-y-2 pt-1">
            {isBuilding ? (
              <button
                onClick={() => rushConstruction(b.id)}
                disabled={money < 150}
                className="uk-gold-btn w-full py-2 px-3 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-45 transition-all"
              >
                <Zap className="w-3.5 h-3.5" />
                Finish Now ($150)
              </button>
            ) : !def.isRoad && b.level < 3 ? (
              <button
                onClick={() => upgradeBuilding(b.id)}
                disabled={money < upgradeCost}
                className="uk-gold-btn w-full py-2 px-3 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-45 transition-all"
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                Upgrade to Lv.{b.level + 1} (${upgradeCost.toLocaleString()})
              </button>
            ) : !def.isRoad ? (
              <div className="py-1.5 text-center text-[11px] text-[#a6421d] font-bold">
                Maximum Level Reached
              </div>
            ) : null}

            <button
              onClick={() => demolishById(b.id)}
              className="w-full py-1.5 px-3 rounded-lg border-[1.5px] border-rose-700/40 bg-rose-50 text-rose-800 hover:bg-rose-100 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Demolish (+${refund.toLocaleString()})
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
