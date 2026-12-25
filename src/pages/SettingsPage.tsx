// Cài đặt: hồ sơ, giao diện, thông báo, cài đặt PWA, đồng bộ, danh mục, chia sẻ lịch, dữ liệu
import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { vi } from 'date-fns/locale';
import {
  AlarmClock, Bell, BellPlus, BellRing, CalendarDays, CalendarOff, Clock, MessageSquare, Download, FileJson, FileSpreadsheet, ListPlus, LogOut, MapPin, Monitor, Moon, Palette, Plus, RefreshCw, Share2, Smartphone, Sun, Trash2, Vibrate, Volume2, X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/db';
import { getErrorMessage } from '@/lib/errors';
import { exportCSV, exportJSON } from '@/lib/export';
import { playSound, SOUND_LABELS, SOUNDS, vibrate, VIBRATION_LABELS, VIBRATION_PATTERNS, type SoundName, type VibrationName } from '@/lib/feedback';
import { cn, NOTIFY_OPTIONS, WEEKDAY_SHORT } from '@/lib/utils';
import { validateShifts, type WorkShift } from '@/lib/workTime';
import { useAllTasks, useCategories, usePendingCount } from '@/hooks/useTasks';
import { useInstallPrompt, useOnline } from '@/hooks/useSystem';
import {
  getPermission, getPushSubscription, pushSupported, requestPermission, sendTestNotification, subscribePush, testAlarm, unsubscribePush,
} from '@/services/notifications';
import { listCalendarSharesIn, listCalendarSharesOut, removeCalendarShare, shareCalendar } from '@/services/remote';
import { fullResync, syncNow } from '@/services/sync';
import { createCategory, deleteCategory } from '@/services/taskRepo';
import { useSettings, type ThemeMode } from '@/stores/settingsStore';
import { useSyncStore } from '@/stores/syncStore';
import type { SharePermission } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Input, Segmented, Select, Switch } from '@/components/ui/form';
import { Card } from '@/components/ui/misc';
import { PresetPicker } from '@/components/tasks/PresetPicker';

export default function SettingsPage() {
  const { user, signOut } = useAuth();
  const s = useSettings();
  const name = (user?.user_metadata?.display_name as string | undefined) || user?.email?.split('@')[0] || 'Bạn';

  return (
    <>
      <PageHeader subtitle="Tài khoản" title="Cài đặt" />

      <Card className="mb-5 flex items-center gap-3 p-4">
        <div className="flex size-12 items-center justify-center rounded-2xl bg-primary text-lg font-bold text-primary-foreground">
          {name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{name}</p>
          <p className="truncate text-sm text-muted-foreground">{user?.email}</p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Đăng xuất"
          onClick={async () => {
            const pending = await db.outbox.count();
            if (pending && !confirm(`Còn ${pending} thay đổi chưa đồng bộ sẽ bị mất. Vẫn đăng xuất?`)) return;
            await signOut();
          }}
        >
          <LogOut className="text-destructive" />
        </Button>
      </Card>

      <Section title="Giao diện">
        <Row icon={<Palette />} label="Chủ đề">
          <Segmented<ThemeMode>
            size="sm"
            className="w-36"
            value={s.theme}
            onChange={(v) => s.set({ theme: v })}
            options={[
              { value: 'light', label: <Sun className="mx-auto size-4" /> },
              { value: 'dark', label: <Moon className="mx-auto size-4" /> },
              { value: 'system', label: <Monitor className="mx-auto size-4" /> },
            ]}
          />
        </Row>
        <Row icon={<CalendarDays />} label="Tuần bắt đầu từ">
          <Segmented<'1' | '0'>
            size="sm"
            className="w-36"
            value={String(s.weekStartsOn) as '1' | '0'}
            onChange={(v) => s.set({ weekStartsOn: Number(v) as 0 | 1 })}
            options={[
              { value: '1', label: 'Thứ 2' },
              { value: '0', label: 'CN' },
            ]}
          />
        </Row>
        <Row icon={<Vibrate />} label="Rung khi thao tác">
          <Switch checked={s.hapticsEnabled} onCheckedChange={(v) => s.set({ hapticsEnabled: v })} />
        </Row>
      </Section>

      <PresetSection />
      <WorkTimeSection />
      <NotificationSection />
      <InstallSection />
      <SyncSection />
      <CategorySection />
      <CalendarShareSection />

      <Section title="Dữ liệu">
        <DataExport />
      </Section>

      <p className="mt-6 text-center text-xs text-muted-foreground">Lịch Việc v1.0.0 • Offline-first PWA</p>
    </>
  );
}

// ----------------------------------------------------------------------------- helpers

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-5">
      <h2 className="mb-2 px-1 text-sm font-semibold">{title}</h2>
      <Card className="divide-y overflow-hidden">{children}</Card>
    </section>
  );
}

