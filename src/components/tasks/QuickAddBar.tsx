// Quick Add: gõ (hoặc nói) 1 câu → tạo task ngay. Hiển thị trước kết quả phân tích.
import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { vi } from 'date-fns/locale';
import { Bell, CalendarClock, Flag, Mic, MicOff, Repeat, SendHorizontal, Tag } from 'lucide-react';
import { toast } from 'sonner';
import { haptic } from '@/lib/feedback';
import { parseQuickAdd } from '@/lib/quickAdd';
import { describeRecurrence } from '@/lib/recurrence';
import { cn } from '@/lib/utils';
import { useSpeechRecognition } from '@/hooks/useSystem';
import { createTask } from '@/services/taskRepo';
import { useSettings } from '@/stores/settingsStore';

export function QuickAddBar({ defaultDate }: { defaultDate: string }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const defaultNotify = useSettings((s) => s.defaultNotifyBefore);
  const autoNotify = useSettings((s) => s.autoNotify);
  const places = useSettings((s) => s.places);
  const shifts = useSettings((s) => s.workShifts);

  const parsed = useMemo(() => (text.trim().length > 1 ? parseQuickAdd(text, new Date(), places, shifts) : null), [text, places, shifts]);

  const submit = async (value = text) => {
    const v = value.trim();
    if (!v || busy) return;
    setBusy(true);
    try {
      const p = parseQuickAdd(v, new Date(), places, shifts);
      // Không có ngày → ngày đang xem; không có giờ → việc cả ngày, nhắc theo giờ làm việc
      const start = p.start ?? new Date(`${defaultDate}T00:00:00`);
      const end = p.hasTime ? new Date(start.getTime() + 60 * 60_000) : null;
      await createTask({
        title: p.title,
        start_time: start.toISOString(),
        end_time: end?.toISOString() ?? null,
        all_day: !p.hasTime,
        priority: p.priority ?? 'medium',
        tags: p.tags,
        is_recurring: !!p.recurrence,
        recurrence_rule: p.recurrence,
        notify_enabled: p.notify || autoNotify,
        notify_before: defaultNotify,
      });
      haptic.success();
      toast.success('Đã thêm', {
        description: `${p.title} • ${format(start, p.hasTime ? 'HH:mm EEEE dd/MM' : "'Cả ngày' EEEE dd/MM", { locale: vi })}`,
      });
      setText('');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const speech = useSpeechRecognition((t) => {
    setText(t);
    void submit(t);
  });

  return (
    <div className="mb-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="flex items-center gap-2 rounded-2xl border bg-card p-1.5 pl-4 shadow-xs focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20"
      >
        <input
          value={speech.listening ? speech.interim || 'Đang nghe…' : text}
          onChange={(e) => setText(e.target.value)}
          placeholder="VD: Họp CS2 9h sáng mai"
          className="h-10 min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
          enterKeyHint="send"
          aria-label="Thêm công việc nhanh"
        />
        {speech.supported && (
          <button
            type="button"
            onClick={() => (speech.listening ? speech.stop() : speech.start())}
            className={cn(
              'flex size-10 items-center justify-center rounded-xl transition',
              speech.listening ? 'animate-pulse bg-destructive text-white' : 'text-muted-foreground hover:bg-muted',
            )}
            aria-label={speech.listening ? 'Dừng ghi âm' : 'Nói để thêm việc'}
          >
            {speech.listening ? <MicOff className="size-5" /> : <Mic className="size-5" />}
          </button>
        )}
        <button
          type="submit"
          disabled={!text.trim() || busy}
          className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground transition disabled:opacity-40"
          aria-label="Thêm"
        >
          <SendHorizontal className="size-5" />
        </button>
      </form>

      {speech.error && <p className="mt-1.5 px-2 text-xs text-destructive">{speech.error}</p>}

      {/* Xem trước kết quả hiểu câu */}
      {parsed && !speech.listening && (
        <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto px-1 text-xs animate-fade-in">
          <PreviewChip icon={<CalendarClock />}>
            {parsed.start
              ? format(parsed.start, parsed.hasTime ? 'HH:mm, EEEE dd/MM' : "'Cả ngày', EEEE dd/MM", { locale: vi })
              : 'Cả ngày • ngày đang xem'}
          </PreviewChip>
          {parsed.recurrence && <PreviewChip icon={<Repeat />}>{describeRecurrence(parsed.recurrence)}</PreviewChip>}
          {parsed.priority === 'high' && <PreviewChip icon={<Flag />} className="text-rose-600">Ưu tiên cao</PreviewChip>}
          {parsed.notify && <PreviewChip icon={<Bell />}>Nhắc</PreviewChip>}
          {parsed.tags.map((t) => (
            <PreviewChip key={t} icon={<Tag />}>{t}</PreviewChip>
          ))}
        </div>
      )}
    </div>
  );
}

function PreviewChip({ icon, children, className }: { icon: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full bg-accent px-2.5 py-1 font-medium text-accent-foreground [&_svg]:size-3.5', className)}>
      {icon}
      {children}
    </span>
  );
}
