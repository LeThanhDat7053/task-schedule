// =============================================================================
// Sync engine — đồng bộ IndexedDB ⇄ Supabase
//
//  PUSH: đọc outbox → upsert lên server.
//        Task đã có trên server dùng optimistic locking theo cột `version`:
//          UPDATE ... WHERE id = ? AND version = baseVersion
//        Nếu 0 dòng bị ảnh hưởng ⇒ XUNG ĐỘT (thiết bị khác đã sửa trước):
//          so sánh updated_at → bản mới hơn thắng (Last-Write-Wins), báo người dùng.
//  PULL: lấy các dòng có updated_at > mốc lần pull trước (mốc theo giờ server),
//        bỏ qua dòng đang có thay đổi chờ đẩy (outbox) để không ghi đè sửa local.
//
//  Kích hoạt: khi mở app, có mạng trở lại, app quay lại foreground, sau mỗi
//  thao tác ghi (debounce), Realtime báo có thay đổi, Background Sync từ SW,
//  pull-to-refresh, và định kỳ 60 giây.
// =============================================================================
import type { Table } from 'dexie';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { toast } from 'sonner';
import { db, getMeta, setMeta } from '@/lib/db';
import { getErrorMessage, isNetworkError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useSyncStore } from '@/stores/syncStore';
import type { OutboxItem, SyncTable, Task } from '@/types';

const TABLE_ORDER: SyncTable[] = ['categories', 'tasks', 'sub_tasks']; // theo thứ tự khoá ngoại
const MAX_ATTEMPTS = 5;
const PAGE_SIZE = 1000;
const EPOCH = '1970-01-01T00:00:00Z';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRow = Record<string, any> & { id: string; updated_at: string };

function localTable(table: SyncTable): Table<AnyRow, string> {
  const map = { tasks: db.tasks, sub_tasks: db.subTasks, categories: db.categories };
  return map[table] as unknown as Table<AnyRow, string>;
}

/** Bỏ các cột do server quản lý trước khi gửi lên. */
function toServerRow(table: SyncTable, row: AnyRow): Record<string, unknown> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { updated_at, version, is_synced, ...rest } = row;
  if (table !== 'tasks') return { ...rest };
  return rest;
}

function normalizeTask(r: AnyRow): Task {
  return {
    ...(r as unknown as Task),
    tags: r.tags ?? [],
    completed_dates: r.completed_dates ?? [],
    is_synced: true,
  };
}

function normalize(table: SyncTable, r: AnyRow): AnyRow {
  return table === 'tasks' ? (normalizeTask(r) as unknown as AnyRow) : r;
}

// -----------------------------------------------------------------------------
// PUSH
// -----------------------------------------------------------------------------
let conflictCount = 0;

async function pushTask(row: Task, baseVersion: number): Promise<AnyRow> {
  const payload = toServerRow('tasks', row as unknown as AnyRow);
  const { data, error } = await supabase
    .from('tasks')
    .update(payload)
    .eq('id', row.id)
    .eq('version', baseVersion)
    .select()
    .maybeSingle();
  if (error) throw error;
  if (data) return data as AnyRow;

  // Không cập nhật được ⇒ version trên server đã đổi, hoặc dòng không còn
  const { data: server, error: e2 } = await supabase.from('tasks').select('*').eq('id', row.id).maybeSingle();
  if (e2) throw e2;
  if (!server) {
    const { data: ins, error: e3 } = await supabase.from('tasks').upsert(payload, { onConflict: 'id' }).select().single();
    if (e3) throw e3;
    return ins as AnyRow;
  }

  conflictCount++;
  const localNewer = new Date(row.updated_at).getTime() >= new Date(server.updated_at).getTime();
  if (localNewer) {
    const { data: forced, error: e4 } = await supabase.from('tasks').update(payload).eq('id', row.id).select().single();
    if (e4) throw e4;
    toast.info(`Xung đột "${row.title}"`, { description: 'Đã giữ bản sửa mới nhất trên thiết bị này.' });
    return forced as AnyRow;
  }
  toast.info(`Xung đột "${row.title}"`, { description: 'Đã lấy bản mới hơn từ thiết bị khác.' });
  return server as AnyRow;
}

