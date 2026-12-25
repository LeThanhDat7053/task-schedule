import { NavLink } from 'react-router-dom';
import { ChartColumn, CalendarDays, Plus, Settings, Sun } from 'lucide-react';
import { haptic } from '@/lib/feedback';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/stores/uiStore';

const items = [
  { to: '/', label: 'Hôm nay', icon: Sun, end: true },
  { to: '/calendar', label: 'Lịch', icon: CalendarDays },
  null, // chỗ cho FAB
  { to: '/stats', label: 'Thống kê', icon: ChartColumn },
  { to: '/settings', label: 'Cài đặt', icon: Settings },
] as const;

export function BottomNav() {
  const openNewTask = useUIStore((s) => s.openNewTask);
  const selectedDate = useUIStore((s) => s.selectedDate);

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/85 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto grid h-16 max-w-2xl grid-cols-5 items-center">
        {items.map((item, i) =>
          item === null ? (
            <div key="fab" className="flex justify-center">
              {/* Floating Action Button: tạo task nhanh */}
              <button
                type="button"
                aria-label="Thêm công việc"
                onClick={() => {
                  haptic.light();
                  const d = new Date(`${selectedDate}T00:00:00`);
                  const now = new Date();
                  d.setHours(now.getHours() + 1, 0, 0, 0);
                  openNewTask({ start_time: d.toISOString() });
                }}
                className="-mt-8 flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/30 ring-4 ring-background transition active:scale-90"
              >
                <Plus className="size-7" strokeWidth={2.5} />
              </button>
            </div>
          ) : (
            <NavLink
              key={item.to}
              to={item.to}
              end={'end' in item ? item.end : false}
              onClick={() => haptic.light()}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center gap-0.5 py-1 text-[11px] font-medium transition-colors',
                  isActive ? 'text-primary' : 'text-muted-foreground',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className={cn('flex h-7 w-12 items-center justify-center rounded-full transition', isActive && 'bg-accent')}>
                    <item.icon className="size-5" strokeWidth={isActive ? 2.4 : 2} />
                  </span>
                  {item.label}
                </>
              )}
            </NavLink>
          ),
        )}
      </div>
    </nav>
  );
}
