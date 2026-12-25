// Menu thao tác nhanh khi NHẤN GIỮ một task
import { addDays, addWeeks, format, parseISO } from 'date-fns';
import { vi } from 'date-fns/locale';
import { CalendarClock, Check, Copy, Pencil, CirclePlay, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { haptic } from '@/lib/feedback';
import { buildOccurrence } from '@/lib/recurrence';
import { cn, PRIORITY_META, uuid } from '@/lib/utils';
import { useTask } from '@/hooks/useTasks';
import { createTask, deleteTask, restoreTask, toggleOccurrenceDone, updateTask } from '@/services/taskRepo';
import { useUIStore } from '@/stores/uiStore';
import type { Priority, Task } from '@/types';
import { Sheet } from '@/components/ui/sheet';
import { toastIcons } from '@/components/ui/toaster';

export default function QuickActionsSheet() {
  const qa = useUIStore((s) => s.quickActions);
  const close = useUIStore((s) => s.closeQuickActions);
  const openEditTask = useUIStore((s) => s.openEditTask);
  const task = useTask(qa?.taskId);

  if (!qa || !task) return null;
  const occ = buildOccurrence(task, parseISO(qa.date));

  const run = async (fn: () => Promise<unknown>, msg?: string) => {
    try {
      await fn();
      haptic.light();
      if (msg) toast.success(msg);
      close();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  /** Dời task (không lặp) sang ngày khác, giữ nguyên giờ */
  const moveTo = (target: Date) => {
    const shift = (iso: string | null) => {
      if (!iso) return null;
      const d = parseISO(iso);
      const n = new Date(target);
      n.setHours(d.getHours(), d.getMinutes(), 0, 0);
      return n.toISOString();
    };
    let end = shift(task.end_time);
    const start = shift(task.start_time);
    if (start && end && end < start) end = start;
    return run(() => updateTask(task.id, { start_time: start, end_time: end }), `Đã dời sang ${format(target, 'EEEE dd/MM', { locale: vi })}`);
  };

  const duplicate = () => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, user_id, created_at, updated_at, version, ...rest } = task as Task;
    return run(() => createTask({ ...rest, id: uuid(), title: `${task.title} (bản sao)`, status: 'todo', completed_dates: [] }), 'Đã nhân bản');
  };

  const today = new Date();

  return (
    <Sheet open onClose={close} title={<span className="line-clamp-1">{task.title}</span>}>
      <div className="space-y-4 pb-2">
        <div className="grid grid-cols-2 gap-2">
          <Action icon={occ.done ? <RotateCcw /> : <Check />} onClick={() => run(() => toggleOccurrenceDone(occ))} primary>
            {occ.done ? 'Bỏ hoàn thành' : 'Hoàn thành'}
          </Action>
          <Action
            icon={<CirclePlay />}
            onClick={() => run(() => updateTask(task.id, { status: task.status === 'in_progress' ? 'todo' : 'in_progress' }))}
          >
            {task.status === 'in_progress' ? 'Dừng làm' : 'Bắt đầu làm'}
          </Action>
        </div>

        {!task.is_recurring && task.start_time && (
          <div>
            <p className="mb-2 text-xs font-medium uppercase text-muted-foreground">Dời lịch</p>
            <div className="grid grid-cols-3 gap-2">
              <Action icon={<CalendarClock />} onClick={() => moveTo(today)} small>Hôm nay</Action>
              <Action icon={<CalendarClock />} onClick={() => moveTo(addDays(today, 1))} small>Ngày mai</Action>
              <Action icon={<CalendarClock />} onClick={() => moveTo(addWeeks(parseISO(task.start_time!), 1))} small>+1 tuần</Action>
            </div>
          </div>
        )}

        <div>
          <p className="mb-2 text-xs font-medium uppercase text-muted-foreground">Ưu tiên</p>
          <div className="grid grid-cols-3 gap-2">
            {(['low', 'medium', 'high'] as Priority[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => run(() => updateTask(task.id, { priority: p }))}
                className={cn(
                  'flex h-11 items-center justify-center gap-1.5 rounded-xl border text-sm font-medium',
                  task.priority === p && 'border-primary bg-accent',
                )}
              >
                <span className={cn('size-2.5 rounded-full', PRIORITY_META[p].dot)} />
                {PRIORITY_META[p].label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <Action icon={<Pencil />} onClick={() => openEditTask(task.id, qa.date)} small>Sửa</Action>
          <Action icon={<Copy />} onClick={duplicate} small>Nhân bản</Action>
          <Action
            icon={<Trash2 />}
            small
            danger
            onClick={() =>
              run(async () => {
                await deleteTask(task.id);
                toast('Đã xoá', { icon: toastIcons.deleted, action: { label: 'Hoàn tác', onClick: () => void restoreTask(task.id) } });
              })
            }
          >
            Xoá
          </Action>
        </div>
      </div>
    </Sheet>
  );
}

function Action({ icon, children, onClick, primary, danger, small }: {
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
  primary?: boolean;
  danger?: boolean;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex items-center justify-center gap-2 rounded-xl border bg-card font-medium transition active:scale-95 [&_svg]:size-4',
        small ? 'h-11 text-xs' : 'h-12 text-sm',
        primary && 'border-transparent bg-primary text-primary-foreground',
        danger && 'border-destructive/30 text-destructive',
      )}
    >
      {icon}
      {children}
    </button>
  );
}