async function finalize(item: OutboxItem, sent: AnyRow, server: AnyRow) {
  const table = localTable(item.table);
  await db.transaction('rw', table, db.outbox, async () => {
    const current = await table.get(item.rowId);
    const editedMeanwhile = current && current.updated_at !== sent.updated_at;
    if (editedMeanwhile) {
      // Người dùng sửa tiếp trong lúc đang đẩy → giữ bản local, cập nhật baseVersion mới
      if (item.table === 'tasks') {
        await table.put({ ...current, version: server.version });
        const latest = await db.outbox.get(item.key);
        if (latest) await db.outbox.put({ ...latest, baseVersion: server.version });
      }
    } else {
      await table.put(normalize(item.table, server));
      await db.outbox.delete(item.key);
    }
  });
}

/** Server chưa GRANT quyền bảng (lỗi cấu hình, khác với RLS từ chối 1 dòng cụ thể). */
function isMissingGrant(err: unknown): boolean {
  const msg = err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : '';
  return /permission denied for (table|schema)/i.test(msg);
}

/**
 * Chạy 1 lần: đưa lại vào outbox các dòng từng bị loại khi server thiếu GRANT.
 * Chỉ xét bảng chưa từng pull được dòng nào ⇒ mọi dòng local đều do máy này tạo,
 * nên không có nguy cơ ghi đè dữ liệu mới hơn trên server.
 */
async function requeueDroppedRows() {
  const flag = 'requeuedDroppedRows';
  if (await getMeta<boolean>(flag)) return;
  await db.transaction('rw', [db.tasks, db.subTasks, db.categories, db.outbox, db.meta], async () => {
    for (const table of TABLE_ORDER) {
      if (await getMeta<string>(`lastPulled:${table}`)) continue;
      for (const row of await localTable(table).toArray()) {
        const key = `${table}:${row.id}`;
        if (await db.outbox.get(key)) continue;
        const baseVersion = table === 'tasks' && row.version > 0 ? (row.version as number) : undefined;
        await db.outbox.put({ key, table, rowId: row.id, baseVersion, createdAt: Date.now(), attempts: 0 });
      }
    }
    await setMeta(flag, true);
  });
}

async function pushOutbox() {
  await requeueDroppedRows();
  const items = (await db.outbox.toArray()).sort(
    (a, b) => TABLE_ORDER.indexOf(a.table) - TABLE_ORDER.indexOf(b.table) || a.createdAt - b.createdAt,
  );

  for (const item of items) {
    const row = await localTable(item.table).get(item.rowId);
    if (!row) {
      await db.outbox.delete(item.key);
      continue;
    }
    try {
      let server: AnyRow;
      if (item.table === 'tasks' && item.baseVersion !== undefined) {
        server = await pushTask(row as unknown as Task, item.baseVersion);
      } else {
        const { data, error } = await supabase
          .from(item.table)
          .upsert(toServerRow(item.table, row), { onConflict: 'id' })
          .select()
          .single();
        if (error) throw error;
        server = data as AnyRow;
      }
      await finalize(item, row, server);
    } catch (err) {
      if (isNetworkError(err)) throw err; // mất mạng → dừng, thử lại sau
      if (isMissingGrant(err)) throw err; // lỗi cấu hình server → giữ nguyên outbox, không mất thay đổi
      const attempts = item.attempts + 1;
      const msg = getErrorMessage(err);
      if (attempts >= MAX_ATTEMPTS) {
        await db.outbox.delete(item.key);
        toast.error(`Không thể đồng bộ "${row.title ?? row.name ?? ''}"`, { description: msg });
      } else {
        await db.outbox.update(item.key, { attempts, lastError: msg });
      }
      console.warn('[sync] push failed', item, err);
    }
  }
}

// -----------------------------------------------------------------------------
// PULL
// -----------------------------------------------------------------------------
async function pullTable(table: SyncTable) {
  const metaKey = `lastPulled:${table}`;
  const since = (await getMeta<string>(metaKey)) ?? EPOCH;
  let cursor = since;

  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .gt('updated_at', cursor)
      .order('updated_at', { ascending: true })
      .limit(PAGE_SIZE);
    if (error) throw error;
    if (!data?.length) break;

    const pending = new Set((await db.outbox.where('table').equals(table).toArray()).map((o) => o.rowId));
    const rows = (data as AnyRow[]).filter((r) => !pending.has(r.id)).map((r) => normalize(table, r));
    await localTable(table).bulkPut(rows);

    cursor = (data[data.length - 1] as AnyRow).updated_at;
    await setMeta(metaKey, cursor);
    if (data.length < PAGE_SIZE) break;
  }
}

