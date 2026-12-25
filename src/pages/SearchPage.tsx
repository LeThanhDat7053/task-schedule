// Tìm kiếm toàn cục (không dấu, theo tiêu đề / mô tả / tag / danh mục) + bộ lọc
import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { parseISO, startOfDay } from 'date-fns';
import { ArrowLeft, Search, SearchX, X } from 'lucide-react';
import { applyFilters, buildOccurrence, hasActiveFilters, occursOn } from '@/lib/recurrence';
import { useAllTasks, useCategories } from '@/hooks/useTasks';
import { useUIStore } from '@/stores/uiStore';
import type { Task, TaskOccurrence } from '@/types';
import { FilterBar } from '@/components/tasks/FilterBar';
import { SortableTaskList } from '@/components/tasks/SortableTaskList';
import { EmptyState, TaskListSkeleton } from '@/components/ui/misc';

/** Bỏ dấu tiếng Việt để tìm "hop" ra "Họp" */
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

/** Occurrence đại diện: lặp lại → lần gần nhất từ hôm nay; còn lại → ngày bắt đầu */
function representative(t: Task): TaskOccurrence {
  const today = startOfDay(new Date());
  if (t.is_recurring) {
    for (let i = 0; i < 400; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      if (occursOn(t, d)) return buildOccurrence(t, d);
    }
  }
  return buildOccurrence(t, t.start_time ? parseISO(t.start_time) : today);
}

export default function SearchPage() {
  const navigate = useNavigate();
  const tasks = useAllTasks();
  const categories = useCategories();
  const filters = useUIStore((s) => s.filters);
  const [q, setQ] = useState('');
  const query = useDeferredValue(q);

  const results = useMemo(() => {
    if (!tasks) return null;
    const nq = normalize(query.trim());
    if (!nq && !hasActiveFilters(filters)) return [];
    const catName = new Map(categories.map((c) => [c.id, c.name]));
    const terms = nq.split(/\s+/).filter(Boolean);
    const matched = tasks.filter((t) => {
      const hay = normalize([t.title, t.description ?? '', t.tags.join(' '), t.category_id ? (catName.get(t.category_id) ?? '') : ''].join(' '));
      return terms.every((term) => hay.includes(term));
    });
    const occs = applyFilters(matched.map(representative), filters);
    const now = Date.now();
    // Sắp tới trước (gần nhất), sau đó quá khứ (mới nhất), cuối cùng việc không có ngày
    return occs.sort((a, b) => {
      const as = a.start?.getTime() ?? Infinity;
      const bs = b.start?.getTime() ?? Infinity;
      const af = as >= now - 86400_000;
      const bf = bs >= now - 86400_000;
      if (af !== bf) return af ? -1 : 1;
      return af ? as - bs : bs - as;
    });
  }, [tasks, categories, query, filters]);

  return (
    <>
      <header className="sticky top-0 z-20 -mx-4 mb-3 bg-background/85 px-4 pb-2 pt-3 backdrop-blur-xl">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => navigate(-1)} className="rounded-full p-2 hover:bg-muted" aria-label="Quay lại">
            <ArrowLeft className="size-5" />
          </button>
          <div className="relative flex-1">
            <input
              autoFocus
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Tìm công việc, tag, ghi chú…"
              className="h-11 w-full rounded-xl border bg-card px-4 pr-10 outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
              aria-label="Tìm kiếm"
            />
            {q && (
              <button type="button" onClick={() => setQ('')} className="absolute right-2 top-2.5 p-1 text-muted-foreground" aria-label="Xoá">
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      <FilterBar className="mb-3" />

      {results === null ? (
        <TaskListSkeleton />
      ) : !q.trim() && !hasActiveFilters(filters) ? (
        <EmptyState icon={<Search />} title="Tìm công việc" description="Nhập từ khoá hoặc chọn bộ lọc. Gõ không dấu cũng được." />
      ) : results.length === 0 ? (
        <EmptyState icon={<SearchX />} title="Không tìm thấy" description="Thử từ khoá khác hoặc bỏ bớt bộ lọc." />
      ) : (
        <>
          <p className="mb-2 text-xs text-muted-foreground">{results.length} kết quả</p>
          <SortableTaskList items={results} sortable={false} showDate />
        </>
      )}
    </>
  );
}
