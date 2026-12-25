import { memo, useState, type ReactNode } from 'react';
import { format, isBefore } from 'date-fns';
import { Bell, Check, CheckCheck, Flag, ListChecks, Repeat, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { haptic } from '@/lib/feedback';
import { placesOf } from '@/lib/presets';
import { cn, PRIORITY_META, STATUS_META } from '@/lib/utils';
import { useLongPress, useSwipe } from '@/hooks/useGestures';
import { deleteTask, restoreTask, toggleOccurrenceDone } from '@/services/taskRepo';
import { getCurrentUserId } from '@/services/session';
import { useSettings } from '@/stores/settingsStore';
import { useUIStore } from '@/stores/uiStore';
import type { Category, TaskOccurrence } from '@/types';
import { Badge } from '@/components/ui/misc';
import { toastIcons } from '@/components/ui/toaster';

interface Props {
  occ: TaskOccurrence;
  subtasks?: { done: number; total: number };
  category?: Category;
  dragHandle?: ReactNode;
  showDate?: boolean;
}

export function timeLabel(occ: TaskOccurrence) {
  if (occ.task.all_day || !occ.start) return occ.task.all_day ? 'Cả ngày' : '';
  return occ.end ? `${format(occ.start, 'HH:mm')} – ${format(occ.end, 'HH:mm')}` : format(occ.start, 'HH:mm');
}

export const TaskItem = memo(function TaskItem({ occ, subtasks, category, dragHandle, showDate }: Props) {
  const { task, done } = occ;
  const [popping, setPopping] = useState(false);
  const hapticsOn = useSettings((s) => s.hapticsEnabled);
  const at = placesOf(task, useSettings((s) => s.places));
  const otherTags = task.tags.filter((t) => !at.some((p) => p.toLowerCase() === t.toLowerCase()));

  const toggle = async () => {
    try {
      const nowDone = await toggleOccurrenceDone(occ);
      if (nowDone) {
        if (hapticsOn) haptic.success();
        setPopping(true);
        setTimeout(() => setPopping(false), 400);
        toast.success('Đã hoàn thành', {
          description: task.title,
          action: { label: 'Hoàn tác', onClick: () => void toggleOccurrenceDone({ ...occ, done: true, task: { ...task, ...(task.is_recurring ? { completed_dates: [...task.completed_dates, occ.date] } : { status: 'done' as const }) } }) },
        });
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const remove = async () => {
    if (hapticsOn) haptic.warning();
    await deleteTask(task.id);
    toast(task.is_recurring ? 'Đã xoá công việc lặp lại (mọi lần)' : 'Đã xoá công việc', {
      icon: toastIcons.deleted,
      description: task.title,
      action: { label: 'Hoàn tác', onClick: () => void restoreTask(task.id) },
    });
  };

  const swipe = useSwipe({ onSwipeRight: toggle, onSwipeLeft: remove });
  const lp = useLongPress(() => {
    if (hapticsOn) haptic.medium();
    useUIStore.getState().openQuickActions(task.id, occ.date);
  });

  const overdue = !done && occ.start && isBefore(occ.end ?? occ.start, new Date()) && !task.all_day;
  const shared = task.user_id !== getCurrentUserId();
  const status = done ? 'done' : task.status;

  return (
    <div className="relative overflow-hidden rounded-2xl">
      {/* Nền hiện ra khi vuốt */}
      {swipe.dx !== 0 && (
        <div
          className={cn(
            'absolute inset-0 flex items-center px-5 text-white',
            swipe.dx > 0 ? 'justify-start bg-success' : 'justify-end bg-destructive',
          )}
        >
          {swipe.dx > 0 ? <CheckCheck className="size-6" /> : <Trash2 className="size-6" />}
        </div>
      )}

      <div
        role="button"
        tabIndex={0}
        aria-label={`${task.title}${done ? ' (đã xong)' : ''}`}
        onPointerDown={(e) => {
          swipe.handlers.onPointerDown(e);
          lp.handlers.onPointerDown(e);
        }}
        onPointerMove={(e) => {
          swipe.handlers.onPointerMove(e);
          lp.handlers.onPointerMove(e);
        }}
        onPointerUp={() => {
          swipe.handlers.onPointerUp();
          lp.handlers.onPointerUp();
        }}
        onPointerCancel={() => {
          swipe.handlers.onPointerCancel();
          lp.handlers.onPointerCancel();
        }}
        onContextMenu={lp.handlers.onContextMenu}
        onClick={() => {
          if (swipe.movedRef.current || lp.triggered.current) return;
          useUIStore.getState().openEditTask(task.id, occ.date);
        }}
        onKeyDown={(e) => e.key === 'Enter' && useUIStore.getState().openEditTask(task.id, occ.date)}
        style={{ transform: `translateX(${swipe.dx}px)`, transition: swipe.swiping ? 'none' : 'transform .25s ease', touchAction: 'pan-y' }}
        className={cn(
          'relative flex select-none items-start gap-3 rounded-2xl border bg-card p-3.5',
          done && 'bg-muted/50',
        )}
      >
        <button
          type="button"
          aria-label={done ? 'Bỏ hoàn thành' : 'Đánh dấu hoàn thành'}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            void toggle();
          }}
          className={cn(
            'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-all',
            done ? 'border-success bg-success text-white' : cn(PRIORITY_META[task.priority].ring, 'hover:bg-accent'),
            popping && 'animate-pop',
          )}
        >
          {done && <Check className="size-3.5" strokeWidth={3} />}
        </button>

        <div className="min-w-0 flex-1">
          <p className={cn('line-clamp-2 font-medium leading-6', done && 'text-muted-foreground line-through')}>{task.title}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {at.map((p) => (
              <Badge key={p} className="bg-accent font-semibold text-accent-foreground">{p}</Badge>
            ))}
            {showDate && occ.start && <span>{format(occ.start, 'dd/MM')}</span>}
            {timeLabel(occ) && <span className={cn('font-medium tabular-nums', !done && 'text-foreground/75')}>{timeLabel(occ)}</span>}
            {overdue && <Badge className="bg-destructive/10 text-destructive">Quá giờ</Badge>}
            {task.priority === 'high' && !done && <Flag className="size-3.5 fill-rose-500 text-rose-500" aria-label="Ưu tiên cao" />}
            {status === 'in_progress' && <Badge className={STATUS_META.in_progress.chip}>Đang làm</Badge>}
            {task.is_recurring && <Repeat className="size-3.5" aria-label="Lặp lại" />}
            {task.notify_enabled && <Bell className="size-3.5" aria-label="Có nhắc" />}
            {shared && <Users className="size-3.5 text-sky-500" aria-label="Được chia sẻ" />}
            {subtasks && subtasks.total > 0 && (
              <span className="inline-flex items-center gap-0.5">
                <ListChecks className="size-3.5" />
                {subtasks.done}/{subtasks.total}
              </span>
            )}
            {category && (
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full" style={{ background: category.color }} />
                {category.name}
              </span>
            )}
            {otherTags.slice(0, 3).map((t) => (
              <span key={t} className="text-primary/80">#{t}</span>
            ))}
          </div>
        </div>
        {dragHandle}
      </div>
    </div>
  );
});
