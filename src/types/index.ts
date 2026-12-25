// =============================================================================
// Domain types — khớp với schema Supabase (supabase/migrations/*.sql)
// =============================================================================

export type Priority = 'low' | 'medium' | 'high';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type Frequency = 'daily' | 'weekly' | 'monthly';
export type SharePermission = 'view' | 'edit';

export interface RecurrenceRule {
  freq: Frequency;
  /** Lặp mỗi N ngày/tuần/tháng */
  interval: number;
  /** 0 = Chủ nhật, 1 = Thứ 2 ... 6 = Thứ 7 (chỉ dùng cho weekly) */
  byWeekday?: number[];
  /** Ngày kết thúc lặp (YYYY-MM-DD), null = mãi mãi */
  until?: string | null;
}

export interface Task {
  id: string;
  user_id: string;
  category_id: string | null;
  title: string;
  description: string | null;
  start_time: string | null; // ISO
  end_time: string | null; // ISO
  all_day: boolean;
  priority: Priority;
  status: TaskStatus;
  completed_at: string | null;
  is_recurring: boolean;
  recurrence_rule: RecurrenceRule | null;
  completed_dates: string[]; // YYYY-MM-DD
  notify_enabled: boolean;
  notify_before: number; // phút
  tags: string[];
  sort_order: number;
  version: number;
  is_synced: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubTask {
  id: string;
  task_id: string;
  user_id: string;
  title: string;
  is_done: boolean;
  sort_order: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  user_id: string;
  name: string;
  color: string;
  icon: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Attachment {
  id: string;
  task_id: string;
  user_id: string;
  file_path: string;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
}

export interface ShareRow {
  id: string;
  permission: SharePermission;
  owner_id: string;
  shared_with: string;
  task_id?: string;
  created_at: string;
  profile?: { email: string | null; display_name: string | null } | null;
}

/** Một lần xảy ra cụ thể của task trên 1 ngày (task lặp lại có nhiều occurrence). */
export interface TaskOccurrence {
  key: string; // `${task.id}:${date}`
  task: Task;
  date: string; // YYYY-MM-DD
  start: Date | null;
  end: Date | null;
  done: boolean;
}

export interface TaskFilters {
  statuses: TaskStatus[];
  priorities: Priority[];
  tags: string[];
  categoryId: string | null;
}

export type SyncTable = 'tasks' | 'sub_tasks' | 'categories';

/** Hàng đợi thay đổi chờ đẩy lên server (offline-first). */
export interface OutboxItem {
  key: string; // `${table}:${rowId}` — gộp nhiều lần sửa của cùng 1 dòng
  table: SyncTable;
  rowId: string;
  /** version của server mà thay đổi local dựa trên (undefined = dòng mới) */
  baseVersion?: number;
  createdAt: number;
  attempts: number;
  lastError?: string;
}
