// Thống kê: hoàn thành tuần này, streak, biểu đồ 7 ngày, xuất báo cáo
import { useMemo } from 'react';
import { addDays, endOfWeek, parseISO, startOfDay, startOfWeek, subDays } from 'date-fns';
import { TriangleAlert, CircleCheck, FileDown, FileSpreadsheet, Flame, ListTodo, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { exportCSV, exportPDF } from '@/lib/export';
import { expandOccurrences, toDateKey } from '@/lib/recurrence';
import { cn, PRIORITY_META, WEEKDAY_SHORT } from '@/lib/utils';
import { useAllTasks, useCategories } from '@/hooks/useTasks';
import { useSettings } from '@/stores/settingsStore';
import type { Priority, Task } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, Skeleton } from '@/components/ui/misc';

/** Map ngày (YYYY-MM-DD) → số việc hoàn thành trong ngày đó */
function completionsByDay(tasks: Task[]) {
  const m = new Map<string, number>();
  const inc = (k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const t of tasks) {
    if (t.is_recurring) t.completed_dates.forEach(inc);
    else if (t.status === 'done') inc(toDateKey(parseISO(t.completed_at ?? t.updated_at)));
  }
  return m;
}

export default function StatsPage() {
  const tasks = useAllTasks();
  const categories = useCategories();
  const weekStartsOn = useSettings((s) => s.weekStartsOn);

  const stats = useMemo(() => {
    if (!tasks) return null;
    const today = startOfDay(new Date());
    const ws = startOfWeek(today, { weekStartsOn });
    const we = endOfWeek(today, { weekStartsOn });
    const byDay = completionsByDay(tasks);

    let weekDone = 0;
    for (let i = 0; i < 7; i++) weekDone += byDay.get(toDateKey(addDays(ws, i))) ?? 0;
    const weekOccs = expandOccurrences(tasks, ws, we);
    const weekTotal = weekOccs.length;
    const weekOccDone = weekOccs.filter((o) => o.done).length;

    // Streak: số ngày liên tiếp (tính đến hôm nay, hoặc hôm qua nếu hôm nay chưa xong việc nào)
    let streak = 0;
    let cursor = byDay.get(toDateKey(today)) ? today : subDays(today, 1);
    while (byDay.get(toDateKey(cursor))) {
      streak++;
      cursor = subDays(cursor, 1);
    }
    let best = 0;
    let run = 0;
    for (let i = 365; i >= 0; i--) {
      if (byDay.get(toDateKey(subDays(today, i)))) best = Math.max(best, ++run);
      else run = 0;
    }

    const last7 = Array.from({ length: 7 }, (_, i) => {
      const d = subDays(today, 6 - i);
      return { d, count: byDay.get(toDateKey(d)) ?? 0 };
    });

    const now = new Date();
    const overdue = expandOccurrences(tasks, subDays(today, 30), today).filter((o) => !o.done && o.start && (o.end ?? o.start) < now && !o.task.all_day).length;

    const pendingByPriority: Record<Priority, number> = { low: 0, medium: 0, high: 0 };
    for (const t of tasks) if (t.status !== 'done' && !t.is_recurring) pendingByPriority[t.priority]++;

    return { weekDone, weekTotal, weekOccDone, streak, best, last7, overdue, pendingByPriority, total: tasks.length };
  }, [tasks, weekStartsOn]);

  const doExport = (kind: 'csv' | 'pdf') => {
    try {
      if (kind === 'csv') exportCSV(tasks ?? [], categories);
      else exportPDF(tasks ?? [], categories);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  if (!stats) {
    return (
      <>
        <PageHeader title="Thống kê" />
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
        </div>
      </>
    );
  }

  const max = Math.max(1, ...stats.last7.map((x) => x.count));
  const rate = stats.weekTotal ? Math.round((stats.weekOccDone / stats.weekTotal) * 100) : 0;

  return (
    <>
      <PageHeader subtitle="Tổng quan" title="Thống kê" />

      <div className="grid grid-cols-2 gap-3">
        <StatCard tone="bg-success/15 text-success" icon={<CircleCheck />} label="Hoàn thành tuần này" value={stats.weekDone} />
        <StatCard tone="bg-orange-500/15 text-orange-500" icon={<Flame />} label="Chuỗi ngày liên tiếp" value={`${stats.streak} ngày`} hint={`Kỷ lục: ${stats.best} ngày`} />
        <StatCard tone="bg-accent text-accent-foreground" icon={<TrendingUp />} label="Tỉ lệ xong tuần này" value={`${rate}%`} hint={`${stats.weekOccDone}/${stats.weekTotal} lịch trong tuần`} />
        <StatCard tone="bg-destructive/12 text-destructive" icon={<TriangleAlert />} label="Quá hạn (30 ngày)" value={stats.overdue} />
      </div>

      <Card className="mt-4 p-4">
        <h2 className="mb-4 text-sm font-semibold">Hoàn thành 7 ngày qua</h2>
        <div className="flex h-44 gap-2.5" role="img" aria-label="Biểu đồ số việc hoàn thành 7 ngày qua">
          {stats.last7.map(({ d, count }) => (
            <div key={toDateKey(d)} className="flex flex-1 flex-col items-center gap-1">
              <span className="h-4 text-xs font-semibold tabular-nums">{count || ''}</span>
              <div className="flex w-full flex-1 items-end overflow-hidden rounded-lg bg-muted">
                <div
                  className={cn('w-full rounded-lg transition-all duration-500', toDateKey(d) === toDateKey(new Date()) ? 'bg-primary' : 'bg-primary/45')}
                  style={{ height: `${(count / max) * 100}%` }}
                />
              </div>
              <span className="text-xs text-muted-foreground">{WEEKDAY_SHORT[d.getDay()]}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card className="mt-4 p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <ListTodo className="size-4" /> Việc chưa xong theo ưu tiên
        </h2>
        <div className="space-y-2">
          {(['high', 'medium', 'low'] as Priority[]).map((p) => {
            const n = stats.pendingByPriority[p];
            const total = Math.max(1, Object.values(stats.pendingByPriority).reduce((a, b) => a + b, 0));
            return (
              <div key={p} className="flex items-center gap-3 text-sm">
                <span className="w-20 shrink-0 text-muted-foreground">{PRIORITY_META[p].label}</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <div className={cn('h-full rounded-full', PRIORITY_META[p].dot)} style={{ width: `${(n / total) * 100}%` }} />
                </div>
                <span className="w-6 text-right tabular-nums">{n}</span>
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="mt-4 p-4">
        <h2 className="mb-1 text-sm font-semibold">Báo cáo & xuất dữ liệu</h2>
        <p className="mb-3 text-xs text-muted-foreground">{stats.total} công việc. PDF mở hộp thoại in → chọn “Lưu dưới dạng PDF”.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => doExport('csv')}>
            <FileSpreadsheet /> CSV / Excel
          </Button>
          <Button variant="outline" onClick={() => doExport('pdf')}>
            <FileDown /> PDF
          </Button>
        </div>
      </Card>
    </>
  );
}

function StatCard({ icon, tone, label, value, hint }: { tone: string; icon: React.ReactNode; label: string; value: React.ReactNode; hint?: string }) {
  return (
    <Card className="p-4">
      <div className={cn('mb-3 flex size-9 items-center justify-center rounded-xl [&_svg]:size-5', tone)}>{icon}</div>
      <p className="text-2xl font-bold tabular-nums">{value}</p>
      <p className="text-[13px] text-muted-foreground">{label}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}
