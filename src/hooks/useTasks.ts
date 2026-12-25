// Hooks đọc dữ liệu từ IndexedDB với useLiveQuery: UI tự cập nhật khi DB đổi
// (do người dùng thao tác hoặc do sync kéo dữ liệu mới về).
import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { applyFilters, expandOccurrences } from '@/lib/recurrence';
import type { Category, SubTask, Task, TaskFilters, TaskOccurrence } from '@/types';

/** Tất cả task chưa xoá. undefined = đang tải. */
export function useAllTasks(): Task[] | undefined {
  return useLiveQuery(() => db.tasks.filter((t) => !t.deleted_at).toArray(), []);
}

export function useTask(id: string | null | undefined): Task | undefined | null {
  return useLiveQuery(async () => (id ? ((await db.tasks.get(id)) ?? null) : null), [id]);
}

export function useOccurrences(
  from: Date,
  to: Date,
  filters?: TaskFilters,
): { occurrences: TaskOccurrence[]; loading: boolean; tasks: Task[] } {
  const tasks = useAllTasks();
  const fromMs = from.getTime();
  const toMs = to.getTime();
  const occurrences = useMemo(() => {
    if (!tasks) return [];
    const list = expandOccurrences(tasks, new Date(fromMs), new Date(toMs));
    return filters ? applyFilters(list, filters) : list;
  }, [tasks, fromMs, toMs, filters]);
  return { occurrences, loading: tasks === undefined, tasks: tasks ?? [] };
}

/** Task chưa có ngày (inbox) */
export function useUndatedTasks(): Task[] {
  return useLiveQuery(() => db.tasks.filter((t) => !t.deleted_at && !t.start_time).toArray(), []) ?? [];
}

export function useSubTasks(taskId: string | null | undefined): SubTask[] {
  return (
    useLiveQuery(
      async () =>
        taskId
          ? (await db.subTasks.where('task_id').equals(taskId).toArray())
              .filter((s) => !s.deleted_at)
              .sort((a, b) => a.sort_order - b.sort_order)
          : [],
      [taskId],
    ) ?? []
  );
}

/** Đếm sub-task (đã xong / tổng) theo task — để hiện trên thẻ task */
export function useSubTaskCounts(): Map<string, { done: number; total: number }> {
  const rows = useLiveQuery(() => db.subTasks.filter((s) => !s.deleted_at).toArray(), []);
  return useMemo(() => {
    const m = new Map<string, { done: number; total: number }>();
    for (const s of rows ?? []) {
      const c = m.get(s.task_id) ?? { done: 0, total: 0 };
      c.total++;
      if (s.is_done) c.done++;
      m.set(s.task_id, c);
    }
    return m;
  }, [rows]);
}

export function useCategories(): Category[] {
  return (
    useLiveQuery(
      async () => (await db.categories.toArray()).filter((c) => !c.deleted_at).sort((a, b) => a.name.localeCompare(b.name)),
      [],
    ) ?? []
  );
}

export function useAllTags(): string[] {
  const tasks = useAllTasks();
  return useMemo(() => [...new Set((tasks ?? []).flatMap((t) => t.tags))].sort(), [tasks]);
}

export function usePendingCount(): number {
  return useLiveQuery(() => db.outbox.count(), []) ?? 0;
}
