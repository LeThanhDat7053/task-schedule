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
import { useIsDayOff } from './shared';

function useGoToDate() {
  const setSelectedDate = useUIStore((s) => s.setSelectedDate);
  return (key: string) => {
    haptic.light();
    setSelectedDate(key);
  };
}

export function DateStrip() {
  const selected = useUIStore((s) => s.selectedDate);
  const go = useGoToDate();
  const pickerRef = useRef<HTMLInputElement>(null);
  const quick = [
    { label: 'Hôm qua', key: toDateKey(addDays(new Date(), -1)) },
    { label: 'Hôm nay', key: toDateKey(new Date()) },
    { label: 'Ngày mai', key: toDateKey(addDays(new Date(), 1)) },
  ];

  return (
    <div className="mb-3 space-y-2.5">
      <WeekStrip />
      <div className="no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4">
        {quick.map((q) => (
          <Chip key={q.key} active={selected === q.key} onClick={() => go(q.key)} className="px-2.5">{q.label}</Chip>
        ))}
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
          className="relative px-2.5"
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
    </div>
  );
}

/** Dải 7 ngày của tuần đang chọn, có chấm ở ngày có việc */
export function WeekStrip({ className, arrows = true }: { className?: string; arrows?: boolean }) {
  const selected = useUIStore((s) => s.selectedDate);
  const go = useGoToDate();
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const tasks = useAllTasks();
  const isDayOff = useIsDayOff();
  const sel = parseISO(selected);

  const days = useMemo(() => {
    const start = startOfWeek(parseISO(selected), { weekStartsOn });
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [selected, weekStartsOn]);
  const busy = useMemo(() => new Set(days.filter((d) => (tasks ?? []).some((t) => occursOn(t, d))).map(toDateKey)), [days, tasks]);

  return (
    <div className={cn('flex items-center rounded-2xl border bg-card p-1.5 shadow-xs', className)}>
      {arrows && (
        <button type="button" onClick={() => go(toDateKey(addDays(sel, -7)))} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted" aria-label="Tuần trước">
          <ChevronLeft className="size-4" />
        </button>
      )}
      <div className="grid flex-1 grid-cols-7 gap-0.5">
        {days.map((d) => {
          const key = toDateKey(d);
          const active = key === selected;
          return (
            <button
              key={key}
              type="button"
              onClick={() => go(key)}
              className={cn('flex flex-col items-center rounded-xl py-1.5 transition-colors', active ? 'bg-primary text-primary-foreground' : isDayOff(d) ? 'day-off' : 'hover:bg-muted')}
              aria-label={format(d, 'EEEE dd/MM', { locale: vi })}
              aria-pressed={active}
            >
              <span className={cn('text-[11px] font-medium', !active && (isDayOff(d) ? 'text-rose-500' : 'text-muted-foreground'))}>{WEEKDAY_SHORT[d.getDay()]}</span>
              <span className={cn('text-base font-semibold leading-6 tabular-nums', !active && isToday(d) && 'text-primary')}>{format(d, 'd')}</span>
              <span className={cn('size-1 rounded-full', busy.has(key) ? (active ? 'bg-primary-foreground' : 'bg-primary') : 'bg-transparent')} />
            </button>
          );
        })}
      </div>
      {arrows && (
        <button type="button" onClick={() => go(toDateKey(addDays(sel, 7)))} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted" aria-label="Tuần sau">
          <ChevronRight className="size-4" />
        </button>
      )}
    </div>
  );
}
