import {
  Award,
  Building2,
  Coins,
  Factory,
  FlaskConical,
  Globe2,
  Home,
  Landmark,
  LayoutDashboard,
  Route,
  ShieldCheck,
  TrainFront,
} from 'lucide-react';
import { useGameStore, type NavDrawerTab } from '../store/gameStore';
import type { BuildingCategory } from '../game/types';

export function LeftNavRail() {
  const activeDrawer = useGameStore((s) => s.activeDrawer);
  const activeCategory = useGameStore((s) => s.activeCategory);
  const toolMode = useGameStore((s) => s.toolMode);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);
  const setActiveCategory = useGameStore((s) => s.setActiveCategory);

  const drawerButtons: Array<{ id: Exclude<NavDrawerTab, null>; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'City Overview', icon: LayoutDashboard },
    { id: 'economy', label: 'Economy & Loans', icon: Coins },
    { id: 'research', label: 'Research Tree', icon: FlaskConical },
    { id: 'achievements', label: 'Achievements', icon: Award },
    { id: 'kingdoms', label: 'Kingdoms & Online', icon: Globe2 },
  ];

  const categoryButtons: Array<{ id: BuildingCategory; label: string; icon: typeof Home }> = [
    { id: 'roads', label: 'Roads & Bridges', icon: Route },
    { id: 'residential', label: 'Residential', icon: Home },
    { id: 'commercial', label: 'Commercial', icon: Building2 },
    { id: 'industrial', label: 'Industrial', icon: Factory },
    { id: 'infrastructure', label: 'Public Services', icon: ShieldCheck },
    { id: 'transportation', label: 'Transportation', icon: TrainFront },
    { id: 'landmarks', label: 'Parks & Landmarks', icon: Landmark },
  ];

  return (
    <aside
      aria-label="Primary city navigation"
      className="uk-panel fixed left-3 top-[68px] z-20 w-[52px] rounded-2xl py-2.5 flex flex-col items-center gap-1"
    >
      {drawerButtons.map((btn) => {
        const Icon = btn.icon;
        const active = activeDrawer === btn.id;
        return (
          <button
            key={btn.id}
            onClick={() => setActiveDrawer(btn.id)}
            title={btn.label}
            aria-label={btn.label}
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-all ${
              active
                ? 'uk-gold-btn'
                : 'text-[#3a3129] hover:bg-[#e7dcc7]'
            }`}
          >
            <Icon className="w-[17px] h-[17px]" />
          </button>
        );
      })}

      <div className="w-6 h-px bg-[#2f2822]/25 my-1.5" aria-hidden="true" />

      {categoryButtons.map((btn) => {
        const Icon = btn.icon;
        const active = toolMode === 'build' && activeCategory === btn.id;
        return (
          <button
            key={btn.id}
            onClick={() => setActiveCategory(btn.id)}
            title={btn.label}
            aria-label={btn.label}
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-all ${
              active
                ? 'bg-[#c95f36]/18 text-[#a6421d] ring-1 ring-[#c95f36]'
                : 'text-[#5b5045] hover:bg-[#e7dcc7] hover:text-[#2a241f]'
            }`}
          >
            <Icon className="w-[17px] h-[17px]" />
          </button>
        );
      })}
    </aside>
  );
}
