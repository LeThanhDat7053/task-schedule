// Trang chính: kế hoạch của ngày đang chọn (mặc định hôm nay) + Focus mode
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays, format, isToday, isTomorrow, isYesterday, parseISO, startOfDay } from 'date-fns';
import { vi } from 'date-fns/locale';
import { ArrowDownUp, ChevronDown, ChevronRight, Coffee, Inbox, PartyPopper, Search, Sunrise, Target } from 'lucide-react';
import { buildOccurrence, sortOccurrences, toDateKey } from '@/lib/recurrence';
import { cn } from '@/lib/utils';
import { useAllTasks, useOccurrences, useUndatedTasks } from '@/hooks/useTasks';
import { resetOrder } from '@/services/taskRepo';
import { useUIStore } from '@/stores/uiStore';
import type { TaskOccurrence } from '@/types';
import { useIsDayOff } from '@/components/calendar/shared';
import { DateStrip } from '@/components/calendar/DateStrip';
import { PageHeader } from '@/components/layout/PageHeader';
import { FilterBar, FilterButton } from '@/components/tasks/FilterBar';
import { QuickAddBar } from '@/components/tasks/QuickAddBar';
import { SortableTaskList } from '@/components/tasks/SortableTaskList';
import { timeLabel } from '@/components/tasks/TaskItem';
import { Button } from '@/components/ui/button';
import { Card, EmptyState, ProgressRing, TaskListSkeleton } from '@/components/ui/misc';

function dayTitle(d: Date) {
  if (isToday(d)) return 'Hôm nay';
  if (isTomorrow(d)) return 'Ngày mai';
  if (isYesterday(d)) return 'Hôm qua';
  return format(d, 'EEEE', { locale: vi }).replace(/^\w/, (c) => c.toUpperCase());
}

