// Lưới tuần: 7 cột × 24 giờ, gọn cho màn hình điện thoại
import { useEffect, useRef } from 'react';
import { addDays, format, isToday } from 'date-fns';
import { toDateKey } from '@/lib/recurrence';
import { cn, PRIORITY_META, WEEKDAY_SHORT } from '@/lib/utils';
import { useUIStore } from '@/stores/uiStore';
import type { TaskOccurrence } from '@/types';
import { layoutDay, minutesOfDay } from './layout';

const HOUR_H = 44;

export function WeekGrid({ weekStart, occurrences }: { weekStart: Date; occurrences: TaskOccurrence[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const byDay = new Map<string, TaskOccurrence[]>();
  for (const o of occurrences) byDay.set(o.date, [...(byDay.get(o.date) ?? []), o]);
  const { setSelectedDate, setCalendarView, openEditTask } = useUIStore.getState();

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 7 * HOUR_H });
  }, []);

  const openDay = (d: Date) => {
    setSelectedDate(toDateKey(d));
    setCalendarView('day');
  };

  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      {/* Header ngày + việc cả ngày */}
      <div className="grid grid-cols-[2rem_repeat(7,1fr)] border-b">
        <div />
        {days.map((d) => {
          const key = toDateKey(d);
          const allDay = (byDay.get(key) ?? []).filter((o) => o.task.all_day || !o.start);
          return (
            <button key={key} type="button" onClick={() => openDay(d)} className="flex min-w-0 flex-col items-center gap-0.5 py-1.5">
              <span className="text-[10px] text-muted-foreground">{WEEKDAY_SHORT[d.getDay()]}</span>
              <span className={cn('flex size-7 items-center justify-center rounded-full text-sm font-semibold', isToday(d) && 'bg-primary text-primary-foreground')}>
                {format(d, 'd')}
              </span>
              {allDay.length > 0 && <span className="w-full truncate rounded bg-accent px-0.5 text-[9px] text-accent-foreground">{allDay.length} cả ngày</span>}
            </button>
          );
        })}
      </div>

      <div ref={scrollRef} className="relative h-[calc(100dvh-19rem)] min-h-96 overflow-y-auto">
        <div className="relative grid grid-cols-[2rem_repeat(7,1fr)]" style={{ height: 24 * HOUR_H }}>
          <div className="relative">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="absolute right-1 -mt-1.5 text-[9px] tabular-nums text-muted-foreground" style={{ top: h * HOUR_H }}>
                {h ? h : ''}
              </span>
            ))}
          </div>
          {days.map((d) => {
            const key = toDateKey(d);
            const events = layoutDay(byDay.get(key) ?? [], key);
            return (
              <div key={key} className={cn('relative border-l border-border/60', isToday(d) && 'bg-primary/[0.03]')}>
                {Array.from({ length: 24 }, (_, h) => (
                  <div key={h} className="absolute inset-x-0 border-t border-border/40" style={{ top: h * HOUR_H }} />
                ))}
                {events.map(({ occ, startMin, endMin, col, cols }) => (
                  <button
                    key={occ.key}
                    type="button"
                    onClick={() => openEditTask(occ.task.id, occ.date)}
                    className={cn(
                      'absolute overflow-hidden rounded-[4px] border-l-2 bg-primary/15 px-0.5 text-left text-[9px] font-medium leading-tight',
                      PRIORITY_META[occ.task.priority].bar,
                      occ.done && 'line-through opacity-50',
                    )}
                    style={{
                      top: (startMin / 60) * HOUR_H,
                      height: Math.max(16, ((endMin - startMin) / 60) * HOUR_H - 1),
                      left: `${(col / cols) * 100}%`,
                      width: `${100 / cols}%`,
                    }}
                    title={occ.task.title}
                  >
                    {occ.task.title}
                  </button>
                ))}
                {isToday(d) && (
                  <div className="absolute inset-x-0 z-10 h-0.5 bg-destructive" style={{ top: (minutesOfDay(new Date()) / 60) * HOUR_H }} />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
