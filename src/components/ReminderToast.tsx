// Thẻ nhắc việc hiện ngay trong app khi tới giờ và người dùng đang mở app
import { format } from 'date-fns';
import { AlarmClock, Check, Clock, X } from 'lucide-react';
import { toast } from 'sonner';
import { cn, PRIORITY_META } from '@/lib/utils';
import { toggleOccurrenceDone } from '@/services/taskRepo';
import { useUIStore } from '@/stores/uiStore';
import type { TaskOccurrence } from '@/types';

const SNOOZE_MIN = 5;

export function showReminderToast(occ: TaskOccurrence, title: string, lead: string, onSnooze: (minutes: number) => void) {
  const { task, start, end } = occ;
  const id = `reminder:${occ.key}`;
  const close = () => toast.dismiss(id);

  toast.custom(
    () => (
      <div role="alert" className="w-full overflow-hidden rounded-2xl border bg-popover text-popover-foreground shadow-xl shadow-black/15 sm:w-[23rem] dark:shadow-black/50">
        <div className="flex items-start gap-3 p-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <AlarmClock className="size-5" />
          </span>
          <button
            type="button"
            className="min-w-0 flex-1 text-left"
            onClick={() => {
              close();
              useUIStore.getState().openEditTask(task.id, occ.date);
            }}
          >
            <span className="flex items-center gap-1.5 text-xs font-semibold text-primary">
              {lead}
              {task.priority === 'high' && <span className={cn('rounded-md px-1.5 py-0.5 text-[11px]', PRIORITY_META.high.chip)}>Ưu tiên cao</span>}
            </span>
            <span className="mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug">{title}</span>
            {start && !task.all_day && (
              <span className="mt-1 block text-[13px] text-muted-foreground">
                {format(start, 'HH:mm')}
                {end ? ` – ${format(end, 'HH:mm')}` : ''}
              </span>
            )}
            {task.description && <span className="mt-0.5 line-clamp-1 text-[13px] text-muted-foreground">{task.description}</span>}
          </button>
          <button type="button" onClick={close} className="-mr-1 -mt-1 rounded-full p-1.5 text-muted-foreground hover:bg-muted" aria-label="Đóng nhắc việc">
            <X className="size-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2 px-3.5 pb-3.5">
          <button
            type="button"
            className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-muted text-sm font-semibold transition active:scale-95"
            onClick={() => {
              close();
              onSnooze(SNOOZE_MIN);
              toast(`Sẽ nhắc lại sau ${SNOOZE_MIN} phút`, { description: 'Cần giữ app mở.' });
            }}
          >
            <Clock className="size-4" /> Sau {SNOOZE_MIN} phút
          </button>
          <button
            type="button"
            className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-semibold text-primary-foreground transition active:scale-95"
            onClick={() => {
              close();
              toggleOccurrenceDone(occ).then(
                () => toast.success('Đã hoàn thành', { description: task.title }),
                (e: Error) => toast.error(e.message),
              );
            }}
          >
            <Check className="size-4" /> Xong
          </button>
        </div>
      </div>
    ),
    // Thẻ tự vẽ khung riêng → bỏ khung mặc định của toast
    { id, duration: Infinity, className: 'border-0! bg-transparent! p-0! shadow-none!' },
  );
}
