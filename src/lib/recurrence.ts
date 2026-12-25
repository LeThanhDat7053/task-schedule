// =============================================================================
// Recurrence engine — tính các lần xảy ra (occurrence) của task trên lịch.
// Logic PHẢI khớp với supabase/functions/send-due-notifications/index.ts.
// =============================================================================
import {
  addDays,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  differenceInCalendarWeeks,
  format,
  parseISO,
  startOfDay,
} from 'date-fns';
import type { RecurrenceRule, Task, TaskFilters, TaskOccurrence } from '@/types';
import { WEEKDAY_SHORT } from './utils';

export const toDateKey = (d: Date) => format(d, 'yyyy-MM-dd');
export const fromDateKey = (key: string) => parseISO(key); // 00:00 giờ địa phương

/** Task có xảy ra vào ngày `day` không? */
export function occursOn(task: Task, day: Date): boolean {
  if (!task.start_time || task.deleted_at) return false;
  const start = startOfDay(parseISO(task.start_time));
  const d = startOfDay(day);
  if (d < start) return false;

  const rule = task.is_recurring ? task.recurrence_rule : null;
  if (!rule) {
    // task nhiều ngày: hiển thị trên mọi ngày từ start → end
    if (task.end_time) {
      const end = startOfDay(parseISO(task.end_time));
      return d <= end;
    }
    return differenceInCalendarDays(d, start) === 0;
  }

  if (rule.until && toDateKey(d) > rule.until) return false;
  const interval = Math.max(1, rule.interval || 1);

  switch (rule.freq) {
    case 'daily':
      return differenceInCalendarDays(d, start) % interval === 0;
    case 'weekly': {
      const days = rule.byWeekday?.length ? rule.byWeekday : [start.getDay()];
      if (!days.includes(d.getDay())) return false;
      return differenceInCalendarWeeks(d, start, { weekStartsOn: 1 }) % interval === 0;
    }
    case 'monthly':
      return d.getDate() === start.getDate() && differenceInCalendarMonths(d, start) % interval === 0;
    default:
      return false;
  }
}

/** Tạo occurrence của task cho ngày `day` (giữ nguyên giờ:phút & thời lượng). */
export function buildOccurrence(task: Task, day: Date): TaskOccurrence {
  const date = toDateKey(day);
  let start: Date | null = null;
  let end: Date | null = null;

  if (task.start_time) {
    const origStart = parseISO(task.start_time);
    if (task.is_recurring) {
      start = new Date(day);
      start.setHours(origStart.getHours(), origStart.getMinutes(), 0, 0);
      if (task.end_time) {
        const duration = parseISO(task.end_time).getTime() - origStart.getTime();
        end = new Date(start.getTime() + duration);
      }
    } else {
      start = origStart;
      end = task.end_time ? parseISO(task.end_time) : null;
    }
  }

  const done = task.is_recurring ? task.completed_dates.includes(date) : task.status === 'done';
  return { key: `${task.id}:${date}`, task, date, start, end, done };
}

/** Mở rộng danh sách task thành occurrences trong khoảng [from, to] (theo ngày). */
export function expandOccurrences(tasks: Task[], from: Date, to: Date): TaskOccurrence[] {
  const out: TaskOccurrence[] = [];
  const days = differenceInCalendarDays(to, from);
  for (let i = 0; i <= days; i++) {
    const day = addDays(startOfDay(from), i);
    for (const t of tasks) {
      if (occursOn(t, day)) out.push(buildOccurrence(t, day));
    }
  }
  return sortOccurrences(out);
}

/** Thứ tự hiển thị: sort_order (kéo-thả) → giờ bắt đầu → ưu tiên. */
export function sortOccurrences(list: TaskOccurrence[]): TaskOccurrence[] {
  const prio = { high: 0, medium: 1, low: 2 } as const;
  return [...list].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.task.sort_order !== b.task.sort_order) return a.task.sort_order - b.task.sort_order;
    const as = a.task.all_day ? -1 : (a.start?.getTime() ?? Infinity);
    const bs = b.task.all_day ? -1 : (b.start?.getTime() ?? Infinity);
    if (as !== bs) return as - bs;
    return prio[a.task.priority] - prio[b.task.priority];
  });
}

export function applyFilters(list: TaskOccurrence[], f: TaskFilters): TaskOccurrence[] {
  return list.filter(({ task, done }) => {
    if (f.statuses.length) {
      const status = done ? 'done' : task.status === 'done' ? 'todo' : task.status;
      if (!f.statuses.includes(status)) return false;
    }
    if (f.priorities.length && !f.priorities.includes(task.priority)) return false;
    if (f.tags.length && !f.tags.some((t) => task.tags.some((x) => x.toLowerCase() === t.toLowerCase()))) return false;
    if (f.categoryId && task.category_id !== f.categoryId) return false;
    return true;
  });
}

export function hasActiveFilters(f: TaskFilters) {
  return f.statuses.length > 0 || f.priorities.length > 0 || f.tags.length > 0 || !!f.categoryId;
}

/** Mô tả quy tắc lặp bằng tiếng Việt, vd: "Mỗi tuần: T2, T4, T6". */
export function describeRecurrence(rule: RecurrenceRule | null | undefined): string {
  if (!rule) return 'Không lặp';
  const n = Math.max(1, rule.interval || 1);
  let s = '';
  switch (rule.freq) {
    case 'daily':
      s = n === 1 ? 'Hàng ngày' : `Mỗi ${n} ngày`;
      break;
    case 'weekly': {
      const days = rule.byWeekday?.length
        ? ': ' + [...rule.byWeekday].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WEEKDAY_SHORT[d]).join(', ')
        : '';
      s = (n === 1 ? 'Hàng tuần' : `Mỗi ${n} tuần`) + days;
      break;
    }
    case 'monthly':
      s = n === 1 ? 'Hàng tháng' : `Mỗi ${n} tháng`;
      break;
  }
  if (rule.until) s += ` (đến ${format(parseISO(rule.until), 'dd/MM/yyyy')})`;
  return s;
}
