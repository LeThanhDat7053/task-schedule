// Màn hình báo thức: phủ toàn màn hình, reo + rung lặp lại tới khi người dùng tắt
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlarmClock, BellOff, Check, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { startAlarmSound, unlockAudio } from '@/lib/feedback';
import { toggleOccurrenceDone } from '@/services/taskRepo';
import { useAlarms } from '@/stores/alarmStore';
import { useSettings } from '@/stores/settingsStore';

const SNOOZE_MIN = 5;

export function AlarmOverlay() {
  const alarm = useAlarms((s) => s.queue[0]);
  const more = useAlarms((s) => s.queue.length - 1);
  const dismiss = useAlarms((s) => s.dismiss);
  const id = alarm?.id;

  // Trình duyệt chỉ cho phát tiếng sau khi người dùng đã chạm vào trang
  useEffect(() => {
    window.addEventListener('pointerdown', unlockAudio);
    return () => window.removeEventListener('pointerdown', unlockAudio);
  }, []);

  useEffect(() => {
    if (!id) return;
    return startAlarmSound(useSettings.getState().sound);
  }, [id]);

  if (!alarm) return null;
  const { occ } = alarm;
  const closeAll = () => {
    dismiss(alarm.id);
    if (occ) toast.dismiss(`reminder:${occ.key}`);
  };

  return createPortal(
    <div role="alertdialog" aria-modal="true" aria-label={`Báo thức: ${alarm.title}`} className="fixed inset-0 z-[1000000000] flex flex-col items-center justify-between bg-primary px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(4rem,env(safe-area-inset-top))] text-primary-foreground animate-fade-in dark:bg-background dark:text-foreground">
      <div className="flex w-full max-w-sm flex-1 flex-col items-center justify-center text-center">
        <span className="relative mb-8 flex size-24 items-center justify-center rounded-full bg-white/15 dark:bg-primary dark:text-primary-foreground">
          <span className="absolute inset-0 animate-ping rounded-full bg-white/20 [animation-duration:1.6s] dark:bg-primary/40" />
          <AlarmClock className="relative size-11" />
        </span>
        <p className="text-base font-medium opacity-85">{alarm.lead}</p>
        <p className="mt-1 text-5xl font-bold tabular-nums">{alarm.time}</p>
        <p className="mt-4 line-clamp-3 text-2xl font-semibold leading-snug">{alarm.title}</p>
        {occ?.task.description && <p className="mt-2 line-clamp-2 opacity-85">{occ.task.description}</p>}
        {more > 0 && <p className="mt-4 text-sm opacity-85">Còn {more} báo thức khác</p>}
      </div>

      <div className="w-full max-w-sm space-y-3">
        <button type="button" autoFocus onClick={() => dismiss(alarm.id)} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-white text-lg font-semibold text-indigo-700 transition active:scale-[0.98] dark:bg-primary dark:text-primary-foreground">
          <BellOff className="size-5" /> Tắt báo thức
        </button>
        {occ && (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                closeAll();
                alarm.onSnooze?.(SNOOZE_MIN);
              }}
              className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white/15 font-semibold transition active:scale-[0.98] dark:bg-muted"
            >
              <Clock className="size-4" /> Sau {SNOOZE_MIN} phút
            </button>
            <button
              type="button"
              onClick={() => {
                closeAll();
                toggleOccurrenceDone(occ).catch((e: Error) => toast.error(e.message));
              }}
              className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white/15 font-semibold transition active:scale-[0.98] dark:bg-muted"
            >
              <Check className="size-4" /> Xong việc
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
