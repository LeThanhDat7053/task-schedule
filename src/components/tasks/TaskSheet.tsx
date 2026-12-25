// Sheet tạo / sửa task đầy đủ (lazy-loaded)
import { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Bell, CalendarDays, Clock, Plus, Repeat, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { haptic } from '@/lib/feedback';
import { describeRecurrence } from '@/lib/recurrence';
import { canonicalTag } from '@/lib/presets';
import { DEFAULT_SHIFTS } from '@/lib/workTime';
import { cn, NOTIFY_OPTIONS, PRIORITY_META, STATUS_META, uuid, WEEKDAY_SHORT } from '@/lib/utils';
import { useCategories, useTask } from '@/hooks/useTasks';
import { askNotifyPermission } from '@/services/notifications';
import { getCurrentUserId } from '@/services/session';
import { addSubTask, createCategory, createTask, deleteTask, restoreTask, updateTask } from '@/services/taskRepo';
import { useSettings } from '@/stores/settingsStore';
import { useUIStore } from '@/stores/uiStore';
import type { Frequency, Priority, RecurrenceRule, Task, TaskStatus } from '@/types';
import { Button } from '@/components/ui/button';
import { Field, Input, Segmented, Select, Switch, Textarea } from '@/components/ui/form';
import { Chip } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/sheet';
import { toastIcons } from '@/components/ui/toaster';
import { AttachmentSection } from './AttachmentSection';
import { ShareSection } from './ShareSection';
import { SubtaskEditor } from './SubtaskEditor';

type RepeatMode = 'none' | Frequency;

interface FormState {
  title: string;
  description: string;
  date: string; // '' = không có ngày
  allDay: boolean;
  startTime: string;
  endTime: string;
  priority: Priority;
  status: TaskStatus;
  categoryId: string;
  tags: string[];
  repeat: RepeatMode;
  interval: number;
  byWeekday: number[];
  until: string;
  notify: boolean;
  notifyBefore: number;
}

const CATEGORY_COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#0ea5e9', '#8b5cf6', '#ef4444', '#64748b'];

function toForm(t: Partial<Task> | null | undefined): FormState {
  const { defaultNotifyBefore, autoNotify, workShifts } = useSettings.getState();
  const shift = workShifts[0] ?? DEFAULT_SHIFTS[0];
  const start = t?.start_time ? parseISO(t.start_time) : null;
  const timed = start && !t?.all_day ? start : null; // việc không đặt giờ → điền sẵn giờ làm việc mặc định
  const end = t?.end_time ? parseISO(t.end_time) : null;
  const rule = t?.recurrence_rule;
  return {
    title: t?.title ?? '',
    description: t?.description ?? '',
    date: start ? format(start, 'yyyy-MM-dd') : '',
    allDay: t?.all_day ?? false,
    startTime: timed ? format(timed, 'HH:mm') : shift.start,
    endTime: end ? format(end, 'HH:mm') : timed ? format(new Date(timed.getTime() + 3600_000), 'HH:mm') : shift.end,
    priority: t?.priority ?? 'medium',
    status: t?.status ?? 'todo',
    categoryId: t?.category_id ?? '',
    tags: t?.tags ?? [],
    repeat: t?.is_recurring && rule ? rule.freq : 'none',
    interval: rule?.interval ?? 1,
    byWeekday: rule?.byWeekday ?? (start ? [start.getDay()] : []),
    until: rule?.until ?? '',
    notify: t?.notify_enabled ?? autoNotify,
    notifyBefore: t?.notify_before ?? defaultNotifyBefore,
  };
}

function fromForm(f: FormState): Partial<Task> {
  let start_time: string | null = null;
  let end_time: string | null = null;
  const allDay = f.allDay || !f.startTime; // xoá trống giờ = không đặt giờ
  if (f.date) {
    const s = new Date(`${f.date}T${allDay ? '00:00' : f.startTime}:00`);
    start_time = s.toISOString();
    if (!allDay && f.endTime) {
      const e = new Date(`${f.date}T${f.endTime}:00`);
      end_time = e.toISOString();
    }
  }
  const recurring = f.repeat !== 'none' && !!f.date;
  const rule: RecurrenceRule | null = recurring
    ? {
        freq: f.repeat as Frequency,
        interval: Math.max(1, Math.min(99, f.interval || 1)),
        ...(f.repeat === 'weekly' ? { byWeekday: f.byWeekday.length ? [...f.byWeekday].sort() : undefined } : {}),
        until: f.until || null,
      }
    : null;
  return {
    title: f.title.trim(),
    description: f.description.trim() || null,
    start_time,
    end_time,
    all_day: allDay,
    priority: f.priority,
    status: f.status,
    category_id: f.categoryId || null,
    tags: f.tags,
    is_recurring: recurring,
    recurrence_rule: rule,
    notify_enabled: f.notify && !!f.date,
    notify_before: f.notifyBefore,
  };
}

export default function TaskSheet() {
  const { sheet, closeSheet } = useUIStore();
  const workShifts = useSettings((s) => s.workShifts);
  const places = useSettings((s) => s.places);
  const task = useTask(sheet.taskId);
  const categories = useCategories();
  const isNew = !sheet.taskId;

  const [form, setForm] = useState<FormState>(() => toForm(sheet.draft));
  const [draftSubtasks, setDraftSubtasks] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [newCat, setNewCat] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ title?: string; time?: string }>({});
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(isNew);

  // Nạp dữ liệu khi task (từ IndexedDB) sẵn sàng
  useEffect(() => {
    if (!isNew && task && !loaded) {
      setForm(toForm(task));
      setLoaded(true);
    }
  }, [task, isNew, loaded]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const isOwner = !task || task.user_id === getCurrentUserId();
  const previewRule = useMemo(() => fromForm(form).recurrence_rule, [form]);

  const validate = () => {
    const e: typeof errors = {};
    if (!form.title.trim()) e.title = 'Vui lòng nhập tiêu đề';
    if (form.date && !form.allDay && form.startTime && form.endTime && form.endTime < form.startTime) e.time = 'Giờ kết thúc phải sau giờ bắt đầu';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async () => {
    if (!validate()) {
      haptic.warning();
      return;
    }
    setSaving(true);
    try {
      const data = fromForm(form);
      if (isNew) {
        const id = uuid();
        await createTask({ ...data, id, title: data.title! });
        for (const [i, t] of draftSubtasks.entries()) await addSubTask(id, t, i + 1);
        toast.success('Đã tạo công việc');
      } else {
        await updateTask(sheet.taskId!, data);
        toast.success('Đã lưu thay đổi');
      }
      haptic.success();
      closeSheet();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!sheet.taskId) return;
    const id = sheet.taskId;
    await deleteTask(id);
    closeSheet();
    toast('Đã xoá công việc', { icon: toastIcons.deleted, action: { label: 'Hoàn tác', onClick: () => void restoreTask(id) } });
  };

  const toggleNotify = (v: boolean) => {
    set('notify', v);
    if (v) void askNotifyPermission();
  };

  const addTag = () => {
    const t = canonicalTag(tagInput.trim().replace(/^#/, ''), places);
    if (t && !form.tags.includes(t)) set('tags', [...form.tags, t]);
    setTagInput('');
  };

  if (!isNew && task === null) {
    return (
      <Sheet open onClose={closeSheet} title="Không tìm thấy">
        <p className="py-6 text-center text-sm text-muted-foreground">Công việc không tồn tại hoặc chưa được đồng bộ về máy.</p>
      </Sheet>
    );
  }

  return (
    <Sheet
      open
      onClose={closeSheet}
      title={isNew ? 'Công việc mới' : 'Chi tiết công việc'}
      footer={
        <div className="flex gap-2">
          {!isNew && isOwner && (
            <Button variant="outline" size="icon" onClick={remove} aria-label="Xoá" className="text-destructive">
              <Trash2 />
            </Button>
          )}
          <Button variant="secondary" className="flex-1" onClick={closeSheet}>
            Huỷ
          </Button>
          <Button className="flex-[2]" onClick={save} loading={saving}>
            {isNew ? 'Tạo' : 'Lưu'}
          </Button>
        </div>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field error={errors.title}>
          <Input
            autoFocus={isNew}
            value={form.title}
            onChange={(e) => set('title', e.target.value)}
            placeholder="Bạn cần làm gì?"
            maxLength={300}
            aria-invalid={!!errors.title}
            className="h-12 text-lg font-medium"
          />
        </Field>

        <Textarea value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Mô tả, ghi chú…" rows={2} />

        {/* Ngày & giờ */}
        <section className="space-y-3 rounded-2xl border bg-card p-3.5">
          <div className="flex items-center gap-2">
            <CalendarDays className="size-4 text-muted-foreground" />
            <Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} className="h-10 flex-1" />
            {form.date && (
              <button type="button" className="text-xs text-muted-foreground" onClick={() => set('date', '')}>
                Bỏ ngày
              </button>
            )}
          </div>
          {form.date && (
            <>
              <label className="flex items-center justify-between text-sm">
                Cả ngày (không đặt giờ)
                <Switch checked={form.allDay} onCheckedChange={(v) => set('allDay', v)} label="Cả ngày" />
              </label>
              {!form.allDay && (
                <Field error={errors.time}>
                  <div className="flex items-center gap-2">
                    <Clock className="size-4 text-muted-foreground" />
                    <Input type="time" value={form.startTime} onChange={(e) => set('startTime', e.target.value)} className="h-10" aria-label="Giờ bắt đầu" />
                    <span className="text-muted-foreground">→</span>
                    <Input type="time" value={form.endTime} onChange={(e) => set('endTime', e.target.value)} className="h-10" aria-label="Giờ kết thúc" />
                  </div>
                </Field>
              )}
            </>
          )}
        </section>

        {/* Lặp lại */}
        {form.date && (
          <section className="space-y-3 rounded-2xl border bg-card p-3.5">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Repeat className="size-4 text-muted-foreground" /> Lặp lại
              <span className="ml-auto text-xs font-normal text-muted-foreground">{describeRecurrence(previewRule)}</span>
            </div>
            <Segmented<RepeatMode>
              size="sm"
              value={form.repeat}
              onChange={(v) => set('repeat', v)}
              options={[
                { value: 'none', label: 'Không' },
                { value: 'daily', label: 'Ngày' },
                { value: 'weekly', label: 'Tuần' },
                { value: 'monthly', label: 'Tháng' },
              ]}
            />
            {form.repeat !== 'none' && (
              <>
                <div className="flex items-center gap-2 text-sm">
                  Mỗi
                  <Input type="number" min={1} max={99} value={form.interval} onChange={(e) => set('interval', Number(e.target.value))} className="h-9 w-16 text-center" />
                  {form.repeat === 'daily' ? 'ngày' : form.repeat === 'weekly' ? 'tuần' : 'tháng'}
                </div>
                {form.repeat === 'weekly' && (
                  <div className="flex justify-between gap-1">
                    {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                      const on = form.byWeekday.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => set('byWeekday', on ? form.byWeekday.filter((x) => x !== d) : [...form.byWeekday, d])}
                          className={cn('size-9 rounded-full text-xs font-semibold transition', on ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}
                        >
                          {WEEKDAY_SHORT[d]}
                        </button>
                      );
                    })}
                  </div>
                )}
                <Field label={<span className="text-xs text-muted-foreground">Kết thúc lặp (tuỳ chọn)</span>}>
                  <Input type="date" value={form.until} min={form.date} onChange={(e) => set('until', e.target.value)} className="h-10" />
                </Field>
              </>
            )}
          </section>
        )}

        {/* Thông báo */}
        {form.date && (
          <section className="space-y-3 rounded-2xl border bg-card p-3.5">
            <label className="flex items-center justify-between text-sm font-medium">
              <span className="flex items-center gap-2">
                <Bell className="size-4 text-muted-foreground" /> Nhắc việc / báo thức
              </span>
              <Switch checked={form.notify} onCheckedChange={toggleNotify} label="Nhắc việc" />
            </label>
            {form.notify && (
              <Select value={form.notifyBefore} onChange={(e) => set('notifyBefore', Number(e.target.value))}>
                {NOTIFY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            )}
            {form.notify && (form.allDay || !form.startTime) && (
              <p className="text-xs text-muted-foreground">Không đặt giờ nên sẽ nhắc theo giờ làm việc: {workShifts.map((s) => s.start).join(' hoặc ')}.</p>
            )}
          </section>
        )}

        <Field label="Mức độ ưu tiên">
          <Segmented<Priority>
            value={form.priority}
            onChange={(v) => set('priority', v)}
            options={(['low', 'medium', 'high'] as Priority[]).map((p) => ({
              value: p,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <span className={cn('size-2 rounded-full', PRIORITY_META[p].dot)} />
                  {PRIORITY_META[p].label}
                </span>
              ),
            }))}
          />
        </Field>

        <Field label="Trạng thái">
          <Segmented<TaskStatus>
            value={form.status}
            onChange={(v) => set('status', v)}
            options={(['todo', 'in_progress', 'done'] as TaskStatus[]).map((s) => ({ value: s, label: STATUS_META[s].label }))}
          />
        </Field>

        {/* Danh mục */}
        <Field label="Danh mục">
          <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
            <button
              type="button"
              onClick={() => set('categoryId', '')}
              className={cn('h-8 shrink-0 rounded-full border px-3 text-xs', !form.categoryId && 'border-primary bg-accent')}
            >
              Không
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => set('categoryId', c.id)}
                className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs', form.categoryId === c.id && 'border-primary bg-accent')}
              >
                <span className="size-2 rounded-full" style={{ background: c.color }} />
                {c.name}
              </button>
            ))}
            {newCat === null ? (
              <button type="button" onClick={() => setNewCat('')} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-dashed px-3 text-xs text-muted-foreground">
                <Plus className="size-3" /> Mới
              </button>
            ) : (
              <input
                autoFocus
                value={newCat}
                onChange={(e) => setNewCat(e.target.value)}
                onBlur={() => !newCat?.trim() && setNewCat(null)}
                onKeyDown={async (e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  try {
                    const c = await createCategory(newCat ?? '', CATEGORY_COLORS[categories.length % CATEGORY_COLORS.length]);
                    set('categoryId', c.id);
                    setNewCat(null);
                  } catch (err) {
                    toast.error((err as Error).message);
                  }
                }}
                placeholder="Tên + Enter"
                className="h-8 w-32 shrink-0 rounded-full border px-3 text-xs outline-none focus:border-ring"
              />
            )}
          </div>
        </Field>

        {/* Tags */}
        <Field label="Cơ sở & tag">
          {places.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {places.map((p) => {
                const on = form.tags.some((t) => canonicalTag(t, places) === p);
                return (
                  <Chip key={p} active={on} aria-pressed={on} onClick={() => set('tags', on ? form.tags.filter((t) => canonicalTag(t, places) !== p) : [...form.tags, p])}>
                    {p}
                  </Chip>
                );
              })}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border p-2">
            {form.tags.filter((t) => !places.includes(canonicalTag(t, places))).map((t) => (
              <button key={t} type="button" onClick={() => set('tags', form.tags.filter((x) => x !== t))} className="rounded-full bg-accent px-2.5 py-1 text-xs text-accent-foreground">
                #{t} ✕
              </button>
            ))}
            <input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addTag();
                }
              }}
              onBlur={addTag}
              placeholder="Thêm tag…"
              className="h-7 min-w-24 flex-1 bg-transparent text-sm outline-none"
            />
          </div>
        </Field>

        <SubtaskEditor taskId={isNew ? null : sheet.taskId} draft={draftSubtasks} onDraftChange={setDraftSubtasks} />

        {!isNew && task && (
          <>
            <AttachmentSection taskId={task.id} synced={task.version > 0} canEdit />
            {isOwner && <ShareSection taskId={task.id} synced={task.version > 0} />}
            <p className="text-center text-[11px] text-muted-foreground">
              Tạo {format(parseISO(task.created_at), 'HH:mm dd/MM/yyyy')} • {task.is_synced ? 'Đã đồng bộ' : 'Chờ đồng bộ'}
            </p>
          </>
        )}
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}