export default function TodayPage() {
  const selected = useUIStore((s) => s.selectedDate);
  const focusMode = useUIStore((s) => s.focusMode);
  const setFocusMode = useUIStore((s) => s.setFocusMode);
  const filters = useUIStore((s) => s.filters);
  const goToday = useUIStore((s) => s.goToday);
  const [showDone, setShowDone] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const day = parseISO(selected);
  const { occurrences, loading } = useOccurrences(day, day, focusMode ? undefined : filters);
  const allTasks = useAllTasks();
  const undated = useUndatedTasks();
  const viewingToday = isToday(day);
  const dayOff = useIsDayOff()(day);

  // Focus mode: chỉ việc hôm nay chưa xong + mọi việc "đang làm"
  const focusList = useMemo(() => {
    if (!focusMode) return [];
    const today = startOfDay(new Date());
    const todays = occurrences.filter((o) => !o.done);
    const keys = new Set(todays.map((o) => o.task.id));
    const inProgress = (allTasks ?? [])
      .filter((t) => t.status === 'in_progress' && !keys.has(t.id))
      .map((t) => buildOccurrence(t, t.start_time && !t.is_recurring ? parseISO(t.start_time) : today));
    return sortOccurrences([...inProgress, ...todays]).sort(
      (a, b) => Number(b.task.status === 'in_progress') - Number(a.task.status === 'in_progress'),
    );
  }, [focusMode, occurrences, allTasks]);

  const pending = occurrences.filter((o) => !o.done);
  const done = occurrences.filter((o) => o.done);
  const next = viewingToday ? pending.find((o) => o.start && !o.task.all_day && o.start > new Date()) : undefined;
  const progress = occurrences.length ? Math.round((done.length / occurrences.length) * 100) : 0;

  if (focusMode) {
    return (
      <>
        <PageHeader
          subtitle={format(new Date(), 'EEEE, dd/MM', { locale: vi })}
          title="Tập trung"
          actions={
            <Button variant="secondary" size="sm" onClick={() => setFocusMode(false)}>
              Thoát
            </Button>
          }
        />
        {!viewingToday && (
          <button type="button" onClick={goToday} className="mb-3 text-xs text-primary">
            Đang xem {format(day, 'dd/MM')} — về hôm nay
          </button>
        )}
        <Card className="mb-4 flex items-center gap-3 border-transparent bg-primary p-4 text-primary-foreground dark:bg-accent dark:text-accent-foreground">
          <Target className="size-8 shrink-0" />
          <div>
            <p className="text-lg font-semibold">{focusList.length} việc cần tập trung</p>
            <p className="text-xs opacity-85">Chỉ hiện việc hôm nay chưa xong và việc đang làm</p>
          </div>
        </Card>
        {loading ? (
          <TaskListSkeleton />
        ) : focusList.length ? (
          <SortableTaskList items={focusList} sortable={false} />
        ) : (
          <EmptyState icon={<PartyPopper />} title="Xong hết rồi!" description="Không còn việc nào cần tập trung. Nghỉ ngơi chút nhé ☕" />
        )}
      </>
    );
  }

  return (
    <>
      <PageHeader
        subtitle={`${format(day, "EEEE, dd 'tháng' MM", { locale: vi })}${dayOff ? ' · Ngày nghỉ' : ''}`}
        title={dayTitle(day)}
        actions={
          <>
            <FilterButton open={showFilters} onToggle={() => setShowFilters((v) => !v)} />
            <Link to="/search" className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted" aria-label="Tìm kiếm">
              <Search className="size-5" />
            </Link>
            <button
              type="button"
              onClick={() => setFocusMode(true)}
              className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
              aria-label="Chế độ tập trung"
              title="Chế độ tập trung"
            >
              <Target className="size-5" />
            </button>
          </>
        }
      />

      <DateStrip />
      <QuickAddBar defaultDate={selected} />

      {occurrences.length > 0 && (
        <div className="mb-4 flex items-center gap-4 rounded-2xl bg-primary p-4 text-primary-foreground dark:bg-accent dark:text-accent-foreground">
          <ProgressRing value={progress}>
            <span className="text-sm font-bold tabular-nums">{progress}%</span>
          </ProgressRing>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold leading-tight">{pending.length ? `Còn ${pending.length} việc` : 'Đã xong tất cả'}</p>
            <p className="mt-1 truncate text-[13px] opacity-85">
              {next ? `Tiếp theo ${format(next.start!, 'HH:mm')}: ${next.task.title}` : `Đã xong ${done.length}/${occurrences.length} việc trong ngày`}
            </p>
          </div>
        </div>
      )}

      {showFilters && <FilterBar className="mb-3" />}

      {loading ? (
        <TaskListSkeleton />
      ) : occurrences.length === 0 ? (
        <EmptyState
          icon={<Coffee />}
          title={viewingToday ? 'Hôm nay rảnh rỗi!' : 'Chưa có kế hoạch'}
          description='Gõ vào ô "Thêm nhanh" ở trên hoặc bấm nút + để tạo công việc.'
        />
      ) : (
        <>
          {pending.length > 0 ? (
            <section className="mb-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-muted-foreground">Cần làm · {pending.length}</h2>
                {pending.some((o) => o.task.sort_order !== 0) && (
                  <button type="button" onClick={() => void resetOrder(pending.map((o) => o.task.id))} className="flex items-center gap-1 text-xs text-primary">
                    <ArrowDownUp className="size-3.5" /> Sắp theo giờ
                  </button>
                )}
              </div>
              <SortableTaskList items={pending} />
            </section>
          ) : (
            <EmptyState className="py-6" icon={<PartyPopper />} title="Hoàn thành tất cả!" description="Tuyệt vời, bạn đã xong mọi việc trong ngày." />
          )}

          {done.length > 0 && (
            <section className="mb-4">
              <button type="button" onClick={() => setShowDone((v) => !v)} className="mb-2 flex items-center gap-1 text-sm font-semibold text-muted-foreground">
                {showDone ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                Đã xong · {done.length}
              </button>
              {showDone && <SortableTaskList items={done} sortable={false} />}
            </section>
          )}
        </>
      )}

      {viewingToday && <TomorrowPreview />}

      {viewingToday && undated.length > 0 && (
        <section className="mt-4">
          <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
            <Inbox className="size-4" /> Chưa lên lịch · {undated.length}
          </h2>
          <SortableTaskList items={undated.map((t) => ({ key: `${t.id}:none`, task: t, date: selected, start: null, end: null, done: t.status === 'done' }))} sortable={false} />
        </section>
      )}
    </>
  );
}

/** "Sáng mai có gì?" — xem trước kế hoạch ngày mai ngay trên trang hôm nay */
function TomorrowPreview() {
  const tomorrow = addDays(startOfDay(new Date()), 1);
  const { occurrences } = useOccurrences(tomorrow, tomorrow);
  const setSelectedDate = useUIStore((s) => s.setSelectedDate);
  if (!occurrences.length) return null;
  const morning = occurrences.filter((o) => o.start && o.start.getHours() < 12 && !o.task.all_day);
  const list: TaskOccurrence[] = (morning.length ? morning : occurrences).slice(0, 3);

  return (
    <Card className="mt-2 overflow-hidden">
      <button type="button" onClick={() => setSelectedDate(toDateKey(tomorrow))} className="w-full p-4 text-left">
        <div className="mb-2 flex items-center gap-2">
          <Sunrise className="size-5 text-amber-500" />
          <span className="font-semibold">{morning.length ? `Sáng mai có ${morning.length} việc` : `Ngày mai có ${occurrences.length} việc`}</span>
          <ChevronRight className="ml-auto size-4 text-muted-foreground" />
        </div>
        <ul className="space-y-1">
          {list.map((o) => (
            <li key={o.key} className="flex items-center gap-2 text-sm">
              <span className={cn('w-12 shrink-0 text-xs tabular-nums text-muted-foreground')}>{timeLabel(o).split(' ')[0] || '—'}</span>
              <span className="truncate">{o.task.title}</span>
            </li>
          ))}
        </ul>
      </button>
    </Card>
  );
}
