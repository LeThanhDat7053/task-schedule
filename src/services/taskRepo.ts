// =============================================================================
// Task repository — LOCAL-FIRST
// Mọi thao tác ghi vào IndexedDB ngay lập tức (UI phản hồi tức thì, chạy offline),
// đồng thời đưa vào outbox; sync engine sẽ đẩy lên Supabase khi có mạng.
// =============================================================================
import { db } from '@/lib/db';
import { nowIso, uuid } from '@/lib/utils';
import type { Category, OutboxItem, SubTask, SyncTable, Task, TaskOccurrence } from '@/types';
import { requireUserId } from './session';
import { requestSync } from './sync';

export type TaskInput = Partial<Omit<Task, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'version'>> & {
  title: string;
  id?: string;
};

const TASK_DEFAULTS: Omit<Task, 'id' | 'user_id' | 'title' | 'created_at' | 'updated_at'> = {
  category_id: null,
  description: null,
  start_time: null,
  end_time: null,
  all_day: false,
  priority: 'medium',
  status: 'todo',
  completed_at: null,
  is_recurring: false,
  recurrence_rule: null,
  completed_dates: [],
  notify_enabled: false,
  notify_before: 15,
  tags: [],
  sort_order: 0,
  version: 0,
  is_synced: false,
  deleted_at: null,
};

/** Thêm vào outbox (gộp theo dòng, giữ baseVersion của lần sửa đầu tiên). */
async function enqueue(table: SyncTable, rowId: string, baseVersion?: number) {
  const key = `${table}:${rowId}`;
  const existing = await db.outbox.get(key);
  const item: OutboxItem = existing
    ? { ...existing, attempts: 0, lastError: undefined }
    : { key, table, rowId, baseVersion, createdAt: Date.now(), attempts: 0 };
  await db.outbox.put(item);
}

function validateTask(t: Pick<Task, 'title' | 'start_time' | 'end_time'>) {
  if (!t.title.trim()) throw new Error('Tiêu đề không được để trống');
  if (t.title.length > 300) throw new Error('Tiêu đề tối đa 300 ký tự');
  if (t.start_time && t.end_time && new Date(t.end_time) < new Date(t.start_time)) {
    throw new Error('Giờ kết thúc phải sau giờ bắt đầu');
  }
}

// ----------------------------------------------------------------------------- tasks

export async function createTask(input: TaskInput): Promise<Task> {
  const userId = requireUserId();
  const now = nowIso();
  const task: Task = {
    ...TASK_DEFAULTS,
    ...input,
    title: input.title.trim(),
    id: input.id ?? uuid(),
    user_id: userId,
    version: 0,
    is_synced: false,
    created_at: now,
    updated_at: now,
  };
  validateTask(task);
  await db.transaction('rw', db.tasks, db.outbox, async () => {
    await db.tasks.put(task);
    await enqueue('tasks', task.id, undefined);
  });
  requestSync();
  return task;
}

export async function updateTask(id: string, patch: Partial<Task>): Promise<Task> {
  let next!: Task;
  await db.transaction('rw', db.tasks, db.outbox, async () => {
    const cur = await db.tasks.get(id);
    if (!cur) throw new Error('Không tìm thấy công việc');
    next = { ...cur, ...patch, id, user_id: cur.user_id, updated_at: nowIso(), is_synced: false };
    if (patch.status) next.completed_at = patch.status === 'done' ? (cur.completed_at ?? nowIso()) : null;
    validateTask(next);
    await db.tasks.put(next);
    // version = 0 nghĩa là chưa từng lên server → vẫn là "dòng mới"
    await enqueue('tasks', id, cur.version > 0 ? cur.version : undefined);
  });
  requestSync();
  return next;
}

/** Xoá mềm (deleted_at) để các thiết bị khác cũng nhận được thay đổi. */
export async function deleteTask(id: string) {
  await updateTask(id, { deleted_at: nowIso() });
}

export async function restoreTask(id: string) {
  await updateTask(id, { deleted_at: null });
}

