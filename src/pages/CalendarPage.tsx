// Lịch: View Ngày / Tuần / Tháng
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { addDays, addMonths, endOfWeek, format, parseISO, startOfWeek } from 'date-fns';
import { vi } from 'date-fns/locale';
import { CalendarCheck, ChevronLeft, ChevronRight } from 'lucide-react';
import { toDateKey } from '@/lib/recurrence';
import { useOccurrences } from '@/hooks/useTasks';
import { useSettings } from '@/stores/settingsStore';
import { useUIStore, type CalendarView } from '@/stores/uiStore';
import { WeekStrip } from '@/components/calendar/DateStrip';
import { useIsDayOff } from '@/components/calendar/shared';
import { DayTimeline } from '@/components/calendar/DayTimeline';
import { monthGridRange, MonthGrid } from '@/components/calendar/MonthGrid';
import { WeekGrid } from '@/components/calendar/WeekGrid';
import { PageHeader } from '@/components/layout/PageHeader';
import { FilterBar, FilterButton } from '@/components/tasks/FilterBar';
import { SortableTaskList } from '@/components/tasks/SortableTaskList';
import { Segmented } from '@/components/ui/form';
import { EmptyState, Skeleton } from '@/components/ui/misc';

export default function CalendarPage() {
  const [params, setParams] = useSearchParams();
  const view = useUIStore((s) => s.calendarView);
  const setView = useUIStore((s) => s.setCalendarView);
  const selected = useUIStore((s) => s.selectedDate);
  const setSelectedDate = useUIStore((s) => s.setSelectedDate);
  const goToday = useUIStore((s) => s.goToday);
  const filters = useUIStore((s) => s.filters);
  const [showFilters, setShowFilters] = useState(false);
  const weekStartsOn = useSettings((s) => s.weekStartsOn);

  // Hỗ trợ deep link /calendar?view=month (shortcut trên màn hình chính)
  useEffect(() => {
    const v = params.get('view') as CalendarView | null;
    if (v && ['day', 'week', 'month'].includes(v)) {
      setView(v);
      params.delete('view');
      setParams(params, { replace: true });
    }
  }, [params, setParams, setView]);

  const sel = parseISO(selected);
  const selOff = useIsDayOff()(sel);
  const weekStart = startOfWeek(sel, { weekStartsOn });
  const range =
    view === 'day'
      ? { start: sel, end: sel }
      : view === 'week'
        ? { start: weekStart, end: endOfWeek(sel, { weekStartsOn }) }
        : monthGridRange(sel, weekStartsOn);

  const { occurrences, loading } = useOccurrences(range.start, range.end, filters);

  const step = (dir: 1 | -1) => {
    const next = view === 'day' ? addDays(sel, dir) : view === 'week' ? addDays(sel, 7 * dir) : addMonths(sel, dir);
    setSelectedDate(toDateKey(next));
  };

  const title =
    view === 'day'
      ? format(sel, "EEEE, d 'tháng' M", { locale: vi })
      : view === 'week'
        ? `${format(weekStart, 'd/M')} – ${format(addDays(weekStart, 6), 'd/M')}`
        : format(sel, "'Tháng' M, yyyy", { locale: vi });

  const dayList = occurrences.filter((o) => o.date === selected);

  return (
    <>
      <PageHeader
        subtitle="Lịch"
        title={<span className="inline-block first-letter:uppercase">{title}</span>}
        actions={<FilterButton open={showFilters} onToggle={() => setShowFilters((v) => !v)} />}
      />

      <div className="mb-3 flex items-center gap-2">
        <Segmented<CalendarView>
          className="flex-1 lg:max-w-sm"
          value={view}
          onChange={setView}
          options={[
            { value: 'day', label: 'Ngày' },
            { value: 'week', label: 'Tuần' },
            { value: 'month', label: 'Tháng' },
          ]}
        />
        <div className="flex h-11 shrink-0 items-center rounded-xl border bg-card shadow-xs lg:ml-auto">
          <button type="button" onClick={() => step(-1)} className="flex h-full w-9 items-center justify-center rounded-l-xl hover:bg-muted" aria-label="Trước">
            <ChevronLeft className="size-5" />
          </button>
          <button type="button" onClick={goToday} className="h-full px-1 text-[13px] font-semibold text-primary">
            Hôm nay
          </button>
          <button type="button" onClick={() => step(1)} className="flex h-full w-9 items-center justify-center rounded-r-xl hover:bg-muted" aria-label="Sau">
            <ChevronRight className="size-5" />
          </button>
        </div>
      </div>

      {showFilters && <FilterBar className="mb-3" />}

      {loading ? (
        <Skeleton className="h-96 w-full rounded-2xl" />
      ) : view === 'day' ? (
        <>
          <WeekStrip arrows={false} className="mb-3" />
          <DayTimeline date={selected} occurrences={dayList} />
        </>
      ) : view === 'week' ? (
        <WeekGrid weekStart={weekStart} occurrences={occurrences} />
      ) : (
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5">
          <MonthGrid month={sel} occurrences={occurrences} selected={selected} onSelect={setSelectedDate} weekStartsOn={weekStartsOn} />
          <section>
            <div className="mb-2.5 mt-5 flex items-baseline justify-between lg:mt-1">
              <h2 className="font-semibold first-letter:uppercase">{format(sel, "EEEE, d 'tháng' M", { locale: vi })}</h2>
              <span className="text-[13px] text-muted-foreground">
                {selOff && <span className="font-semibold text-rose-500">Ngày nghỉ · </span>}
                {dayList.length} việc
              </span>
            </div>
            {dayList.length ? (
              <SortableTaskList items={dayList} sortable={false} />
            ) : (
              <EmptyState className="py-6" icon={<CalendarCheck />} title="Ngày này còn trống" description="Bấm nút + để thêm việc." />
            )}
          </section>
        </div>
      )}
    </>
  );
}
