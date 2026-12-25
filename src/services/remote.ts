// =============================================================================
// Các thao tác chỉ chạy ONLINE: file đính kèm (Supabase Storage) & chia sẻ.
// Dùng kèm TanStack Query (hooks/useRemote.ts) để cache & retry.
// =============================================================================
import { supabase } from '@/lib/supabase';
import { uuid } from '@/lib/utils';
import type { Attachment, SharePermission, ShareRow } from '@/types';
import { requireUserId } from './session';

const BUCKET = 'attachments';
export const MAX_FILE_SIZE = 10 * 1024 * 1024;

// ----------------------------------------------------------------------------- attachments

export async function listAttachments(taskId: string): Promise<Attachment[]> {
  const { data, error } = await supabase
    .from('attachments')
    .select('*')
    .eq('task_id', taskId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data as Attachment[];
}

export async function uploadAttachment(taskId: string, file: File): Promise<Attachment> {
  const userId = requireUserId();
  if (file.size > MAX_FILE_SIZE) throw new Error('File quá lớn (tối đa 10 MB)');
  const safeName = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').slice(-100);
  const path = `${userId}/${taskId}/${uuid()}-${safeName}`;

  const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });
  if (upErr) throw upErr;

  const { data, error } = await supabase
    .from('attachments')
    .insert({ task_id: taskId, file_path: path, file_name: file.name.slice(0, 255), mime_type: file.type || null, size_bytes: file.size })
    .select()
    .single();
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]); // dọn file mồ côi
    throw error;
  }
  return data as Attachment;
}

export async function deleteAttachment(a: Attachment) {
  const { error } = await supabase.from('attachments').delete().eq('id', a.id);
  if (error) throw error;
  await supabase.storage.from(BUCKET).remove([a.file_path]);
}

export async function getSignedUrl(path: string, expiresIn = 3600): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, expiresIn);
  if (error) throw error;
  return data.signedUrl;
}

// ----------------------------------------------------------------------------- sharing

const SHARE_SELECT = 'id, permission, owner_id, shared_with, created_at, profile:profiles!%FK%(email, display_name)';

export async function listTaskShares(taskId: string): Promise<ShareRow[]> {
  const { data, error } = await supabase
    .from('task_shares')
    .select(SHARE_SELECT.replace('%FK%', 'task_shares_shared_with_fkey') + ', task_id')
    .eq('task_id', taskId);
  if (error) throw error;
  return data as unknown as ShareRow[];
}

export async function shareTask(taskId: string, email: string, permission: SharePermission) {
  const { error } = await supabase.rpc('share_task_with_email', {
    p_task_id: taskId,
    p_email: email.trim(),
    p_permission: permission,
  });
  if (error) throw error;
}

export async function removeTaskShare(id: string) {
  const { error } = await supabase.from('task_shares').delete().eq('id', id);
  if (error) throw error;
}

/** Lịch mình đã chia sẻ cho người khác */
export async function listCalendarSharesOut(): Promise<ShareRow[]> {
  const userId = requireUserId();
  const { data, error } = await supabase
    .from('calendar_shares')
    .select(SHARE_SELECT.replace('%FK%', 'calendar_shares_shared_with_fkey'))
    .eq('owner_id', userId);
  if (error) throw error;
  return data as unknown as ShareRow[];
}

/** Lịch người khác chia sẻ cho mình */
export async function listCalendarSharesIn(): Promise<ShareRow[]> {
  const userId = requireUserId();
  const { data, error } = await supabase
    .from('calendar_shares')
    .select(SHARE_SELECT.replace('%FK%', 'calendar_shares_owner_id_fkey'))
    .eq('shared_with', userId);
  if (error) throw error;
  return data as unknown as ShareRow[];
}

export async function shareCalendar(email: string, permission: SharePermission) {
  const { error } = await supabase.rpc('share_calendar_with_email', { p_email: email.trim(), p_permission: permission });
  if (error) throw error;
}

export async function removeCalendarShare(id: string) {
  const { error } = await supabase.from('calendar_shares').delete().eq('id', id);
  if (error) throw error;
}