// -----------------------------------------------------------------------------
// Public API
// -----------------------------------------------------------------------------
let running: Promise<boolean> | null = null;
let rerun = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Chạy đồng bộ ngay. Trả về true nếu thành công. */
export function syncNow(): Promise<boolean> {
  if (running) {
    rerun = true;
    return running;
  }
  running = (async () => {
    if (!navigator.onLine) {
      useSyncStore.setState({ status: 'offline' });
      return false;
    }
    const { data } = await supabase.auth.getSession();
    if (!data.session) return false;

    useSyncStore.setState({ status: 'syncing', error: null });
    conflictCount = 0;
    try {
      await pushOutbox();
      for (const t of TABLE_ORDER) await pullTable(t);
      const ts = new Date().toISOString();
      localStorage.setItem('tsp-last-synced', ts);
      useSyncStore.setState({ status: 'idle', lastSyncedAt: ts });
      return true;
    } catch (err) {
      const offline = isNetworkError(err);
      useSyncStore.setState({ status: offline ? 'offline' : 'error', error: offline ? null : getErrorMessage(err) });
      console.warn('[sync] failed', err);
      return false;
    }
  })().finally(() => {
    running = null;
    if (rerun) {
      rerun = false;
      requestSync(200);
    }
  });
  return running;
}

/** Yêu cầu đồng bộ (debounce). Gọi sau mỗi thao tác ghi. */
export function requestSync(delay = 400) {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
  if (!navigator.onLine) void registerBackgroundSync();
}

/** Background Sync API: SW sẽ đánh thức app đồng bộ khi có mạng lại (Chromium). */
async function registerBackgroundSync() {
  try {
    const reg = await navigator.serviceWorker?.ready;
    const sync = (reg as ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } })?.sync;
    await sync?.register('outbox-sync');
  } catch {
    /* trình duyệt không hỗ trợ */
  }
}

/** Xoá mốc pull và kéo lại toàn bộ dữ liệu từ server (giữ thay đổi chưa đẩy). */
export async function fullResync() {
  const pending = await db.outbox.toArray();
  const keep = new Set(pending.map((p) => p.rowId));
  await db.transaction('rw', [db.tasks, db.subTasks, db.categories, db.meta], async () => {
    for (const t of TABLE_ORDER) {
      const tbl = localTable(t);
      const ids = (await tbl.toCollection().primaryKeys()) as string[];
      await tbl.bulkDelete(ids.filter((id) => !keep.has(id)));
      await db.meta.delete(`lastPulled:${t}`);
    }
  });
  return syncNow();
}

/** Khởi động engine: lắng nghe mạng, foreground, realtime, SW. Trả về hàm dọn dẹp. */
export function startSyncEngine(userId: string): () => void {
  const onOnline = () => {
    useSyncStore.setState({ status: 'idle' });
    requestSync(100);
  };
  const onOffline = () => useSyncStore.setState({ status: 'offline' });
  const onVisible = () => document.visibilityState === 'visible' && requestSync(100);
  const onSwMessage = (e: MessageEvent) => e.data?.type === 'SYNC_REQUEST' && requestSync(50);

  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisible);
  navigator.serviceWorker?.addEventListener('message', onSwMessage);
  const interval = setInterval(() => document.visibilityState === 'visible' && requestSync(0), 60_000);

  // Realtime: có thay đổi từ thiết bị khác / người cộng tác → pull
  let channel: RealtimeChannel | null = supabase
    .channel(`sync:${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, () => requestSync(300))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'sub_tasks' }, () => requestSync(300))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'categories', filter: `user_id=eq.${userId}` }, () =>
      requestSync(300),
    )
    .subscribe();

  requestSync(0);

  return () => {
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVisible);
    navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    clearInterval(interval);
    clearTimeout(timer);
    if (channel) void supabase.removeChannel(channel);
    channel = null;
  };
}
