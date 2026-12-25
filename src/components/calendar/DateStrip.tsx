// Thanh chọn ngày: Hôm qua / Hôm nay / Ngày mai + chọn ngày bất kỳ + dải 7 ngày trong tuần
import { useMemo, useRef } from 'react';
import { addDays, format, isToday, parseISO, startOfWeek } from 'date-fns';
import { vi } from 'date-fns/locale';
import { CalendarSearch, ChevronLeft, ChevronRight } from 'lucide-react';
import { haptic } from '@/lib/feedback';
import { occursOn, toDateKey } from '@/lib/recurrence';
import { cn, WEEKDAY_SHORT } from '@/lib/utils';
import { useAllTasks } from '@/hooks/useTasks';
import { useSettings } from '@/stores/settingsStore';
import { useUIStore } from '@/stores/uiStore';
import { Chip } from '@/components/ui/misc';

export function DateStrip() {
  const selected = useUIStore((s) => s.selectedDate);
  const setSelectedDate = useUIStore((s) => s.setSelectedDate);
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const tasks = useAllTasks();
  const pickerRef = useRef<HTMLInputElement>(null);

  const sel = parseISO(selected);
  const todayKey = toDateKey(new Date());
  const days = useMemo(() => {
    const start = startOfWeek(sel, { weekStartsOn });
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, weekStartsOn]);

  // Số task chưa xong mỗi ngày → chấm hiển thị dưới ngày
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of days) m.set(toDateKey(d), (tasks ?? []).filter((t) => occursOn(t, d)).length);
    return m;
  }, [days, tasks]);

  const go = (key: string) => {
    haptic.light();
    setSelectedDate(key);
  };

  return (
    <div className="mb-3 space-y-2">
      <div className="no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4">
        <Chip active={selected === toDateKey(addDays(new Date(), -1))} onClick={() => go(toDateKey(addDays(new Date(), -1)))}>Hôm qua</Chip>
        <Chip active={selected === todayKey} onClick={() => go(todayKey)}>Hôm nay</Chip>
        <Chip active={selected === toDateKey(addDays(new Date(), 1))} onClick={() => go(toDateKey(addDays(new Date(), 1)))}>Ngày mai</Chip>
        <Chip
          onClick={() => {
            const el = pickerRef.current;
            if (!el) return;
            try {
              if (typeof el.showPicker === 'function') return el.showPicker();
            } catch {
              /* Safari cũ */
            }
            el.click();
          }}
          className="relative"
        >
          <CalendarSearch className="size-3.5" /> Chọn ngày
          <input
            ref={pickerRef}
            type="date"
            value={selected}
            onChange={(e) => e.target.value && go(e.target.value)}
            className="pointer-events-none absolute inset-0 opacity-0"
            tabIndex={-1}
            aria-label="Chọn ngày"
          />
        </Chip>
      </div>

      <div className="flex items-center gap-1">
        <button type="button" onClick={() => go(toDateKey(addDays(sel, -7)))} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted" aria-label="Tuần trước">
          <ChevronLeft className="size-4" />
        </button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {days.map((d) => {
            const key = toDateKey(d);
            const active = key === selected;
            const count = counts.get(key) ?? 0;
            return (
              <button
                key={key}
                type="button"
                onClick={() => go(key)}
                className={cn(
                  'flex flex-col items-center rounded-xl py-1.5 transition',
                  active ? 'bg-primary text-primary-foreground shadow-md shadow-primary/30' : 'hover:bg-muted',
                )}
                aria-label={format(d, 'EEEE dd/MM', { locale: vi })}
                aria-pressed={active}
              >
                <span className={cn('text-[10px] font-medium', !active && 'text-muted-foreground')}>{WEEKDAY_SHORT[d.getDay()]}</span>
                <span className={cn('text-base font-semibold tabular-nums', !active && isToday(d) && 'text-primary')}>{format(d, 'd')}</span>
                <span className={cn('mt-0.5 h-1 w-1 rounded-full', count ? (active ? 'bg-primary-foreground' : 'bg-primary') : 'bg-transparent')} />
              </button>
            );
          })}
        </div>
        <button type="button" onClick={() => go(toDateKey(addDays(sel, 7)))} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted" aria-label="Tuần sau">
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  );
}
