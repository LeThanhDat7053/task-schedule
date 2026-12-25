// Lưới tuần: 7 cột × 24 giờ. Chạm ngày → view Ngày, chạm ô trống → tạo việc
import { useEffect, useRef } from 'react';
import { addDays, format, isToday } from 'date-fns';
import { toDateKey } from '@/lib/recurrence';
import { cn, WEEKDAY_SHORT } from '@/lib/utils';
import { useUIStore } from '@/stores/uiStore';
import type { TaskOccurrence } from '@/types';
import { layoutDay } from './layout';
import { useEventStyle, useEventTitle, useIsDayOff, useNowMinutes, useOffHours } from './shared';

const HOUR_H = 52;
const COLS = 'grid grid-cols-[2.25rem_repeat(7,minmax(0,1fr))] lg:grid-cols-[3.25rem_repeat(7,minmax(0,1fr))]';

export function WeekGrid({ weekStart, occurrences }: { weekStart: Date; occurrences: TaskOccurrence[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const eventStyle = useEventStyle();
  const eventTitle = useEventTitle();
  const nowMin = useNowMinutes();
  const isDayOff = useIsDayOff();
  const offHours = useOffHours();
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const byDay = new Map<string, TaskOccurrence[]>();
  for (const o of occurrences) byDay.set(o.date, [...(byDay.get(o.date) ?? []), o]);
  const allDayOf = (key: string) => (byDay.get(key) ?? []).filter((o) => o.task.all_day || !o.start);
  const hasAllDay = days.some((d) => isDayOff(d) || allDayOf(toDateKey(d)).length > 0);
  const { setSelectedDate, setCalendarView, openEditTask, openNewTask } = useUIStore.getState();

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 7 * HOUR_H - 10 });
  }, []);

  const openDay = (d: Date) => {
    setSelectedDate(toDateKey(d));
    setCalendarView('day');
  };
  const createAt = (d: Date, hour: number) => {
    const s = new Date(d);
    s.setHours(hour, 0, 0, 0);
    openNewTask({ start_time: s.toISOString(), end_time: new Date(s.getTime() + 3600_000).toISOString() });
  };

  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
      <div className="border-b">
        <div className={cn(COLS, 'py-1.5')}>
          <div />
          {days.map((d) => (
            <button key={toDateKey(d)} type="button" onClick={() => openDay(d)} className="group flex flex-col items-center gap-0.5" aria-label={`Xem ngày ${format(d, 'dd/MM')}`}>
              <span className={cn('text-[11px] font-semibold', isToday(d) ? 'text-primary' : isDayOff(d) ? 'text-rose-500' : 'text-muted-foreground')}>
                {WEEKDAY_SHORT[d.getDay()]}
              </span>
              <span className={cn('flex size-8 items-center justify-center rounded-full text-[15px] font-semibold tabular-nums', isToday(d) ? 'bg-primary text-primary-foreground' : 'group-hover:bg-muted')}>
                {format(d, 'd')}
              </span>
            </button>
          ))}
        </div>
        {hasAllDay && (
          <div className={cn(COLS, 'border-t border-border/60 py-1')}>
            <span className="self-center pr-1 text-right text-[9px] leading-tight text-muted-foreground lg:text-[11px]">Cả ngày</span>
            {days.map((d) => {
              const list = allDayOf(toDateKey(d));
              return (
                <div key={toDateKey(d)} className="min-w-0 space-y-0.5 px-px">
                  {isDayOff(d) && <span className="block text-center text-[10px] font-semibold leading-[1.125rem] text-rose-500 lg:text-xs lg:leading-5">Nghỉ</span>}
                  {list.slice(0, 2).map((o) => (
                    <button
                      key={o.key}
                      type="button"
                      style={eventStyle(o.task)}
                      onClick={() => openEditTask(o.task.id, o.date)}
                      title={eventTitle(o.task)}
                      className={cn('ev-soft block w-full overflow-hidden whitespace-nowrap rounded px-1 text-left text-[10px] font-medium leading-[1.125rem] lg:text-xs lg:leading-5', o.done && 'line-through opacity-50')}
                    >
                      {eventTitle(o.task)}
                    </button>
                  ))}
                  {list.length > 2 && (
                    <button type="button" onClick={() => openDay(d)} className="block w-full px-1 text-left text-[10px] font-medium text-muted-foreground">
                      +{list.length - 2}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div ref={scrollRef} className="relative h-[calc(100dvh-19.5rem)] min-h-80 overflow-y-auto">
        <div className={cn(COLS, 'relative')} style={{ height: 24 * HOUR_H }}>
          <div className="relative">
            {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
              <span key={h} className="absolute right-1.5 -translate-y-1/2 text-[10px] tabular-nums text-muted-foreground lg:text-xs" style={{ top: h * HOUR_H }}>
                {h}h
              </span>
            ))}
          </div>
          {days.map((d) => {
            const key = toDateKey(d);
            return (
              <div key={key} className={cn('relative border-l border-border/60', isDayOff(d) ? 'day-off' : isToday(d) && 'bg-primary/[0.04]')}>
                {!isDayOff(d) &&
                  offHours.map(([from, to]) => <div key={from} className="absolute inset-x-0 bg-muted/60" style={{ top: (from / 60) * HOUR_H, height: ((to - from) / 60) * HOUR_H }} />)}
                {Array.from({ length: 24 }, (_, h) => (
                  <button
                    key={h}
                    type="button"
                    tabIndex={-1}
                    aria-label={`Tạo việc ${format(d, 'dd/MM')} lúc ${h} giờ`}
                    onClick={() => createAt(d, h)}
                    className={cn('absolute inset-x-0 hover:bg-accent/50', h > 0 && 'border-t border-border/50')}
                    style={{ top: h * HOUR_H, height: HOUR_H }}
                  />
                ))}
                {layoutDay(byDay.get(key) ?? [], key).map(({ occ, startMin, endMin, col, cols }) => (
                  <button
                    key={occ.key}
                    type="button"
                    onClick={() => openEditTask(occ.task.id, occ.date)}
                    className={cn(
                      'ev-soft absolute flex flex-col items-start overflow-hidden rounded-md px-0.5 py-1 text-left text-[10px] font-semibold leading-[1.2] ring-1 ring-card lg:rounded-lg lg:px-2 lg:text-xs',
                      occ.done && 'line-through opacity-50',
                    )}
                    style={{
                      ...eventStyle(occ.task),
                      top: (startMin / 60) * HOUR_H + 1,
                      height: Math.max(20, ((endMin - startMin) / 60) * HOUR_H - 2),
                      left: `calc(${(col / cols) * 100}% + 1px)`,
                      width: `calc(${100 / cols}% - 2px)`,
                    }}
                    title={eventTitle(occ.task)}
                  >
                    <span className="w-full lg:break-words">{eventTitle(occ.task)}</span>
                    {occ.start && endMin - startMin >= 60 && <span className="hidden font-normal opacity-80 lg:block">{format(occ.start, 'HH:mm')}</span>}
                  </button>
                ))}
                {isToday(d) && (
                  <div className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-destructive" style={{ top: (nowMin / 60) * HOUR_H }}>
                    <span className="absolute -left-1 -top-[3px] size-2 rounded-full bg-destructive" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
