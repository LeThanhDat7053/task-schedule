import type { ReactNode } from 'react';
import { CircleAlert, Check, CloudOff, LoaderCircle } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { vi } from 'date-fns/locale';
import { syncNow } from '@/services/sync';
import { usePendingCount } from '@/hooks/useTasks';
import { useSyncStore } from '@/stores/syncStore';
import { cn } from '@/lib/utils';

export function PageHeader({ title, subtitle, actions, className }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <header className={cn('sticky top-0 z-20 -mx-4 mb-3 bg-background/85 px-4 pb-2 pt-3 backdrop-blur-xl', className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          {subtitle && <p className="text-[13px] font-medium text-muted-foreground first-letter:uppercase">{subtitle}</p>}
          <h1 className="truncate text-2xl font-bold tracking-tight">{title}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <SyncIndicator />
          {actions}
        </div>
      </div>
    </header>
  );
}

/** Biểu tượng trạng thái đồng bộ — bấm để đồng bộ ngay */
export function SyncIndicator() {
  const { status, lastSyncedAt, error } = useSyncStore();
  const pending = usePendingCount();
  const title =
    status === 'syncing'
      ? 'Đang đồng bộ…'
      : status === 'offline'
        ? 'Offline'
        : status === 'error'
          ? `Lỗi đồng bộ: ${error}`
          : lastSyncedAt
            ? `Đã đồng bộ ${formatDistanceToNow(new Date(lastSyncedAt), { addSuffix: true, locale: vi })}`
            : 'Chưa đồng bộ';

  return (
    <button
      type="button"
      onClick={() => void syncNow()}
      title={title}
      aria-label={title}
      className="relative flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
    >
      {status === 'syncing' ? (
        <LoaderCircle className="size-4 animate-spin" />
      ) : status === 'offline' ? (
        <CloudOff className="size-4 text-amber-500" />
      ) : status === 'error' ? (
        <CircleAlert className="size-4 text-destructive" />
      ) : (
        <Check className="size-4 text-emerald-500" />
      )}
      {pending > 0 && (
        <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">
          {pending}
        </span>
      )}
    </button>
  );
}
