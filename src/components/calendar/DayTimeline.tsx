// Timeline theo giờ của 1 ngày: task hiển thị theo khung giờ, vạch "bây giờ", chạm ô trống để tạo task
import { useEffect, useRef, useState } from 'react';
import { format, isToday, parseISO } from 'date-fns';
import { cn, PRIORITY_META } from '@/lib/utils';
import { useUIStore } from '@/stores/uiStore';
import type { TaskOccurrence } from '@/types';
import { layoutDay, minutesOfDay } from './layout';

const HOUR_H = 56;

export function DayTimeline({ date, occurrences }: { date: string; occurrences: TaskOccurrence[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const day = parseISO(date);
  const events = layoutDay(occurrences, date);
  const allDay = occurrences.filter((o) => o.task.all_day || !o.start);
  const [nowMin, setNowMin] = useState(() => minutesOfDay(new Date()));

  useEffect(() => {
    const t = setInterval(() => setNowMin(minutesOfDay(new Date())), 60_000);
    return () => clearInterval(t);
  }, []);

  // Cuộn tới giờ hiện tại (hoặc 7h sáng)
  useEffect(() => {
    const target = isToday(day) ? Math.max(0, nowMin / 60 - 1.5) : 7;
    scrollRef.current?.scrollTo({ top: target * HOUR_H });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  const createAt = (hour: number) => {
    const s = new Date(day);
    s.setHours(hour, 0, 0, 0);
    useUIStore.getState().openNewTask({ start_time: s.toISOString(), end_time: new Date(s.getTime() + 3600_000).toISOString() });
  };

  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      {allDay.length > 0 && (
        <div className="space-y-1 border-b p-2">
          {allDay.map((o) => (
            <button
              key={o.key}
              type="button"
              onClick={() => useUIStore.getState().openEditTask(o.task.id, o.date)}
              className={cn('block w-full truncate rounded-md bg-accent px-2 py-1 text-left text-xs font-medium text-accent-foreground', o.done && 'line-through opacity-60')}
            >
              {o.task.title}
            </button>
          ))}
        </div>
      )}

      <div ref={scrollRef} className="relative h-[calc(100dvh-20rem)] min-h-96 overflow-y-auto">
        <div className="relative" style={{ height: 24 * HOUR_H }}>
          {Array.from({ length: 24 }, (_, h) => (
            <div key={h} className="absolute inset-x-0 flex border-t border-border/60" style={{ top: h * HOUR_H, height: HOUR_H }}>
              <span className="-mt-2 w-12 shrink-0 bg-card pr-2 text-right text-[10px] tabular-nums text-muted-foreground">
                {h === 0 ? '' : `${String(h).padStart(2, '0')}:00`}
              </span>
              <button type="button" className="flex-1 hover:bg-accent/40" onClick={() => createAt(h)} aria-label={`Tạo việc lúc ${h} giờ`} />
            </div>
          ))}

          {/* Sự kiện */}
          <div className="pointer-events-none absolute inset-y-0 left-12 right-1">
            {events.map(({ occ, startMin, endMin, col, cols }) => (
              <button
                key={occ.key}
                type="button"
                onClick={() => useUIStore.getState().openEditTask(occ.task.id, occ.date)}
                className={cn(
                  'pointer-events-auto absolute overflow-hidden rounded-lg border-l-4 bg-primary/10 px-2 py-1 text-left shadow-xs transition hover:bg-primary/20',
                  PRIORITY_META[occ.task.priority].bar,
                  occ.done && 'opacity-50',
                )}
                style={{
                  top: (startMin / 60) * HOUR_H + 1,
                  height: Math.max(22, ((endMin - startMin) / 60) * HOUR_H - 2),
                  left: `calc(${(col / cols) * 100}% + 2px)`,
                  width: `calc(${100 / cols}% - 4px)`,
                }}
              >
                <p className={cn('truncate text-xs font-semibold', occ.done && 'line-through')}>{occ.task.title}</p>
                {endMin - startMin >= 45 && occ.start && (
                  <p className="truncate text-[10px] text-muted-foreground">
                    {format(occ.start, 'HH:mm')}
                    {occ.end ? ` – ${format(occ.end, 'HH:mm')}` : ''}
                  </p>
                )}
              </button>
            ))}
          </div>

          {/* Vạch thời gian hiện tại */}
          {isToday(day) && (
            <div className="pointer-events-none absolute left-10 right-0 z-10 flex items-center" style={{ top: (nowMin / 60) * HOUR_H }}>
              <span className="size-2.5 rounded-full bg-destructive" />
              <span className="h-0.5 flex-1 bg-destructive" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
