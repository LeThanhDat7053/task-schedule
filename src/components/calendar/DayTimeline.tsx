// Timeline theo giờ của 1 ngày: việc hiển thị theo khung giờ, vạch "bây giờ", chạm ô trống để tạo việc
import { useEffect, useRef } from 'react';
import { format, isToday, parseISO } from 'date-fns';
import { Bell, Repeat } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/stores/uiStore';
import type { TaskOccurrence } from '@/types';
import { layoutDay } from './layout';
import { useEventStyle, useEventTitle, useIsDayOff, useNowMinutes, useOffHours } from './shared';

const HOUR_H = 60;

export function DayTimeline({ date, occurrences }: { date: string; occurrences: TaskOccurrence[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const eventStyle = useEventStyle();
  const eventTitle = useEventTitle();
  const nowMin = useNowMinutes();
  const day = parseISO(date);
  const today = isToday(day);
  const dayOff = useIsDayOff()(day);
  const offHours = useOffHours();
  const events = layoutDay(occurrences, date);
  const allDay = occurrences.filter((o) => o.task.all_day || !o.start);
  const { openEditTask, openNewTask } = useUIStore.getState();

  // Cuộn tới giờ hiện tại (hoặc 7h sáng)
  useEffect(() => {
    const target = isToday(day) ? Math.max(0, nowMin / 60 - 1.5) : 7;
    scrollRef.current?.scrollTo({ top: target * HOUR_H - 10 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  const createAt = (hour: number) => {
    const s = new Date(day);
    s.setHours(hour, 0, 0, 0);
    openNewTask({ start_time: s.toISOString(), end_time: new Date(s.getTime() + 3600_000).toISOString() });
  };

  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
      {(allDay.length > 0 || dayOff) && (
        <div className="flex gap-2 border-b p-2.5">
          <span className="w-10 shrink-0 pt-1.5 text-right text-[11px] leading-tight text-muted-foreground">Cả ngày</span>
          <div className="min-w-0 flex-1 space-y-1">
            {dayOff && <p className="rounded-lg bg-rose-500/10 px-3 py-1.5 text-[13px] font-semibold text-rose-600 dark:text-rose-400">Ngày nghỉ</p>}
            {allDay.map((o) => (
              <button
                key={o.key}
                type="button"
                style={eventStyle(o.task)}
                onClick={() => openEditTask(o.task.id, o.date)}
                className={cn('ev-soft block w-full truncate rounded-lg px-3 py-1.5 text-left text-[13px] font-semibold', o.done && 'line-through opacity-50')}
              >
                {eventTitle(o.task)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div ref={scrollRef} className="relative h-[calc(100dvh-22rem)] min-h-80 overflow-y-auto">
        <div className={cn('relative', dayOff && 'day-off')} style={{ height: 24 * HOUR_H }}>
          {!dayOff &&
            offHours.map(([from, to]) => <div key={from} className="absolute left-14 right-0 bg-muted/60" style={{ top: (from / 60) * HOUR_H, height: ((to - from) / 60) * HOUR_H }} />)}
          {Array.from({ length: 24 }, (_, h) => (
            <div key={h} className="absolute inset-x-0 flex" style={{ top: h * HOUR_H, height: HOUR_H }}>
              <span className={cn('w-14 shrink-0 -translate-y-2 pr-2.5 text-right text-[11px] tabular-nums text-muted-foreground', today && Math.abs(nowMin - h * 60) < 12 && 'invisible')}>
                {h === 0 ? '' : `${String(h).padStart(2, '0')}:00`}
              </span>
              <button type="button" className={cn('relative flex-1 hover:bg-accent/40', h > 0 && 'border-t border-border/70')} onClick={() => createAt(h)} aria-label={`Tạo việc lúc ${h} giờ`}>
                <span className="absolute inset-x-0 top-1/2 border-t border-dashed border-border/40" />
              </button>
            </div>
          ))}

          {/* Sự kiện */}
          <div className="pointer-events-none absolute inset-y-0 left-14 right-1.5">
            {events.map(({ occ, startMin, endMin, col, cols }) => {
              const roomy = endMin - startMin >= 45;
              return (
                <button
                  key={occ.key}
                  type="button"
                  onClick={() => openEditTask(occ.task.id, occ.date)}
                  className={cn(
                    'ev-soft pointer-events-auto absolute flex flex-col items-start overflow-hidden rounded-xl px-3 text-left ring-2 ring-card transition active:scale-[0.99]',
                    roomy ? 'py-2' : 'justify-center py-0.5',
                    occ.done && 'opacity-50',
                  )}
                  style={{
                    ...eventStyle(occ.task),
                    top: (startMin / 60) * HOUR_H + 1,
                    height: Math.max(26, ((endMin - startMin) / 60) * HOUR_H - 2),
                    left: `calc(${(col / cols) * 100}% + 2px)`,
                    width: `calc(${100 / cols}% - 4px)`,
                  }}
                >
                  <span className={cn('w-full text-[13px] font-semibold leading-snug', endMin - startMin >= 90 ? 'line-clamp-2' : 'truncate', occ.done && 'line-through')}>{eventTitle(occ.task)}</span>
                  {roomy && occ.start && (
                    <span className="flex w-full items-center gap-1.5 truncate text-xs opacity-80 [&_svg]:size-3 [&_svg]:shrink-0">
                      {format(occ.start, 'HH:mm')}
                      {occ.end ? ` – ${format(occ.end, 'HH:mm')}` : ''}
                      {occ.task.notify_enabled && <Bell aria-label="Có nhắc" />}
                      {occ.task.is_recurring && <Repeat aria-label="Lặp lại" />}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Vạch thời gian hiện tại */}
          {today && (
            <div className="pointer-events-none absolute left-1.5 right-0 z-10 flex -translate-y-1/2 items-center" style={{ top: (nowMin / 60) * HOUR_H }}>
              <span className="w-11 rounded-full bg-destructive py-0.5 text-center text-[11px] font-semibold tabular-nums text-white">
                {`${String(Math.floor(nowMin / 60)).padStart(2, '0')}:${String(nowMin % 60).padStart(2, '0')}`}
              </span>
              <span className="h-0.5 flex-1 bg-destructive" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