function Row({ label, hint, children, icon }: { label: ReactNode; hint?: ReactNode; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-3">
        {icon && <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground [&_svg]:size-[1.125rem]">{icon}</span>}
        <div className="min-w-0">
          <p className="text-sm font-medium">{label}</p>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

// ----------------------------------------------------------------------------- quick presets

function PresetSection() {
  const { places, quickTasks, set } = useSettings();
  return (
    <Section title="Thêm nhanh">
      <div>
        <Row icon={<MapPin />} label="Cơ sở / nơi làm" hint="Bấm vào mục để xoá. Việc đã lưu không bị đổi" />
        <div className="px-4 pb-4">
          <PresetPicker editing items={places} onItemsChange={(v) => set({ places: v })} maxLength={30} placeholder="Thêm cơ sở" />
        </div>
      </div>
      <div>
        <Row icon={<ListPlus />} label="Việc mẫu" hint="Hiện sẵn khi bấm nút +" />
        <div className="px-4 pb-4">
          <PresetPicker editing items={quickTasks} onItemsChange={(v) => set({ quickTasks: v })} maxLength={100} placeholder="Thêm việc mẫu" />
        </div>
      </div>
    </Section>
  );
}

// ----------------------------------------------------------------------------- work time

function WorkTimeSection() {
  const s = useSettings();
  const [draft, setDraft] = useState<WorkShift[]>(s.workShifts);
  const error = validateShifts(draft);

  // Cài đặt vừa được tải về từ server → cập nhật ô nhập
  useEffect(() => setDraft(s.workShifts), [s.workShifts]);

  const edit = (i: number, patch: Partial<WorkShift>) => {
    const next = draft.map((x, j) => (j === i ? { ...x, ...patch } : x));
    setDraft(next);
    if (!validateShifts(next)) s.set({ workShifts: next });
  };
  const toggleDay = (d: number) => s.set({ daysOff: s.daysOff.includes(d) ? s.daysOff.filter((x) => x !== d) : [...s.daysOff, d].sort() });
  const week = Array.from({ length: 7 }, (_, i) => (i + s.weekStartsOn) % 7);

  return (
    <Section title="Giờ làm việc & ngày nghỉ">
      <div>
        <Row icon={<Clock />} label="Giờ làm việc mặc định" hint="Việc không đặt giờ sẽ được nhắc theo giờ này" />
        <div className="space-y-2.5 px-4 pb-4">
          {draft.map((x, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <span className="w-11 shrink-0 text-sm text-muted-foreground">{i === 0 ? 'Sáng' : 'Chiều'}</span>
              <Input type="time" value={x.start} onChange={(e) => edit(i, { start: e.target.value })} aria-label={`Bắt đầu buổi ${i === 0 ? 'sáng' : 'chiều'}`} aria-invalid={!!error} className="h-10 min-w-0 px-1 text-center [&::-webkit-calendar-picker-indicator]:hidden" />
              <span className="text-muted-foreground">–</span>
              <Input type="time" value={x.end} onChange={(e) => edit(i, { end: e.target.value })} aria-label={`Kết thúc buổi ${i === 0 ? 'sáng' : 'chiều'}`} aria-invalid={!!error} className="h-10 min-w-0 px-1 text-center [&::-webkit-calendar-picker-indicator]:hidden" />
            </div>
          ))}
          {error && <p className="text-xs text-destructive">{error} — chưa lưu.</p>}
        </div>
      </div>
      <div>
        <Row icon={<CalendarOff />} label="Ngày nghỉ hằng tuần" hint="Tự ghi “Nghỉ” và tô màu trên lịch" />
        <div className="flex justify-between gap-1 px-4 pb-4">
          {week.map((d) => {
            const on = s.daysOff.includes(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                onClick={() => toggleDay(d)}
                className={cn('size-10 rounded-full text-[13px] font-semibold transition-colors', on ? 'bg-rose-600 text-white' : 'bg-muted text-muted-foreground')}
              >
                {WEEKDAY_SHORT[d]}
              </button>
            );
          })}
        </div>
      </div>
    </Section>
  );
}

// ----------------------------------------------------------------------------- notifications

function NotificationSection() {
  const s = useSettings();
  const [perm, setPerm] = useState(getPermission());
  const [pushOn, setPushOn] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getPushSubscription().then((sub) => setPushOn(!!sub)).catch(() => undefined);
  }, []);

  const permLabel = { granted: 'Đã cho phép', denied: 'Đang bị chặn', default: 'Chưa hỏi', unsupported: 'Không hỗ trợ' }[perm];

  const togglePush = async (v: boolean) => {
    setBusy(true);
    try {
      if (v) {
        await subscribePush();
        toast.success('Đã bật thông báo đẩy — bạn sẽ nhận nhắc cả khi app đóng');
      } else {
        await unsubscribePush();
        toast('Đã tắt thông báo đẩy trên thiết bị này');
      }
      setPushOn(v);
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setPerm(getPermission());
      setBusy(false);
    }
  };

  return (
    <Section title="Thông báo & báo thức">
      <Row icon={<Bell />} label="Bật thông báo" hint="Tắt để tạm dừng mọi lời nhắc">
        <Switch checked={s.notificationsEnabled} onCheckedChange={(v) => s.set({ notificationsEnabled: v })} />
      </Row>
      <Row icon={<MessageSquare />} label="Nhắc dạng tin" hint="Hiện thông báo một lần">
        <Switch label="Nhắc dạng tin" checked={s.notifyMessage} disabled={!s.notificationsEnabled} onCheckedChange={(v) => s.set({ notifyMessage: v })} />
      </Row>
      <Row icon={<AlarmClock />} label="Nhắc dạng báo thức" hint="Reo liên tục đến khi tắt. App đóng thì chỉ hiện thông báo">
        <Switch label="Nhắc dạng báo thức" checked={s.notifyAlarm} disabled={!s.notificationsEnabled} onCheckedChange={(v) => s.set({ notifyAlarm: v })} />
      </Row>
      <Row icon={<BellPlus />} label="Tự bật nhắc cho việc mới">
        <Switch
          label="Tự bật nhắc cho việc mới"
          checked={s.autoNotify}
          onCheckedChange={async (v) => {
            s.set({ autoNotify: v });
            if (v) setPerm(await requestPermission());
          }}
        />
      </Row>
      <Row icon={<BellRing />} label="Quyền thông báo" hint={permLabel}>
        {perm === 'default' && (
          <Button size="sm" onClick={async () => setPerm(await requestPermission())}>
            Cho phép
          </Button>
        )}
      </Row>
      <Row
        icon={<Smartphone />}
        label="Nhắc cả khi app đóng"
        hint={pushSupported ? 'Cần có kết nối mạng' : 'Trình duyệt chưa hỗ trợ. iPhone: thêm vào MH chính trước'}
      >
        <Switch checked={pushOn} disabled={!pushSupported || busy} onCheckedChange={(v) => void togglePush(v)} />
      </Row>
      <Row icon={<Clock />} label="Nhắc trước">
        <Select value={s.defaultNotifyBefore} onChange={(e) => s.set({ defaultNotifyBefore: Number(e.target.value) })} className="h-10 w-36 text-sm">
          {NOTIFY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </Select>
      </Row>
      <Row icon={<Volume2 />} label="Âm thanh" hint="Phát khi app đang mở">
        <Select
          value={s.sound}
          onChange={(e) => {
            const v = e.target.value as SoundName;
            s.set({ sound: v });
            playSound(v);
          }}
          className="h-10 w-36 text-sm"
        >
          {SOUNDS.map((x) => (
            <option key={x} value={x}>{SOUND_LABELS[x]}</option>
          ))}
        </Select>
      </Row>
      <Row icon={<Vibrate />} label="Kiểu rung" hint="Android hỗ trợ; iPhone không">
        <Select
          value={s.vibration}
          onChange={(e) => {
            const v = e.target.value as VibrationName;
            s.set({ vibration: v });
            vibrate(VIBRATION_PATTERNS[v]);
          }}
          className="h-10 w-36 text-sm"
        >
          {(Object.keys(VIBRATION_PATTERNS) as VibrationName[]).map((x) => (
            <option key={x} value={x}>{VIBRATION_LABELS[x]}</option>
          ))}
        </Select>
      </Row>
      <div className="grid grid-cols-2 gap-2 p-3">
        <Button
          variant="secondary"
          disabled={perm !== 'granted'}
          onClick={() => void sendTestNotification()}
        >
          <MessageSquare /> Thử tin
        </Button>
        <Button variant="secondary" onClick={testAlarm}>
          <AlarmClock /> Thử báo thức
        </Button>
      </div>
    </Section>
  );
}

// ----------------------------------------------------------------------------- install

function InstallSection() {
  const { canInstall, installed, showIOSHint, install } = useInstallPrompt();
  return (
    <Section title="Ứng dụng">
      <Row icon={<Download />} label="Cài lên màn hình chính" hint={installed ? 'Đã cài đặt ✓' : showIOSHint ? 'iPhone: bấm Chia sẻ ⎋ → “Thêm vào MH chính”' : canInstall ? 'Mở nhanh như app, dùng offline' : 'Mở menu trình duyệt → “Cài đặt ứng dụng”'}>
        {canInstall && !installed && (
          <Button size="sm" onClick={() => void install()}>
            Cài đặt
          </Button>
        )}
      </Row>
    </Section>
  );
}

// ----------------------------------------------------------------------------- sync

function SyncSection() {
  const { status, lastSyncedAt, error } = useSyncStore();
  const pending = usePendingCount();
  const online = useOnline();
  const [busy, setBusy] = useState(false);

  return (
    <Section title="Đồng bộ">
      <Row
        icon={<RefreshCw className={status === 'syncing' ? 'animate-spin' : ''} />}
        label={status === 'error' ? 'Lỗi đồng bộ' : online ? 'Đang online' : 'Đang offline'}
        hint={
          status === 'error'
            ? error
            : `${lastSyncedAt ? `Lần cuối ${formatDistanceToNow(new Date(lastSyncedAt), { addSuffix: true, locale: vi })}` : 'Chưa đồng bộ'}${pending ? ` • ${pending} thay đổi chờ` : ''}`
        }
      >
        <Button size="sm" variant="secondary" disabled={!online} loading={status === 'syncing'} onClick={() => void syncNow()}>
          Đồng bộ
        </Button>
      </Row>
      <div className="p-3">
        <Button
          variant="ghost"
          size="sm"
          className="w-full text-muted-foreground"
          disabled={!online || busy}
          onClick={async () => {
            setBusy(true);
            const ok = await fullResync();
            setBusy(false);
            if (ok) toast.success('Đã tải lại toàn bộ dữ liệu');
            else toast.error('Không thể đồng bộ lại');
          }}
        >
          Tải lại toàn bộ dữ liệu từ máy chủ
        </Button>
      </div>
    </Section>
  );
}

// ----------------------------------------------------------------------------- categories

const COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#0ea5e9', '#8b5cf6', '#ef4444', '#64748b'];

function CategorySection() {
  const categories = useCategories();
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[0]);

  const add = async () => {
    try {
      await createCategory(name, color);
      setName('');
      setColor(COLORS[(categories.length + 1) % COLORS.length]);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Section title="Danh mục">
      {categories.map((c) => (
        <Row key={c.id} label={<span className="flex items-center gap-2"><span className="size-3 rounded-full" style={{ background: c.color }} />{c.name}</span>}>
          <Button variant="ghost" size="icon-sm" aria-label={`Xoá ${c.name}`} onClick={() => void deleteCategory(c.id)}>
            <Trash2 className="text-muted-foreground" />
          </Button>
        </Row>
      ))}
      <div className="space-y-2 p-3">
        <div className="flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên danh mục mới (Công việc, Cá nhân…)" onKeyDown={(e) => e.key === 'Enter' && void add()} />
          <Button size="icon" onClick={() => void add()} disabled={!name.trim()} aria-label="Thêm danh mục">
            <Plus />
          </Button>
        </div>
        <div className="flex gap-2">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              className="size-7 rounded-full ring-offset-2 ring-offset-card transition"
              style={{ background: c, boxShadow: color === c ? `0 0 0 2px var(--card), 0 0 0 4px ${c}` : undefined }}
              aria-label={`Màu ${c}`}
            />
          ))}
        </div>
      </div>
    </Section>
  );
}

