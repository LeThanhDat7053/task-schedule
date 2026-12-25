// Lịch: View Ngày / Tuần / Tháng
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { addDays, addMonths, endOfWeek, format, parseISO, startOfWeek } from 'date-fns';
import { vi } from 'date-fns/locale';
import { CalendarCheck, ChevronLeft, ChevronRight } from 'lucide-react';
import { toDateKey } from '@/lib/recurrence';
import { useOccurrences } from '@/hooks/useTasks';
import { useSettings } from '@/stores/settingsStore';
import { useUIStore, type CalendarView } from '@/stores/uiStore';
import { DayTimeline } from '@/components/calendar/DayTimeline';
import { monthGridRange, MonthGrid } from '@/components/calendar/MonthGrid';
import { WeekGrid } from '@/components/calendar/WeekGrid';
import { PageHeader } from '@/components/layout/PageHeader';
import { FilterBar } from '@/components/tasks/FilterBar';
import { SortableTaskList } from '@/components/tasks/SortableTaskList';
import { Button } from '@/components/ui/button';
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
      ? format(sel, 'EEEE, dd/MM', { locale: vi })
      : view === 'week'
        ? `${format(weekStart, 'dd/MM')} – ${format(addDays(weekStart, 6), 'dd/MM')}`
        : format(sel, "'Tháng' M, yyyy", { locale: vi });

  const dayList = occurrences.filter((o) => o.date === selected);

  return (
    <>
      <PageHeader
        subtitle="Lịch"
        title={<span className="capitalize">{title}</span>}
        actions={
          <Button size="sm" variant="secondary" onClick={goToday}>
            <CalendarCheck /> Hôm nay
          </Button>
        }
      />

      <div className="mb-3 flex items-center gap-2">
        <button type="button" onClick={() => step(-1)} className="rounded-full p-2 hover:bg-muted" aria-label="Trước">
          <ChevronLeft className="size-5" />
        </button>
        <Segmented<CalendarView>
          className="flex-1"
          value={view}
          onChange={setView}
          options={[
            { value: 'day', label: 'Ngày' },
            { value: 'week', label: 'Tuần' },
            { value: 'month', label: 'Tháng' },
          ]}
        />
        <button type="button" onClick={() => step(1)} className="rounded-full p-2 hover:bg-muted" aria-label="Sau">
          <ChevronRight className="size-5" />
        </button>
      </div>

      <FilterBar className="mb-3" />

      {loading ? (
        <Skeleton className="h-96 w-full rounded-2xl" />
      ) : view === 'day' ? (
        <DayTimeline date={selected} occurrences={dayList} />
      ) : view === 'week' ? (
        <WeekGrid weekStart={weekStart} occurrences={occurrences} />
      ) : (
        <>
          <MonthGrid month={sel} occurrences={occurrences} selected={selected} onSelect={setSelectedDate} weekStartsOn={weekStartsOn} />
          <h2 className="mb-2 mt-4 text-sm font-semibold capitalize text-muted-foreground">
            {format(sel, 'EEEE, dd/MM', { locale: vi })} · {dayList.length} việc
          </h2>
          {dayList.length ? (
            <SortableTaskList items={dayList} sortable={false} />
          ) : (
            <EmptyState className="py-6" icon={<CalendarCheck />} title="Không có việc nào" />
          )}
        </>
      )}
    </>
  );
}
