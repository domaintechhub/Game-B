import { CheckCheck, X } from 'lucide-react';
import { useGameStore } from '../store/gameStore';

export function NotificationPanel() {
  const open = useGameStore((s) => s.showNotifications);
  const activeDrawer = useGameStore((s) => s.activeDrawer);
  const notifications = useGameStore((s) => s.notifications);
  const toggleNotifications = useGameStore((s) => s.toggleNotifications);
  const markAllNotificationsRead = useGameStore((s) => s.markAllNotificationsRead);

  if (!open) return null;

  const posClass = activeDrawer
    ? 'right-[66px] top-[70px]'
    : 'left-3 bottom-[92px]';

  return (
    <div className={`uk-panel fixed ${posClass} z-30 w-[308px] max-h-[340px] rounded-2xl flex flex-col overflow-hidden`}>
      <div className="px-3.5 py-2.5 border-b border-[#2f2822]/18 bg-[#efe6d5] flex items-center justify-between">
        <span className="text-xs font-bold text-[#2a241f] tracking-wide">Notifications</span>
        <div className="flex items-center gap-1.5">
          <button
            onClick={markAllNotificationsRead}
            className="text-[11px] text-[#a6421d] font-semibold hover:underline flex items-center gap-1"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Mark read
          </button>
          <button
            onClick={toggleNotifications}
            aria-label="Close notifications"
            className="p-1 text-[#5c5147] hover:text-[#2a241f] rounded hover:bg-[#e3d6bf]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="divide-y divide-[#2f2822]/12 overflow-y-auto uk-scroll">
        {notifications.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#6a5d50]">No notifications yet.</div>
        ) : (
          notifications.map((n) => (
            <div key={n.id} className={`px-3.5 py-2.5 text-xs ${n.read ? 'opacity-65' : 'bg-[#fffaf2]'}`}>
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-bold ${
                    n.kind === 'milestone'
                      ? 'text-[#a6421d]'
                      : n.kind === 'warning'
                        ? 'text-rose-700'
                        : n.kind === 'success'
                          ? 'text-emerald-700'
                          : 'text-[#2a241f]'
                  }`}
                >
                  {n.title}
                </span>
              </div>
              <p className="text-[#5c5147] mt-0.5 leading-relaxed">{n.body}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