/** Đánh dấu hoàn thành / bỏ hoàn thành 1 lần xảy ra. */
export async function toggleOccurrenceDone(occ: TaskOccurrence): Promise<boolean> {
  const { task, date } = occ;
  if (task.is_recurring) {
    const set = new Set(task.completed_dates);
    const nowDone = !set.has(date);
    if (nowDone) set.add(date);
    else set.delete(date);
    await updateTask(task.id, { completed_dates: [...set].sort() });
    return nowDone;
  }
  const nowDone = task.status !== 'done';
  await updateTask(task.id, { status: nowDone ? 'done' : 'todo' });
  return nowDone;
}

/** Lưu thứ tự kéo-thả trong ngày. */
export async function reorderTasks(orderedIds: string[]) {
  await db.transaction('rw', db.tasks, db.outbox, async () => {
    const now = nowIso();
    for (let i = 0; i < orderedIds.length; i++) {
      const cur = await db.tasks.get(orderedIds[i]);
      if (!cur || cur.sort_order === i + 1) continue;
      await db.tasks.put({ ...cur, sort_order: i + 1, updated_at: now, is_synced: false });
      await enqueue('tasks', cur.id, cur.version > 0 ? cur.version : undefined);
    }
  });
  requestSync();
}

/** Bỏ thứ tự thủ công → sắp theo giờ. */
export async function resetOrder(ids: string[]) {
  await db.transaction('rw', db.tasks, db.outbox, async () => {
    for (const id of ids) {
      const cur = await db.tasks.get(id);
      if (!cur || cur.sort_order === 0) continue;
      await db.tasks.put({ ...cur, sort_order: 0, updated_at: nowIso(), is_synced: false });
      await enqueue('tasks', id, cur.version > 0 ? cur.version : undefined);
    }
  });
  requestSync();
}

// ----------------------------------------------------------------------------- sub-tasks

export async function addSubTask(taskId: string, title: string, sortOrder?: number): Promise<SubTask> {
  const userId = requireUserId();
  const t = title.trim();
  if (!t) throw new Error('Nội dung không được để trống');
  const now = nowIso();
  const count = await db.subTasks.where('task_id').equals(taskId).count();
  const row: SubTask = {
    id: uuid(),
    task_id: taskId,
    user_id: userId,
    title: t,
    is_done: false,
    sort_order: sortOrder ?? count + 1,
    deleted_at: null,
    created_at: now,
    updated_at: now,
  };
  await db.transaction('rw', db.subTasks, db.outbox, async () => {
    await db.subTasks.put(row);
    await enqueue('sub_tasks', row.id);
  });
  requestSync();
  return row;
}

export async function updateSubTask(id: string, patch: Partial<SubTask>) {
  await db.transaction('rw', db.subTasks, db.outbox, async () => {
    const cur = await db.subTasks.get(id);
    if (!cur) return;
    await db.subTasks.put({ ...cur, ...patch, id, updated_at: nowIso() });
    await enqueue('sub_tasks', id);
  });
  requestSync();
}

export async function deleteSubTask(id: string) {
  await updateSubTask(id, { deleted_at: nowIso() });
}

// ----------------------------------------------------------------------------- categories

export async function createCategory(name: string, color: string): Promise<Category> {
  const userId = requireUserId();
  const n = name.trim();
  if (!n) throw new Error('Tên danh mục không được để trống');
  const now = nowIso();
  const row: Category = {
    id: uuid(),
    user_id: userId,
    name: n.slice(0, 50),
    color,
    icon: null,
    deleted_at: null,
    created_at: now,
    updated_at: now,
  };
  await db.transaction('rw', db.categories, db.outbox, async () => {
    await db.categories.put(row);
    await enqueue('categories', row.id);
  });
  requestSync();
  return row;
}

export async function deleteCategory(id: string) {
  await db.transaction('rw', db.categories, db.outbox, async () => {
    const cur = await db.categories.get(id);
    if (!cur) return;
    await db.categories.put({ ...cur, deleted_at: nowIso(), updated_at: nowIso() });
    await enqueue('categories', id);
  });
  requestSync();
}
