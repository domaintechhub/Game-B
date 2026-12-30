import {
  Award,
  Bell,
  Coins,
  FlaskConical,
  Globe2,
  LayoutDashboard,
} from 'lucide-react';
import { useGameStore, type NavDrawerTab } from '../store/gameStore';

export function LeftNavRail() {
  const activeDrawer = useGameStore((s) => s.activeDrawer);
  const showNotifications = useGameStore((s) => s.showNotifications);
  const notifications = useGameStore((s) => s.notifications);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);
  const toggleNotifications = useGameStore((s) => s.toggleNotifications);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const drawerButtons: Array<{ id: Exclude<NavDrawerTab, null>; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'City Overview', icon: LayoutDashboard },
    { id: 'economy', label: 'Economy & Treasury', icon: Coins },
    { id: 'research', label: 'Research Tree', icon: FlaskConical },
    { id: 'achievements', label: 'Achievements', icon: Award },
    { id: 'kingdoms', label: 'Kingdoms & Online', icon: Globe2 },
  ];

  return (
    <nav
      aria-label="Primary city navigation"
      className="fixed left-3 top-[68px] z-20 flex items-center gap-1.5"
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
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
              active
                ? 'uk-gold-btn'
                : 'uk-icon-btn'
            }`}
          >
            <Icon className="w-[18px] h-[18px]" />
          </button>
        );
      })}

      <button
        onClick={toggleNotifications}
        title="Notifications"
        aria-label="Notifications"
        className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-all ${
          showNotifications ? 'uk-gold-btn' : 'uk-icon-btn'
        }`}
      >
        <Bell className="w-[18px] h-[18px]" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-0.5 bg-[#c95f36] border-[1.5px] border-[#2f2822] text-[#fffaf2] text-[9px] font-bold rounded-full flex items-center justify-center leading-none">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
    </nav>
  );
}
