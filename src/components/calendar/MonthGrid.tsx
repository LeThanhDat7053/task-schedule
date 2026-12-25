// Lưới tháng 6×7: chấm màu theo ưu tiên, chạm để chọn ngày
import { addDays, format, isSameMonth, isToday, startOfMonth, startOfWeek } from 'date-fns';
import { toDateKey } from '@/lib/recurrence';
import { cn, PRIORITY_META, WEEKDAY_SHORT } from '@/lib/utils';
import type { TaskOccurrence } from '@/types';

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
  const { start } = monthGridRange(month, weekStartsOn);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const byDay = new Map<string, TaskOccurrence[]>();
  for (const o of occurrences) byDay.set(o.date, [...(byDay.get(o.date) ?? []), o]);
  const headers = Array.from({ length: 7 }, (_, i) => WEEKDAY_SHORT[(i + weekStartsOn) % 7]);

  return (
    <div className="rounded-2xl border bg-card p-2">
      <div className="grid grid-cols-7 pb-1">
        {headers.map((h) => (
          <span key={h} className="text-center text-[11px] font-medium text-muted-foreground">{h}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {days.map((d) => {
          const key = toDateKey(d);
          const list = byDay.get(key) ?? [];
          const pending = list.filter((o) => !o.done);
          const active = key === selected;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelect(key)}
              className={cn(
                'flex aspect-square flex-col items-center justify-start rounded-xl pt-1.5 transition',
                !isSameMonth(d, month) && 'opacity-35',
                active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
              )}
              aria-label={`${format(d, 'dd/MM')}: ${list.length} công việc`}
            >
              <span className={cn('text-sm font-medium tabular-nums', !active && isToday(d) && 'font-bold text-primary')}>{format(d, 'd')}</span>
              <span className="mt-1 flex gap-0.5">
                {pending.slice(0, 3).map((o) => (
                  <span key={o.key} className={cn('size-1.5 rounded-full', active ? 'bg-primary-foreground' : PRIORITY_META[o.task.priority].dot)} />
                ))}
                {pending.length === 0 && list.length > 0 && <span className={cn('size-1.5 rounded-full', active ? 'bg-primary-foreground/60' : 'bg-success/60')} />}
              </span>
              {pending.length > 3 && <span className="text-[9px] leading-none opacity-70">+{pending.length - 3}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
