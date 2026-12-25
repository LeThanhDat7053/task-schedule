// Lưới tháng: mỗi ngày hiện tên việc theo màu danh mục, chạm để chọn ngày
import { addDays, format, isSameMonth, isToday, startOfMonth, startOfWeek } from 'date-fns';
import { toDateKey } from '@/lib/recurrence';
import { cn, WEEKDAY_SHORT } from '@/lib/utils';
import { useSettings } from '@/stores/settingsStore';
import type { TaskOccurrence } from '@/types';
import { useEventStyle, useEventTitle, useIsDayOff } from './shared';

const MAX_PILLS = 2;

export function monthGridRange(month: Date, weekStartsOn: 0 | 1) {
  const start = startOfWeek(startOfMonth(month), { weekStartsOn });
  return { start, end: addDays(start, 41) };
}

export function MonthGrid({ month, occurrences, selected, onSelect, weekStartsOn }: {
  month: Date;
  occurrences: TaskOccurrence[];
  selected: string;
  onSelect: (key: string) => void;
  weekStartsOn: 0 | 1;
}) {
  const eventStyle = useEventStyle();
  const eventTitle = useEventTitle();
  const isDayOff = useIsDayOff();
  const daysOff = useSettings((s) => s.daysOff);
  const { start } = monthGridRange(month, weekStartsOn);
  // Bỏ các tuần cuối nằm hoàn toàn ở tháng sau
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i)).filter((_, i) => i < 7 || isSameMonth(addDays(start, i - (i % 7)), month));
  const byDay = new Map<string, TaskOccurrence[]>();
  for (const o of occurrences) byDay.set(o.date, [...(byDay.get(o.date) ?? []), o]);

  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
      <div className="grid grid-cols-7 border-b">
        {Array.from({ length: 7 }, (_, i) => (i + weekStartsOn) % 7).map((wd) => (
          <span key={wd} className={cn('py-2 text-center text-xs font-semibold', daysOff.includes(wd) ? 'text-rose-500' : 'text-muted-foreground')}>
            {WEEKDAY_SHORT[wd]}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d, i) => {
          const key = toDateKey(d);
          const list = byDay.get(key) ?? [];
          const active = key === selected;
          const outside = !isSameMonth(d, month);
          const off = isDayOff(d);
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelect(key)}
              aria-pressed={active}
              aria-label={`${format(d, 'dd/MM')}: ${list.length} công việc${off ? ', ngày nghỉ' : ''}`}
              className={cn(
                'flex min-h-[4.5rem] min-w-0 flex-col items-stretch gap-0.5 border-border/60 p-0.5 pb-1 text-left transition-colors lg:min-h-24 lg:p-1',
                i % 7 !== 6 && 'border-r',
                i < days.length - 7 && 'border-b',
                active ? 'bg-accent' : off ? 'day-off' : 'hover:bg-muted/60',
                active && off && 'ring-2 ring-inset ring-primary/60',
              )}
            >
              <span
                className={cn(
                  'mx-auto flex size-6 items-center justify-center rounded-full text-[13px] font-medium tabular-nums lg:mx-0',
                  off && 'text-rose-500',
                  outside && 'opacity-40',
                  active && 'font-bold',
                  isToday(d) && 'bg-primary font-bold text-primary-foreground opacity-100',
                )}
              >
                {format(d, 'd')}
              </span>
              {off && <span className={cn('text-center text-[10px] font-medium leading-3 text-rose-500 lg:text-left lg:px-1 lg:text-xs lg:leading-4', outside && 'opacity-50')}>Nghỉ</span>}
              {list.slice(0, MAX_PILLS).map((o) => (
                <span
                  key={o.key}
                  style={eventStyle(o.task)}
                  className={cn(
                    'ev-soft block overflow-hidden whitespace-nowrap rounded px-1 text-[10px] font-medium leading-4 lg:rounded-md lg:px-1.5 lg:text-xs lg:leading-5',
                    outside && 'opacity-50',
                    o.done && 'line-through opacity-50',
                  )}
                >
                  {eventTitle(o.task)}
                </span>
              ))}
              {list.length > MAX_PILLS && <span className="px-1 text-[10px] font-medium leading-3 text-muted-foreground lg:text-xs">+{list.length - MAX_PILLS}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
