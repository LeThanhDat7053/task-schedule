// =============================================================================
// IndexedDB (Dexie) — nguồn dữ liệu chính của UI (offline-first)
// UI luôn đọc/ghi vào đây; sync engine (services/sync.ts) đồng bộ với Supabase.
// =============================================================================
import Dexie, { type Table } from 'dexie';
import type { Category, OutboxItem, SubTask, Task } from '@/types';

export interface MetaRow {
  key: string;
  value: unknown;
}

class AppDB extends Dexie {
  tasks!: Table<Task, string>;
  subTasks!: Table<SubTask, string>;
  categories!: Table<Category, string>;
  outbox!: Table<OutboxItem, string>;
  meta!: Table<MetaRow, string>;

  constructor() {
    super('task-schedule-pwa');
    this.version(1).stores({
      tasks: 'id, user_id, start_time, updated_at, status, is_recurring',
      subTasks: 'id, task_id, updated_at',
      categories: 'id, user_id, updated_at',
      outbox: 'key, table, createdAt',
      meta: 'key',
    });
  }
}

export const db = new AppDB();

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown) {
  await db.meta.put({ key, value });
}

/** Xoá toàn bộ dữ liệu local (khi đăng xuất / đổi tài khoản). */
export async function clearLocalData() {
  await db.transaction('rw', [db.tasks, db.subTasks, db.categories, db.outbox, db.meta], async () => {
    await Promise.all([db.tasks.clear(), db.subTasks.clear(), db.categories.clear(), db.outbox.clear(), db.meta.clear()]);
  });
}