// ----------------------------------------------------------------------------- calendar sharing

function CalendarShareSection() {
  const online = useOnline();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [perm, setPerm] = useState<SharePermission>('view');

  const outQ = useQuery({ queryKey: ['cal-shares-out'], queryFn: listCalendarSharesOut, enabled: online });
  const inQ = useQuery({ queryKey: ['cal-shares-in'], queryFn: listCalendarSharesIn, enabled: online });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['cal-shares-out'] });
    void qc.invalidateQueries({ queryKey: ['cal-shares-in'] });
  };

  const add = useMutation({
    mutationFn: () => shareCalendar(email, perm),
    onSuccess: () => {
      toast.success(`Đã chia sẻ lịch với ${email}`);
      setEmail('');
    },
    onError: (e) => toast.error(getErrorMessage(e)),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: removeCalendarShare,
    onSuccess: () => void fullResync(),
    onError: (e) => toast.error(getErrorMessage(e)),
    onSettled: refresh,
  });

  return (
    <Section title="Chia sẻ lịch (cộng tác)">
      {!online ? (
        <Row label="Cần kết nối mạng" hint="Kết nối để quản lý chia sẻ" icon={<Share2 />} />
      ) : (
        <>
          <form
            className="flex gap-2 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (/^\S+@\S+\.\S+$/.test(email)) add.mutate();
              else toast.error('Email không hợp lệ');
            }}
          >
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email người nhận" />
            <Select value={perm} onChange={(e) => setPerm(e.target.value as SharePermission)} className="w-24">
              <option value="view">Xem</option>
              <option value="edit">Sửa</option>
            </Select>
            <Button type="submit" size="icon" loading={add.isPending} aria-label="Chia sẻ lịch">
              {!add.isPending && <Share2 />}
            </Button>
          </form>
          {(outQ.data ?? []).map((sh) => (
            <Row key={sh.id} label={sh.profile?.display_name || sh.profile?.email || 'Người dùng'} hint={`Bạn chia sẻ • ${sh.permission === 'edit' ? 'có thể sửa' : 'chỉ xem'}`}>
              <Button variant="ghost" size="icon-sm" onClick={() => remove.mutate(sh.id)} aria-label="Thu hồi">
                <X />
              </Button>
            </Row>
          ))}
          {(inQ.data ?? []).map((sh) => (
            <Row key={sh.id} label={sh.profile?.display_name || sh.profile?.email || 'Người dùng'} hint={`Chia sẻ lịch với bạn • ${sh.permission === 'edit' ? 'có thể sửa' : 'chỉ xem'}`}>
              <Button variant="ghost" size="sm" onClick={() => remove.mutate(sh.id)}>
                Rời
              </Button>
            </Row>
          ))}
        </>
      )}
    </Section>
  );
}

// ----------------------------------------------------------------------------- export

function DataExport() {
  const tasks = useAllTasks();
  const categories = useCategories();
  const run = (fn: () => void) => {
    try {
      fn();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <div className="grid grid-cols-2 gap-2 p-3">
      <Button variant="outline" onClick={() => run(() => exportCSV(tasks ?? [], categories))}>
        <FileSpreadsheet /> Xuất CSV
      </Button>
      <Button variant="outline" onClick={() => run(() => exportJSON(tasks ?? [], categories))}>
        <FileJson /> Sao lưu JSON
      </Button>
    </div>
  );
}
