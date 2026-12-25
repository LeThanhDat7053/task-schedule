// Thêm nhanh: bấm việc mẫu → cơ sở → ngày → Lưu. Cần nhiều hơn thì mở "Chi tiết" (TaskSheet).
import { useState, type ReactNode } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import { vi } from 'date-fns/locale';
import { Bell } from 'lucide-react';
import { toast } from 'sonner';
import { haptic } from '@/lib/feedback';
import { titleWithPlace } from '@/lib/presets';
import { toDateKey } from '@/lib/recurrence';
import { cn } from '@/lib/utils';
import { askNotifyPermission } from '@/services/notifications';
import { createTask } from '@/services/taskRepo';
import { useSettings } from '@/stores/settingsStore';
import { useUIStore } from '@/stores/uiStore';
import type { Task } from '@/types';
import { Button } from '@/components/ui/button';
import { Input, Switch } from '@/components/ui/form';
import { Chip } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/sheet';
import { PresetPicker } from './PresetPicker';

const HOUR = 3600_000;

export default function QuickCreateSheet() {
  const { sheet, closeSheet, openFullNewTask, selectedDate } = useUIStore();
  const { quickTasks, places, workShifts, autoNotify, defaultNotifyBefore, set } = useSettings();
  const draft = sheet.draft;
  const draftStart = draft?.start_time ? parseISO(draft.start_time) : null;

  const [title, setTitle] = useState(draft?.title ?? '');
  const [at, setAt] = useState<string[]>([]);
  const [date, setDate] = useState(draftStart ? toDateKey(draftStart) : selectedDate);
  const [time, setTime] = useState(draftStart && !draft?.all_day ? format(draftStart, 'HH:mm') : ''); // '' = không đặt giờ
  const [notify, setNotify] = useState(autoNotify);
  const [editing, setEditing] = useState<'tasks' | 'places' | null>(null);
  const [saving, setSaving] = useState(false);

  const today = new Date();
  const days = ['Hôm nay', 'Ngày mai', 'Ngày mốt'].map((label, i) => ({ label, key: toDateKey(addDays(today, i)) }));

  const build = (): Partial<Task> & { title: string } => {
    const start = new Date(`${date}T${time || '00:00'}:00`);
    // Mặc định dài 1 giờ, không tràn sang ngày hôm sau
    const end = time ? new Date(Math.min(start.getTime() + HOUR, new Date(`${date}T23:59:00`).getTime())) : null;
    return {
      title: title.trim(),
      tags: at,
      start_time: start.toISOString(),
      end_time: end?.toISOString() ?? null,
      all_day: !time,
      notify_enabled: notify,
      notify_before: defaultNotifyBefore,
    };
  };

  const save = async () => {
    if (!title.trim() || !date || saving) return;
    setSaving(true);
    try {
      const task = await createTask(build());
      haptic.success();
      toast.success('Đã lưu vào lịch', {
        description: `${titleWithPlace(task, places)} • ${time ? `${time} ` : ''}${format(parseISO(date), 'EEEE dd/MM', { locale: vi })}`,
      });
      closeSheet();
    } catch (e) {
      toast.error((e as Error).message);
      setSaving(false);
    }
  };

  const editButton = (key: 'tasks' | 'places', label: string) => (
    <button type="button" aria-label={`${editing === key ? 'Xong sửa' : 'Sửa'} ${label}`} onClick={() => setEditing(editing === key ? null : key)} className="-my-1 px-1 py-1 text-[13px] font-semibold text-primary">
      {editing === key ? 'Xong' : 'Sửa'}
    </button>
  );

  return (
    <Sheet
      open
      onClose={closeSheet}
      title="Thêm nhanh"
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" disabled={!date} onClick={() => openFullNewTask(build())}>
            Chi tiết
          </Button>
          <Button className="flex-[2]" onClick={() => void save()} loading={saving} disabled={!title.trim() || !date}>
            Lưu
          </Button>
        </div>
      }
    >
      <form
        className="space-y-5 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Group label="Việc gì?" action={editButton('tasks', 'việc mẫu')}>
          <PresetPicker
            items={quickTasks}
            onItemsChange={(v) => set({ quickTasks: v })}
            editing={editing === 'tasks'}
            selected={[title.trim()]}
            onPick={(x) => {
              haptic.light();
              setTitle(title.trim() === x ? '' : x);
            }}
            maxLength={100}
            placeholder="Thêm việc mẫu"
          />
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Hoặc gõ tên việc khác" aria-label="Tên việc" maxLength={300} enterKeyHint="done" className="mt-2.5" />
        </Group>

        <Group label="Ở đâu?" action={editButton('places', 'cơ sở')}>
          <PresetPicker
            items={places}
            onItemsChange={(v) => {
              set({ places: v });
              setAt((cur) => cur.filter((x) => v.includes(x)));
            }}
            editing={editing === 'places'}
            selected={at}
            onPick={(x) => {
              haptic.light();
              setAt((cur) => (cur.includes(x) ? cur.filter((y) => y !== x) : [...cur, x]));
            }}
            maxLength={30}
            placeholder="Thêm cơ sở"
          />
        </Group>

        <Group label="Ngày nào?">
          <div className="flex flex-wrap items-center gap-2">
            {days.map((d) => (
              <Chip key={d.key} active={date === d.key} aria-pressed={date === d.key} onClick={() => setDate(d.key)} className="h-10 rounded-xl px-3.5 text-sm">
                {d.label}
              </Chip>
            ))}
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Chọn ngày khác" className={cn('h-10 w-auto min-w-36 flex-1 rounded-xl text-sm', !days.some((d) => d.key === date) && 'border-primary')} />
          </div>
        </Group>

        <Group label="Mấy giờ?">
          <div className="flex flex-wrap items-center gap-2">
            {[{ label: 'Không đặt giờ', value: '' }, ...workShifts.map((s, i) => ({ label: `${i === 0 ? 'Sáng' : 'Chiều'} ${s.start}`, value: s.start }))].map((o) => (
              <Chip key={o.label} active={time === o.value} aria-pressed={time === o.value} onClick={() => setTime(o.value)} className="h-10 rounded-xl px-3.5 text-sm">
                {o.label}
              </Chip>
            ))}
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Chọn giờ khác" className="h-10 w-auto min-w-28 flex-1 rounded-xl text-sm" />
          </div>
        </Group>

        <label className="flex items-center justify-between text-sm font-semibold">
          <span className="flex items-center gap-2">
            <Bell className="size-4 text-muted-foreground" /> Nhắc việc
          </span>
          <Switch
            checked={notify}
            label="Nhắc việc"
            onCheckedChange={(v) => {
              setNotify(v);
              if (v) void askNotifyPermission();
            }}
          />
        </label>
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}

function Group({ label, action, children }: { label: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{label}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
