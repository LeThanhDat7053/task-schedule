import { CloudOff } from 'lucide-react';
import { useOnline } from '@/hooks/useSystem';
import { usePendingCount } from '@/hooks/useTasks';

export function OfflineBanner() {
  const online = useOnline();
  const pending = usePendingCount();
  if (online) return null;
  return (
    <div className="sticky top-0 z-40 flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-100 px-4 py-1.5 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200 pt-[max(0.375rem,env(safe-area-inset-top))]">
      <CloudOff className="size-3.5" />
      Đang offline — thay đổi được lưu trên máy{pending > 0 ? ` (${pending} chờ đồng bộ)` : ''}
    </div>
  );
}
