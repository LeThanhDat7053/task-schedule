// File/ảnh đính kèm (Supabase Storage) — chỉ hoạt động khi online & task đã đồng bộ
import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, LoaderCircle, Paperclip, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { getErrorMessage } from '@/lib/errors';
import { formatBytes } from '@/lib/utils';
import { useOnline } from '@/hooks/useSystem';
import { deleteAttachment, getSignedUrl, listAttachments, uploadAttachment } from '@/services/remote';
import type { Attachment } from '@/types';
import { Button } from '@/components/ui/button';

export function AttachmentSection({ taskId, synced, canEdit }: { taskId: string; synced: boolean; canEdit: boolean }) {
  const online = useOnline();
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const enabled = online && synced;

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['attachments', taskId],
    queryFn: () => listAttachments(taskId),
    enabled,
  });

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      for (const f of files) await uploadAttachment(taskId, f);
    },
    onSuccess: () => toast.success('Đã tải lên'),
    onError: (e) => toast.error(getErrorMessage(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ['attachments', taskId] }),
  });

  const remove = useMutation({
    mutationFn: deleteAttachment,
    onError: (e) => toast.error(getErrorMessage(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ['attachments', taskId] }),
  });

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Đính kèm</span>
        {canEdit && (
          <Button size="sm" variant="ghost" disabled={!enabled} loading={upload.isPending} onClick={() => inputRef.current?.click()}>
            <Paperclip /> Thêm file
          </Button>
        )}
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,audio/*"
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) upload.mutate(files);
            e.target.value = '';
          }}
        />
      </div>

      {!online && <p className="text-xs text-muted-foreground">Cần kết nối mạng để xem / thêm file đính kèm.</p>}
      {online && !synced && <p className="text-xs text-muted-foreground">Đang đồng bộ công việc… thử lại sau giây lát.</p>}
      {enabled && isLoading && <LoaderCircle className="size-4 animate-spin text-muted-foreground" />}

      {items.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {items.map((a) => (
            <AttachmentThumb key={a.id} a={a} onDelete={canEdit ? () => remove.mutate(a) : undefined} />
          ))}
        </div>
      )}
    </div>
  );
}

function AttachmentThumb({ a, onDelete }: { a: Attachment; onDelete?: () => void }) {
  const isImage = a.mime_type?.startsWith('image/');
  const { data: url } = useQuery({
    queryKey: ['signed-url', a.file_path],
    queryFn: () => getSignedUrl(a.file_path),
    staleTime: 50 * 60 * 1000,
  });

  return (
    <div className="group relative aspect-square overflow-hidden rounded-lg border bg-muted">
      <a href={url} target="_blank" rel="noreferrer" className="flex size-full items-center justify-center">
        {isImage && url ? (
          <img src={url} alt={a.file_name} loading="lazy" className="size-full object-cover" />
        ) : (
          <div className="flex flex-col items-center gap-1 p-2 text-center">
            <FileText className="size-6 text-muted-foreground" />
            <span className="line-clamp-2 text-[10px] leading-tight">{a.file_name}</span>
            <span className="text-[10px] text-muted-foreground">{formatBytes(a.size_bytes)}</span>
          </div>
        )}
      </a>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          className="absolute right-1 top-1 rounded-full bg-black/60 p-1.5 text-white"
          aria-label={`Xoá ${a.file_name}`}
        >
          <Trash2 className="size-3.5" />
        </button>
      )}
    </div>
  );
}
